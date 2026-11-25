import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../app/AuthContext.jsx';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const user = await login({ email, password });
      if (user.role === 'SUPPORT' || user.role === 'ADMIN') {
        navigate('/staff');
      } else {
        navigate('/app');
      }
    } catch (err) {
      setError(err.message || 'Sign in failed.');
    } finally {
      setSubmitting(false);
    }
  }

  function fillDemo(demoEmail, demoPassword) {
    setEmail(demoEmail);
    setPassword(demoPassword);
    setError('');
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
            <span className="numeral-index" style={{ fontSize: '2.5rem', color: 'var(--accent-klein)' }}>01</span>
            <h2 style={{ fontSize: '1.35rem', lineHeight: 1.25 }}>
              Order care, policy-grounded support, and refund review.
            </h2>
            <p style={{ fontSize: '0.9rem', color: 'var(--ink-secondary)' }}>
              Sign in as a customer to track orders and open support tickets, or as support staff to manage queues and escalations.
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
            <h1 style={{ fontSize: '1.5rem' }}>Sign in to CommerceCare</h1>
            <p style={{ color: 'var(--ink-muted)', fontSize: '0.88rem', marginTop: 4 }}>
              Customer support, orders, and refund tracking
            </p>
          </div>

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="form-field">
              <label className="form-label" htmlFor="login-email">Email</label>
              <input
                id="login-email"
                type="email"
                className="form-input"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="login-password">Password</label>
              <input
                id="login-password"
                type="password"
                className="form-input"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            {error && <div role="alert" className="form-error">{error}</div>}

            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Signing in...' : 'Sign in'}
            </button>
          </form>

          <div className="swiss-panel-muted" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <strong style={{ fontSize: '0.82rem', color: 'var(--ink-primary)' }}>Local demo credentials</strong>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => fillDemo('ananya.sharma@demo.commercecare.local', 'DemoCustomer!2026')}
              >
                Customer (Ananya)
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => fillDemo('priya.nair@staff.commercecare.local', 'DemoStaff!2026')}
              >
                Support staff (Priya)
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => fillDemo('vikram.rao@staff.commercecare.local', 'DemoAdmin!2026')}
              >
                Admin (Vikram)
              </button>
            </div>
          </div>

          <p style={{ fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>
            New customer? <Link to="/register">Create account</Link>
          </p>
        </div>
      </main>
    </div>
  );
}
