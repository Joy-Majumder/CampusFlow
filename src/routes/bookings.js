import { Router } from 'express';
import { query, withTransaction } from '../db.js';
import { requireType } from '../auth.js';
import {
  asyncHandler, HttpError, requireFields, cleanText, parseId, isDateOnly, isTimeOnly,
  normalizeTime, optionalId,
} from '../utils.js';

export const bookingsRouter = Router();

function extractProcedureResult(result) {
  const row = result.rows?.[0];
  if (!row) return null;
  return row.p_result ?? Object.values(row)[0] ?? null;
}

// List bookings. Administrators see every booking; students and faculty see
// only their own rows.
bookingsRouter.get('/', requireType('ADMIN', 'STUDENT', 'FACULTY'), asyncHandler(async (req, res) => {
  const isAdmin = req.user.user_type === 'ADMIN';
  const { rows } = await query(
    `SELECT b.booking_id, b.user_id, b.room_id, r.room_number, f.facility_id, f.facility_name,
            u.full_name AS requester_name, u.user_type AS requester_type,
            to_char(b.booking_date, 'YYYY-MM-DD') AS booking_date,
            to_char(b.start_time, 'HH24:MI') AS start_time,
            to_char(b.end_time, 'HH24:MI') AS end_time,
            b.purpose, b.booking_status, b.approved_by, a.full_name AS approved_by_name,
            b.created_at,
            (b.booking_date >= CURRENT_DATE AND b.booking_status IN ('PENDING', 'CONFIRMED')) AS can_cancel
     FROM bookings b
     JOIN rooms r ON r.room_id = b.room_id
     JOIN facilities f ON f.facility_id = r.facility_id
     JOIN app_users u ON u.user_id = b.user_id
     LEFT JOIN app_users a ON a.user_id = b.approved_by
     WHERE ($1::boolean OR b.user_id = $2)
     ORDER BY (b.booking_date >= CURRENT_DATE) DESC,
              CASE WHEN b.booking_date >= CURRENT_DATE THEN b.booking_date END ASC NULLS LAST,
              b.booking_date DESC,
              b.start_time ASC`,
    [isAdmin, req.user.user_id],
  );

  const ids = rows.map((row) => row.booking_id);
  let equipmentRows = [];
  if (ids.length > 0) {
    const equipment = await query(
      `SELECT be.booking_equipment_id, be.booking_id, be.equipment_id, be.assigned_at, be.returned_at,
              e.equipment_name, e.equipment_category, e.serial_number
       FROM booking_equipment be
       JOIN equipment e ON e.equipment_id = be.equipment_id
       WHERE be.booking_id = ANY($1::int[])
       ORDER BY be.booking_equipment_id`,
      [ids],
    );
    equipmentRows = equipment.rows;
  }

  const equipmentByBooking = new Map();
  for (const item of equipmentRows) {
    if (!equipmentByBooking.has(item.booking_id)) equipmentByBooking.set(item.booking_id, []);
    equipmentByBooking.get(item.booking_id).push(item);
  }

  res.json({
    bookings: rows.map((booking) => ({
      ...booking,
      equipment: equipmentByBooking.get(booking.booking_id) || [],
    })),
  });
}));

bookingsRouter.post('/', requireType('ADMIN', 'STUDENT', 'FACULTY'), asyncHandler(async (req, res) => {
  requireFields(req.body, ['room_id', 'booking_date', 'start_time', 'end_time', 'purpose']);
  const roomId = parseId(req.body.room_id, 'room');
  const bookingDate = String(req.body.booking_date);
  const startTime = normalizeTime(req.body.start_time);
  const endTime = normalizeTime(req.body.end_time);
  const purpose = cleanText(req.body.purpose, 255);

  if (!isDateOnly(bookingDate)) throw new HttpError(400, 'Choose a valid booking date.');
  if (!isTimeOnly(startTime) || !isTimeOnly(endTime)) throw new HttpError(400, 'Choose valid start and end times.');
  if (startTime >= endTime) throw new HttpError(400, 'The end time must be later than the start time.');
  if (purpose.length < 3) throw new HttpError(400, 'Describe the purpose in at least three characters.');

  const { rows: roomRows } = await query(
    `SELECT r.room_id, r.room_status, f.facility_status, r.room_number, f.facility_name,
            (CURRENT_DATE > $2::date) AS is_past
     FROM rooms r JOIN facilities f ON f.facility_id = r.facility_id
     WHERE r.room_id = $1`,
    [roomId, bookingDate],
  );
  const room = roomRows[0];
  if (!room) throw new HttpError(404, 'Room not found.');
  if (room.is_past) throw new HttpError(400, 'Choose today or a future date for a new request.');
  if (room.room_status !== 'AVAILABLE' || room.facility_status !== 'ACTIVE') {
    throw new HttpError(409, 'This room is not open for booking right now.');
  }

  const { rows } = await query(
    `INSERT INTO bookings (user_id, room_id, booking_date, start_time, end_time, purpose)
     VALUES ($1, $2, $3::date, $4::time, $5::time, $6)
     RETURNING booking_id, booking_status`,
    [req.user.user_id, roomId, bookingDate, startTime, endTime, purpose],
  );

  res.status(201).json({
    message: 'Booking request submitted. It is pending staff review.',
    booking: { ...rows[0], room_number: room.room_number, facility_name: room.facility_name },
  });
}));

