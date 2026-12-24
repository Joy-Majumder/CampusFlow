import crypto from 'node:crypto';
import { Router } from 'express';
import argon2 from 'argon2';
import { query, withTransaction } from '../db.js';
import { asyncHandler, HttpError, cleanText } from '../utils.js';
import { SESSION_COOKIE, SESSION_HOURS, hashToken, parseCookies } from '../auth.js';

export const authRouter = Router();

const ARGON_OPTIONS = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 };
const MAX_FAILED_ATTEMPTS = 5;
const ATTEMPT_WINDOW_MINUTES = 15;

// A valid Argon2id hash of a random throwaway string. Unknown emails are still
// verified against this hash so response timing does not reveal which emails
// have accounts.
const DUMMY_HASH = '$argon2id$v=19$m=19456,t=2,p=1$U4EKdwHLBVyGvWuPXcdA3A$2cVWyuPeee3equ6Q3xfeWA/ACXaxDvWZgEp52MgyXtY';

export function isSecureCookie() {
  return process.env.NODE_ENV === 'production' || process.env.COOKIE_SECURE === 'true';
}

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureCookie(),
    path: '/',
    maxAge: SESSION_HOURS * 60 * 60 * 1000,
  };
}

function clientMeta(req) {
  return {
    ip: String(req.ip || req.socket?.remoteAddress || '').slice(0, 64) || null,
    userAgent: String(req.get('user-agent') || '').slice(0, 255) || null,
  };
}

async function recordAttempt({ email, userId = null, req, success, reason = null }) {
  const { ip, userAgent } = clientMeta(req);
  await query(
    `INSERT INTO login_attempts (email, user_id, ip_address, user_agent, success, failure_reason)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [email, userId, ip, userAgent, success, reason],
  );
}

async function recentFailureCount(email) {
  const { rows } = await query(
    `SELECT count(*)::int AS failed
     FROM login_attempts
     WHERE email = $1 AND success = FALSE
       AND attempted_at > now() - make_interval(mins => $2)`,
    [email, ATTEMPT_WINDOW_MINUTES],
  );
  return rows[0].failed;
}

// POST /api/auth/login — email + password, Argon2id verification, attempt
// tracking, account-status check and a new database-backed session.
authRouter.post('/login', asyncHandler(async (req, res) => {
  const email = cleanText(req.body?.email, 120).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || !password) {
    throw new HttpError(400, 'Enter your email and password.');
  }
  if (email.length > 120 || password.length > 128) {
    throw new HttpError(400, 'Email or password is too long.');
  }

  const failures = await recentFailureCount(email);
  if (failures >= MAX_FAILED_ATTEMPTS) {
    await recordAttempt({ email, req, success: false, reason: 'RATE_LIMITED' });
    throw new HttpError(429, `Too many failed sign-in attempts. Try again in ${ATTEMPT_WINDOW_MINUTES} minutes.`);
  }

  const { rows } = await query(
    `SELECT u.user_id, u.full_name, u.email, u.user_type, u.account_status, u.password_hash,
            COALESCE(d.department_code, '-') AS department_code
     FROM app_users u
     LEFT JOIN departments d ON d.department_id = u.department_id
     WHERE lower(u.email) = $1`,
    [email],
  );
  const user = rows[0];

  let passwordOk = false;
  try {
    passwordOk = await argon2.verify(user?.password_hash || DUMMY_HASH, password);
  } catch {
    passwordOk = false;
  }

  if (!user) {
    await recordAttempt({ email, req, success: false, reason: 'UNKNOWN_EMAIL' });
    throw new HttpError(401, 'Email or password is incorrect.');
  }

  if (!passwordOk) {
    await recordAttempt({ email, userId: user.user_id, req, success: false, reason: 'WRONG_PASSWORD' });
    const after = await recentFailureCount(email);
    if (after >= MAX_FAILED_ATTEMPTS) {
      throw new HttpError(429, `Too many failed sign-in attempts. Try again in ${ATTEMPT_WINDOW_MINUTES} minutes.`);
    }
    throw new HttpError(401, 'Email or password is incorrect.');
  }

  if (user.account_status !== 'ACTIVE') {
    const reason = user.account_status === 'SUSPENDED' ? 'ACCOUNT_SUSPENDED' : 'ACCOUNT_INACTIVE';
    await recordAttempt({ email, userId: user.user_id, req, success: false, reason });
    throw new HttpError(
      403,
      user.account_status === 'SUSPENDED'
        ? 'This account is suspended. Contact the administrator.'
        : 'This account is inactive. Contact the administrator.',
    );
  }

  const token = crypto.randomBytes(32).toString('hex');
  const { ip, userAgent } = clientMeta(req);

  await withTransaction(async (client) => {
    await client.query(
      `INSERT INTO login_attempts (email, user_id, ip_address, user_agent, success, failure_reason)
       VALUES ($1, $2, $3, $4, TRUE, NULL)`,
      [email, user.user_id, ip, userAgent],
    );
    await client.query(
      `INSERT INTO user_sessions (user_id, token_hash, ip_address, user_agent, expires_at)
       VALUES ($1, $2, $3, $4, now() + make_interval(hours => $5))`,
      [user.user_id, hashToken(token), ip, userAgent, SESSION_HOURS],
    );
    // Housekeeping: remove sessions that expired more than seven days ago.
    await client.query(`DELETE FROM user_sessions WHERE expires_at < now() - INTERVAL '7 days'`);
  });

  res.cookie(SESSION_COOKIE, token, cookieOptions());
  res.json({
    message: `Signed in as ${user.full_name}`,
    user: {
      user_id: user.user_id,
      full_name: user.full_name,
      email: user.email,
      user_type: user.user_type,
      account_status: user.account_status,
      department_code: user.department_code,
    },
  });
}));

// POST /api/auth/logout — revoke the current session and clear the cookie.
authRouter.post('/logout', asyncHandler(async (req, res) => {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (token && /^[a-f0-9]{64}$/.test(token)) {
    await query(
      `UPDATE user_sessions SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL`,
      [hashToken(token)],
    );
  }
  const { maxAge: _maxAge, ...clearOptions } = cookieOptions();
  res.clearCookie(SESSION_COOKIE, clearOptions);
  res.json({ message: 'Signed out' });
}));

export { ARGON_OPTIONS };
