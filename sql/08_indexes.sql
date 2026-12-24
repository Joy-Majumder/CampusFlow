-- CampusFlow — indexes for query performance (PostgreSQL / Neon)
SET search_path TO campusflow, public;

-- Index 1: filter bookings by status
CREATE INDEX IF NOT EXISTS idx_booking_status
  ON bookings (booking_status);

-- Index 2: fetch bookings for one room and date
CREATE INDEX IF NOT EXISTS idx_booking_room_date
  ON bookings (room_id, booking_date);

-- Index 3: filter maintenance requests by status
CREATE INDEX IF NOT EXISTS idx_maintenance_status
  ON maintenance_requests (request_status);

ANALYZE bookings;
ANALYZE maintenance_requests;
