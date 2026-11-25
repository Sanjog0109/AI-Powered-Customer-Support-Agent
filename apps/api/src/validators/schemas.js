import { z } from 'zod';

export const uuidSchema = z.string().uuid('Invalid resource identifier format');

export const TicketCategoryEnum = z.enum([
  'ORDER_STATUS',
  'DELIVERY',
  'RETURN_REFUND',
  'PAYMENT',
  'PRODUCT',
  'ACCOUNT',
  'OTHER'
]);

export const TicketStatusEnum = z.enum([
  'OPEN',
  'IN_PROGRESS',
  'WAITING_FOR_CUSTOMER',
  'ESCALATED',
  'RESOLVED',
  'CLOSED'
]);

export const PriorityEnum = z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']);

export const EscalationStatusEnum = z.enum([
  'OPEN',
  'IN_REVIEW',
  'WAITING_FOR_CUSTOMER',
  'APPROVED',
  'REJECTED',
  'RESOLVED'
]);

// Auth schemas (strict: reject unknown fields so role cannot be injected)
export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().email('Please provide a valid email address').max(160),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128)
}).strict();

export const loginSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address').max(160),
  password: z.string().min(1, 'Password is required').max(128)
}).strict();

// Pagination & filters
export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(15)
});

export const staffTicketsQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(120).optional(),
  status: TicketStatusEnum.optional(),
  priority: PriorityEnum.optional(),
  category: TicketCategoryEnum.optional(),
  assignedTo: z.string().trim().max(64).optional(),
  sortDir: z.enum(['asc', 'desc']).default('desc')
});

export const staffEscalationsQuerySchema = paginationQuerySchema.extend({
  status: EscalationStatusEnum.optional(),
  priority: PriorityEnum.optional(),
  sortDir: z.enum(['asc', 'desc']).default('desc')
});

// Ticket & message schemas
export const createTicketSchema = z.object({
  subject: z.string().trim().min(3, 'Subject must be at least 3 characters').max(160),
  description: z.string().trim().min(5, 'Description must be at least 5 characters').max(2000),
  category: TicketCategoryEnum,
  orderId: uuidSchema.optional().nullable()
}).strict();

export const createMessageSchema = z.object({
  content: z.string().trim().min(1, 'Message cannot be empty').max(2000)
}).strict();

// Refund schemas
const positiveAmountSchema = z
  .union([z.number(), z.string()])
  .transform((val) => (typeof val === 'string' ? val.trim() : String(val)))
  .refine((val) => /^\d+(\.\d{1,2})?$/.test(val), {
    message: 'Amount must be a positive number with at most 2 decimal places'
  })
  .transform((val) => Number(val))
  .refine((val) => Number.isFinite(val) && val > 0, {
    message: 'Refund amount must be greater than zero'
  });

export const refundQuoteSchema = z.object({
  orderId: uuidSchema,
  amount: positiveAmountSchema.optional(),
  reason: z.string().trim().min(3, 'Reason must be at least 3 characters').max(500)
}).strict();

export const refundConfirmSchema = z.object({
  orderId: uuidSchema,
  amount: positiveAmountSchema,
  reason: z.string().trim().min(3, 'Reason must be at least 3 characters').max(500),
  quoteId: z.string().trim().max(120).optional()
}).strict();

// Staff actions
export const staffTicketPatchSchema = z.object({
  status: TicketStatusEnum.optional(),
  priority: PriorityEnum.optional(),
  assignedToId: uuidSchema.nullable().optional()
}).strict().refine((data) => Object.keys(data).length > 0, {
  message: 'At least one update field is required'
});

export const internalNoteSchema = z.object({
  body: z.string().trim().min(2, 'Note cannot be empty').max(2000)
}).strict();

export const escalationDecisionSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT', 'REQUEST_INFORMATION']),
  note: z.string().trim().min(2, 'Please provide a decision note').max(1000)
}).strict();

export const refundDecisionSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT']),
  note: z.string().trim().min(2, 'Please provide a review reason').max(1000)
}).strict();

// Gemini tool argument schemas (strict allowlist validation)
export const toolGetOrderDetailsSchema = z.object({
  order_id: z.string().trim().min(1).max(64)
}).strict();

export const toolSearchReturnPolicySchema = z.object({
  category: z.string().trim().min(1).max(160)
}).strict();

export const toolProcessRefundSchema = z.object({
  order_id: z.string().trim().min(1).max(64),
  amount: positiveAmountSchema.optional(),
  reason: z.string().trim().min(3).max(500)
}).strict();

export const toolEscalateToHumanSchema = z.object({
  ticket_id: uuidSchema,
  summary: z.string().trim().min(5).max(800),
  priority: PriorityEnum
}).strict();
