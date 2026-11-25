import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  escalationDecisionSchema,
  internalNoteSchema,
  paginationQuerySchema,
  refundDecisionSchema,
  staffEscalationsQuerySchema,
  staffTicketPatchSchema,
  staffTicketsQuerySchema,
  uuidSchema
} from '../validators/schemas.js';
import { ok } from '../utils/errors.js';
import {
  addInternalNote,
  getStaffTicketDetail,
  listStaffTickets,
  updateStaffTicket
} from '../services/ticketService.js';
import {
  decideEscalation,
  getStaffEscalationDetail,
  listAuditEvents,
  listStaffEscalations
} from '../services/escalationService.js';
import { decideStaffRefund } from '../services/refundService.js';

export const staffRouter = Router();

staffRouter.use(requireAuth, requireRole('SUPPORT', 'ADMIN'));

const ticketParamSchema = z.object({ ticketId: uuidSchema });
const escalationParamSchema = z.object({ escalationId: uuidSchema });
const refundParamSchema = z.object({ refundId: uuidSchema });

staffRouter.get('/tickets', validate({ query: staffTicketsQuerySchema }), async (req, res, next) => {
  try {
    const data = await listStaffTickets(req.validated.query);
    return ok(res, data);
  } catch (err) {
    return next(err);
  }
});

staffRouter.get('/tickets/:ticketId', validate({ params: ticketParamSchema }), async (req, res, next) => {
  try {
    const ticket = await getStaffTicketDetail({ ticketId: req.validated.params.ticketId });
    return ok(res, { ticket });
  } catch (err) {
    return next(err);
  }
});

staffRouter.patch(
  '/tickets/:ticketId',
  validate({ params: ticketParamSchema, body: staffTicketPatchSchema }),
  async (req, res, next) => {
    try {
      const ticket = await updateStaffTicket({
        ticketId: req.validated.params.ticketId,
        ...req.validated.body,
        actorUserId: req.user.id,
        requestId: req.requestId
      });
      return ok(res, { ticket });
    } catch (err) {
      return next(err);
    }
  }
);

staffRouter.post(
  '/tickets/:ticketId/notes',
  validate({ params: ticketParamSchema, body: internalNoteSchema }),
  async (req, res, next) => {
    try {
      const note = await addInternalNote({
        ticketId: req.validated.params.ticketId,
        authorId: req.user.id,
        body: req.validated.body.body,
        requestId: req.requestId
      });
      return ok(res, { note }, 201);
    } catch (err) {
      return next(err);
    }
  }
);

staffRouter.get('/escalations', validate({ query: staffEscalationsQuerySchema }), async (req, res, next) => {
  try {
    const data = await listStaffEscalations(req.validated.query);
    return ok(res, data);
  } catch (err) {
    return next(err);
  }
});

staffRouter.get(
  '/escalations/:escalationId',
  validate({ params: escalationParamSchema }),
  async (req, res, next) => {
    try {
      const escalation = await getStaffEscalationDetail({
        escalationId: req.validated.params.escalationId
      });
      return ok(res, { escalation });
    } catch (err) {
      return next(err);
    }
  }
);

staffRouter.post(
  '/escalations/:escalationId/decision',
  validate({ params: escalationParamSchema, body: escalationDecisionSchema }),
  async (req, res, next) => {
    try {
      const escalation = await decideEscalation({
        escalationId: req.validated.params.escalationId,
        decision: req.validated.body.decision,
        note: req.validated.body.note,
        staffUserId: req.user.id,
        requestId: req.requestId
      });
      return ok(res, { escalation });
    } catch (err) {
      return next(err);
    }
  }
);

staffRouter.post(
  '/refunds/:refundId/decision',
  validate({ params: refundParamSchema, body: refundDecisionSchema }),
  async (req, res, next) => {
    try {
      const refund = await decideStaffRefund({
        refundId: req.validated.params.refundId,
        decision: req.validated.body.decision,
        note: req.validated.body.note,
        staffUserId: req.user.id,
        requestId: req.requestId
      });
      return ok(res, { refund });
    } catch (err) {
      return next(err);
    }
  }
);

staffRouter.get(
  '/audit-events',
  requireRole('ADMIN'),
  validate({ query: paginationQuerySchema }),
  async (req, res, next) => {
    try {
      const data = await listAuditEvents(req.validated.query);
      return ok(res, data);
    } catch (err) {
      return next(err);
    }
  }
);
