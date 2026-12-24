import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';
import { reportCatalog } from '../src/reportCatalog.js';

dotenv.config({ quiet: true });

const { Client } = pg;
const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.error('DATABASE_URL is not set. Add it to .env before running verification.');
  process.exit(1);
}

const isLocal = /localhost|127\.0\.0\.1|sslmode=disable/i.test(connectionString);
const client = new Client({
  connectionString,
  ssl: isLocal ? false : { rejectUnauthorized: true },
  options: '-c search_path=campusflow,public',
});

const results = [];
function record(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
}
function section(title) {
  console.log(`\n${title}`);
}
async function simpleCheck(name, fn) {
  try {
    const detail = await fn();
    record(name, true, detail || '');
  } catch (error) {
    record(name, false, error.message);
  }
}
async function expectDbError(sql, params, { codes, messageRe }) {
  await client.query('SAVEPOINT expected_error');
  let error = null;
  try {
    await client.query(sql, params);
  } catch (caught) {
    error = caught;
  }
  await client.query('ROLLBACK TO SAVEPOINT expected_error');
  await client.query('RELEASE SAVEPOINT expected_error');
  if (!error) throw new Error(`Expected a database error (${codes?.join('/') || 'any'}) but the statement succeeded.`);
  const codeOk = !codes || codes.includes(error.code);
  const msgOk = !messageRe || messageRe.test(error.message);
  if (!codeOk || !msgOk) throw new Error(`Unexpected database error: code=${error.code}, message=${error.message}`);
  return error;
}
async function txCheck(name, fn) {
  await client.query('BEGIN');
  try {
    const detail = await fn();
    await client.query('ROLLBACK');
    record(name, true, detail || '');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    record(name, false, error.message);
  }
}
async function info(name, detail) {
  console.log(`  – ${name}${detail ? ` — ${detail}` : ''}`);
}

let tempBookingIds = [];
async function cleanupTestBookings(ids) {
  for (const id of ids) {
    await client.query(`DELETE FROM activity_logs WHERE table_name = 'bookings' AND record_id = $1`, [id]);
    await client.query(`DELETE FROM bookings WHERE booking_id = $1`, [id]);
  }
}

