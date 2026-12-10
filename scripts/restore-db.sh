#!/bin/bash
# Database restore script for CampusFlow
# Usage: ./scripts/restore-db.sh [backup_file]

BACKUP_FILE=$1

if [ -z "$BACKUP_FILE" ]; then
  echo "Usage: $0 <backup_file>"
  echo "Example: $0 backups/campusflow_db_20261208_120000.sql.gz"
  exit 1
fi

if [ ! -f "$BACKUP_FILE" ]; then
  echo "Error: Backup file not found: $BACKUP_FILE"
  exit 1
fi

echo "Restoring database from ${BACKUP_FILE}..."

# Decompress if gzipped
if [[ $BACKUP_FILE == *.gz ]]; then
  gunzip -c $BACKUP_FILE | psql campusflow_db
else
  psql campusflow_db < $BACKUP_FILE
fi

echo "Database restore completed"
