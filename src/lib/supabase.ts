import { createClient, type SupabaseClient, type Session, type User } from '@supabase/supabase-js';

// Environment variables (with safe public development fallbacks)
const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || 'https://demo-schemeguide.supabase.co';
const SUPABASE_ANON_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODk5OTk5OTl9.demo_signature';

export const GOOGLE_CLIENT_ID =
  import.meta.env.VITE_GOOGLE_CLIENT_ID ||
  '964529799745-jh023ggeghmajfv4dv4f9vkhjgainfkh.apps.googleusercontent.com';

export const isSupabaseConfigured =
  Boolean(import.meta.env.VITE_SUPABASE_URL) &&
  Boolean(import.meta.env.VITE_SUPABASE_ANON_KEY) &&
  !import.meta.env.VITE_SUPABASE_URL.includes('demo-schemeguide');

export const supabase: SupabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

// Helper to establish a demo Google session (fallback when OAuth provider is not configured)
export function setDemoGoogleSession(): { user: User; session: Session } {
  const mockUser: User = {
    id: 'demo-google-user-001',
    app_metadata: { provider: 'google' },
    user_metadata: { full_name: 'Google User', avatar_url: 'https://lh3.googleusercontent.com/a/default-user' },
    aud: 'authenticated',
    created_at: new Date().toISOString(),
    email: 'user.google@gmail.com',
  };
  const mockSession: Session = {
    access_token: 'demo-google-token',
    token_type: 'bearer',
    expires_in: 3600,
    refresh_token: 'demo-refresh',
    user: mockUser,
  };
  localStorage.setItem('schemeguide_session', JSON.stringify(mockSession));
  localStorage.setItem('schemeguide_token', mockSession.access_token);
  window.dispatchEvent(new Event('schemeguide_auth_change'));
  return { user: mockUser, session: mockSession };
}

// Helper for Google OAuth sign in
export async function signInWithGoogle(): Promise<{ error: Error | null }> {
  if (!isSupabaseConfigured) {
    if (!import.meta.env.DEV) {
      return { error: new Error('Authentication service is not configured.') };
    }
    setDemoGoogleSession();
    return { error: null };
  }

  try {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/dashboard`,
      },
    });

    if (error) {
      console.warn('[Supabase Auth] Google OAuth returned error:', error.message);
      return { error };
    }

    return { error: null };
  } catch (err) {
    const authErr = err instanceof Error ? err : new Error('Google sign-in failed');
    console.warn('[Supabase Auth] Google OAuth exception:', authErr.message);
    return { error: authErr };
  }
}

// Helper for Email / Password sign in
export async function signInWithEmail(email: string, password: string): Promise<{ user: User | null; error: Error | null }> {
  if (!isSupabaseConfigured) {
    if (!import.meta.env.DEV) {
      return { user: null, error: new Error('Authentication service is not configured.') };
    }
    const mockUser: User = {
      id: `user_${Date.now()}`,
      app_metadata: {},
      user_metadata: { full_name: email.split('@')[0] },
      aud: 'authenticated',
      created_at: new Date().toISOString(),
      email,
    };
    const mockSession: Session = {
      access_token: `demo_token_${Date.now()}`,
      token_type: 'bearer',
      expires_in: 3600,
      refresh_token: 'demo-refresh',
      user: mockUser,
    };
    localStorage.setItem('schemeguide_session', JSON.stringify(mockSession));
    localStorage.setItem('schemeguide_token', mockSession.access_token);
    window.dispatchEvent(new Event('schemeguide_auth_change'));
    return { user: mockUser, error: null };
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (data?.session) {
    localStorage.setItem('schemeguide_token', data.session.access_token);
  }

  return { user: data.user, error };
}

// Helper for Email / Password sign up
export async function signUpWithEmail(
  email: string,
  password: string
): Promise<{ user: User | null; session: Session | null; error: Error | null }> {
  if (!isSupabaseConfigured) {
    if (!import.meta.env.DEV) {
      return { user: null, session: null, error: new Error('Authentication service is not configured.') };
    }
    const res = await signInWithEmail(email, password);
    return { ...res, session: res.user ? ({ user: res.user } as Session) : null };
  }

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${window.location.origin}/dashboard`,
    },
  });

  if (data?.session) {
    localStorage.setItem('schemeguide_token', data.session.access_token);
  }

  return { user: data.user, session: data.session, error };
}

