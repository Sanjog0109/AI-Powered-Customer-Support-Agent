import { prisma } from '../config/prisma.js';

/**
 * Records a durable, sanitized AuditEvent. Never stores passwords, tokens, or API keys.
 */
export async function recordAuditEvent(txOrPrisma, {
  actorUserId = null,
  action,
  entityType,
  entityId,
  requestId = null,
  metadata = {}
}) {
  const client = txOrPrisma || prisma;
  return client.auditEvent.create({
    data: {
      actorUserId,
      action,
      entityType,
      entityId: String(entityId),
      requestId,
      metadata
    }
  });
}
