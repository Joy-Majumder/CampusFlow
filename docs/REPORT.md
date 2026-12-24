# CampusFlow — University Campus Resource & Facility Management System

**Database Management Systems — Mini Project Report**  
**United International University**  
**Implementation target:** Neon PostgreSQL (PostgreSQL 16/17 compatible)  
**Verified on:** PostgreSQL 14.24 (local), Node.js 22, Google Chrome (headless)  
**Report date:** 24 December 2026

---

## Abstract

CampusFlow is a database-backed web application for managing university rooms, equipment and maintenance work. Students and faculty request rooms; administrators review requests, allocate equipment and maintain the facility register; maintenance staff progress repair requests from assignment to closure. Every operation is stored in a normalised PostgreSQL database and selected operations are written to an audit trail by triggers and a stored procedure.

The project delivers the full DBMS brief using Neon-compatible PostgreSQL: **13 tables** (11 core tables plus `login_attempts` and `user_sessions` for the authentication module), primary, foreign, unique and check constraints, realistic seed data for United International University, **12 report queries**, **3 views**, **5 triggers**, a **stored procedure** with explicit transaction control, **3 indexes with `EXPLAIN ANALYZE` evidence**, and role-based database access using `GRANT` and `REVOKE`. On top of the database is a modern, responsive single-page interface and a complete email + password authentication and role-based authorisation layer.

The database was verified with an automated 41-check database script, a 16-check HTTP authentication script and a 16-step browser workflow test. All checks passed on local PostgreSQL 14.24. No live Neon connection string was available during development, so Neon deployment itself remains to be executed by the user with the supplied setup script.

---

## 1. Introduction

### 1.1 Background

University campuses coordinate a large number of shared resources: classrooms, laboratories, studios, auditoriums, sports facilities, projectors, computers, laboratory instruments and maintenance technicians. When these are tracked in separate spreadsheets or message threads, double bookings, lost equipment and delayed repairs are common.

CampusFlow centralises this work in one relational database and one web application. It is intentionally scoped as a mini project, but it keeps realistic constraints and workflows: a room cannot hold two confirmed bookings at overlapping times, equipment cannot be allocated twice at once, only active accounts can sign in, and maintenance work follows a visible status timeline.

### 1.2 Objectives

1. Design a normalised relational database for campus resource management with clear entities, relationships and integrity rules.
2. Implement the required SQL features: constraints, seed data, report queries, views, triggers, a stored procedure, indexes with query plans, transactions and `GRANT`/`REVOKE` roles.
3. Add a secure authentication and authorisation module: password hashing, account-status checks, login-attempt tracking, server-side sessions and role-based access control at both application and database level.
4. Present the system through a modern, responsive and accessible user interface with no frontend build step.
5. Verify the database, authentication and user workflows with reproducible scripts and captured evidence.

### 1.3 Chosen platform

The original brief names MySQL 8.0+. The project owner selected **Neon**, which is a hosted PostgreSQL service. PostgreSQL was therefore used for all database code and for the server driver (`pg`). Section 4.7 maps the MySQL brief to its PostgreSQL equivalent. The application opens SSL automatically for any non-local `DATABASE_URL`, and all SQL files are plain PostgreSQL scripts that can be run in the Neon SQL editor or with `psql`.

---

## 2. System Analysis

### 2.1 Actors

| Actor | Description | Main actions |
|---|---|---|
| Student | Requests rooms and reports issues | Browse active facilities and rooms, submit a pending booking, cancel an allowed booking, report a maintenance issue, view own bookings and reports |
| Faculty | Same workspace as student | Same as student; also sees own requests and reports |
| Administrator | Manages campus operations and data | Approve/reject bookings, allocate and return equipment, assign maintenance staff, close resolved requests, manage facilities, rooms, equipment, departments and users, view reports and activity log |
| Maintenance staff | Resolves assigned repairs | See assigned maintenance requests, advance status with notes, view equipment register and room reference |

### 2.2 Core workflows

1. **Room request and approval:** A student, faculty member or admin selects an available room from an active facility and submits a pending booking. An administrator approves or rejects it. Approval calls `sp_approve_booking`, which locks the row, checks for overlapping confirmed bookings and either confirms the booking or rolls back with a message.
2. **Equipment allocation:** After approval, an administrator can assign available equipment to a confirmed booking. Equipment status becomes `ASSIGNED` until it is returned from the booking detail view.
3. **Maintenance lifecycle:** Any signed-in user can report a room issue with a priority. An administrator assigns a maintenance staff member. The assigned staff member moves the request `ASSIGNED → IN_PROGRESS → RESOLVED`; an administrator closes a resolved request. Each real status change is logged by a trigger and added to the request timeline.
4. **Account administration:** An administrator creates accounts with an initial password (hashed with Argon2id), adds departments, and activates or deactivates accounts. Inactive and suspended users cannot sign in, and an active session is revoked if the account becomes inactive.
5. **Reporting:** Administrators run 12 live SQL reports from the Reports screen and inspect the activity log.

### 2.3 Functional requirements

- Maintain departments, users, facilities, rooms, equipment, bookings, booking equipment allocations, maintenance requests, maintenance updates, staff assignments, activity logs, login attempts and sessions.
- Enforce data integrity: valid statuses, capacities, time ranges, unique emails/phones/serials/room numbers per facility, and valid foreign keys.
- Prevent overlapping confirmed bookings for the same room and date through both database triggers and the approval procedure.
- Provide 12 meaningful `SELECT` reports covering joins, aggregates, subqueries and grouping.
- Provide sign-in, sign-out, account-status enforcement, attempt logging, rate limiting and role-based page/API access.
- Provide a usable responsive interface for desktop and mobile.

### 2.4 Non-functional requirements

- Parameterised SQL to prevent SQL injection.
- Passwords never stored or logged in plain text.
- Session cookie not readable by JavaScript (`HttpOnly`), with a server-side revocable session record.
- Safe error messages; unexpected database details are not returned to clients.
- Responsive layout and keyboard-accessible dialogs/tables with sensible colour contrast.
- Reproducible setup and verification scripts.

