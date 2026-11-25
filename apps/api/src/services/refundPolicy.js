import { config } from '../config/env.js';
import { fromPaise, toPaise } from '../utils/money.js';

export const POLICY_VERSION = '2026.1-demo';

const RESERVED_OR_PROCESSED_STATUSES = new Set([
  'PROCESSED',
  'PROCESSING',
  'PENDING_REVIEW'
]);

const TICKET_TRANSITIONS = {
  OPEN: ['IN_PROGRESS', 'WAITING_FOR_CUSTOMER', 'ESCALATED', 'RESOLVED'],
  IN_PROGRESS: ['WAITING_FOR_CUSTOMER', 'ESCALATED', 'RESOLVED'],
  WAITING_FOR_CUSTOMER: ['IN_PROGRESS', 'ESCALATED', 'RESOLVED'],
  ESCALATED: ['IN_PROGRESS', 'WAITING_FOR_CUSTOMER', 'RESOLVED'],
  RESOLVED: ['CLOSED', 'IN_PROGRESS'],
  CLOSED: []
};

const REFUND_TRANSITIONS = {
  PENDING_CONFIRMATION: ['PENDING_REVIEW', 'PROCESSING', 'REJECTED_BY_POLICY', 'CANCELLED'],
  PENDING_REVIEW: ['PROCESSING', 'REJECTED', 'CANCELLED'],
  PROCESSING: ['PROCESSED', 'FAILED'],
  PROCESSED: [],
  REJECTED: [],
  REJECTED_BY_POLICY: [],
  FAILED: [],
  CANCELLED: []
};

const ESCALATION_TRANSITIONS = {
  OPEN: ['IN_REVIEW', 'WAITING_FOR_CUSTOMER', 'APPROVED', 'REJECTED'],
  IN_REVIEW: ['WAITING_FOR_CUSTOMER', 'APPROVED', 'REJECTED', 'RESOLVED'],
  WAITING_FOR_CUSTOMER: ['IN_REVIEW', 'RESOLVED'],
  APPROVED: [],
  REJECTED: [],
  RESOLVED: []
};

export function isValidTicketTransition(from, to) {
  return Boolean(TICKET_TRANSITIONS[from]?.includes(to));
}

export function isValidRefundTransition(from, to) {
  return Boolean(REFUND_TRANSITIONS[from]?.includes(to));
}

export function isValidEscalationTransition(from, to) {
  return Boolean(ESCALATION_TRANSITIONS[from]?.includes(to));
}

/**
 * Computes elapsed calendar days (UTC) from deliveryDate to reference date.
 * Day 30 is inclusive; day 31 is expired.
 * @param {Date|string} deliveryDate
 * @param {Date} [now]
 * @returns {number}
 */
export function calculateDaysSinceDelivery(deliveryDate, now = new Date()) {
  const delivered = new Date(deliveryDate);
  const delUtcDay = Date.UTC(delivered.getUTCFullYear(), delivered.getUTCMonth(), delivered.getUTCDate());
  const nowUtcDay = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.max(0, Math.floor((nowUtcDay - delUtcDay) / 86400000));
}

/**
 * Calculates remaining refundable balance in paise using Decimal-safe integer math.
 * @param {string|number|object} orderTotalAmount
 * @param {Array<{amount: any, status: string}>} existingRefunds
 * @param {string|null} [excludeRefundId]
 * @returns {number}
 */
export function calculateRemainingRefundablePaise(orderTotalAmount, existingRefunds = [], excludeRefundId = null) {
  const totalPaise = toPaise(orderTotalAmount);
  const usedPaise = existingRefunds.reduce((acc, refund) => {
    if (excludeRefundId && refund.id === excludeRefundId) return acc;
    if (RESERVED_OR_PROCESSED_STATUSES.has(refund.status)) {
      return acc + toPaise(refund.amount);
    }
    return acc;
  }, 0);
  return Math.max(0, totalPaise - usedPaise);
}

/**
 * Evaluates all normative sample return-policy eligibility rules.
 */
