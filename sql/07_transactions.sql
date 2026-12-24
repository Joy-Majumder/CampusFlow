-- CampusFlow — transaction demonstration (PostgreSQL / Neon)
-- Run only when you want to change demo data:
--   psql "$DATABASE_URL" -f sql/07_transactions.sql
SET search_path TO campusflow, public;

-- A. Explicit transaction with ROLLBACK --------------------------------------
-- The purpose changes inside the transaction and is restored by ROLLBACK.
BEGIN;
UPDATE bookings
SET purpose = purpose || ' [uncommitted test]'
WHERE booking_id = 37;
SELECT booking_id, purpose FROM bookings WHERE booking_id = 37;
ROLLBACK;
SELECT booking_id, purpose FROM bookings WHERE booking_id = 37;

-- B. Approval workflow in one stored-procedure transaction --------------------
-- Booking 37 (room CSE-305, CURRENT_DATE + 1, 10:00-11:30) starts as PENDING.
-- The procedure locks the row, checks for a conflict, sets CONFIRMED and
-- approved_by, writes an activity log record, and COMMITs.
CALL sp_approve_booking(37, 3, NULL);

SELECT booking_id, booking_status, approved_by
FROM bookings
WHERE booking_id = 37;

SELECT action_type, user_id, record_id, action_description
FROM activity_logs
WHERE record_id = 37 AND table_name = 'bookings'
ORDER BY log_id DESC
LIMIT 3;

-- C. Conflict example ---------------------------------------------------------
-- To see ROLLBACK in action, insert a PENDING request that overlaps a confirmed
-- booking, then call the procedure for the new ID. The procedure returns
-- 'ROLLED BACK: Room already has a confirmed booking in this time slot.'
--
-- INSERT INTO bookings (user_id, room_id, booking_date, start_time, end_time, purpose)
-- VALUES (5, 1, CURRENT_DATE, '09:30', '10:30', 'Overlap test')
-- RETURNING booking_id;
--
-- CALL sp_approve_booking(<new_booking_id>, 3, NULL);
--
-- SELECT booking_status FROM bookings WHERE booking_id = <new_booking_id>;
-- -- Expected: PENDING
