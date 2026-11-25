import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { messageRateLimiter, refundRateLimiter } from '../middleware/rateLimiters.js';
import { validate } from '../middleware/validate.js';
import {
  createMessageSchema,
  createTicketSchema,
  paginationQuerySchema,
  refundConfirmSchema,
  refundQuoteSchema,
  uuidSchema
} from '../validators/schemas.js';
import { ok } from '../utils/errors.js';
import { getCustomerDashboard, getCustomerOrder, listCustomerOrders } from '../services/orderService.js';
import {
  createCustomerTicket,
  getCustomerTicket,
  getCustomerTicketMessages,
  listCustomerTickets
} from '../services/ticketService.js';
import { postCustomerTicketMessage } from '../services/conversationService.js';
import {
  confirmRefundRequest,
  createRefundQuote,
  getCustomerRefund,
  listCustomerRefunds
} from '../services/refundService.js';

export const customerRouter = Router();

const requireCustomer = [requireAuth, requireRole('CUSTOMER')];
customerRouter.use(['/dashboard', '/orders', '/tickets', '/refunds'], ...requireCustomer);

const orderParamSchema = z.object({ orderId: z.string().trim().min(1).max(64) });
const ticketParamSchema = z.object({ ticketId: uuidSchema });
const refundParamSchema = z.object({ refundId: uuidSchema });

customerRouter.get('/dashboard', async (req, res, next) => {
  try {
    const data = await getCustomerDashboard({ customerId: req.user.id });
    return ok(res, data);
  } catch (err) {
    return next(err);
  }
});

customerRouter.get('/orders', validate({ query: paginationQuerySchema }), async (req, res, next) => {
  try {
    const data = await listCustomerOrders({
      customerId: req.user.id,
      ...req.validated.query
    });
    return ok(res, data);
  } catch (err) {
    return next(err);
  }
});

customerRouter.get('/orders/:orderId', validate({ params: orderParamSchema }), async (req, res, next) => {
  try {
    const order = await getCustomerOrder({
      customerId: req.user.id,
      orderIdOrNumber: req.validated.params.orderId
    });
    return ok(res, { order });
  } catch (err) {
    return next(err);
  }
});

customerRouter.get('/tickets', validate({ query: paginationQuerySchema }), async (req, res, next) => {
  try {
    const data = await listCustomerTickets({
      customerId: req.user.id,
      ...req.validated.query
    });
    return ok(res, data);
  } catch (err) {
    return next(err);
  }
});

customerRouter.post('/tickets', validate({ body: createTicketSchema }), async (req, res, next) => {
  try {
    const ticket = await createCustomerTicket({
      customerId: req.user.id,
      ...req.validated.body,
      requestId: req.requestId
    });
    return ok(res, { ticket }, 201);
  } catch (err) {
    return next(err);
  }
});

customerRouter.get('/tickets/:ticketId', validate({ params: ticketParamSchema }), async (req, res, next) => {
  try {
    const ticket = await getCustomerTicket({
      customerId: req.user.id,
      ticketId: req.validated.params.ticketId
    });
    return ok(res, { ticket });
  } catch (err) {
    return next(err);
  }
});

customerRouter.get('/tickets/:ticketId/messages', validate({ params: ticketParamSchema }), async (req, res, next) => {
  try {
    const messages = await getCustomerTicketMessages({
      customerId: req.user.id,
      ticketId: req.validated.params.ticketId
    });
    return ok(res, { items: messages });
  } catch (err) {
    return next(err);
  }
});

customerRouter.post(
  '/tickets/:ticketId/messages',
  messageRateLimiter,
  validate({ params: ticketParamSchema, body: createMessageSchema }),
  async (req, res, next) => {
    try {
      const result = await postCustomerTicketMessage({
        customerId: req.user.id,
        ticketId: req.validated.params.ticketId,
        content: req.validated.body.content,
        requestId: req.requestId
      });
      return ok(res, result, 201);
    } catch (err) {
      return next(err);
    }
  }
);

customerRouter.post(
  '/tickets/:ticketId/refunds/quote',
  validate({ params: ticketParamSchema, body: refundQuoteSchema }),
  async (req, res, next) => {
    try {
      const quote = await createRefundQuote({
        customerId: req.user.id,
        ticketId: req.validated.params.ticketId,
        orderIdOrNumber: req.validated.body.orderId,
        amount: req.validated.body.amount ?? null,
        reason: req.validated.body.reason
      });
      return ok(res, { quote });
    } catch (err) {
      return next(err);
    }
  }
);

customerRouter.post(
  '/tickets/:ticketId/refunds',
  refundRateLimiter,
  validate({ params: ticketParamSchema, body: refundConfirmSchema }),
  async (req, res, next) => {
    try {
      const idempotencyKey = req.headers['idempotency-key'];
      const result = await confirmRefundRequest({
        customerId: req.user.id,
        ticketId: req.validated.params.ticketId,
        orderId: req.validated.body.orderId,
        amount: req.validated.body.amount,
        reason: req.validated.body.reason,
        idempotencyKey: typeof idempotencyKey === 'string' ? idempotencyKey : '',
        requestId: req.requestId
      });
      return ok(res, result, result.idempotentReplay ? 200 : 201);
    } catch (err) {
      return next(err);
    }
  }
);

customerRouter.get('/refunds', validate({ query: paginationQuerySchema }), async (req, res, next) => {
  try {
    const data = await listCustomerRefunds({
      customerId: req.user.id,
      ...req.validated.query
    });
    return ok(res, data);
  } catch (err) {
    return next(err);
  }
});

customerRouter.get('/refunds/:refundId', validate({ params: refundParamSchema }), async (req, res, next) => {
  try {
    const refund = await getCustomerRefund({
      customerId: req.user.id,
      refundId: req.validated.params.refundId
    });
    return ok(res, { refund });
  } catch (err) {
    return next(err);
  }
});
