-- CampusFlow — analytical queries (PostgreSQL / Neon)
-- Each query uses the same text that is shown on the Reports page in the app.
SET search_path TO campusflow, public;

-- Query 1: Confirmed bookings with user, room and facility information (INNER JOIN)
SELECT
  b.booking_id,
  u.full_name AS requester,
  r.room_number,
  f.facility_name,
  to_char(b.booking_date, 'DD Mon YYYY') AS booking_date,
  to_char(b.start_time, 'HH24:MI') AS start_time,
  to_char(b.end_time, 'HH24:MI') AS end_time,
  b.purpose
FROM bookings b
JOIN app_users u ON u.user_id = b.user_id
JOIN rooms r ON r.room_id = b.room_id
JOIN facilities f ON f.facility_id = r.facility_id
WHERE b.booking_status = 'CONFIRMED'
ORDER BY b.booking_date, b.start_time, r.room_number;

-- Query 2: Confirmed bookings with their assigned equipment (multi-table JOIN)
SELECT
  b.booking_id,
  r.room_number,
  f.facility_name,
  to_char(b.booking_date, 'DD Mon YYYY') AS booking_date,
  e.equipment_name,
  e.equipment_category,
  CASE WHEN be.returned_at IS NULL THEN 'OUT' ELSE 'RETURNED' END AS allocation_state
FROM bookings b
JOIN app_users u ON u.user_id = b.user_id
JOIN rooms r ON r.room_id = b.room_id
JOIN facilities f ON f.facility_id = r.facility_id
JOIN booking_equipment be ON be.booking_id = b.booking_id
JOIN equipment e ON e.equipment_id = be.equipment_id
WHERE b.booking_status = 'CONFIRMED'
ORDER BY b.booking_date, b.booking_id, e.equipment_name;

-- Query 3: Maintenance requests with assigned staff (multiple JOINs)
SELECT
  mr.request_id,
  mr.issue_title,
  r.room_number,
  f.facility_name,
  staff.full_name AS assigned_staff,
  d.department_code AS staff_department,
  sa.assigned_role,
  mr.priority,
  mr.request_status
FROM maintenance_requests mr
JOIN rooms r ON r.room_id = mr.room_id
JOIN facilities f ON f.facility_id = r.facility_id
JOIN staff_assignments sa ON sa.request_id = mr.request_id
JOIN app_users staff ON staff.user_id = sa.staff_user_id
LEFT JOIN departments d ON d.department_id = staff.department_id
WHERE sa.assignment_status <> 'CANCELLED'
ORDER BY
  CASE mr.priority WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 3 ELSE 4 END,
  mr.created_at;

-- Query 4: All facilities, including facilities without rooms (LEFT JOIN)
SELECT
  f.facility_name,
  f.facility_type,
  f.facility_status,
  r.room_number,
  r.room_type,
  r.capacity,
  r.room_status
FROM facilities f
LEFT JOIN rooms r ON r.facility_id = f.facility_id
ORDER BY f.facility_name, r.room_number;

-- Query 5: Users who have made more than three bookings (GROUP BY + HAVING)
SELECT
  u.user_id,
  u.full_name,
  u.user_type,
  COUNT(b.booking_id) AS total_bookings
FROM app_users u
JOIN bookings b ON b.user_id = u.user_id
GROUP BY u.user_id, u.full_name, u.user_type
HAVING COUNT(b.booking_id) > 3
ORDER BY total_bookings DESC, u.full_name;

-- Query 6: Facilities with more than five confirmed bookings (GROUP BY + HAVING)
SELECT
  f.facility_id,
  f.facility_name,
  COUNT(b.booking_id) AS confirmed_bookings
FROM facilities f
JOIN rooms r ON r.facility_id = f.facility_id
JOIN bookings b ON b.room_id = r.room_id
WHERE b.booking_status = 'CONFIRMED'
GROUP BY f.facility_id, f.facility_name
HAVING COUNT(b.booking_id) > 5
ORDER BY confirmed_bookings DESC;

