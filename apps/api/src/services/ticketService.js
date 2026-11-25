import crypto from 'node:crypto';
import { prisma, TX_OPTIONS } from '../config/prisma.js';
import { AppError } from '../utils/errors.js';
import { formatMoney } from '../utils/money.js';
import { recordAuditEvent } from './auditService.js';
import { isValidTicketTransition } from './refundPolicy.js';

function generateTicketNumber() {
  const year = new Date().getUTCFullYear();
  const suffix = crypto.randomInt(10000, 99999);
  return `TKT-${year}-${suffix}`;
}

function serializeCustomerTicket(ticket) {
  return {
    id: ticket.id,
    ticketNumber: ticket.ticketNumber,
    subject: ticket.subject,
    description: ticket.description,
    category: ticket.category,
    status: ticket.status,
    priority: ticket.priority,
    orderId: ticket.orderId,
    order: ticket.order
      ? {
          id: ticket.order.id,
          orderNumber: ticket.order.orderNumber,
          status: ticket.order.status,
          deliveryDate: ticket.order.deliveryDate,
          totalAmount: formatMoney(ticket.order.totalAmount),
          currency: ticket.order.currency
        }
      : null,
    refunds: (ticket.refunds || []).map((r) => ({
      id: r.id,
      orderId: r.orderId,
      amount: formatMoney(r.amount),
      currency: r.currency,
      reason: r.reason,
      status: r.status,
      decisionReason: r.decisionReason,
      providerReference: r.providerReference,
      requestedAt: r.requestedAt,
      reviewedAt: r.reviewedAt,
      processedAt: r.processedAt
    })),
    escalations: (ticket.escalations || []).map((e) => ({
      id: e.id,
      status: e.status,
      priority: e.priority,
      summary: e.summary,
      decision: e.decision,
      createdAt: e.createdAt,
      resolvedAt: e.resolvedAt
    })),
    createdAt: ticket.createdAt,
    updatedAt: ticket.updatedAt,
    resolvedAt: ticket.resolvedAt
  };
}

/**
 * Lists tickets owned by the authenticated customer.
 */
export async function listCustomerTickets({ customerId, page = 1, limit = 15 }) {
  const skip = (page - 1) * limit;
  const [total, tickets] = await Promise.all([
    prisma.ticket.count({ where: { customerId } }),
    prisma.ticket.findMany({
      where: { customerId },
      include: {
        order: { select: { id: true, orderNumber: true, status: true, deliveryDate: true, totalAmount: true, currency: true } }
      },
      orderBy: { updatedAt: 'desc' },
      skip,
      take: limit
    })
  ]);

  return {
    items: tickets.map(serializeCustomerTicket),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit))
    }
  };
}

/**
 * Creates a ticket for the authenticated customer.
 * If orderId is provided, verifies the order belongs to the same customer.
 */
export async function createCustomerTicket({ customerId, subject, description, category, orderId = null, requestId }) {
  if (orderId) {
    const ownedOrder = await prisma.order.findFirst({
      where: { id: orderId, customerId }
    });
    if (!ownedOrder) {
      throw new AppError(404, 'ORDER_NOT_FOUND', 'Selected order was not found.');
    }
  }

  const ticket = await prisma.$transaction(async (tx) => {
    const created = await tx.ticket.create({
      data: {
        ticketNumber: generateTicketNumber(),
        customerId,
        orderId: orderId || null,
        subject: subject.trim(),
        description: description.trim(),
        category,
        status: 'OPEN',
        priority: category === 'RETURN_REFUND' ? 'MEDIUM' : 'MEDIUM'
      },
      include: {
        order: true,
        refunds: true,
        escalations: true
      }
    });

    await tx.message.create({
      data: {
        ticketId: created.id,
        senderType: 'CUSTOMER',
        senderUserId: customerId,
        content: description.trim(),
        visibility: 'CUSTOMER_VISIBLE'
      }
    });

    await recordAuditEvent(tx, {
      actorUserId: customerId,
      action: 'TICKET_CREATED',
      entityType: 'Ticket',
      entityId: created.id,
      requestId,
      metadata: { category, hasOrderId: Boolean(orderId) }
    });

    return created;
  }, TX_OPTIONS);

  return serializeCustomerTicket(ticket);
}

/**
 * Gets a single ticket owned by the customer. Never returns internal notes or INTERNAL messages.
 */
export async function getCustomerTicket({ customerId, ticketId }) {
  const ticket = await prisma.ticket.findFirst({
    where: { id: ticketId, customerId },
    include: {
      order: true,
      refunds: { orderBy: { createdAt: 'desc' } },
      escalations: { orderBy: { createdAt: 'desc' } }
    }
  });

  if (!ticket) {
    throw new AppError(404, 'TICKET_NOT_FOUND', 'Ticket not found.');
  }

  return serializeCustomerTicket(ticket);
}

