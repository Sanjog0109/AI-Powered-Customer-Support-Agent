import { useEffect, useRef, useState } from 'react';

/**
 * Confirmation modal for staff escalation and refund decisions.
 * Resets note and validation state each time it opens.
 */
export function DecisionDialog({
  open,
  title,
  description,
  confirmLabel,
  confirmTone = 'primary',
  defaultNote = '',
  submitting = false,
  onClose,
  onConfirm
}) {
  const [note, setNote] = useState(defaultNote);
  const [error, setError] = useState('');
  const textareaRef = useRef(null);

  useEffect(() => {
    if (open) {
      setNote(defaultNote);
      setError('');
      // Focus textarea on next frame when modal mounts/opens
      const raf = requestAnimationFrame(() => {
        textareaRef.current?.focus();
      });
      return () => cancelAnimationFrame(raf);
    }
    return undefined;
  }, [open, defaultNote]);

  useEffect(() => {
    if (!open) return undefined;
    function handleKeyDown(e) {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, submitting, onClose]);

  if (!open) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    if (note.trim().length < 2) {
      setError('Please enter a decision note (at least 2 characters).');
      return;
    }
    setError('');
    await onConfirm(note.trim());
  }

  function handleBackdropClick(e) {
    if (e.target === e.currentTarget && !submitting) {
      onClose();
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="decision-dialog-title"
      onClick={handleBackdropClick}
    >
      <form className="modal-panel" onSubmit={handleSubmit}>
        <div style={{ paddingBottom: 12, borderBottom: '1px solid var(--border-hairline)' }}>
          <h2 id="decision-dialog-title" style={{ fontSize: '1.2rem' }}>{title}</h2>
          <p style={{ color: 'var(--ink-secondary)', fontSize: '0.9rem', marginTop: 6 }}>{description}</p>
        </div>

        <div className="form-field">
          <label className="form-label" htmlFor="decision-note-input">Decision note</label>
          <textarea
            ref={textareaRef}
            id="decision-note-input"
            className="form-textarea"
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Record the verification details or instructions for the customer..."
            required
          />
          {error && <span className="form-error">{error}</span>}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, paddingTop: 8, borderTop: '1px solid var(--border-hairline)' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button
            type="submit"
            className={`btn ${confirmTone === 'danger' ? 'btn-danger' : 'btn-primary'}`}
            disabled={submitting}
          >
            {submitting ? 'Saving...' : confirmLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
