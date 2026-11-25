import { AlertTriangle, Inbox, RefreshCw } from 'lucide-react';

export function PageHeader({ title, subtitle, actions }) {
  return (
    <header className="page-header">
      <div>
        <h1 className="page-header-title">{title}</h1>
        {subtitle && <p className="page-header-subtitle">{subtitle}</p>}
      </div>
      {actions && <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>{actions}</div>}
    </header>
  );
}

export function EmptyState({ title, description, action }) {
  return (
    <div className="swiss-panel" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <Inbox size={18} color="var(--ink-muted)" aria-hidden="true" />
        <h2 style={{ fontSize: '1.05rem' }}>{title}</h2>
      </div>
      {description && <p style={{ color: 'var(--ink-muted)', fontSize: '0.9rem', maxWidth: 520 }}>{description}</p>}
      {action && <div style={{ marginTop: 4 }}>{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  return (
    <div
      className="swiss-panel"
      role="alert"
      style={{
        borderColor: 'var(--status-danger-border)',
        borderLeft: '3px solid var(--status-danger-dot)',
        background: 'var(--status-danger-bg)',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 16,
        flexWrap: 'wrap'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
        <AlertTriangle size={18} color="var(--status-danger-dot)" style={{ marginTop: 2, flexShrink: 0 }} aria-hidden="true" />
        <div>
          <strong style={{ display: 'block', fontSize: '0.94rem', color: 'var(--status-danger-ink)' }}>
            Unable to complete request
          </strong>
          <span style={{ color: 'var(--ink-secondary)', fontSize: '0.88rem' }}>{message}</span>
        </div>
      </div>
      {onRetry && (
        <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
          <RefreshCw size={14} aria-hidden="true" />
          <span>Retry</span>
        </button>
      )}
    </div>
  );
}

export function SkeletonBlock({ rows = 3 }) {
  return (
    <div className="swiss-panel" aria-busy="true" aria-label="Loading content" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="skeleton" style={{ width: idx === 0 ? '48%' : idx === rows - 1 ? '68%' : '100%' }} />
      ))}
    </div>
  );
}
