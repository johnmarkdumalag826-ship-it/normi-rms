// Requirement 15: the migration (scripts/migrate-normalize.js) calls this to copy every collection
// ("table") of the database to files before it changes anything. Nothing in the database is changed here.
// Output: backups/<date-time>/<collection>.json, one file per collection, in MongoDB's Extended JSON
// (ids and dates kept exactly). The backups folder is not committed to git: it holds real data.
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const connectDB = require('../src/config/db');

const { EJSON } = mongoose.mongo.BSON;

async function backup() {
  await connectDB();
  const db = mongoose.connection.db;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const folder = path.join(__dirname, '..', 'backups', `${db.databaseName}-${stamp}`);
  fs.mkdirSync(folder, { recursive: true });

  const collections = (await db.listCollections().toArray()).map((c) => c.name).filter((n) => !n.startsWith('system.')).sort();
  let total = 0;
  for (const name of collections) {
    const docs = await db.collection(name).find({}).toArray();
    fs.writeFileSync(path.join(folder, `${name}.json`), EJSON.stringify(docs, null, 2, { relaxed: false }));
    console.log(`  ${name.padEnd(28)} ${docs.length} record(s)`);
    total += docs.length;
  }
  console.log(`\nSaved ${total} record(s) from ${collections.length} collection(s) to:\n  ${folder}`);
  return folder;
}

if (require.main === module) {
  backup()
    .then(() => mongoose.disconnect())
    .catch(async (err) => {
      console.error('Backup failed:', err.message);
      await mongoose.disconnect().catch(() => {});
      process.exit(1);
    });
}

module.exports = backup;
