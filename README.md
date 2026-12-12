# School ERP — Attendance Correction Workflow

A focused attendance correction workflow for a shared multi-school ERP, built with **Node.js, Express, SQLite (SQL)** on the backend and **Vite + React + React Router + Axios** on the frontend.

---

## Why This Stack (Instead of Laravel & MySQL)

- **Node.js + Express + SQLite** provides a single-runtime JavaScript stack with zero external database server setup. Anyone reviewing the project can install dependencies, seed two fictional schools, and run both the app and automated concurrency/isolation tests locally in seconds.
- All database access uses parameterized **raw SQL** (`better-sqlite3`) with foreign keys, `CHECK` constraints, partial unique indexes, and `BEGIN IMMEDIATE` write transactions—providing the same relational integrity and atomic transaction guarantees as MySQL.
- **Vite + React + React Router + Axios** keeps the frontend clean, responsive, and organized around a dedicated `service/api.js` layer.

---

## Project Structure

```text
├── server/
│   ├── app.js                 # Express app setup
│   ├── server.js              # Server entry point
│   ├── db.js                  # SQLite connection & schema loader
│   ├── seedData/              # Structured JSON seed data (schools, users, classes, attendance, requests, sessions)
│   ├── migrate/
│   │   ├── schema.sql         # SQL table definitions & constraints
│   │   ├── migrate.js         # Reads seedData JSON and loops items into SQLite
│   │   ├── fresh.js           # Drops tables, rebuilds schema, and runs minimal seed
│   │   └── reset.js           # Deletes all migrated data at once
│   ├── middleware/auth.js     # Bearer token verification & DB user loading
│   ├── models/                # SQL queries & atomic transaction logic
│   ├── controllers/           # Request validation, permission checks, responses
│   ├── routes/                # Express route definitions
│   └── tests/workflow.test.js # Automated integration & concurrency tests
└── frontend/
    └── src/
        ├── service/api.js     # Axios instance & API calls
        ├── components/        # Minimal shared Navbar
        └── pages/             # LoginPage, TeacherPage, PrincipalPage
```

---

## Setup & Run Commands

### 1. Backend (`server`)

```bash
cd server
npm install
npm run migrate:fresh
npm start
```

- Server runs on `http://localhost:4000`.
- `npm run migrate` initializes `server/school_erp.db` from `server/migrate/schema.sql` and migrates the JSON files in `server/seedData/` for two fictional schools (`Oakridge High School` and `Maplewood Academy`).
- `npm run migrate:fresh` drops all tables, rebuilds the fresh schema from `schema.sql`, and seeds minimal starting data cleanly.
- `npm run migrate:reset` clears all inserted rows from every table at once.

### 2. Run Automated Tests

```bash
cd server
npm test
```

The test suite (`node --test tests/workflow.test.js`) spins up isolated temporary SQLite databases and real HTTP servers to verify:
- Unauthenticated access rejection (`401`)
- School isolation across teachers and principals (`403`)
- Class isolation between teachers in the same school (`403`)
- Role isolation (`403`)
- Successful approval updating `attendance.status` and creating one `decision_records` audit row
- Successful rejection leaving `attendance.status` unchanged and creating one `decision_records` audit row
- Sequential repeated decisions and simultaneous competing decisions (`Promise.all`) returning `409 Conflict` for the duplicate and leaving **one final outcome and one decision record**

### 3. Frontend (`frontend`)

```bash
cd frontend
npm install
npm run dev
```

- Frontend runs on `http://localhost:5173` and proxies `/api/*` requests to `http://localhost:4000`.
- Production build check: `npm run build`.

---

## Seeded Sample Accounts (Fictional Data)

All seeded accounts share the password: `password123`

| School | Role | Name | Email | Assigned Classes |
|---|---|---|---|---|
| Oakridge High School | Principal | Dr. Meera Kapoor | `principal.oak@school.test` | School-wide queue |
| Oakridge High School | Teacher | Priya Nair | `teacher1.oak@school.test` | Grade 5 - A, Grade 6 - A |
| Oakridge High School | Teacher | Rohan Verma | `teacher2.oak@school.test` | Grade 5 - B |
| Oakridge High School | Student | Aarav Sharma | `student1.oak@school.test` | Grade 5 - A |
| Maplewood Academy | Principal | Mr. David Miller | `principal.map@school.test` | School-wide queue |
| Maplewood Academy | Teacher | Sarah Jenkins | `teacher1.map@school.test` | Grade 7 - A |
| Maplewood Academy | Teacher | Lucas Carter | `teacher2.map@school.test` | Grade 7 - B |
| Maplewood Academy | Student | Emma Watson | `student1.map@school.test` | Grade 7 - A |

