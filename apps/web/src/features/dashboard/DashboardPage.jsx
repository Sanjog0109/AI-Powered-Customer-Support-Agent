import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageSquarePlus, Package, RotateCcw } from 'lucide-react';
import { useAuth } from '../../app/AuthContext.jsx';
import { apiRequest } from '../../lib/apiClient.js';
import { formatCurrency, formatDateOnly, formatDateTime } from '../../lib/formatters.js';
import { StatusBadge } from '../../components/Badges.jsx';
import { EmptyState, ErrorState, PageHeader, SkeletonBlock } from '../../components/FeedbackStates.jsx';

export function DashboardPage() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest('/dashboard');
      setData(res);
    } catch (err) {
      setError(err.message || 'Could not load dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const firstName = user?.name?.split(' ')[0] || 'there';

  return (
    <>
      <PageHeader
        title={`Welcome back, ${firstName}`}
        subtitle="Track your sample orders, support conversations, and simulated refund requests."
        actions={
          <Link to="/app/tickets/new" className="btn btn-primary">
            <MessageSquarePlus size={16} aria-hidden="true" />
            <span>Create a support ticket</span>
          </Link>
        }
      />

      {loading && <SkeletonBlock rows={5} />}
      {!loading && error && <ErrorState message={error} onRetry={loadDashboard} />}

      {!loading && !error && data && (
        <>
          <section className="stats-grid" aria-label="Account summary">
            <div className="stat-cell">
              <div className="stat-cell-head">
                <span className="stat-label">Your orders</span>
                <span className="stat-folio">01</span>
              </div>
              <strong className="stat-value">{data.summary.totalOrders}</strong>
            </div>
            <div className="stat-cell">
              <div className="stat-cell-head">
                <span className="stat-label">Open tickets</span>
                <span className="stat-folio">02</span>
              </div>
              <strong className="stat-value">{data.summary.openTickets}</strong>
            </div>
            <div className="stat-cell">
              <div className="stat-cell-head">
                <span className="stat-label">Pending refunds</span>
                <span className="stat-folio">03</span>
              </div>
              <strong className="stat-value">{data.summary.pendingRefunds}</strong>
            </div>
          </section>

          <div className="two-col-grid">
            <section className="swiss-panel">
              <div className="panel-head">
                <h2 className="panel-title">Recent orders</h2>
                <Link to="/app/orders" style={{ fontSize: '0.86rem', fontWeight: 500 }}>All orders</Link>
              </div>
              {data.recentOrders.length === 0 ? (
                <EmptyState title="No orders yet" description="Orders associated with your account will appear here." />
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {data.recentOrders.map((order) => (
                    <div
                      key={order.id}
                      className="swiss-panel-muted"
                      style={{ padding: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}
                    >
                      <div>
                        <strong className="tabular-nums" style={{ display: 'block', fontSize: '0.94rem' }}>
                          {order.orderNumber}
                        </strong>
                        <span className="tabular-nums" style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                          {formatCurrency(order.totalAmount, order.currency)} · {order.deliveryDate ? `Delivered ${formatDateOnly(order.deliveryDate)}` : 'In transit'}
                        </span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <StatusBadge status={order.status} />
                        <Link to={`/app/orders/${order.id}`} className="btn btn-secondary btn-sm">
                          <Package size={14} aria-hidden="true" />
                          <span>View order</span>
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="swiss-panel">
              <div className="panel-head">
                <h2 className="panel-title">Recent tickets</h2>
                <Link to="/app/tickets" style={{ fontSize: '0.86rem', fontWeight: 500 }}>All tickets</Link>
              </div>
              {data.recentTickets.length === 0 ? (
                <EmptyState
                  title="No support tickets"
                  description="Start a conversation whenever you need help with an order or refund."
                  action={<Link to="/app/tickets/new" className="btn btn-primary btn-sm">Create ticket</Link>}
                />
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {data.recentTickets.map((ticket) => (
                    <Link key={ticket.id} to={`/app/tickets/${ticket.id}`} className="swiss-row-link">
                      <div style={{ minWidth: 0 }}>
                        <strong style={{ display: 'block', fontSize: '0.94rem' }}>{ticket.subject}</strong>
                        <span className="tabular-nums" style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
                          {ticket.ticketNumber} · Updated {formatDateTime(ticket.updatedAt)}
                        </span>
                      </div>
                      <StatusBadge status={ticket.status} />
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </div>

          <section className="swiss-panel">
            <div className="panel-head">
              <h2 className="panel-title">Recent refund activity</h2>
              <Link to="/app/refunds" style={{ fontSize: '0.86rem', fontWeight: 500 }}>All refunds</Link>
            </div>
            {data.recentRefunds.length === 0 ? (
              <p style={{ color: 'var(--ink-muted)', fontSize: '0.9rem' }}>No refund requests have been submitted yet.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {data.recentRefunds.map((refund) => (
                  <Link key={refund.id} to={`/app/refunds/${refund.id}`} className="swiss-row-link">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <RotateCcw size={16} color="var(--ink-muted)" aria-hidden="true" />
                      <div>
                        <strong className="tabular-nums">{formatCurrency(refund.amount, refund.currency)}</strong>
                        <span className="tabular-nums" style={{ display: 'block', fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                          Order {refund.orderNumber} · Requested {formatDateTime(refund.requestedAt)}
                        </span>
                      </div>
                    </div>
                    <StatusBadge status={refund.status} />
                  </Link>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </>
  );
}