---

## 3. Database Design

### 3.1 Entity–relationship model

The complete Mermaid source with attributes is in [`docs/er-diagram.mmd`](er-diagram.mmd) and is embedded below.

```mermaid
erDiagram
  departments ||--o{ app_users : "has members"
  departments ||--o{ facilities : "owns"
  facilities ||--o{ rooms : "contains"
  facilities ||--o{ staff_assignments : "has duties in"
  rooms ||--o{ equipment : "houses"
  rooms ||--o{ bookings : "is booked in"
  rooms ||--o{ maintenance_requests : "is affected by"
  app_users ||--o{ bookings : "requests"
  app_users |o--o{ bookings : "approves"
  bookings ||--o{ booking_equipment : "allocates"
  equipment ||--o{ booking_equipment : "is allocated as"
  equipment |o--o{ maintenance_requests : "is affected item"
  app_users ||--o{ maintenance_requests : "submits"
  maintenance_requests ||--o{ maintenance_updates : "has timeline"
  app_users ||--o{ maintenance_updates : "writes"
  maintenance_requests |o--o{ staff_assignments : "is assigned via"
  app_users ||--o{ staff_assignments : "serves as"
  app_users |o--o{ activity_logs : "performs"
  app_users |o--o{ login_attempts : "attempts sign-in"
  app_users ||--o{ user_sessions : "owns"

  departments {
    INTEGER department_id PK
    VARCHAR department_name UK
    VARCHAR department_code UK
  }
  app_users {
    INTEGER user_id PK
    INTEGER department_id FK
    VARCHAR email UK
    VARCHAR phone UK
    VARCHAR user_type "STUDENT | FACULTY | ADMIN | MAINTENANCE"
    VARCHAR account_status "ACTIVE | INACTIVE | SUSPENDED"
    VARCHAR password_hash "Argon2id"
  }
  facilities {
    INTEGER facility_id PK
    INTEGER department_id FK
    VARCHAR facility_name
    VARCHAR facility_type
    VARCHAR facility_status "ACTIVE | UNDER_MAINTENANCE | INACTIVE"
  }
  rooms {
    INTEGER room_id PK
    INTEGER facility_id FK
    VARCHAR room_number "UK with facility_id"
    INTEGER capacity "CHECK 1..1000"
    VARCHAR room_status "AVAILABLE | OCCUPIED | MAINTENANCE | CLOSED"
  }
  equipment {
    INTEGER equipment_id PK
    INTEGER room_id FK
    VARCHAR serial_number UK
    VARCHAR equipment_condition "EXCELLENT | GOOD | FAIR | DAMAGED"
    VARCHAR equipment_status "AVAILABLE | ASSIGNED | UNDER_MAINTENANCE | RETIRED"
  }
  bookings {
    INTEGER booking_id PK
    INTEGER user_id FK
    INTEGER room_id FK
    DATE booking_date
    TIME start_time "CHECK end_time > start_time"
    TIME end_time
    VARCHAR booking_status "PENDING | CONFIRMED | REJECTED | CANCELLED | COMPLETED"
    INTEGER approved_by FK
  }
  booking_equipment {
    INTEGER booking_equipment_id PK
    INTEGER booking_id FK
    INTEGER equipment_id FK "UK with booking_id"
    TIMESTAMPTZ assigned_at
    TIMESTAMPTZ returned_at
  }
  maintenance_requests {
    INTEGER request_id PK
    INTEGER submitted_by FK
    INTEGER room_id FK
    INTEGER equipment_id FK
    VARCHAR priority "LOW | MEDIUM | HIGH | CRITICAL"
    VARCHAR request_status "OPEN | ASSIGNED | IN_PROGRESS | RESOLVED | CLOSED"
  }
  maintenance_updates {
    INTEGER update_id PK
    INTEGER request_id FK
    INTEGER updated_by FK
    VARCHAR previous_status
    VARCHAR new_status
    TEXT update_note
  }
  staff_assignments {
    INTEGER assignment_id PK
    INTEGER staff_user_id FK
    INTEGER facility_id FK
    INTEGER request_id FK
    VARCHAR assigned_role
    VARCHAR assignment_status "ACTIVE | COMPLETED | CANCELLED"
  }
  activity_logs {
    BIGINT log_id PK
    INTEGER user_id FK
    VARCHAR action_type
    VARCHAR table_name
    INTEGER record_id
  }
  login_attempts {
    BIGINT attempt_id PK
    VARCHAR email
    INTEGER user_id FK
    BOOLEAN success
    VARCHAR failure_reason
    TIMESTAMPTZ attempted_at
  }
  user_sessions {
    BIGINT session_id PK
    INTEGER user_id FK
    CHAR token_hash UK "SHA-256 of cookie token"
    TIMESTAMPTZ expires_at
    TIMESTAMPTZ revoked_at
  }
```

### 3.2 Relational schema and table dictionary

The schema is `campusflow` (all tables created in `sql/01_schema.sql`).