---

## Data Model

1. **`schools`**: `id`, `name`, `code`
2. **`users`**: `id`, `school_id`, `name`, `email`, `password_hash` (scrypt salted hash), `role` (`teacher` | `principal`)
3. **`classes`**: `id`, `school_id`, `name`, `teacher_id`
4. **`attendance`**: `id`, `school_id`, `class_id`, `student_name`, `roll_number`, `attendance_date`, `status` (`present` | `absent` | `late` | `excused`), `submitted`, `updated_at`
5. **`correction_requests`**: `id`, `school_id`, `class_id`, `attendance_id`, `requested_by`, `original_status`, `proposed_status`, `reason`, `status` (`pending` | `approved` | `rejected`), `requested_at`, `decided_by`, `decided_at`
   - Includes a partial unique index `idx_one_pending_request_per_attendance` on `(attendance_id) WHERE status = 'pending'` so duplicate pending requests cannot be created for the same attendance row.
6. **`decision_records`**: `id`, `request_id` (**`UNIQUE`**), `school_id`, `attendance_id`, `decided_by`, `decision`, `original_status`, `proposed_status`, `final_attendance_status`, `decided_at`
   - Enforces at the schema level that at most **one** decision record can ever exist per correction request.

---

## Permission Checks & Data Integrity

Every authorization rule is enforced on the server inside middleware and controllers (never trusted from the client):

- **Authentication (`401`)**: Signed HMAC Bearer token verified on every protected endpoint; user record, role, and `school_id` are loaded fresh from SQLite.
- **Role isolation (`403`)**: Only `teacher` accounts can view `/api/attendance`, submit `POST /api/requests`, or view `/api/requests/my`. Only `principal` accounts can view `/api/requests` or submit `POST /api/requests/:id/decide`.
- **School isolation (`403`)**: Every query and mutation scopes by `req.user.school_id`. Cross-school class views, correction submissions, queue reads, and decisions return `403 Forbidden`.
- **Class isolation (`403`)**: Teachers can only read submitted attendance and request corrections for classes where `classes.teacher_id = req.user.id` and `classes.school_id = req.user.school_id`.
- **Atomic Decision Consistency (`409` on conflict)**: `decideCorrectionRequest` runs inside a `BEGIN IMMEDIATE` transaction:
  1. Verifies the request exists and belongs to the principal's school.
  2. Executes `UPDATE correction_requests SET status = ?, decided_by = ?, decided_at = ? WHERE id = ? AND school_id = ? AND status = 'pending'`.
  3. If `changes === 0`, the transaction aborts and returns `409 Conflict` with the existing decision.
  4. If approved, updates `attendance.status`; if rejected, leaves `attendance.status` unchanged.
  5. Inserts the single `decision_records` audit row.

---

## Key Trade-Offs

- **SQLite vs. MySQL**: Chosen for zero-configuration local setup and fast reproducible test runs. If deployed to multi-instance horizontal servers, migrating the SQL layer to PostgreSQL or MySQL with `SELECT ... FOR UPDATE` / `UPDATE ... WHERE status = 'pending'` keeps the exact same invariants.
- **Single Teacher per Class (`classes.teacher_id`)**: Keeps the schema simple and readable for this workflow. A production ERP with co-teachers or substitute teachers would replace `classes.teacher_id` with a `class_teachers` join table.
- **HMAC Token in `localStorage`**: Chosen over cookie sessions to keep Vite dev proxy + Axios straightforward; a production app would move tokens into `HttpOnly`, `Secure`, `SameSite=Lax` cookies with expiration/refresh.

---

## Unfinished Items / Future Improvements

- Optional principal rejection note / comment field when rejecting a request.
- Pagination and date-range filtering for schools with large attendance histories.
- Exporting the `decision_records` audit log to CSV for school compliance reviews.
- End-to-end Playwright browser tests alongside the existing HTTP + SQLite integration tests.
