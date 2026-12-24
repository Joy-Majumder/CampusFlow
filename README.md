# CampusFlow

**University Campus Resource & Facility Management System**  
Database Management Systems mini project — United International University.

CampusFlow is a database-backed web application for university facilities, rooms, equipment, bookings and maintenance. Students and faculty request rooms; administrators approve requests, allocate equipment and maintain the registers; maintenance staff resolve repair requests. Every record lives in a Neon PostgreSQL database (schema `campusflow`).

## Stack

- **Runtime:** Node.js 22 (ES modules), Express 5
- **Database:** Neon PostgreSQL 18 (also developed against local PostgreSQL 14), driver `pg`, schema `campusflow`
- **Auth:** `argon2` (Argon2id), HttpOnly session cookie, database-backed sessions and login-attempt tracking
- **Frontend:** Plain HTML, CSS and ES modules (no build step), Lucide icons, self-hosted fonts

## Quick start

```bash
npm install
cp .env.example .env   # paste your Neon DATABASE_URL (already present in this workspace)
npm run db:setup       # creates schema, tables, views, triggers, procedure, indexes, roles and seed data
npm start              # http://localhost:3000
```

`.env` holds the Neon connection string (`DATABASE_URL`). It is git-ignored and must not be committed. The server and every script load it with `dotenv`, enable SSL for non-local hosts, and set `search_path=campusflow,public`.

`npm run db:setup` is idempotent: it drops and rebuilds schema `campusflow`, runs all SQL files and reseeds the demo data (including Argon2id password hashes). Use it again any time you want a clean database.

## Demo accounts

| Role | Name | Email | Password |
|---|---|---|---|
| Administrator | Sabrina Chowdhury | `sabrina.chowdhury@uiu.ac.bd` | `Sabrina#Campus26` |
| Student | Nusrat Jahan | `nusrat.jahan@uiu.ac.bd` | `Nusrat#Campus26` |
| Faculty | Farhan Rahman | `farhan.rahman@uiu.ac.bd` | `Farhan#Campus26` |
| Maintenance | Rashed Karim | `rashed.karim@uiu.ac.bd` | `Rashed#Campus26` |

Additional seeded users (IDs 5–30) use `CampusFlow#2026`. `rubaiya.karim@uiu.ac.bd` is INACTIVE and `sumaiya.afrin@uiu.ac.bd` is SUSPENDED, so both are rejected at sign-in. The sign-in page lists the four role demo accounts for convenience.

Database login roles created by `sql/05_roles.sql`:

| Role | Password | Purpose |
|---|---|---|
| `cf_admin` | `CampusFlow#Admin26` | Full operational access |
| `cf_staff` | `CampusFlow#Staff26` | Operational tables except sensitive account columns |
| `cf_student` | `CampusFlow#Student26` | Public view reads and booking requests only |

The web app connects with the owner login from `DATABASE_URL`; the `cf_*` roles demonstrate database-level authorization through `GRANT`/`REVOKE`.

## Features

- **Role-aware workspace** — Overview, Spaces, Bookings, Maintenance, Equipment, People & departments, Reports, Activity log.
- **Room booking flow** — request a room, conflict-checked approval, equipment assignment and return, cancellation by the requester.
- **Maintenance flow** — report an issue, assign staff, staff updates status to Resolved, admin closes it; comments are append-only.
- **Authentication and authorization** — email + password login, Argon2id hashes (`m=19456,t=2,p=1`), account status checks, session tokens stored as SHA-256 hashes, HttpOnly `SameSite=Lax` cookie, 5 failed attempts in 15 minutes → HTTP 429 lockout, server-side role checks on every protected endpoint.
- **Admin Reports as pie charts** — all 12 report queries open as a donut chart with legend, totals and a one-line insight; no SQL code is shown in the UI. The Reports API still returns each query's SQL for tracing and evidence.
- **Audit trail** — triggers and the approval procedure write to `activity_logs`; the Activity page shows the log.

## Database deliverables

- **13 tables** — `departments`, `app_users`, `facilities`, `rooms`, `equipment`, `bookings`, `booking_equipment`, `maintenance_requests`, `maintenance_updates`, `staff_assignments`, `activity_logs`, plus `login_attempts` and `user_sessions` for authentication.
- **Constraints** — primary, foreign, unique, `CHECK` and `ON DELETE` rules; 3NF design.
- **12 report queries** — joins, `LEFT JOIN`, `GROUP BY` + `HAVING`, aggregates, `NOT EXISTS`, correlated subquery, `IN` subquery, aggregate subquery and monthly grouping (see `sql/06_queries.sql` and the Reports page).
- **3 views** — defined in `sql/03_views.sql`.
- **5 triggers** — booking validation, maintenance workflow guarding, audit logging and timestamps in `sql/04_programmability.sql`.
- **1 stored procedure** — `sp_approve_booking` with explicit transaction control (`COMMIT`/`ROLLBACK`); invoked from the admin approval endpoint.
- **3 indexes** — `idx_booking_status`, `idx_booking_room_date`, `idx_maintenance_status`, with rollback-safe `EXPLAIN ANALYZE` evidence.
- **Roles, `GRANT` and `REVOKE`** — least-privilege role split in `sql/05_roles.sql`.
- **Transactions and report** — `sql/07_transactions.sql`, with workflow examples in the report/evidence.

