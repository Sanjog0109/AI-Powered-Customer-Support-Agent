import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Lock, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../../lib/apiClient.js';
import { formatCurrency, formatDateOnly, formatDateTime, humanizeEnum } from '../../lib/formatters.js';
import { PriorityBadge, StatusBadge } from '../../components/Badges.jsx';
import { CaseTimelineRail } from '../../components/CaseTimelineRail.jsx';
import { ErrorState, PageHeader, SkeletonBlock } from '../../components/FeedbackStates.jsx';

export function StaffTicketDetailPage() {
  const { ticketId } = useParams();
  const [ticket, setTicket] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('');
  const [assignedToId, setAssignedToId] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);
  const [metaMessage, setMetaMessage] = useState('');
  const [metaError, setMetaError] = useState('');

  const [noteBody, setNoteBody] = useState('');
  const [addingNote, setAddingNote] = useState(false);
  const [noteError, setNoteError] = useState('');

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest(`/staff/tickets/${ticketId}`);
      setTicket(data.ticket);
      setStatus(data.ticket.status);
      setPriority(data.ticket.priority);
      setAssignedToId(data.ticket.assignedTo?.id || '');
    } catch (err) {
      setError(err.message || 'Could not load ticket detail.');
    } finally {
      setLoading(false);
    }
  }, [ticketId]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  async function handleUpdateTicket(e) {
    e.preventDefault();
    setSavingMeta(true);
    setMetaMessage('');
    setMetaError('');
    try {
      const body = { priority, assignedToId: assignedToId || null };
      if (status !== ticket.status) {
        body.status = status;
      }
      await apiRequest(`/staff/tickets/${ticketId}`, {
        method: 'PATCH',
        body
      });
      setMetaMessage('Ticket updates saved.');
      await loadDetail();
    } catch (err) {
      setMetaError(err.message || 'Could not update ticket.');
    } finally {
      setSavingMeta(false);
    }
  }

  async function handleAddNote(e) {
    e.preventDefault();
    if (noteBody.trim().length < 2) {
      setNoteError('Internal note must be at least 2 characters.');
      return;
    }
    setAddingNote(true);
    setNoteError('');
    try {
      await apiRequest(`/staff/tickets/${ticketId}/notes`, {
        method: 'POST',
        body: { body: noteBody.trim() }
      });
      setNoteBody('');
      await loadDetail();
    } catch (err) {
      setNoteError(err.message || 'Could not save internal note.');
    } finally {
      setAddingNote(false);
    }
  }

  const timelineEvents = useMemo(() => {
    if (!ticket) return [];
    const events = [
      {
        id: 'created',
        title: `Ticket ${ticket.ticketNumber} created`,
        detail: `Customer: ${ticket.customer?.name}`,
        timestamp: ticket.createdAt,
        tone: 'normal'
      }
    ];
    for (const r of ticket.refunds || []) {
      events.push({
        id: `rfd-${r.id}`,
        title: `Refund ${humanizeEnum(r.status)} (${formatCurrency(r.amount, r.currency)})`,
        detail: r.providerReference || r.decisionReason || r.reason,
        timestamp: r.processedAt || r.reviewedAt || r.requestedAt,
        tone: r.status === 'PROCESSED' ? 'normal' : r.status === 'PENDING_REVIEW' ? 'warn' : 'alert'
      });
    }
    for (const esc of ticket.escalations || []) {
      events.push({
        id: `esc-${esc.id}`,
        title: `Escalation (${humanizeEnum(esc.status)})`,
        detail: esc.summary,
        timestamp: esc.resolvedAt || esc.createdAt,
        tone: esc.status === 'APPROVED' ? 'normal' : 'warn'
      });
    }
    return events;
  }, [ticket]);

  return (
    <>
      <div>
        <Link to="/staff/tickets" className="back-link">
          <ArrowLeft size={15} aria-hidden="true" />
          <span>Back to ticket queue</span>
        </Link>
        {ticket && (
          <PageHeader
            title={`${ticket.ticketNumber} — ${ticket.subject}`}
            subtitle={`Customer: ${ticket.customer?.name} (${ticket.customer?.email})`}
            actions={
              <div style={{ display: 'flex', gap: 8 }}>
                <PriorityBadge priority={ticket.priority} />
                <StatusBadge status={ticket.status} />
              </div>
            }
          />
        )}
      </div>

      {loading && <SkeletonBlock rows={6} />}
      {!loading && error && <ErrorState message={error} onRetry={loadDetail} />}

      {!loading && !error && ticket && (
        <div className="two-col-grid">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <section className="swiss-panel">
              <div className="panel-head">
                <h2 className="panel-title">Customer conversation transcript</h2>
                <span className="stat-folio tabular-nums">{String(ticket.messages.length).padStart(2, '0')}</span>
              </div>
              <div className="chat-thread">
                {ticket.messages.map((m) => (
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
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: '0.76rem', color: 'var(--ink-muted)' }}>
                      <strong style={{ color: 'var(--ink-primary)' }}>{m.senderType}</strong>
                      <time className="tabular-nums">{formatDateTime(m.createdAt)}</time>
                    </div>
                    <p style={{ whiteSpace: 'pre-wrap' }}>{m.content}</p>
                    {Array.isArray(m.policySources) && m.policySources.length > 0 && (
                      <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
                        Policy sources: {m.policySources.map((s) => s.heading).join(', ')}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            </section>

            {/* Visually distinct staff-only private notes section */}
            <section className="swiss-panel" style={{ borderLeft: '3px solid var(--status-danger-dot)' }}>
              <div className="panel-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Lock size={16} color="var(--status-danger-dot)" aria-hidden="true" />
                  <h2 className="panel-title">Internal staff notes (private — never shown to customer)</h2>
                </div>
                <span className="stat-folio tabular-nums">{String(ticket.internalNotes.length).padStart(2, '0')}</span>
              </div>

              <form onSubmit={handleAddNote} style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 16 }}>
                <label className="form-label" htmlFor="internal-note-body">Add internal note</label>
                <textarea
                  id="internal-note-body"
                  className="form-textarea"
                  rows={3}
                  placeholder="Record verification details or staff handoff notes..."
                  value={noteBody}
                  onChange={(e) => setNoteBody(e.target.value)}
                />
                {noteError && <span className="form-error">{noteError}</span>}
                <div>
                  <button type="submit" className="btn btn-success btn-sm" disabled={addingNote}>
                    {addingNote ? 'Saving note...' : 'Save internal note'}
                  </button>
                </div>
              </form>

              {ticket.internalNotes.length === 0 ? (
                <p style={{ color: 'var(--ink-muted)', fontSize: '0.88rem' }}>No internal notes recorded yet.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {ticket.internalNotes.map((note) => (
                    <div key={note.id} className="swiss-panel-muted" style={{ padding: 14 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', color: 'var(--ink-muted)', marginBottom: 4 }}>
                        <strong style={{ color: 'var(--ink-primary)' }}>{note.author?.name} ({note.author?.role})</strong>
                        <time className="tabular-nums">{formatDateTime(note.createdAt)}</time>
                      </div>
                      <p style={{ whiteSpace: 'pre-wrap', fontSize: '0.9rem' }}>{note.body}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          <aside style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <section className="swiss-panel">
              <div className="panel-head" style={{ marginBottom: 14 }}>
                <h2 className="panel-title">Ticket controls</h2>
              </div>
              <form onSubmit={handleUpdateTicket} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="form-field">
                  <label className="form-label" htmlFor="ctrl-status">Status</label>
                  <select id="ctrl-status" className="form-select" value={status} onChange={(e) => setStatus(e.target.value)}>
                    <option value="OPEN">Open</option>
                    <option value="IN_PROGRESS">In Progress</option>
                    <option value="WAITING_FOR_CUSTOMER">Waiting For Customer</option>
                    <option value="ESCALATED">Escalated</option>
                    <option value="RESOLVED">Resolved</option>
                    <option value="CLOSED">Closed</option>
                  </select>
                </div>

                <div className="form-field">
                  <label className="form-label" htmlFor="ctrl-priority">Priority</label>
                  <select id="ctrl-priority" className="form-select" value={priority} onChange={(e) => setPriority(e.target.value)}>
                    <option value="LOW">Low</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HIGH">High</option>
                    <option value="URGENT">Urgent</option>
                  </select>
                </div>

                <div className="form-field">
                  <label className="form-label" htmlFor="ctrl-assignee">Assignee</label>
                  <select id="ctrl-assignee" className="form-select" value={assignedToId} onChange={(e) => setAssignedToId(e.target.value)}>
                    <option value="">Unassigned</option>
                    {(ticket.staffMembers || []).map((s) => (
                      <option key={s.id} value={s.id}>{s.name} ({s.role})</option>
                    ))}
                  </select>
                </div>

                {metaError && <p role="alert" className="form-error">{metaError}</p>}
                {metaMessage && <p style={{ fontSize: '0.86rem', color: 'var(--status-success-ink)', fontWeight: 600 }}>{metaMessage}</p>}

                <button type="submit" className="btn btn-primary" disabled={savingMeta}>
                  {savingMeta ? 'Saving...' : 'Update ticket'}
                </button>
              </form>
            </section>

            {ticket.order && (
              <section className="swiss-panel">
                <div className="panel-head" style={{ marginBottom: 12 }}>
                  <h2 className="panel-title">Order context</h2>
                  <StatusBadge status={ticket.order.status} />
                </div>
                <p><strong className="tabular-nums">{ticket.order.orderNumber}</strong></p>
                <p className="tabular-nums" style={{ fontSize: '0.84rem', color: 'var(--ink-muted)', marginTop: 4 }}>
                  Delivered: {formatDateOnly(ticket.order.deliveryDate)} · Total: {formatCurrency(ticket.order.totalAmount, ticket.order.currency)}
                </p>
                <ul style={{ paddingLeft: 18, margin: '10px 0 0', fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>
                  {ticket.order.items.map((item) => (
                    <li key={item.id} className="tabular-nums">
                      {item.name} × {item.quantity} ({formatCurrency(item.lineTotal, ticket.order.currency)})
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {(ticket.escalations || []).length > 0 && (
              <section className="swiss-panel">
                <div className="panel-head" style={{ marginBottom: 12 }}>
                  <h2 className="panel-title">Linked escalations</h2>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {ticket.escalations.map((esc) => (
                    <Link key={esc.id} to={`/staff/escalations/${esc.id}`} className="btn btn-secondary btn-sm" style={{ justifyContent: 'space-between' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <ShieldCheck size={15} aria-hidden="true" />
                        <span>Review escalation</span>
                      </span>
                      <StatusBadge status={esc.status} />
                    </Link>
                  ))}
                </div>
              </section>
            )}

            <CaseTimelineRail events={timelineEvents} />
          </aside>
        </div>
      )}
    </>
  );
}
