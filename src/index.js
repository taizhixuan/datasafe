require('dotenv').config();
const cron = require('node-cron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const { dump } = require('./dumper');
const { compressFile, compressDirectory } = require('./zipper');
const { uploadAndCleanup } = require('./uploader');

const CONFIG = {
  DB_TYPE: process.env.DB_TYPE || 'postgresql',
  PG_HOST: process.env.PG_HOST,
  PG_PORT: process.env.PG_PORT || '5432',
  PG_DATABASE: process.env.PG_DATABASE,
  PG_USER: process.env.PG_USER,
  PG_PASSWORD: process.env.PG_PASSWORD,
  MONGO_URI: process.env.MONGO_URI,
  MONGO_USER: process.env.MONGO_USER,
  MONGO_PASSWORD: process.env.MONGO_PASSWORD,
  AWS_REGION: process.env.AWS_REGION || 'us-east-1',
  AWS_ACCESS_KEY_ID: process.env.AWS_ACCESS_KEY_ID,
  AWS_SECRET_ACCESS_KEY: process.env.AWS_SECRET_ACCESS_KEY,
  S3_BUCKET_NAME: process.env.S3_BUCKET_NAME,
  S3_KEY_PREFIX: process.env.S3_KEY_PREFIX || 'backups/',
  RETENTION_DAYS: parseInt(process.env.RETENTION_DAYS || '30', 10),
  BACKUP_SCHEDULE: process.env.BACKUP_SCHEDULE || '0 2 * * 0',
};

function validateConfig() {
  const missing = [];

  if (!CONFIG.AWS_ACCESS_KEY_ID) missing.push('AWS_ACCESS_KEY_ID');
  if (!CONFIG.AWS_SECRET_ACCESS_KEY) missing.push('AWS_SECRET_ACCESS_KEY');
  if (!CONFIG.S3_BUCKET_NAME) missing.push('S3_BUCKET_NAME');

  const isPostgres = CONFIG.DB_TYPE !== 'mongodb';
  if (isPostgres) {
    if (!CONFIG.PG_HOST) missing.push('PG_HOST');
    if (!CONFIG.PG_DATABASE) missing.push('PG_DATABASE');
    if (!CONFIG.PG_USER) missing.push('PG_USER');
    if (!CONFIG.PG_PASSWORD) missing.push('PG_PASSWORD');
  }

  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }
}

async function runBackup() {
  const start = Date.now();
  console.log(`\n${'='.repeat(60)}`);
  console.log(`[index] Backup job started at ${new Date().toISOString()}`);
  console.log(`${'='.repeat(60)}`);

  let dumpPath;
  let compressedPath;

  try {
    dumpPath = await dump(CONFIG);
    console.log(`[index] Dump step complete (${((Date.now() - start) / 1000).toFixed(1)}s)`);

    const isDirectory = fs.statSync(dumpPath).isDirectory();
    compressedPath = isDirectory
      ? await compressDirectory(dumpPath)
      : await compressFile(dumpPath);
    console.log(`[index] Compression step complete (${((Date.now() - start) / 1000).toFixed(1)}s)`);

    await uploadAndCleanup(CONFIG, compressedPath);
    console.log(`[index] Upload & cleanup step complete (${((Date.now() - start) / 1000).toFixed(1)}s)`);

    await cleanupTempFiles([dumpPath, compressedPath]);

    const elapsed = ((Date.now() - start) / 1000).toFixed(1);
    console.log(`${'='.repeat(60)}`);
    console.log(`[index] Backup job SUCCEEDED in ${elapsed}s`);
    console.log(`${'='.repeat(60)}\n`);

    process.exit(0);
  } catch (err) {
    console.error(`${'='.repeat(60)}`);
    console.error(`[index] Backup job FAILED: ${err.message}`);
    console.error(`${'='.repeat(60)}\n`);
    process.exit(1);
  }
}

async function cleanupTempFiles(paths) {
  for (const p of paths) {
    try {
      if (!p || !fs.existsSync(p)) continue;
      const stat = fs.statSync(p);
      if (stat.isDirectory()) {
        fs.rmSync(p, { recursive: true, force: true });
      } else {
        fs.unlinkSync(p);
      }
      console.log(`[index] Cleaned up temp file: ${p}`);
    } catch (e) {
      console.warn(`[index] Could not clean up temp file ${p}: ${e.message}`);
    }
  }
}

validateConfig();

const isManualRun = process.argv.includes('--run-now') || process.argv.includes('-r');

if (isManualRun) {
  console.log('[index] Manual run triggered (--run-now flag detected).');
  runBackup();
} else {
  if (!cron.validate(CONFIG.BACKUP_SCHEDULE)) {
    console.error(`[index] Invalid cron schedule: "${CONFIG.BACKUP_SCHEDULE}"`);
    process.exit(1);
  }
  cron.schedule(CONFIG.BACKUP_SCHEDULE, runBackup, {
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
  console.log(`[index] DataSafe scheduler started. Next run: ${CONFIG.BACKUP_SCHEDULE}`);
  console.log(`[index] Run "npm run backup:now" to trigger a backup immediately.`);
  console.log('[index] Press Ctrl+C to stop.\n');
}
