const {
  getTeacherClasses,
  findClassById,
  getTeacherAttendance
} = require('../models/attendanceModel');

function listAttendance(db) {
  return (req, res) => {
    if (req.user.role !== 'teacher') {
      return res.status(403).json({
        error: 'Permission denied: only teachers can view assigned class attendance.'
      });
    }

    let classId = null;
    if (req.query.classId !== undefined && req.query.classId !== '') {
      classId = Number(req.query.classId);
      if (!Number.isInteger(classId) || classId <= 0) {
        return res.status(400).json({ error: 'Invalid classId parameter.' });
      }

      const classRow = findClassById(db, classId);
      if (!classRow) {
        return res.status(404).json({ error: 'Class not found.' });
      }
      if (classRow.school_id !== req.user.school_id) {
        return res.status(403).json({
          error: 'Permission denied: this class belongs to another school.'
        });
      }
      if (classRow.teacher_id !== req.user.id) {
        return res.status(403).json({
          error: 'Permission denied: you are not assigned to this class.'
        });
      }
    }

    const classes = getTeacherClasses(db, req.user.id, req.user.school_id);
    const records = getTeacherAttendance(db, req.user.id, req.user.school_id, classId);

    return res.json({ classes, records });
  };
}

module.exports = {
  listAttendance
};
