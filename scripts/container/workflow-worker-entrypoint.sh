#!/bin/sh
set -eu

if [ "${1:-}" = "--image-smoke" ]; then
  node --import tsx --input-type=module --eval "import { createRequire } from 'node:module'; const require = createRequire(new URL('./apps/workflow-worker/package.json', import.meta.url)); await import(require.resolve('effect')); await import(require.resolve('@byok-table/connectors'))"
  printf '%s\n' '{"marker":"BYOK_GRID_IMAGE_SMOKE_READY","target":"workflow-worker"}'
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

master_key="${BYOK_TABLE_MASTER_KEY:-${BYOK_GRID_MASTER_KEY:-}}"
master_key_id="${BYOK_TABLE_MASTER_KEY_ID:-${BYOK_GRID_MASTER_KEY_ID:-}}"
: "${master_key:?BYOK_TABLE_MASTER_KEY or BYOK_GRID_MASTER_KEY is required}"
: "${master_key_id:?BYOK_TABLE_MASTER_KEY_ID or BYOK_GRID_MASTER_KEY_ID is required}"

if [ "${WORKFLOW_EXECUTION_DRIVER:-local}" = "hatchet" ]; then
  : "${HATCHET_CLIENT_TOKEN:?HATCHET_CLIENT_TOKEN is required for the Hatchet execution driver}"
  : "${HATCHET_CLIENT_API_URL:?HATCHET_CLIENT_API_URL is required for the Hatchet execution driver}"
  : "${HATCHET_CLIENT_HOST_PORT:?HATCHET_CLIENT_HOST_PORT is required for the Hatchet execution driver}"
fi

exec "$@"