// Approval uses the stored procedure sp_approve_booking: one transaction
// handles the row lock, conflict check, status change, approver and audit log.
bookingsRouter.post('/:id/approve', requireType('ADMIN'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'booking ID');
  let result;
  try {
    result = await query('CALL sp_approve_booking($1, $2, NULL)', [id, req.user.user_id]);
  } catch (error) {
    if (error.code === '45000' || error.code === 'P0001') {
      throw new HttpError(409, error.message);
    }
    throw error;
  }
  const outcome = extractProcedureResult(result);
  if (!outcome) throw new HttpError(500, 'The approval procedure returned no result.');
  if (outcome.startsWith('ROLLED BACK')) {
    throw new HttpError(409, outcome.replace(/^ROLLED BACK:\s*/, ''));
  }
  res.json({ message: 'Booking confirmed', booking_status: 'CONFIRMED', result: outcome });
}));

bookingsRouter.post('/:id/reject', requireType('ADMIN'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'booking ID');
  await withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT b.booking_id, b.booking_status, b.room_id FROM bookings b WHERE b.booking_id = $1 FOR UPDATE`,
      [id],
    );
    const booking = rows[0];
    if (!booking) throw new HttpError(404, 'Booking not found.');
    if (booking.booking_status !== 'PENDING') {
      throw new HttpError(409, `Only pending requests can be rejected. This booking is ${booking.booking_status}.`);
    }
    await client.query(
      `UPDATE bookings SET booking_status = 'REJECTED', approved_by = $1 WHERE booking_id = $2`,
      [req.user.user_id, id],
    );
    await client.query(
      `INSERT INTO activity_logs (user_id, action_type, table_name, record_id, action_description)
       VALUES ($1, 'BOOKING_REJECTED', 'bookings', $2, $3)`,
      [req.user.user_id, id, `Booking #${id} rejected during staff review.`],
    );
  });
  res.json({ message: 'Booking rejected', booking_status: 'REJECTED' });
}));

bookingsRouter.post('/:id/cancel', requireType('ADMIN', 'STUDENT', 'FACULTY'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'booking ID');
  await withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT b.booking_id, b.user_id, b.booking_status,
              (b.booking_date < CURRENT_DATE) AS is_past
       FROM bookings b WHERE b.booking_id = $1 FOR UPDATE`,
      [id],
    );
    const booking = rows[0];
    if (!booking) throw new HttpError(404, 'Booking not found.');
    const isAdmin = req.user.user_type === 'ADMIN';
    if (!isAdmin && booking.user_id !== req.user.user_id) {
      throw new HttpError(403, 'You can only cancel your own bookings.');
    }
    if (!['PENDING', 'CONFIRMED'].includes(booking.booking_status)) {
      throw new HttpError(409, `This booking is already ${booking.booking_status} and cannot be cancelled.`);
    }
    if (booking.is_past) throw new HttpError(409, 'Past bookings cannot be cancelled.');

    await client.query(`UPDATE bookings SET booking_status = 'CANCELLED' WHERE booking_id = $1`, [id]);

    // Release any equipment that was still out for this booking.
    const released = await client.query(
      `UPDATE booking_equipment SET returned_at = now()
       WHERE booking_id = $1 AND returned_at IS NULL
       RETURNING equipment_id`,
      [id],
    );
    for (const row of released.rows) {
      await client.query(
        `UPDATE equipment e SET equipment_status = 'AVAILABLE'
         WHERE e.equipment_id = $1 AND e.equipment_status = 'ASSIGNED'
           AND NOT EXISTS (
             SELECT 1 FROM booking_equipment be
             WHERE be.equipment_id = e.equipment_id AND be.returned_at IS NULL
           )`,
        [row.equipment_id],
      );
    }

    await client.query(
      `INSERT INTO activity_logs (user_id, action_type, table_name, record_id, action_description)
       VALUES ($1, 'BOOKING_CANCELLED', 'bookings', $2, $3)`,
      [req.user.user_id, id, `Booking #${id} cancelled by ${req.user.full_name}.`],
    );
  });
  res.json({ message: 'Booking cancelled', booking_status: 'CANCELLED' });
}));

