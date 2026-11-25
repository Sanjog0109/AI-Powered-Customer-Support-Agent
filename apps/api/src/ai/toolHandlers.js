import { prisma, TX_OPTIONS } from '../config/prisma.js';
import { AppError } from '../utils/errors.js';
import {
  toolEscalateToHumanSchema,
  toolGetOrderDetailsSchema,
  toolProcessRefundSchema,
  toolSearchReturnPolicySchema
} from '../validators/schemas.js';
import { getLimitedOrderSummaryForAgent } from '../services/orderService.js';
import { createRefundQuote } from '../services/refundService.js';
import { getPolicyRetriever } from '../rag/policyRetriever.js';
import { recordAuditEvent } from '../services/auditService.js';
import { isValidTicketTransition } from '../services/refundPolicy.js';
import { ALLOWED_TOOL_NAMES } from './toolDeclarations.js';

/**
 * Dispatches allowlisted tool calls with strict Zod argument validation and
 * server-derived authContext.userId. Never accepts a customerId from model arguments.
 */
export async function executeAllowedTool({
  name,
  rawArgs,
  authContext,
  ticketContext,
  requestId,
  retriever = getPolicyRetriever()
}) {
  if (!ALLOWED_TOOL_NAMES.has(name)) {
    await recordAuditEvent(prisma, {
      actorUserId: authContext.userId,
      action: 'AI_FORBIDDEN_TOOL_REJECTED',
      entityType: 'Ticket',
      entityId: ticketContext.ticketId,
      requestId,
      metadata: { attemptedTool: String(name).slice(0, 80) }
    });
    return {
      ok: false,
      errorCode: 'FORBIDDEN_TOOL',
      message: `Tool "${name}" is not permitted.`,
      uiActions: [],
      policySources: []
    };
  }

  try {
    if (name === 'get_order_details') {
      const parsed = toolGetOrderDetailsSchema.safeParse(rawArgs);
      if (!parsed.success) {
        return {
          ok: false,
          errorCode: 'INVALID_TOOL_ARGUMENTS',
          message: 'Order lookup requires a valid order_id.',
          uiActions: [],
          policySources: []
        };
      }

      try {
        const orderSummary = await getLimitedOrderSummaryForAgent({
          customerId: authContext.userId,
          orderIdOrNumber: parsed.data.order_id
        });
        return {
          ok: true,
          data: orderSummary,
          uiActions: [],
          policySources: []
        };
      } catch (err) {
        if (err instanceof AppError && err.statusCode === 404) {
          return {
            ok: false,
            errorCode: 'ORDER_NOT_ACCESSIBLE',
            message: 'That order was not found for your account. Please double-check the order number.',
            uiActions: [],
            policySources: []
          };
        }
        throw err;
      }
    }

    if (name === 'search_return_policy') {
      const parsed = toolSearchReturnPolicySchema.safeParse(rawArgs);
      if (!parsed.success) {
        return {
          ok: false,
          errorCode: 'INVALID_TOOL_ARGUMENTS',
          message: 'Policy search requires a valid category or topic string.',
          uiActions: [],
          policySources: []
        };
      }

      const result = retriever.search(parsed.data.category, 3);
      return {
        ok: true,
        data: result,
        uiActions: [],
        policySources: result.excerpts.map((e) => ({
          sectionId: e.sectionId,
          heading: e.heading,
          sourcePath: e.sourcePath,
          policyVersion: e.policyVersion
        }))
      };
    }

    if (name === 'process_refund') {
      const parsed = toolProcessRefundSchema.safeParse(rawArgs);
      if (!parsed.success) {
        return {
          ok: false,
          errorCode: 'INVALID_TOOL_ARGUMENTS',
          message: 'Refund preparation requires order_id, a positive amount (if provided), and a reason.',
          uiActions: [],
          policySources: []
        };
      }

      try {
        // Strictly prepares a quote & confirmation descriptor; never executes the refund directly!
        const quote = await createRefundQuote({
          customerId: authContext.userId,
          ticketId: ticketContext.ticketId,
          orderIdOrNumber: parsed.data.order_id,
          amount: parsed.data.amount ?? null,
          reason: parsed.data.reason
        });

        const uiActions = quote.eligible
          ? [
              {
                type: 'CONFIRM_REFUND',
                quoteId: quote.quoteId,
                orderId: quote.orderId,
                orderNumber: quote.orderNumber,
                ticketId: ticketContext.ticketId,
                amount: quote.requestedAmount,
                remainingRefundableAmount: quote.remainingRefundableAmount,
                currency: quote.currency,
                reason: quote.submittedReason,
                requiresHumanReview: quote.requiresHumanReview,
                policySummary: quote.reason
              }
            ]
          : [];

        return {
          ok: true,
          data: {
            quotePreparedOnly: true,
            executed: false,
            ...quote
          },
          uiActions,
          policySources: (quote.policySnapshot?.sourceSections || []).map((sectionId) => ({
            sectionId,
            heading: sectionId.replace(/-/g, ' '),
            sourcePath: 'policy/return-policy.md',
            policyVersion: quote.policySnapshot?.policyVersion || '2026.1-demo'
          }))
        };
      } catch (err) {
        if (err instanceof AppError && err.statusCode === 404) {
          return {
            ok: false,
            errorCode: 'ORDER_NOT_ACCESSIBLE',
            message: 'That order was not found for your account.',
            uiActions: [],
            policySources: []
          };
        }
        throw err;
      }
    }

    if (name === 'escalate_to_human') {
      const parsed = toolEscalateToHumanSchema.safeParse({
        ...rawArgs,
        // Scope ticket_id safely to the active ticket if model omitted or altered it
        ticket_id: ticketContext.ticketId
      });

      if (!parsed.success) {
        return {
          ok: false,
          errorCode: 'INVALID_TOOL_ARGUMENTS',
          message: 'Escalation requires a valid summary and priority.',
          uiActions: [],
          policySources: []
        };
      }

      const escalation = await prisma.$transaction(async (tx) => {
        const ticket = await tx.ticket.findFirst({
          where: { id: ticketContext.ticketId, customerId: authContext.userId }
        });

        if (!ticket) {
          throw new AppError(404, 'TICKET_NOT_FOUND', 'Ticket not found.');
        }

        const existingOpen = await tx.escalation.findFirst({
          where: {
            ticketId: ticket.id,
            refundId: null,
            status: { in: ['OPEN', 'IN_REVIEW', 'WAITING_FOR_CUSTOMER'] }
          }
        });

        let record;
        if (existingOpen) {
          record = await tx.escalation.update({
            where: { id: existingOpen.id },
            data: {
              summary: parsed.data.summary,
              priority: parsed.data.priority
            }
          });
        } else {
          record = await tx.escalation.create({
            data: {
              ticketId: ticket.id,
              summary: parsed.data.summary,
              priority: parsed.data.priority,
              status: 'OPEN'
            }
          });
        }

        if (isValidTicketTransition(ticket.status, 'ESCALATED')) {
          await tx.ticket.update({
            where: { id: ticket.id },
            data: { status: 'ESCALATED', priority: parsed.data.priority }
          });
        }

        await recordAuditEvent(tx, {
          actorUserId: authContext.userId,
          action: 'TICKET_ESCALATED_BY_AGENT',
          entityType: 'Escalation',
          entityId: record.id,
          requestId,
          metadata: { ticketId: ticket.id, priority: parsed.data.priority }
        });

        return record;
      }, TX_OPTIONS);

      return {
        ok: true,
        data: {
          escalationId: escalation.id,
          status: escalation.status,
          priority: escalation.priority,
          summary: escalation.summary
        },
        uiActions: [
          {
            type: 'ESCALATION_CREATED',
            escalationId: escalation.id,
            status: escalation.status,
            priority: escalation.priority
          }
        ],
        policySources: []
      };
    }
  } catch (err) {
    return {
      ok: false,
      errorCode: err?.code || 'TOOL_EXECUTION_ERROR',
      message: err?.message || 'Unable to execute support tool.',
      uiActions: [],
      policySources: []
    };
  }
}
