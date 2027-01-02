#!/bin/sh
set -eu

if [ "${1:-}" = "--image-smoke" ]; then
  node --version >/dev/null
  printf '%s\n' '{"marker":"BYOK_GRID_IMAGE_SMOKE_READY","target":"maintenance"}'
  exit 0
fi

if [ -z "${SQLITE_DATABASE_URL:-}" ]; then
  if [ -f /data/byok-table.sqlite ] && [ -f /data/byok-grid.sqlite ]; then
    echo "Both /data/byok-table.sqlite and /data/byok-grid.sqlite exist. Set SQLITE_DATABASE_URL explicitly." >&2
    exit 1
  fi
  if [ ! -f /data/byok-table.sqlite ] && [ -f /data/byok-grid.sqlite ]; then
    SQLITE_DATABASE_URL=file:/data/byok-grid.sqlite
  else
    SQLITE_DATABASE_URL=file:/data/byok-table.sqlite
  fi
  export SQLITE_DATABASE_URL
fi

command_name="${1:-}"
case "$command_name" in
  backup|restore|verify)
    exec node --import tsx packages/db/src/sqlite/backup-cli.ts "$@"
    ;;
  master-key-rotation)
    shift
    exec node --import tsx packages/db/src/sqlite/master-key-rotation-cli.ts "$@"
    ;;
  *)
    echo "Usage: maintenance {backup|verify|restore|master-key-rotation} ..." >&2
    exit 64
    ;;
esac
