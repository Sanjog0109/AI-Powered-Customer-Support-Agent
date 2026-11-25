import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardList, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../../lib/apiClient.js';
import { formatDateTime } from '../../lib/formatters.js';
import { PriorityBadge, StatusBadge } from '../../components/Badges.jsx';
import { ErrorState, PageHeader, SkeletonBlock } from '../../components/FeedbackStates.jsx';

export function StaffOverviewPage() {
  const [ticketData, setTicketData] = useState(null);
  const [escalations, setEscalations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [tktRes, escRes] = await Promise.all([
        apiRequest('/staff/tickets?limit=5'),
        apiRequest('/staff/escalations?limit=5')
      ]);
      setTicketData(tktRes);
      setEscalations(escRes.items || []);
    } catch (err) {
      setError(err.message || 'Could not load staff overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  return (
    <>
      <PageHeader
        title="Support operations overview"
        subtitle="Queue metrics and active escalations from the CommerceCare backend."
        actions={
          <>
            <Link to="/staff/tickets" className="btn btn-secondary">
              <ClipboardList size={16} aria-hidden="true" />
              <span>Ticket queue</span>
            </Link>
            <Link to="/staff/escalations" className="btn btn-primary">
              <ShieldCheck size={16} aria-hidden="true" />
              <span>Escalation queue</span>
            </Link>
          </>
        }
      />

      {loading && <SkeletonBlock rows={5} />}
      {!loading && error && <ErrorState message={error} onRetry={loadOverview} />}

      {!loading && !error && ticketData && (
        <>
          <section className="stats-grid" aria-label="Operational metrics">
            <div className="stat-cell">
              <div className="stat-cell-head">
                <span className="stat-label">Open tickets</span>
                <span className="stat-folio">01</span>
              </div>
              <strong className="stat-value">{ticketData.metrics.openTickets}</strong>
            </div>
            <div className="stat-cell">
              <div className="stat-cell-head">
                <span className="stat-label">High priority</span>
                <span className="stat-folio">02</span>
              </div>
              <strong className="stat-value">{ticketData.metrics.highPriorityTickets}</strong>
            </div>
            <div className="stat-cell">
              <div className="stat-cell-head">
                <span className="stat-label">Active escalations</span>
                <span className="stat-folio">03</span>
              </div>
              <strong className="stat-value">{ticketData.metrics.openEscalations}</strong>
            </div>
            <div className="stat-cell">
              <div className="stat-cell-head">
                <span className="stat-label">Pending refund reviews</span>
                <span className="stat-folio">04</span>
              </div>
              <strong className="stat-value">{ticketData.metrics.pendingRefundReviews}</strong>
            </div>
          </section>

          <div className="two-col-grid">
            <section className="swiss-panel">
              <div className="panel-head">
                <h2 className="panel-title">Latest tickets</h2>
                <Link to="/staff/tickets" style={{ fontSize: '0.86rem', fontWeight: 500 }}>Open queue</Link>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {ticketData.items.map((t) => (
                  <Link key={t.id} to={`/staff/tickets/${t.id}`} className="swiss-row-link">
                    <div style={{ minWidth: 0 }}>
                      <strong className="tabular-nums">{t.ticketNumber}</strong> — {t.subject}
                      <span className="tabular-nums" style={{ display: 'block', fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
                        {t.customer?.name} · {formatDateTime(t.updatedAt)}
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <PriorityBadge priority={t.priority} />
                      <StatusBadge status={t.status} />
                    </div>
                  </Link>
                ))}
              </div>
            </section>

            <section className="swiss-panel">
              <div className="panel-head">
                <h2 className="panel-title">Escalations awaiting decision</h2>
                <Link to="/staff/escalations" style={{ fontSize: '0.86rem', fontWeight: 500 }}>Review queue</Link>
              </div>
              {escalations.length === 0 ? (
                <p style={{ color: 'var(--ink-muted)', fontSize: '0.9rem' }}>No escalations found.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {escalations.map((esc) => (
                    <Link key={esc.id} to={`/staff/escalations/${esc.id}`} className="swiss-row-link">
                      <div style={{ minWidth: 0 }}>
                        <strong className="tabular-nums">{esc.ticket?.ticketNumber || 'Escalation'}</strong>
                        <span style={{ display: 'block', fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
                          {esc.summary.slice(0, 90)}
                        </span>
                      </div>
                      <StatusBadge status={esc.status} />
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </>
  );
}