## Verification

All checks below were run on **24 December 2026** against the Neon database configured in `.env` (`neondb`, PostgreSQL 18.7) with the server at `http://localhost:3000`.

| Command | Result | Evidence |
|---|---|---|
| `npm run verify` | **38/38 passed** on Neon. Three live `SET ROLE` checks are skipped for the Neon owner login because it cannot switch to `cf_*` roles; the equivalent catalog privilege checks passed, and the full 41/41 run passed earlier on local PostgreSQL 14.24. | [`docs/evidence/verify-db.txt`](docs/evidence/verify-db.txt) |
| `npm run verify:auth` | **16/16 passed** | [`docs/evidence/auth-tests.txt`](docs/evidence/auth-tests.txt) |
| `npm run ui:test` | **16/16 browser workflow steps passed**, including pie-chart Reports, with no browser errors | [`docs/evidence/ui-flows.txt`](docs/evidence/ui-flows.txt) |
| `npm run ui:screenshots` | **14 clean screenshots**, no console/page errors | [`docs/evidence/ui-screenshots.txt`](docs/evidence/ui-screenshots.txt) |
| `npm run db:explain` | All three indexes changed `Seq Scan` → `Bitmap Heap Scan + Bitmap Index Scan`; transaction rolled back cleanly (baseline unchanged) | [`docs/evidence/explain-indexes.txt`](docs/evidence/explain-indexes.txt) |

Notes:

- `verify:auth` and `ui:test` deliberately add sessions, login attempts and workflow rows. Run `npm run db:setup` after them (and after `ui:screenshots`) to restore the fresh demo seed. The database was reset clean after the final runs.
- `scripts/verify-db.mjs` expects the schema in `campusflow`; scripts set it through the connection search path.
- Screenshots are in [`docs/screenshots/`](docs/screenshots/): desktop and mobile login, admin pages, booking/maintenance/people modal flows, and pie-chart Reports (`08-reports-admin.png`, `14-reports-admin-mobile.png`, `23-reports-pie.png`).

## Scripts

| Script | What it does |
|---|---|
| `npm start` | Start the Express server on `PORT` (default 3000) |
| `npm run dev` | Start with Node watch mode |
| `npm run db:setup` | Rebuild schema `campusflow` and seed data from `sql/01`–`06`, `08`, then `05` |
| `npm run verify` | 38–41 database checks: schema, constraints, seed, views, triggers, procedure, indexes, queries, roles |
| `npm run verify:auth` | 16 HTTP checks: login, Argon2id hashes, inactive/suspended rejection, lockout, sessions, RBAC |
| `npm run ui:test` | 16-step Playwright workflow (admin, student, faculty, maintenance, inactive login); writes screenshots 15–23 |
| `npm run ui:screenshots` | 14 desktop/mobile screenshots of seeded pages |
| `npm run db:explain` | Rollback-safe `EXPLAIN ANALYZE` before/after index comparison at 20k rows; writes `docs/evidence/explain-indexes.txt` |

`ui:test` and `ui:screenshots` need Google Chrome installed at `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` (override with `CHROME_PATH`) and the server running.

## Project structure

```text
sql/                 01 schema, 02 seed, 03 views, 04 programmability, 05 roles, 06 queries, 07 transactions, 08 indexes
src/                 server.js, db.js, auth.js, helpers.js, reportCatalog.js, utils.js, routes/
public/              index.html, css/, js/, vendor/, fonts/
scripts/             setup-db.mjs, verify-db.mjs, verify-auth.mjs, explain.mjs, ui-flows.mjs, ui-screenshots.mjs
docs/evidence/       captured output from verify and explain scripts
docs/screenshots/    UI screenshots
api/index.js         Vercel entry point that exports the Express app
```

## Security and deployment notes

- Passwords are stored only as Argon2id hashes; seeded hashes are generated with the same parameters used when an admin creates a user.
- Session cookies are `HttpOnly`, `SameSite=Lax`, and become `Secure` in production/HTTPS (`NODE_ENV=production` or `COOKIE_SECURE=true`).
- `.env` is ignored by git; keep Neon credentials out of commits and chat.
- Error responses are generic; unexpected server errors are logged server-side.

---

**CampusFlow** — smarter university resource management on Neon PostgreSQL.
