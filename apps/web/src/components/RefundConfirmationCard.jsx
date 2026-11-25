import { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { formatCurrency } from '../lib/formatters.js';
import { StatusBadge } from './Badges.jsx';

/**
 * Renders a structured backend-prepared refund quote and requires an explicit
 * customer click to invoke POST /tickets/:ticketId/refunds with an Idempotency-Key.
 * Preserves the same idempotency key across safe retries of the same quote.
 */
export function RefundConfirmationCard({ action, onConfirm }) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submittedRefund, setSubmittedRefund] = useState(null);
  const [idempotencyKey] = useState(() => {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return `rfd-${action.quoteId || crypto.randomUUID()}`;
    }
    return `rfd-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  });

  async function handleConfirm() {
    setSubmitting(true);
    setError('');
    try {
      const result = await onConfirm({
        orderId: action.orderId,
        amount: Number(action.amount),
        reason: action.reason,
        quoteId: action.quoteId,
        idempotencyKey
      });
      setSubmittedRefund(result.refund);
    } catch (err) {
      setError(err.message || 'Could not confirm refund request.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="swiss-panel-muted"
      style={{
        marginTop: 8,
        borderLeft: '2px solid var(--accent-klein)',
        display: 'flex',
        flexDirection: 'column',
        gap: 12
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', paddingBottom: 10, borderBottom: '1px solid var(--border-hairline)' }}>
        <strong style={{ fontSize: '0.96rem' }}>
          Refund confirmation — {action.orderNumber}
        </strong>
        {submittedRefund ? (
          <StatusBadge status={submittedRefund.status} />
        ) : action.requiresHumanReview ? (
          <span className="badge badge-pending">
            <span className="badge-dot" aria-hidden="true" />
            <span>Requires staff review (&gt; ₹5,000)</span>
          </span>
        ) : (
          <span className="badge badge-success">
            <span className="badge-dot" aria-hidden="true" />
            <span>Ready for confirmation</span>
          </span>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12, fontSize: '0.88rem' }}>
        <div>
          <span style={{ color: 'var(--ink-muted)', display: 'block', fontSize: '0.76rem' }}>Requested amount</span>
          <strong className="tabular-nums" style={{ fontSize: '1.05rem' }}>
            {formatCurrency(action.amount, action.currency || 'INR')}
          </strong>
        </div>
        <div>
          <span style={{ color: 'var(--ink-muted)', display: 'block', fontSize: '0.76rem' }}>Remaining refundable</span>
          <strong className="tabular-nums" style={{ fontSize: '1.05rem' }}>
            {formatCurrency(action.remainingRefundableAmount, action.currency || 'INR')}
          </strong>
        </div>
      </div>

      <p style={{ fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>
        <strong>Reason:</strong> {action.reason}
      </p>

      {action.policySummary && (
        <p style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>{action.policySummary}</p>
      )}

      {error && (
        <div role="alert" className="form-error">
          {error}
        </div>
      )}

      {submittedRefund ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.88rem', color: 'var(--status-success-ink)' }}>
          <CheckCircle2 size={15} aria-hidden="true" />
          <span>
            {submittedRefund.status === 'PENDING_REVIEW'
              ? 'Submitted for human staff review. No payout was executed automatically.'
              : `Simulated refund processed (Ref: ${submittedRefund.providerReference || 'Pending'}).`}
          </span>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={submitting}
            onClick={handleConfirm}
          >
            {submitting ? 'Submitting...' : 'Confirm refund request'}
          </button>
          <span style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
            Simulated local refund only
          </span>
        </div>
      )}
    </div>
  );
}
