/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext, useEffect, useState } from 'react';
import axios from 'axios';
import { invalidateFieldSelectorCache } from '../components/FieldSelector';
import { API_URL } from '../config';
import { sendLogoutRequest } from './logoutRequest';
import { toast } from 'react-toastify';

// Send httpOnly auth cookie cross-origin (Vercel -> Render) alongside Bearer header during migration.
axios.defaults.withCredentials = true;
import { auth, googleProvider } from '../lib/firebase';
import { signInWithPopup, getAdditionalUserInfo, signOut } from 'firebase/auth';

export type UserRole = 'farmer' | 'agronomist' | 'admin';

export interface User {
  id: string;
  name: string;
  email?: string;
  phone: string;
  farmName?: string;
  location?: string;
  role: UserRole;
  plan?: string;
  preferences?: Record<string, unknown>;
  avatar?: string;
  expertise?: string;
  emailVerified?: boolean;
  phoneVerified?: boolean;
  isDemo?: boolean;
}

export interface RegisterData {
  name: string;
  email?: string;
  password: string;
  phone?: string;
  role?: UserRole;
  farmName?: string;
  location?: string;
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  login: (identifier: string, password: string, role?: UserRole) => Promise<User | undefined>;
  loginWithProvider: (
    provider: 'google' | 'microsoft' | 'apple',
    role?: UserRole,
    phone?: string
  ) => Promise<{ user: User | undefined; requiresOnboarding: boolean } | undefined>;
  logout: () => void;
  register: (data: RegisterData) => Promise<void>;
  completeOnboarding: (farmName: string, location: string) => Promise<void>;
  updateUserLocal: (next: Partial<User>) => void;
  isLoading: boolean;
  isAuthenticated: boolean;
  requiresOnboarding: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [requiresOnboarding, setRequiresOnboarding] = useState(false);

  // ── Token Expiry Verification (Fail-Closed in Production) ────────────────
  const isTokenExpired = (tokenStr: string | null): boolean => {
    if (!tokenStr) return true;
    const isDemoToken =
      tokenStr.startsWith('demo-') ||
      tokenStr.startsWith('mock-') ||
      tokenStr.includes('demo') ||
      tokenStr.includes('offline');

    if (isDemoToken) {
      // Never accept synthetic demo tokens in production builds
      if (!import.meta.env.DEV) return true;
      const loginTime = localStorage.getItem('agriflux-login-time');
      if (loginTime) {
        const elapsed = Date.now() - Number(loginTime);
        if (Number.isFinite(elapsed) && elapsed > 24 * 60 * 60 * 1000) {
          return true;
        }
      }
      return false;
    }
    try {
      const parts = tokenStr.split('.');
      if (parts.length !== 3) {
        return true; // Non-JWT tokens are rejected
      }
      const payload = JSON.parse(atob(parts[1]));
      if (payload && typeof payload.exp === 'number') {
        return Date.now() >= payload.exp * 1000;
      }
      return false;
    } catch {
      return true;
    }
  };

  // Restore session from localStorage on mount
  useEffect(() => {
    const savedToken = localStorage.getItem('agriflux-token');
    const savedUser = localStorage.getItem('agriflux-user');

    if (savedToken && savedUser) {
      if (isTokenExpired(savedToken)) {
        localStorage.removeItem('agriflux-token');
        localStorage.removeItem('agriflux-user');
        localStorage.removeItem('agriflux-login-time');
        invalidateFieldSelectorCache();
        setUser(null);
        setToken(null);
      } else {
        try {
          const parsedUser = JSON.parse(savedUser);
          setToken(savedToken);
          setUser(parsedUser);
          axios.defaults.headers.common['Authorization'] = `Bearer ${savedToken}`;
        } catch {
          localStorage.removeItem('agriflux-token');
          localStorage.removeItem('agriflux-user');
          localStorage.removeItem('agriflux-login-time');
        }
      }
    }
    setIsLoading(false);
  }, []);

  const handleAuthResponse = (data: { token: string; user: User }) => {
    setUser(data.user);
    setToken(data.token);
    localStorage.setItem('agriflux-token', data.token);
    localStorage.setItem('agriflux-user', JSON.stringify(data.user));
    localStorage.setItem('agriflux-login-time', Date.now().toString());
    axios.defaults.headers.common['Authorization'] = `Bearer ${data.token}`;
  };

  // ── Unified Login (Genuine Backend Authentication Only) ──────────────────
  const login = async (identifier: string, password: string) => {
    setIsLoading(true);
    const cleanId = identifier.trim();
    try {
      const response = await axios.post(
        `${API_URL}/auth/login`,
        {
          identifier: cleanId,
          password,
        },
        { timeout: 25000 }
      );
      handleAuthResponse(response.data);
      return response.data.user;
    } finally {
      setIsLoading(false);
    }
  };