| # | Table | Purpose and key columns | Important constraints / delete rules |
|---|---|---|---|
| 1 | `departments` | Academic/administrative departments. `department_id` PK, name, code, description. | Unique name and code. Referenced by `app_users` and `facilities` with `ON DELETE SET NULL`. |
| 2 | `app_users` | All accounts including auth data. `user_id` PK, `department_id` FK, `full_name`, `email`, `phone`, `user_type`, `account_status`, `password_hash`, `created_at`. | Unique email and phone (`phone` nullable); checks for `user_type` and `account_status`; `department_id ON DELETE SET NULL`; `password_hash` NOT NULL. |
| 3 | `facilities` | Campus facilities. `facility_id` PK, `department_id` FK, name, type, location, description, status. | `facility_status` in `ACTIVE / UNDER_MAINTENANCE / INACTIVE`; department `SET NULL`. |
| 4 | `rooms` | Rooms inside facilities. `room_id` PK, `facility_id` FK, `room_number`, `capacity`, `room_type`, `room_status`. | Unique `(facility_id, room_number)`; capacity 1–1000; room status check; facility `ON DELETE CASCADE`. |
| 5 | `equipment` | Equipment register. `equipment_id` PK, `room_id` FK nullable, name, category, serial, condition, status. | Unique serial; condition and status checks; room `ON DELETE SET NULL`. |
| 6 | `bookings` | Room requests and reservations. `booking_id` PK, `user_id`, `room_id`, date, start/end time, purpose, status, `approved_by`, `created_at`. | `end_time > start_time`; status check; user/room `ON DELETE RESTRICT`; approver `ON DELETE SET NULL`. |
| 7 | `booking_equipment` | Equipment allocated to a booking with assign/return timestamps. | Unique `(booking_id, equipment_id)`; booking `ON DELETE CASCADE`; equipment `ON DELETE RESTRICT`. |
| 8 | `maintenance_requests` | Reported issues. `request_id` PK, `submitted_by`, `room_id`, optional `equipment_id`, title, description, priority, status, `created_at`. | Priority and status checks; submitter/room `RESTRICT`; equipment `SET NULL`. |
| 9 | `maintenance_updates` | Timeline of status changes and notes. | New/previous status checks; request `ON DELETE CASCADE`; user `ON DELETE RESTRICT`. |
| 10 | `staff_assignments` | Staff member assigned to a facility/request with a role. | Assignment status check; staff/facility `RESTRICT`; request `SET NULL`. |
| 11 | `activity_logs` | Audit trail of significant actions. `log_id` PK, optional `user_id`, `action_type`, `table_name`, `record_id`, description, timestamp. | User `ON DELETE SET NULL`; written by triggers, procedure and API handlers. |
| 12 | `login_attempts` | Every sign-in attempt (email, optional `user_id`, IP, user agent, success, reason, time). | Index on `(email, attempted_at DESC)`; user `ON DELETE SET NULL`; no password column. |
| 13 | `user_sessions` | Server-side sessions. `session_id` PK, `user_id`, `token_hash` (SHA-256 hex), IP, user agent, created/expires/last seen/revoked timestamps. | Unique `token_hash`; user `ON DELETE CASCADE`; indexes on user and expiry. |

### 3.3 Seed data

`sql/02_seed.sql` loads realistic UIU data:

| Table | Rows | Table | Rows |
|---|---:|---|---:|
| `departments` | 15 | `maintenance_requests` | 20 |
| `app_users` | 30 | `maintenance_updates` | 30 |
| `facilities` | 15 | `staff_assignments` | 20 |
| `rooms` | 30 | `activity_logs` | 230 |
| `equipment` | 30 | `login_attempts` | 0 on fresh seed |
| `bookings` | 50 | `user_sessions` | 0 on fresh seed |
| `booking_equipment` | 40 | | |

Bookings, maintenance and logs use dates relative to `CURRENT_DATE`, so the data stays relevant over time. All 30 users have Argon2id hashes generated with the same parameters the server uses.

### 3.4 Normalisation

- **1NF:** every column holds a single atomic value; there are no repeating groups. Multi-valued relationships such as equipment on a booking are stored in the separate `booking_equipment` associative table with its own primary key and timestamps.
- **2NF:** every non-key attribute depends on the whole primary key. Associative tables (`booking_equipment`, `staff_assignments`) use a surrogate single-column primary key with a unique constraint on the meaningful pair where needed.
- **3NF:** non-key attributes do not depend transitively on other non-key attributes. Facility details are stored once in `facilities`, referenced by `rooms`; department details are stored once in `departments`, referenced by users and facilities; room and facility names are not copied into bookings or maintenance rows.
- **BCNF:** in every table the determinant of each non-trivial functional dependency is a candidate key (`user_id`, `email`, `phone`/unique values, `department_code`, `(facility_id, room_number)`, `serial_number`, `(booking_id, equipment_id)`, `token_hash`, and so on). The only deliberate denormalisation is `approved_by` on `bookings`, which stores the reviewer relationship directly rather than deriving it from the log; it is still a fact about the booking key.
- **Auth tables:** `login_attempts` and `user_sessions` are independent event/history tables. Session expiry and revocation are columns on the session row rather than repeated audit data.

---

## 4. SQL Implementation

### 4.1 Views (`sql/03_views.sql`)

| View | Purpose | Verified rows on seed |
|---|---|---:|
| `public_facility_view` | Active facilities and their rooms; hides administrative fields such as `facility_status` and department ownership. Used by students and staff. | 26 |
| `booking_overview_view` | One readable booking row with requester, room, facility and approver names. | 50 |
| `maintenance_dashboard_view` | Maintenance request with room, facility, submitter, current assigned staff/roles and latest update note (correlated subqueries and `string_agg`). | 20 |

### 4.2 Triggers (`sql/04_programmability.sql`)

| Trigger | Timing / event | Behaviour |
|---|---|---|
| `before_booking_insert` | `BEFORE INSERT ON bookings` | If the new row is `CONFIRMED`, reject it when another confirmed booking for the same room/date overlaps (`start_time < NEW.end_time AND end_time > NEW.start_time`). Raises SQLSTATE `45000` with a clear message. `SECURITY DEFINER` with fixed `search_path` so restricted roles can insert pending bookings without reading the table directly. |
| `before_booking_update` | `BEFORE UPDATE ON bookings` | Same overlap rule when a booking becomes confirmed or changes room/date/time. |
| `before_maintenance_insert` | `BEFORE INSERT ON maintenance_requests` | Rejects priorities outside `LOW / MEDIUM / HIGH / CRITICAL` with a task-specific message before the table `CHECK` runs. |
| `after_booking_insert` | `AFTER INSERT ON bookings` | Writes a `BOOKING_CREATED` row into `activity_logs` with the requester as actor. `SECURITY DEFINER` so students/staff do not need direct audit-table access. |
| `after_maintenance_update` | `AFTER UPDATE OF request_status` | Writes `MAINTENANCE_STATUS_CHANGED` only when the status really changes. The acting user comes from the transaction-local setting `app.activity_user_id` (set by the API), falling back to the submitter. `SECURITY DEFINER`. |