/**
 * Lists customer-visible messages for an owned ticket.
 */
export async function getCustomerTicketMessages({ customerId, ticketId }) {
  const ticket = await prisma.ticket.findFirst({
    where: { id: ticketId, customerId },
    select: { id: true }
  });
  if (!ticket) {
    throw new AppError(404, 'TICKET_NOT_FOUND', 'Ticket not found.');
  }

  const messages = await prisma.message.findMany({
    where: {
      ticketId,
      visibility: 'CUSTOMER_VISIBLE'
    },
    orderBy: { createdAt: 'asc' }
  });

  return messages.map((m) => ({
    id: m.id,
    ticketId: m.ticketId,
    senderType: m.senderType,
    content: m.content,
    actions: m.metadata?.actions || [],
    policySources: m.metadata?.policySources || [],
    aiError: Boolean(m.metadata?.aiError),
    createdAt: m.createdAt
  }));
}

/**
 * Lists and filters tickets for SUPPORT/ADMIN staff.
 */
export async function listStaffTickets({ q, status, priority, category, assignedTo, sortDir = 'desc', page = 1, limit = 15 }) {
  const skip = (page - 1) * limit;
  const where = {};

  if (status) where.status = status;
  if (priority) where.priority = priority;
  if (category) where.category = category;
  if (assignedTo === 'unassigned') {
    where.assignedToId = null;
  } else if (assignedTo) {
    where.assignedToId = assignedTo;
  }
  if (q) {
    where.OR = [
      { ticketNumber: { contains: q, mode: 'insensitive' } },
      { subject: { contains: q, mode: 'insensitive' } },
      { customer: { name: { contains: q, mode: 'insensitive' } } }
    ];
  }

  const [total, tickets, openCount, highPriorityCount, openEscalationsCount, pendingRefundsCount, staffUsers] =
    await Promise.all([
      prisma.ticket.count({ where }),
      prisma.ticket.findMany({
        where,
        include: {
          customer: { select: { id: true, name: true, email: true } },
          order: { select: { id: true, orderNumber: true, status: true, totalAmount: true } },
          assignedTo: { select: { id: true, name: true, role: true } }
        },
        orderBy: { updatedAt: sortDir },
        skip,
        take: limit
      }),
      prisma.ticket.count({ where: { status: { in: ['OPEN', 'IN_PROGRESS', 'WAITING_FOR_CUSTOMER', 'ESCALATED'] } } }),
      prisma.ticket.count({ where: { priority: { in: ['HIGH', 'URGENT'] }, status: { notIn: ['RESOLVED', 'CLOSED'] } } }),
      prisma.escalation.count({ where: { status: { in: ['OPEN', 'IN_REVIEW', 'WAITING_FOR_CUSTOMER'] } } }),
      prisma.refund.count({ where: { status: 'PENDING_REVIEW' } }),
      prisma.user.findMany({
        where: { role: { in: ['SUPPORT', 'ADMIN'] }, isActive: true },
        select: { id: true, name: true, role: true },
        orderBy: { name: 'asc' }
      })
    ]);

  return {
    items: tickets.map((t) => ({
      id: t.id,
      ticketNumber: t.ticketNumber,
      subject: t.subject,
      category: t.category,
      status: t.status,
      priority: t.priority,
      customer: t.customer,
      order: t.order
        ? { ...t.order, totalAmount: formatMoney(t.order.totalAmount) }
        : null,
      assignedTo: t.assignedTo,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt
    })),
    metrics: {
      openTickets: openCount,
      highPriorityTickets: highPriorityCount,
      openEscalations: openEscalationsCount,
      pendingRefundReviews: pendingRefundsCount
    },
    staffMembers: staffUsers,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit))
    }
  };
}

/**
 * Fetches full staff detail for a ticket, including customer context, messages, and private internal notes.
 */
