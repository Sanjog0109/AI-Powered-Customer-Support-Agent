import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, performRefresh, setAccessToken, setOnSessionExpired } from '../lib/apiClient.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [systemStatus, setSystemStatus] = useState({ aiProvider: null, demoMode: true });

  const clearSession = useCallback(() => {
    setAccessToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    setOnSessionExpired(clearSession);
  }, [clearSession]);

  useEffect(() => {
    let active = true;
    async function restore() {
      try {
        const [refreshed, health] = await Promise.all([
          performRefresh(),
          apiRequest('/health/live', { skipAuthRetry: true }).catch(() => null)
        ]);
        if (!active) return;
        if (refreshed?.user) {
          setUser(refreshed.user);
        }
        if (health) {
          setSystemStatus({
            aiProvider: health.aiProvider || null,
            aiModel: health.aiModel || null,
            demoMode: Boolean(health.demoMode)
          });
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    restore();
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async ({ email, password }) => {
    const data = await apiRequest('/auth/login', {
      method: 'POST',
      body: { email, password },
      skipAuthRetry: true
    });
    setAccessToken(data.accessToken);
    setUser(data.user);
    return data.user;
  }, []);

  const register = useCallback(async ({ name, email, password }) => {
    const data = await apiRequest('/auth/register', {
      method: 'POST',
      body: { name, email, password },
      skipAuthRetry: true
    });
    setAccessToken(data.accessToken);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST', skipAuthRetry: true });
    } finally {
      clearSession();
    }
  }, [clearSession]);

  return (
    <AuthContext.Provider value={{ user, loading, systemStatus, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
