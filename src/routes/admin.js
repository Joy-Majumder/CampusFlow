import { Router } from 'express';
import argon2 from 'argon2';
import { query, withTransaction } from '../db.js';
import { requireType } from '../auth.js';
import { ARGON_OPTIONS } from './auth.js';
import { asyncHandler, HttpError, requireFields, cleanText, parseId, oneOf, optionalId } from '../utils.js';
import { getDepartmentsWithCounts } from '../helpers.js';
import { reportCatalog, getReportQuery } from '../reportCatalog.js';

export const adminRouter = Router();

const CONDITIONS = ['EXCELLENT', 'GOOD', 'FAIR', 'DAMAGED'];
const EQUIPMENT_STATUSES = ['AVAILABLE', 'ASSIGNED', 'UNDER_MAINTENANCE', 'RETIRED'];
const USER_TYPES = ['STUDENT', 'FACULTY', 'ADMIN', 'MAINTENANCE'];
const ACCOUNT_STATUSES = ['ACTIVE', 'INACTIVE', 'SUSPENDED'];

// ---------------------------------------------------------------------------
// Equipment register and allocation
// ---------------------------------------------------------------------------
adminRouter.get('/equipment', requireType('ADMIN', 'MAINTENANCE'), asyncHandler(async (_req, res) => {
  const { rows } = await query(`
    SELECT e.equipment_id, e.room_id, e.equipment_name, e.equipment_category, e.serial_number,
           e.equipment_condition, e.equipment_status,
           r.room_number, r.facility_id, f.facility_name,
           act.booking_id AS active_booking_id, act.purpose AS active_booking_purpose,
           to_char(act.booking_date, 'YYYY-MM-DD') AS active_booking_date
    FROM equipment e
    LEFT JOIN rooms r ON r.room_id = e.room_id
    LEFT JOIN facilities f ON f.facility_id = r.facility_id
    LEFT JOIN LATERAL (
      SELECT b.booking_id, b.purpose, b.booking_date
      FROM booking_equipment be
      JOIN bookings b ON b.booking_id = be.booking_id
      WHERE be.equipment_id = e.equipment_id AND be.returned_at IS NULL
      ORDER BY be.assigned_at
      LIMIT 1
    ) act ON true
    ORDER BY e.equipment_name
  `);
  res.json({ equipment: rows });
}));

adminRouter.post('/equipment', requireType('ADMIN'), asyncHandler(async (req, res) => {
  requireFields(req.body, ['equipment_name', 'equipment_category', 'equipment_condition']);
  const name = cleanText(req.body.equipment_name, 120);
  const category = cleanText(req.body.equipment_category, 60);
  const serial = cleanText(req.body.serial_number, 100) || null;
  const condition = oneOf(String(req.body.equipment_condition).toUpperCase(), CONDITIONS, 'Condition');
  const status = oneOf(String(req.body.equipment_status || 'AVAILABLE').toUpperCase(), ['AVAILABLE', 'UNDER_MAINTENANCE'], 'Equipment status');
  const roomId = optionalId(req.body.room_id, 'room');

  if (roomId) {
    const room = await query(`SELECT 1 FROM rooms WHERE room_id = $1`, [roomId]);
    if (room.rows.length === 0) throw new HttpError(404, 'Room not found.');
  }

  const { rows } = await withTransaction(async (client) => {
    const inserted = await client.query(
      `INSERT INTO equipment (room_id, equipment_name, equipment_category, serial_number, equipment_condition, equipment_status)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING equipment_id, equipment_name`,
      [roomId, name, category, serial, condition, status],
    );
    await client.query(
      `INSERT INTO activity_logs (user_id, action_type, table_name, record_id, action_description)
       VALUES ($1, 'EQUIPMENT_ADDED', 'equipment', $2, $3)`,
      [req.user.user_id, inserted.rows[0].equipment_id, `Equipment #${inserted.rows[0].equipment_id} (${name}) added to the register.`],
    );
    return inserted;
  });
  res.status(201).json({ message: 'Equipment added', equipment: rows[0] });
}));

