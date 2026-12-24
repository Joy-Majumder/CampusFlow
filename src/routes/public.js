import { Router } from 'express';
import { query, getDbInfo } from '../db.js';
import { asyncHandler } from '../utils.js';

export const publicRouter = Router();

// Small, non-sensitive summary for the landing page. No names, emails or
// individual booking details leave the database through this route.
publicRouter.get('/overview', asyncHandler(async (_req, res) => {
  const [summary, db] = await Promise.all([
    query(`
      SELECT
        to_char(CURRENT_DATE, 'YYYY-MM-DD') AS today,
        (SELECT count(*)::int FROM facilities) AS facilities,
        (SELECT count(*)::int FROM rooms) AS rooms,
        (SELECT count(*)::int FROM rooms r
           JOIN facilities f ON f.facility_id = r.facility_id
          WHERE r.room_status = 'AVAILABLE' AND f.facility_status = 'ACTIVE') AS rooms_ready,
        (SELECT count(*)::int FROM equipment WHERE equipment_status <> 'RETIRED') AS equipment,
        (SELECT count(*)::int FROM bookings WHERE booking_status = 'CONFIRMED') AS confirmed_bookings,
        (SELECT count(*)::int FROM maintenance_requests
          WHERE request_status IN ('OPEN', 'ASSIGNED', 'IN_PROGRESS')) AS open_requests,
        (SELECT count(*)::int FROM app_users WHERE account_status = 'ACTIVE') AS active_users
    `),
    getDbInfo(),
  ]);

  const { today, ...stats } = summary.rows[0];
  res.json({
    today,
    stats,
    db: { database: db.database, version: db.version },
  });
}));
