import { Type } from '@google/genai';

/**
 * Gemini function declarations matching the mandatory contract.
 * Customer identity is NEVER included as a parameter; it is injected from req.user.
 */
export const ALLOWED_TOOL_NAMES = new Set([
  'get_order_details',
  'search_return_policy',
  'process_refund',
  'escalate_to_human'
]);

export const geminiToolDeclarations = [
  {
    name: 'get_order_details',
    description:
      'Retrieve order status, delivery date, items, categories, and remaining refundable balance for an order belonging to the authenticated customer. Ask the customer for the order ID/number first if missing.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        order_id: {
          type: Type.STRING,
          description: 'The order UUID or human-readable order number (for example ORD-2026-1001).'
        }
      },
      required: ['order_id']
    }
  },
  {
    name: 'search_return_policy',
    description:
      'Search the local CommerceCare sample return and refund policy document by category or topic (such as return window, electronics, exclusions, threshold, damaged item).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        category: {
          type: Type.STRING,
          description: 'Product category or return policy topic to search.'
        }
      },
      required: ['category']
    }
  },
  {
    name: 'process_refund',
    description:
      'Validate refund eligibility and prepare a refund quote or human-review confirmation card for an order owned by the customer. Never directly executes a payout without explicit customer confirmation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        order_id: {
          type: Type.STRING,
          description: 'The order UUID or order number (e.g. ORD-2026-1001).'
        },
        amount: {
          type: Type.NUMBER,
          description: 'Optional requested refund amount in INR. Omit to quote the full remaining refundable balance.'
        },
        reason: {
          type: Type.STRING,
          description: 'Customer stated reason for requesting the refund.'
        }
      },
      required: ['order_id', 'reason']
    }
  },
  {
    name: 'escalate_to_human',
    description:
      'Create or update a structured escalation for human support review when the customer requests a human, a dispute requires review, or an issue cannot be resolved automatically.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        ticket_id: {
          type: Type.STRING,
          description: 'The current support ticket UUID.'
        },
        summary: {
          type: Type.STRING,
          description: 'Concise factual summary of why human support is needed.'
        },
        priority: {
          type: Type.STRING,
          description: 'Escalation priority: LOW, MEDIUM, HIGH, or URGENT.',
          enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT']
        }
      },
      required: ['ticket_id', 'summary', 'priority']
    }
  }
];
