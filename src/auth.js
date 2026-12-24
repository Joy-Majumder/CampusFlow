import crypto from 'node:crypto';
import { query } from './db.js';
import { asyncHandler, HttpError } from './utils.js';

export const SESSION_COOKIE = 'campusflow_session';
export const SESSION_HOURS = Number(process.env.SESSION_HOURS) || 8;

export function parseCookies(header) {
  const cookies = {};
  for (const part of String(header || '').split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    const key = part.slice(0, index).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(part.slice(index + 1).trim());
    } catch {
      cookies[key] = part.slice(index + 1).trim();
    }
  }
  return cookies;
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

// Resolve the HttpOnly session cookie to a live row in user_sessions and an
// active account. Every API request after sign-in passes through this check.
export const loadUser = asyncHandler(async (req, _res, next) => {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (!token || !/^[a-f0-9]{64}$/.test(token)) {
    throw new HttpError(401, 'Sign in to continue.');
  }

  const { rows } = await query(
    `SELECT s.session_id, s.expires_at, s.last_seen_at,
            u.user_id, u.full_name, u.email, u.phone, u.user_type, u.account_status,
            u.department_id,
            COALESCE(d.department_code, '-') AS department_code,
            COALESCE(d.department_name, 'Unassigned') AS department_name
     FROM user_sessions s
     JOIN app_users u ON u.user_id = s.user_id
     LEFT JOIN departments d ON d.department_id = u.department_id
     WHERE s.token_hash = $1
       AND s.revoked_at IS NULL
       AND s.expires_at > now()`,
    [hashToken(token)],
  );

  const session = rows[0];
  if (!session) {
    throw new HttpError(401, 'Your session has ended. Sign in again.');
  }

  if (session.account_status !== 'ACTIVE') {
    await query(`UPDATE user_sessions SET revoked_at = now() WHERE session_id = $1`, [session.session_id]);
    throw new HttpError(403, 'This account is not active. Contact the administrator.');
  }

  // Keep last_seen fresh without writing on every single request.
  if (new Date(session.last_seen_at).getTime() < Date.now() - 5 * 60 * 1000) {
    query(`UPDATE user_sessions SET last_seen_at = now() WHERE session_id = $1`, [session.session_id]).catch(() => {});
  }

  req.user = {
    user_id: session.user_id,
    full_name: session.full_name,
    email: session.email,
    phone: session.phone,
    user_type: session.user_type,
    account_status: session.account_status,
    department_id: session.department_id,
    department_code: session.department_code,
    department_name: session.department_name,
  };
  req.sessionId = session.session_id;
  next();
});

export function requireType(...types) {
  return (req, _res, next) => {
    if (!req.user || !types.includes(req.user.user_type)) {
      return next(new HttpError(403, 'Your role does not have access to this action.'));
    }
    return next();
  };
}
