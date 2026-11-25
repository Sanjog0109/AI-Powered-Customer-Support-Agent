import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, MessageSquarePlus } from 'lucide-react';
import { apiRequest } from '../../lib/apiClient.js';
import { formatCurrency, formatDateOnly, formatDateTime } from '../../lib/formatters.js';
import { StatusBadge } from '../../components/Badges.jsx';
import { ErrorState, PageHeader, SkeletonBlock } from '../../components/FeedbackStates.jsx';

export function OrderDetailPage() {
  const { orderId } = useParams();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadOrder = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest(`/orders/${orderId}`);
      setOrder(data.order);
    } catch (err) {
      setError(err.message || 'Order could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    loadOrder();
  }, [loadOrder]);

  return (
    <>
      <div>
        <Link to="/app/orders" className="back-link">
          <ArrowLeft size={15} aria-hidden="true" />
          <span>Back to orders</span>
        </Link>
        {order && (
          <PageHeader
            title={`Order ${order.orderNumber}`}
            subtitle={`Placed ${formatDateTime(order.createdAt)}`}
            actions={
              <Link to={`/app/tickets/new?orderId=${order.id}`} className="btn btn-primary">
                <MessageSquarePlus size={16} aria-hidden="true" />
                <span>Create ticket for order</span>
              </Link>
            }
          />
        )}
      </div>

      {loading && <SkeletonBlock rows={5} />}
      {!loading && error && <ErrorState message={error} onRetry={loadOrder} />}

      {!loading && !error && order && (
        <div className="two-col-grid">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <section className="swiss-panel">
              <div className="panel-head">
                <h2 className="panel-title">Items</h2>
                <StatusBadge status={order.status} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {order.items.map((item) => (
                  <div
                    key={item.id}
                    className="swiss-panel-muted"
                    style={{ padding: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}
                  >
                    <div>
                      <strong style={{ fontSize: '0.94rem' }}>{item.name}</strong>
                      <span className="tabular-nums" style={{ display: 'block', fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                        {item.category} · Qty {item.quantity} × {formatCurrency(item.unitPrice, order.currency)}
                      </span>
                    </div>
                    <strong className="tabular-nums">{formatCurrency(item.lineTotal, order.currency)}</strong>
                  </div>
                ))}
              </div>
            </section>

            <section className="swiss-panel">
              <div className="panel-head">
                <h2 className="panel-title">Linked tickets</h2>
                <span className="stat-folio tabular-nums">{String(order.tickets.length).padStart(2, '0')}</span>
              </div>
              {order.tickets.length === 0 ? (
                <p style={{ color: 'var(--ink-muted)', fontSize: '0.9rem' }}>No support tickets linked to this order.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {order.tickets.map((t) => (
                    <Link key={t.id} to={`/app/tickets/${t.id}`} className="swiss-row-link">
                      <span><strong>{t.ticketNumber}</strong> — {t.subject}</span>
                      <StatusBadge status={t.status} />
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </div>

          <aside style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <section className="swiss-panel">
              <div className="panel-head">
                <h2 className="panel-title">Summary</h2>
              </div>
              <dl className="kv-grid">
                <dt>Delivery date</dt>
                <dd>{formatDateOnly(order.deliveryDate)}</dd>
                <dt>Order total</dt>
                <dd>{formatCurrency(order.totalAmount, order.currency)}</dd>
                <dt>Remaining refundable</dt>
                <dd>{formatCurrency(order.remainingRefundableAmount, order.currency)}</dd>
              </dl>
            </section>

            <section className="swiss-panel">
              <div className="panel-head">
                <h2 className="panel-title">Refunds on this order</h2>
                <span className="stat-folio tabular-nums">{String(order.refunds.length).padStart(2, '0')}</span>
              </div>
              {order.refunds.length === 0 ? (
                <p style={{ color: 'var(--ink-muted)', fontSize: '0.9rem' }}>No refund requests recorded.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {order.refunds.map((r) => (
                    <Link key={r.id} to={`/app/refunds/${r.id}`} className="swiss-row-link">
                      <div>
                        <strong className="tabular-nums">{formatCurrency(r.amount, r.currency)}</strong>
                        <span style={{ display: 'block', fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
                          {r.providerReference || 'Awaiting processing'}
                        </span>
                      </div>
                      <StatusBadge status={r.status} />
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </aside>
        </div>
      )}
    </>
  );
}
