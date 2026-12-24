import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';

dotenv.config({ quiet: true });

const { Client } = pg;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.error('DATABASE_URL is not set. Add it to .env before running the index evidence script.');
  process.exit(1);
}

const isLocal = /localhost|127\.0\.0\.1|sslmode=disable/i.test(connectionString);
const client = new Client({
  connectionString,
  ssl: isLocal ? false : { rejectUnauthorized: true },
  options: '-c search_path=campusflow,public',
});

const SCALE_BOOKINGS = 20000;
const SCALE_MAINTENANCE = 20000;
const lines = [];
function out(line = '') {
  console.log(line);
  lines.push(line);
}

const TESTS = [
  {
    index: 'idx_booking_status',
    table: 'bookings',
    create: 'CREATE INDEX idx_booking_status ON bookings (booking_status)',
    drop: 'DROP INDEX IF EXISTS idx_booking_status',
    caption: 'Filter bookings by status',
    query: `SELECT count(*) AS pending_bookings FROM bookings WHERE booking_status = 'PENDING'`,
  },
  {
    index: 'idx_booking_room_date',
    table: 'bookings',
    create: 'CREATE INDEX idx_booking_room_date ON bookings (room_id, booking_date)',
    drop: 'DROP INDEX IF EXISTS idx_booking_room_date',
    caption: 'Fetch bookings for one room in one month',
    query: `SELECT count(*) AS room_month_bookings FROM bookings
            WHERE room_id = 7
              AND booking_date >= DATE '2026-06-01'
              AND booking_date < DATE '2026-07-01'`,
  },
  {
    index: 'idx_maintenance_status',
    table: 'maintenance_requests',
    create: 'CREATE INDEX idx_maintenance_status ON maintenance_requests (request_status)',
    drop: 'DROP INDEX IF EXISTS idx_maintenance_status',
    caption: 'Filter maintenance requests by status',
    query: `SELECT count(*) AS open_maintenance FROM maintenance_requests WHERE request_status = 'OPEN'`,
  },
];

function scanSummary(plan) {
  const m = plan.match(/Seq Scan|Index Only Scan|Index Scan|Bitmap Index Scan|Bitmap Heap Scan/g) || [];
  return [...new Set(m)].join(' + ') || 'unknown';
}

try {
  await client.connect();
  const who = await client.query(`SELECT current_database() AS db, current_setting('server_version') AS version`);
  out('CampusFlow index evidence (EXPLAIN ANALYZE, before vs after index)');
  out(`Database: ${who.rows[0].db} · PostgreSQL ${who.rows[0].version.split(' ')[0]}`);
  out('All synthetic rows and index changes live inside one transaction that is rolled back.');
  out('');

  const before = await client.query(`
    SELECT (SELECT count(*)::int FROM bookings) AS bookings,
           (SELECT count(*)::int FROM maintenance_requests) AS maintenance,
           (SELECT count(*)::int FROM activity_logs) AS logs`);
  out(`Baseline rows: bookings=${before.rows[0].bookings}, maintenance_requests=${before.rows[0].maintenance}, activity_logs=${before.rows[0].logs}`);
  out(`Synthetic scale added in transaction: +${SCALE_BOOKINGS} bookings, +${SCALE_MAINTENANCE} maintenance requests`);
  out('');

  await client.query('BEGIN');

  // Add scale rows without committing. The booking insert fires the audit
  // trigger, so activity_logs also grows; that work is rolled back at the end.
  await client.query(`
    INSERT INTO bookings (user_id, room_id, booking_date, start_time, end_time, purpose, booking_status)
    SELECT 1 + (g % 30), 1 + (g % 30), DATE '2026-01-01' + (g % 730), TIME '08:00', TIME '09:00',
           'Scale row ' || g,
           (ARRAY['COMPLETED', 'CANCELLED', 'REJECTED'])[1 + (g % 3)]
    FROM generate_series(1, ${SCALE_BOOKINGS}) AS g
  `);
  await client.query(`
    INSERT INTO maintenance_requests (submitted_by, room_id, issue_title, issue_description, priority, request_status, created_at)
    SELECT 1 + (g % 30), 1 + (g % 30), 'Scale request ' || g, 'Generated row for index evidence.',
           (ARRAY['LOW', 'MEDIUM', 'HIGH'])[1 + (g % 3)],
           CASE WHEN g % 500 = 0 THEN 'OPEN' ELSE (ARRAY['RESOLVED', 'CLOSED'])[1 + (g % 2)] END,
           now() - (g % 180) * INTERVAL '1 day'
    FROM generate_series(1, ${SCALE_MAINTENANCE}) AS g
  `);
  await client.query('ANALYZE bookings; ANALYZE maintenance_requests;');

  for (const test of TESTS) {
    out('='.repeat(78));
    out(`Index: ${test.index}`);
    out(`Purpose: ${test.caption}`);
    out(`Query: ${test.query.replace(/\s+/g, ' ').trim()}`);
    out('');

    await client.query(test.drop);
    await client.query(`ANALYZE ${test.table}`);

    const beforePlan = (await client.query(`EXPLAIN (ANALYZE, BUFFERS) ${test.query}`)).rows.map((row) => row['QUERY PLAN']).join('\n');
    out('--- BEFORE index (index dropped in this transaction) ---');
    out(beforePlan);
    out('');

    await client.query(test.create);
    await client.query(`ANALYZE ${test.table}`);

    const afterPlan = (await client.query(`EXPLAIN (ANALYZE, BUFFERS) ${test.query}`)).rows.map((row) => row['QUERY PLAN']).join('\n');
    out('--- AFTER index (index created in this transaction) ---');
    out(afterPlan);
    out('');
    out(`Summary: BEFORE uses [${scanSummary(beforePlan)}]; AFTER uses [${scanSummary(afterPlan)}].`);
    out('');
  }

  await client.query('ROLLBACK');

  const after = await client.query(`
    SELECT (SELECT count(*)::int FROM bookings) AS bookings,
           (SELECT count(*)::int FROM maintenance_requests) AS maintenance,
           (SELECT count(*)::int FROM activity_logs) AS logs`);
  const indexes = await client.query(`
    SELECT indexname FROM pg_indexes
    WHERE schemaname = 'campusflow' AND indexname = ANY($1)
    ORDER BY indexname`, [TESTS.map((test) => test.index)]);
  const unchanged = after.rows[0].bookings === before.rows[0].bookings
    && after.rows[0].maintenance === before.rows[0].maintenance
    && after.rows[0].logs === before.rows[0].logs
    && indexes.rows.length === TESTS.length;

  out('='.repeat(78));
  out(`Transaction rolled back. Baseline rows after rollback: bookings=${after.rows[0].bookings}, maintenance_requests=${after.rows[0].maintenance}, activity_logs=${after.rows[0].logs}`);
  out(`Indexes present after rollback: ${indexes.rows.map((row) => row.indexname).join(', ') || 'none'}`);
  out(unchanged
    ? 'Check: PASS — no synthetic rows and no index changes remain.'
    : 'Check: FAIL — baseline rows or indexes changed after rollback.');

  const evidenceDir = path.join(root, 'docs', 'evidence');
  await fs.mkdir(evidenceDir, { recursive: true });
  const evidencePath = path.join(evidenceDir, 'explain-indexes.txt');
  await fs.writeFile(evidencePath, `${lines.join('\n')}\n`, 'utf8');
  console.log(`\nEvidence saved to ${path.relative(root, evidencePath)}`);
  if (!unchanged) process.exitCode = 1;
} catch (error) {
  await client.query('ROLLBACK').catch(() => {});
  console.error(`Index evidence failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
