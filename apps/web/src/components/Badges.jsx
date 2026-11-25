import { humanizeEnum } from '../lib/formatters.js';

const STATUS_STYLE = {
  DELIVERED: 'badge-success',
  PROCESSED: 'badge-success',
  APPROVED: 'badge-success',
  RESOLVED: 'badge-success',
  CLOSED: 'badge-neutral',

  OPEN: 'badge-active',
  IN_PROGRESS: 'badge-active',
  IN_REVIEW: 'badge-pending',
  PENDING_REVIEW: 'badge-pending',
  PENDING_CONFIRMATION: 'badge-pending',
  PROCESSING: 'badge-active',
  SHIPPED: 'badge-active',
  PLACED: 'badge-neutral',
  WAITING_FOR_CUSTOMER: 'badge-pending',

  ESCALATED: 'badge-danger',
  REJECTED: 'badge-danger',
  REJECTED_BY_POLICY: 'badge-danger',
  FAILED: 'badge-danger',
  CANCELLED: 'badge-neutral'
};

export function StatusBadge({ status }) {
  const cls = STATUS_STYLE[status] || 'badge-neutral';
  return (
    <span className={`badge ${cls}`}>
      <span className="badge-dot" aria-hidden="true" />
      <span>{humanizeEnum(status)}</span>
    </span>
  );
}

const PRIORITY_STYLE = {
  LOW: 'badge-neutral',
  MEDIUM: 'badge-active',
  HIGH: 'badge-pending',
  URGENT: 'badge-danger'
};

export function PriorityBadge({ priority }) {
  return (
    <span className={`badge ${PRIORITY_STYLE[priority] || 'badge-neutral'}`}>
      <span className="badge-dot" aria-hidden="true" />
      <span>{humanizeEnum(priority)}</span>
    </span>
  );
}
