import { Router } from 'express';
import { query, withTransaction } from '../db.js';
import { requireType } from '../auth.js';
import { asyncHandler, HttpError, requireFields, cleanText, parseId, optionalId, oneOf } from '../utils.js';
import { getActiveMaintenanceStaff } from '../helpers.js';

export const maintenanceRouter = Router();

const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
const STATUSES = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];

const REQUEST_SELECT = `
  SELECT mr.request_id, mr.submitted_by, su.full_name AS submitted_by_name,
         mr.room_id, r.room_number, f.facility_id, f.facility_name,
         mr.equipment_id, e.equipment_name,
         mr.issue_title, mr.issue_description, mr.priority, mr.request_status,
         mr.created_at,
         COALESCE((
           SELECT string_agg(st.full_name || ' · ' || sa.assigned_role, ', ' ORDER BY sa.assigned_at)
           FROM staff_assignments sa
           JOIN app_users st ON st.user_id = sa.staff_user_id
           WHERE sa.request_id = mr.request_id AND sa.assignment_status = 'ACTIVE'
         ), 'Unassigned') AS assigned_staff,
         EXISTS (
           SELECT 1 FROM staff_assignments sa
           WHERE sa.request_id = mr.request_id AND sa.staff_user_id = $1
             AND sa.assignment_status = 'ACTIVE'
         ) AS assigned_to_me
  FROM maintenance_requests mr
  JOIN rooms r ON r.room_id = mr.room_id
  JOIN facilities f ON f.facility_id = r.facility_id
  JOIN app_users su ON su.user_id = mr.submitted_by
  LEFT JOIN equipment e ON e.equipment_id = mr.equipment_id`;

// List requests. Admin sees all; maintenance staff see requests they have been
// assigned (active or completed); students and faculty see their own reports.
maintenanceRouter.get('/', asyncHandler(async (req, res) => {
  let scope;
  if (req.user.user_type === 'ADMIN') {
    scope = '';
  } else if (req.user.user_type === 'MAINTENANCE') {
    scope = `WHERE EXISTS (
      SELECT 1 FROM staff_assignments sa
      WHERE sa.request_id = mr.request_id AND sa.staff_user_id = $1
    )`;
  } else {
    scope = 'WHERE mr.submitted_by = $1';
  }

  const { rows } = await query(
    `${REQUEST_SELECT}
     ${scope}
     ORDER BY (mr.request_status IN ('RESOLVED', 'CLOSED')) ASC,
              CASE mr.priority WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 3 ELSE 4 END,
              mr.created_at DESC`,
    [req.user.user_id],
  );
  res.json({ requests: rows });
}));

maintenanceRouter.get('/staff', requireType('ADMIN'), asyncHandler(async (_req, res) => {
  res.json({ staff: await getActiveMaintenanceStaff() });
}));

maintenanceRouter.get('/:id', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'request ID');
  const requestResult = await query(`${REQUEST_SELECT} WHERE mr.request_id = $2`, [req.user.user_id, id]);
  const request = requestResult.rows[0];
  if (!request) throw new HttpError(404, 'Maintenance request not found.');

  const user = req.user;
  let allowed = user.user_type === 'ADMIN' || request.submitted_by === user.user_id;
  if (!allowed && user.user_type === 'MAINTENANCE') {
    const assignment = await query(
      `SELECT 1 FROM staff_assignments WHERE request_id = $1 AND staff_user_id = $2 LIMIT 1`,
      [id, user.user_id],
    );
    allowed = assignment.rows.length > 0;
  }
  if (!allowed) throw new HttpError(403, 'You do not have access to this maintenance request.');

  const [updates, assignments] = await Promise.all([
    query(
      `SELECT mu.update_id, mu.previous_status, mu.new_status, mu.update_note, mu.updated_at,
              u.full_name AS updated_by_name
       FROM maintenance_updates mu
       JOIN app_users u ON u.user_id = mu.updated_by
       WHERE mu.request_id = $1
       ORDER BY mu.updated_at, mu.update_id`,
      [id],
    ),
    query(
      `SELECT sa.assignment_id, sa.staff_user_id, u.full_name AS staff_name, sa.assigned_role,
              sa.assignment_status, sa.assigned_at
       FROM staff_assignments sa
       JOIN app_users u ON u.user_id = sa.staff_user_id
       WHERE sa.request_id = $1
       ORDER BY (sa.assignment_status = 'ACTIVE') DESC, sa.assigned_at`,
      [id],
    ),
  ]);

  res.json({ request, updates: updates.rows, assignments: assignments.rows });
}));

