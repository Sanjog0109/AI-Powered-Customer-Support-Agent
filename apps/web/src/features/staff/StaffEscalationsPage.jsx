import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../../lib/apiClient.js';
import { formatCurrency, formatDateTime } from '../../lib/formatters.js';
import { PriorityBadge, StatusBadge } from '../../components/Badges.jsx';
import { EmptyState, ErrorState, PageHeader, SkeletonBlock } from '../../components/FeedbackStates.jsx';

export function StaffEscalationsPage() {
  const [escalations, setEscalations] = useState([]);
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadEscalations = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ limit: '20' });
      if (status) params.set('status', status);
      if (priority) params.set('priority', priority);
      const data = await apiRequest(`/staff/escalations?${params.toString()}`);
      setEscalations(data.items || []);
    } catch (err) {
      setError(err.message || 'Could not load escalation queue.');
    } finally {
      setLoading(false);
    }
  }, [status, priority]);

  useEffect(() => {
    loadEscalations();
  }, [loadEscalations]);

  return (
    <>
      <PageHeader
        title="Escalation & refund review queue"
        subtitle="Review high-value refunds (> ₹5,000) and human-escalated support cases."
      />

      <section className="swiss-panel" style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
        <div className="form-field" style={{ minWidth: 200 }}>
          <label className="form-label" htmlFor="esc-status">Status</label>
          <select id="esc-status" className="form-select" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            <option value="OPEN">Open</option>
            <option value="IN_REVIEW">In Review</option>
            <option value="WAITING_FOR_CUSTOMER">Waiting For Customer</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
          </select>
        </div>

        <div className="form-field" style={{ minWidth: 200 }}>
          <label className="form-label" htmlFor="esc-priority">Priority</label>
          <select id="esc-priority" className="form-select" value={priority} onChange={(e) => setPriority(e.target.value)}>
            <option value="">All priorities</option>
            <option value="LOW">Low</option>
            <option value="MEDIUM">Medium</option>
            <option value="HIGH">High</option>
            <option value="URGENT">Urgent</option>
          </select>
        </div>
      </section>

      {loading && <SkeletonBlock rows={4} />}
      {!loading && error && <ErrorState message={error} onRetry={loadEscalations} />}
      {!loading && !error && escalations.length === 0 && (
        <EmptyState title="No escalations match these filters" description="Pending reviews and escalated tickets appear here." />
      )}

      {!loading && !error && escalations.length > 0 && (
        <div className="swiss-panel data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Ticket</th>
                <th>Summary</th>
                <th>Refund amount</th>
                <th>Priority</th>
                <th>Status</th>
                <th>Created</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {escalations.map((esc) => (
                <tr key={esc.id}>
                  <td data-label="Ticket">
                    <strong className="tabular-nums">{esc.ticket?.ticketNumber || 'Ticket'}</strong>
                    <span style={{ display: 'block', fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
                      {esc.ticket?.customer?.name}
                    </span>
                  </td>
                  <td data-label="Summary">{esc.summary}</td>
                  <td data-label="Amount" className="tabular-nums">
                    {esc.refund ? formatCurrency(esc.refund.amount, esc.refund.currency) : 'N/A'}
                  </td>
                  <td data-label="Priority"><PriorityBadge priority={esc.priority} /></td>
                  <td data-label="Status"><StatusBadge status={esc.status} /></td>
                  <td data-label="Created" className="tabular-nums">{formatDateTime(esc.createdAt)}</td>
                  <td data-label="Action">
                    <Link to={`/staff/escalations/${esc.id}`} className="btn btn-primary btn-sm">
                      Review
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
