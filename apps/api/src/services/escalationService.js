import { prisma, TX_OPTIONS } from '../config/prisma.js';
import { AppError } from '../utils/errors.js';
import { formatMoney } from '../utils/money.js';
import { recordAuditEvent } from './auditService.js';
import { isValidEscalationTransition, isValidTicketTransition } from './refundPolicy.js';
import { decideStaffRefund } from './refundService.js';

function serializeEscalation(esc) {
  return {
    id: esc.id,
    ticketId: esc.ticketId,
    refundId: esc.refundId,
    summary: esc.summary,
    priority: esc.priority,
    status: esc.status,
    decision: esc.decision,
    internalNote: esc.internalNote,
    assignedTo: esc.assignedTo || null,
    createdAt: esc.createdAt,
    updatedAt: esc.updatedAt,
    resolvedAt: esc.resolvedAt,
    ticket: esc.ticket
      ? {
          id: esc.ticket.id,
          ticketNumber: esc.ticket.ticketNumber,
          subject: esc.ticket.subject,
          status: esc.ticket.status,
          priority: esc.ticket.priority,
          category: esc.ticket.category,
          customer: esc.ticket.customer || null,
          order: esc.ticket.order
            ? {
                id: esc.ticket.order.id,
                orderNumber: esc.ticket.order.orderNumber,
                status: esc.ticket.order.status,
                deliveryDate: esc.ticket.order.deliveryDate,
                totalAmount: formatMoney(esc.ticket.order.totalAmount)
              }
            : null
        }
      : null,
    refund: esc.refund
      ? {
          id: esc.refund.id,
          amount: formatMoney(esc.refund.amount),
          currency: esc.refund.currency,
          reason: esc.refund.reason,
          status: esc.refund.status,
          decisionReason: esc.refund.decisionReason,
          providerReference: esc.refund.providerReference,
          policySnapshot: esc.refund.policySnapshot,
          requestedAt: esc.refund.requestedAt,
          reviewedAt: esc.refund.reviewedAt,
          processedAt: esc.refund.processedAt
        }
      : null
  };
}

/**
 * Lists and filters escalations for staff review.
 */
export async function listStaffEscalations({ status, priority, sortDir = 'desc', page = 1, limit = 15 }) {
  const skip = (page - 1) * limit;
  const where = {};
  if (status) where.status = status;
  if (priority) where.priority = priority;

  const [total, items] = await Promise.all([
    prisma.escalation.count({ where }),
    prisma.escalation.findMany({
      where,
      include: {
        assignedTo: { select: { id: true, name: true, role: true } },
        ticket: {
          include: {
            customer: { select: { id: true, name: true, email: true } },
            order: { select: { id: true, orderNumber: true, status: true, deliveryDate: true, totalAmount: true } }
          }
        },
        refund: true
      },
      orderBy: { createdAt: sortDir },
      skip,
      take: limit
    })
  ]);

  return {
    items: items.map(serializeEscalation),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit))
    }
  };
}

/**
 * Fetches full escalation detail including linked ticket, order, messages, and refund policy snapshot.
 */
export async function getStaffEscalationDetail({ escalationId }) {
  const escalation = await prisma.escalation.findUnique({
    where: { id: escalationId },
    include: {
      assignedTo: { select: { id: true, name: true, role: true } },
      ticket: {
        include: {
          customer: { select: { id: true, name: true, email: true } },
          order: { include: { items: true } },
          messages: { orderBy: { createdAt: 'asc' } },
          internalNotes: {
            include: { author: { select: { id: true, name: true, role: true } } },
            orderBy: { createdAt: 'desc' }
          }
        }
      },
      refund: true
    }
  });

  if (!escalation) {
    throw new AppError(404, 'ESCALATION_NOT_FOUND', 'Escalation not found.');
  }

  return {
    ...serializeEscalation(escalation),
    messages: (escalation.ticket?.messages || []).map((m) => ({
      id: m.id,
      senderType: m.senderType,
      visibility: m.visibility,
      content: m.content,
      policySources: m.metadata?.policySources || [],
      createdAt: m.createdAt
    })),
    internalNotes: (escalation.ticket?.internalNotes || []).map((n) => ({
      id: n.id,
      body: n.body,
      author: n.author,
      createdAt: n.createdAt
    }))
  };
}

/**
 * Staff decision on an escalation: APPROVE, REJECT, or REQUEST_INFORMATION.
 * If linked to a PENDING_REVIEW refund, APPROVE/REJECT delegates through RefundService revalidation.
 */
