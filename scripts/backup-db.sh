#!/bin/bash
# Database backup script for CampusFlow
# Usage: ./scripts/backup-db.sh [database_name]

DB_NAME=${1:-campusflow_db}
BACKUP_DIR="./backups"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_FILE="${BACKUP_DIR}/${DB_NAME}_${TIMESTAMP}.sql"

echo "Creating backup of ${DB_NAME}..."
mkdir -p ${BACKUP_DIR}

if command -v pg_dump &> /dev/null; then
  pg_dump ${DB_NAME} > ${BACKUP_FILE}
  echo "Backup created: ${BACKUP_FILE}"
  
  # Compress backup
  gzip ${BACKUP_FILE}
  echo "Backup compressed: ${BACKUP_FILE}.gz"
else
  echo "Error: pg_dump not found. Please install PostgreSQL client tools."
  exit 1
fi

# Keep only last 7 days of backups
find ${BACKUP_DIR} -name "${DB_NAME}_*.sql.gz" -mtime +7 -delete
echo "Old backups removed (older than 7 days)"