export function evaluateRefundEligibility({
  order,
  existingRefunds = [],
  requestedAmount = null,
  excludeRefundId = null,
  windowDays = config.returnWindowDays,
  thresholdInr = config.refundReviewThresholdInr,
  now = new Date()
}) {
  if (!order) {
    return {
      eligible: false,
      code: 'ORDER_NOT_FOUND',
      reason: 'Order was not found.',
      requestedPaise: 0,
      remainingPaise: 0,
      requiresHumanReview: false,
      policySnapshot: null
    };
  }

  const remainingPaise = calculateRemainingRefundablePaise(order.totalAmount, existingRefunds, excludeRefundId);
  const thresholdPaise = toPaise(thresholdInr);

  const buildSnapshot = (extra = {}) => ({
    policyVersion: POLICY_VERSION,
    isSamplePolicy: true,
    returnWindowDays: windowDays,
    thresholdInr: fromPaise(thresholdPaise),
    orderStatus: order.status,
    deliveryDate: order.deliveryDate ? new Date(order.deliveryDate).toISOString() : null,
    remainingBeforeRequestInr: fromPaise(remainingPaise),
    sourceSections: [
      'eligible-orders',
      'return-and-refund-request-window',
      'refundable-amount-calculation',
      'high-value-refund-review-threshold'
    ],
    ...extra
  });

  if (order.status !== 'DELIVERED' || !order.deliveryDate) {
    return {
      eligible: false,
      code: 'ORDER_NOT_DELIVERED',
      reason: 'Only delivered orders with a recorded delivery date are eligible for a return refund.',
      requestedPaise: requestedAmount ? toPaise(requestedAmount) : 0,
      remainingPaise,
      requiresHumanReview: false,
      policySnapshot: buildSnapshot()
    };
  }

  const daysSinceDelivery = calculateDaysSinceDelivery(order.deliveryDate, now);
  if (daysSinceDelivery > windowDays) {
    return {
      eligible: false,
      code: 'RETURN_WINDOW_EXPIRED',
      reason: `This order was delivered ${daysSinceDelivery} days ago, which is outside the ${windowDays}-day sample return window.`,
      requestedPaise: requestedAmount ? toPaise(requestedAmount) : 0,
      remainingPaise,
      requiresHumanReview: false,
      policySnapshot: buildSnapshot({ daysSinceDelivery })
    };
  }

  if (remainingPaise <= 0) {
    return {
      eligible: false,
      code: 'NO_REFUNDABLE_BALANCE',
      reason: 'This order has no remaining refundable balance (a full refund has already been processed or is pending review).',
      requestedPaise: requestedAmount ? toPaise(requestedAmount) : 0,
      remainingPaise: 0,
      requiresHumanReview: false,
      policySnapshot: buildSnapshot({ daysSinceDelivery })
    };
  }

  const targetPaise = requestedAmount !== null && requestedAmount !== undefined
    ? toPaise(requestedAmount)
    : remainingPaise;

  if (targetPaise <= 0) {
    return {
      eligible: false,
      code: 'INVALID_AMOUNT',
      reason: 'Refund amount must be greater than ₹0.00.',
      requestedPaise: targetPaise,
      remainingPaise,
      requiresHumanReview: false,
      policySnapshot: buildSnapshot({ daysSinceDelivery })
    };
  }

  if (targetPaise > remainingPaise) {
    return {
      eligible: false,
      code: 'AMOUNT_EXCEEDS_BALANCE',
      reason: `Requested amount (₹${fromPaise(targetPaise)}) exceeds the remaining refundable balance of ₹${fromPaise(remainingPaise)}.`,
      requestedPaise: targetPaise,
      remainingPaise,
      requiresHumanReview: false,
      policySnapshot: buildSnapshot({ daysSinceDelivery })
    };
  }

  const requiresHumanReview = targetPaise > thresholdPaise;

  return {
    eligible: true,
    code: requiresHumanReview ? 'REQUIRES_HUMAN_REVIEW' : 'ELIGIBLE',
    reason: requiresHumanReview
      ? `Eligible within the ${windowDays}-day sample return window. Because ₹${fromPaise(targetPaise)} exceeds ₹${fromPaise(thresholdPaise)}, staff review is required before payout.`
      : `Eligible within the ${windowDays}-day sample return window for automated simulated refund after confirmation.`,
    requestedPaise: targetPaise,
    remainingPaise,
    requiresHumanReview,
    policySnapshot: buildSnapshot({
      daysSinceDelivery,
      requestedAmountInr: fromPaise(targetPaise),
      requiresHumanReview
    })
  };
}
