#!/bin/sh
set -e
INTERVAL="${BACKUP_INTERVAL_SECONDS:-86400}"
echo "[backup] scheduler started — interval=${INTERVAL}s retention=${BACKUP_RETENTION_DAYS:-7}d"

while true; do
  /backup.sh || echo "[backup] run failed — retrying next interval"
  sleep "$INTERVAL"
done