-- Query 7: Total maintenance requests handled by each staff member (aggregate)
SELECT
  staff.user_id,
  staff.full_name AS staff_member,
  COALESCE(d.department_code, '-') AS department,
  COUNT(DISTINCT sa.request_id) AS requests_handled,
  COUNT(DISTINCT sa.request_id) FILTER (WHERE sa.assignment_status = 'COMPLETED') AS completed_requests,
  COUNT(DISTINCT sa.request_id) FILTER (WHERE sa.assignment_status = 'ACTIVE') AS active_requests
FROM app_users staff
LEFT JOIN departments d ON d.department_id = staff.department_id
LEFT JOIN staff_assignments sa ON sa.staff_user_id = staff.user_id AND sa.request_id IS NOT NULL
WHERE staff.user_type = 'MAINTENANCE'
GROUP BY staff.user_id, staff.full_name, d.department_code
ORDER BY requests_handled DESC, staff.full_name;

-- Query 8: Users who have never made a booking (NOT EXISTS)
SELECT
  u.user_id,
  u.full_name,
  u.user_type,
  u.email,
  COALESCE(d.department_code, '-') AS department
FROM app_users u
LEFT JOIN departments d ON d.department_id = u.department_id
WHERE NOT EXISTS (
  SELECT 1 FROM bookings b WHERE b.user_id = u.user_id
)
ORDER BY u.user_type, u.full_name;

-- Query 9: Rooms that have never been booked (correlated NOT EXISTS)
SELECT
  r.room_id,
  r.room_number,
  r.room_type,
  r.capacity,
  r.room_status,
  f.facility_name
FROM rooms r
JOIN facilities f ON f.facility_id = r.facility_id
WHERE NOT EXISTS (
  SELECT 1 FROM bookings b WHERE b.room_id = r.room_id
)
ORDER BY f.facility_name, r.room_number;

-- Query 10: Equipment assigned to a particular booking (#3) using IN
SELECT
  e.equipment_id,
  e.equipment_name,
  e.equipment_category,
  e.serial_number
FROM equipment e
WHERE e.equipment_id IN (
  SELECT be.equipment_id
  FROM booking_equipment be
  WHERE be.booking_id = 3
)
ORDER BY e.equipment_name;

-- Query 11: Facilities above the average confirmed-booking count (subquery)
WITH per_facility AS (
  SELECT
    f.facility_id,
    f.facility_name,
    COUNT(b.booking_id) AS confirmed_bookings
  FROM facilities f
  LEFT JOIN rooms r ON r.facility_id = f.facility_id
  LEFT JOIN bookings b ON b.room_id = r.room_id AND b.booking_status = 'CONFIRMED'
  GROUP BY f.facility_id, f.facility_name
)
SELECT
  facility_name,
  confirmed_bookings,
  ROUND((SELECT AVG(confirmed_bookings) FROM per_facility), 2) AS average_across_facilities
FROM per_facility
WHERE confirmed_bookings > (SELECT AVG(confirmed_bookings) FROM per_facility)
ORDER BY confirmed_bookings DESC, facility_name;

-- Query 12: Monthly booking report ordered by booking count (GROUP BY + ORDER BY)
SELECT
  to_char(date_trunc('month', booking_date), 'Mon YYYY') AS month,
  COUNT(*) AS total_bookings,
  COUNT(*) FILTER (WHERE booking_status = 'CONFIRMED') AS confirmed,
  COUNT(*) FILTER (WHERE booking_status = 'PENDING') AS pending,
  COUNT(*) FILTER (WHERE booking_status = 'COMPLETED') AS completed,
  COUNT(*) FILTER (WHERE booking_status IN ('CANCELLED', 'REJECTED')) AS cancelled_or_rejected
FROM bookings
GROUP BY date_trunc('month', booking_date)
ORDER BY total_bookings DESC, date_trunc('month', booking_date) DESC;
