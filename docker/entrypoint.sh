#!/bin/sh
# Runs as root. Fixes volume ownership then drops to nextjs (uid 1001).
# This is needed because named volume mounts happen after image layers,
# overriding any chown done during the build.
chown -R nextjs:nodejs /app/public/uploads
exec su-exec nextjs node server.js