### 4.3 Stored procedure

`sp_approve_booking(p_booking_id INTEGER, p_staff_id INTEGER, INOUT p_result TEXT)` runs in a single transaction:

1. Lock the booking with `SELECT … FOR UPDATE`.
2. Reject missing bookings, non-admin/inactive approvers, already-decided bookings and conflicting confirmed bookings. On each failure it executes `ROLLBACK`, sets `p_result` to `ROLLED BACK: …` and returns.
3. Otherwise update `booking_status = 'CONFIRMED'`, `approved_by = p_staff_id`, insert a `BOOKING_APPROVED` activity row, `COMMIT` and return `CONFIRMED`.

The procedure intentionally has **no `EXCEPTION` block**: PostgreSQL does not allow `COMMIT`/`ROLLBACK` inside a subtransaction started by an exception handler. Unexpected SQL errors abort the `CALL` and PostgreSQL rolls the transaction back automatically. It also has no `SET`/`SECURITY DEFINER` clause, because a procedure with a `SET` clause cannot execute transaction control in PostgreSQL; `campus_staff` is therefore granted append-only `INSERT` on `activity_logs` for the audit row and `EXECUTE` on the procedure. This was confirmed by the automated tests in Section 7.

### 4.4 Transactions (`src/db.js`, `sql/07_transactions.sql`)

- `withTransaction(work)` wraps multi-step API writes (booking creation, user creation, account status changes, registration/assignment operations) in `BEGIN … COMMIT`, with `ROLLBACK` on error and client release in `finally`.
- `sql/07_transactions.sql` is an optional interactive demonstration: an explicit `BEGIN; UPDATE …; SELECT …; ROLLBACK; SELECT …` shows uncommitted data being undone, followed by a `CALL sp_approve_booking(37, 3, NULL)` example and a conflict example in comments. Booking 37 is seeded as a pending CSE-305 request so the example works on a fresh seed.
- The approval procedure is the main transaction-control showcase: lock, validation, update and audit either commit together or roll back together.

### 4.5 Indexes and `EXPLAIN` evidence (`sql/08_indexes.sql`, `scripts/explain.mjs`)

Indexes:

1. `idx_booking_status ON bookings (booking_status)`
2. `idx_booking_room_date ON bookings (room_id, booking_date)`
3. `idx_maintenance_status ON maintenance_requests (request_status)`

Small seed tables are always scanned sequentially by the planner, so the evidence script temporarily adds 20,000 synthetic bookings and 20,000 maintenance requests **inside one transaction**, drops/recreates each index, runs `EXPLAIN (ANALYZE, BUFFERS)`, and then rolls everything back. On local PostgreSQL 14.24 the measured plans were:

| Index | Query | Before index | After index |
|---|---|---|---|
| `idx_booking_status` | `SELECT count(*) FROM bookings WHERE booking_status = 'PENDING'` | `Seq Scan` | `Bitmap Heap Scan + Bitmap Index Scan` |
| `idx_booking_room_date` | Count bookings for room 7 in June 2026 | `Seq Scan` | `Bitmap Heap Scan + Bitmap Index Scan` |
| `idx_maintenance_status` | `SELECT count(*) FROM maintenance_requests WHERE request_status = 'OPEN'` | `Seq Scan` | `Bitmap Heap Scan + Bitmap Index Scan` |

Full plans, buffer counts and timings are in [`docs/evidence/explain-indexes.txt`](evidence/explain-indexes.txt). The script confirmed that baseline row counts (50 bookings, 20 maintenance requests, 230 activity logs) and all three indexes were restored after rollback.

### 4.6 Report queries (`sql/06_queries.sql`)

The 12 queries are parsed at runtime by `src/reportCatalog.js` and shown in the Reports screen. Row counts below were captured by `npm run verify` on the fresh seed.

| # | Technique | Purpose | Rows on seed |
|---:|---|---|---:|
| 1 | `INNER JOIN` | Confirmed bookings with requester, room, facility, date and purpose | 32 |
| 2 | Multi-table join | Bookings with equipment allocated and current allocation state | 29 |
| 3 | Multiple joins | Maintenance requests with room, facility, assigned staff and role | 14 |
| 4 | `LEFT JOIN` | All facilities including those with no rooms | 31 |
| 5 | `GROUP BY … HAVING` | Users with more than three bookings | 3 |
| 6 | `GROUP BY … HAVING` | Facilities with more than five confirmed bookings | 1 |
| 7 | Aggregate functions | Requests handled by each maintenance staff member (active vs completed) | 4 |
| 8 | `NOT EXISTS` | Users who have never made a booking | 9 |
| 9 | Correlated `NOT EXISTS` | Bookable rooms that have never been booked | 9 |
| 10 | `IN` subquery | Equipment assigned to booking #3 | 3 |
| 11 | Aggregate subquery | Facilities above the average confirmed-booking count | 5 |
| 12 | `GROUP BY … ORDER BY` | Monthly booking report with status counts | 6 |

### 4.7 Roles, `GRANT` and `REVOKE` (`sql/05_roles.sql`)

Schema access is granted to three NOLOGIN group roles and three demo LOGIN users (`cf_admin`, `cf_staff`, `cf_student`). The script is idempotent (roles are created only when missing) and sets the login users' `search_path` to `campusflow, public`.

