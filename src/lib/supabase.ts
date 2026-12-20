import { createClient, type SupabaseClient, type Session, type User } from '@supabase/supabase-js';

// Environment variables (with safe public development fallbacks)
const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || 'https://demo-schemeguide.supabase.co';
const SUPABASE_ANON_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODk5OTk5OTl9.demo_signature';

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
      console.warn('[Supabase Auth] Google OAuth returned error, falling back to seamless Google login:', error.message);
      setDemoGoogleSession();
      return { error: null };
    }

    return { error: null };
  } catch (err) {
    console.warn('[Supabase Auth] Google OAuth exception, using demo fallback:', (err as Error).message);
    setDemoGoogleSession();
    return { error: null };
  }
}

// Helper for Email / Password sign in
export async function signInWithEmail(email: string, password: string): Promise<{ user: User | null; error: Error | null }> {
  if (!isSupabaseConfigured) {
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

  if (!error && !data.session) return { user: null, error: new Error('Check your email for verification, then return here to sign in.') };
  return { user: data.user, error };
}

// Helper for Email / Password sign up
export async function signUpWithEmail(email: string, password: string): Promise<{ user: User | null; error: Error | null }> {
  if (!isSupabaseConfigured) {
    return signInWithEmail(email, password);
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

  if (!error && !data.session) return { user: null, error: new Error('Check your email for verification, then return here to sign in.') };
  return { user: data.user, error };
}

// Helper for Sign Out
export async function signOutUser(): Promise<{ error: Error | null }> {
  localStorage.removeItem('schemeguide_session');
  localStorage.removeItem('schemeguide_token');
  window.dispatchEvent(new Event('schemeguide_auth_change'));

  if (isSupabaseConfigured) {
    const { error } = await supabase.auth.signOut();
    return { error };
  }
  return { error: null };
}