adminRouter.patch('/equipment/:id', requireType('ADMIN'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'equipment ID');
  const updated = await withTransaction(async (client) => {
    const existingResult = await client.query(`SELECT * FROM equipment WHERE equipment_id = $1 FOR UPDATE`, [id]);
    const existing = existingResult.rows[0];
    if (!existing) throw new HttpError(404, 'Equipment not found.');

    const activeResult = await client.query(
      `SELECT 1 FROM booking_equipment WHERE equipment_id = $1 AND returned_at IS NULL LIMIT 1`,
      [id],
    );
    const hasActiveAllocation = activeResult.rows.length > 0;

    const name = req.body.equipment_name !== undefined ? cleanText(req.body.equipment_name, 120) : existing.equipment_name;
    const category = req.body.equipment_category !== undefined ? cleanText(req.body.equipment_category, 60) : existing.equipment_category;
    const serial = req.body.serial_number !== undefined ? (cleanText(req.body.serial_number, 100) || null) : existing.serial_number;
    const condition = req.body.equipment_condition !== undefined
      ? oneOf(String(req.body.equipment_condition).toUpperCase(), CONDITIONS, 'Condition')
      : existing.equipment_condition;
    const status = req.body.equipment_status !== undefined
      ? oneOf(String(req.body.equipment_status).toUpperCase(), EQUIPMENT_STATUSES, 'Equipment status')
      : existing.equipment_status;
    const roomId = req.body.room_id !== undefined ? optionalId(req.body.room_id, 'room') : existing.room_id;

    if (!name || !category) throw new HttpError(400, 'Equipment name and category are required.');
    if (hasActiveAllocation && status !== 'ASSIGNED') {
      throw new HttpError(409, 'Return this equipment before changing its status.');
    }
    if (!hasActiveAllocation && status === 'ASSIGNED') {
      throw new HttpError(400, 'Use a confirmed booking to assign equipment.');
    }
    if (roomId) {
      const room = await client.query(`SELECT 1 FROM rooms WHERE room_id = $1`, [roomId]);
      if (room.rows.length === 0) throw new HttpError(404, 'Room not found.');
    }

    const result = await client.query(
      `UPDATE equipment
       SET room_id = $1, equipment_name = $2, equipment_category = $3, serial_number = $4,
           equipment_condition = $5, equipment_status = $6
       WHERE equipment_id = $7
       RETURNING equipment_id, equipment_name, equipment_status`,
      [roomId, name, category, serial, condition, status, id],
    );
    await client.query(
      `INSERT INTO activity_logs (user_id, action_type, table_name, record_id, action_description)
       VALUES ($1, 'EQUIPMENT_UPDATED', 'equipment', $2, $3)`,
      [req.user.user_id, id, `Equipment #${id} (${name}) register entry updated.`],
    );
    return result.rows[0];
  });
  res.json({ message: 'Equipment updated', equipment: updated });
}));

// ---------------------------------------------------------------------------
// People and departments
// ---------------------------------------------------------------------------
adminRouter.get('/people', requireType('ADMIN'), asyncHandler(async (_req, res) => {
  const [users, departments] = await Promise.all([
    query(`
      SELECT u.user_id, u.full_name, u.email, u.phone, u.user_type, u.account_status,
             u.created_at, u.department_id,
             COALESCE(d.department_name, 'Unassigned') AS department_name,
             COALESCE(d.department_code, '-') AS department_code,
             (SELECT count(*)::int FROM bookings b WHERE b.user_id = u.user_id) AS booking_count
      FROM app_users u
      LEFT JOIN departments d ON d.department_id = u.department_id
      ORDER BY u.user_id
    `),
    getDepartmentsWithCounts(),
  ]);
  res.json({ users: users.rows, departments });
}));

adminRouter.post('/users', requireType('ADMIN'), asyncHandler(async (req, res) => {
  requireFields(req.body, ['full_name', 'email', 'user_type', 'password']);
  const fullName = cleanText(req.body.full_name, 120);
  const email = cleanText(req.body.email, 120).toLowerCase();
  const phone = cleanText(req.body.phone, 20) || null;
  const userType = oneOf(String(req.body.user_type).toUpperCase(), USER_TYPES, 'User type');
  const accountStatus = oneOf(String(req.body.account_status || 'ACTIVE').toUpperCase(), ACCOUNT_STATUSES, 'Account status');
  const departmentId = optionalId(req.body.department_id, 'department');
  const password = typeof req.body.password === 'string' ? req.body.password : '';

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Enter a valid email address.');
  if (fullName.length < 3) throw new HttpError(400, 'Enter the full name.');
  if (password.length < 8) throw new HttpError(400, 'The initial password must have at least 8 characters.');
  if (password.length > 128) throw new HttpError(400, 'The initial password is too long.');
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    throw new HttpError(400, 'The initial password must include at least one letter and one number.');
  }

  // Passwords are hashed with Argon2id. Only the hash is written to the table.
  const passwordHash = await argon2.hash(password, ARGON_OPTIONS);

  const user = await withTransaction(async (client) => {
    if (departmentId) {
      const dept = await client.query(`SELECT 1 FROM departments WHERE department_id = $1`, [departmentId]);
      if (dept.rows.length === 0) throw new HttpError(404, 'Department not found.');
    }
    const { rows } = await client.query(
      `INSERT INTO app_users (department_id, full_name, email, phone, user_type, account_status, password_hash)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING user_id, full_name, email, phone, user_type, account_status`,
      [departmentId, fullName, email, phone, userType, accountStatus, passwordHash],
    );
    await client.query(
      `INSERT INTO activity_logs (user_id, action_type, table_name, record_id, action_description)
       VALUES ($1, 'USER_CREATED', 'app_users', $2, $3)`,
      [req.user.user_id, rows[0].user_id, `Account #${rows[0].user_id} created for ${fullName} (${userType}).`],
    );
    return rows[0];
  });
  res.status(201).json({ message: 'User added', user });
}));

