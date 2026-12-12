CREATE TABLE IF NOT EXISTS schools (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  school_id INTEGER NOT NULL REFERENCES schools(id),
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('teacher', 'principal', 'student')),
  class_id INTEGER REFERENCES classes(id),
  roll_number TEXT
);

CREATE TABLE IF NOT EXISTS classes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  school_id INTEGER NOT NULL REFERENCES schools(id),
  name TEXT NOT NULL,
  teacher_id INTEGER NOT NULL REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS attendance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  school_id INTEGER NOT NULL REFERENCES schools(id),
  class_id INTEGER NOT NULL REFERENCES classes(id),
  student_name TEXT NOT NULL,
  roll_number TEXT NOT NULL,
  attendance_date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('present', 'absent', 'late', 'excused')),
  submitted INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE IF NOT EXISTS class_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  school_id INTEGER NOT NULL REFERENCES schools(id),
  class_id INTEGER NOT NULL REFERENCES classes(id),
  teacher_id INTEGER NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE IF NOT EXISTS session_attendance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES class_sessions(id),
  school_id INTEGER NOT NULL REFERENCES schools(id),
  class_id INTEGER NOT NULL REFERENCES classes(id),
  student_id INTEGER NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'not_attended' CHECK (status IN ('not_attended', 'attended')),
  joined_at TEXT,
  left_at TEXT,
  arrival_status TEXT CHECK (arrival_status IN ('early', 'on_time', 'late')),
  left_early_minutes INTEGER DEFAULT 0,
  marked_status TEXT CHECK (marked_status IN ('present', 'absent', 'late', 'excused')),
  UNIQUE(session_id, student_id)
);

CREATE TABLE IF NOT EXISTS student_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  school_id INTEGER NOT NULL REFERENCES schools(id),
  class_id INTEGER NOT NULL REFERENCES classes(id),
  session_id INTEGER NOT NULL REFERENCES class_sessions(id),
  student_id INTEGER NOT NULL REFERENCES users(id),
  original_status TEXT NOT NULL CHECK (original_status IN ('present', 'absent', 'late', 'excused')),
  proposed_status TEXT NOT NULL CHECK (proposed_status IN ('present', 'absent', 'late', 'excused')),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  requested_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  decided_by INTEGER REFERENCES users(id),
  decided_at TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_one_pending_student_req
  ON student_requests(session_id, student_id)
  WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS leave_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  school_id INTEGER NOT NULL REFERENCES schools(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  user_role TEXT NOT NULL CHECK (user_role IN ('teacher', 'student')),
  request_type TEXT NOT NULL CHECK (request_type IN ('leave', 'permission')),
  timing TEXT NOT NULL CHECK (timing IN ('pre', 'post')),
  leave_date TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  requested_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  decided_by INTEGER REFERENCES users(id),
  decided_at TEXT
);

CREATE TABLE IF NOT EXISTS correction_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  school_id INTEGER NOT NULL REFERENCES schools(id),
  class_id INTEGER NOT NULL REFERENCES classes(id),
  attendance_id INTEGER NOT NULL REFERENCES attendance(id),
  requested_by INTEGER NOT NULL REFERENCES users(id),
  original_status TEXT NOT NULL CHECK (original_status IN ('present', 'absent', 'late', 'excused')),
  proposed_status TEXT NOT NULL CHECK (proposed_status IN ('present', 'absent', 'late', 'excused')),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  requested_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  decided_by INTEGER REFERENCES users(id),
  decided_at TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_one_pending_request_per_attendance
  ON correction_requests(attendance_id)
  WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS decision_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id INTEGER NOT NULL UNIQUE REFERENCES correction_requests(id),
  school_id INTEGER NOT NULL REFERENCES schools(id),
  attendance_id INTEGER NOT NULL REFERENCES attendance(id),
  decided_by INTEGER NOT NULL REFERENCES users(id),
  decision TEXT NOT NULL CHECK (decision IN ('approved', 'rejected')),
  original_status TEXT NOT NULL,
  proposed_status TEXT NOT NULL,
  final_attendance_status TEXT NOT NULL,
  decided_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
