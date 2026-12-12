# School Attendance Management

## Frontend

### Techs used
- React (Vite)
- React Router DOM
- Axios (inside `frontend/src/service/api.js`)

### Running Methodology
```bash
cd frontend
npm install
npm run dev
```
- Runs locally on `http://localhost:5173` and proxies `/api` requests to `http://localhost:4000`.
- Production build: `npm run build` (uses `VITE_API_URL` from `.env.production` for Vercel).

---

## Backend

### Tech used
- Node.js
- Express.js (Models, Routes, Controllers structure)
- SQLite (`better-sqlite3`)

### Running methodology
```bash
cd server
npm install
npm start
```
- Runs on `http://localhost:4000` (or `process.env.PORT` in production).
- Run automated tests: `npm test`.

### Seeding with us
- Structured JSON seed files live in `server/seedData/` (`schools.json`, `users.json`, `classes.json`, `attendance.json`, `requests.json`, `sessions.json`).
- Migration scripts live in `server/migrate/`:
  - `npm run migrate` - reads the JSON files and inserts records into `server/school_erp.db` if empty.
  - `npm run migrate:fresh` - drops all tables, recreates the schema from `schema.sql`, and seeds minimal starting data.
  - `npm run migrate:reset` - clears all rows from every table.
- Default password for seeded accounts is `password123`:
  - **Principal (Oakridge):** `principal.oak@school.test`
  - **Teacher (Oakridge):** `teacher1.oak@school.test`
  - **Student (Oakridge):** `student1.oak@school.test`

---

## Project Overview

### Principals
- Review attendance correction requests submitted by teachers in their own school and approve or reject them (approval updates the submitted attendance; rejection leaves it unchanged and keeps one audit decision record).
- Add and remove teachers (and assign classes) in their school with custom email and password credentials to share manually.
- Create and remove students in their school with specific email, password, roll number, and class assignment.

### Teachers
- Post class sessions for their assigned classes with subject, start time, and end time.
- Monitor all students in a posted class (`Not Attended`, `Attended`, `Early`, `On Time`, `Late`, and minutes left early if a student exits mid-class) and mark or update each student's attendance status.
- Review and approve/reject correction requests sent by students, or submit attendance correction requests to the school principal.

### Students
- View classes posted for their own school and standard.
- Click **Attend** to enter a class (showing the teacher teaching screen) and **Get Out** to leave.
- View their attendance status and send a correction request with a reason to their teacher when marked attendance needs review.
