import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { pool, getDbInfo } from './db.js';
import { loadUser } from './auth.js';
import { publicRouter } from './routes/public.js';
import { authRouter } from './routes/auth.js';
import { coreRouter } from './routes/core.js';
import { bookingsRouter } from './routes/bookings.js';
import { maintenanceRouter } from './routes/maintenance.js';
import { adminRouter } from './routes/admin.js';
import { HttpError } from './utils.js';

dotenv.config();

const here = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(here, '..', 'public');
const app = express();
const port = Number(process.env.PORT) || 3000;

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '100kb' }));
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

app.get('/api/health', async (_req, res) => {
  try {
    const info = await getDbInfo();
    res.json({ ok: true, ...info });
  } catch (error) {
    res.status(503).json({ ok: false, error: 'Database is not reachable.', detail: error.message });
  }
});

// Public landing-page summary and the authentication endpoints run before the
// session gate. Every other /api route needs a live session row and active account.
app.use('/api/public', publicRouter);
app.use('/api/auth', authRouter);

app.use('/api', loadUser);
app.use('/api', coreRouter);
app.use('/api/bookings', bookingsRouter);
app.use('/api/maintenance', maintenanceRouter);
app.use('/api', adminRouter);

app.use(express.static(publicDir, { extensions: ['html'] }));

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API route not found.' });
});

const UNIQUE_MESSAGES = {
  uq_user_email: 'An account with that email already exists.',
  uq_user_phone: 'That phone number is already linked to an account.',
  uq_department_name: 'A department with that name already exists.',
  uq_department_code: 'A department with that code already exists.',
  uq_room_number_per_facility: 'This facility already has a room with that number.',
  uq_equipment_serial: 'That serial number is already registered.',
  uq_booking_equipment: 'That equipment is already assigned to this booking.',
};

const CHECK_MESSAGES = {
  chk_room_capacity: 'Room capacity must be between 1 and 1000.',
  chk_booking_time: 'The end time must be later than the start time.',
  chk_maintenance_priority: 'Priority must be LOW, MEDIUM, HIGH or CRITICAL.',
  chk_equipment_condition: 'Condition must be EXCELLENT, GOOD, FAIR or DAMAGED.',
  chk_equipment_status: 'That equipment status is not allowed.',
  chk_room_status: 'That room status is not allowed.',
  chk_facility_status: 'That facility status is not allowed.',
  chk_account_status: 'That account status is not allowed.',
  chk_user_type: 'That user type is not allowed.',
};

// Central error handler. Database errors receive friendly messages; unexpected
// errors are logged and returned without leaking SQL details.
app.use((error, _req, res, _next) => {
  if (res.headersSent) return;

  if (error instanceof HttpError) {
    return res.status(error.status).json({ error: error.message });
  }
  if (error?.code === '23505') {
    return res.status(409).json({ error: UNIQUE_MESSAGES[error.constraint] || 'A record with that unique value already exists.' });
  }
  if (error?.code === '23514') {
    return res.status(400).json({ error: CHECK_MESSAGES[error.constraint] || 'A value breaks a database check constraint.' });
  }
  if (error?.code === '23503') {
    return res.status(400).json({ error: 'The referenced record does not exist or is still in use.' });
  }
  if (error?.code === '45000' || error?.code === 'P0001') {
    return res.status(409).json({ error: error.message });
  }
  if (error?.code === '22P02') {
    return res.status(400).json({ error: 'One of the submitted values has an invalid format.' });
  }

  console.error(error);
  return res.status(500).json({ error: 'Something went wrong on the server. Check the server log.' });
});

export default app;

if (!process.env.VERCEL) {
  const server = app.listen(port, () => {
    console.log(`CampusFlow is running at http://localhost:${port}`);
  });

  async function shutdown() {
    server.close(async () => {
      await pool.end().catch(() => {});
      process.exit(0);
    });
  }
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
