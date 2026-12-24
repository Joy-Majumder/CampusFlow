-- CampusFlow — triggers and stored procedure (PostgreSQL / Neon)
SET search_path TO campusflow, public;

-- Trigger 1: before_booking_insert -------------------------------------------
-- Direct INSERT of a CONFIRMED booking is rejected when it overlaps another
-- confirmed booking for the same room, date and time window.
CREATE OR REPLACE FUNCTION fn_before_booking_insert() RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = campusflow, pg_temp
AS $$
BEGIN
  IF NEW.booking_status = 'CONFIRMED' AND EXISTS (
    SELECT 1
    FROM bookings b
    WHERE b.room_id = NEW.room_id
      AND b.booking_date = NEW.booking_date
      AND b.booking_status = 'CONFIRMED'
      AND b.start_time < NEW.end_time
      AND b.end_time > NEW.start_time
  ) THEN
    RAISE EXCEPTION 'Room already has a confirmed booking in this time slot.'
      USING ERRCODE = '45000';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS before_booking_insert ON bookings;
CREATE TRIGGER before_booking_insert
BEFORE INSERT ON bookings
FOR EACH ROW EXECUTE FUNCTION fn_before_booking_insert();

-- Companion trigger: before_booking_update ----------------------------------
-- The approval workflow moves a booking from PENDING to CONFIRMED with UPDATE,
-- so the same overlap rule must run when a booking becomes CONFIRMED.
CREATE OR REPLACE FUNCTION fn_before_booking_update() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.booking_status = 'CONFIRMED'
     AND (OLD.booking_status <> 'CONFIRMED'
          OR NEW.room_id <> OLD.room_id
          OR NEW.booking_date <> OLD.booking_date
          OR NEW.start_time <> OLD.start_time
          OR NEW.end_time <> OLD.end_time)
     AND EXISTS (
       SELECT 1
       FROM bookings b
       WHERE b.booking_id <> NEW.booking_id
         AND b.room_id = NEW.room_id
         AND b.booking_date = NEW.booking_date
         AND b.booking_status = 'CONFIRMED'
         AND b.start_time < NEW.end_time
         AND b.end_time > NEW.start_time
     ) THEN
    RAISE EXCEPTION 'Room already has a confirmed booking in this time slot.'
      USING ERRCODE = '45000';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS before_booking_update ON bookings;
CREATE TRIGGER before_booking_update
BEFORE UPDATE ON bookings
FOR EACH ROW EXECUTE FUNCTION fn_before_booking_update();

-- Trigger 2: before_maintenance_insert ---------------------------------------
-- Rejects invalid priorities. The table CHECK constraint is a second guard,
-- but the trigger provides a clear, task-specific error message.
CREATE OR REPLACE FUNCTION fn_before_maintenance_insert() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.priority IS NULL OR NEW.priority NOT IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL') THEN
    RAISE EXCEPTION 'Invalid maintenance priority: %. Use LOW, MEDIUM, HIGH or CRITICAL.', COALESCE(NEW.priority, 'NULL')
      USING ERRCODE = '45000';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS before_maintenance_insert ON maintenance_requests;
CREATE TRIGGER before_maintenance_insert
BEFORE INSERT ON maintenance_requests
FOR EACH ROW EXECUTE FUNCTION fn_before_maintenance_insert();

