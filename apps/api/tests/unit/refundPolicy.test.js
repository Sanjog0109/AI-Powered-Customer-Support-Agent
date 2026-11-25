import { describe, expect, it } from 'vitest';
import {
  calculateDaysSinceDelivery,
  calculateRemainingRefundablePaise,
  evaluateRefundEligibility,
  isValidRefundTransition,
  isValidTicketTransition
} from '../../src/services/refundPolicy.js';
import { simulatedRefundProvider } from '../../src/refund/simulatedRefundProvider.js';

function makeDateDaysAgo(days, now = new Date('2026-06-30T12:00:00.000Z')) {
  const d = new Date(now);
  d.setUTCDate(d.getUTCDate() - days);
  return d;
}

describe('refundPolicy unit rules', () => {
  const now = new Date('2026-06-30T12:00:00.000Z');

  it('allows delivery exactly 30 days ago (inclusive boundary) and rejects 31 days ago', () => {
    const day30Order = {
      id: 'ord-1',
      status: 'DELIVERED',
      deliveryDate: makeDateDaysAgo(30, now),
      totalAmount: '2500.00'
    };
    const day31Order = {
      id: 'ord-2',
      status: 'DELIVERED',
      deliveryDate: makeDateDaysAgo(31, now),
      totalAmount: '2500.00'
    };

    expect(calculateDaysSinceDelivery(day30Order.deliveryDate, now)).toBe(30);
    expect(evaluateRefundEligibility({ order: day30Order, requestedAmount: 2500, now }).eligible).toBe(true);

    const expired = evaluateRefundEligibility({ order: day31Order, requestedAmount: 2500, now });
    expect(expired.eligible).toBe(false);
    expect(expired.code).toBe('RETURN_WINDOW_EXPIRED');
  });

  it('rejects non-delivered orders or missing deliveryDate', () => {
    const shipped = {
      id: 'ord-3',
      status: 'SHIPPED',
      deliveryDate: null,
      totalAmount: '1500.00'
    };
    const res = evaluateRefundEligibility({ order: shipped, requestedAmount: 1500, now });
    expect(res.eligible).toBe(false);
    expect(res.code).toBe('ORDER_NOT_DELIVERED');
  });

  it('enforces ₹5,000 threshold: 5000.00 auto-eligible, 5000.01 requires human review', () => {
    const order = {
      id: 'ord-4',
      status: 'DELIVERED',
      deliveryDate: makeDateDaysAgo(5, now),
      totalAmount: '8000.00'
    };

    const exact = evaluateRefundEligibility({ order, requestedAmount: 5000, now });
    expect(exact.eligible).toBe(true);
    expect(exact.requiresHumanReview).toBe(false);
    expect(exact.code).toBe('ELIGIBLE');

    const over = evaluateRefundEligibility({ order, requestedAmount: 5000.01, now });
    expect(over.eligible).toBe(true);
    expect(over.requiresHumanReview).toBe(true);
    expect(over.code).toBe('REQUIRES_HUMAN_REVIEW');
  });

  it('computes decimal-safe remaining balance and blocks over-refunding', () => {
    const existingRefunds = [
      { id: 'r1', amount: '1200.50', status: 'PROCESSED' },
      { id: 'r2', amount: '500.00', status: 'REJECTED' },
      { id: 'r3', amount: '300.25', status: 'PENDING_REVIEW' }
    ];
    const remainingPaise = calculateRemainingRefundablePaise('2000.00', existingRefunds);
    expect(remainingPaise).toBe(49925); // ₹499.25

    const order = {
      id: 'ord-5',
      status: 'DELIVERED',
      deliveryDate: makeDateDaysAgo(3, now),
      totalAmount: '2000.00'
    };
    const over = evaluateRefundEligibility({ order, existingRefunds, requestedAmount: 500, now });
    expect(over.eligible).toBe(false);
    expect(over.code).toBe('AMOUNT_EXCEEDS_BALANCE');
  });

  it('validates ticket and refund state transitions', () => {
    expect(isValidTicketTransition('OPEN', 'ESCALATED')).toBe(true);
    expect(isValidTicketTransition('CLOSED', 'OPEN')).toBe(false);
    expect(isValidRefundTransition('PENDING_REVIEW', 'PROCESSING')).toBe(true);
    expect(isValidRefundTransition('PROCESSED', 'PROCESSING')).toBe(false);
  });

  it('keeps simulatedRefundProvider idempotent by refundId', async () => {
    simulatedRefundProvider.resetForTests();
    const first = await simulatedRefundProvider.execute({ refundId: 'rfd-abc', amount: '1200.00', currency: 'INR' });
    const second = await simulatedRefundProvider.execute({ refundId: 'rfd-abc', amount: '1200.00', currency: 'INR' });
    expect(first.ok).toBe(true);
    expect(second.providerReference).toBe(first.providerReference);
  });
});
