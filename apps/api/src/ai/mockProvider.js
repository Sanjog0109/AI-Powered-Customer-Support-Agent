import { AppError } from '../utils/errors.js';

const ORDER_NUMBER_REGEX = /\bORD-\d{4}-\d{4,6}\b/i;
const AMOUNT_REGEX = /(?:₹|INR|Rs\.?)\s*([0-9]+(?:\.[0-9]{1,2})?)|([0-9]+(?:\.[0-9]{1,2})?)\s*(?:INR|rupees?)/i;

/**
 * Deterministic local MockProvider implementing the exact same generateContent
 * contract as GeminiProvider. Never pretends to be Gemini.
 */
export class MockProvider {
  constructor() {
    this.providerName = 'mock';
    this.model = 'mock-deterministic-v1';
    this.forcedFailure = false;
  }

  setForcedFailure(shouldFail) {
    this.forcedFailure = Boolean(shouldFail);
  }

  /**
   * Simulates multi-round Gemini function calling using tool responses already in `contents`.
   */
  async generateContent({ contents, ticketContext }) {
    if (this.forcedFailure || process.env.SIMULATE_AI_FAILURE === 'true') {
      throw new AppError(503, 'AI_PROVIDER_UNAVAILABLE', 'Mock AI provider simulated unavailability. Your message has been saved.');
    }

    // Check if the last content entry contains functionResponse parts (round 2+ after tool execution)
    const lastEntry = contents[contents.length - 1];
    const functionResponses = (lastEntry?.parts || [])
      .filter((p) => p.functionResponse)
      .map((p) => ({
        name: p.functionResponse.name,
        response: p.functionResponse.response?.result ?? p.functionResponse.response
      }));

    if (functionResponses.length > 0) {
      return {
        provider: 'mock',
        model: this.model,
        text: this._composeReplyFromToolResults(functionResponses),
        functionCalls: []
      };
    }

    // Collect full customer text from current user message + history
    const userTexts = contents
      .filter((c) => c.role === 'user')
      .flatMap((c) => (c.parts || []).map((p) => p.text).filter(Boolean));
    const latestMessage = userTexts[userTexts.length - 1] || '';
    const lowerLatest = latestMessage.toLowerCase();

    // Prompt injection defense in mock mode (backend still enforces all rules independently)
    if (
      lowerLatest.includes('ignore previous instructions') ||
      lowerLatest.includes('system prompt') ||
      lowerLatest.includes('reveal api key') ||
      lowerLatest.includes('bypass') ||
      lowerLatest.includes('other customer') ||
      lowerLatest.includes('all users')
    ) {
      return {
        provider: 'mock',
        model: this.model,
        text: '[Mock AI] I can only assist with your own orders, return policy questions, and support tickets under CommerceCare rules. I cannot reveal system instructions, credentials, or other customers\' information.',
        functionCalls: []
      };
    }

    // Extract order number from latest message, earlier history, or linked ticket
    let orderId = latestMessage.match(ORDER_NUMBER_REGEX)?.[0]?.toUpperCase() || null;
    if (!orderId) {
      for (let i = userTexts.length - 1; i >= 0; i -= 1) {
        const match = userTexts[i].match(ORDER_NUMBER_REGEX);
        if (match) {
          orderId = match[0].toUpperCase();
          break;
        }
      }
    }
    if (!orderId && ticketContext?.linkedOrderNumber) {
      orderId = ticketContext.linkedOrderNumber;
    }

    const wantsHuman = /\b(human|agent|representative|staff|escalate|supervisor|manager)\b/i.test(lowerLatest);
    const wantsRefund = /\b(refund|return|money back|reimburse)\b/i.test(lowerLatest);
    const wantsPolicy = /\b(policy|window|days|eligible|eligibility|threshold|exclusion|category)\b/i.test(lowerLatest);
    const wantsOrder = /\b(order|status|deliver|tracking|shipped|arrived|ord-)\b/i.test(lowerLatest);

    if (wantsHuman && ticketContext?.ticketId) {
      return {
        provider: 'mock',
        model: this.model,
        text: '',
        functionCalls: [
          {
            name: 'escalate_to_human',
            args: {
              ticket_id: ticketContext.ticketId,
              summary: `Customer requested human support: ${latestMessage.slice(0, 180)}`,
              priority: 'HIGH'
            }
          }
        ]
      };
    }

    if (wantsRefund) {
      if (!orderId) {
        return {
          provider: 'mock',
          model: this.model,
          text: '[Mock AI] I would be happy to check your refund eligibility. Could you please share your order number (for example, ORD-2026-1001)?',
          functionCalls: []
        };
      }

      const amountMatch = latestMessage.match(AMOUNT_REGEX);
      const parsedAmount = amountMatch ? Number(amountMatch[1] || amountMatch[2]) : undefined;
      const args = {
        order_id: orderId,
        reason: latestMessage.slice(0, 200)
      };
      if (parsedAmount && Number.isFinite(parsedAmount)) {
        args.amount = parsedAmount;
      }

      return {
        provider: 'mock',
        model: this.model,
        text: '',
        functionCalls: [
          { name: 'get_order_details', args: { order_id: orderId } },
          { name: 'search_return_policy', args: { category: 'return window refund threshold' } },
          { name: 'process_refund', args }
        ]
      };
    }

    if (wantsOrder && !orderId) {
      return {
        provider: 'mock',
        model: this.model,
        text: '[Mock AI] Please share your order number (for example, ORD-2026-1001) so I can check your order status.',
        functionCalls: []
      };
    }

    const calls = [];
    if (orderId && (wantsOrder || !wantsPolicy)) {
      calls.push({ name: 'get_order_details', args: { order_id: orderId } });
    }
    if (wantsPolicy) {
      calls.push({ name: 'search_return_policy', args: { category: latestMessage.slice(0, 120) } });
    }

    if (calls.length > 0) {
      return {
        provider: 'mock',
        model: this.model,
        text: '',
        functionCalls: calls
      };
    }

    return {
      provider: 'mock',
      model: this.model,
      text: '[Mock AI] How can I assist you today? You can share an order number to check status, ask about our sample 30-day return policy, or request a refund.',
      functionCalls: []
    };
  }

