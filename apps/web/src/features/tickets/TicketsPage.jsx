import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageSquarePlus } from 'lucide-react';
import { apiRequest } from '../../lib/apiClient.js';
import { formatDateTime, humanizeEnum } from '../../lib/formatters.js';
import { PriorityBadge, StatusBadge } from '../../components/Badges.jsx';
import { EmptyState, ErrorState, PageHeader, SkeletonBlock } from '../../components/FeedbackStates.jsx';

export function TicketsPage() {
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadTickets = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest('/tickets');
      setTickets(data.items || []);
    } catch (err) {
      setError(err.message || 'Could not load support tickets.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  return (
    <>
      <PageHeader
        title="Support tickets"
        subtitle="Open conversations with the AI support assistant and care team."
        actions={
          <Link to="/app/tickets/new" className="btn btn-primary">
            <MessageSquarePlus size={16} aria-hidden="true" />
            <span>Create ticket</span>
          </Link>
        }
      />

      {loading && <SkeletonBlock rows={4} />}
      {!loading && error && <ErrorState message={error} onRetry={loadTickets} />}
      {!loading && !error && tickets.length === 0 && (
        <EmptyState
          title="No support tickets yet"
          description="Create a ticket to ask about order delivery, return policy, or a simulated refund."
          action={<Link to="/app/tickets/new" className="btn btn-primary btn-sm">Create ticket</Link>}
        />
      )}

      {!loading && !error && tickets.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {tickets.map((ticket) => (
            <Link key={ticket.id} to={`/app/tickets/${ticket.id}`} className="swiss-row-link">
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <span className="tabular-nums" style={{ fontSize: '0.8rem', color: 'var(--ink-muted)', fontWeight: 600 }}>
                    {ticket.ticketNumber}
                  </span>
                  <span style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
                    {humanizeEnum(ticket.category)}
                  </span>
                  {ticket.order && (
                    <span className="badge badge-neutral">
                      <span className="badge-dot" aria-hidden="true" />
                      <span className="tabular-nums">{ticket.order.orderNumber}</span>
                    </span>
                  )}
                </div>
                <strong style={{ fontSize: '1rem', display: 'block', marginTop: 4 }}>
                  {ticket.subject}
                </strong>
                <span className="tabular-nums" style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
                  Updated {formatDateTime(ticket.updatedAt)}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <PriorityBadge priority={ticket.priority} />
                <StatusBadge status={ticket.status} />
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
