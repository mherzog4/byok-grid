#!/bin/sh
set -eu

if [ "${1:-}" = "--image-smoke" ]; then
  node --version >/dev/null
  printf '%s\n' '{"marker":"BYOK_GRID_IMAGE_SMOKE_READY","target":"web"}'
  exit 0
fi

resolve_sqlite_database_url() {
  if [ -n "${SQLITE_DATABASE_URL:-}" ]; then
    return
  fi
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
}

resolve_sqlite_database_url
: "${SQLITE_DATABASE_URL:?SQLITE_DATABASE_URL is required}"

master_key="${BYOK_TABLE_MASTER_KEY:-${BYOK_GRID_MASTER_KEY:-}}"
master_key_id="${BYOK_TABLE_MASTER_KEY_ID:-${BYOK_GRID_MASTER_KEY_ID:-}}"
: "${master_key:?BYOK_TABLE_MASTER_KEY or BYOK_GRID_MASTER_KEY is required}"
: "${master_key_id:?BYOK_TABLE_MASTER_KEY_ID or BYOK_GRID_MASTER_KEY_ID is required}"

exec "$@"
