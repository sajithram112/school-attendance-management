const { hashPassword } = require('../db');
const { findClassById } = require('../models/attendanceModel');
const {
  findUserByEmail,
  listSchoolClasses,
  listSchoolTeachers,
  createTeacher,
  removeTeacher,
  listSchoolStudents,
  createStudent,
  removeStudent,
  getSchoolActivityLogs
} = require('../models/userModel');

function requirePrincipal(req, res) {
  if (req.user.role !== 'principal') {
    res.status(403).json({
      error: 'Permission denied: only principals can manage school teachers and students.'
    });
    return false;
  }
  return true;
}

function getTeachers(db) {
  return (req, res) => {
    if (!requirePrincipal(req, res)) return;
    const teachers = listSchoolTeachers(db, req.user.school_id);
    const classes = listSchoolClasses(db, req.user.school_id);
    return res.json({ teachers, classes });
  };
}

function addTeacher(db) {
  return (req, res) => {
    if (!requirePrincipal(req, res)) return;

    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const className = String(req.body?.className || '').trim();

    if (name.length < 2) {
      return res.status(400).json({ error: 'Teacher name is required.' });
    }
    if (!email || !email.includes('@')) {
      return res.status(400).json({ error: 'Valid email address is required.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    if (findUserByEmail(db, email)) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const teacher = createTeacher(db, {
      schoolId: req.user.school_id,
      name,
      email,
      passwordHash: hashPassword(password),
      className: className || null
    });

    return res.status(201).json({
      message: `Added teacher ${teacher.name} (${teacher.email}).`,
      teacher
    });
  };
}

function deleteTeacher(db) {
  return (req, res) => {
    if (!requirePrincipal(req, res)) return;

    const teacherId = Number(req.params.id);
    if (!Number.isInteger(teacherId) || teacherId <= 0) {
      return res.status(400).json({ error: 'Invalid teacher ID.' });
    }

    const result = removeTeacher(db, {
      teacherId,
      schoolId: req.user.school_id
    });

    if (result.outcome === 'not_found') {
      return res.status(404).json({ error: 'Teacher not found.' });
    }
    if (result.outcome === 'forbidden_school') {
      return res.status(403).json({
        error: 'Permission denied: cannot remove a teacher from another school.'
      });
    }

    return res.json({
      message: `Removed teacher ${result.teacher.name}.`
    });
  };
}

function getStudents(db) {
  return (req, res) => {
    if (!requirePrincipal(req, res)) return;
    const students = listSchoolStudents(db, req.user.school_id);
    const classes = listSchoolClasses(db, req.user.school_id);
    return res.json({ students, classes });
  };
}

function addStudent(db) {
  return (req, res) => {
    if (!requirePrincipal(req, res)) return;

    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const rollNumber = String(req.body?.rollNumber || '').trim();
    const classId = Number(req.body?.classId);

    if (name.length < 2) {
      return res.status(400).json({ error: 'Student name is required.' });
    }
    if (!email || !email.includes('@')) {
      return res.status(400).json({ error: 'Valid email address is required.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }
    if (!rollNumber) {
      return res.status(400).json({ error: 'Roll number is required.' });
    }
    if (!Number.isInteger(classId) || classId <= 0) {
      return res.status(400).json({ error: 'Please select a class/standard.' });
    }

    const classRow = findClassById(db, classId);
    if (!classRow) {
      return res.status(404).json({ error: 'Selected class not found.' });
    }
    if (classRow.school_id !== req.user.school_id) {
      return res.status(403).json({
        error: 'Permission denied: selected class belongs to another school.'
      });
    }

    if (findUserByEmail(db, email)) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const student = createStudent(db, {
      schoolId: req.user.school_id,
      name,
      email,
      passwordHash: hashPassword(password),
      classId,
      rollNumber
    });

    return res.status(201).json({
      message: `Created student ${student.name} (${student.email}).`,
      student
    });
  };
}

function deleteStudent(db) {
  return (req, res) => {
    if (!requirePrincipal(req, res)) return;

    const studentId = Number(req.params.id);
    if (!Number.isInteger(studentId) || studentId <= 0) {
      return res.status(400).json({ error: 'Invalid student ID.' });
    }

    const result = removeStudent(db, {
      studentId,
      schoolId: req.user.school_id
    });

    if (result.outcome === 'not_found') {
      return res.status(404).json({ error: 'Student not found.' });
    }
    if (result.outcome === 'forbidden_school') {
      return res.status(403).json({
        error: 'Permission denied: cannot remove a student from another school.'
      });
    }

    return res.json({
      message: `Removed student ${result.student.name}.`
    });
  };
}

function getActivityLogs(db) {
  return (req, res) => {
    if (!requirePrincipal(req, res)) return;
    const logs = getSchoolActivityLogs(db, req.user.school_id);
    return res.json(logs);
  };
}

module.exports = {
  getTeachers,
  addTeacher,
  deleteTeacher,
  getStudents,
  addStudent,
  deleteStudent,
  getActivityLogs
};
