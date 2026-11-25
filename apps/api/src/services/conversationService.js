import { prisma, TX_OPTIONS } from '../config/prisma.js';
import { AppError } from '../utils/errors.js';
import { createAIProvider, runSupportAgentTurn } from '../ai/agentOrchestrator.js';
import { isValidTicketTransition } from './refundPolicy.js';
import { recordAuditEvent } from './auditService.js';

/**
 * Persists a customer message, executes a bounded AI support turn, and stores
 * the AI reply/metadata. If the AI provider fails, the customer message remains
 * persisted and a transparent failure error is returned (never false success).
 */
export async function postCustomerTicketMessage({
  customerId,
  ticketId,
  content,
  requestId,
  provider = createAIProvider()
}) {
  const ticket = await prisma.ticket.findFirst({
    where: { id: ticketId, customerId },
    include: {
      order: { select: { id: true, orderNumber: true, status: true } }
    }
  });

  if (!ticket) {
    throw new AppError(404, 'TICKET_NOT_FOUND', 'Ticket not found.');
  }

  if (ticket.status === 'CLOSED') {
    throw new AppError(409, 'TICKET_CLOSED', 'This ticket is closed. Please open a new support ticket.');
  }

  const historyBefore = await prisma.message.findMany({
    where: {
      ticketId: ticket.id,
      visibility: 'CUSTOMER_VISIBLE'
    },
    orderBy: { createdAt: 'asc' },
    take: 25
  });

  const customerMessage = await prisma.$transaction(async (tx) => {
    const saved = await tx.message.create({
      data: {
        ticketId: ticket.id,
        senderType: 'CUSTOMER',
        senderUserId: customerId,
        content: content.trim(),
        visibility: 'CUSTOMER_VISIBLE'
      }
    });

    if (ticket.status === 'WAITING_FOR_CUSTOMER' && isValidTicketTransition(ticket.status, 'IN_PROGRESS')) {
      await tx.ticket.update({
        where: { id: ticket.id },
        data: { status: 'IN_PROGRESS' }
      });
    } else {
      await tx.ticket.update({
        where: { id: ticket.id },
        data: { updatedAt: new Date() }
      });
    }

    return saved;
  }, TX_OPTIONS);

  try {
    const agentResult = await runSupportAgentTurn({
      provider,
      ticket,
      historyMessages: historyBefore,
      userMessage: content.trim(),
      authContext: { userId: customerId, role: 'CUSTOMER' },
      requestId
    });

    const assistantMessage = await prisma.message.create({
      data: {
        ticketId: ticket.id,
        senderType: 'AI',
        senderUserId: null,
        content: agentResult.content,
        visibility: 'CUSTOMER_VISIBLE',
        metadata: {
          provider: agentResult.provider,
          model: agentResult.model,
          actions: agentResult.actions,
          policySources: agentResult.policySources,
          toolsUsed: agentResult.toolsUsed
        }
      }
    });

    const updatedTicket = await prisma.ticket.findUnique({
      where: { id: ticket.id },
      select: { id: true, status: true, priority: true, updatedAt: true }
    });

    return {
      customerMessage: {
        id: customerMessage.id,
        ticketId: customerMessage.ticketId,
        senderType: customerMessage.senderType,
        content: customerMessage.content,
        actions: [],
        policySources: [],
        createdAt: customerMessage.createdAt
      },
      assistantMessage: {
        id: assistantMessage.id,
        ticketId: assistantMessage.ticketId,
        senderType: assistantMessage.senderType,
        content: assistantMessage.content,
        actions: agentResult.actions,
        policySources: agentResult.policySources,
        provider: agentResult.provider,
        createdAt: assistantMessage.createdAt
      },
      ticket: updatedTicket
    };
  } catch (err) {
    // Customer message stays durably saved; do NOT silently fall back to mock or claim success
    await recordAuditEvent(prisma, {
      actorUserId: customerId,
      action: 'AI_AGENT_FAILURE',
      entityType: 'Ticket',
      entityId: ticket.id,
      requestId,
      metadata: { errorCode: err?.code || 'AI_ERROR', provider: provider.providerName }
    });

    const statusCode = err instanceof AppError ? err.statusCode : 503;
    const errorCode = err instanceof AppError ? err.code : 'AI_PROVIDER_UNAVAILABLE';
    const errorMessage = err instanceof AppError
      ? err.message
      : 'The AI support assistant is temporarily unavailable. Your message has been saved.';

    throw new AppError(statusCode, errorCode, errorMessage, [
      {
        customerMessageSaved: true,
        customerMessageId: customerMessage.id,
        ticketId: ticket.id
      }
    ]);
  }
}
