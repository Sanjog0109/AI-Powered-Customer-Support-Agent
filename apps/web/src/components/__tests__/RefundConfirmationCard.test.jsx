import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RefundConfirmationCard } from '../RefundConfirmationCard.jsx';

describe('RefundConfirmationCard', () => {
  it('requires explicit click to confirm and preserves the same Idempotency-Key on retry', async () => {
    const onConfirm = vi
      .fn()
      .mockRejectedValueOnce(new Error('Temporary timeout'))
      .mockResolvedValueOnce({
        refund: { status: 'PROCESSED', providerReference: 'SIM-REF-1234' }
      });

    render(
      <RefundConfirmationCard
        action={{
          quoteId: 'quote-abc',
          orderId: 'ord-1',
          orderNumber: 'ORD-2026-1001',
          amount: '1500.00',
          remainingRefundableAmount: '3200.00',
          currency: 'INR',
          reason: 'Damaged spout',
          requiresHumanReview: false,
          policySummary: 'Eligible within 30 days'
        }}
        onConfirm={onConfirm}
      />
    );

    expect(onConfirm).not.toHaveBeenCalled();

    const button = screen.getByRole('button', { name: /confirm refund request/i });
    fireEvent.click(button);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Temporary timeout');
    });

    fireEvent.click(screen.getByRole('button', { name: /confirm refund request/i }));

    await waitFor(() => {
      expect(screen.getByText(/SIM-REF-1234/)).toBeInTheDocument();
    });

    expect(onConfirm).toHaveBeenCalledTimes(2);
    expect(onConfirm.mock.calls[0][0].idempotencyKey).toBe(onConfirm.mock.calls[1][0].idempotencyKey);
  });
});
