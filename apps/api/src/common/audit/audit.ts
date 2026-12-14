export interface AuditEntry {
  actorId?: string | null;
  campusId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
}

/**
 * Append an audit row.
 *
 * Pass the Prisma transaction client (`tx`) when the audited write is part of
 * a transaction so the audit row commits or rolls back with it. Outside a
 * transaction, audit failures are swallowed: a logging problem must never
 * break a user request (or, worse, a money movement).
 *
 * Implemented as a plain function so services can call it without an extra
 * constructor dependency.
 */
export async function writeAudit(
  client: any,
  entry: AuditEntry,
  options: { throwOnError?: boolean } = {},
): Promise<void> {
  if (!client?.auditLog?.create) return;

  const data = {
    actorId: entry.actorId ?? null,
    campusId: entry.campusId ?? null,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId ?? null,
  };

  if (options.throwOnError) {
    await client.auditLog.create({ data });
    return;
  }

  try {
    await client.auditLog.create({ data });
  } catch {
    // Never let audit logging break the operation it is recording.
  }
}