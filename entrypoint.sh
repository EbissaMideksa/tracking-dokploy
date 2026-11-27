#!/bin/sh
set -e

echo "[entrypoint] fixing ownership of /app/public/uploads..."
mkdir -p /app/public/uploads/avatars /app/public/uploads/storage
chown -R nextjs:nodejs /app/public/uploads
chmod -R 775 /app/public/uploads

echo "[entrypoint] syncing database schema..."
su-exec nextjs node node_modules/prisma/build/index.js db push #--skip-generate

if [ "${SEED_ON_START:-0}" = "1" ]; then
  echo "[entrypoint] seeding database..."
  su-exec nextjs node node_modules/tsx/dist/cli.mjs prisma/seed.ts || echo "[entrypoint] seed skipped/failed (continuing)"
fi

echo "[entrypoint] starting server..."
exec su-exec nextjs node server.js
