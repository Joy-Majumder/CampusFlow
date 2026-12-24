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
  console.error('DATABASE_URL is not set. Copy .env.example to .env and add your Neon connection string.');
  process.exit(1);
}

const isLocal = /localhost|127\.0\.0\.1|sslmode=disable/i.test(connectionString);
const client = new Client({
  connectionString,
  ssl: isLocal ? false : { rejectUnauthorized: true },
});

const files = [
  ['sql/01_schema.sql', 'schema, constraints and auth tables'],
  ['sql/02_seed.sql', 'realistic seed data'],
  ['sql/03_views.sql', 'reporting views'],
  ['sql/04_programmability.sql', 'triggers and stored procedure'],
  ['sql/06_queries.sql', 'report queries'],
  ['sql/08_indexes.sql', 'performance indexes'],
];

try {
  await client.connect();
  const who = await client.query(`SELECT current_database() AS db, current_user AS usr, current_setting('server_version') AS version`);
  console.log(`Connected to ${who.rows[0].db} as ${who.rows[0].usr} (PostgreSQL ${who.rows[0].version.split(' ')[0]})`);
  console.log(`Target: ${isLocal ? 'local PostgreSQL' : 'remote PostgreSQL (Neon)'}\n`);

  for (const [file, label] of files) {
    const sql = await fs.readFile(path.join(root, file), 'utf8');
    await client.query(sql);
    console.log(`  ✓ ${file} — ${label}`);
  }

  let rolesApplied = true;
  try {
    const rolesSql = await fs.readFile(path.join(root, 'sql/05_roles.sql'), 'utf8');
    await client.query(rolesSql);
    console.log(`  ✓ sql/05_roles.sql — roles, GRANT and REVOKE`);
  } catch (error) {
    rolesApplied = false;
    const reason = String(error.message || '').split('\n')[0];
    console.log(`  ! sql/05_roles.sql could not be applied: ${reason}`);
    console.log('    Run it later with an owner/admin database role:');
    console.log('    psql "$DATABASE_URL" -f sql/05_roles.sql');
  }

  const counts = await client.query(`
    SELECT
      (SELECT count(*)::int FROM information_schema.tables
        WHERE table_schema = 'campusflow' AND table_type = 'BASE TABLE') AS tables,
      (SELECT count(*)::int FROM information_schema.views WHERE table_schema = 'campusflow') AS views,
      (SELECT count(*)::int FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'campusflow' AND NOT t.tgisinternal) AS triggers,
      (SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'campusflow' AND p.proname = 'sp_approve_booking') AS procedures,
      (SELECT count(*)::int FROM pg_indexes WHERE schemaname = 'campusflow'
        AND indexname IN ('idx_booking_status', 'idx_booking_room_date', 'idx_maintenance_status')) AS named_indexes
  `);
  const c = counts.rows[0];

  const rows = await client.query(`
    SELECT 'departments' AS name, count(*)::int AS n FROM departments
    UNION ALL SELECT 'app_users', count(*)::int FROM app_users
    UNION ALL SELECT 'facilities', count(*)::int FROM facilities
    UNION ALL SELECT 'rooms', count(*)::int FROM rooms
    UNION ALL SELECT 'equipment', count(*)::int FROM equipment
    UNION ALL SELECT 'bookings', count(*)::int FROM bookings
    UNION ALL SELECT 'booking_equipment', count(*)::int FROM booking_equipment
    UNION ALL SELECT 'maintenance_requests', count(*)::int FROM maintenance_requests
    UNION ALL SELECT 'maintenance_updates', count(*)::int FROM maintenance_updates
    UNION ALL SELECT 'staff_assignments', count(*)::int FROM staff_assignments
    UNION ALL SELECT 'activity_logs', count(*)::int FROM activity_logs
    UNION ALL SELECT 'login_attempts', count(*)::int FROM login_attempts
    UNION ALL SELECT 'user_sessions', count(*)::int FROM user_sessions
  `);

  console.log('\nDatabase summary');
  console.log(`  tables: ${c.tables}   views: ${c.views}   triggers: ${c.triggers}   procedure: ${c.procedures}   named indexes: ${c.named_indexes}`);
  console.log(`  roles: ${rolesApplied ? 'applied (campus_admin, campus_staff, campus_student + cf_* logins)' : 'not applied'}`);
  console.log('\nRow counts');
  for (let i = 0; i < rows.rows.length; i += 2) {
    const left = rows.rows[i];
    const right = rows.rows[i + 1];
    const pad = (text, width) => String(text).padEnd(width);
    console.log(`  ${pad(left.name, 22)} ${String(left.n).padStart(3)}${right ? `      ${pad(right.name, 22)} ${String(right.n).padStart(3)}` : ''}`);
  }

  const hashes = await client.query(`
    SELECT count(*)::int AS total,
           count(*) FILTER (WHERE password_hash LIKE '$argon2id$%')::int AS argon2id
    FROM app_users
  `);
  console.log(`\nPasswords: ${hashes.rows[0].argon2id}/${hashes.rows[0].total} accounts use Argon2id hashes (no plain-text passwords stored).`);
  console.log('\nNext steps:');
  console.log('  1. Keep your Neon DATABASE_URL in .env (never commit .env)');
  console.log('  2. Run: npm start  →  http://localhost:3000');
  console.log('  3. Sign in with a demo account from the sign-in page');
  console.log('  4. Run: npm run verify  and  npm run db:explain (optional evidence)');
} catch (error) {
  console.error(`\nSetup failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
