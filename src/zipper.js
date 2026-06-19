const fs = require('fs');
const path = require('path');
const { createGzip } = require('zlib');
const { pipeline } = require('stream/promises');
const os = require('os');

/**
 * Compresses a single file (PostgreSQL .sql dump) using zlib gzip
 * and writes a .gz file to the OS temp directory.
 *
 * @param {string} inputPath  - Absolute path to the raw dump file.
 * @returns {Promise<string>} - Resolves with the path to the .gz output file.
 */
async function compressFile(inputPath) {
  const outputPath = `${inputPath}.gz`;
  const input = fs.createReadStream(inputPath);
  const gzip = createGzip({ level: 6 });
  const output = fs.createWriteStream(outputPath);

  await pipeline(input, gzip, output);

  const stats = fs.statSync(outputPath);
  const originalSize = fs.statSync(inputPath).size;
  const ratio = ((1 - stats.size / originalSize) * 100).toFixed(1);

  console.log(`[zipper] Compression complete: ${formatBytes(originalSize)} → ${formatBytes(stats.size)} (${ratio}% saved)`);
  return outputPath;
}

/**
 * Recursively walks a directory tree (MongoDB mongodump output) and
 * compresses each file individually, writing a parallel .tar.gz archive
 * to the temp directory.
 *
 * @param {string} rootDir - Absolute path to the dump root directory.
 * @returns {Promise<string>} - Resolves with the path to the .tar.gz archive.
 */
async function compressDirectory(rootDir) {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outputPath = path.join(os.tmpdir(), `datasafe-dump-${timestamp}.tar.gz`);

  const { exec } = require('child_process');
  const { promisify } = require('util');
  const execAsync = promisify(exec);

  const cmd = `tar -C "${rootDir}" -czf "${outputPath}" .`;

  await execAsync(cmd);

  const stats = fs.statSync(outputPath);
  console.log(`[zipper] Directory archive created: ${outputPath} (${formatBytes(stats.size)})`);
  return outputPath;
}

/**
 * Formats bytes into a human-readable string.
 */
function formatBytes(bytes) {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
}

module.exports = { compressFile, compressDirectory };
