-- CampusFlow — views
-- The views simplify reporting and hide administrative columns from general users.
SET search_path TO campusflow, public;

-- View 1: public_facility_view
-- General users see active facilities and their rooms. Department ownership and
-- facility_status (administrative fields) are deliberately excluded.
CREATE OR REPLACE VIEW public_facility_view AS
SELECT
  f.facility_id,
  f.facility_name,
  f.facility_type,
  f.location,
  f.description,
  r.room_id,
  r.room_number,
  r.capacity,
  r.room_type,
  r.room_status
FROM facilities f
LEFT JOIN rooms r ON r.facility_id = f.facility_id
WHERE f.facility_status = 'ACTIVE';

-- View 2: booking_overview_view
-- One readable row per booking for staff reporting.

CREATE OR REPLACE VIEW booking_overview_view AS
SELECT
  b.booking_id,
  b.user_id,
  u.full_name AS requester_name,
  u.user_type AS requester_type,
  b.room_id,
  r.room_number,
  f.facility_id,
  f.facility_name,
  b.booking_date,
  b.start_time,
  b.end_time,
  b.purpose,
  b.booking_status,
  b.approved_by,
  a.full_name AS approved_by_name,
  b.created_at
FROM bookings b
JOIN app_users u ON u.user_id = b.user_id
JOIN rooms r ON r.room_id = b.room_id
JOIN facilities f ON f.facility_id = r.facility_id
LEFT JOIN app_users a ON a.user_id = b.approved_by;

-- View 3: maintenance_dashboard_view
-- Request details with the affected room, assigned staff and latest update note.
CREATE OR REPLACE VIEW maintenance_dashboard_view AS
SELECT
  mr.request_id,
  mr.issue_title,
  mr.issue_description,
  mr.priority,
  mr.request_status,
  mr.created_at,
  mr.room_id,
  r.room_number,
  f.facility_id,
  f.facility_name,
  mr.submitted_by,
  su.full_name AS submitted_by_name,
  (
    SELECT string_agg(DISTINCT st.full_name, ', ' ORDER BY st.full_name)
    FROM staff_assignments sa
    JOIN app_users st ON st.user_id = sa.staff_user_id
    WHERE sa.request_id = mr.request_id
      AND sa.assignment_status = 'ACTIVE'
  ) AS assigned_staff,
  (
    SELECT string_agg(DISTINCT sa.assigned_role, ', ' ORDER BY sa.assigned_role)
    FROM staff_assignments sa
    WHERE sa.request_id = mr.request_id
      AND sa.assignment_status = 'ACTIVE'
  ) AS assigned_roles,
  (
    SELECT mu.update_note
    FROM maintenance_updates mu
    WHERE mu.request_id = mr.request_id
    ORDER BY mu.updated_at DESC, mu.update_id DESC
    LIMIT 1
  ) AS latest_update_note,
  (
    SELECT max(mu.updated_at)
    FROM maintenance_updates mu
    WHERE mu.request_id = mr.request_id
  ) AS last_updated_at
FROM maintenance_requests mr
JOIN rooms r ON r.room_id = mr.room_id
JOIN facilities f ON f.facility_id = r.facility_id
JOIN app_users su ON su.user_id = mr.submitted_by;