export async function getStaffTicketDetail({ ticketId }) {
  const [ticket, staffUsers] = await Promise.all([
    prisma.ticket.findUnique({
      where: { id: ticketId },
      include: {
        customer: { select: { id: true, name: true, email: true, createdAt: true } },
        assignedTo: { select: { id: true, name: true, role: true } },
        order: {
          include: {
            items: true,
            refunds: { orderBy: { createdAt: 'desc' } }
          }
        },
        messages: { orderBy: { createdAt: 'asc' } },
        refunds: { orderBy: { createdAt: 'desc' } },
        escalations: { orderBy: { createdAt: 'desc' } },
        internalNotes: {
          include: { author: { select: { id: true, name: true, role: true } } },
          orderBy: { createdAt: 'desc' }
        }
      }
    }),
    prisma.user.findMany({
      where: { role: { in: ['SUPPORT', 'ADMIN'] }, isActive: true },
      select: { id: true, name: true, role: true },
      orderBy: { name: 'asc' }
    })
  ]);

  if (!ticket) {
    throw new AppError(404, 'TICKET_NOT_FOUND', 'Ticket not found.');
  }

  return {
    ...serializeCustomerTicket(ticket),
    customer: ticket.customer,
    assignedTo: ticket.assignedTo,
    staffMembers: staffUsers,
    order: ticket.order
      ? {
          id: ticket.order.id,
          orderNumber: ticket.order.orderNumber,
          status: ticket.order.status,
          deliveryDate: ticket.order.deliveryDate,
          totalAmount: formatMoney(ticket.order.totalAmount),
          currency: ticket.order.currency,
          items: ticket.order.items.map((item) => ({
            id: item.id,
            name: item.name,
            category: item.category,
            quantity: item.quantity,
            unitPrice: formatMoney(item.unitPrice),
            lineTotal: formatMoney(item.lineTotal)
          }))
        }
      : null,
    messages: ticket.messages.map((m) => ({
      id: m.id,
      senderType: m.senderType,
      visibility: m.visibility,
      content: m.content,
      actions: m.metadata?.actions || [],
      policySources: m.metadata?.policySources || [],
      toolsUsed: m.metadata?.toolsUsed || [],
      createdAt: m.createdAt
    })),
    internalNotes: ticket.internalNotes.map((n) => ({
      id: n.id,
      body: n.body,
      author: n.author,
      createdAt: n.createdAt
    }))
  };
}

/**
 * Staff-only update of ticket status, priority, and/or assignee.
 */
export async function updateStaffTicket({ ticketId, status, priority, assignedToId, actorUserId, requestId }) {
  const existing = await prisma.ticket.findUnique({ where: { id: ticketId } });
  if (!existing) {
    throw new AppError(404, 'TICKET_NOT_FOUND', 'Ticket not found.');
  }

  if (status && status !== existing.status && !isValidTicketTransition(existing.status, status)) {
    throw new AppError(409, 'INVALID_STATUS_TRANSITION', `Cannot transition ticket from ${existing.status} to ${status}.`);
  }

  if (assignedToId) {
    const assignee = await prisma.user.findFirst({
      where: { id: assignedToId, role: { in: ['SUPPORT', 'ADMIN'] }, isActive: true }
    });
    if (!assignee) {
      throw new AppError(400, 'INVALID_ASSIGNEE', 'Assigned user must be an active support or admin staff member.');
    }
  }

  const updateData = {};
  if (status !== undefined) {
    updateData.status = status;
    if (status === 'RESOLVED') updateData.resolvedAt = new Date();
  }
  if (priority !== undefined) updateData.priority = priority;
  if (assignedToId !== undefined) updateData.assignedToId = assignedToId;

  const updated = await prisma.$transaction(async (tx) => {
    const saved = await tx.ticket.update({
      where: { id: ticketId },
      data: updateData,
      include: { assignedTo: { select: { id: true, name: true, role: true } } }
    });

    await recordAuditEvent(tx, {
      actorUserId,
      action: 'STAFF_TICKET_UPDATED',
      entityType: 'Ticket',
      entityId: ticketId,
      requestId,
      metadata: updateData
    });

    return saved;
  }, TX_OPTIONS);

  return {
    id: updated.id,
    status: updated.status,
    priority: updated.priority,
    assignedToId: updated.assignedToId,
    assignedTo: updated.assignedTo,
    resolvedAt: updated.resolvedAt,
    updatedAt: updated.updatedAt
  };
}

/**
 * Adds a staff-only internal note. Never visible through customer APIs.
 */
export async function addInternalNote({ ticketId, authorId, body, requestId }) {
  const ticket = await prisma.ticket.findUnique({ where: { id: ticketId }, select: { id: true } });
  if (!ticket) {
    throw new AppError(404, 'TICKET_NOT_FOUND', 'Ticket not found.');
  }

  const note = await prisma.$transaction(async (tx) => {
    const created = await tx.internalNote.create({
      data: {
        ticketId,
        authorId,
        body: body.trim()
      },
      include: {
        author: { select: { id: true, name: true, role: true } }
      }
    });

    await recordAuditEvent(tx, {
      actorUserId: authorId,
      action: 'INTERNAL_NOTE_ADDED',
      entityType: 'InternalNote',
      entityId: created.id,
      requestId,
      metadata: { ticketId }
    });

    return created;
  }, TX_OPTIONS);

  return {
    id: note.id,
    ticketId: note.ticketId,
    body: note.body,
    author: note.author,
    createdAt: note.createdAt
  };
}
