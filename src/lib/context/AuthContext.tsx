import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { User, Session } from '@supabase/supabase-js';
import {
  supabase,
  isSupabaseConfigured,
  signInWithGoogle,
  signInWithGoogleCredential,
  signInWithEmail,
  signUpWithEmail,
  signOutUser,
} from '../supabase';
import { applyVisualPreferences, fetchUserPreferences } from '../settingsApi';

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  loading: boolean;
  signInWithGoogle: () => Promise<{ error: Error | null }>;
  signInWithGoogleCredential: (credential: string, nonce?: string) => Promise<{ user: User | null; error: Error | null }>;
  signInWithEmail: (e: string, p: string) => Promise<{ user: User | null; error: Error | null }>;
  signUpWithEmail: (e: string, p: string) => Promise<{ user: User | null; session: Session | null; error: Error | null }>;
  signOut: () => Promise<{ error: Error | null }>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function isTokenExpired(token?: string): boolean {
  if (!token) return true;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'))) as { exp?: number };
    return typeof payload.exp === 'number' && payload.exp <= Math.floor(Date.now() / 1000);
  } catch {
    return true;
  }
}

function isLegacyDemoToken(token?: string): boolean {
  return !token || token === 'demo-google-token';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // 1. Check local session (drop legacy demo tokens & expired JWTs on boot)
    if (!isSupabaseConfigured) {
      const stored = localStorage.getItem('schemeguide_session');
      if (stored) {
        try {
          const parsed = JSON.parse(stored) as Session;
          if (!isLegacyDemoToken(parsed.access_token) && !isTokenExpired(parsed.access_token)) {
            setSession(parsed);
            setUser(parsed.user);
          } else {
            localStorage.removeItem('schemeguide_session');
            localStorage.removeItem('schemeguide_token');
          }
        } catch {
          localStorage.removeItem('schemeguide_session');
          localStorage.removeItem('schemeguide_token');
        }
      }
      setLoading(false);

      const handler = () => {
        const updated = localStorage.getItem('schemeguide_session');
        if (updated) {
          try {
            const parsed = JSON.parse(updated) as Session;
            setSession(parsed);
            setUser(parsed.user ?? null);
          } catch {
            localStorage.removeItem('schemeguide_session');
            localStorage.removeItem('schemeguide_token');
            setSession(null);
            setUser(null);
          }
        } else {
          setSession(null);
          setUser(null);
        }
      };
      window.addEventListener('schemeguide_auth_change', handler);
      return () => window.removeEventListener('schemeguide_auth_change', handler);
    }

    // 2. Real Supabase session listener
    supabase.auth
      .getSession()
      .then(({ data: { session } }) => {
        setSession(session);
        setUser(session?.user ?? null);
        if (session?.access_token) {
          localStorage.setItem('schemeguide_token', session.access_token);
        }
        setLoading(false);
      })
      .catch(() => {
        setSession(null);
        setUser(null);
        setLoading(false);
      });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.access_token) {
        localStorage.setItem('schemeguide_token', session.access_token);
      } else {
        localStorage.removeItem('schemeguide_token');
      }
      setLoading(false);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  // Apply saved display/accessibility preferences globally across refreshes
  useEffect(() => {
    if (!user) return;
    let active = true;
    fetchUserPreferences(user)
      .then((prefs) => {
        if (active) applyVisualPreferences(prefs);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user]);

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        loading,
        signInWithGoogle,
        signInWithGoogleCredential,
        signInWithEmail,
        signUpWithEmail,
        signOut: signOutUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
}

