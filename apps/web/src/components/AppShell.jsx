import { useEffect, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Package,
  RotateCcw,
  ShieldCheck,
  X
} from 'lucide-react';
import { useAuth } from '../app/AuthContext.jsx';

export function AppShell({ children }) {
  const { user, systemStatus, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const isStaff = user?.role === 'SUPPORT' || user?.role === 'ADMIN';

  const navItems = isStaff
    ? [
        { to: '/staff', label: 'Overview', icon: LayoutDashboard, end: true, index: '01' },
        { to: '/staff/tickets', label: 'Ticket queue', icon: ClipboardList, index: '02' },
        { to: '/staff/escalations', label: 'Escalation queue', icon: ShieldCheck, index: '03' }
      ]
    : [
        { to: '/app', label: 'Dashboard', icon: LayoutDashboard, end: true, index: '01' },
        { to: '/app/orders', label: 'Orders', icon: Package, index: '02' },
        { to: '/app/tickets', label: 'Support tickets', icon: MessageSquare, index: '03' },
        { to: '/app/refunds', label: 'Refunds', icon: RotateCcw, index: '04' }
      ];

  useEffect(() => {
    if (!mobileNavOpen) return undefined;
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        setMobileNavOpen(false);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileNavOpen]);

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  return (
    <div className="app-shell">
      <div
        className={`sidebar-backdrop ${mobileNavOpen ? 'open' : ''}`}
        onClick={() => setMobileNavOpen(false)}
        aria-hidden="true"
      />

      <aside className={`app-sidebar ${mobileNavOpen ? 'open' : ''}`} aria-label="Main navigation">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <NavLink to={isStaff ? '/staff' : '/app'} className="brand-mark" onClick={() => setMobileNavOpen(false)}>
            <span className="brand-square" aria-hidden="true">
              CC
            </span>
            <div>
              <strong style={{ fontSize: '1.02rem', fontWeight: 700, letterSpacing: '-0.02em', display: 'block', lineHeight: 1.15 }}>
                CommerceCare
              </strong>
              <span style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}>
                {isStaff ? 'Staff console' : 'Customer care'}
              </span>
            </div>
          </NavLink>

          <button
            type="button"
            className="btn btn-ghost btn-sm sidebar-close-btn"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close navigation menu"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <nav className="nav-list">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                onClick={() => setMobileNavOpen(false)}
              >
                <span className="nav-link-inner">
                  <Icon size={16} aria-hidden="true" />
                  <span>{item.label}</span>
                </span>
                <span className="nav-link-index" aria-hidden="true">{item.index}</span>
              </NavLink>
            );
          })}
        </nav>

        <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 16, borderTop: '1px solid var(--border-hairline)' }}>
          <div className="swiss-panel-muted" style={{ padding: '10px 12px' }}>
            <strong style={{ display: 'block', fontSize: '0.88rem' }}>{user?.name}</strong>
            <span style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>{user?.role}</span>
          </div>

          <button type="button" className="btn btn-ghost" onClick={handleLogout} style={{ justifyContent: 'flex-start' }}>
            <LogOut size={15} aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      <div className="app-main">
        <header className="app-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm mobile-menu-btn"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-expanded={mobileNavOpen}
              aria-label="Toggle navigation menu"
            >
              {mobileNavOpen ? <X size={16} aria-hidden="true" /> : <Menu size={16} aria-hidden="true" />}
              <span>Menu</span>
            </button>
            <div className="demo-banner">
              <span className="demo-banner-dot" aria-hidden="true" />
              <span>Demo environment — sample orders and simulated refunds</span>
            </div>
          </div>

          {systemStatus.aiProvider && (
            <span className="badge badge-neutral" title="Active backend AI provider mode">
              <span className="badge-dot" aria-hidden="true" />
              <span>
                AI mode: {systemStatus.aiProvider === 'mock' ? 'Mock (Local deterministic)' : `Gemini (${systemStatus.aiModel || 'configured'})`}
              </span>
            </span>
          )}
        </header>

        <main className="app-content">{children}</main>
      </div>
    </div>
  );
}
