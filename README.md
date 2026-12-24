# CampusFlow

**University Campus Resource & Facility Management System**

CampusFlow is a database-driven platform designed to centralize university facility management, room reservations, equipment allocation, and maintenance operations.

The project aims to simplify campus resource management through a structured and reliable relational database system.

## Overview

Universities manage numerous shared resources, including classrooms, laboratories, equipment, and facilities. Managing their availability, reservations, and maintenance through disconnected processes can lead to scheduling conflicts, inefficient resource utilization, and poor record management.

CampusFlow addresses these challenges by providing a centralized system for managing campus resources and their operational lifecycle.

## Core Modules

- **User Management** — User accounts, authentication, and role-based access.
- **Facility Management** — Departments, buildings, rooms, and facilities.
- **Room Booking** — Reservation requests, availability, and approvals.
- **Equipment Management** — Equipment inventory, condition, and allocation.
- **Maintenance Management** — Issue reporting, repair tracking, and staff assignments.
- **Activity Logging** — Records of important system operations.
- **Reporting** — Resource utilization and operational insights.

## Database Design

The system is designed around 13 core relational tables:

`departments` · `app_users` · `facilities` · `rooms` · `equipment` · `bookings` · `booking_equipment` · `maintenance_requests` · `maintenance_updates` · `staff_assignments` · `activity_logs` · `login_attempts` · `user_sessions`

The database design focuses on:

- Third Normal Form (3NF).
- Primary and foreign key relationships.
- Data integrity constraints.
- Complex SQL queries and joins.
- Views and access control.
- Indexing and query optimization.
- Triggers and automated operations.

## Technology Stack

| Technology | Purpose |
|---|---|
| PostgreSQL 16+ | Database |
| SQL | Database operations |
| pgAdmin | Database management |
| Git & GitHub | Version control |

## Future Scope

- Full-stack web application.
- Role-specific dashboards and notifications.
- IoT-based room and equipment monitoring.
- AI-powered resource allocation and demand prediction.
- Multi-campus support.

## Project Information

| | |
|---|---|
| **Category** | Database Management System |
| **Database** | PostgreSQL 16+ |
| **Duration** | 12 Weeks |
| **Team Size** | 3 Members |
| **Status** | In Development |

---

**CampusFlow** — A foundation for smarter university resource management.