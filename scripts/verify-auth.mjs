import crypto from 'node:crypto';
import dotenv from 'dotenv';
import pg from 'pg';

dotenv.config({ quiet: true });

const BASE = process.env.APP_URL || 'http://localhost:3000';
const DATABASE_URL = process.env.DATABASE_URL;

const results = [];
function record(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
}
async function check(name, fn) {
  try {
    const detail = await fn();
    record(name, true, detail || '');
  } catch (error) {
    record(name, false, error.message);
  }
}
function section(title) {
  console.log(`\n${title}`);
}
function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function request(path, { method = 'GET', body, cookie } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  let response;
  try {
    response = await fetch(`${BASE}${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch {
    throw new Error(`Cannot reach ${BASE}. Start the server with "npm start" before running this check.`);
  }
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  return { status: response.status, headers: response.headers, data, setCookies: response.headers.getSetCookie?.() || [] };
}

function sessionCookie(response) {
  const header = response.setCookies.find((value) => value.startsWith('campusflow_session='));
  if (!header) throw new Error('No campusflow_session Set-Cookie header');
  return { header, cookie: header.split(';')[0], token: header.split(';')[0].slice('campusflow_session='.length) };
}

let db = null;
if (DATABASE_URL) {
  const isLocal = /localhost|127\.0\.0\.1|sslmode=disable/i.test(DATABASE_URL);
  db = new pg.Client({
    connectionString: DATABASE_URL,
    ssl: isLocal ? false : { rejectUnauthorized: true },
    options: '-c search_path=campusflow,public',
  });
  await db.connect().catch(() => { db = null; });
}

const UNKNOWN_EMAIL = `rate.limit.${Date.now()}@uiu.ac.bd`;
const RATE_LIMITED_EMAILS = [];

try {
  console.log(`CampusFlow authentication verification — ${BASE}`);
  console.log(`Database inspection: ${db ? 'enabled' : 'skipped (DATABASE_URL not set or unreachable)'}`);

  section('Anonymous access and account status');
  await check('GET /api/health reports the database online', async () => {
    const res = await request('/api/health');
    assert(res.status === 200 && res.data.ok === true, `Unexpected health response: ${res.status} ${JSON.stringify(res.data)}`);
    return `${res.data.database} · PostgreSQL ${String(res.data.version).split(' ')[0]} · ${res.data.table_count} tables`;
  });
  await check('GET /api/bootstrap is rejected without a session (401)', async () => {
    const res = await request('/api/bootstrap');
    assert(res.status === 401, `Expected 401, got ${res.status}`);
    assert(res.setCookies.length === 0, 'Anonymous response set a cookie');
    return res.data.error;
  });
  await check('Inactive account cannot sign in (403)', async () => {
    const res = await request('/api/auth/login', { method: 'POST', body: { email: 'rubaiya.karim@uiu.ac.bd', password: 'CampusFlow#2026' } });
    assert(res.status === 403, `Expected 403, got ${res.status}: ${JSON.stringify(res.data)}`);
    assert(/inactive/i.test(res.data.error || ''), `Unexpected message: ${res.data.error}`);
    assert(res.setCookies.length === 0, 'Inactive login set a cookie');
    return res.data.error;
  });
  await check('Suspended account cannot sign in (403)', async () => {
    const res = await request('/api/auth/login', { method: 'POST', body: { email: 'sumaiya.afrin@uiu.ac.bd', password: 'CampusFlow#2026' } });
    assert(res.status === 403, `Expected 403, got ${res.status}: ${JSON.stringify(res.data)}`);
    assert(/suspended/i.test(res.data.error || ''), `Unexpected message: ${res.data.error}`);
    assert(res.setCookies.length === 0, 'Suspended login set a cookie');
    return res.data.error;
  });

  section('Password verification and login-attempt tracking');
  await check('Wrong password returns 401 without revealing account existence', async () => {
    const res = await request('/api/auth/login', { method: 'POST', body: { email: 'nusrat.jahan@uiu.ac.bd', password: 'WrongPassword#1' } });
    assert(res.status === 401, `Expected 401, got ${res.status}`);
    assert(/Email or password is incorrect/.test(res.data.error || ''), `Unexpected message: ${res.data.error}`);
    assert(res.setCookies.length === 0, 'Failed login set a cookie');
    return res.data.error;
  });
  await check('Unknown email returns the same 401 message (no account enumeration)', async () => {
    const res = await request('/api/auth/login', { method: 'POST', body: { email: UNKNOWN_EMAIL, password: 'WrongPassword#1' } });
    assert(res.status === 401, `Expected 401, got ${res.status}`);
    assert(/Email or password is incorrect/.test(res.data.error || ''), `Unexpected message: ${res.data.error}`);
    return res.data.error;
  });
  await check('Six failed attempts trigger the 15-minute rate limit (429)', async () => {
    RATE_LIMITED_EMAILS.push(UNKNOWN_EMAIL);
    const statuses = [];
    for (let i = 0; i < 6; i += 1) {
      const res = await request('/api/auth/login', { method: 'POST', body: { email: UNKNOWN_EMAIL, password: 'StillWrong#2' } });
      statuses.push(res.status);
    }
    const limitedAt = statuses.indexOf(429);
    assert(limitedAt >= 0, `Never received 429; statuses=${statuses.join(',')}`);
    assert(limitedAt >= 4 && statuses.slice(limitedAt).every((status) => status === 429), `Unexpected sequence: ${statuses.join(',')}`);
    return `statuses=${statuses.join(', ')}; blocked on attempt ${limitedAt + 1}`;
  });
  if (db) {
    await check('login_attempts records failures and rate-limit blocks', async () => {
      const { rows } = await db.query(`
        SELECT count(*)::int AS failures,
               count(*) FILTER (WHERE failure_reason = 'UNKNOWN_EMAIL')::int AS unknown_email,
               count(*) FILTER (WHERE failure_reason = 'WRONG_PASSWORD')::int AS wrong_password,
               count(*) FILTER (WHERE failure_reason = 'RATE_LIMITED')::int AS rate_limited,
               count(*) FILTER (WHERE failure_reason IN ('ACCOUNT_INACTIVE', 'ACCOUNT_SUSPENDED'))::int AS status_blocks
        FROM login_attempts WHERE success = FALSE`);
      const f = rows[0];
      assert(f.failures >= 9 && f.wrong_password >= 1 && f.unknown_email >= 1 && f.rate_limited >= 1 && f.status_blocks >= 2, `Unexpected attempt counts: ${JSON.stringify(f)}`);
      return `failures=${f.failures} (wrong_password=${f.wrong_password}, unknown_email=${f.unknown_email}, rate_limited=${f.rate_limited}, status_blocks=${f.status_blocks})`;
    });
  }

  section('Sessions, HttpOnly cookie and RBAC');
  let studentCookie = '';
  let adminCookie = '';
  await check('Student signs in and receives an HttpOnly session cookie', async () => {
    const res = await request('/api/auth/login', { method: 'POST', body: { email: 'nusrat.jahan@uiu.ac.bd', password: 'Nusrat#Campus26' } });
    assert(res.status === 200, `Expected 200, got ${res.status}: ${JSON.stringify(res.data)}`);
    assert(res.data.user.email === 'nusrat.jahan@uiu.ac.bd' && res.data.user.user_type === 'STUDENT', 'Unexpected user payload');
    const session = sessionCookie(res);
    studentCookie = session.cookie;
    assert(/HttpOnly/i.test(session.header), 'Cookie is missing HttpOnly');
    assert(/SameSite=Lax/i.test(session.header), 'Cookie is missing SameSite=Lax');
    assert(/Path=\//i.test(session.header), 'Cookie is missing Path=/');
    assert(/Max-Age=28800/i.test(session.header), 'Cookie is missing the 8-hour Max-Age');
    assert(/^[a-f0-9]{64}$/.test(session.token), 'Session token is not 64 hex characters');
    return `token=${session.token.slice(0, 8)}… (64 hex chars); HttpOnly; SameSite=Lax; Path=/; Max-Age=28800`;
  });
  await check('Authenticated GET /api/bootstrap returns the student and database info', async () => {
    const res = await request('/api/bootstrap', { cookie: studentCookie });
    assert(res.status === 200, `Expected 200, got ${res.status}: ${JSON.stringify(res.data)}`);
    assert(res.data.currentUser.email === 'nusrat.jahan@uiu.ac.bd', 'Wrong current user');
    assert(res.data.db.table_count === 13, `Expected 13 tables, got ${res.data.db.table_count}`);
    assert(res.data.session.cookie === 'HttpOnly' && res.data.session.hours === 8, 'Unexpected session info');
    return `${res.data.currentUser.full_name} · ${res.data.currentUser.user_type} · tables=${res.data.db.table_count}`;
  });
  if (db) {
    await check('Database stores only the SHA-256 hash of the session token', async () => {
      const token = studentCookie.split('=')[1];
      const hash = crypto.createHash('sha256').update(token).digest('hex');
      const hashed = await db.query(`SELECT user_id, revoked_at, expires_at > now() AS live FROM user_sessions WHERE token_hash = $1`, [hash]);
      assert(hashed.rows.length === 1 && hashed.rows[0].live === true && hashed.rows[0].revoked_at === null, 'Live hashed session row not found');
      const raw = await db.query(`SELECT count(*)::int AS n FROM user_sessions WHERE token_hash = $1`, [token]);
      assert(raw.rows[0].n === 0, 'Raw token was found in user_sessions');
      return `SHA-256(token) found in user_sessions; raw token rows=0`;
    });
  }
  await check('Student can read own bookings but is denied admin pages (403)', async () => {
    const bookings = await request('/api/bookings', { cookie: studentCookie });
    assert(bookings.status === 200, `GET /api/bookings returned ${bookings.status}`);
    const denied = [];
    for (const path of ['/api/people', '/api/reports/queries', '/api/activity', '/api/equipment']) {
      const res = await request(path, { cookie: studentCookie });
      assert(res.status === 403, `GET ${path} returned ${res.status}, expected 403`);
      denied.push(path.replace('/api/', ''));
    }
    return `/api/bookings=200; denied 403: ${denied.join(', ')}`;
  });
  if (db) {
    await check('Successful login records a success row in login_attempts', async () => {
      const { rows } = await db.query(`SELECT count(*)::int AS n FROM login_attempts WHERE email = 'nusrat.jahan@uiu.ac.bd' AND success = TRUE`);
      assert(rows[0].n >= 1, 'No successful login attempt was recorded');
      return `${rows[0].n} successful attempt row(s) for nusrat.jahan@uiu.ac.bd`;
    });
  }
  await check('Logout clears the cookie and revokes the session server-side', async () => {
    const out = await request('/api/auth/logout', { method: 'POST', cookie: studentCookie });
    assert(out.status === 200, `Logout returned ${out.status}`);
    const cleared = out.setCookies.find((value) => value.startsWith('campusflow_session='));
    assert(cleared && /(Max-Age=0|Expires=Thu, 01 Jan 1970)/i.test(cleared), `Logout did not clear the cookie: ${cleared}`);
    const after = await request('/api/bootstrap', { cookie: studentCookie });
    assert(after.status === 401, `Old cookie still worked after logout (status ${after.status})`);
    return 'Set-Cookie clears the cookie; reusing the old cookie returns 401';
  });
  if (db) {
    await check('Revoked session row has revoked_at set', async () => {
      const token = studentCookie.split('=')[1];
      const hash = crypto.createHash('sha256').update(token).digest('hex');
      const { rows } = await db.query(`SELECT revoked_at FROM user_sessions WHERE token_hash = $1`, [hash]);
      assert(rows.length === 1 && rows[0].revoked_at !== null, 'Session row was not marked revoked');
      return `revoked_at=${new Date(rows[0].revoked_at).toISOString()}`;
    });
  }
  await check('Admin signs in and can open admin pages', async () => {
    const res = await request('/api/auth/login', { method: 'POST', body: { email: 'sabrina.chowdhury@uiu.ac.bd', password: 'Sabrina#Campus26' } });
    assert(res.status === 200, `Admin login returned ${res.status}: ${JSON.stringify(res.data)}`);
    assert(res.data.user.user_type === 'ADMIN', 'Admin user type is wrong');
    adminCookie = sessionCookie(res).cookie;
    const [people, reports, activity] = await Promise.all([
      request('/api/people', { cookie: adminCookie }),
      request('/api/reports/queries', { cookie: adminCookie }),
      request('/api/activity?limit=5', { cookie: adminCookie }),
    ]);
    assert(people.status === 200 && reports.status === 200 && activity.status === 200, `Admin endpoints returned ${people.status}/${reports.status}/${activity.status}`);
    assert(reports.data.queries.length === 12, `Expected 12 report queries, got ${reports.data.queries.length}`);
    await request('/api/auth/logout', { method: 'POST', cookie: adminCookie });
    return `people=200, reports=200 (${reports.data.queries.length} queries), activity=200`;
  });

  section('Cleanup note');
  console.log('  i This script adds rows to login_attempts and user_sessions by design.');
  console.log('  i Run "npm run db:setup" afterwards if you want a fresh seed state.');

  const failed = results.filter((entry) => !entry.ok);
  console.log(`\nResult: ${results.length - failed.length}/${results.length} auth checks passed${failed.length ? `, ${failed.length} failed` : ''}.`);
  if (failed.length) {
    for (const entry of failed) console.log(`  ✗ ${entry.name} — ${entry.detail}`);
    process.exitCode = 1;
  }
} catch (error) {
  console.error(`\nAuth verification could not complete: ${error.message}`);
  process.exitCode = 1;
} finally {
  await db?.end().catch(() => {});
}
