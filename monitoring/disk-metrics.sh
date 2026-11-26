#!/bin/sh
# Writes host disk usage as a Prometheus textfile metric for node-exporter.
# Works around WSL2's 9p mounts crashing node-exporter's filesystem collector.
set -e
while true; do
  df /hostfs | awk 'NR==2 {
    used = $3; total = $2
    pct = (total > 0) ? (used / total * 100) : 0
    printf "# HELP node_filesystem_used_percent Host root filesystem used percentage\n"
    printf "# TYPE node_filesystem_used_percent gauge\n"
    printf "node_filesystem_used_percent{mountpoint=\"/\"} %.1f\n", pct
  }' > /textfile/disk.prom.tmp
  mv /textfile/disk.prom.tmp /textfile/disk.prom
  sleep 60
done