export async function decideEscalation({ escalationId, decision, note, staffUserId, requestId }) {
  const escalation = await prisma.escalation.findUnique({
    where: { id: escalationId },
    include: { refund: true, ticket: true }
  });

  if (!escalation) {
    throw new AppError(404, 'ESCALATION_NOT_FOUND', 'Escalation not found.');
  }

  if (['APPROVED', 'REJECTED', 'RESOLVED'].includes(escalation.status)) {
    throw new AppError(409, 'INVALID_STATUS_TRANSITION', `Escalation is already in terminal status ${escalation.status}.`);
  }

  if (decision === 'REQUEST_INFORMATION') {
    if (!isValidEscalationTransition(escalation.status, 'WAITING_FOR_CUSTOMER')) {
      throw new AppError(409, 'INVALID_STATUS_TRANSITION', `Cannot request information from status ${escalation.status}.`);
    }

    const updated = await prisma.$transaction(async (tx) => {
      const saved = await tx.escalation.update({
        where: { id: escalationId },
        data: {
          status: 'WAITING_FOR_CUSTOMER',
          decision: 'REQUEST_INFORMATION',
          internalNote: note.trim(),
          assignedToId: staffUserId
        },
        include: {
          assignedTo: { select: { id: true, name: true, role: true } },
          ticket: { include: { customer: { select: { id: true, name: true, email: true } }, order: true } },
          refund: true
        }
      });

      if (escalation.ticket && isValidTicketTransition(escalation.ticket.status, 'WAITING_FOR_CUSTOMER')) {
        await tx.ticket.update({
          where: { id: escalation.ticketId },
          data: { status: 'WAITING_FOR_CUSTOMER', assignedToId: staffUserId }
        });
      }

      await tx.message.create({
        data: {
          ticketId: escalation.ticketId,
          senderType: 'SUPPORT',
          senderUserId: staffUserId,
          content: `Support team requested additional information: ${note.trim()}`,
          visibility: 'CUSTOMER_VISIBLE'
        }
      });

      await recordAuditEvent(tx, {
        actorUserId: staffUserId,
        action: 'ESCALATION_REQUESTED_INFORMATION',
        entityType: 'Escalation',
        entityId: escalationId,
        requestId,
        metadata: { ticketId: escalation.ticketId }
      });

      return saved;
    }, TX_OPTIONS);

    return serializeEscalation(updated);
  }

  // If linked to a pending review refund, delegate to RefundService so server revalidation & simulated provider run
  if (escalation.refund && escalation.refund.status === 'PENDING_REVIEW') {
    await decideStaffRefund({
      refundId: escalation.refund.id,
      decision,
      note,
      staffUserId,
      requestId
    });

    return getStaffEscalationDetail({ escalationId });
  }

  const targetStatus = decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
  if (!isValidEscalationTransition(escalation.status, targetStatus)) {
    throw new AppError(409, 'INVALID_STATUS_TRANSITION', `Cannot transition escalation from ${escalation.status} to ${targetStatus}.`);
  }

  const updated = await prisma.$transaction(async (tx) => {
    const saved = await tx.escalation.update({
      where: { id: escalationId },
      data: {
        status: targetStatus,
        decision,
        internalNote: note.trim(),
        assignedToId: staffUserId,
        resolvedAt: new Date()
      },
      include: {
        assignedTo: { select: { id: true, name: true, role: true } },
        ticket: { include: { customer: { select: { id: true, name: true, email: true } }, order: true } },
        refund: true
      }
    });

    if (escalation.ticket && isValidTicketTransition(escalation.ticket.status, 'RESOLVED')) {
      await tx.ticket.update({
        where: { id: escalation.ticketId },
        data: { status: 'RESOLVED', resolvedAt: new Date(), assignedToId: staffUserId }
      });
    }

    await tx.message.create({
      data: {
        ticketId: escalation.ticketId,
        senderType: 'SUPPORT',
        senderUserId: staffUserId,
        content: `Escalation update (${decision === 'APPROVE' ? 'Approved' : 'Closed'}): ${note.trim()}`,
        visibility: 'CUSTOMER_VISIBLE'
      }
    });

    await recordAuditEvent(tx, {
      actorUserId: staffUserId,
      action: `ESCALATION_${targetStatus}`,
      entityType: 'Escalation',
      entityId: escalationId,
      requestId,
      metadata: { ticketId: escalation.ticketId }
    });

    return saved;
  }, TX_OPTIONS);

  return serializeEscalation(updated);
}

/**
 * Admin-only list of sanitized audit events.
 */
export async function listAuditEvents({ page = 1, limit = 25 }) {
  const skip = (page - 1) * limit;
  const [total, events] = await Promise.all([
    prisma.auditEvent.count(),
    prisma.auditEvent.findMany({
      include: { actor: { select: { id: true, name: true, role: true } } },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit
    })
  ]);

  return {
    items: events,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit))
    }
  };
}
