const { initDb } = require('../db');
const { migrateData } = require('./migrate');

function freshMigrate(db) {
  db.pragma('foreign_keys = OFF');
  db.exec(`
    DROP TABLE IF EXISTS decision_records;
    DROP TABLE IF EXISTS correction_requests;
    DROP TABLE IF EXISTS student_requests;
    DROP TABLE IF EXISTS leave_requests;
    DROP TABLE IF EXISTS session_attendance;
    DROP TABLE IF EXISTS class_sessions;
    DROP TABLE IF EXISTS attendance;
    DROP TABLE IF EXISTS classes;
    DROP TABLE IF EXISTS users;
    DROP TABLE IF EXISTS schools;
  `);
  db.pragma('foreign_keys = ON');
}

if (require.main === module) {
  const tempDb = initDb();
  freshMigrate(tempDb);
  tempDb.close();

  const db = initDb();
  migrateData(db);
  db.close();
  console.log('Fresh migration and minimal seed completed successfully.');
}

module.exports = {
  freshMigrate
};