try {
  await client.connect();
  const who = await client.query(`SELECT current_database() AS db, current_setting('server_version') AS version`);
  console.log(`CampusFlow database verification — ${who.rows[0].db} · PostgreSQL ${who.rows[0].version.split(' ')[0]}`);

  // -------------------------------------------------------------------------
  section('Schema objects');
  await simpleCheck('13 core tables exist', async () => {
    const expected = ['activity_logs', 'app_users', 'booking_equipment', 'bookings', 'departments', 'equipment',
      'facilities', 'login_attempts', 'maintenance_requests', 'maintenance_updates', 'rooms', 'staff_assignments', 'user_sessions'];
    const { rows } = await client.query(`SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'campusflow' AND table_type = 'BASE TABLE' ORDER BY table_name`);
    const actual = rows.map((row) => row.table_name);
    const missing = expected.filter((name) => !actual.includes(name));
    if (missing.length || actual.length !== expected.length) throw new Error(`Tables found: ${actual.length}; missing: ${missing.join(', ') || 'none'}`);
    return `${actual.length} tables including login_attempts and user_sessions`;
  });
  await simpleCheck('3 reporting views exist and return rows', async () => {
    const views = ['public_facility_view', 'booking_overview_view', 'maintenance_dashboard_view'];
    const parts = [];
    for (const view of views) {
      const { rows } = await client.query(`SELECT count(*)::int AS n FROM ${view}`);
      if (rows[0].n === 0) throw new Error(`${view} returned no rows`);
      parts.push(`${view}=${rows[0].n}`);
    }
    return parts.join(', ');
  });
  await simpleCheck('5 named triggers exist', async () => {
    const { rows } = await client.query(`
      SELECT t.tgname FROM pg_trigger t
      JOIN pg_class c ON c.oid = t.tgrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'campusflow' AND NOT t.tgisinternal ORDER BY t.tgname`);
    const names = rows.map((row) => row.tgname);
    const required = ['before_booking_insert', 'before_booking_update', 'before_maintenance_insert', 'after_booking_insert', 'after_maintenance_update'];
    const missing = required.filter((name) => !names.includes(name));
    if (missing.length) throw new Error(`Missing triggers: ${missing.join(', ')}`);
    return names.join(', ');
  });
  await simpleCheck('Stored procedure sp_approve_booking exists', async () => {
    const { rows } = await client.query(`
      SELECT p.proname, p.prosecdef, pg_get_function_identity_arguments(p.oid) AS args
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'campusflow' AND p.proname = 'sp_approve_booking'`);
    if (rows.length !== 1) throw new Error('Procedure not found');
    return `sp_approve_booking(${rows[0].args})`;
  });
  await simpleCheck('3 performance indexes exist', async () => {
    const required = ['idx_booking_status', 'idx_booking_room_date', 'idx_maintenance_status'];
    const { rows } = await client.query(`SELECT indexname FROM pg_indexes WHERE schemaname = 'campusflow'`);
    const names = rows.map((row) => row.indexname);
    const missing = required.filter((name) => !names.includes(name));
    if (missing.length) throw new Error(`Missing indexes: ${missing.join(', ')}`);
    return required.join(', ');
  });
  await simpleCheck('Roles and login users exist', async () => {
    const required = ['campus_admin', 'campus_staff', 'campus_student', 'cf_admin', 'cf_staff', 'cf_student'];
    const { rows } = await client.query(`SELECT rolname, rolcanlogin FROM pg_roles WHERE rolname = ANY($1)`, [required]);
    const names = rows.map((row) => row.rolname);
    const missing = required.filter((name) => !names.includes(name));
    if (missing.length) throw new Error(`Missing roles: ${missing.join(', ')} — run sql/05_roles.sql`);
    const logins = rows.filter((row) => row.rolcanlogin && row.rolname.startsWith('cf_')).map((row) => row.rolname);
    if (logins.length !== 3) throw new Error('Login users cf_admin/cf_staff/cf_student are incomplete');
    return 'campus_admin, campus_staff, campus_student + cf_admin, cf_staff, cf_student';
  });

  // -------------------------------------------------------------------------
  section('Seed data and authentication storage');
  await simpleCheck('Seed row counts are present', async () => {
    const { rows } = await client.query(`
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
      UNION ALL SELECT 'activity_logs', count(*)::int FROM activity_logs`);
    const minimums = {
      departments: 15, app_users: 30, facilities: 15, rooms: 30, equipment: 30, bookings: 50,
      booking_equipment: 40, maintenance_requests: 20, maintenance_updates: 30, staff_assignments: 20, activity_logs: 230,
    };
    const short = rows.filter((row) => row.n < minimums[row.name]);
    if (short.length) throw new Error(`Below seed count: ${short.map((row) => `${row.name}=${row.n}`).join(', ')}`);
    return rows.map((row) => `${row.name}=${row.n}`).join(', ');
  });
  await simpleCheck('All 30 passwords are stored as Argon2id hashes', async () => {
    const { rows } = await client.query(`
      SELECT count(*)::int AS total,
             count(*) FILTER (WHERE password_hash LIKE '$argon2id$%')::int AS argon2id
      FROM app_users`);
    if (rows[0].total !== 30 || rows[0].argon2id !== rows[0].total) throw new Error(`Only ${rows[0].argon2id}/${rows[0].total} are Argon2id`);
    return `${rows[0].argon2id}/${rows[0].total} hashes start with $argon2id$`;
  });
  await simpleCheck('No plain-text password column exists', async () => {
    const { rows } = await client.query(`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'campusflow' AND table_name = 'app_users'
        AND column_name ILIKE '%password%'`);
    const names = rows.map((row) => row.column_name);
    if (names.includes('password') || names.some((name) => name !== 'password_hash')) {
      throw new Error(`Unexpected password columns: ${names.join(', ')}`);
    }
    if (!names.includes('password_hash')) throw new Error('password_hash column is missing');
    return 'only app_users.password_hash exists';
  });
  await simpleCheck('Sessions store SHA-256 token hashes, not raw tokens', async () => {
    const columns = await client.query(`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'campusflow' AND table_name = 'user_sessions'`);
    const names = columns.rows.map((row) => row.column_name);
    if (!names.includes('token_hash') || names.some((name) => /token/.test(name) && name !== 'token_hash')) {
      throw new Error(`Unexpected token columns: ${names.join(', ')}`);
    }
    const { rows } = await client.query(`
      SELECT count(*)::int AS total,
             count(*) FILTER (WHERE length(token_hash) <> 64)::int AS bad_length
      FROM user_sessions`);
    if (rows[0].bad_length > 0) throw new Error(`${rows[0].bad_length} session rows have a non-64-character hash`);
    return `${rows[0].total} existing sessions, all 64-char hashes (0 sessions on a fresh seed)`;
  });

  // -------------------------------------------------------------------------
  section('Constraints');
  await txCheck('CHECK chk_room_capacity rejects capacity 0', async () => {
    const error = await expectDbError(`UPDATE rooms SET capacity = 0 WHERE room_id = (SELECT min(room_id) FROM rooms)`, [], {
      codes: ['23514'], messageRe: /chk_room_capacity/,
    });
    return `SQLSTATE ${error.code} (${error.constraint})`;
  });
  await txCheck('CHECK chk_booking_time rejects end <= start', async () => {
    const info = await client.query(`SELECT (SELECT min(user_id) FROM app_users WHERE account_status = 'ACTIVE') AS uid,
      (SELECT min(room_id) FROM rooms) AS rid, to_char(CURRENT_DATE + 400, 'YYYY-MM-DD') AS d`);
    const { uid, rid, d } = info.rows[0];
    const error = await expectDbError(`INSERT INTO bookings (user_id, room_id, booking_date, start_time, end_time, purpose)
      VALUES ($1, $2, $3, '10:00', '09:00', 'Constraint verification')`, [uid, rid, d], {
      codes: ['23514'], messageRe: /chk_booking_time/,
    });
    return `SQLSTATE ${error.code} (${error.constraint})`;
  });
  await txCheck('UNIQUE uq_user_email rejects a duplicate email', async () => {
    const pair = await client.query(`SELECT min(user_id) AS a, max(user_id) AS b FROM app_users`);
    const { a, b } = pair.rows[0];
    const error = await expectDbError(`UPDATE app_users SET email = (SELECT email FROM app_users WHERE user_id = $2) WHERE user_id = $1`, [a, b], {
      codes: ['23505'], messageRe: /uq_user_email/,
    });
    return `SQLSTATE ${error.code} (${error.constraint})`;
  });
  await txCheck('FOREIGN KEY fk_booking_user rejects an unknown requester', async () => {
    const info = await client.query(`SELECT (SELECT min(room_id) FROM rooms) AS rid, to_char(CURRENT_DATE + 401, 'YYYY-MM-DD') AS d`);
    const error = await expectDbError(`INSERT INTO bookings (user_id, room_id, booking_date, start_time, end_time, purpose)
      VALUES (999999, $1, $2, '09:00', '10:00', 'Foreign key verification')`, [info.rows[0].rid, info.rows[0].d], {
      codes: ['23503'], messageRe: /fk_booking_user/,
    });
    return `SQLSTATE ${error.code} (${error.constraint})`;
  });

  // -------------------------------------------------------------------------
  section('Triggers');
  await txCheck('before_booking_insert blocks a conflicting CONFIRMED insert', async () => {
    const existing = await client.query(`
      SELECT room_id, to_char(booking_date, 'YYYY-MM-DD') AS d, to_char(start_time, 'HH24:MI') AS s, to_char(end_time, 'HH24:MI') AS e
      FROM bookings WHERE booking_status = 'CONFIRMED' ORDER BY booking_id LIMIT 1`);
    if (existing.rows.length === 0) throw new Error('No confirmed booking exists to test against');
    const b = existing.rows[0];
    const uid = (await client.query(`SELECT min(user_id) AS id FROM app_users WHERE account_status = 'ACTIVE'`)).rows[0].id;
    const error = await expectDbError(`INSERT INTO bookings (user_id, room_id, booking_date, start_time, end_time, purpose, booking_status)
      VALUES ($1, $2, $3, $4, $5, 'Overlap verification', 'CONFIRMED')`, [uid, b.room_id, b.d, b.s, b.e], {
      codes: ['45000'], messageRe: /Room already has a confirmed booking in this time slot/,
    });
    return `SQLSTATE ${error.code}: ${error.message}`;
  });
  await txCheck('before_booking_update blocks PENDING → CONFIRMED overlap', async () => {
    const info = await client.query(`SELECT (SELECT min(room_id) FROM rooms) AS rid,
      (SELECT min(user_id) FROM app_users WHERE account_status = 'ACTIVE') AS uid,
      to_char(CURRENT_DATE + 402, 'YYYY-MM-DD') AS d`);
    const { rid, uid, d } = info.rows[0];
    await client.query(`INSERT INTO bookings (user_id, room_id, booking_date, start_time, end_time, purpose, booking_status)
      VALUES ($1, $2, $3, '10:00', '11:00', 'Held slot for update trigger', 'CONFIRMED')`, [uid, rid, d]);
    const pending = await client.query(`INSERT INTO bookings (user_id, room_id, booking_date, start_time, end_time, purpose, booking_status)
      VALUES ($1, $2, $3, '10:00', '11:00', 'Pending request for update trigger', 'PENDING') RETURNING booking_id`, [uid, rid, d]);
    const error = await expectDbError(`UPDATE bookings SET booking_status = 'CONFIRMED' WHERE booking_id = $1`, [pending.rows[0].booking_id], {
      codes: ['45000'], messageRe: /Room already has a confirmed booking in this time slot/,
    });
    return `SQLSTATE ${error.code}: ${error.message}`;
  });
  await txCheck('before_maintenance_insert rejects an invalid priority', async () => {
    const info = await client.query(`SELECT (SELECT min(user_id) FROM app_users) AS uid, (SELECT min(room_id) FROM rooms) AS rid`);
    const error = await expectDbError(`INSERT INTO maintenance_requests (submitted_by, room_id, issue_title, issue_description, priority)
      VALUES ($1, $2, 'Trigger verification', 'Invalid priority should be rejected by the trigger.', 'URGENT')`,
    [info.rows[0].uid, info.rows[0].rid], { codes: ['45000'], messageRe: /Invalid maintenance priority/ });
    return `SQLSTATE ${error.code}: ${error.message}`;
  });
  await txCheck('after_booking_insert writes a BOOKING_CREATED audit row', async () => {
    const info = await client.query(`SELECT (SELECT min(room_id) FROM rooms) AS rid,
      (SELECT min(user_id) FROM app_users WHERE account_status = 'ACTIVE') AS uid,
      to_char(CURRENT_DATE + 403, 'YYYY-MM-DD') AS d`);
    const { rid, uid, d } = info.rows[0];
    const inserted = await client.query(`INSERT INTO bookings (user_id, room_id, booking_date, start_time, end_time, purpose)
      VALUES ($1, $2, $3, '09:00', '10:00', 'Audit trigger verification') RETURNING booking_id`, [uid, rid, d]);
    const { rows } = await client.query(`SELECT action_type, user_id FROM activity_logs
      WHERE table_name = 'bookings' AND record_id = $1`, [inserted.rows[0].booking_id]);
    if (rows.length !== 1 || rows[0].action_type !== 'BOOKING_CREATED' || rows[0].user_id !== uid) {
      throw new Error(`Unexpected audit rows: ${JSON.stringify(rows)}`);
    }
    return `booking #${inserted.rows[0].booking_id} → activity_logs BOOKING_CREATED (user ${uid})`;
  });
  await txCheck('after_maintenance_update logs the acting user', async () => {
    const info = await client.query(`SELECT (SELECT min(user_id) FROM app_users WHERE user_type = 'ADMIN' AND account_status = 'ACTIVE') AS admin,
      (SELECT min(user_id) FROM app_users) AS uid, (SELECT min(room_id) FROM rooms) AS rid`);
    const { admin, uid, rid } = info.rows[0];
    if (!admin) throw new Error('No active admin exists');
    const inserted = await client.query(`INSERT INTO maintenance_requests (submitted_by, room_id, issue_title, issue_description, priority)
      VALUES ($1, $2, 'Status trigger verification', 'Checks the audit trigger.', 'MEDIUM') RETURNING request_id`, [uid, rid]);
    const requestId = inserted.rows[0].request_id;
    await client.query(`SELECT set_config('app.activity_user_id', $1, true)`, [String(admin)]);
    await client.query(`UPDATE maintenance_requests SET request_status = 'ASSIGNED' WHERE request_id = $1`, [requestId]);
    const { rows } = await client.query(`SELECT action_type, user_id, action_description FROM activity_logs
      WHERE table_name = 'maintenance_requests' AND record_id = $1 AND action_type = 'MAINTENANCE_STATUS_CHANGED'`, [requestId]);
    if (rows.length !== 1 || rows[0].user_id !== admin) throw new Error(`Unexpected audit rows: ${JSON.stringify(rows)}`);
    return `request #${requestId} → ${rows[0].action_description} (actor ${rows[0].user_id})`;
  });

  // -------------------------------------------------------------------------
  section('Stored procedure sp_approve_booking');
  const refs = await client.query(`
    SELECT
      (SELECT min(user_id) FROM app_users WHERE user_type = 'ADMIN' AND account_status = 'ACTIVE') AS admin_id,
      (SELECT min(user_id) FROM app_users WHERE user_type <> 'ADMIN' AND account_status = 'ACTIVE') AS non_admin_id,
      (SELECT min(room_id) FROM rooms) AS room_id,
      to_char(CURRENT_DATE + 3650, 'YYYY-MM-DD') AS test_date,
      (SELECT min(booking_id) FROM bookings WHERE booking_status = 'CONFIRMED') AS confirmed_id
  `);
  const { admin_id: adminId, non_admin_id: nonAdminId, room_id: roomId, test_date: testDate, confirmed_id: confirmedId } = refs.rows[0];
  const baseline = (await client.query(`
    SELECT (SELECT count(*) FROM bookings)::int AS bookings,
           (SELECT count(*) FROM activity_logs)::int AS logs`)).rows[0];

  async function callProcedure(bookingId, staffId) {
    const result = await client.query(`CALL sp_approve_booking($1, $2, NULL)`, [bookingId, staffId]);
    return result.rows[0].p_result;
  }

  try {
    await simpleCheck('Approves a valid PENDING booking and records the approver', async () => {
      const inserted = await client.query(`INSERT INTO bookings (user_id, room_id, booking_date, start_time, end_time, purpose)
        VALUES ($1, $2, $3, '08:00', '09:00', 'Verification approval test') RETURNING booking_id`, [nonAdminId, roomId, testDate]);
      const id = inserted.rows[0].booking_id;
      tempBookingIds.push(id);
      const result = await callProcedure(id, adminId);
      const row = (await client.query(`SELECT booking_status, approved_by FROM bookings WHERE booking_id = $1`, [id])).rows[0];
      if (result !== 'CONFIRMED' || row.booking_status !== 'CONFIRMED' || row.approved_by !== adminId) {
        throw new Error(`Unexpected result: ${JSON.stringify({ result, row })}`);
      }
      await cleanupTestBookings([id]);
      tempBookingIds = tempBookingIds.filter((value) => value !== id);
      return `p_result=CONFIRMED; booking #${id} approved by user ${adminId}`;
    });

    await simpleCheck('Rejects a non-admin approver and rolls back', async () => {
      const inserted = await client.query(`INSERT INTO bookings (user_id, room_id, booking_date, start_time, end_time, purpose)
        VALUES ($1, $2, $3, '09:00', '10:00', 'Verification bad approver test') RETURNING booking_id`, [nonAdminId, roomId, testDate]);
      const id = inserted.rows[0].booking_id;
      tempBookingIds.push(id);
      const result = await callProcedure(id, nonAdminId);
      const row = (await client.query(`SELECT booking_status, approved_by FROM bookings WHERE booking_id = $1`, [id])).rows[0];
      if (result !== 'ROLLED BACK: Approver is not an active administrator.' || row.booking_status !== 'PENDING' || row.approved_by !== null) {
        throw new Error(`Unexpected result: ${JSON.stringify({ result, row })}`);
      }
      await cleanupTestBookings([id]);
      tempBookingIds = tempBookingIds.filter((value) => value !== id);
      return `p_result="${result}"; booking stayed PENDING`;
    });

    await simpleCheck('Rejects a conflicting slot and rolls back', async () => {
      const pending = await client.query(`INSERT INTO bookings (user_id, room_id, booking_date, start_time, end_time, purpose)
        VALUES ($1, $2, $3, '10:00', '11:00', 'Verification conflict test A') RETURNING booking_id`, [nonAdminId, roomId, testDate]);
      const pendingId = pending.rows[0].booking_id;
      tempBookingIds.push(pendingId);
      const held = await client.query(`INSERT INTO bookings (user_id, room_id, booking_date, start_time, end_time, purpose, booking_status)
        VALUES ($1, $2, $3, '10:00', '11:00', 'Verification conflict test B', 'CONFIRMED') RETURNING booking_id`, [nonAdminId, roomId, testDate]);
      const heldId = held.rows[0].booking_id;
      tempBookingIds.push(heldId);
      const result = await callProcedure(pendingId, adminId);
      const row = (await client.query(`SELECT booking_status, approved_by FROM bookings WHERE booking_id = $1`, [pendingId])).rows[0];
      if (result !== 'ROLLED BACK: Room already has a confirmed booking in this time slot.' || row.booking_status !== 'PENDING' || row.approved_by !== null) {
        throw new Error(`Unexpected result: ${JSON.stringify({ result, row })}`);
      }
      await cleanupTestBookings([pendingId, heldId]);
      tempBookingIds = tempBookingIds.filter((value) => value !== pendingId && value !== heldId);
      return `p_result="${result}"; booking stayed PENDING`;
    });

    await simpleCheck('Rejects an already confirmed booking', async () => {
      if (!confirmedId) throw new Error('No confirmed booking exists in the seed data');
      const result = await callProcedure(confirmedId, adminId);
      if (result !== 'ROLLED BACK: Booking is already CONFIRMED.') throw new Error(`Unexpected result: ${result}`);
      return `p_result="${result}" (booking #${confirmedId})`;
    });

    await simpleCheck('Rejects an unknown booking', async () => {
      const result = await callProcedure(999999999, adminId);
      if (result !== 'ROLLED BACK: Booking not found.') throw new Error(`Unexpected result: ${result}`);
      return `p_result="${result}"`;
    });
  } finally {
    if (tempBookingIds.length > 0) await cleanupTestBookings(tempBookingIds).catch(() => {});
  }

  await simpleCheck('Verification leaves seed row counts unchanged', async () => {
    const after = (await client.query(`
      SELECT (SELECT count(*) FROM bookings)::int AS bookings,
             (SELECT count(*) FROM activity_logs)::int AS logs`)).rows[0];
    if (after.bookings !== baseline.bookings || after.logs !== baseline.logs) {
      throw new Error(`Counts changed: before ${JSON.stringify(baseline)}, after ${JSON.stringify(after)}`);
    }
    return `bookings=${after.bookings}, activity_logs=${after.logs}`;
  });

  // -------------------------------------------------------------------------
  section('Roles, GRANT and REVOKE');
  await simpleCheck('Privilege catalog matches the intended role split', async () => {
    const { rows } = await client.query(`
      SELECT
        has_table_privilege('campus_student', 'campusflow.public_facility_view', 'SELECT') AS student_view,
        has_table_privilege('campus_student', 'campusflow.bookings', 'SELECT') AS student_read_bookings,
        has_any_column_privilege('campus_student', 'campusflow.bookings', 'INSERT') AS student_insert_bookings,
        has_table_privilege('campus_student', 'campusflow.bookings', 'UPDATE') AS student_update_bookings,
        has_table_privilege('campus_student', 'campusflow.app_users', 'SELECT') AS student_read_users,
        has_table_privilege('campus_student', 'campusflow.login_attempts', 'SELECT') AS student_read_attempts,
        has_table_privilege('campus_student', 'campusflow.user_sessions', 'SELECT') AS student_read_sessions,
        has_function_privilege('campus_student', 'campusflow.sp_approve_booking(integer,integer,text)', 'EXECUTE') AS student_exec_proc,

        has_table_privilege('campus_staff', 'campusflow.bookings', 'SELECT') AS staff_read_bookings,
        has_table_privilege('campus_staff', 'campusflow.bookings', 'INSERT') AS staff_insert_bookings,
        has_table_privilege('campus_staff', 'campusflow.bookings', 'DELETE') AS staff_delete_bookings,
        has_table_privilege('campus_staff', 'campusflow.maintenance_requests', 'UPDATE') AS staff_update_maintenance,
        has_column_privilege('campus_staff', 'campusflow.app_users', 'full_name', 'SELECT') AS staff_read_name,
        has_column_privilege('campus_staff', 'campusflow.app_users', 'phone', 'SELECT') AS staff_read_phone,
        has_column_privilege('campus_staff', 'campusflow.app_users', 'password_hash', 'SELECT') AS staff_read_hash,
        has_table_privilege('campus_staff', 'campusflow.activity_logs', 'SELECT') AS staff_read_logs,
        has_table_privilege('campus_staff', 'campusflow.activity_logs', 'INSERT') AS staff_insert_logs,
        has_table_privilege('campus_staff', 'campusflow.activity_logs', 'UPDATE') AS staff_update_logs,
        has_table_privilege('campus_staff', 'campusflow.activity_logs', 'DELETE') AS staff_delete_logs,
        has_table_privilege('campus_staff', 'campusflow.login_attempts', 'SELECT') AS staff_read_attempts,
        has_table_privilege('campus_staff', 'campusflow.user_sessions', 'SELECT') AS staff_read_sessions,
        has_function_privilege('campus_staff', 'campusflow.sp_approve_booking(integer,integer,text)', 'EXECUTE') AS staff_exec_proc,

        has_table_privilege('campus_admin', 'campusflow.app_users', 'SELECT') AS admin_read_users,
        has_table_privilege('campus_admin', 'campusflow.login_attempts', 'SELECT') AS admin_read_attempts,
        has_table_privilege('campus_admin', 'campusflow.user_sessions', 'SELECT') AS admin_read_sessions,
        has_table_privilege('campus_admin', 'campusflow.bookings', 'DELETE') AS admin_delete_bookings,
        has_function_privilege('campus_admin', 'campusflow.sp_approve_booking(integer,integer,text)', 'EXECUTE') AS admin_exec_proc
    `);
    const p = rows[0];
    const expected = {
      student_view: true, student_read_bookings: false, student_insert_bookings: true, student_update_bookings: false,
      student_read_users: false, student_read_attempts: false, student_read_sessions: false, student_exec_proc: false,
      staff_read_bookings: true, staff_insert_bookings: true, staff_delete_bookings: false, staff_update_maintenance: true,
      staff_read_name: true, staff_read_phone: false, staff_read_hash: false, staff_read_logs: false, staff_insert_logs: true,
      staff_update_logs: false, staff_delete_logs: false,
      staff_read_attempts: false, staff_read_sessions: false, staff_exec_proc: true,
      admin_read_users: true, admin_read_attempts: true, admin_read_sessions: true, admin_delete_bookings: true, admin_exec_proc: true,
    };
    const wrong = Object.entries(expected).filter(([key, value]) => p[key] !== value);
    if (wrong.length) throw new Error(`Mismatched privileges: ${wrong.map(([key]) => `${key}=${p[key]} (want ${expected[key]})`).join(', ')}`);
    return 'student, staff and admin privileges all match the intended policy';
  });

  async function roleTest(name, role, fn) {
    await client.query('BEGIN');
    let canSet = true;
    try {
      await client.query(`SET LOCAL ROLE ${role}`);
    } catch {
      canSet = false;
    }
    if (!canSet) {
      await client.query('ROLLBACK');
      await info(`${name} (live SET ROLE)`, `skipped — current user cannot SET ROLE ${role}; catalog checks above cover it`);
      return;
    }
    try {
      const detail = await fn();
      await client.query('ROLLBACK');
      record(name, true, detail);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      record(name, false, error.message);
    }
  }

  await roleTest('campus_student can read the public view and submit a booking only', 'campus_student', async () => {
    const view = await client.query(`SELECT count(*)::int AS n FROM public_facility_view`);
    if (view.rows[0].n === 0) throw new Error('public_facility_view returned no rows');
    await expectDbError(`SELECT count(*) FROM bookings`, [], { codes: ['42501'] });
    await expectDbError(`SELECT count(*) FROM app_users`, [], { codes: ['42501'] });
    await expectDbError(`SELECT count(*) FROM activity_logs`, [], { codes: ['42501'] });
    await expectDbError(`SELECT count(*) FROM user_sessions`, [], { codes: ['42501'] });
    const infoRow = await client.query(`SELECT 2 AS uid, 1 AS rid, to_char(CURRENT_DATE + 3651, 'YYYY-MM-DD') AS d`);
    const { uid, rid, d } = infoRow.rows[0];
    // No RETURNING here: the student role has column-level INSERT but no SELECT on bookings.
    const inserted = await client.query(`INSERT INTO bookings (user_id, room_id, booking_date, start_time, end_time, purpose)
      VALUES ($1, $2, $3, '11:00', '12:00', 'Role test booking')`, [uid, rid, d]);
    if (inserted.rowCount !== 1) throw new Error('Student insert did not add one row');
    return 'view readable; bookings/app_users/activity_logs/sessions denied; INSERT booking + SECURITY DEFINER audit trigger work';
  });

  await roleTest('campus_staff gets operational access without sensitive columns or audit access', 'campus_staff', async () => {
    const names = await client.query(`SELECT full_name, email FROM app_users LIMIT 1`);
    if (names.rows.length !== 1) throw new Error('Staff cannot read name and email');
    await expectDbError(`SELECT phone FROM app_users LIMIT 1`, [], { codes: ['42501'] });
    await expectDbError(`SELECT password_hash FROM app_users LIMIT 1`, [], { codes: ['42501'] });
    await expectDbError(`SELECT count(*) FROM activity_logs`, [], { codes: ['42501'] });
    await expectDbError(`SELECT count(*) FROM login_attempts`, [], { codes: ['42501'] });
    await expectDbError(`SELECT count(*) FROM user_sessions`, [], { codes: ['42501'] });
    await expectDbError(`UPDATE activity_logs SET action_description = 'changed'`, [], { codes: ['42501'] });
    await expectDbError(`DELETE FROM activity_logs`, [], { codes: ['42501'] });
    const inserted = await client.query(`INSERT INTO bookings (user_id, room_id, booking_date, start_time, end_time, purpose)
      VALUES (2, 1, to_char(CURRENT_DATE + 3651, 'YYYY-MM-DD')::date, '13:00', '14:00', 'Staff role test booking') RETURNING booking_id`);
    if (!inserted.rows[0].booking_id) throw new Error('Staff insert did not return an id');
    return 'name/email readable; phone, password_hash, audit reads/updates/deletes, login and session tables denied; INSERT booking + SECURITY DEFINER audit trigger work';
  });

  await roleTest('campus_admin can read authentication tables and manage all records', 'campus_admin', async () => {
    const attempts = await client.query(`SELECT count(*)::int AS n FROM login_attempts`);
    const sessions = await client.query(`SELECT count(*)::int AS n FROM user_sessions`);
    const users = await client.query(`SELECT count(*)::int AS n FROM app_users`);
    return `login_attempts=${attempts.rows[0].n}, user_sessions=${sessions.rows[0].n}, app_users=${users.rows[0].n}`;
  });

  // -------------------------------------------------------------------------
  section('Report queries (sql/06_queries.sql)');
  for (const item of reportCatalog) {
    await simpleCheck(`Query ${String(item.id).padStart(2, '0')} — ${item.title} [${item.technique}]`, async () => {
      const result = await client.query(item.sql);
      return `${result.rowCount} row${result.rowCount === 1 ? '' : 's'}`;
    });
  }

  // -------------------------------------------------------------------------
  const failed = results.filter((entry) => !entry.ok);
  console.log(`\nResult: ${results.length - failed.length}/${results.length} checks passed${failed.length ? `, ${failed.length} failed` : ''}.`);
  if (failed.length) {
    console.log('Failed checks:');
    for (const entry of failed) console.log(`  ✗ ${entry.name} — ${entry.detail}`);
    process.exitCode = 1;
  }
} catch (error) {
  console.error(`\nVerification could not complete: ${error.message}`);
  process.exitCode = 1;
} finally {
  await cleanupTestBookings(tempBookingIds).catch(() => {});
  await client.end().catch(() => {});
}
