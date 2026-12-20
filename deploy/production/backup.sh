#!/bin/sh
# Runs in the "backup" service: a custom-format pg_dump every 24 hours into
# /backups (./backups on the host), keeping the last 14 days.
# Restore one with: pg_restore --clean --if-exists -d "$PGDATABASE" <file>
set -u
while true; do
  f="/backups/khelghar-$(date -u +%Y%m%d-%H%M).dump"
  if pg_dump -Fc -f "$f.part"; then
    mv "$f.part" "$f"
    echo "saved $f"
  else
    echo "backup failed" >&2
  fi
  # Old dumps (older than 14 days) go.
  find /backups -name 'khelghar-*.dump' -mtime +14 -exec rm -f {} +
  sleep 86400
done
