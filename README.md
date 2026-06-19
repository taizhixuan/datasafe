# DataSafe — Automated Database Backup Sync

A reliable Node.js background worker that **dumps** your database, **compresses** it, **uploads** it to AWS S3, and **auto-deletes** old backups — all on a cron schedule.

---

## Features

- **Automated Scheduling** — runs on a configurable cron timer (default: every Sunday at 2 AM)
- **Smart Compression** — gzip via Node's native `zlib`; single `.sql` files and directory archives (MongoDB `mongodump`) are both supported
- **Cloud Uploads** — streams files directly to AWS S3 using the AWS SDK v3
- **Lifecycle Cleanup** — automatically removes backups older than your retention window (default: 30 days)
- **Multi-Database** — supports PostgreSQL (`pg_dump`) and MongoDB (`mongodump`) via a single config switch

---

## Prerequisites

- Node.js 18+ and npm
- `pg_dump` (PostgreSQL CLI) in your `PATH` — or `mongodump` if using MongoDB
- An AWS account with an S3 bucket and an IAM user with `s3:PutObject`, `s3:ListBucket`, and `s3:DeleteObject` permissions

### IAM Policy Example

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:PutObject", "s3:ListBucket"],
      "Resource": ["arn:aws:s3:::YOUR_BUCKET_NAME", "arn:aws:s3:::YOUR_BUCKET_NAME/*"]
    },
    {
      "Effect": "Allow",
      "Action": ["s3:DeleteObject"],
      "Resource": "arn:aws:s3:::YOUR_BUCKET_NAME/*"
    }
  ]
}
```

---

## Quick Start

### 1. Clone & Install

```bash
git clone <your-repo-url> datasafe
cd datasafe
npm install
```

### 2. Configure Environment

Copy the example file and fill in your credentials:

```bash
cp .env.example .env
```

Edit `.env`:

```env
# PostgreSQL example
DB_TYPE=postgresql
PG_HOST=localhost
PG_PORT=5432
PG_DATABASE=myapp
PG_USER=postgres
PG_PASSWORD=your_password

# AWS S3
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=AKIAXXXXXXXXXXXX
AWS_SECRET_ACCESS_KEY=your_secret_key
S3_BUCKET_NAME=my-app-backups
S3_KEY_PREFIX=backups/

# Schedule & Retention
BACKUP_SCHEDULE=0 2 * * 0
RETENTION_DAYS=30
```

Or for MongoDB:

```env
DB_TYPE=mongodb
MONGO_URI=mongodb://localhost:27017/myapp
```

### 3. Run

**Start the scheduled background worker:**

```bash
npm start
```

**Trigger an immediate backup (no waiting for cron):**

```bash
npm run backup:now
```

### 4. Verify

Check your S3 bucket — you should see a file named like `dump-2026-06-19T14-00-00.000Z.sql.gz`.

---

## Schedule Format

The `BACKUP_SCHEDULE` variable accepts standard cron expressions:

| Expression      | Meaning                              |
|-----------------|--------------------------------------|
| `0 2 * * 0`     | Every Sunday at 2:00 AM (default)     |
| `0 3 * * *`     | Every day at 3:00 AM                 |
| `0 */6 * * *`   | Every 6 hours                        |
| `30 4 1 * *`    | First day of every month at 4:30 AM  |

Use [crontab.guru](https://crontab.guru) to experiment.

---

## File Structure

```
datasafe/
├── src/
│   ├── index.js     # Entry point — cron scheduler + backup orchestration
│   ├── dumper.js    # Runs pg_dump / mongodump via child_process
│   ├── zipper.js    # Compresses dumps via Node's zlib / tar.gz for dirs
│   └── uploader.js  # Uploads to S3 + auto-deletes aged backups
├── .env.example     # Template for all environment variables
├── .gitignore
├── package.json
└── README.md
```
