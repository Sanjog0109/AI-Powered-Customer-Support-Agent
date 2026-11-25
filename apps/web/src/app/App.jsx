import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './AuthContext.jsx';
import { AppShell } from '../components/AppShell.jsx';
import { SkeletonBlock } from '../components/FeedbackStates.jsx';
import { LoginPage } from '../features/auth/LoginPage.jsx';
import { RegisterPage } from '../features/auth/RegisterPage.jsx';
import { DashboardPage } from '../features/dashboard/DashboardPage.jsx';
import { OrdersPage } from '../features/orders/OrdersPage.jsx';
import { OrderDetailPage } from '../features/orders/OrderDetailPage.jsx';
import { TicketsPage } from '../features/tickets/TicketsPage.jsx';
import { NewTicketPage } from '../features/tickets/NewTicketPage.jsx';
import { TicketDetailPage } from '../features/tickets/TicketDetailPage.jsx';
import { RefundsPage } from '../features/refunds/RefundsPage.jsx';
import { RefundDetailPage } from '../features/refunds/RefundDetailPage.jsx';
import { StaffOverviewPage } from '../features/staff/StaffOverviewPage.jsx';
import { StaffTicketsPage } from '../features/staff/StaffTicketsPage.jsx';
import { StaffTicketDetailPage } from '../features/staff/StaffTicketDetailPage.jsx';
import { StaffEscalationsPage } from '../features/staff/StaffEscalationsPage.jsx';
import { StaffEscalationDetailPage } from '../features/staff/StaffEscalationDetailPage.jsx';

function ProtectedRoute({ allowedRoles, children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div style={{ padding: 32, maxWidth: 600, margin: '40px auto' }}>
        <SkeletonBlock rows={4} />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    const home = user.role === 'SUPPORT' || user.role === 'ADMIN' ? '/staff' : '/app';
    return <Navigate to={home} replace />;
  }

  return <AppShell>{children}</AppShell>;
}

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={user.role === 'SUPPORT' || user.role === 'ADMIN' ? '/staff' : '/app'} replace />;
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<HomeRedirect />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />

          {/* Customer Routes */}
          <Route path="/app" element={<ProtectedRoute allowedRoles={['CUSTOMER']}><DashboardPage /></ProtectedRoute>} />
          <Route path="/app/orders" element={<ProtectedRoute allowedRoles={['CUSTOMER']}><OrdersPage /></ProtectedRoute>} />
          <Route path="/app/orders/:orderId" element={<ProtectedRoute allowedRoles={['CUSTOMER']}><OrderDetailPage /></ProtectedRoute>} />
          <Route path="/app/tickets" element={<ProtectedRoute allowedRoles={['CUSTOMER']}><TicketsPage /></ProtectedRoute>} />
          <Route path="/app/tickets/new" element={<ProtectedRoute allowedRoles={['CUSTOMER']}><NewTicketPage /></ProtectedRoute>} />
          <Route path="/app/tickets/:ticketId" element={<ProtectedRoute allowedRoles={['CUSTOMER']}><TicketDetailPage /></ProtectedRoute>} />
          <Route path="/app/refunds" element={<ProtectedRoute allowedRoles={['CUSTOMER']}><RefundsPage /></ProtectedRoute>} />
          <Route path="/app/refunds/:refundId" element={<ProtectedRoute allowedRoles={['CUSTOMER']}><RefundDetailPage /></ProtectedRoute>} />

          {/* Staff Routes */}
          <Route path="/staff" element={<ProtectedRoute allowedRoles={['SUPPORT', 'ADMIN']}><StaffOverviewPage /></ProtectedRoute>} />
          <Route path="/staff/tickets" element={<ProtectedRoute allowedRoles={['SUPPORT', 'ADMIN']}><StaffTicketsPage /></ProtectedRoute>} />
          <Route path="/staff/tickets/:ticketId" element={<ProtectedRoute allowedRoles={['SUPPORT', 'ADMIN']}><StaffTicketDetailPage /></ProtectedRoute>} />
          <Route path="/staff/escalations" element={<ProtectedRoute allowedRoles={['SUPPORT', 'ADMIN']}><StaffEscalationsPage /></ProtectedRoute>} />
          <Route path="/staff/escalations/:escalationId" element={<ProtectedRoute allowedRoles={['SUPPORT', 'ADMIN']}><StaffEscalationDetailPage /></ProtectedRoute>} />

          <Route path="*" element={<HomeRedirect />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
export default App;