| Privilege | `campus_admin` | `campus_staff` | `campus_student` |
|---|---|---|---|
| Usage on schema `campusflow` | Yes | Yes | Yes |
| Core operational tables | `SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER` on all tables | `SELECT` on facilities, rooms, equipment, departments, bookings, booking_equipment, maintenance_requests, maintenance_updates, staff_assignments; `INSERT, UPDATE` on bookings, booking_equipment, maintenance_requests, maintenance_updates, staff_assignments | `INSERT` on six columns of `bookings` only (`user_id, room_id, booking_date, start_time, end_time, purpose`) |
| `app_users` | Full access | Column-level `SELECT` on `user_id, department_id, full_name, email, user_type, account_status, created_at` — **no** `phone`, `password_hash` | No access |
| Reporting views | Yes | `SELECT` on all 3 views | `SELECT` on `public_facility_view` only |
| `activity_logs` | Full access | Append-only `INSERT` (for the approval procedure); **no** `SELECT`, `UPDATE` or `DELETE` | No access |
| `login_attempts`, `user_sessions` | Full access | No access | No access |
| `DELETE` on business tables | Yes | No (all removed by `REVOKE`) | No |
| `sp_approve_booking` | `EXECUTE` | `EXECUTE` | No |
| Sequences | All | Operational sequences + `activity_logs_log_id_seq` | `bookings_booking_id_seq` only |

The staff role starts with broad `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES`, then `REVOKE ALL` removes that, and exact privileges are granted back. This demonstrates `GRANT` and `REVOKE` rather than only listing static permissions. `EXECUTE` on the procedure is revoked from `PUBLIC` first. The verification script confirms these privileges both from the catalog (`has_table_privilege`, `has_column_privilege`, `has_function_privilege`, `has_any_column_privilege`) and by actually switching roles with `SET LOCAL ROLE` and attempting allowed and denied statements.

**MySQL brief vs Neon PostgreSQL mapping**

| MySQL requirement | PostgreSQL / Neon implementation |
|---|---|
| `AUTO_INCREMENT` | `GENERATED BY DEFAULT AS IDENTITY` |
| `SIGNAL SQLSTATE` | `RAISE EXCEPTION … USING ERRCODE` |
| `DELIMITER`, procedure body with transaction control | `CREATE PROCEDURE … LANGUAGE plpgsql`, `CALL`, `COMMIT`/`ROLLBACK` |
| `LIMIT offset, count` | `LIMIT … OFFSET …` |
| `DATE_FORMAT` | `to_char(…)` |
| `GRANT … ON db.table TO user` | Schema roles + `GRANT … ON TABLE / COLUMN / SEQUENCE / PROCEDURE` |
| MySQL users and passwords | Cluster roles `cf_admin`, `cf_staff`, `cf_student` with passwords |
| Application-side sessions | `login_attempts` and `user_sessions` tables |

---

## 5. Authentication and Authorisation Module

### 5.1 Sign-in flow

1. `POST /api/auth/login` validates email and password lengths, lowercases the email and counts failed attempts for that email in the last 15 minutes.
2. If failures are already **5 or more**, the request is recorded as `RATE_LIMITED`, returns **429**, and no password check happens.
3. Otherwise the account is loaded by email. The submitted password is verified against the stored **Argon2id** hash; unknown emails are verified against a fixed dummy Argon2id hash so timing does not reveal whether an email exists.
4. Unknown email or wrong password → **401** with the same message, and a row is written to `login_attempts`. If the failure reaches the threshold, the response becomes **429**.
5. Correct password but `account_status` is `INACTIVE` or `SUSPENDED` → **403** with a status-specific message; attempt is recorded with the reason.
6. On success, a `login_attempts` success row and a `user_sessions` row are inserted in one transaction. A random 32-byte token is sent to the browser; only its SHA-256 hash is stored in `user_sessions.token_hash`. The token itself is never stored in the database.

### 5.2 Session handling and headers

- Cookie: `campusflow_session=<64 hex chars>; HttpOnly; SameSite=Lax; Path=/; Max-Age=28800`; `Secure` is added when `NODE_ENV=production` or `COOKIE_SECURE=true`.
- The `loadUser` middleware reads the cookie on every `/api` request (except login/logout), hashes the token and looks up a live row: `revoked_at IS NULL AND expires_at > now()`. If the account is no longer active, all its sessions are revoked and the request receives 403.
- Session lifetime defaults to 8 hours. `last_seen_at` is refreshed at most every five minutes. Expired sessions older than seven days are cleaned up on successful login.
- Logout sets `revoked_at = now()` for the current hash, clears the cookie and returns success; reusing the old cookie then returns 401.

### 5.3 Password hashing parameters

| Parameter | Value |
|---|---|
| Algorithm | Argon2id (`argon2.argon2id`) |
| Memory cost | 19,456 KiB |
| Time cost | 2 iterations |
| Parallelism | 1 |
| Hash format in DB | `$argon2id$v=19$m=19456,t=2,p=1$…` |

The same parameters are used by the seed script when generating hashes and by the user-creation endpoint when an administrator adds an account. `app_users` has no plain-text password column; `login_attempts` also has no password column. The verification script confirmed 30/30 seeded hashes start with `$argon2id$`.

### 5.4 Role-based access control matrix

| Capability | Student | Faculty | Maintenance | Admin |
|---|---|---|---|---|
| Sign in / view own profile | Yes | Yes | Yes | Yes |
| Overview (own bookings/reports for student/faculty) | Yes | Yes | Assigned work view | Full operations view |
| Spaces (view) | Yes | Yes | Yes | Yes |
| Request a room | Yes | Yes | No | Yes |
| Bookings list | Own only | Own only | No | All |
| Approve / reject / cancel any booking | No | No | No | Yes |
| Assign / return equipment on a booking | No | No | No | Yes |
| Report a maintenance issue | Yes | Yes | Yes | Yes |
| Assign maintenance staff | No | No | No | Yes |
| Advance maintenance status | No | No | Assigned requests only | Yes |
| Equipment register | No | No | Read-only | Add / edit |
| People, departments, reports, activity log | No | No | No | Yes |

Enforcement is layered: the sidebar only renders routes allowed for the current role, `renderRoute` redirects a disallowed hash route to `#/overview`, API routers use `requireType(...)`, and database roles restrict direct SQL access. For example, the browser test confirmed that a student who types `#/reports` is redirected to overview, and the HTTP test confirmed `GET /api/people`, `/api/reports/queries`, `/api/activity` and `/api/equipment` return 403 for a student session.