  // ── Social / Google Login (With Account Merging) ──────────────────────────
  const loginWithProvider = async (
    provider: string,
    role: UserRole = 'farmer',
    phone?: string
  ): Promise<{ user: User | undefined; requiresOnboarding: boolean } | undefined> => {
    setIsLoading(true);
    try {
      if (provider === 'google') {
        const result = await signInWithPopup(auth, googleProvider);
        const firebaseUser = result.user;
        const additionalInfo = getAdditionalUserInfo(result);
        const idToken = await firebaseUser.getIdToken();

        try {
          const response = await axios.post(`${API_URL}/auth/social-login`, {
            idToken,
            role,
            phone: phone || '',
          });

          handleAuthResponse(response.data);

          const needsOnboarding = Boolean(response.data.isNewUser || additionalInfo?.isNewUser);
          setRequiresOnboarding(needsOnboarding);
          return { user: response.data.user as User | undefined, requiresOnboarding: needsOnboarding };
        } catch (backendErr) {
          if (import.meta.env.DEV) {
            const message = backendErr instanceof Error ? backendErr.message : String(backendErr);
            console.warn('Backend sync failed, using client session (dev mode):', message);
            const fallbackUser: User = {
              id: firebaseUser.uid,
              name: firebaseUser.displayName || 'Farmer',
              email: firebaseUser.email || '',
              phone: phone || '',
              role,
              avatar: firebaseUser.photoURL || '',
              emailVerified: firebaseUser.emailVerified,
              phoneVerified: !!phone,
            };
            handleAuthResponse({ token: idToken, user: fallbackUser });

            const needsOnboarding = Boolean(additionalInfo?.isNewUser);
            setRequiresOnboarding(needsOnboarding);
            return { user: fallbackUser, requiresOnboarding: needsOnboarding };
          } else {
            // In production, strictly reject login when backend verification fails
            throw backendErr;
          }
        }
      } else {
        throw new Error(`Provider "${provider}" is not supported.`);
      }
    } catch (error) {
      const err = error as { code?: string; message?: string };
      if (err.code !== 'auth/popup-closed-by-user' && err.code !== 'auth/cancelled-popup-request') {
        console.error(`${provider} login error:`, err.message);
      }
      throw error;
    } finally {
      setIsLoading(false);
    }
  };

  // ── Onboarding Completion (Persisted via PATCH /auth/profile) ─────────────
  const completeOnboarding = async (farmName: string, location: string) => {
    if (!user || !token) {
      throw new Error('Authentication session missing. Please sign in again.');
    }
    setIsLoading(true);
    try {
      const response = await axios.patch(
        `${API_URL}/auth/profile`,
        { farmName: farmName.trim(), location: location.trim() },
        { headers: { Authorization: `Bearer ${token}` }, timeout: 15000 }
      );
      if (!response.data?.success || !response.data?.user) {
        throw new Error(response.data?.message || 'Could not save farm details. Please try again.');
      }
      const serverUser: User = { ...user, ...response.data.user };
      setUser(serverUser);
      localStorage.setItem('agriflux-user', JSON.stringify(serverUser));
      setRequiresOnboarding(false);
    } finally {
      setIsLoading(false);
    }
  };

  // ── Registration ─────────────────────────────────────────────────────────
  const register = async (data: RegisterData) => {
    setIsLoading(true);
    try {
      const response = await axios.post(`${API_URL}/auth/register`, data, { timeout: 25000 });
      handleAuthResponse(response.data);
      toast.info(
        'Account created! Visit Settings → Security to save 8 free offline recovery codes.'
      );
    } catch (error) {
      if (axios.isAxiosError(error)) {
        console.error('Registration error:', error.response?.data?.message || error.message);
      }
      throw error;
    } finally {
      setIsLoading(false);
    }
  };

  // ── Logout ────────────────────────────────────────────────────────────────
  const logout = () => {
    // 1. Capture active token BEFORE clearing storage and global axios Authorization header
    const activeToken =
      token ||
      localStorage.getItem('agriflux-token') ||
      sessionStorage.getItem('agriflux-token') ||
      null;

    // 2. Synchronously reset user state and purge storage immediately to prevent redirect race conditions
    invalidateFieldSelectorCache();
    setUser(null);
    setToken(null);
    setRequiresOnboarding(false);
    localStorage.removeItem('agriflux-token');
    localStorage.removeItem('agriflux-user');
    localStorage.removeItem('agriflux-login-time');
    sessionStorage.removeItem('agriflux-token');
    sessionStorage.removeItem('agriflux-user');
    sessionStorage.removeItem('agriflux-login-time');

    // 3. Delete global header and send captured token explicitly for server-side tokenVersion revocation
    try {
      sendLogoutRequest(API_URL, activeToken).catch(() => {});
    } catch {
      // safe fallback
    }
    try {
      if (auth && typeof signOut === 'function') {
        signOut(auth).catch(() => {});
      }
    } catch {
      // safe fallback
    }
  };

  const updateUserLocal = (next: Partial<User>) => {
    setUser((prev) => {
      if (!prev) return prev;
      const merged = { ...prev, ...next };
      localStorage.setItem('agriflux-user', JSON.stringify(merged));
      return merged;
    });
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        login,
        loginWithProvider,
        logout,
        register,
        completeOnboarding,
        updateUserLocal,
        isLoading,
        isAuthenticated: !!user && !!token,
        requiresOnboarding,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};
