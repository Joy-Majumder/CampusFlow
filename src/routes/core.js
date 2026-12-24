import { Router } from 'express';
import { query, withTransaction, getDbInfo } from '../db.js';
import { requireType } from '../auth.js';
import { asyncHandler, HttpError, requireFields, cleanText, parseId, oneOf, optionalId } from '../utils.js';
import { getDepartmentsWithCounts, buildChart } from '../helpers.js';

export const coreRouter = Router();

const FACILITY_STATUSES = ['ACTIVE', 'UNDER_MAINTENANCE', 'INACTIVE'];
const ROOM_STATUSES = ['AVAILABLE', 'OCCUPIED', 'MAINTENANCE', 'CLOSED'];

async function bookingMonthSeries(userId = null) {
  const params = [];
  let userFilter = '';
  if (userId) {
    params.push(userId);
    userFilter = 'AND b.user_id = $1';
  }
  const { rows } = await query(
    `WITH months AS (
       SELECT generate_series(
         date_trunc('month', CURRENT_DATE) - INTERVAL '5 months',
         date_trunc('month', CURRENT_DATE),
         INTERVAL '1 month'
       ) AS month_start
     )
     SELECT to_char(m.month_start, 'YYYY-MM') AS month_key,
            to_char(m.month_start, 'Mon') AS label,
            to_char(m.month_start, 'Mon YYYY') AS full_label,
            COUNT(b.booking_id)::int AS value
     FROM months m
     LEFT JOIN bookings b
       ON date_trunc('month', b.booking_date) = m.month_start
      AND b.booking_status IN ('PENDING', 'CONFIRMED', 'COMPLETED')
      ${userFilter}
     GROUP BY m.month_start
     ORDER BY m.month_start`,
    params,
  );
  return rows;
}

async function maintenanceMonthSeries() {
  const { rows } = await query(`
    WITH months AS (
      SELECT generate_series(
        date_trunc('month', CURRENT_DATE) - INTERVAL '5 months',
        date_trunc('month', CURRENT_DATE),
        INTERVAL '1 month'
      ) AS month_start
    )
    SELECT to_char(m.month_start, 'YYYY-MM') AS month_key,
           to_char(m.month_start, 'Mon') AS label,
           to_char(m.month_start, 'Mon YYYY') AS full_label,
           COUNT(mr.request_id)::int AS value
    FROM months m
    LEFT JOIN maintenance_requests mr
      ON date_trunc('month', mr.created_at) = m.month_start
    GROUP BY m.month_start
    ORDER BY m.month_start
  `);
  return rows;
}

coreRouter.get('/bootstrap', asyncHandler(async (req, res) => {
  const [clock, dbInfo] = await Promise.all([
    query(`SELECT to_char(CURRENT_DATE, 'YYYY-MM-DD') AS today`),
    getDbInfo(),
  ]);
  res.json({
    currentUser: req.user,
    today: clock.rows[0].today,
    db: dbInfo,
    mode: 'session-auth',
    session: { hours: Number(process.env.SESSION_HOURS) || 8, cookie: 'HttpOnly' },
  });
}));