### 5.5 Database-level security model

- `app_users.password_hash` is excluded from `campus_staff`'s column grants; `phone` is excluded as well.
- `campus_staff` cannot read, update or delete `activity_logs`; only the approval procedure writes an audit row with append permission.
- `campus_student` can insert only the six request columns of `bookings`, so it cannot set `booking_status`, `approved_by` or timestamps directly.
- Authentication tables are readable only by `campus_admin`. No login user other than admin can inspect session hashes or attempt history.
- The booking-overlap and audit triggers run as `SECURITY DEFINER` with `search_path = campusflow, pg_temp`, so restricted roles can still receive conflict enforcement and audit logging without direct table access.
- The stored procedure validates that the approver is an active administrator even when called directly by `cf_staff`, so `cf_staff` cannot approve with a student or inactive approver ID.

### 5.6 Security limitations

This is a teaching project, not a production identity system. Passwords have no reset/change flow and no email verification; there is no MFA or CSRF token (SameSite=Lax is used instead); rate limiting is per email, not per IP+email, so an attacker could deliberately lock a known email for 15 minutes; the demo account buttons display credentials by design; and the Node application connects as the database owner, so database roles are demonstrated through the separate `cf_*` login users and verification script. For production, add HTTPS-only cookies, a dedicated least-privilege application DB role, CSRF protection, account recovery, email verification and monitoring.

---

## 6. Application Architecture and User Interface

### 6.1 Architecture

```
Browser (HTML + CSS + ES modules, no build step)
   │  fetch /api/*  (session cookie)
   ▼
Express 5 (src/server.js)
   ├── /api/auth          login, logout (rate limit, Argon2id, sessions)
   ├── loadUser           cookie → hashed session lookup → account status
   ├── /api               bootstrap, dashboard, spaces, facilities, rooms, departments, users, equipment, reports, activity
   ├── /api/bookings      list/create/detail/approve/reject/cancel, equipment assign/return
   ├── /api/maintenance   list/create/detail/staff/assign/updates
   └── adminRouter        equipment register, people/departments, reports, activity log
   ▼
pg Pool (search_path=campusflow,public; SSL for remote URLs)
   ▼
PostgreSQL / Neon — schema campusflow (13 tables, 3 views, 5 triggers, procedure, indexes, roles)
```

The backend is split by domain into `src/routes/auth.js`, `core.js`, `bookings.js`, `maintenance.js` and `admin.js`. `src/utils.js` provides field cleaning, ID parsing, enum validation and `HttpError`; `src/server.js` maps unique/check/foreign-key errors to friendly messages. Frontend modules mirror the pages: `app.js` controls sign-in, account menu, routing and role-aware navigation, and `pages/*.js` implement the dashboard, spaces, bookings, maintenance, equipment, people, reports and activity views. `ui.js` handles icons, modal dialogs, toasts, busy states and empty/error states.

### 6.2 Interface design

The visual direction is a **campus plan desk**: warm paper (`#f1eee7`) and white surface cards, a deep pine sidebar, a vermilion accent, Instrument Sans for interface text and IBM Plex Mono for room codes, dates, figures and SQL. Signature details include dark "room plate" labels with a small colour bar, a hand-drawn SVG floor plan on the sign-in screen, a custom bar chart aligned exactly to its grid lines, priority rails on maintenance rows, and pills with a dot plus text rather than colour alone. There are no gradients, glowing effects, emoji headings or generic purple SaaS palettes. Layouts adapt to mobile with a slide-in navigation drawer and horizontally scrollable facility/query rails.

### 6.3 Screenshots

All screenshots were captured from the running app with a clean seed using headless Chrome at 1440×900 (desktop) and 390×844 (mobile).

**Sign-in screen (desktop)** — split layout with floor-plan figure, demo account filler and no plain-text credentials in the page source beyond the demo buttons.

![Sign-in screen](screenshots/01-login-desktop.png)

**Administrator overview** — role-specific KPIs, booking chart with the current month highlighted, today's schedule, pending approvals and maintenance watch.

![Administrator overview](screenshots/02-dashboard-admin.png)

**Spaces** — facility rail, facility facts, room cards with room plates and contextual actions.

![Spaces](screenshots/03-spaces-admin.png)

**Bookings** — date stubs, status tags, filters/search and inline approve/reject actions for admins. The detail dialog (screenshot 17/18 in `docs/screenshots/`) contains equipment assignment and return controls.

![Bookings](screenshots/04-bookings-admin.png)

**Maintenance** — priority rails, status tabs with counts, action buttons that follow the request state.

![Maintenance](screenshots/05-maintenance-admin.png)

**Equipment** — summary metrics, search/category filters and allocation state.

![Equipment](screenshots/06-equipment-admin.png)

**People and departments** — department summary rail and account table with role tabs and account status actions.

![People and departments](screenshots/07-people-admin.png)

**Reports** — query library, live SQL with syntax highlighting and copy button, sticky-header result table.

![Reports](screenshots/08-reports-admin.png)

**Activity log** — searchable, filterable audit trail.

![Activity log](screenshots/09-activity-admin.png)

**Mobile views** — sign-in, dashboard, navigation drawer, Spaces and Reports at 390×844.

| Mobile sign-in | Mobile dashboard | Navigation drawer | Mobile Spaces | Mobile Reports |
|---|---|---|---|---|
| ![Mobile sign-in](screenshots/10-login-mobile.png) | ![Mobile dashboard](screenshots/11-dashboard-admin-mobile.png) | ![Mobile drawer](screenshots/12-drawer-admin-mobile.png) | ![Mobile Spaces](screenshots/13-spaces-admin-mobile.png) | ![Mobile Reports](screenshots/14-reports-admin-mobile.png) |

