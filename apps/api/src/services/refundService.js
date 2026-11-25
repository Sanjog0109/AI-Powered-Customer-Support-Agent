import crypto from 'node:crypto';
import { prisma, TX_OPTIONS } from '../config/prisma.js';
import { AppError } from '../utils/errors.js';
import { formatMoney, fromPaise } from '../utils/money.js';
import { recordAuditEvent } from './auditService.js';
import {
  evaluateRefundEligibility,
  isValidEscalationTransition,
  isValidRefundTransition,
  isValidTicketTransition
} from './refundPolicy.js';
import { simulatedRefundProvider } from '../refund/simulatedRefundProvider.js';

function hashPayload({ ticketId, orderId, amount, reason }) {
  const canonical = JSON.stringify({
    ticketId: ticketId || null,
    orderId,
    amount: formatMoney(amount),
    reason: reason.trim()
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

function serializeRefund(refund) {
  return {
    id: refund.id,
    orderId: refund.orderId,
    orderNumber: refund.order?.orderNumber || null,
    ticketId: refund.ticketId,
    ticketNumber: refund.ticket?.ticketNumber || null,
    amount: formatMoney(refund.amount),
    currency: refund.currency,
    reason: refund.reason,
    status: refund.status,
    decisionReason: refund.decisionReason,
    providerReference: refund.providerReference,
    policySnapshot: refund.policySnapshot,
    requestedAt: refund.requestedAt,
    reviewedAt: refund.reviewedAt,
    processedAt: refund.processedAt,
    createdAt: refund.createdAt,
    updatedAt: refund.updatedAt,
    escalation: refund.escalation
      ? {
          id: refund.escalation.id,
          status: refund.escalation.status,
          priority: refund.escalation.priority,
          decision: refund.escalation.decision
        }
      : null
  };
}

/**
 * Lists refunds owned by the authenticated customer.
 */
export async function listCustomerRefunds({ customerId, page = 1, limit = 15 }) {
  const skip = (page - 1) * limit;
  const [total, refunds] = await Promise.all([
    prisma.refund.count({ where: { requestedById: customerId } }),
    prisma.refund.findMany({
      where: { requestedById: customerId },
      include: {
        order: { select: { orderNumber: true } },
        ticket: { select: { ticketNumber: true } },
        escalation: { select: { id: true, status: true, priority: true, decision: true } }
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit
    })
  ]);

  return {
    items: refunds.map(serializeRefund),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit))
    }
  };
}

/**
 * Gets a single refund strictly owned by the authenticated customer.
 */
export async function getCustomerRefund({ customerId, refundId }) {
  const refund = await prisma.refund.findFirst({
    where: { id: refundId, requestedById: customerId },
    include: {
      order: { select: { id: true, orderNumber: true, status: true, deliveryDate: true, totalAmount: true } },
      ticket: { select: { id: true, ticketNumber: true, subject: true, status: true } },
      escalation: { select: { id: true, status: true, priority: true, decision: true, createdAt: true, resolvedAt: true } }
    }
  });

  if (!refund) {
    throw new AppError(404, 'REFUND_NOT_FOUND', 'Refund request not found.');
  }

  return serializeRefund(refund);
}

/**
 * Computes a non-mutating refund quote after verifying ownership and policy rules.
 */
export async function createRefundQuote({ customerId, ticketId = null, orderIdOrNumber, amount = null, reason }) {
  if (ticketId) {
    const ticket = await prisma.ticket.findFirst({
      where: { id: ticketId, customerId },
      select: { id: true }
    });
    if (!ticket) {
      throw new AppError(404, 'TICKET_NOT_FOUND', 'Ticket not found.');
    }
  }

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderIdOrNumber);
  const order = await prisma.order.findFirst({
    where: isUuid
      ? { id: orderIdOrNumber, customerId }
      : { orderNumber: orderIdOrNumber.toUpperCase(), customerId },
    include: {
      refunds: { select: { id: true, amount: true, status: true } }
    }
  });

  if (!order) {
    throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.');
  }

  const evaluation = evaluateRefundEligibility({
    order,
    existingRefunds: order.refunds,
    requestedAmount: amount
  });

  return {
    quoteId: crypto.randomUUID(),
    orderId: order.id,
    orderNumber: order.orderNumber,
    ticketId,
    eligible: evaluation.eligible,
    code: evaluation.code,
    reason: evaluation.reason,
    requestedAmount: fromPaise(evaluation.requestedPaise),
    remainingRefundableAmount: fromPaise(evaluation.remainingPaise),
    currency: order.currency,
    requiresConfirmation: evaluation.eligible,
    requiresHumanReview: evaluation.requiresHumanReview,
    submittedReason: reason.trim(),
    policySnapshot: evaluation.policySnapshot
  };
}

