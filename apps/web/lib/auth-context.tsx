'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import { apiClient, setUnauthorizedHandler, storeAuthTokens, clearAuthTokens, REFRESH_TOKEN_KEY } from './api-client';

export interface UserSession {
  id: string;
  displayName: string;
  email: string | null;
  phone: string | null;
  roles: string[];
}

interface AuthContextType {
  user: UserSession | null;
  token: string | null;
  login: (token: string, user: UserSession, refreshToken?: string | null) => void;
  logout: () => Promise<void>;
  isLoading: boolean;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  token: null,
  login: () => {},
  logout: async () => {},
  isLoading: true,
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserSession | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Global 401 handler: clear stale auth state when ANY API request returns 401
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setToken(null);
      setUser(null);
    });
  }, []);

  useEffect(() => {
    const savedToken = localStorage.getItem('campusflow_token');
    const savedUser = localStorage.getItem('campusflow_user');

    // Use backend /auth/login session (with campus_admin / merchant roles)
    if (savedToken && savedUser) {
      try {
        const parsedUser = JSON.parse(savedUser) as UserSession;
        setToken(savedToken);
        setUser(parsedUser);
        setIsLoading(false);

        // Refresh live roles from /auth/me (e.g. after System Admin approves merchant shop)
        apiClient<{
          id: string;
          displayName: string;
          email: string | null;
          phone: string | null;
          roles: string[];
        }>('/auth/me')
          .then((fresh) => {
            if (fresh && fresh.id === parsedUser.id && Array.isArray(fresh.roles)) {
              const updated: UserSession = {
                id: fresh.id,
                displayName: fresh.displayName,
                email: fresh.email,
                phone: fresh.phone,
                roles: fresh.roles,
              };
              setUser(updated);
              localStorage.setItem('campusflow_user', JSON.stringify(updated));
            }
          })
          .catch((err) => {
            // Token is invalid/expired — clear the stale session so the UI
            // correctly shows the unauthenticated state instead of silently
            // failing every subsequent API call with 401.
            if ((err as { status?: number }).status === 401) {
              setToken(null);
              setUser(null);
              localStorage.removeItem('campusflow_token');
              localStorage.removeItem('campusflow_user');
            }
          });
        return;
      } catch (e) {
        console.error('Failed to parse saved user', e);
      }
    }

    setToken(null);
    setUser(null);
    setIsLoading(false);
  }, []);

  const login = (newToken: string, newUser: UserSession, refreshToken?: string | null) => {
    setToken(newToken);
    setUser(newUser);
    storeAuthTokens(newToken, refreshToken);
    localStorage.setItem('campusflow_user', JSON.stringify(newUser));
  };

  const logout = async () => {
    // Best-effort server-side revocation before clearing local state.
    if (typeof window !== 'undefined') {
      const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY);
      if (refreshToken) {
        apiClient('/auth/logout', {
          method: 'POST',
          body: JSON.stringify({ refreshToken }),
        }).catch(() => null);
      }
    }
    setToken(null);
    setUser(null);
    clearAuthTokens();
  };

  return (
    <AuthContext.Provider value={{ user, token, login, logout, isLoading }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