maintenanceRouter.post('/', asyncHandler(async (req, res) => {
  requireFields(req.body, ['room_id', 'issue_title', 'issue_description', 'priority']);
  const roomId = parseId(req.body.room_id, 'room');
  const equipmentId = optionalId(req.body.equipment_id, 'equipment');
  const title = cleanText(req.body.issue_title, 150);
  const description = cleanText(req.body.issue_description, 2000);
  const priority = String(req.body.priority).toUpperCase();
  oneOf(priority, PRIORITIES, 'Priority');

  if (title.length < 4) throw new HttpError(400, 'Give the issue a short, clear title.');
  if (description.length < 10) throw new HttpError(400, 'Describe the issue in at least ten characters.');

  const roomCheck = await query(`SELECT room_id, room_number, facility_id FROM rooms WHERE room_id = $1`, [roomId]);
  if (roomCheck.rows.length === 0) throw new HttpError(404, 'Room not found.');

  if (equipmentId) {
    const equipmentCheck = await query(
      `SELECT equipment_id FROM equipment WHERE equipment_id = $1 AND room_id = $2`,
      [equipmentId, roomId],
    );
    if (equipmentCheck.rows.length === 0) {
      throw new HttpError(400, 'Choose equipment that is registered in the selected room.');
    }
  }

  const request = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `INSERT INTO maintenance_requests
         (submitted_by, room_id, equipment_id, issue_title, issue_description, priority)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING request_id, request_status, priority`,
      [req.user.user_id, roomId, equipmentId, title, description, priority],
    );
    await client.query(
      `INSERT INTO activity_logs (user_id, action_type, table_name, record_id, action_description)
       VALUES ($1, 'MAINTENANCE_REPORTED', 'maintenance_requests', $2, $3)`,
      [req.user.user_id, rows[0].request_id, `Maintenance request #${rows[0].request_id} logged: ${title}.`],
    );
    return rows[0];
  });

  res.status(201).json({
    message: 'Issue reported. Facilities staff will review it.',
    request: { ...request, room_number: roomCheck.rows[0].room_number },
  });
}));

maintenanceRouter.post('/:id/assign', requireType('ADMIN'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'request ID');
  requireFields(req.body, ['staff_user_id', 'assigned_role']);
  const staffId = parseId(req.body.staff_user_id, 'staff member');
  const assignedRole = cleanText(req.body.assigned_role, 50);
  if (assignedRole.length < 2) throw new HttpError(400, 'Enter the staff member’s duty for this request.');

  const result = await withTransaction(async (client) => {
    const requestResult = await client.query(
      `SELECT mr.request_id, mr.request_status, r.facility_id
       FROM maintenance_requests mr
       JOIN rooms r ON r.room_id = mr.room_id
       WHERE mr.request_id = $1
       FOR UPDATE OF mr`,
      [id],
    );
    const request = requestResult.rows[0];
    if (!request) throw new HttpError(404, 'Maintenance request not found.');
    if (['RESOLVED', 'CLOSED'].includes(request.request_status)) {
      throw new HttpError(409, 'Resolved or closed requests cannot receive a new assignment.');
    }

    const staffResult = await client.query(
      `SELECT user_id, full_name FROM app_users
       WHERE user_id = $1 AND user_type = 'MAINTENANCE' AND account_status = 'ACTIVE'`,
      [staffId],
    );
    if (staffResult.rows.length === 0) throw new HttpError(400, 'Choose an active maintenance staff member.');

    const existing = await client.query(
      `SELECT 1 FROM staff_assignments
       WHERE request_id = $1 AND staff_user_id = $2 AND assignment_status = 'ACTIVE'`,
      [id, staffId],
    );
    if (existing.rows.length > 0) throw new HttpError(409, 'That staff member is already assigned to this request.');

    await client.query(
      `INSERT INTO staff_assignments (staff_user_id, facility_id, request_id, assigned_role)
       VALUES ($1, $2, $3, $4)`,
      [staffId, request.facility_id, id, assignedRole],
    );

    if (request.request_status === 'OPEN') {
      await client.query(`SELECT set_config('app.activity_user_id', $1, true)`, [String(req.user.user_id)]);
      await client.query(
        `UPDATE maintenance_requests SET request_status = 'ASSIGNED' WHERE request_id = $1`,
        [id],
      );
    }

    await client.query(
      `INSERT INTO activity_logs (user_id, action_type, table_name, record_id, action_description)
       VALUES ($1, 'MAINTENANCE_ASSIGNED', 'maintenance_requests', $2, $3)`,
      [req.user.user_id, id, `Request #${id} assigned to ${staffResult.rows[0].full_name} as ${assignedRole}.`],
    );

    return { request_status: request.request_status === 'OPEN' ? 'ASSIGNED' : request.request_status };
  });

  res.json({ message: 'Staff member assigned', request_status: result.request_status });
}));

