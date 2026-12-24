-- CampusFlow — PostgreSQL roles, GRANT and REVOKE
-- Run with: psql "$DATABASE_URL" -f sql/05_roles.sql
--
-- Roles and login users are cluster-level objects; they survive a schema rebuild.
-- The script is idempotent: it creates a role only when it is missing, so it can
-- be run again after rebuilding the campusflow schema.
--
-- Demo login accounts (never use these passwords in production):
--   cf_admin   / CampusFlow#Admin26   -> campus_admin
--   cf_staff   / CampusFlow#Staff26   -> campus_staff
--   cf_student / CampusFlow#Student26 -> campus_student

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'campus_admin') THEN
    CREATE ROLE campus_admin NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'campus_staff') THEN
    CREATE ROLE campus_staff NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'campus_student') THEN
    CREATE ROLE campus_student NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cf_admin') THEN
    CREATE ROLE cf_admin LOGIN PASSWORD 'CampusFlow#Admin26' IN ROLE campus_admin;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cf_staff') THEN
    CREATE ROLE cf_staff LOGIN PASSWORD 'CampusFlow#Staff26' IN ROLE campus_staff;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cf_student') THEN
    CREATE ROLE cf_student LOGIN PASSWORD 'CampusFlow#Student26' IN ROLE campus_student;
  END IF;
END
$$;

-- Schema access ---------------------------------------------------------------
GRANT USAGE ON SCHEMA campusflow TO campus_admin, campus_staff, campus_student;

-- Role 1: campus_admin --------------------------------------------------------
-- Full data access on the 13 application tables and both reporting objects,
-- including the authentication tables (app_users, login_attempts, user_sessions).
GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON ALL TABLES IN SCHEMA campusflow TO campus_admin;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA campusflow TO campus_admin;
REVOKE ALL ON PROCEDURE campusflow.sp_approve_booking(INTEGER, INTEGER, TEXT) FROM PUBLIC;
GRANT EXECUTE ON PROCEDURE campusflow.sp_approve_booking(INTEGER, INTEGER, TEXT) TO campus_admin;
GRANT campus_admin TO cf_admin;

-- Give the demo login users a known schema search path so they can call the
-- procedure and fire triggers from psql without setting search_path by hand.
ALTER ROLE cf_admin SET search_path = campusflow, public;
ALTER ROLE cf_staff SET search_path = campusflow, public;
ALTER ROLE cf_student SET search_path = campusflow, public;

-- Role 2: campus_staff --------------------------------------------------------
-- Start broad, then REVOKE everything before granting the exact list back.
-- This shows GRANT and REVOKE doing real work instead of only being listed.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA campusflow TO campus_staff;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA campusflow TO campus_staff;

-- Remove the broad access.
REVOKE ALL ON ALL TABLES IN SCHEMA campusflow FROM campus_staff;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA campusflow FROM campus_staff;

-- Read access to operational tables and the reporting views.
GRANT SELECT ON campusflow.facilities, campusflow.rooms, campusflow.equipment,
  campusflow.departments, campusflow.bookings, campusflow.booking_equipment,
  campusflow.maintenance_requests, campusflow.maintenance_updates,
  campusflow.staff_assignments TO campus_staff;
GRANT SELECT ON campusflow.public_facility_view, campusflow.booking_overview_view,
  campusflow.maintenance_dashboard_view TO campus_staff;

-- Sensitive columns hidden: phone, password_hash and account administration are
-- not available. Only the columns needed to show names and roles are granted.
GRANT SELECT (user_id, department_id, full_name, email, user_type, account_status, created_at)
  ON campusflow.app_users TO campus_staff;

-- Authentication tables are never readable or writable by front-desk staff.
REVOKE ALL ON campusflow.login_attempts, campusflow.user_sessions FROM campus_staff;

-- Operational changes allowed; no DELETE on any table. Activity log rows are
-- append-only for staff: the table can receive INSERT rows (sp_approve_booking
-- writes its audit row as the invoker) but staff cannot read, change or delete
-- existing audit entries. Booking and maintenance triggers are SECURITY
-- DEFINER functions, so their audit writes need no extra table privileges.
GRANT INSERT, UPDATE ON campusflow.bookings, campusflow.booking_equipment,
  campusflow.maintenance_requests, campusflow.maintenance_updates,
  campusflow.staff_assignments TO campus_staff;
GRANT INSERT ON campusflow.activity_logs TO campus_staff;
GRANT USAGE, SELECT ON SEQUENCE campusflow.bookings_booking_id_seq,
  campusflow.booking_equipment_booking_equipment_id_seq,
  campusflow.maintenance_requests_request_id_seq,
  campusflow.maintenance_updates_update_id_seq,
  campusflow.staff_assignments_assignment_id_seq,
  campusflow.activity_logs_log_id_seq TO campus_staff;
GRANT EXECUTE ON PROCEDURE campusflow.sp_approve_booking(INTEGER, INTEGER, TEXT) TO campus_staff;
GRANT campus_staff TO cf_staff;

-- Role 3: campus_student ------------------------------------------------------
-- Public room information and the ability to submit a pending booking request.
-- No access to other users, activity logs, maintenance tables, authentication
-- tables, equipment allocation or administration data.
REVOKE ALL ON ALL TABLES IN SCHEMA campusflow FROM campus_student;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA campusflow FROM campus_student;
GRANT SELECT ON campusflow.public_facility_view TO campus_student;
GRANT INSERT (user_id, room_id, booking_date, start_time, end_time, purpose)
  ON campusflow.bookings TO campus_student;
GRANT USAGE, SELECT ON SEQUENCE campusflow.bookings_booking_id_seq TO campus_student;
GRANT USAGE ON SCHEMA campusflow TO campus_student;
GRANT campus_student TO cf_student;
