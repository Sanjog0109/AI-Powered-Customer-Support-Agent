import { formatDateTime } from '../lib/formatters.js';

/**
 * Signature Swiss UI motif: architectural 1px vertical hairline rail with
 * square geometric markers and tabular timestamps linking case milestones.
 */
export function CaseTimelineRail({ events = [], title = 'Case timeline' }) {
  if (!events.length) {
    return null;
  }

  return (
    <section className="swiss-panel" aria-label={title}>
      <div className="panel-head">
        <h2 className="panel-title">{title}</h2>
        <span className="stat-folio tabular-nums">{String(events.length).padStart(2, '0')}</span>
      </div>
      <div className="timeline-rail">
        {events.map((ev, idx) => {
          const dotTone = ev.tone === 'alert' ? 'alert' : ev.tone === 'warn' ? 'warn' : '';
          return (
            <div key={ev.id || idx} className="timeline-node">
              <span className={`timeline-dot ${dotTone}`} aria-hidden="true" />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
                <strong style={{ fontSize: '0.9rem' }}>{ev.title}</strong>
                {ev.timestamp && (
                  <time className="tabular-nums" style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}>
                    {formatDateTime(ev.timestamp)}
                  </time>
                )}
              </div>
              {ev.detail && (
                <p style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>{ev.detail}</p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