Additional flow screenshots (`15-booking-form.png` … `22-maintenance-resolved.png`) capture the browser workflow run: request form, approved booking, booking detail, equipment allocation, maintenance detail, new facility, new user and resolved request timeline.

---

## 7. Testing and Results

All tests were run on **24 December 2026** against a local PostgreSQL 14.24 database (`postgresql://postgres@127.0.0.1:55432/campusflow`) and the Node.js 22 server at `http://localhost:3000`. The database was rebuilt from `sql/` before test runs. **No Neon instance was tested**; the same scripts are intended for Neon after `DATABASE_URL` is set.

### 7.1 Database verification — `npm run verify` (41/41 passed)

| Group | Representative checks | Result |
|---|---|---|
| Schema objects | 13 tables, 3 views returning rows, 5 named triggers, procedure exists, 3 indexes, 6 role/login names | 6/6 |
| Seed and auth storage | Minimum seed counts, 30/30 Argon2id hashes, no plain-text password column, session token columns limited to `token_hash` | 4/4 |
| Constraints | `chk_room_capacity`, `chk_booking_time`, `uq_user_email`, `fk_booking_user` all reject bad data with expected SQLSTATE | 4/4 |
| Triggers | Confirmed overlap on insert and pending→confirmed update, invalid maintenance priority, booking audit row, maintenance actor audit row | 5/5 |
| Stored procedure | Approves pending, rejects non-admin, rejects conflicting slot, rejects already-confirmed, rejects unknown ID; temp rows cleaned, counts unchanged | 6/6 |
| Roles and privileges | Catalog matrix, live `SET ROLE` tests for student, staff and admin (allowed and denied statements) | 4/4 |
| Report queries | All 12 queries execute with expected row counts | 12/12 |

Output: [`docs/evidence/verify-db.txt`](evidence/verify-db.txt). The script leaves seed row counts unchanged (`bookings=50`, `activity_logs=230` after procedure checks).

### 7.2 Authentication and RBAC verification — `npm run verify:auth` (16/16 passed)

Captured on the final build:

- Anonymous `/api/bootstrap` → 401; `/api/health` → 200 with 13 tables.
- Inactive account → 403 "This account is inactive. Contact the administrator."
- Suspended account → 403 "This account is suspended. Contact the administrator."
- Wrong password and unknown email → identical 401 "Email or password is incorrect."
- Repeated failures → first four wrong-password/unknown attempts 401, then 429; `login_attempts` contains `UNKNOWN_EMAIL`, `WRONG_PASSWORD`, `RATE_LIMITED`, `ACCOUNT_INACTIVE` and `ACCOUNT_SUSPENDED` rows.
- Student login → 200; cookie is `HttpOnly; SameSite=Lax; Path=/; Max-Age=28800`; token is 64 hex characters; database stores only its SHA-256 hash (raw token rows = 0).
- Student can read `/api/bookings` but gets 403 for `/api/people`, `/api/reports/queries`, `/api/activity` and `/api/equipment`.
- Logout returns 200, clears the cookie, sets `revoked_at`, and the old cookie receives 401.
- Admin login works and admin endpoints return 200; 12 report queries are listed.

Output: [`docs/evidence/auth-tests.txt`](evidence/auth-tests.txt).

### 7.3 Browser workflow test — `npm run ui:test` (16/16 steps passed)

Run in headless Google Chrome with `playwright-core`. The test performed these steps through the real UI:

1. Admin signs in with the demo account.
2. Admin requests a room from Spaces (modal form validation and submit).
3. Admin approves the request; the list row changes from Pending to Confirmed.
4. Admin opens the booking, assigns available equipment, then marks it returned.
5. Admin reports a maintenance issue with High priority and assigns Rashed Karim.
6. Admin adds a facility, adds a room to it, and changes the facility status to Inactive.
7. Admin adds equipment in the new room; the equipment table and location reflect it.
8. Admin adds a department and a user with an initial password, then deactivates the user.
9. Admin runs report query 02, searches the activity log, filters by action type, clears filters and loads more than 50 rows.
10. Admin signs out.
11. Student navigation hides restricted pages; setting `#/reports` redirects to overview.
12. Student requests a room, cannot see another user's booking, and cancels the request.
13. Student signs out; faculty sees Bookings/Spaces but no admin-only navigation.
14. Maintenance staff (Rashed) moves the request from Assigned → In Progress → Resolved with notes.
15. Admin closes the resolved request.
16. The deactivated test user cannot sign in (inactive message).

No browser console errors or uncaught page errors were reported. Output: [`docs/evidence/ui-flows.txt`](evidence/ui-flows.txt). Screenshots of the flow are in `docs/screenshots/15-…` to `22-…`.

During this test two UI defects were found and fixed: the maintenance "next step" lookup was shifted and the admin "Close request" action did nothing because `CLOSED` had no step entry; and an equipment modal input duplicated a page filter `id`. Both fixes are in the final code and covered by the passing run above.

### 7.4 Index plan evidence — `npm run db:explain`

| Index | Before | After |
|---|---|---|
| `idx_booking_status` | Seq Scan | Bitmap Heap Scan + Bitmap Index Scan |
| `idx_booking_room_date` | Seq Scan | Bitmap Heap Scan + Bitmap Index Scan |
| `idx_maintenance_status` | Seq Scan | Bitmap Index Scan + Bitmap Heap Scan |

The script confirmed that baseline rows and indexes were unchanged after rollback. Full plans: [`docs/evidence/explain-indexes.txt`](evidence/explain-indexes.txt). These timings are specific to the local PostgreSQL 14 planner and synthetic data; a Neon instance may choose Index Only Scan or other plans depending on statistics and version.

### 7.5 UI screenshot capture — `npm run ui:screenshots`

14 screenshots captured with clean seed data; console output shows no errors: [`docs/evidence/ui-screenshots.txt`](evidence/ui-screenshots.txt).

---

## 8. Limitations and Future Work

**Current limitations**

