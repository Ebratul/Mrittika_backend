#!/usr/bin/env bash
# Nightly backup: a pg_dump (custom format) of the database and a mirror of the media bucket, written to
# BACKUP_DIR/YYYY-MM-DD_HHMM, then backups older than RETENTION_DAYS are removed.
# Restore with scripts/restore.sh. Procedure and cron line: docs/deployment.md.
#
# Run from the directory that holds docker-compose.prod.yml and .env. Settings (environment):
#   BACKUP_DIR       where dated folders go                   default /var/backups/mrittika
#   RETENTION_DAYS   folders older than this are deleted      default 14
#   COMPOSE_FILE     compose file of the stack                default docker-compose.prod.yml
#   BACKUP_DB        database to dump                         default the postgres service's POSTGRES_DB
#   PG_EXEC          command that runs a program next to Postgres
#                                                             default "docker compose -f $COMPOSE_FILE exec -T postgres"
#   SKIP_MEDIA=1     dump the database only
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/var/backups/mrittika}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"
BACKUP_DB="${BACKUP_DB:-}"
SKIP_MEDIA="${SKIP_MEDIA:-0}"
read -r -a compose <<<"docker compose -f ${COMPOSE_FILE}"
read -r -a pg_exec <<<"${PG_EXEC:-${compose[*]} exec -T postgres}"

log() { printf '%s backup: %s\n' "$(date -u +%FT%TZ)" "$*" >&2; }

if ! [[ "$RETENTION_DAYS" =~ ^[0-9]+$ ]]; then
  log "RETENTION_DAYS must be a whole number of days"
  exit 2
fi

stamp="$(date +%Y-%m-%d_%H%M)"
target="${BACKUP_DIR}/${stamp}"
partial="${target}.partial"
mkdir -p "$BACKUP_DIR"
rm -rf "$partial"
mkdir -m 700 "$partial"
# A failed run leaves no folder that looks like a finished backup.
trap 'rm -rf "$partial"' EXIT

log "dumping the database"
# Variables are expanded inside the container, so the credentials never pass through this shell.
# shellcheck disable=SC2016
"${pg_exec[@]}" sh -c 'pg_dump -U "$POSTGRES_USER" -d "${1:-$POSTGRES_DB}" --format=custom --no-owner' \
  sh "$BACKUP_DB" >"${partial}/database.dump"
# A truncated or empty dump fails here rather than on the day it is needed.
if ! "${pg_exec[@]}" pg_restore --list <"${partial}/database.dump" >/dev/null; then
  log "the database dump cannot be read back"
  exit 1
fi

if [[ "$SKIP_MEDIA" != "1" ]]; then
  log "mirroring the media bucket"
  mkdir -p "${partial}/media"
  # minio-init carries MinIO's root credentials and the bucket name; run it once more with mc mirror.
  # shellcheck disable=SC2016
  "${compose[@]}" run --rm --no-deps -T --user "$(id -u):$(id -g)" \
    --volume "${partial}/media:/backup" --entrypoint /bin/sh minio-init -c '
      set -eu
      export MC_CONFIG_DIR=/tmp/.mc
      mc alias set root "${MINIO_URL:-http://minio:9000}" "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null
      mc mirror --quiet --overwrite "root/${S3_BUCKET:-mrittika-media}" /backup'
fi

sums="$(cd "$partial" && find . -type f -print0 | sort -z | xargs -0 -r sha256sum)"
printf '%s\n' "$sums" >"${partial}/SHA256SUMS"
mv "$partial" "$target"
trap - EXIT
log "wrote ${target} ($(du -sh "$target" | cut -f1))"

# Only folders this script names are ever deleted.
find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]_[0-9][0-9][0-9][0-9]' \
  -mtime "+${RETENTION_DAYS}" -print -exec rm -rf {} + | while read -r removed; do log "removed ${removed}"; done
