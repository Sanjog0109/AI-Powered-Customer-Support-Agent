import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../../lib/apiClient.js';
import { formatCurrency, formatDateTime } from '../../lib/formatters.js';
import { StatusBadge } from '../../components/Badges.jsx';
import { EmptyState, ErrorState, PageHeader, SkeletonBlock } from '../../components/FeedbackStates.jsx';

export function RefundsPage() {
  const [refunds, setRefunds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadRefunds = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest('/refunds');
      setRefunds(data.items || []);
    } catch (err) {
      setError(err.message || 'Could not load refund requests.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRefunds();
  }, [loadRefunds]);

  return (
    <>
      <PageHeader
        title="Refunds"
        subtitle="Track simulated refund requests and high-value staff review status."
      />

      {loading && <SkeletonBlock rows={4} />}
      {!loading && error && <ErrorState message={error} onRetry={loadRefunds} />}
      {!loading && !error && refunds.length === 0 && (
        <EmptyState
          title="No refund requests"
          description="Refund quotes confirmed inside a support ticket appear here."
          action={<Link to="/app/tickets" className="btn btn-primary btn-sm">View tickets</Link>}
        />
      )}

      {!loading && !error && refunds.length > 0 && (
        <div className="swiss-panel data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Order</th>
                <th>Amount</th>
                <th>Status</th>
                <th>Provider ref</th>
                <th>Requested</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {refunds.map((r) => (
                <tr key={r.id}>
                  <td data-label="Order"><strong className="tabular-nums">{r.orderNumber || r.orderId.slice(0, 8)}</strong></td>
                  <td data-label="Amount" className="tabular-nums">{formatCurrency(r.amount, r.currency)}</td>
                  <td data-label="Status"><StatusBadge status={r.status} /></td>
                  <td data-label="Provider ref" className="tabular-nums">{r.providerReference || 'Pending'}</td>
                  <td data-label="Requested" className="tabular-nums">{formatDateTime(r.requestedAt)}</td>
                  <td data-label="Action">
                    <Link to={`/app/refunds/${r.id}`} className="btn btn-secondary btn-sm">
                      View timeline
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