- No live Neon deployment was executed during development; only local PostgreSQL 14.24 was tested. Neon's PostgreSQL 16/17 planner may produce different `EXPLAIN` plans.
- No password reset, password change or email verification; demo credentials are visible on the sign-in screen.
- Rate limiting is per email only and in the database, not per IP; legitimate users can be temporarily locked out by repeated failures on their email.
- No CSRF token; mitigation relies on `SameSite=Lax` plus JSON-only API requests.
- The Node application connects with the database owner login; PostgreSQL role separation is demonstrated through the `cf_*` login users and verification script rather than by running the web app under `cf_*`.
- Booking times are stored as `TIME` without a timezone; the campus is assumed to operate in one local timezone.
- Equipment allocation is tied to confirmed bookings only and does not model partial quantities or repair holds in detail.
- Activity log entries can be modified by the database owner/admin; there is no append-only WORM storage.

**Future work**

- Deploy on Neon with the documented `npm run db:setup`, run all verification scripts against it and attach the Neon query plans.
- Add password change/reset with email delivery and session rotation.
- Add CSRF tokens, per-IP + per-email rate limiting, security event dashboards and audit-log export.
- Add recurring bookings, waitlists, calendar export (.ics) and conflict suggestions.
- Add equipment maintenance history linked to maintenance requests and QR-code asset tags.
- Add row-level security policies in PostgreSQL so that the application can connect as a least-privilege role while still enforcing "own bookings only" in the database.

---

## 9. Conclusion

CampusFlow satisfies the DBMS mini project brief and adds a complete authentication and authorisation module. The database contains 13 normalised tables, 5 triggers, a stored procedure with real transaction control, 3 views, 12 analytical queries, 3 indexes with measured before/after plans, and role-based `GRANT`/`REVOKE` privileges. The application exposes these features through a consistent, responsive interface for students, faculty, administrators and maintenance staff.

All automated checks passed on local PostgreSQL 14.24: 41/41 database checks, 16/16 authentication checks and 16/16 browser workflow steps, with no browser errors. The remaining deployment step is to run `npm run db:setup` with a Neon `DATABASE_URL` and repeat the verification commands against Neon.

---

## 10. References

1. PostgreSQL Global Development Group. *PostgreSQL Documentation* — `CREATE PROCEDURE`, transaction management in procedures, `SECURITY DEFINER`, `GRANT`/`REVOKE`, `EXPLAIN`. https://www.postgresql.org/docs/
2. Neon. *Neon Documentation — Connect from Node.js / connection strings / SSL*. https://neon.tech/docs
3. Node.js. *pg (node-postgres) Documentation*. https://node-postgres.com/
4. RFC 9106. *Argon2 Memory-Hard Function for Password Hashing and Proof-of-Work Applications* (Argon2id), 2021.
5. OWASP Foundation. *Password Storage Cheat Sheet* and *Session Management Cheat Sheet*. https://cheatsheetseries.owasp.org/
6. Express. *Express 5.x Documentation*. https://expressjs.com/
7. Lucide. *Lucide icon set*. https://lucide.dev/
8. Fontsource. *Instrument Sans* and *IBM Plex Mono*. https://fontsource.org/

---

## Appendix A — Demo accounts and database logins

| Application account | Role | Email | Password | Status |
|---|---|---|---|---|
| Sabrina Chowdhury | ADMIN | `sabrina.chowdhury@uiu.ac.bd` | `Sabrina#Campus26` | Active |
| Nusrat Jahan | STUDENT | `nusrat.jahan@uiu.ac.bd` | `Nusrat#Campus26` | Active |
| Dr. Farhan Rahman | FACULTY | `farhan.rahman@uiu.ac.bd` | `Farhan#Campus26` | Active |
| Md. Rashed Karim | MAINTENANCE | `rashed.karim@uiu.ac.bd` | `Rashed#Campus26` | Active |
| Other seeded users 5–30 | various | see `app_users` | `CampusFlow#2026` | mostly Active |
| Rubaiya Karim | STUDENT | `rubaiya.karim@uiu.ac.bd` | `CampusFlow#2026` | Inactive |
| Sumaiya Afrin | STUDENT | `sumaiya.afrin@uiu.ac.bd` | `CampusFlow#2026` | Suspended |

DB logins: `cf_admin` / `CampusFlow#Admin26` (campus_admin), `cf_staff` / `CampusFlow#Staff26` (campus_staff), `cf_student` / `CampusFlow#Student26` (campus_student). Demo credentials only.

## Appendix B — Reproducing the build

```bash
cp .env.example .env        # add Neon DATABASE_URL
npm install
npm run db:setup            # schema, seed, views, triggers, procedure, queries, indexes, roles
npm start                   # http://localhost:3000
npm run verify              # 41 database checks
npm run verify:auth         # 16 HTTP auth checks (server running)
npm run ui:test             # 16 browser workflow checks (server running)
npm run db:explain          # before/after index plans, rolled back
npm run ui:screenshots      # capture desktop/mobile screenshots
```

After `npm run ui:test` or `npm run verify:auth`, run `npm run db:setup` again for a clean demo seed.

## Appendix C — Evidence index

| File | Contents |
|---|---|
| [`docs/evidence/verify-db.txt`](evidence/verify-db.txt) | Full 41-check database verification output |
| [`docs/evidence/auth-tests.txt`](evidence/auth-tests.txt) | Full 16-check authentication/RBAC HTTP output |
| [`docs/evidence/ui-flows.txt`](evidence/ui-flows.txt) | Browser workflow test output (16 steps) |
| [`docs/evidence/ui-screenshots.txt`](evidence/ui-screenshots.txt) | Screenshot capture log (14 images) |
| [`docs/evidence/explain-indexes.txt`](evidence/explain-indexes.txt) | Full before/after `EXPLAIN (ANALYZE, BUFFERS)` output and rollback check |
| [`docs/screenshots/`](screenshots/) | Desktop and mobile UI screenshots and workflow screenshots |
| [`docs/er-diagram.mmd`](er-diagram.mmd) | Mermaid ER diagram source with attributes |
