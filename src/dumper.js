const { exec } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

/**
 * Dumps a PostgreSQL database using pg_dump and streams the raw output
 * to a temp file on disk. Returns a promise that resolves with the path
 * to the dump file.
 */
function dumpPostgreSQL(config) {
  const { PG_HOST, PG_PORT, PG_DATABASE, PG_USER, PG_PASSWORD } = config;

  const tmpDir = os.tmpdir();
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outputPath = path.join(tmpDir, `dump-${timestamp}.sql`);

  const env = { ...process.env, PGPASSWORD: PG_PASSWORD };
  const cmd = [
    'pg_dump',
    `-h "${PG_HOST}"`,
    `-p "${PG_PORT}"`,
    `-U "${PG_USER}"`,
    `-d "${PG_DATABASE}"`,
    '-f', `"${outputPath}"`,
    '--clean',
    '--no-owner',
    '--no-acl',
  ].join(' ');

  return new Promise((resolve, reject) => {
    exec(cmd, { env }, (err, stdout, stderr) => {
      if (err) {
        console.error('[dumper] pg_dump failed:', stderr || err.message);
        return reject(new Error(`pg_dump exited with code ${err.code}: ${stderr || err.message}`));
      }
      if (!fs.existsSync(outputPath)) {
        return reject(new Error(`pg_dump ran but output file was not created at ${outputPath}`));
      }
      console.log(`[dumper] PostgreSQL dump written to: ${outputPath}`);
      resolve(outputPath);
    });
  });
}

/**
 * Dumps a MongoDB database using mongodump and returns the path to the
 * dump directory. Returns a promise that resolves with that path.
 */
function dumpMongoDB(config) {
  const { MONGO_URI, MONGO_USER, MONGO_PASSWORD } = config;

  const tmpDir = os.tmpdir();
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outputPath = path.join(tmpDir, `mongodump-${timestamp}`);

  const uri = MONGO_URI || `mongodb://${MONGO_USER}:${MONGO_PASSWORD}@localhost:27017`;
  const cmd = `mongodump --uri "${uri}" --out "${outputPath}"`;

  return new Promise((resolve, reject) => {
    exec(cmd, (err, stdout, stderr) => {
      if (err) {
        console.error('[dumper] mongodump failed:', stderr || err.message);
        return reject(new Error(`mongodump exited with code ${err.code}: ${stderr || err.message}`));
      }
      if (!fs.existsSync(outputPath)) {
        return reject(new Error(`mongodump ran but output directory was not created at ${outputPath}`));
      }
      console.log(`[dumper] MongoDB dump written to: ${outputPath}`);
      resolve(outputPath);
    });
  });
}

/**
 * Picks the right dumper based on DB_TYPE env variable.
 * Falls back to PostgreSQL.
 */
function dump(config) {
  const dbType = (config.DB_TYPE || 'postgresql').toLowerCase().trim();
  console.log(`[dumper] Starting dump for DB type: ${dbType}`);

  if (dbType === 'mongodb') {
    return dumpMongoDB(config);
  }
  return dumpPostgreSQL(config);
}

module.exports = { dump, dumpPostgreSQL, dumpMongoDB };
