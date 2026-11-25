import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { apiRequest } from '../../lib/apiClient.js';
import { formatCurrency, formatDateTime, humanizeEnum } from '../../lib/formatters.js';
import { StatusBadge } from '../../components/Badges.jsx';
import { CaseTimelineRail } from '../../components/CaseTimelineRail.jsx';
import { ErrorState, PageHeader, SkeletonBlock } from '../../components/FeedbackStates.jsx';

export function RefundDetailPage() {
  const { refundId } = useParams();
  const [refund, setRefund] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadRefund = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest(`/refunds/${refundId}`);
      setRefund(data.refund);
    } catch (err) {
      setError(err.message || 'Could not load refund details.');
    } finally {
      setLoading(false);
    }
  }, [refundId]);

  useEffect(() => {
    loadRefund();
  }, [loadRefund]);

  const timelineEvents = useMemo(() => {
    if (!refund) return [];
    const items = [
      {
        id: 'requested',
        title: `Refund requested (${formatCurrency(refund.amount, refund.currency)})`,
        detail: refund.reason,
        timestamp: refund.requestedAt,
        tone: 'normal'
      }
    ];
    if (refund.escalation) {
      items.push({
        id: 'escalation',
        title: `Staff review (${humanizeEnum(refund.escalation.status)})`,
        detail: 'High-value threshold (> ₹5,000) human review',
        timestamp: refund.escalation.createdAt,
        tone: 'warn'
      });
    }
    if (refund.reviewedAt) {
      items.push({
        id: 'reviewed',
        title: 'Reviewer decision recorded',
        detail: refund.decisionReason || 'Decision saved by support staff',
        timestamp: refund.reviewedAt,
        tone: refund.status === 'REJECTED' ? 'alert' : 'normal'
      });
    }
    if (refund.processedAt || refund.status === 'FAILED' || refund.status === 'REJECTED_BY_POLICY') {
      items.push({
        id: 'outcome',
        title: `Final status: ${humanizeEnum(refund.status)}`,
        detail: refund.providerReference
          ? `Simulated provider reference: ${refund.providerReference}`
          : refund.decisionReason || 'No payout executed',
        timestamp: refund.processedAt || refund.updatedAt,
        tone: refund.status === 'PROCESSED' ? 'normal' : 'alert'
      });
    }
    return items;
  }, [refund]);

  return (
    <>
      <div>
        <Link to="/app/refunds" className="back-link">
          <ArrowLeft size={15} aria-hidden="true" />
          <span>Back to refunds</span>
        </Link>
        {refund && (
          <PageHeader
            title={`Refund ${formatCurrency(refund.amount, refund.currency)}`}
            subtitle={`Order ${refund.orderNumber || refund.orderId}`}
            actions={<StatusBadge status={refund.status} />}
          />
        )}
      </div>

      {loading && <SkeletonBlock rows={4} />}
      {!loading && error && <ErrorState message={error} onRetry={loadRefund} />}

      {!loading && !error && refund && (
        <div className="two-col-grid">
          <CaseTimelineRail title="Refund status timeline" events={timelineEvents} />

          <aside className="swiss-panel" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="panel-head" style={{ marginBottom: 0 }}>
              <h2 className="panel-title">Refund details</h2>
            </div>
            <dl className="kv-grid">
              <dt>Order</dt>
              <dd>{refund.orderNumber}</dd>
              <dt>Amount</dt>
              <dd>{formatCurrency(refund.amount, refund.currency)}</dd>
              <dt>Provider ref</dt>
              <dd>{refund.providerReference || 'Not issued'}</dd>
              <dt>Requested</dt>
              <dd>{formatDateTime(refund.requestedAt)}</dd>
            </dl>
            {refund.decisionReason && (
              <div className="swiss-panel-muted" style={{ padding: 12, fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>
                <strong>Note:</strong> {refund.decisionReason}
              </div>
            )}
            {refund.ticketId && (
              <Link to={`/app/tickets/${refund.ticketId}`} className="btn btn-secondary">
                Open linked ticket
              </Link>
            )}
          </aside>
        </div>
      )}
    </>
  );
}
