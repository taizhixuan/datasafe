const {
  S3Client,
  PutObjectCommand,
  ListObjectsV2Command,
  DeleteObjectsCommand,
} = require('@aws-sdk/client-s3');
const fs = require('fs');
const path = require('path');

/**
 * Uploads a local file to S3 and then runs lifecycle cleanup, removing
 * any objects older than RETENTION_DAYS from the bucket.
 */
async function uploadAndCleanup(config, localFilePath) {
  const {
    AWS_REGION,
    AWS_ACCESS_KEY_ID,
    AWS_SECRET_ACCESS_KEY,
    S3_BUCKET_NAME,
    S3_KEY_PREFIX,
    RETENTION_DAYS,
  } = config;

  const s3 = new S3Client({
    region: AWS_REGION,
    credentials: {
      accessKeyId: AWS_ACCESS_KEY_ID,
      secretAccessKey: AWS_SECRET_ACCESS_KEY,
    },
  });

  const filename = path.basename(localFilePath);
  const s3Key = `${S3_KEY_PREFIX || ''}${filename}`;

  console.log(`[uploader] Uploading ${filename} to s3://${S3_BUCKET_NAME}/${s3Key} ...`);

  const fileStream = fs.createReadStream(localFilePath);
  const fileStats = fs.statSync(localFilePath);

  const putRes = await s3.send(
    new PutObjectCommand({
      Bucket: S3_BUCKET_NAME,
      Key: s3Key,
      Body: fileStream,
      ContentType: 'application/gzip',
      Metadata: {
        'backup-date': new Date().toISOString(),
        'retention-days': String(RETENTION_DAYS),
      },
    })
  );

  console.log(`[uploader] Upload complete. ETag: ${putRes.ETag}`);

  await cleanupOldBackups(s3, S3_BUCKET_NAME, S3_KEY_PREFIX || '', RETENTION_DAYS);

  return { s3Key, ETag: putRes.ETag };
}

/**
 * Lists all objects in the S3 bucket (under the optional prefix) and
 * deletes any whose LastModified date is older than retentionDays.
 */
async function cleanupOldBackups(s3, bucket, prefix, retentionDays) {
  console.log(`[uploader] Scanning for backups older than ${retentionDays} days ...`);

  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - retentionDays);

  let continuationToken = undefined;
  let deletedCount = 0;
  let deletedSize = 0;

  do {
    const listRes = await s3.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: prefix,
        ContinuationToken: continuationToken,
      })
    );

    const objects = (listRes.Contents || []).filter((obj) => obj.LastModified < cutoff);

    if (objects.length === 0) {
      console.log('[uploader] No expired backups found.');
      break;
    }

    const toDelete = objects.map((obj) => ({ Key: obj.Key }));

    const deleteRes = await s3.send(
      new DeleteObjectsCommand({
        Bucket: bucket,
        Delete: { Objects: toDelete },
      })
    );

    for (const deleted of deleteRes.Deleted || []) {
      const size = objects.find((o) => o.Key === deleted.Key)?.Size || 0;
      deletedSize += size;
      deletedCount++;
      console.log(`[uploader] Deleted: ${deleted.Key}`);
    }

    continuationToken = listRes.NextContinuationToken;
  } while (continuationToken);

  if (deletedCount > 0) {
    console.log(`[uploader] Cleanup done: ${deletedCount} file(s) removed, ${formatBytes(deletedSize)} freed.`);
  }
}

function formatBytes(bytes) {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
}

module.exports = { uploadAndCleanup };
