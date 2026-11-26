#!/bin/sh
set -e

TS=$(date -u +%Y%m%dT%H%M%SZ)
NAME="asset_tracking_${TS}.dump"
TMP="/tmp/${NAME}"

echo "[backup] starting $NAME"

pg_dump -Fc -Z 6 "$DATABASE_URL" -f "$TMP"

mkdir -p /backups
cp "$TMP" "/backups/${NAME}"

RETENTION="${BACKUP_RETENTION_DAYS:-7}"
find /backups -name "asset_tracking_*.dump" -mtime +"$RETENTION" -delete 2>/dev/null || true

BUCKET="${BACKUP_S3_BUCKET:-}"
if [ -n "$BUCKET" ] && [ -n "$BACKUP_S3_ACCESS_KEY" ] && [ -n "$BACKUP_S3_SECRET_KEY" ]; then
  export AWS_ACCESS_KEY_ID="$BACKUP_S3_ACCESS_KEY"
  export AWS_SECRET_ACCESS_KEY="$BACKUP_S3_SECRET_KEY"
  ENDPOINT="${BACKUP_S3_ENDPOINT}"
  PREFIX="${BACKUP_S3_PREFIX:-backups}"
  if aws s3api head-bucket --bucket "$BUCKET" --endpoint-url "$ENDPOINT" --region auto 2>/dev/null; then
    echo "[backup] uploading to s3://${BUCKET}/${PREFIX}/${NAME}"
    aws s3 cp "$TMP" "s3://${BUCKET}/${PREFIX}/${NAME}" \
      --endpoint-url "$ENDPOINT" --region auto 2>&1 || echo "[backup] S3 upload failed — local copy retained"
  else
    echo "[backup] offsite bucket '$BUCKET' not found — skipping (local copy retained)"
  fi
else
  echo "[backup] offsite disabled (set BACKUP_S3_* vars in .env.docker.cloud) — local copy retained"
fi

rm -f "$TMP"
echo "[backup] done $NAME"
