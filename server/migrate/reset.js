const { initDb } = require('../db');

function clearAllData(db) {
  const clearTables = db.transaction(() => {
    db.prepare('DELETE FROM decision_records').run();
    db.prepare('DELETE FROM correction_requests').run();
    db.prepare('DELETE FROM student_requests').run();
    db.prepare('DELETE FROM leave_requests').run();
    db.prepare('DELETE FROM session_attendance').run();
    db.prepare('DELETE FROM class_sessions').run();
    db.prepare('DELETE FROM attendance').run();
    db.prepare('DELETE FROM classes').run();
    db.prepare('DELETE FROM users').run();
    db.prepare('DELETE FROM schools').run();
    db.prepare('DELETE FROM sqlite_sequence').run();
  });

  clearTables();
}

if (require.main === module) {
  const db = initDb();
  clearAllData(db);
  db.close();
  console.log('All migrated data deleted successfully.');
}

module.exports = {
  clearAllData
};