maintenanceRouter.post('/:id/updates', asyncHandler(async (req, res) => {
  if (!['ADMIN', 'MAINTENANCE'].includes(req.user.user_type)) {
    throw new HttpError(403, 'Only staff can update maintenance progress.');
  }
  const id = parseId(req.params.id, 'request ID');
  requireFields(req.body, ['new_status', 'update_note']);
  const newStatus = oneOf(String(req.body.new_status).toUpperCase(), STATUSES, 'New status');
  const note = cleanText(req.body.update_note, 1000);
  if (note.length < 3) throw new HttpError(400, 'Add a short note that explains this update.');

  const result = await withTransaction(async (client) => {
    const requestResult = await client.query(
      `SELECT request_id, request_status, submitted_by FROM maintenance_requests WHERE request_id = $1 FOR UPDATE`,
      [id],
    );
    const request = requestResult.rows[0];
    if (!request) throw new HttpError(404, 'Maintenance request not found.');
    const current = request.request_status;

    if (req.user.user_type === 'MAINTENANCE') {
      const assignment = await client.query(
        `SELECT 1 FROM staff_assignments
         WHERE request_id = $1 AND staff_user_id = $2 AND assignment_status = 'ACTIVE'`,
        [id, req.user.user_id],
      );
      if (assignment.rows.length === 0) {
        throw new HttpError(403, 'You can update only requests assigned to you.');
      }
      if (newStatus === 'CLOSED') {
        throw new HttpError(403, 'Only administrative staff can close a resolved request.');
      }
    }

    if (newStatus === current) throw new HttpError(409, `This request is already ${current}.`);
    const transitions = {
      ASSIGNED: ['IN_PROGRESS'],
      IN_PROGRESS: ['RESOLVED'],
      RESOLVED: ['CLOSED'],
    };
    if (!(transitions[current] || []).includes(newStatus)) {
      if (current === 'OPEN') throw new HttpError(409, 'Assign a staff member before work starts.');
      throw new HttpError(409, `A request cannot move from ${current} to ${newStatus}.`);
    }

    // The trigger after_maintenance_update reads this transaction-local value.
    await client.query(`SELECT set_config('app.activity_user_id', $1, true)`, [String(req.user.user_id)]);
    await client.query(
      `UPDATE maintenance_requests SET request_status = $1 WHERE request_id = $2`,
      [newStatus, id],
    );
    await client.query(
      `INSERT INTO maintenance_updates (request_id, updated_by, previous_status, new_status, update_note)
       VALUES ($1, $2, $3, $4, $5)`,
      [id, req.user.user_id, current, newStatus, note],
    );

    if (['RESOLVED', 'CLOSED'].includes(newStatus)) {
      await client.query(
        `UPDATE staff_assignments SET assignment_status = 'COMPLETED'
         WHERE request_id = $1 AND assignment_status = 'ACTIVE'`,
        [id],
      );
    }

    return { new_status: newStatus, previous_status: current };
  });

  res.json({
    message: `Request moved to ${result.new_status.replace('_', ' ').toLowerCase()}`,
    request_status: result.new_status,
  });
}));