// ---------------------------------------------------------------------------
// Dashboard — every role gets a focused overview from live database queries.
// ---------------------------------------------------------------------------
coreRouter.get('/dashboard', asyncHandler(async (req, res) => {
  const user = req.user;

  if (user.user_type === 'ADMIN') {
    const [statsResult, chartPoints, schedule, pending, maintenanceWatch] = await Promise.all([
      query(`
        SELECT
          (SELECT count(*)::int FROM bookings WHERE booking_status = 'CONFIRMED' AND booking_date >= CURRENT_DATE) AS upcoming_confirmed,
          (SELECT count(DISTINCT room_id)::int FROM bookings WHERE booking_status = 'CONFIRMED' AND booking_date >= CURRENT_DATE) AS upcoming_rooms,
          (SELECT count(*)::int FROM bookings WHERE booking_status = 'PENDING') AS pending_requests,
          (SELECT count(*)::int FROM bookings WHERE booking_status = 'PENDING' AND booking_date <= CURRENT_DATE + 2) AS pending_soon,
          (SELECT count(*)::int FROM maintenance_requests WHERE request_status IN ('OPEN', 'ASSIGNED', 'IN_PROGRESS')) AS open_maintenance,
          (SELECT count(*)::int FROM maintenance_requests WHERE request_status IN ('OPEN', 'ASSIGNED', 'IN_PROGRESS') AND priority IN ('HIGH', 'CRITICAL')) AS urgent_maintenance,
          (SELECT count(*)::int FROM rooms r JOIN facilities f ON f.facility_id = r.facility_id
            WHERE r.room_status = 'AVAILABLE' AND f.facility_status = 'ACTIVE') AS rooms_ready,
          (SELECT count(*)::int FROM rooms r JOIN facilities f ON f.facility_id = r.facility_id
            WHERE f.facility_status = 'ACTIVE') AS active_rooms
      `),
      bookingMonthSeries(),
      query(`
        SELECT b.booking_id, r.room_number, f.facility_name, u.full_name AS requester_name,
               b.purpose, to_char(b.start_time, 'HH24:MI') AS start_time,
               to_char(b.end_time, 'HH24:MI') AS end_time, b.booking_status
        FROM bookings b
        JOIN rooms r ON r.room_id = b.room_id
        JOIN facilities f ON f.facility_id = r.facility_id
        JOIN app_users u ON u.user_id = b.user_id
        WHERE b.booking_date = CURRENT_DATE AND b.booking_status IN ('CONFIRMED', 'PENDING')
        ORDER BY b.start_time, r.room_number
      `),
      query(`
        SELECT b.booking_id, r.room_number, f.facility_name, u.full_name AS requester_name,
               to_char(b.booking_date, 'YYYY-MM-DD') AS booking_date,
               to_char(b.start_time, 'HH24:MI') AS start_time,
               to_char(b.end_time, 'HH24:MI') AS end_time, b.purpose, b.booking_status
        FROM bookings b
        JOIN rooms r ON r.room_id = b.room_id
        JOIN facilities f ON f.facility_id = r.facility_id
        JOIN app_users u ON u.user_id = b.user_id
        WHERE b.booking_status = 'PENDING'
        ORDER BY b.booking_date, b.start_time, b.booking_id
        LIMIT 4
      `),
      query(`
        SELECT mr.request_id, mr.issue_title, r.room_number, f.facility_name,
               mr.priority, mr.request_status,
               COALESCE((
                 SELECT st.full_name
                 FROM staff_assignments sa
                 JOIN app_users st ON st.user_id = sa.staff_user_id
                 WHERE sa.request_id = mr.request_id AND sa.assignment_status = 'ACTIVE'
                 ORDER BY sa.assigned_at
                 LIMIT 1
               ), 'Unassigned') AS assigned_staff
        FROM maintenance_requests mr
        JOIN rooms r ON r.room_id = mr.room_id
        JOIN facilities f ON f.facility_id = r.facility_id
        WHERE mr.request_status IN ('OPEN', 'ASSIGNED', 'IN_PROGRESS')
        ORDER BY CASE mr.priority WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 3 ELSE 4 END,
                 mr.created_at
        LIMIT 4
      `),
    ]);

    const s = statsResult.rows[0];
    return res.json({
      role: 'ADMIN',
      stats: [
        { label: 'Upcoming confirmed', value: s.upcoming_confirmed, hint: `Across ${s.upcoming_rooms} room${s.upcoming_rooms === 1 ? '' : 's'}` },
        { label: 'Pending requests', value: s.pending_requests, hint: `${s.pending_soon} for the next three days` },
        { label: 'Open maintenance', value: s.open_maintenance, hint: `${s.urgent_maintenance} high or critical` },
        { label: 'Rooms ready', value: s.rooms_ready, hint: `Of ${s.active_rooms} in active facilities` },
      ],
      chart: buildChart(chartPoints, 'Booking requests by month', 'Pending, confirmed and completed requests over the last six months.'),
      primary: { kind: 'schedule', title: 'Today’s schedule', caption: 'Confirmed and pending room use for today', items: schedule.rows },
      secondary: { kind: 'pendingBookings', title: 'Pending approvals', caption: 'Oldest requests first. Conflicts are checked on approval.', items: pending.rows },
      tertiary: { kind: 'maintenanceQueue', title: 'Maintenance watch', caption: 'Active requests, highest priority first', items: maintenanceWatch.rows },
    });
  }

  if (user.user_type === 'MAINTENANCE') {
    const [statsResult, chartPoints, assigned, completed] = await Promise.all([
      query(`
        SELECT
          (SELECT count(*)::int FROM maintenance_requests WHERE request_status = 'OPEN') AS open_requests,
          (SELECT count(*)::int FROM maintenance_requests WHERE request_status IN ('ASSIGNED', 'IN_PROGRESS')) AS active_work,
          (SELECT count(*)::int FROM maintenance_requests
            WHERE priority IN ('HIGH', 'CRITICAL') AND request_status NOT IN ('RESOLVED', 'CLOSED')) AS urgent_open,
          (SELECT count(*)::int FROM maintenance_updates
            WHERE new_status = 'RESOLVED' AND updated_at >= date_trunc('month', CURRENT_DATE)) AS resolved_month
      `),
      maintenanceMonthSeries(),
      query(`
        SELECT mr.request_id, mr.issue_title, r.room_number, f.facility_name,
               mr.priority, mr.request_status, to_char(mr.created_at, 'YYYY-MM-DD') AS created_date
        FROM maintenance_requests mr
        JOIN rooms r ON r.room_id = mr.room_id
        JOIN facilities f ON f.facility_id = r.facility_id
        WHERE mr.request_status IN ('ASSIGNED', 'IN_PROGRESS')
          AND EXISTS (
            SELECT 1 FROM staff_assignments sa
            WHERE sa.request_id = mr.request_id AND sa.staff_user_id = $1
              AND sa.assignment_status = 'ACTIVE'
          )
        ORDER BY CASE mr.priority WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 3 ELSE 4 END,
                 mr.created_at
        LIMIT 5
      `, [user.user_id]),
      query(`
        SELECT mr.request_id, mr.issue_title, r.room_number, f.facility_name,
               mr.priority, mr.request_status, to_char(mr.created_at, 'YYYY-MM-DD') AS created_date
        FROM maintenance_requests mr
        JOIN rooms r ON r.room_id = mr.room_id
        JOIN facilities f ON f.facility_id = r.facility_id
        WHERE mr.request_status IN ('RESOLVED', 'CLOSED')
          AND EXISTS (
            SELECT 1 FROM staff_assignments sa
            WHERE sa.request_id = mr.request_id AND sa.staff_user_id = $1
          )
        ORDER BY mr.created_at DESC
        LIMIT 5
      `, [user.user_id]),
    ]);

    const s = statsResult.rows[0];
    return res.json({
      role: 'MAINTENANCE',
      stats: [
        { label: 'Open requests', value: s.open_requests, hint: 'Waiting for assignment' },
        { label: 'Active work', value: s.active_work, hint: 'Assigned or in progress' },
        { label: 'High priority open', value: s.urgent_open, hint: 'High and critical, not yet resolved' },
        { label: 'Resolved this month', value: s.resolved_month, hint: 'Across all technicians' },
      ],
      chart: buildChart(chartPoints, 'Maintenance requests by month', 'Requests logged in the last six months by month opened.'),
      primary: { kind: 'assignedMaintenance', title: 'Assigned to you', caption: 'Requests waiting for your progress update', items: assigned.rows },
      secondary: { kind: 'resolvedMaintenance', title: 'Recently completed', caption: 'Requests you resolved or closed', items: completed.rows },
      tertiary: null,
    });
  }

  // Students and faculty: own bookings, own reports, campus room readiness.
  const [statsResult, chartPoints, upcoming, recent] = await Promise.all([
    query(`
      SELECT
        (SELECT count(*)::int FROM bookings WHERE user_id = $1 AND booking_status = 'CONFIRMED' AND booking_date >= CURRENT_DATE) AS upcoming_confirmed,
        (SELECT count(*)::int FROM bookings WHERE user_id = $1 AND booking_status = 'PENDING') AS pending_requests,
        (SELECT count(*)::int FROM maintenance_requests WHERE submitted_by = $1 AND request_status IN ('OPEN', 'ASSIGNED', 'IN_PROGRESS')) AS open_reports,
        (SELECT to_char(min(booking_date) FILTER (WHERE booking_status = 'CONFIRMED' AND booking_date >= CURRENT_DATE), 'YYYY-MM-DD') FROM bookings WHERE user_id = $1) AS next_confirmed_date,
        (SELECT count(*)::int FROM rooms r JOIN facilities f ON f.facility_id = r.facility_id
          WHERE r.room_status = 'AVAILABLE' AND f.facility_status = 'ACTIVE') AS rooms_ready,
        (SELECT count(*)::int FROM rooms r JOIN facilities f ON f.facility_id = r.facility_id
          WHERE f.facility_status = 'ACTIVE') AS active_rooms
    `, [user.user_id]),
    bookingMonthSeries(user.user_id),
    query(`
      SELECT b.booking_id, r.room_number, f.facility_name, u.full_name AS requester_name,
             b.purpose, to_char(b.booking_date, 'YYYY-MM-DD') AS booking_date,
             to_char(b.start_time, 'HH24:MI') AS start_time,
             to_char(b.end_time, 'HH24:MI') AS end_time, b.booking_status
      FROM bookings b
      JOIN rooms r ON r.room_id = b.room_id
      JOIN facilities f ON f.facility_id = r.facility_id
      JOIN app_users u ON u.user_id = b.user_id
      WHERE b.user_id = $1 AND b.booking_date >= CURRENT_DATE AND b.booking_status IN ('CONFIRMED', 'PENDING')
      ORDER BY b.booking_date, b.start_time
      LIMIT 5
    `, [user.user_id]),
    query(`
      SELECT b.booking_id, r.room_number, f.facility_name, u.full_name AS requester_name,
             b.purpose, to_char(b.booking_date, 'YYYY-MM-DD') AS booking_date,
             to_char(b.start_time, 'HH24:MI') AS start_time,
             to_char(b.end_time, 'HH24:MI') AS end_time, b.booking_status,
             (b.booking_date >= CURRENT_DATE AND b.booking_status IN ('PENDING', 'CONFIRMED')) AS can_cancel
      FROM bookings b
      JOIN rooms r ON r.room_id = b.room_id
      JOIN facilities f ON f.facility_id = r.facility_id
      JOIN app_users u ON u.user_id = b.user_id
      WHERE b.user_id = $1
      ORDER BY b.booking_date DESC, b.start_time DESC
      LIMIT 6
    `, [user.user_id]),
  ]);

  const s = statsResult.rows[0];
  return res.json({
    role: user.user_type,
    stats: [
      { label: 'Your upcoming bookings', value: s.upcoming_confirmed, hint: s.next_confirmed_date ? `Next on ${s.next_confirmed_date}` : 'Nothing confirmed yet' },
      { label: 'Awaiting approval', value: s.pending_requests, hint: 'Submitted by you' },
      { label: 'Your open reports', value: s.open_reports, hint: 'Maintenance requests you filed' },
      { label: 'Rooms ready', value: s.rooms_ready, hint: `Of ${s.active_rooms} in active facilities` },
    ],
    chart: buildChart(chartPoints, 'Your requests by month', 'Your pending, confirmed and completed requests over the last six months.'),
    primary: { kind: 'myBookings', title: 'Your upcoming bookings', caption: 'Confirmed and pending requests from today onward', items: upcoming.rows },
    secondary: { kind: 'myRequests', title: 'Recent requests', caption: 'Your latest booking requests and their status', items: recent.rows },
    tertiary: null,
  });
}));

