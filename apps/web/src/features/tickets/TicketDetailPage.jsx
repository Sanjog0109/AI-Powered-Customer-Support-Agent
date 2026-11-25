import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, BookOpen, Send } from 'lucide-react';
import { apiRequest } from '../../lib/apiClient.js';
import { formatCurrency, formatDateOnly, formatDateTime, humanizeEnum } from '../../lib/formatters.js';
import { PriorityBadge, StatusBadge } from '../../components/Badges.jsx';
import { CaseTimelineRail } from '../../components/CaseTimelineRail.jsx';
import { ErrorState, PageHeader, SkeletonBlock } from '../../components/FeedbackStates.jsx';
import { RefundConfirmationCard } from '../../components/RefundConfirmationCard.jsx';

export function TicketDetailPage() {
  const { ticketId } = useParams();
  const [ticket, setTicket] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const chatThreadRef = useRef(null);

  const loadConversation = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [tktRes, msgRes] = await Promise.all([
        apiRequest(`/tickets/${ticketId}`),
        apiRequest(`/tickets/${ticketId}/messages`)
      ]);
      setTicket(tktRes.ticket);
      setMessages(msgRes.items || []);
    } catch (err) {
      setLoadError(err.message || 'Could not load ticket conversation.');
    } finally {
      setLoading(false);
    }
  }, [ticketId]);

  useEffect(() => {
    loadConversation();
  }, [loadConversation]);

  useEffect(() => {
    const el = chatThreadRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length]);

  async function submitDraft() {
    const content = draft.trim();
    if (!content || sending || ticket?.status === 'CLOSED') return;

    setSending(true);
    setSendError('');
    try {
      const res = await apiRequest(`/tickets/${ticketId}/messages`, {
        method: 'POST',
        body: { content }
      });
      setMessages((prev) => [...prev, res.customerMessage, res.assistantMessage]);
      setDraft('');
      setLiveAnnouncement(`Support assistant replied: ${res.assistantMessage.content.slice(0, 140)}`);
      const refreshedTicket = await apiRequest(`/tickets/${ticketId}`);
      setTicket(refreshedTicket.ticket);
    } catch (err) {
      // Refresh messages so the saved customer message appears even if AI failed
      try {
        const msgRes = await apiRequest(`/tickets/${ticketId}/messages`);
        setMessages(msgRes.items || []);
      } catch {
        // ignore secondary reload error
      }
      setSendError(err.message || 'Unable to get an AI response right now.');
    } finally {
      setSending(false);
    }
  }

  async function handleSendMessage(e) {
    e.preventDefault();
    await submitDraft();
  }

  function handleComposerKeyDown(e) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      submitDraft();
    }
  }

  async function handleConfirmRefund({ orderId, amount, reason, quoteId, idempotencyKey }) {
    const res = await apiRequest(`/tickets/${ticketId}/refunds`, {
      method: 'POST',
      headers: {
        'Idempotency-Key': idempotencyKey
      },
      body: { orderId, amount, reason, quoteId }
    });
    await loadConversation();
    return res;
  }

  const timelineEvents = useMemo(() => {
    if (!ticket) return [];
    const events = [
      {
        id: `tkt-${ticket.id}`,
        title: `Ticket ${ticket.ticketNumber} opened`,
        detail: `${humanizeEnum(ticket.category)} · ${ticket.subject}`,
        timestamp: ticket.createdAt,
        tone: 'normal'
      }
    ];
    if (ticket.order) {
      events.push({
        id: `ord-${ticket.order.id}`,
        title: `Order ${ticket.order.orderNumber} (${humanizeEnum(ticket.order.status)})`,
        detail: ticket.order.deliveryDate
          ? `Delivered ${formatDateOnly(ticket.order.deliveryDate)} · Total ${formatCurrency(ticket.order.totalAmount, ticket.order.currency)}`
          : `Total ${formatCurrency(ticket.order.totalAmount, ticket.order.currency)}`,
        timestamp: ticket.order.deliveryDate || null,
        tone: 'normal'
      });
    }
    for (const r of ticket.refunds || []) {
      events.push({
        id: `rfd-${r.id}`,
        title: `Refund ${humanizeEnum(r.status)} (${formatCurrency(r.amount, r.currency)})`,
        detail: r.providerReference
          ? `Simulated ref: ${r.providerReference}`
          : r.decisionReason || r.reason,
        timestamp: r.processedAt || r.reviewedAt || r.requestedAt,
        tone: r.status === 'PROCESSED' ? 'normal' : r.status === 'PENDING_REVIEW' ? 'warn' : 'alert'
      });
    }
    for (const esc of ticket.escalations || []) {
      events.push({
        id: `esc-${esc.id}`,
        title: `Human review escalation (${humanizeEnum(esc.status)})`,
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
        <Link to="/app/tickets" className="back-link">
          <ArrowLeft size={15} aria-hidden="true" />
          <span>Back to tickets</span>
        </Link>
        {ticket && (
          <PageHeader
            title={ticket.subject}
            subtitle={`${ticket.ticketNumber} · ${humanizeEnum(ticket.category)}`}
            actions={
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <PriorityBadge priority={ticket.priority} />
                <StatusBadge status={ticket.status} />
              </div>
            }
          />
        )}
      </div>

      {loading && <SkeletonBlock rows={6} />}
      {!loading && loadError && <ErrorState message={loadError} onRetry={loadConversation} />}

      {!loading && !loadError && ticket && (
        <div className="two-col-grid">
          <section className="swiss-panel" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="panel-head" style={{ marginBottom: 0 }}>
              <h2 className="panel-title">Support conversation</h2>
              <span className="stat-folio tabular-nums">{String(messages.length).padStart(2, '0')}</span>
            </div>

            <div className="sr-only" aria-live="polite">
              {liveAnnouncement}
            </div>

            <div ref={chatThreadRef} className="chat-thread" aria-label="Message history">
              {messages.map((msg) => {
                const bubbleClass =
                  msg.senderType === 'CUSTOMER'
                    ? 'bubble-customer'
                    : msg.senderType === 'SUPPORT'
                      ? 'bubble-support'
                      : msg.senderType === 'SYSTEM'
                        ? 'bubble-system'
                        : 'bubble-ai';

                const senderLabel =
                  msg.senderType === 'CUSTOMER'
                    ? 'You'
                    : msg.senderType === 'SUPPORT'
                      ? 'Support specialist'
                      : msg.senderType === 'SYSTEM'
                        ? 'System update'
                        : 'CommerceCare AI';

                return (
                  <article key={msg.id} className={`bubble ${bubbleClass}`}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: '0.76rem', color: 'var(--ink-muted)' }}>
                      <strong style={{ color: 'var(--ink-primary)' }}>{senderLabel}</strong>
                      <time className="tabular-nums">{formatDateTime(msg.createdAt)}</time>
                    </div>
                    <p style={{ whiteSpace: 'pre-wrap' }}>{msg.content}</p>

                    {Array.isArray(msg.policySources) && msg.policySources.length > 0 && (
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
                        {msg.policySources.map((src) => (
                          <span key={src.sectionId} className="badge badge-active" style={{ fontSize: '0.72rem' }}>
                            <BookOpen size={11} aria-hidden="true" />
                            <span>Policy: {src.heading}</span>
                          </span>
                        ))}
                      </div>
                    )}

                    {Array.isArray(msg.actions) &&
                      msg.actions
                        .filter((a) => a.type === 'CONFIRM_REFUND')
                        .map((action) => (
                          <RefundConfirmationCard
                            key={action.quoteId || action.orderId}
                            action={action}
                            onConfirm={handleConfirmRefund}
                          />
                        ))}
                  </article>
                );
              })}
            </div>

            {sendError && (
              <div
                role="alert"
                className="swiss-panel-muted"
                style={{
                  borderColor: 'var(--status-danger-border)',
                  borderLeft: '3px solid var(--status-danger-dot)',
                  background: 'var(--status-danger-bg)',
                  padding: 12
                }}
              >
                <strong style={{ display: 'block', color: 'var(--status-danger-ink)', fontSize: '0.88rem' }}>
                  Assistant unavailable
                </strong>
                <span style={{ fontSize: '0.86rem', color: 'var(--ink-secondary)' }}>{sendError}</span>
              </div>
            )}

            <form
              onSubmit={handleSendMessage}
              style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 14, borderTop: '1px solid var(--border-hairline)' }}
            >
              <label className="form-label" htmlFor="chat-composer">
                Message support assistant
              </label>
              <textarea
                id="chat-composer"
                className="form-textarea"
                rows={3}
                maxLength={2000}
                disabled={sending || ticket.status === 'CLOSED'}
                placeholder={
                  ticket.status === 'CLOSED'
                    ? 'This ticket is closed.'
                    : 'Ask about an order (e.g. ORD-2026-1001), return policy, or request a refund...'
                }
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={handleComposerKeyDown}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <span className="tabular-nums" style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
                  {draft.length}/2000 characters
                </span>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={sending || !draft.trim() || ticket.status === 'CLOSED'}
                >
                  <Send size={15} aria-hidden="true" />
                  <span>{sending ? 'Sending...' : 'Send message'}</span>
                </button>
              </div>
            </form>
          </section>

          <aside style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <CaseTimelineRail events={timelineEvents} />

            {ticket.order && (
              <section className="swiss-panel">
                <div className="panel-head" style={{ marginBottom: 12 }}>
                  <h2 className="panel-title">Linked order</h2>
                  <StatusBadge status={ticket.order.status} />
                </div>
                <p><strong className="tabular-nums">{ticket.order.orderNumber}</strong></p>
                <p className="tabular-nums" style={{ fontSize: '0.86rem', color: 'var(--ink-muted)', margin: '4px 0 14px' }}>
                  Total {formatCurrency(ticket.order.totalAmount, ticket.order.currency)}
                </p>
                <Link to={`/app/orders/${ticket.order.id}`} className="btn btn-secondary btn-sm" style={{ width: '100%' }}>
                  View order
                </Link>
              </section>
            )}
          </aside>
        </div>
      )}
    </>
  );
}
