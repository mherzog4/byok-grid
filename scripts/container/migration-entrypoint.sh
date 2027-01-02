#!/bin/sh
set -eu

if [ "${1:-}" = "--image-smoke" ]; then
  node --version >/dev/null
  printf '%s\n' '{"marker":"BYOK_GRID_IMAGE_SMOKE_READY","target":"migration"}'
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

: "${SQLITE_DATABASE_URL:?SQLITE_DATABASE_URL is required}"

exec "$@"
