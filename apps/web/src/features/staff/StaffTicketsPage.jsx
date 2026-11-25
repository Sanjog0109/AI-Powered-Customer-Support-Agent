import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import { apiRequest } from '../../lib/apiClient.js';
import { formatDateTime, humanizeEnum } from '../../lib/formatters.js';
import { PriorityBadge, StatusBadge } from '../../components/Badges.jsx';
import { EmptyState, ErrorState, PageHeader, SkeletonBlock } from '../../components/FeedbackStates.jsx';

export function StaffTicketsPage() {
  const [tickets, setTickets] = useState([]);
  const [staffMembers, setStaffMembers] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('');
  const [category, setCategory] = useState('');
  const [assignedTo, setAssignedTo] = useState('');
  const [page, setPage] = useState(1);

  const loadTickets = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(page), limit: '15' });
      if (q.trim()) params.set('q', q.trim());
      if (status) params.set('status', status);
      if (priority) params.set('priority', priority);
      if (category) params.set('category', category);
      if (assignedTo) params.set('assignedTo', assignedTo);

      const data = await apiRequest(`/staff/tickets?${params.toString()}`);
      setTickets(data.items || []);
      setStaffMembers(data.staffMembers || []);
      setPagination(data.pagination || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      setError(err.message || 'Could not load ticket queue.');
    } finally {
      setLoading(false);
    }
  }, [q, status, priority, category, assignedTo, page]);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  function resetFilters() {
    setQ('');
    setStatus('');
    setPriority('');
    setCategory('');
    setAssignedTo('');
    setPage(1);
  }

  return (
    <>
      <PageHeader
        title="Staff ticket queue"
        subtitle="Search, filter, assign, and inspect customer support conversations."
      />

      <section className="swiss-panel" aria-label="Ticket filters">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
          <div className="form-field">
            <label className="form-label" htmlFor="staff-q">Search</label>
            <input
              id="staff-q"
              type="search"
              className="form-input"
              placeholder="Ticket #, subject, name"
              value={q}
              onChange={(e) => { setQ(e.target.value); setPage(1); }}
            />
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="staff-status">Status</label>
            <select id="staff-status" className="form-select" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
              <option value="">All statuses</option>
              <option value="OPEN">Open</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="WAITING_FOR_CUSTOMER">Waiting For Customer</option>
              <option value="ESCALATED">Escalated</option>
              <option value="RESOLVED">Resolved</option>
              <option value="CLOSED">Closed</option>
            </select>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="staff-priority">Priority</label>
            <select id="staff-priority" className="form-select" value={priority} onChange={(e) => { setPriority(e.target.value); setPage(1); }}>
              <option value="">All priorities</option>
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="URGENT">Urgent</option>
            </select>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="staff-category">Category</label>
            <select id="staff-category" className="form-select" value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }}>
              <option value="">All categories</option>
              <option value="RETURN_REFUND">Return &amp; Refund</option>
              <option value="ORDER_STATUS">Order Status</option>
              <option value="DELIVERY">Delivery</option>
              <option value="PRODUCT">Product</option>
              <option value="PAYMENT">Payment</option>
              <option value="ACCOUNT">Account</option>
              <option value="OTHER">Other</option>
            </select>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="staff-assignee">Assignee</label>
            <select id="staff-assignee" className="form-select" value={assignedTo} onChange={(e) => { setAssignedTo(e.target.value); setPage(1); }}>
              <option value="">Anyone</option>
              <option value="unassigned">Unassigned</option>
              {staffMembers.map((m) => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {loading && <SkeletonBlock rows={5} />}
      {!loading && error && <ErrorState message={error} onRetry={loadTickets} />}

      {!loading && !error && tickets.length === 0 && (
        <EmptyState
          title="No matching tickets"
          description="Try adjusting your search or filter criteria."
          action={
            <button type="button" className="btn btn-secondary btn-sm" onClick={resetFilters}>
              <Search size={14} aria-hidden="true" />
              <span>Clear filters</span>
            </button>
          }
        />
      )}

      {!loading && !error && tickets.length > 0 && (
        <div className="swiss-panel data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Ticket</th>
                <th>Customer</th>
                <th>Category</th>
                <th>Priority</th>
                <th>Status</th>
                <th>Assignee</th>
                <th>Updated</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {tickets.map((t) => (
                <tr key={t.id}>
                  <td data-label="Ticket">
                    <strong className="tabular-nums">{t.ticketNumber}</strong>
                    <span style={{ display: 'block', fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
                      {t.subject}
                    </span>
                  </td>
                  <td data-label="Customer">{t.customer?.name || 'Customer'}</td>
                  <td data-label="Category">{humanizeEnum(t.category)}</td>
                  <td data-label="Priority"><PriorityBadge priority={t.priority} /></td>
                  <td data-label="Status"><StatusBadge status={t.status} /></td>
                  <td data-label="Assignee">{t.assignedTo?.name || 'Unassigned'}</td>
                  <td data-label="Updated" className="tabular-nums">{formatDateTime(t.updatedAt)}</td>
                  <td data-label="Action">
                    <Link to={`/staff/tickets/${t.id}`} className="btn btn-secondary btn-sm">
                      Inspect
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {pagination.totalPages > 1 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 16px', borderTop: '1px solid var(--border-hairline)' }}>
              <span className="tabular-nums" style={{ fontSize: '0.84rem', color: 'var(--ink-muted)' }}>
                Page {pagination.page} of {pagination.totalPages} ({pagination.total} tickets)
              </span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  Previous
                </button>
                <button type="button" className="btn btn-ghost btn-sm" disabled={page >= pagination.totalPages} onClick={() => setPage((p) => p + 1)}>
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