adminRouter.patch('/users/:id/status', requireType('ADMIN'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'user ID');
  const status = oneOf(String(req.body.account_status).toUpperCase(), ACCOUNT_STATUSES, 'Account status');
  if (id === req.user.user_id) throw new HttpError(400, 'You cannot change your own account status.');

  const user = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `UPDATE app_users SET account_status = $1 WHERE user_id = $2
       RETURNING user_id, full_name, account_status`,
      [status, id],
    );
    if (rows.length === 0) throw new HttpError(404, 'User not found.');
    await client.query(
      `INSERT INTO activity_logs (user_id, action_type, table_name, record_id, action_description)
       VALUES ($1, 'USER_STATUS_CHANGED', 'app_users', $2, $3)`,
      [req.user.user_id, id, `Account #${id} (${rows[0].full_name}) status set to ${status}.`],
    );
    return rows[0];
  });
  res.json({ message: `Account status set to ${status.toLowerCase()}`, user });
}));

// ---------------------------------------------------------------------------
// Reports — runs the live SQL from sql/06_queries.sql
// ---------------------------------------------------------------------------
adminRouter.get('/reports/queries', requireType('ADMIN'), asyncHandler(async (_req, res) => {
  res.json({
    queries: reportCatalog.map(({ sql: _sql, ...meta }) => meta),
  });
}));

adminRouter.get('/reports/queries/:id', requireType('ADMIN'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'query number');
  const item = getReportQuery(id);
  if (!item) throw new HttpError(404, 'Report query not found.');
  const result = await query(item.sql);
  res.json({
    ...item,
    columns: result.fields.map((field) => field.name),
    rows: result.rows,
    row_count: result.rowCount,
  });
}));

// ---------------------------------------------------------------------------
// Activity log
// ---------------------------------------------------------------------------
adminRouter.get('/activity', requireType('ADMIN'), asyncHandler(async (req, res) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);
  const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);
  const actionType = cleanText(req.query.action_type, 60);
  const search = cleanText(req.query.q, 80);

  const params = [];
  const clauses = [];
  if (actionType) {
    params.push(actionType);
    clauses.push(`l.action_type = $${params.length}`);
  }
  if (search) {
    params.push(`%${search}%`);
    clauses.push(`(l.action_description ILIKE $${params.length} OR l.action_type ILIKE $${params.length} OR l.table_name ILIKE $${params.length} OR u.full_name ILIKE $${params.length})`);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';

  const [totalResult, logsResult, typesResult] = await Promise.all([
    query(
      `SELECT count(*)::int AS total FROM activity_logs l
       LEFT JOIN app_users u ON u.user_id = l.user_id ${where}`,
      params,
    ),
    query(
      `SELECT l.log_id, l.user_id, u.full_name AS user_name, u.user_type,
              l.action_type, l.table_name, l.record_id, l.action_description, l.action_timestamp
       FROM activity_logs l
       LEFT JOIN app_users u ON u.user_id = l.user_id
       ${where}
       ORDER BY l.action_timestamp DESC, l.log_id DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset],
    ),
    query(`SELECT DISTINCT action_type FROM activity_logs ORDER BY action_type`),
  ]);

  res.json({
    logs: logsResult.rows,
    total: totalResult.rows[0].total,
    limit,
    offset,
    action_types: typesResult.rows.map((row) => row.action_type),
  });
}));