// ---------------------------------------------------------------------------
// Spaces: facilities, rooms and the equipment count in each room.
// ---------------------------------------------------------------------------
coreRouter.get('/spaces', asyncHandler(async (req, res) => {
  const canSeeAll = ['ADMIN', 'MAINTENANCE'].includes(req.user.user_type);
  const facilityFilter = canSeeAll ? '' : `WHERE f.facility_status = 'ACTIVE'`;

  const [facilityResult, roomResult, equipmentResult, departments] = await Promise.all([
    query(`
      SELECT f.facility_id, f.department_id, f.facility_name, f.facility_type, f.location,
             f.description, f.facility_status,
             COALESCE(d.department_name, 'Unassigned') AS department_name,
             COALESCE(d.department_code, '-') AS department_code,
             COUNT(r.room_id)::int AS room_count,
             COUNT(r.room_id) FILTER (WHERE r.room_status = 'AVAILABLE')::int AS available_room_count
      FROM facilities f
      LEFT JOIN departments d ON d.department_id = f.department_id
      LEFT JOIN rooms r ON r.facility_id = f.facility_id
      ${facilityFilter}
      GROUP BY f.facility_id, d.department_name, d.department_code
      ORDER BY f.facility_name
    `),
    query(`
      SELECT r.room_id, r.facility_id, r.room_number, r.capacity, r.room_type, r.room_status,
             (SELECT count(*)::int FROM equipment e WHERE e.room_id = r.room_id) AS equipment_count
      FROM rooms r
      ORDER BY r.room_number
    `),
    query(`
      SELECT equipment_id, room_id, equipment_name, equipment_category, equipment_condition, equipment_status
      FROM equipment
      WHERE room_id IS NOT NULL
      ORDER BY equipment_name
    `),
    req.user.user_type === 'ADMIN' ? getDepartmentsWithCounts() : Promise.resolve([]),
  ]);

  const equipmentByRoom = new Map();
  for (const item of equipmentResult.rows) {
    if (!equipmentByRoom.has(item.room_id)) equipmentByRoom.set(item.room_id, []);
    equipmentByRoom.get(item.room_id).push(item);
  }

  const visibleIds = new Set(facilityResult.rows.map((facility) => facility.facility_id));
  const roomsByFacility = new Map();
  for (const room of roomResult.rows) {
    if (!visibleIds.has(room.facility_id)) continue;
    const roomWithEquipment = { ...room, equipment: equipmentByRoom.get(room.room_id) || [] };
    if (!roomsByFacility.has(room.facility_id)) roomsByFacility.set(room.facility_id, []);
    roomsByFacility.get(room.facility_id).push(roomWithEquipment);
  }
  const facilities = facilityResult.rows.map((facility) => ({
    ...facility,
    rooms: roomsByFacility.get(facility.facility_id) || [],
  }));

  res.json({ facilities, departments });
}));

