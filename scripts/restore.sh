#!/usr/bin/env bash
# Restores a folder written by scripts/backup.sh: the database dump and, unless SKIP_MEDIA=1, the media
# bucket. Procedure: docs/deployment.md ("Backups and restore").
#
#   scripts/restore.sh /var/backups/mrittika/2026-10-27_0230
#
# Settings (environment):
#   RESTORE_DB       database to restore into     default the postgres service's POSTGRES_DB
#   CREATE_DB=1      create RESTORE_DB first (restore into a new, empty database, e.g. to inspect a backup)
#   COMPOSE_FILE     compose file of the stack     default docker-compose.prod.yml
#   PG_EXEC          command that runs a program next to Postgres
#                                                  default "docker compose -f $COMPOSE_FILE exec -T postgres"
#   SKIP_MEDIA=1     restore the database only
#   ASSUME_YES=1     do not ask for confirmation
#
# Stop the api first (docker compose -f docker-compose.prod.yml stop api) when restoring over the live
# database: objects in the dump are dropped and recreated.
set -euo pipefail

source_dir="${1:-}"
RESTORE_DB="${RESTORE_DB:-}"
CREATE_DB="${CREATE_DB:-0}"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"
SKIP_MEDIA="${SKIP_MEDIA:-0}"
ASSUME_YES="${ASSUME_YES:-0}"
read -r -a compose <<<"docker compose -f ${COMPOSE_FILE}"
read -r -a pg_exec <<<"${PG_EXEC:-${compose[*]} exec -T postgres}"

log() { printf '%s restore: %s\n' "$(date -u +%FT%TZ)" "$*" >&2; }

if [[ -z "$source_dir" || ! -f "${source_dir}/database.dump" ]]; then
  log "usage: $0 <backup folder containing database.dump>"
  exit 2
fi
if [[ -n "$RESTORE_DB" && ! "$RESTORE_DB" =~ ^[a-z_][a-z0-9_]*$ ]]; then
  log "RESTORE_DB must be a plain lowercase database name"
  exit 2
fi

if [[ -f "${source_dir}/SHA256SUMS" ]]; then
  log "checking checksums"
  (cd "$source_dir" && sha256sum --quiet --check SHA256SUMS)
fi

if [[ "$ASSUME_YES" != "1" ]]; then
  printf 'Restore %s into database "%s"%s? Type yes: ' "$source_dir" "${RESTORE_DB:-<POSTGRES_DB>}" \
    "$([[ "$SKIP_MEDIA" == "1" ]] && echo '' || echo ' and the media bucket')" >&2
  read -r answer
  [[ "$answer" == "yes" ]] || {
    log "cancelled"
    exit 1
  }
fi

# Variables prefixed with $ inside single quotes are expanded in the container.
# shellcheck disable=SC2016
if [[ "$CREATE_DB" == "1" ]]; then
  log "creating database ${RESTORE_DB}"
  "${pg_exec[@]}" sh -c 'createdb -U "$POSTGRES_USER" "$1"' sh "$RESTORE_DB"
fi

log "restoring the database"
# shellcheck disable=SC2016
"${pg_exec[@]}" sh -c 'pg_restore -U "$POSTGRES_USER" -d "${1:-$POSTGRES_DB}" --clean --if-exists --no-owner --exit-on-error' \
  sh "$RESTORE_DB" <"${source_dir}/database.dump"

if [[ "$SKIP_MEDIA" != "1" && -d "${source_dir}/media" ]]; then
  log "restoring the media bucket"
  # shellcheck disable=SC2016
  "${compose[@]}" run --rm --no-deps -T --volume "$(cd "${source_dir}/media" && pwd):/backup:ro" \
    --entrypoint /bin/sh minio-init -c '
      set -eu
      export MC_CONFIG_DIR=/tmp/.mc
      mc alias set root "${MINIO_URL:-http://minio:9000}" "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null
      mc mb --ignore-existing "root/${S3_BUCKET:-mrittika-media}" >/dev/null
      mc mirror --quiet --overwrite /backup "root/${S3_BUCKET:-mrittika-media}"'
fi

log "done; start the api again and check /api/v1/health"
