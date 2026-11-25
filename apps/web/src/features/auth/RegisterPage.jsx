import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../app/AuthContext.jsx';

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setSubmitting(true);
    try {
      await register({ name, email, password });
      navigate('/app');
    } catch (err) {
      setError(err.message || 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-page">
      <aside className="auth-rail">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          <div className="brand-mark">
            <span className="brand-square" aria-hidden="true">CC</span>
            <div>
              <strong style={{ fontSize: '1.08rem', fontWeight: 700, letterSpacing: '-0.02em', display: 'block' }}>
                CommerceCare
              </strong>
              <span style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
                Support &amp; Refund Operations
              </span>
            </div>
          </div>

          <div style={{ paddingTop: 20, borderTop: '1px solid var(--border-hairline)', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <span className="numeral-index" style={{ fontSize: '2.5rem', color: 'var(--accent-klein)' }}>02</span>
            <h2 style={{ fontSize: '1.35rem', lineHeight: 1.25 }}>
              Register for CommerceCare customer support.
            </h2>
            <p style={{ fontSize: '0.9rem', color: 'var(--ink-secondary)' }}>
              Create a customer account to open support conversations, check return eligibility, and track refund status.
            </p>
          </div>
        </div>

        <div className="demo-banner" style={{ alignSelf: 'flex-start' }}>
          <span className="demo-banner-dot" aria-hidden="true" />
          <span>Demo environment — sample orders and simulated refunds</span>
        </div>
      </aside>

      <main className="auth-main">
        <div className="auth-card">
          <div style={{ paddingBottom: 14, borderBottom: '1px solid var(--border-hairline)' }}>
            <h1 style={{ fontSize: '1.5rem' }}>Create customer account</h1>
            <p style={{ color: 'var(--ink-muted)', fontSize: '0.88rem', marginTop: 4 }}>
              Register for CommerceCare support
            </p>
          </div>

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="form-field">
              <label className="form-label" htmlFor="reg-name">Full name</label>
              <input
                id="reg-name"
                type="text"
                className="form-input"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="reg-email">Email</label>
              <input
                id="reg-email"
                type="email"
                className="form-input"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="reg-password">Password</label>
              <input
                id="reg-password"
                type="password"
                className="form-input"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            {error && <div role="alert" className="form-error">{error}</div>}

            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Creating account...' : 'Create account'}
            </button>
          </form>

          <p style={{ fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>
            Already have an account? <Link to="/login">Sign in</Link>
          </p>
        </div>
      </main>
    </div>
  );
}
