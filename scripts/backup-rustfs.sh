#!/usr/bin/env bash
# Mirror the private RustFS bucket to an outside directory. The Postgres dump
# does not contain attachment bytes, so both backups are needed.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKUP_DIR="${BACKUP_DIR:-$ROOT/backups}"
ENDPOINT="${RUSTFS_ENDPOINT:-http://localhost:9000}"
BUCKET="${RUSTFS_BUCKET:-attachments}"
DEST="$BACKUP_DIR/rustfs/$(date -u +%Y%m%dT%H%M%SZ)"

if ! command -v aws >/dev/null 2>&1; then
  echo "The AWS CLI is required for the RustFS sync (pip install awscli or equivalent)." >&2
  exit 1
fi

mkdir -p "$DEST"

ACCESS_KEY="${RUSTFS_ACCESS_KEY:-${AWS_ACCESS_KEY_ID:-}}"
SECRET_KEY="${RUSTFS_SECRET_KEY:-${AWS_SECRET_ACCESS_KEY:-}}"
if [ -z "$ACCESS_KEY" ] || [ -z "$SECRET_KEY" ]; then
  echo "RUSTFS_ACCESS_KEY/RUSTFS_SECRET_KEY (or AWS_ACCESS_KEY_ID/AWS_SECRET_ACCESS_KEY) must be set; refusing to fall back to dev defaults." >&2
  exit 1
fi

echo "Syncing s3://$BUCKET ($ENDPOINT) to $DEST"
AWS_ACCESS_KEY_ID="$ACCESS_KEY" \
AWS_SECRET_ACCESS_KEY="$SECRET_KEY" \
  aws --endpoint-url "$ENDPOINT" s3 sync "s3://$BUCKET" "$DEST" --no-progress
echo "RustFS backup written to $DEST"

# Retention: drop snapshots older than RUSTFS_BACKUP_RETENTION_DAYS (default 14).
RETENTION_DAYS="${RUSTFS_BACKUP_RETENTION_DAYS:-14}"
find "$BACKUP_DIR/rustfs" -mindepth 1 -maxdepth 1 -type d -mtime +"$RETENTION_DAYS" -exec rm -rf {} +
echo "Pruned RustFS backups older than $RETENTION_DAYS days"
