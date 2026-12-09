import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { AuthMeResponse, AuthUser } from '../../shared/types';
import { apiRequest, setCsrfToken } from '../lib/api';

interface AuthContextValue {
  user: AuthUser | null;
  sessionId: string | null;
  loading: boolean;
  refreshSession: () => Promise<void>;
  applyAuthResponse: (payload: { user: AuthUser; csrfToken: string; session: { id: string } }) => void;
  logout: () => Promise<void>;
  hasPermission: (permissionCode: string) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshSession = useCallback(async () => {
    try {
      const data = await apiRequest<
        ({ authenticated: true } & AuthMeResponse) | { authenticated: false; user: null }
      >('/api/v1/auth/session');
      if (data.authenticated) {
        setUser(data.user);
        setSessionId(data.session.id);
        setCsrfToken(data.csrfToken);
      } else {
        setUser(null);
        setSessionId(null);
        setCsrfToken(null);
      }
    } catch {
      setUser(null);
      setSessionId(null);
      setCsrfToken(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const applyAuthResponse = useCallback(
    (payload: { user: AuthUser; csrfToken: string; session: { id: string } }) => {
      setUser(payload.user);
      setSessionId(payload.session.id);
      setCsrfToken(payload.csrfToken);
      setLoading(false);
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/v1/auth/logout', { method: 'POST' });
    } finally {
      setUser(null);
      setSessionId(null);
      setCsrfToken(null);
    }
  }, []);

  const hasPermission = useCallback(
    (permissionCode: string) => {
      if (!user) return false;
      return user.permissions.includes(permissionCode);
    },
    [user]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        sessionId,
        loading,
        refreshSession,
        applyAuthResponse,
        logout,
        hasPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