-- Trigger 3: after_booking_insert --------------------------------------------
CREATE OR REPLACE FUNCTION fn_after_booking_insert() RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = campusflow, pg_temp
AS $$
BEGIN
  INSERT INTO activity_logs (user_id, action_type, table_name, record_id, action_description)
  VALUES (
    NEW.user_id,
    'BOOKING_CREATED',
    'bookings',
    NEW.booking_id,
    format(
      'Booking #%s created for room #%s on %s from %s to %s (%s).',
      NEW.booking_id,
      NEW.room_id,
      to_char(NEW.booking_date, 'YYYY-MM-DD'),
      to_char(NEW.start_time, 'HH24:MI'),
      to_char(NEW.end_time, 'HH24:MI'),
      NEW.booking_status
    )
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS after_booking_insert ON bookings;
CREATE TRIGGER after_booking_insert
AFTER INSERT ON bookings
FOR EACH ROW EXECUTE FUNCTION fn_after_booking_insert();

-- Trigger 4: after_maintenance_update ----------------------------------------
-- Logs only real status transitions. The app sets the acting user for the
-- transaction with: SELECT set_config('app.activity_user_id', '<user_id>', true);
CREATE OR REPLACE FUNCTION fn_after_maintenance_update() RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = campusflow, pg_temp
AS $$
DECLARE
  v_actor INTEGER;
BEGIN
  IF OLD.request_status IS DISTINCT FROM NEW.request_status THEN
    v_actor := NULLIF(current_setting('app.activity_user_id', true), '')::INTEGER;
    INSERT INTO activity_logs (user_id, action_type, table_name, record_id, action_description)
    VALUES (
      COALESCE(v_actor, NEW.submitted_by),
      'MAINTENANCE_STATUS_CHANGED',
      'maintenance_requests',
      NEW.request_id,
      format('Maintenance request #%s moved from %s to %s.', NEW.request_id, OLD.request_status, NEW.request_status)
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS after_maintenance_update ON maintenance_requests;
CREATE TRIGGER after_maintenance_update
AFTER UPDATE OF request_status ON maintenance_requests
FOR EACH ROW EXECUTE FUNCTION fn_after_maintenance_update();

-- Stored procedure: sp_approve_booking ---------------------------------------
-- A single transaction: lock the booking, check status and conflicts, update
-- the booking and approver, write an audit record, then COMMIT. Failed checks
-- perform ROLLBACK and return a message. Unexpected SQL errors abort the CALL
-- and PostgreSQL rolls the whole transaction back automatically.
-- Called from SQL as: CALL sp_approve_booking(37, 3, NULL);
--
-- The procedure has no EXCEPTION block on purpose: in PostgreSQL an exception
-- handler starts a subtransaction, and COMMIT/ROLLBACK is not allowed inside it.
DROP PROCEDURE IF EXISTS sp_approve_booking(INTEGER, INTEGER, TEXT);
CREATE OR REPLACE PROCEDURE sp_approve_booking(
  IN p_booking_id INTEGER,
  IN p_staff_id INTEGER,
  INOUT p_result TEXT
)
LANGUAGE plpgsql AS $$
DECLARE
  v_booking bookings%ROWTYPE;
  v_conflicts INTEGER := 0;
BEGIN
  SELECT * INTO v_booking
  FROM bookings
  WHERE booking_id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    ROLLBACK;
    p_result := 'ROLLED BACK: Booking not found.';
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM app_users
    WHERE user_id = p_staff_id AND user_type = 'ADMIN' AND account_status = 'ACTIVE'
  ) THEN
    ROLLBACK;
    p_result := 'ROLLED BACK: Approver is not an active administrator.';
    RETURN;
  END IF;

  IF v_booking.booking_status <> 'PENDING' THEN
    ROLLBACK;
    p_result := format('ROLLED BACK: Booking is already %s.', v_booking.booking_status);
    RETURN;
  END IF;

  SELECT count(*) INTO v_conflicts
  FROM bookings b
  WHERE b.booking_id <> p_booking_id
    AND b.room_id = v_booking.room_id
    AND b.booking_date = v_booking.booking_date
    AND b.booking_status = 'CONFIRMED'
    AND b.start_time < v_booking.end_time
    AND b.end_time > v_booking.start_time;

  IF v_conflicts > 0 THEN
    ROLLBACK;
    p_result := 'ROLLED BACK: Room already has a confirmed booking in this time slot.';
    RETURN;
  END IF;

  UPDATE bookings
  SET booking_status = 'CONFIRMED', approved_by = p_staff_id
  WHERE booking_id = p_booking_id;

  INSERT INTO activity_logs (user_id, action_type, table_name, record_id, action_description)
  VALUES (
    p_staff_id,
    'BOOKING_APPROVED',
    'bookings',
    p_booking_id,
    format(
      'Booking #%s approved for room #%s on %s.',
      p_booking_id,
      v_booking.room_id,
      to_char(v_booking.booking_date, 'YYYY-MM-DD')
    )
  );

  COMMIT;
  p_result := 'CONFIRMED';
END;
$$;