/**
 * Submits an explicitly confirmed refund request.
 * Enforces idempotency, order-row locking (FOR UPDATE), policy revalidation,
 * and the ₹5,000 human-review threshold.
 */
export async function confirmRefundRequest({
  customerId,
  ticketId,
  orderId,
  amount,
  reason,
  idempotencyKey,
  requestId,
  provider = simulatedRefundProvider
}) {
  if (!idempotencyKey || !idempotencyKey.trim()) {
    throw new AppError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Idempotency-Key header is required to confirm a refund.');
  }

  const cleanKey = idempotencyKey.trim();
  const payloadHash = hashPayload({ ticketId, orderId, amount, reason });

  // Fast idempotency replay check before acquiring order row lock
  const existingReplay = await prisma.refund.findUnique({
    where: { idempotencyKey: cleanKey },
    include: {
      order: { select: { orderNumber: true } },
      ticket: { select: { ticketNumber: true } },
      escalation: true
    }
  });

  if (existingReplay) {
    if (existingReplay.requestedById !== customerId) {
      throw new AppError(409, 'IDEMPOTENCY_CONFLICT', 'Idempotency key cannot be reused across different requests.');
    }
    if (existingReplay.idempotencyPayloadHash && existingReplay.idempotencyPayloadHash !== payloadHash) {
      throw new AppError(409, 'IDEMPOTENCY_CONFLICT', 'Idempotency-Key was already used with a different refund payload.');
    }
    if (existingReplay.status === 'REJECTED_BY_POLICY') {
      throw new AppError(422, 'POLICY_REJECTED', existingReplay.decisionReason || 'Refund rejected by policy.', [
        { refundId: existingReplay.id, status: existingReplay.status }
      ]);
    }
    return {
      idempotentReplay: true,
      refund: serializeRefund(existingReplay)
    };
  }

  // Atomic transaction with order-level pessimistic row lock (SELECT ... FOR UPDATE)
  const txResult = await prisma.$transaction(async (tx) => {
    // Re-check idempotency inside transaction
    const txExisting = await tx.refund.findUnique({
      where: { idempotencyKey: cleanKey },
      include: {
        order: { select: { orderNumber: true } },
        ticket: { select: { ticketNumber: true } },
        escalation: true
      }
    });

    if (txExisting) {
      if (txExisting.requestedById !== customerId ||
        (txExisting.idempotencyPayloadHash && txExisting.idempotencyPayloadHash !== payloadHash)) {
        throw new AppError(409, 'IDEMPOTENCY_CONFLICT', 'Idempotency-Key was already used with a different refund payload.');
      }
      return { replay: true, refund: txExisting };
    }

    const ticket = await tx.ticket.findFirst({
      where: { id: ticketId, customerId }
    });
    if (!ticket) {
      throw new AppError(404, 'TICKET_NOT_FOUND', 'Ticket not found.');
    }

    // Lock the order row only if it exists and is owned by the customer
    const lockedRows = await tx.$queryRaw`
      SELECT id FROM "Order" WHERE id = ${orderId}::uuid AND "customerId" = ${customerId}::uuid FOR UPDATE
    `;

    if (!lockedRows || lockedRows.length === 0) {
      throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.');
    }

    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: { refunds: true }
    });

    const evaluation = evaluateRefundEligibility({
      order,
      existingRefunds: order.refunds,
      requestedAmount: amount
    });

    if (!evaluation.eligible) {
      const rejectedRefund = await tx.refund.create({
        data: {
          orderId: order.id,
          ticketId: ticket.id,
          requestedById: customerId,
          amount: formatMoney(amount),
          currency: order.currency,
          reason: reason.trim(),
          status: 'REJECTED_BY_POLICY',
          decisionReason: evaluation.reason,
          idempotencyKey: cleanKey,
          idempotencyPayloadHash: payloadHash,
          policySnapshot: evaluation.policySnapshot
        }
      });

      await recordAuditEvent(tx, {
        actorUserId: customerId,
        action: 'REFUND_REJECTED_BY_POLICY',
        entityType: 'Refund',
        entityId: rejectedRefund.id,
        requestId,
        metadata: { code: evaluation.code, orderId: order.id, amount: formatMoney(amount) }
      });

      return {
        policyRejected: true,
        code: evaluation.code,
        reason: evaluation.reason,
        refund: rejectedRefund
      };
    }

    // Link ticket to order if not already linked
    if (!ticket.orderId) {
      await tx.ticket.update({
        where: { id: ticket.id },
        data: { orderId: order.id }
      });
    }

    if (evaluation.requiresHumanReview) {
      const createdRefund = await tx.refund.create({
        data: {
          orderId: order.id,
          ticketId: ticket.id,
          requestedById: customerId,
          amount: fromPaise(evaluation.requestedPaise),
          currency: order.currency,
          reason: reason.trim(),
          status: 'PENDING_REVIEW',
          decisionReason: evaluation.reason,
          idempotencyKey: cleanKey,
          idempotencyPayloadHash: payloadHash,
          policySnapshot: evaluation.policySnapshot
        }
      });

      const escalation = await tx.escalation.create({
        data: {
          ticketId: ticket.id,
          refundId: createdRefund.id,
          summary: `High-value refund request of ₹${fromPaise(evaluation.requestedPaise)} for order ${order.orderNumber}. Reason: ${reason.trim()}`,
          priority: 'HIGH',
          status: 'OPEN'
        }
      });

      if (isValidTicketTransition(ticket.status, 'ESCALATED')) {
        await tx.ticket.update({
          where: { id: ticket.id },
          data: { status: 'ESCALATED' }
        });
      }

      await tx.message.create({
        data: {
          ticketId: ticket.id,
          senderType: 'SYSTEM',
          content: `Refund request for ₹${fromPaise(evaluation.requestedPaise)} on ${order.orderNumber} exceeds ₹5,000.00 and has been placed in human review (Escalation ID: ${escalation.id.slice(0, 8)}).`,
          visibility: 'CUSTOMER_VISIBLE',
          metadata: { refundId: createdRefund.id, escalationId: escalation.id }
        }
      });

      await recordAuditEvent(tx, {
        actorUserId: customerId,
        action: 'HIGH_VALUE_REFUND_ESCALATED',
        entityType: 'Refund',
        entityId: createdRefund.id,
        requestId,
        metadata: {
          orderId: order.id,
          escalationId: escalation.id,
          amount: fromPaise(evaluation.requestedPaise)
        }
      });

      const fullRefund = await tx.refund.findUnique({
        where: { id: createdRefund.id },
        include: {
          order: { select: { orderNumber: true } },
          ticket: { select: { ticketNumber: true } },
          escalation: true
        }
      });

      return { pendingReview: true, refund: fullRefund };
    }

    // Amount <= ₹5,000: reserve as PROCESSING first inside the lock
    const processingRefund = await tx.refund.create({
      data: {
        orderId: order.id,
        ticketId: ticket.id,
        requestedById: customerId,
        amount: fromPaise(evaluation.requestedPaise),
        currency: order.currency,
        reason: reason.trim(),
        status: 'PROCESSING',
        idempotencyKey: cleanKey,
        idempotencyPayloadHash: payloadHash,
        policySnapshot: evaluation.policySnapshot
      },
      include: {
        order: { select: { orderNumber: true } },
        ticket: { select: { ticketNumber: true } }
      }
    });

    await recordAuditEvent(tx, {
      actorUserId: customerId,
      action: 'REFUND_RESERVED_PROCESSING',
      entityType: 'Refund',
      entityId: processingRefund.id,
      requestId,
      metadata: { orderId: order.id, amount: fromPaise(evaluation.requestedPaise) }
    });

    return { processing: true, refund: processingRefund, ticketStatus: ticket.status };
  }, TX_OPTIONS);

  if (txResult.replay) {
    if (txResult.refund.status === 'REJECTED_BY_POLICY') {
      throw new AppError(422, 'POLICY_REJECTED', txResult.refund.decisionReason || 'Refund rejected by policy.');
    }
    return { idempotentReplay: true, refund: serializeRefund(txResult.refund) };
  }

  if (txResult.policyRejected) {
    throw new AppError(422, txResult.code, txResult.reason, [
      { refundId: txResult.refund.id, status: 'REJECTED_BY_POLICY' }
    ]);
  }

  if (txResult.pendingReview) {
    return { idempotentReplay: false, refund: serializeRefund(txResult.refund) };
  }

  // Execute simulated refund provider outside the order lock transaction
  const providerResult = await provider.execute({
    refundId: txResult.refund.id,
    amount: formatMoney(txResult.refund.amount),
    currency: txResult.refund.currency,
    reason
  });

  if (!providerResult.ok) {
    await prisma.$transaction(async (tx) => {
      await tx.refund.update({
        where: { id: txResult.refund.id },
        data: {
          status: 'FAILED',
          decisionReason: providerResult.errorMessage || 'Simulated provider failure'
        }
      });
      await tx.message.create({
        data: {
          ticketId,
          senderType: 'SYSTEM',
          content: `The refund attempt of ₹${formatMoney(txResult.refund.amount)} failed at the simulated refund provider. No refund was completed.`,
          visibility: 'CUSTOMER_VISIBLE',
          metadata: { refundId: txResult.refund.id, errorCode: providerResult.errorCode }
        }
      });
      await recordAuditEvent(tx, {
        actorUserId: customerId,
        action: 'REFUND_PROVIDER_FAILED',
        entityType: 'Refund',
        entityId: txResult.refund.id,
        requestId,
        metadata: { errorCode: providerResult.errorCode }
      });
    }, TX_OPTIONS);

    throw new AppError(502, 'REFUND_PROVIDER_FAILED', 'Simulated refund provider failed. No refund was processed.', [
      { refundId: txResult.refund.id, status: 'FAILED' }
    ]);
  }

  const completedRefund = await prisma.$transaction(async (tx) => {
    const saved = await tx.refund.update({
      where: { id: txResult.refund.id },
      data: {
        status: 'PROCESSED',
        providerReference: providerResult.providerReference,
        processedAt: new Date()
      },
      include: {
        order: { select: { orderNumber: true } },
        ticket: { select: { ticketNumber: true } },
        escalation: true
      }
    });

    if (isValidTicketTransition(txResult.ticketStatus, 'RESOLVED')) {
      await tx.ticket.update({
        where: { id: ticketId },
        data: { status: 'RESOLVED', resolvedAt: new Date() }
      });
    }

    await tx.message.create({
      data: {
        ticketId,
        senderType: 'SYSTEM',
        content: `Simulated refund of ₹${formatMoney(saved.amount)} for ${saved.order?.orderNumber} has been processed (Reference: ${saved.providerReference}).`,
        visibility: 'CUSTOMER_VISIBLE',
        metadata: { refundId: saved.id, providerReference: saved.providerReference }
      }
    });

    await recordAuditEvent(tx, {
      actorUserId: customerId,
      action: 'REFUND_PROCESSED',
      entityType: 'Refund',
      entityId: saved.id,
      requestId,
      metadata: {
        providerReference: saved.providerReference,
        amount: formatMoney(saved.amount)
      }
    });

    return saved;
  }, TX_OPTIONS);

  return {
    idempotentReplay: false,
    refund: serializeRefund(completedRefund)
  };
}

