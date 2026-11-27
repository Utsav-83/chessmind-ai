#!/usr/bin/env bash
set -euo pipefail

: "${PGDATABASE:?Set PGDATABASE to the database to back up}"
: "${BACKUP_DIR:=./backups}"

if ! command -v pg_dump >/dev/null 2>&1; then
  echo "ERROR: pg_dump is required" >&2
  exit 1
fi

umask 077
mkdir -p -- "$BACKUP_DIR"
chmod 700 -- "$BACKUP_DIR"

timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
safe_database_name="${PGDATABASE//[^[:alnum:]_.-]/_}"
backup_file="$BACKUP_DIR/${safe_database_name}-${timestamp}.dump"
if [[ -e "$backup_file" ]]; then
  echo "ERROR: backup already exists: $backup_file" >&2
  exit 1
fi

pg_dump --format=custom --no-owner --no-acl --file="$backup_file"
test -s "$backup_file"
sha256sum "$backup_file" > "$backup_file.sha256"
chmod 600 -- "$backup_file" "$backup_file.sha256"

printf 'Backup created: %s\n' "$backup_file"
printf 'Checksum: %s\n' "$backup_file.sha256"
