import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, HelpCircle, XCircle } from 'lucide-react';
import { apiRequest } from '../../lib/apiClient.js';
import { formatCurrency, formatDateOnly, formatDateTime, humanizeEnum } from '../../lib/formatters.js';
import { PriorityBadge, StatusBadge } from '../../components/Badges.jsx';
import { DecisionDialog } from '../../components/DecisionDialog.jsx';
import { ErrorState, PageHeader, SkeletonBlock } from '../../components/FeedbackStates.jsx';

export function StaffEscalationDetailPage() {
  const { escalationId } = useParams();
  const [escalation, setEscalation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dialogMode, setDialogMode] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState('');

  const loadEscalation = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest(`/staff/escalations/${escalationId}`);
      setEscalation(data.escalation);
    } catch (err) {
      setError(err.message || 'Could not load escalation detail.');
    } finally {
      setLoading(false);
    }
  }, [escalationId]);

  useEffect(() => {
    loadEscalation();
  }, [loadEscalation]);

  async function submitDecision(note) {
    setSubmitting(true);
    setActionError('');
    try {
      await apiRequest(`/staff/escalations/${escalationId}/decision`, {
        method: 'POST',
        body: {
          decision: dialogMode,
          note
        }
      });
      setDialogMode(null);
      await loadEscalation();
    } catch (err) {
      setActionError(err.message || 'Decision could not be recorded.');
      setDialogMode(null);
    } finally {
      setSubmitting(false);
    }
  }

  const isTerminal = escalation && ['APPROVED', 'REJECTED', 'RESOLVED'].includes(escalation.status);

  return (
    <>
      <div>
        <Link to="/staff/escalations" className="back-link">
          <ArrowLeft size={15} aria-hidden="true" />
          <span>Back to escalation queue</span>
        </Link>
        {escalation && (
          <PageHeader
            title={`Review: ${escalation.ticket?.ticketNumber || escalation.id.slice(0, 8)}`}
            subtitle={escalation.summary}
            actions={
              <div style={{ display: 'flex', gap: 8 }}>
                <PriorityBadge priority={escalation.priority} />
                <StatusBadge status={escalation.status} />
              </div>
            }
          />
        )}
      </div>

      {loading && <SkeletonBlock rows={5} />}
      {!loading && error && <ErrorState message={error} onRetry={loadEscalation} />}

      {!loading && !error && escalation && (
        <>
          {actionError && <ErrorState message={actionError} />}

          <div className="two-col-grid">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              {escalation.refund && (
                <section className="swiss-panel">
                  <div className="panel-head">
                    <h2 className="panel-title">Linked refund request</h2>
                    <StatusBadge status={escalation.refund.status} />
                  </div>
                  <dl className="kv-grid">
                    <dt>Requested amount</dt>
                    <dd>{formatCurrency(escalation.refund.amount, escalation.refund.currency)}</dd>
                    <dt>Reason</dt>
                    <dd style={{ fontWeight: 500, textAlign: 'right' }}>{escalation.refund.reason}</dd>
                    <dt>Provider reference</dt>
                    <dd>{escalation.refund.providerReference || 'Not executed yet'}</dd>
                  </dl>

                  {escalation.refund.policySnapshot && (
                    <div className="swiss-panel-accent" style={{ marginTop: 16, padding: 14 }}>
                      <strong style={{ display: 'block', fontSize: '0.88rem', marginBottom: 4 }}>Policy evidence snapshot</strong>
                      <p className="tabular-nums" style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
                        Policy version: {escalation.refund.policySnapshot.policyVersion} · Window: {escalation.refund.policySnapshot.returnWindowDays} days · Threshold: ₹{escalation.refund.policySnapshot.thresholdInr} · Remaining before request: ₹{escalation.refund.policySnapshot.remainingBeforeRequestInr || escalation.refund.policySnapshot.remainingBeforeRequest}
                      </p>
                      {Array.isArray(escalation.refund.policySnapshot.sourceSections) && (
                        <p style={{ fontSize: '0.8rem', color: 'var(--ink-muted)', marginTop: 4 }}>
                          Sections: {escalation.refund.policySnapshot.sourceSections.join(', ')}
                        </p>
                      )}
                    </div>
                  )}
                </section>
              )}

              <section className="swiss-panel">
                <div className="panel-head">
                  <h2 className="panel-title">Conversation context</h2>
                  <span className="stat-folio tabular-nums">{String((escalation.messages || []).length).padStart(2, '0')}</span>
                </div>
                <div className="chat-thread">
                  {(escalation.messages || []).map((m) => (
                    <article
                      key={m.id}
                      className={`bubble ${
                        m.senderType === 'CUSTOMER'
                          ? 'bubble-customer'
                          : m.senderType === 'SUPPORT'
                            ? 'bubble-support'
                            : m.senderType === 'SYSTEM'
                              ? 'bubble-system'
                              : 'bubble-ai'
                      }`}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', color: 'var(--ink-muted)' }}>
                        <strong style={{ color: 'var(--ink-primary)' }}>{m.senderType}</strong>
                        <time className="tabular-nums">{formatDateTime(m.createdAt)}</time>
                      </div>
                      <p style={{ whiteSpace: 'pre-wrap' }}>{m.content}</p>
                    </article>
                  ))}
                </div>
              </section>
            </div>

            <aside style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              <section className="swiss-panel">
                <div className="panel-head" style={{ marginBottom: 14 }}>
                  <h2 className="panel-title">Staff decision</h2>
                </div>
                {isTerminal ? (
                  <div className="swiss-panel-muted" style={{ padding: 14 }}>
                    <p style={{ fontSize: '0.9rem' }}>
                      <strong>Decision:</strong> {humanizeEnum(escalation.decision || escalation.status)}
                    </p>
                    {escalation.internalNote && (
                      <p style={{ marginTop: 6, fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>
                        <strong>Note:</strong> {escalation.internalNote}
                      </p>
                    )}
                    <p className="tabular-nums" style={{ marginTop: 6, fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
                      Resolved {formatDateTime(escalation.resolvedAt)}
                    </p>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <p style={{ fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>
                      Approving runs server-side policy and balance revalidation before invoking the simulated refund provider.
                    </p>
                    <button type="button" className="btn btn-success" onClick={() => setDialogMode('APPROVE')}>
                      <CheckCircle2 size={15} aria-hidden="true" />
                      <span>Approve</span>
                    </button>
                    <button type="button" className="btn btn-secondary" onClick={() => setDialogMode('REQUEST_INFORMATION')}>
                      <HelpCircle size={15} aria-hidden="true" />
                      <span>Request information</span>
                    </button>
                    <button type="button" className="btn btn-danger" onClick={() => setDialogMode('REJECT')}>
                      <XCircle size={15} aria-hidden="true" />
                      <span>Reject</span>
                    </button>
                  </div>
                )}
              </section>

              {escalation.ticket?.order && (
                <section className="swiss-panel">
                  <div className="panel-head" style={{ marginBottom: 12 }}>
                    <h2 className="panel-title">Order details</h2>
                  </div>
                  <p><strong className="tabular-nums">{escalation.ticket.order.orderNumber}</strong></p>
                  <p className="tabular-nums" style={{ fontSize: '0.84rem', color: 'var(--ink-muted)', marginTop: 4 }}>
                    Status: {humanizeEnum(escalation.ticket.order.status)} · Delivered {formatDateOnly(escalation.ticket.order.deliveryDate)}
                  </p>
                  <p className="tabular-nums" style={{ fontSize: '0.9rem', fontWeight: 600, marginTop: 8 }}>
                    Total: {formatCurrency(escalation.ticket.order.totalAmount, escalation.ticket.order.currency)}
                  </p>
                </section>
              )}

              {escalation.ticket && (
                <Link to={`/staff/tickets/${escalation.ticket.id}`} className="btn btn-secondary">
                  Open full ticket detail
                </Link>
              )}
            </aside>
          </div>

          <DecisionDialog
            open={Boolean(dialogMode)}
            title={
              dialogMode === 'APPROVE'
                ? 'Confirm approval'
                : dialogMode === 'REJECT'
                  ? 'Confirm rejection'
                  : 'Request more information'
            }
            description={
              dialogMode === 'APPROVE'
                ? 'The backend will revalidate order eligibility and process the simulated refund once.'
                : dialogMode === 'REJECT'
                  ? 'The refund/escalation will be marked rejected and no simulated refund will occur.'
                  : 'The customer will be notified to provide additional details.'
            }
            confirmLabel={
              dialogMode === 'APPROVE'
                ? 'Approve'
                : dialogMode === 'REJECT'
                  ? 'Reject'
                  : 'Request information'
            }
            confirmTone={dialogMode === 'REJECT' ? 'danger' : 'primary'}
            submitting={submitting}
            onClose={() => setDialogMode(null)}
            onConfirm={submitDecision}
          />
        </>
      )}
    </>
  );
}
