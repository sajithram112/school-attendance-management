const fs = require('fs');
const path = require('path');
const { initDb, hashPassword } = require('../db');

function readJson(fileName) {
  const filePath = path.join(__dirname, '..', 'seedData', fileName);
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function migrateData(db) {
  const existingSchools = db.prepare('SELECT COUNT(*) AS count FROM schools').get();
  if (existingSchools.count > 0) {
    return;
  }

  const schools = readJson('schools.json');
  const users = readJson('users.json');
  const classes = readJson('classes.json');
  const attendanceList = readJson('attendance.json');
  const requests = readJson('requests.json');
  const sessions = readJson('sessions.json');
  const leaves = readJson('leaves.json');

  const runMigration = db.transaction(() => {
    const schoolIdsByCode = {};
    const userIdsByEmail = {};
    const classIdsByKey = {};
    const studentsByClassKey = {};

    // Schools
    const insertSchool = db.prepare('INSERT INTO schools (name, code) VALUES (?, ?)');
    for (const school of schools) {
      const result = insertSchool.run(school.name, school.code);
      schoolIdsByCode[school.code] = result.lastInsertRowid;
    }

    // Teachers and principals first so classes can reference teacher_id
    const insertUser = db.prepare(
      `INSERT INTO users (school_id, name, email, password_hash, role, class_id, roll_number)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    for (const user of users) {
      if (user.role === 'student') continue;
      const schoolId = schoolIdsByCode[user.schoolCode];
      const passwordHash = hashPassword(user.password);
      const result = insertUser.run(
        schoolId,
        user.name,
        user.email,
        passwordHash,
        user.role,
        null,
        null
      );
      userIdsByEmail[user.email] = result.lastInsertRowid;
    }

    // Classes
    const insertClass = db.prepare(
      'INSERT INTO classes (school_id, name, teacher_id) VALUES (?, ?, ?)'
    );
    for (const cls of classes) {
      const schoolId = schoolIdsByCode[cls.schoolCode];
      const teacherId = userIdsByEmail[cls.teacherEmail];
      const result = insertClass.run(schoolId, cls.name, teacherId);
      const key = `${cls.schoolCode}:${cls.name}`;
      classIdsByKey[key] = result.lastInsertRowid;
      studentsByClassKey[key] = [];
    }

    // Students linked to their class
    for (const user of users) {
      if (user.role !== 'student') continue;
      const schoolId = schoolIdsByCode[user.schoolCode];
      const classKey = `${user.schoolCode}:${user.className}`;
      const classId = classIdsByKey[classKey];
      const passwordHash = hashPassword(user.password);
      const result = insertUser.run(
        schoolId,
        user.name,
        user.email,
        passwordHash,
        user.role,
        classId,
        user.rollNumber || null
      );
      const studentId = result.lastInsertRowid;
      userIdsByEmail[user.email] = studentId;
      studentsByClassKey[classKey].push(studentId);
    }

    // Submitted attendance entries
    const insertAttendance = db.prepare(
      `INSERT INTO attendance
       (school_id, class_id, student_name, roll_number, attendance_date, status, submitted)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    const attendanceMap = {};
    for (const entry of attendanceList) {
      const schoolId = schoolIdsByCode[entry.schoolCode];
      const classId = classIdsByKey[`${entry.schoolCode}:${entry.className}`];
      const result = insertAttendance.run(
        schoolId,
        classId,
        entry.studentName,
        entry.rollNumber,
        entry.attendanceDate,
        entry.status,
        entry.submitted
      );
      attendanceMap[`${entry.schoolCode}:${entry.rollNumber}:${entry.attendanceDate}`] = {
        id: result.lastInsertRowid,
        schoolId,
        classId
      };
    }

    // Teacher correction requests
    const insertRequest = db.prepare(
      `INSERT INTO correction_requests
       (school_id, class_id, attendance_id, requested_by, original_status, proposed_status, reason, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`
    );
    for (const item of requests) {
      const att = attendanceMap[`${item.schoolCode}:${item.rollNumber}:${item.attendanceDate}`];
      const requestedBy = userIdsByEmail[item.requestedByEmail];
      insertRequest.run(
        att.schoolId,
        att.classId,
        att.id,
        requestedBy,
        item.originalStatus,
        item.proposedStatus,
        item.reason
      );
    }

    // Posted class sessions and initial student status
    const insertSession = db.prepare(
      `INSERT INTO class_sessions (school_id, class_id, teacher_id, title, start_time, end_time)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    const insertSessionAtt = db.prepare(
      `INSERT INTO session_attendance (session_id, school_id, class_id, student_id, status)
       VALUES (?, ?, ?, ?, 'not_attended')`
    );
    const updateSessionAtt = db.prepare(
      `UPDATE session_attendance
       SET status = ?, joined_at = ?, left_at = ?, arrival_status = ?, left_early_minutes = ?, marked_status = ?
       WHERE session_id = ? AND student_id = ?`
    );
    const insertStudentReq = db.prepare(
      `INSERT INTO student_requests
       (school_id, class_id, session_id, student_id, original_status, proposed_status, reason, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`
    );

    for (const s of sessions) {
      const schoolId = schoolIdsByCode[s.schoolCode];
      const classKey = `${s.schoolCode}:${s.className}`;
      const classId = classIdsByKey[classKey];
      const teacherId = userIdsByEmail[s.teacherEmail];
      const sessionId = insertSession.run(
        schoolId,
        classId,
        teacherId,
        s.title,
        s.startTime,
        s.endTime
      ).lastInsertRowid;

      // Default every student in this class to 'not_attended'
      for (const studentId of studentsByClassKey[classKey] || []) {
        insertSessionAtt.run(sessionId, schoolId, classId, studentId);
      }

      // Apply any sample student events & correction requests
      for (const ev of s.studentEvents || []) {
        const studentId = userIdsByEmail[ev.studentEmail];
        updateSessionAtt.run(
          ev.status,
          ev.joinedAt || null,
          ev.leftAt || null,
          ev.arrivalStatus || null,
          ev.leftEarlyMinutes || 0,
          ev.markedStatus || null,
          sessionId,
          studentId
        );

        if (ev.correctionRequest && ev.markedStatus) {
          insertStudentReq.run(
            schoolId,
            classId,
            sessionId,
            studentId,
            ev.markedStatus,
            ev.correctionRequest.proposedStatus,
            ev.correctionRequest.reason
          );
        }
      }
    }

    // Leave and permission requests
    const insertLeave = db.prepare(
      `INSERT INTO leave_requests
       (school_id, user_id, user_role, request_type, timing, leave_date, reason, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`
    );
    for (const lv of leaves) {
      const schoolId = schoolIdsByCode[lv.schoolCode];
      const userId = userIdsByEmail[lv.userEmail];
      const matchedUser = users.find((u) => u.email === lv.userEmail);
      insertLeave.run(
        schoolId,
        userId,
        matchedUser.role,
        lv.requestType,
        lv.timing,
        lv.leaveDate,
        lv.reason
      );
    }
  });

  runMigration();
}

if (require.main === module) {
  const db = initDb();
  migrateData(db);
  db.close();
  console.log('Migration and JSON seed completed successfully.');
}

module.exports = {
  migrateData
};