bookingsRouter.post('/:id/equipment', requireType('ADMIN'), asyncHandler(async (req, res) => {
  const bookingId = parseId(req.params.id, 'booking ID');
  const equipmentId = parseId(req.body?.equipment_id, 'equipment');

  await withTransaction(async (client) => {
    const bookingResult = await client.query(
      `SELECT booking_id, booking_status FROM bookings WHERE booking_id = $1 FOR UPDATE`,
      [bookingId],
    );
    const booking = bookingResult.rows[0];
    if (!booking) throw new HttpError(404, 'Booking not found.');
    if (booking.booking_status !== 'CONFIRMED') {
      throw new HttpError(409, 'Equipment can be assigned only to confirmed bookings.');
    }

    const equipmentResult = await client.query(
      `SELECT equipment_id, equipment_name, equipment_status, serial_number
       FROM equipment WHERE equipment_id = $1 FOR UPDATE`,
      [equipmentId],
    );
    const equipment = equipmentResult.rows[0];
    if (!equipment) throw new HttpError(404, 'Equipment not found.');
    if (['UNDER_MAINTENANCE', 'RETIRED'].includes(equipment.equipment_status)) {
      throw new HttpError(409, `${equipment.equipment_name} is ${equipment.equipment_status.toLowerCase().replace('_', ' ')} and cannot be assigned.`);
    }

    const active = await client.query(
      `SELECT be.booking_id FROM booking_equipment be
       WHERE be.equipment_id = $1 AND be.returned_at IS NULL
       ORDER BY be.assigned_at LIMIT 1`,
      [equipmentId],
    );
    if (active.rows.length > 0) {
      const holder = active.rows[0].booking_id;
      if (holder === bookingId) throw new HttpError(409, 'This equipment is already assigned to this booking.');
      throw new HttpError(409, `This equipment is still out on booking #${holder}. Return it before assigning it again.`);
    }
    if (equipment.equipment_status !== 'AVAILABLE') {
      throw new HttpError(409, 'This equipment is not marked as available.');
    }

    await client.query(
      `INSERT INTO booking_equipment (booking_id, equipment_id) VALUES ($1, $2)`,
      [bookingId, equipmentId],
    );
    await client.query(
      `UPDATE equipment SET equipment_status = 'ASSIGNED' WHERE equipment_id = $1`,
      [equipmentId],
    );
    await client.query(
      `INSERT INTO activity_logs (user_id, action_type, table_name, record_id, action_description)
       VALUES ($1, 'EQUIPMENT_ASSIGNED', 'booking_equipment', $2, $3)`,
      [req.user.user_id, bookingId, `Equipment #${equipmentId} (${equipment.equipment_name}) assigned to booking #${bookingId}.`],
    );
  });

  res.status(201).json({ message: 'Equipment assigned to the booking' });
}));

bookingsRouter.post('/:id/equipment/:beId/return', requireType('ADMIN'), asyncHandler(async (req, res) => {
  const bookingId = parseId(req.params.id, 'booking ID');
  const allocationId = parseId(req.params.beId, 'allocation ID');

  await withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT be.booking_equipment_id, be.equipment_id, be.returned_at, e.equipment_name
       FROM booking_equipment be
       JOIN equipment e ON e.equipment_id = be.equipment_id
       WHERE be.booking_equipment_id = $1 AND be.booking_id = $2
       FOR UPDATE OF be`,
      [allocationId, bookingId],
    );
    const allocation = rows[0];
    if (!allocation) throw new HttpError(404, 'Equipment allocation not found.');
    if (allocation.returned_at) throw new HttpError(409, 'This equipment was already returned.');

    await client.query(`UPDATE booking_equipment SET returned_at = now() WHERE booking_equipment_id = $1`, [allocationId]);
    await client.query(
      `UPDATE equipment e SET equipment_status = 'AVAILABLE'
       WHERE e.equipment_id = $1 AND e.equipment_status = 'ASSIGNED'
         AND NOT EXISTS (
           SELECT 1 FROM booking_equipment be
           WHERE be.equipment_id = e.equipment_id AND be.returned_at IS NULL
         )`,
      [allocation.equipment_id],
    );
    await client.query(
      `INSERT INTO activity_logs (user_id, action_type, table_name, record_id, action_description)
       VALUES ($1, 'EQUIPMENT_RETURNED', 'booking_equipment', $2, $3)`,
      [req.user.user_id, bookingId, `Equipment #${allocation.equipment_id} (${allocation.equipment_name}) returned from booking #${bookingId}.`],
    );
  });

  res.json({ message: 'Equipment marked as returned' });
}));