coreRouter.post('/facilities', requireType('ADMIN'), asyncHandler(async (req, res) => {
  requireFields(req.body, ['facility_name', 'facility_type', 'location']);
  const name = cleanText(req.body.facility_name, 120);
  const type = cleanText(req.body.facility_type, 50);
  const location = cleanText(req.body.location, 150);
  const description = cleanText(req.body.description, 1000) || null;
  const status = oneOf(req.body.facility_status || 'ACTIVE', FACILITY_STATUSES, 'Facility status');
  const departmentId = optionalId(req.body.department_id, 'department');

  const { rows } = await query(
    `INSERT INTO facilities (department_id, facility_name, facility_type, location, description, facility_status)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING facility_id, facility_name`,
    [departmentId, name, type, location, description, status],
  );
  res.status(201).json({ message: 'Facility added', facility: rows[0] });
}));

coreRouter.patch('/facilities/:id/status', requireType('ADMIN'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'facility ID');
  const status = oneOf(req.body.facility_status, FACILITY_STATUSES, 'Facility status');
  const { rows } = await withTransaction(async (client) => {
    const updated = await client.query(
      `UPDATE facilities SET facility_status = $1 WHERE facility_id = $2
       RETURNING facility_id, facility_name, facility_status`,
      [status, id],
    );
    if (updated.rowCount === 0) throw new HttpError(404, 'Facility not found.');
    await client.query(
      `INSERT INTO activity_logs (user_id, action_type, table_name, record_id, action_description)
       VALUES ($1, 'FACILITY_STATUS_CHANGED', 'facilities', $2, $3)`,
      [req.user.user_id, id, `Facility #${id} status set to ${status}.`],
    );
    return updated;
  });
  res.json({ message: 'Facility status updated', facility: rows[0] });
}));