export async function resendConfirmationEmail(email: string): Promise<{ error: Error | null }> {
  if (!isSupabaseConfigured) {
    return { error: new Error('Email verification requires Supabase Auth configuration.') };
  }
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email,
    options: { emailRedirectTo: `${window.location.origin}/dashboard` },
  });
  return { error };
}

export async function sendPasswordResetEmail(email: string): Promise<{ error: Error | null }> {
  if (!isSupabaseConfigured) {
    return { error: new Error('Password reset requires Supabase Auth configuration.') };
  }
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/settings?tab=security`,
  });
  return { error };
}

/** Generate raw + SHA-256 hashed nonce pair required by Supabase Google ID token checks. */
export async function createGoogleNoncePair(): Promise<{ rawNonce: string; hashedNonce: string }> {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const rawNonce = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawNonce));
  const hashedNonce = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  return { rawNonce, hashedNonce };
}

// Exchange a Google Identity Services ID token (real Google Sign-In)
export async function signInWithGoogleCredential(
  credential: string,
  nonce?: string
): Promise<{ user: User | null; error: Error | null }> {
  if (!credential) {
    return { user: null, error: new Error('Missing Google credential token') };
  }

  if (isSupabaseConfigured) {
    const { data, error } = await supabase.auth.signInWithIdToken({
      provider: 'google',
      token: credential,
      ...(nonce ? { nonce } : {}),
    });
    if (data?.session?.access_token) {
      localStorage.setItem('schemeguide_token', data.session.access_token);
    }
    return { user: data.user, error };
  }

  if (!import.meta.env.DEV) {
    return { user: null, error: new Error('Authentication service is not configured.') };
  }

  // Dev-only UI session backed by Google Sign-In token when Supabase is not configured.
  // Backend protected payment routes still verify tokens server-side and fail closed without Supabase.
  try {
    const payloadPart = credential.split('.')[1];
    if (!payloadPart) throw new Error('Invalid Google ID token');
    const bytes = Uint8Array.from(atob(payloadPart.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    const json = new TextDecoder().decode(bytes);
    const claims = JSON.parse(json) as {
      sub?: string;
      email?: string;
      name?: string;
      picture?: string;
      exp?: number;
    };
    const user: User = {
      id: claims.sub || 'google-user',
      app_metadata: { provider: 'google' },
      user_metadata: {
        full_name: claims.name || claims.email?.split('@')[0] || 'Google User',
        avatar_url: claims.picture || '',
      },
      aud: 'authenticated',
      created_at: new Date().toISOString(),
      email: claims.email,
    };
    const session: Session = {
      access_token: credential,
      token_type: 'bearer',
      expires_in: claims.exp ? Math.max(0, claims.exp - Math.floor(Date.now() / 1000)) : 3600,
      refresh_token: '',
      user,
    };
    localStorage.setItem('schemeguide_session', JSON.stringify(session));
    localStorage.setItem('schemeguide_token', credential);
    window.dispatchEvent(new Event('schemeguide_auth_change'));
    return { user, error: null };
  } catch (err) {
    return { user: null, error: err instanceof Error ? err : new Error('Failed to parse Google token') };
  }
}

// Helper for Sign Out
export async function signOutUser(): Promise<{ error: Error | null }> {
  localStorage.removeItem('schemeguide_session');
  localStorage.removeItem('schemeguide_token');
  localStorage.removeItem('schemeguide_compare');
  localStorage.removeItem('schemeguide_eligibility_draft');
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const k = localStorage.key(i);
    if (k && /^schemeguide_(saved|assessments|applications|notifications)_v2/.test(k)) {
      localStorage.removeItem(k);
    }
  }
  window.dispatchEvent(new Event('schemeguide_auth_change'));

  if (isSupabaseConfigured) {
    const { error } = await supabase.auth.signOut();
    return { error };
  }
  return { error: null };
}