/**
 * Staff approval/rejection of a PENDING_REVIEW refund.
 * Revalidates order, policy, and remaining balance before calling SimulatedRefundProvider.
 */
export async function decideStaffRefund({
  refundId,
  decision,
  note,
  staffUserId,
  requestId,
  provider = simulatedRefundProvider
}) {
  const prep = await prisma.$transaction(async (tx) => {
    const refund = await tx.refund.findUnique({
      where: { id: refundId },
      include: { escalation: true, ticket: true }
    });

    if (!refund) {
      throw new AppError(404, 'REFUND_NOT_FOUND', 'Refund request not found.');
    }

    if (refund.status !== 'PENDING_REVIEW') {
      throw new AppError(409, 'INVALID_STATUS_TRANSITION', `Refund is in terminal or non-reviewable status ${refund.status}.`);
    }

    // Lock order row to prevent concurrent over-refunding
    await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${refund.orderId}::uuid FOR UPDATE`;

    const order = await tx.order.findUnique({
      where: { id: refund.orderId },
      include: { refunds: true }
    });

    if (decision === 'REJECT') {
      if (!isValidRefundTransition(refund.status, 'REJECTED')) {
        throw new AppError(409, 'INVALID_STATUS_TRANSITION', 'Cannot reject this refund.');
      }

      const rejected = await tx.refund.update({
        where: { id: refund.id },
        data: {
          status: 'REJECTED',
          reviewedById: staffUserId,
          reviewedAt: new Date(),
          decisionReason: note.trim()
        },
        include: {
          order: { select: { orderNumber: true } },
          ticket: { select: { ticketNumber: true } },
          escalation: true
        }
      });

      if (refund.escalation && isValidEscalationTransition(refund.escalation.status, 'REJECTED')) {
        await tx.escalation.update({
          where: { id: refund.escalation.id },
          data: {
            status: 'REJECTED',
            decision: 'REJECT',
            internalNote: note.trim(),
            assignedToId: staffUserId,
            resolvedAt: new Date()
          }
        });
      }

      if (refund.ticketId) {
        await tx.message.create({
          data: {
            ticketId: refund.ticketId,
            senderType: 'SUPPORT',
            senderUserId: staffUserId,
            content: `Your refund request of ₹${formatMoney(refund.amount)} was reviewed and declined: ${note.trim()}`,
            visibility: 'CUSTOMER_VISIBLE'
          }
        });

        if (refund.ticket && isValidTicketTransition(refund.ticket.status, 'RESOLVED')) {
          await tx.ticket.update({
            where: { id: refund.ticketId },
            data: { status: 'RESOLVED', resolvedAt: new Date() }
          });
        }
      }

      await recordAuditEvent(tx, {
        actorUserId: staffUserId,
        action: 'STAFF_REFUND_REJECTED',
        entityType: 'Refund',
        entityId: refund.id,
        requestId,
        metadata: { amount: formatMoney(refund.amount) }
      });

      return { rejected: true, refund: rejected };
    }

    // APPROVE path: revalidate all policy rules and remaining balance (excluding this refund's own reservation)
    const evaluation = evaluateRefundEligibility({
      order,
      existingRefunds: order.refunds,
      requestedAmount: refund.amount,
      excludeRefundId: refund.id
    });

    if (!evaluation.eligible) {
      throw new AppError(422, evaluation.code, `Cannot approve refund because revalidation failed: ${evaluation.reason}`);
    }

    if (!isValidRefundTransition(refund.status, 'PROCESSING')) {
      throw new AppError(409, 'INVALID_STATUS_TRANSITION', 'Invalid refund status transition.');
    }

    const processing = await tx.refund.update({
      where: { id: refund.id },
      data: {
        status: 'PROCESSING',
        reviewedById: staffUserId,
        reviewedAt: new Date(),
        decisionReason: note.trim(),
        policySnapshot: evaluation.policySnapshot
      },
      include: {
        order: { select: { orderNumber: true } },
        ticket: { select: { ticketNumber: true } },
        escalation: true
      }
    });

    await recordAuditEvent(tx, {
      actorUserId: staffUserId,
      action: 'STAFF_REFUND_APPROVED',
      entityType: 'Refund',
      entityId: refund.id,
      requestId,
      metadata: { amount: formatMoney(refund.amount), revalidated: true }
    });

    return { approvedProcessing: true, refund: processing, escalation: refund.escalation };
  }, TX_OPTIONS);

  if (prep.rejected) {
    return serializeRefund(prep.refund);
  }

  // Call simulated provider once after staff approval and revalidation
  const providerResult = await provider.execute({
    refundId: prep.refund.id,
    amount: formatMoney(prep.refund.amount),
    currency: prep.refund.currency,
    reason: prep.refund.reason
  });

  if (!providerResult.ok) {
    await prisma.$transaction(async (tx) => {
      await tx.refund.update({
        where: { id: prep.refund.id },
        data: {
          status: 'FAILED',
          decisionReason: `${note.trim()} (Provider failed: ${providerResult.errorMessage})`
        }
      });
      await recordAuditEvent(tx, {
        actorUserId: staffUserId,
        action: 'STAFF_APPROVED_REFUND_PROVIDER_FAILED',
        entityType: 'Refund',
        entityId: prep.refund.id,
        requestId,
        metadata: { errorCode: providerResult.errorCode }
      });
    }, TX_OPTIONS);

    throw new AppError(502, 'REFUND_PROVIDER_FAILED', 'Simulated refund provider failed after approval.');
  }

  const finalRefund = await prisma.$transaction(async (tx) => {
    const saved = await tx.refund.update({
      where: { id: prep.refund.id },
      data: {
        status: 'PROCESSED',
        providerReference: providerResult.providerReference,
        processedAt: new Date()
      },
      include: {
        order: { select: { orderNumber: true } },
        ticket: { select: { ticketNumber: true } },
        escalation: true
      }
    });

    if (prep.escalation && isValidEscalationTransition(prep.escalation.status, 'APPROVED')) {
      await tx.escalation.update({
        where: { id: prep.escalation.id },
        data: {
          status: 'APPROVED',
          decision: 'APPROVE',
          internalNote: note.trim(),
          assignedToId: staffUserId,
          resolvedAt: new Date()
        }
      });
    }

    if (saved.ticketId) {
      await tx.message.create({
        data: {
          ticketId: saved.ticketId,
          senderType: 'SUPPORT',
          senderUserId: staffUserId,
          content: `Your refund of ₹${formatMoney(saved.amount)} for ${saved.order?.orderNumber} has been approved and processed (Reference: ${saved.providerReference}).`,
          visibility: 'CUSTOMER_VISIBLE',
          metadata: { refundId: saved.id, providerReference: saved.providerReference }
        }
      });

      const tkt = await tx.ticket.findUnique({ where: { id: saved.ticketId } });
      if (tkt && isValidTicketTransition(tkt.status, 'RESOLVED')) {
        await tx.ticket.update({
          where: { id: saved.ticketId },
          data: { status: 'RESOLVED', resolvedAt: new Date() }
        });
      }
    }

    await recordAuditEvent(tx, {
      actorUserId: staffUserId,
      action: 'STAFF_REFUND_PROCESSED',
      entityType: 'Refund',
      entityId: saved.id,
      requestId,
      metadata: { providerReference: saved.providerReference, amount: formatMoney(saved.amount) }
    });

    return saved;
  }, TX_OPTIONS);

  return serializeRefund(finalRefund);
}
