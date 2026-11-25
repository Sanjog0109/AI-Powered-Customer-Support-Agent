import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { apiRequest } from '../../lib/apiClient.js';
import { formatCurrency } from '../../lib/formatters.js';
import { PageHeader } from '../../components/FeedbackStates.jsx';

const CATEGORIES = [
  { value: 'RETURN_REFUND', label: 'Return & Refund' },
  { value: 'ORDER_STATUS', label: 'Order Status' },
  { value: 'DELIVERY', label: 'Delivery' },
  { value: 'PRODUCT', label: 'Product Quality' },
  { value: 'PAYMENT', label: 'Payment' },
  { value: 'ACCOUNT', label: 'Account' },
  { value: 'OTHER', label: 'Other' }
];

export function NewTicketPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const preselectedOrderId = searchParams.get('orderId') || '';

  const [orders, setOrders] = useState([]);
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('RETURN_REFUND');
  const [orderId, setOrderId] = useState(preselectedOrderId);
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    apiRequest('/orders?limit=50')
      .then((data) => setOrders(data.items || []))
      .catch(() => setOrders([]));
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (subject.trim().length < 3) {
      setError('Subject must be at least 3 characters.');
      return;
    }
    if (description.trim().length < 5) {
      setError('Description must be at least 5 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest('/tickets', {
        method: 'POST',
        body: {
          subject: subject.trim(),
          category,
          description: description.trim(),
          orderId: orderId || null
        }
      });
      navigate(`/app/tickets/${res.ticket.id}`);
    } catch (err) {
      setError(err.message || 'Could not create ticket.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <div>
        <Link to="/app/tickets" className="back-link">
          <ArrowLeft size={15} aria-hidden="true" />
          <span>Back to tickets</span>
        </Link>
        <PageHeader
          title="Create support ticket"
          subtitle="Describe your question or issue. You can optionally link one of your orders."
        />
      </div>

      <form className="swiss-panel" onSubmit={handleSubmit} style={{ maxWidth: 680, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="form-field">
          <label className="form-label" htmlFor="ticket-subject">Subject</label>
          <input
            id="ticket-subject"
            type="text"
            className="form-input"
            required
            minLength={3}
            maxLength={160}
            placeholder="For example: Request refund for damaged headphones"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
          />
        </div>

        <div className="form-field">
          <label className="form-label" htmlFor="ticket-category">Category</label>
          <select
            id="ticket-category"
            className="form-select"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
        </div>

        <div className="form-field">
          <label className="form-label" htmlFor="ticket-order">Order (optional)</label>
          <select
            id="ticket-order"
            className="form-select"
            value={orderId}
            onChange={(e) => setOrderId(e.target.value)}
          >
            <option value="">No order selected yet</option>
            {orders.map((ord) => (
              <option key={ord.id} value={ord.id}>
                {ord.orderNumber} — {ord.status} ({formatCurrency(ord.totalAmount, ord.currency)})
              </option>
            ))}
          </select>
        </div>

        <div className="form-field">
          <label className="form-label" htmlFor="ticket-description">Description</label>
          <textarea
            id="ticket-description"
            className="form-textarea"
            rows={4}
            required
            minLength={5}
            maxLength={2000}
            placeholder="Share details so the support assistant can help..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        {error && <div role="alert" className="form-error">{error}</div>}

        <div style={{ display: 'flex', gap: 10, paddingTop: 6, borderTop: '1px solid var(--border-hairline)' }}>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Creating ticket...' : 'Create ticket'}
          </button>
          <Link to="/app/tickets" className="btn btn-ghost">Cancel</Link>
        </div>
      </form>
    </>
  );
}
