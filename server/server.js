const { initDb } = require('./db');
const { migrateData } = require('./migrate/migrate');
const createApp = require('./app');

const PORT = Number(process.env.PORT || 4000);
const db = initDb();
migrateData(db);

const app = createApp(db);

app.listen(PORT, () => {
  console.log(`School ERP server running on http://localhost:${PORT}`);
});
