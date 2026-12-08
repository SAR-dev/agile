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

echo "Syncing s3://$BUCKET ($ENDPOINT) to $DEST"
AWS_ACCESS_KEY_ID="${AWS_ACCESS_KEY_ID:-${RUSTFS_ACCESS_KEY:-dev}}" \
AWS_SECRET_ACCESS_KEY="${AWS_SECRET_ACCESS_KEY:-${RUSTFS_SECRET_KEY:-dev-secret-change-me}}" \
  aws --endpoint-url "$ENDPOINT" s3 sync "s3://$BUCKET" "$DEST" --no-progress
echo "RustFS backup written to $DEST"