coreRouter.post('/rooms', requireType('ADMIN'), asyncHandler(async (req, res) => {
  requireFields(req.body, ['facility_id', 'room_number', 'capacity', 'room_type']);
  const facilityId = parseId(req.body.facility_id, 'facility');
  const roomNumber = cleanText(req.body.room_number, 30);
  const capacity = Number(req.body.capacity);
  const roomType = cleanText(req.body.room_type, 50);
  const status = oneOf(req.body.room_status || 'AVAILABLE', ROOM_STATUSES, 'Room status');
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 1000) {
    throw new HttpError(400, 'Capacity must be a whole number between 1 and 1000.');
  }

  const { rows } = await query(
    `INSERT INTO rooms (facility_id, room_number, capacity, room_type, room_status)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING room_id, room_number, facility_id`,
    [facilityId, roomNumber, capacity, roomType, status],
  );
  res.status(201).json({ message: 'Room added', room: rows[0] });
}));

coreRouter.patch('/rooms/:id', requireType('ADMIN'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'room ID');
  const existing = await query(`SELECT * FROM rooms WHERE room_id = $1`, [id]);
  if (existing.rows.length === 0) throw new HttpError(404, 'Room not found.');
  const room = existing.rows[0];

  const roomNumber = req.body.room_number !== undefined ? cleanText(req.body.room_number, 30) : room.room_number;
  const capacity = req.body.capacity !== undefined ? Number(req.body.capacity) : room.capacity;
  const roomType = req.body.room_type !== undefined ? cleanText(req.body.room_type, 50) : room.room_type;
  const status = oneOf(req.body.room_status ?? room.room_status, ROOM_STATUSES, 'Room status');
  if (!roomNumber) throw new HttpError(400, 'Room number is required.');
  if (!roomType) throw new HttpError(400, 'Room type is required.');
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 1000) {
    throw new HttpError(400, 'Capacity must be a whole number between 1 and 1000.');
  }

  const { rows } = await query(
    `UPDATE rooms
     SET room_number = $1, capacity = $2, room_type = $3, room_status = $4
     WHERE room_id = $5
     RETURNING room_id, facility_id, room_number, capacity, room_type, room_status`,
    [roomNumber, capacity, roomType, status, id],
  );
  res.json({ message: 'Room updated', room: rows[0] });
}));

coreRouter.get('/departments', asyncHandler(async (_req, res) => {
  res.json({ departments: await getDepartmentsWithCounts() });
}));

coreRouter.post('/departments', requireType('ADMIN'), asyncHandler(async (req, res) => {
  requireFields(req.body, ['department_name', 'department_code']);
  const name = cleanText(req.body.department_name, 100);
  const code = cleanText(req.body.department_code, 20).toUpperCase();
  const description = cleanText(req.body.description, 255) || null;
  const { rows } = await query(
    `INSERT INTO departments (department_name, department_code, description)
     VALUES ($1, $2, $3)
     RETURNING department_id, department_name, department_code, description`,
    [name, code, description],
  );
  res.status(201).json({ message: 'Department added', department: rows[0] });
}));
