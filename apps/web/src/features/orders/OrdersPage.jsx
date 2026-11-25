import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../../lib/apiClient.js';
import { formatCurrency, formatDateOnly } from '../../lib/formatters.js';
import { StatusBadge } from '../../components/Badges.jsx';
import { EmptyState, ErrorState, PageHeader, SkeletonBlock } from '../../components/FeedbackStates.jsx';

export function OrdersPage() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest('/orders');
      setOrders(data.items || []);
    } catch (err) {
      setError(err.message || 'Could not load orders.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  return (
    <>
      <PageHeader
        title="Orders"
        subtitle="Sample demonstration orders belonging to your signed-in account."
      />

      {loading && <SkeletonBlock rows={4} />}
      {!loading && error && <ErrorState message={error} onRetry={loadOrders} />}
      {!loading && !error && orders.length === 0 && (
        <EmptyState title="No orders found" description="There are no orders on this account yet." />
      )}

      {!loading && !error && orders.length > 0 && (
        <div className="swiss-panel data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Order number</th>
                <th>Status</th>
                <th>Delivery date</th>
                <th>Total</th>
                <th>Remaining refundable</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <tr key={order.id}>
                  <td data-label="Order number"><strong className="tabular-nums">{order.orderNumber}</strong></td>
                  <td data-label="Status"><StatusBadge status={order.status} /></td>
                  <td data-label="Delivery date" className="tabular-nums">{formatDateOnly(order.deliveryDate)}</td>
                  <td data-label="Total" className="tabular-nums">{formatCurrency(order.totalAmount, order.currency)}</td>
                  <td data-label="Remaining" className="tabular-nums">{formatCurrency(order.remainingRefundableAmount, order.currency)}</td>
                  <td data-label="Action">
                    <Link to={`/app/orders/${order.id}`} className="btn btn-secondary btn-sm">
                      View order
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