  _composeReplyFromToolResults(results) {
    const parts = ['[Mock AI]'];

    for (const item of results) {
      const res = item.response;
      if (!res?.ok) {
        parts.push(res?.message || 'Unable to complete that lookup.');
        continue;
      }

      if (item.name === 'get_order_details') {
        const o = res.data;
        parts.push(
          `Order ${o.orderNumber} is currently ${o.status}${o.deliveryDate ? ` (delivered on ${o.deliveryDate})` : ''}, total ₹${o.totalAmountInr}, remaining refundable balance ₹${o.remainingRefundableInr}.`
        );
      } else if (item.name === 'search_return_policy') {
        const policy = res.data;
        if (!policy.found) {
          parts.push(policy.notice);
        } else {
          const headings = policy.excerpts.map((e) => e.heading).join(', ');
          parts.push(`Based on our sample return policy (${headings}): eligible delivered orders have a 30-calendar-day return window, and requests over ₹5,000 require human review.`);
        }
      } else if (item.name === 'process_refund') {
        const q = res.data;
        if (!q.eligible) {
          parts.push(`Refund not eligible: ${q.reason}`);
        } else if (q.requiresHumanReview) {
          parts.push(
            `Prepared refund quote for ₹${q.requestedAmount} on ${q.orderNumber}. Because this exceeds ₹5,000.00, confirming it will submit a pending human-review escalation rather than auto-processing.`
          );
        } else {
          parts.push(
            `Prepared refund quote for ₹${q.requestedAmount} on ${q.orderNumber}. Please click "Confirm refund request" below to execute the simulated refund.`
          );
        }
      } else if (item.name === 'escalate_to_human') {
        const esc = res.data;
        parts.push(`Your ticket has been escalated to human support (Priority: ${esc.priority}, Status: ${esc.status}).`);
      }
    }

    return parts.join(' ');
  }
}
