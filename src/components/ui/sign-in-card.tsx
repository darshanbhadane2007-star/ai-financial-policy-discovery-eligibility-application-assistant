import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence, useMotionValue, useTransform } from 'framer-motion';
import { ArrowRight, X, Mail, Lock, Eye, EyeClosed } from 'lucide-react';
import { useNavigate } from '../../lib/router';
import { useAuth } from '../../lib/context/AuthContext';
import {
  GOOGLE_CLIENT_ID,
  createGoogleNoncePair,
  isSupabaseConfigured,
  resendConfirmationEmail,
  sendPasswordResetEmail,
} from '../../lib/supabase';

function formatAuthError(msg: string): string {
  if (/provider is not enabled|unsupported provider/i.test(msg)) {
    return 'Google sign-in is not enabled in Supabase yet. Enable Google under Supabase Dashboard → Authentication → Providers → Google, or sign in with email above.';
  }
  return msg;
}
import { HeroSection } from './hero-section';
import { LandingSections } from './landing-sections';
import { cx } from './index';

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (cfg: {
            client_id: string;
            nonce?: string;
            callback: (res: { credential?: string }) => void;
          }) => void;
          renderButton: (el: HTMLElement, opts: Record<string, string | number>) => void;
        };
      };
    };
  }
}

function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      type={type}
      className={cx(
        'flex h-9 w-full min-w-0 rounded-md border bg-transparent px-3 py-1 text-base shadow-xs outline-none transition-[color,box-shadow]',
        'placeholder:text-white/30 file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium',
        'disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm',
        'focus-visible:ring-[3px]',
        className,
      )}
      {...props}
    />
  );
}

export function SignInCard() {
  const navigate = useNavigate();
  const { user, loading, signInWithEmail, signUpWithEmail, signInWithGoogle, signInWithGoogleCredential, signOut } = useAuth();
  const googleBtnRef = useRef<HTMLDivElement>(null);
  const [gisReady, setGisReady] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSignUp, setIsSignUp] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);
  const [focusedInput, setFocusedInput] = useState<string | null>(null);
  const [rememberMe, setRememberMe] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);

  // Capture any OAuth / email-link error from URL hash or query and open modal so the user sees it
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sources = [window.location.hash.replace(/^#/, ''), window.location.search.replace(/^\?/, '')];
    for (const raw of sources) {
      if (raw && raw.includes('error=')) {
        const params = new URLSearchParams(raw);
        const desc = params.get('error_description') || params.get('error');
        if (desc) {
          setAuthError(desc);
          setIsModalOpen(true);
          break;
        }
      }
    }
  }, []);

  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);
  const rotateX = useTransform(mouseY, [-300, 300], [10, -10]);
  const rotateY = useTransform(mouseX, [-300, 300], [-10, 10]);

  const handleMouseMove = (e: React.MouseEvent) => {
    const rect = e.currentTarget.getBoundingClientRect();
    mouseX.set(e.clientX - rect.left - rect.width / 2);
    mouseY.set(e.clientY - rect.top - rect.height / 2);
  };

  const handleMouseLeave = () => {
    mouseX.set(0);
    mouseY.set(0);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthNotice(null);
    setNeedsConfirmation(false);

    const targetEmail = email.trim();
    if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
      setAuthError('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setAuthError('Please enter your password.');
      return;
    }
    if (isSignUp && password.length < 6) {
      setAuthError('Password must be at least 6 characters long.');
      return;
    }

    setIsLoading(true);
    try {
      if (isSignUp) {
        const { user: createdUser, session, error } = await signUpWithEmail(targetEmail, password);
        if (error) {
          setAuthError(error.message);
        } else if (!session && Array.isArray(createdUser?.identities) && createdUser.identities.length === 0) {
          setAuthError('An account with this email already exists. Try signing in or click Forgot password.');
        } else if (!session) {
          setNeedsConfirmation(true);
          setAuthNotice(`Verification link sent to ${targetEmail}. Open your inbox (and spam folder) to confirm before signing in.`);
        } else {
          navigate('/dashboard');
        }
      } else {
        const { error } = await signInWithEmail(targetEmail, password);
        if (error) {
          if (/email not confirmed/i.test(error.message)) {
            setNeedsConfirmation(true);
            setAuthError('Your email is not confirmed yet. Check your inbox for the verification link or resend it below.');
          } else if (/invalid login credentials/i.test(error.message)) {
            setAuthError("Invalid email or password. If you haven't created an account yet, click 'Sign up' below.");
          } else {
            setAuthError(error.message);
          }
        } else {
          navigate('/dashboard');
        }
      }
    } catch (err) {
      setAuthError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleResendConfirmation = async () => {
    const targetEmail = email.trim();
    if (!targetEmail) {
      setAuthError('Enter your email address first to resend the confirmation link.');
      return;
    }
    setIsLoading(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const { error } = await resendConfirmationEmail(targetEmail);
      if (error) {
        setAuthError(error.message);
      } else {
        setAuthNotice(`Confirmation email resent to ${targetEmail}. Check your inbox and spam folder.`);
      }
    } catch (err) {
      setAuthError((err as Error).message || 'Could not resend confirmation email.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    const targetEmail = email.trim();
    if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
      setAuthNotice(null);
      setAuthError('Enter your email address above, then click Forgot password.');
      return;
    }
    setIsLoading(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const { error } = await sendPasswordResetEmail(targetEmail);
      if (error) {
        setAuthError(error.message);
      } else {
        setAuthNotice(`Password reset link sent to ${targetEmail}. Check your inbox and spam folder.`);
      }
    } catch (err) {
      setAuthError((err as Error).message || 'Could not send password reset email.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setIsLoading(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const { error } = await signInWithGoogle();
      if (error) {
        setAuthError(formatAuthError(error.message));
        setIsLoading(false);
      } else if (!isSupabaseConfigured) {
        navigate('/dashboard');
      }
    } catch (err) {
      setAuthError((err as Error).message);
      setIsLoading(false);
    }
  };

  // Load Google Identity Services only when the sign-in modal opens
  useEffect(() => {
    if (!isModalOpen || !GOOGLE_CLIENT_ID) return;
    let cancelled = false;

    const initGis = async () => {
      if (cancelled || !window.google?.accounts?.id || !googleBtnRef.current) return;
      const { rawNonce, hashedNonce } = isSupabaseConfigured
        ? await createGoogleNoncePair()
        : { rawNonce: undefined, hashedNonce: undefined };
      if (cancelled || !window.google?.accounts?.id || !googleBtnRef.current) return;
      window.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        ...(hashedNonce ? { nonce: hashedNonce } : {}),
        callback: async (response) => {
          if (!response.credential) {
            setAuthError('Google sign-in returned no credential.');
            return;
          }
          setIsLoading(true);
          setAuthError(null);
          setAuthNotice(null);
          const { error } = await signInWithGoogleCredential(response.credential, rawNonce);
          if (error) {
            setAuthError(formatAuthError(error.message));
            setIsLoading(false);
          } else {
            navigate('/dashboard', { replace: true });
          }
        },
      });
      googleBtnRef.current.innerHTML = '';
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'outline',
        size: 'large',
        text: 'continue_with',
        width: 320,
      });
      setGisReady(true);
    };

    if (window.google?.accounts?.id) {
      initGis();
      return () => {
        cancelled = true;
      };
    }

    const existing = document.querySelector<HTMLScriptElement>('script[src="https://accounts.google.com/gsi/client"]');
    if (existing) {
      existing.addEventListener('load', initGis);
      return () => {
        cancelled = true;
        existing.removeEventListener('load', initGis);
      };
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = initGis;
    script.onerror = () => setGisReady(false);
    document.head.appendChild(script);

    return () => {
      cancelled = true;
    };
  }, [isModalOpen, signInWithGoogleCredential, navigate]);

  const handlePrimaryAction = (query?: string) => {
    if (user && !loading) {
      navigate(query ? `/dashboard?q=${encodeURIComponent(query)}` : '/dashboard');
    } else {
      setIsModalOpen(true);
    }
  };

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-white text-black">
      <HeroSection
        isSignedIn={Boolean(user && !loading)}
        onSignIn={() => setIsModalOpen(true)}
        onSignOut={() => signOut()}
        onCheckEligibility={handlePrimaryAction}
      />

      {/* Vertical scrollable details */}
      <main>
        <LandingSections isSignedIn={Boolean(user && !loading)} onPrimaryAction={handlePrimaryAction} />
      </main>

      {/* Auth Modal Overlay */}
      <AnimatePresence>
        {isModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            role="dialog"
            aria-modal="true"
            aria-label={isSignUp ? 'Create Account' : 'Sign In'}
            onKeyDown={(e) => { if (e.key === 'Escape') setIsModalOpen(false); }}
            className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/60 p-6 backdrop-blur-md"
          >
            <button
              onClick={() => setIsModalOpen(false)}
              aria-label="Close sign in dialog"
              className="absolute right-6 top-6 z-50 rounded-full bg-white/10 p-2 text-white/70 transition hover:bg-white/20 hover:text-white"
            >
              <X size={20} />
            </button>
            
            {/* The Glass Auth Card */}
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              transition={{ duration: 0.4, type: 'spring', bounce: 0.4 }}
              className="relative w-full max-w-sm"
              style={{ perspective: 1500 }}
            >
              <motion.div
                style={{ rotateX, rotateY }}
                onMouseMove={handleMouseMove}
                onMouseLeave={handleMouseLeave}
                whileHover={{ z: 10 } as any}
                className="relative"
              >
                <div className="group relative">
            {/* Animated border glow */}
            <motion.div
              className="pointer-events-none absolute -inset-[1px] rounded-2xl opacity-20"
              animate={{
                boxShadow: [
                  '0 0 10px 2px rgba(255,255,255,0.03)',
                  '0 0 15px 5px rgba(255,255,255,0.05)',
                  '0 0 10px 2px rgba(255,255,255,0.03)',
                ],
                opacity: [0.2, 0.4, 0.2],
              }}
              transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut', repeatType: 'mirror' }}
            />

            {/* Traveling light beams */}
            <div className="pointer-events-none absolute -inset-[1px] overflow-hidden rounded-2xl">
              {/* Top beam */}
              <motion.div
                className="absolute top-0 left-0 h-[3px] w-[50%] bg-gradient-to-r from-transparent via-white to-transparent opacity-70"
                animate={{ left: ['-50%', '100%'], opacity: [0.3, 0.7, 0.3], filter: ['blur(1px)', 'blur(2.5px)', 'blur(1px)'] }}
                transition={{
                  left: { duration: 2.5, ease: 'easeInOut', repeat: Infinity, repeatDelay: 1 },
                  opacity: { duration: 1.2, repeat: Infinity, repeatType: 'mirror' },
                  filter: { duration: 1.5, repeat: Infinity, repeatType: 'mirror' },
                }}
              />
              {/* Right beam */}
              <motion.div
                className="absolute top-0 right-0 h-[50%] w-[3px] bg-gradient-to-b from-transparent via-white to-transparent opacity-70"
                animate={{ top: ['-50%', '100%'], opacity: [0.3, 0.7, 0.3], filter: ['blur(1px)', 'blur(2.5px)', 'blur(1px)'] }}
                transition={{
                  top: { duration: 2.5, ease: 'easeInOut', repeat: Infinity, repeatDelay: 1, delay: 0.6 },
                  opacity: { duration: 1.2, repeat: Infinity, repeatType: 'mirror', delay: 0.6 },
                  filter: { duration: 1.5, repeat: Infinity, repeatType: 'mirror', delay: 0.6 },
                }}
              />
              {/* Bottom beam */}
              <motion.div
                className="absolute bottom-0 right-0 h-[3px] w-[50%] bg-gradient-to-r from-transparent via-white to-transparent opacity-70"
                animate={{ right: ['-50%', '100%'], opacity: [0.3, 0.7, 0.3], filter: ['blur(1px)', 'blur(2.5px)', 'blur(1px)'] }}
                transition={{
                  right: { duration: 2.5, ease: 'easeInOut', repeat: Infinity, repeatDelay: 1, delay: 1.2 },
                  opacity: { duration: 1.2, repeat: Infinity, repeatType: 'mirror', delay: 1.2 },
                  filter: { duration: 1.5, repeat: Infinity, repeatType: 'mirror', delay: 1.2 },
                }}
              />
              {/* Left beam */}
              <motion.div
                className="absolute bottom-0 left-0 h-[50%] w-[3px] bg-gradient-to-b from-transparent via-white to-transparent opacity-70"
                animate={{ bottom: ['-50%', '100%'], opacity: [0.3, 0.7, 0.3], filter: ['blur(1px)', 'blur(2.5px)', 'blur(1px)'] }}
                transition={{
                  bottom: { duration: 2.5, ease: 'easeInOut', repeat: Infinity, repeatDelay: 1, delay: 1.8 },
                  opacity: { duration: 1.2, repeat: Infinity, repeatType: 'mirror', delay: 1.8 },
                  filter: { duration: 1.5, repeat: Infinity, repeatType: 'mirror', delay: 1.8 },
                }}
              />

              {/* Corner sparks */}
              {[
                { pos: 'top-0 left-0', size: 'h-[5px] w-[5px]', op: 0.4, dur: 2, delay: 0 },
                { pos: 'top-0 right-0', size: 'h-[8px] w-[8px]', op: 0.6, dur: 2.4, delay: 0.5 },
                { pos: 'bottom-0 right-0', size: 'h-[8px] w-[8px]', op: 0.6, dur: 2.2, delay: 1 },
                { pos: 'bottom-0 left-0', size: 'h-[5px] w-[5px]', op: 0.4, dur: 2.3, delay: 1.5 },
              ].map(({ pos, size, op, dur, delay }) => (
                <motion.div
                  key={pos}
                  className={cx('absolute rounded-full blur-[2px]', size, pos)}
                  style={{ backgroundColor: `rgba(255,255,255,${op})` }}
                  animate={{ opacity: [0.2, 0.4, 0.2] }}
                  transition={{ duration: dur, repeat: Infinity, repeatType: 'mirror', delay }}
                />
              ))}
            </div>

            {/* Glass card */}
            <div className="relative overflow-hidden rounded-2xl border border-white/[0.05] bg-black/40 p-6 shadow-2xl backdrop-blur-xl">
              {/* Inner grid pattern */}
              <div
                className="pointer-events-none absolute inset-0 opacity-[0.03]"
                style={{
                  backgroundImage:
                    'linear-gradient(135deg, white 0.5px, transparent 0.5px), linear-gradient(45deg, white 0.5px, transparent 0.5px)',
                  backgroundSize: '30px 30px',
                }}
              />

              {/* Header */}
              <div className="mb-5 space-y-1 text-center">
                <motion.div
                  initial={{ scale: 0.5, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', duration: 0.8 }}
                  className="relative mx-auto flex h-12 w-12 items-center justify-center overflow-hidden rounded-xl border border-white/10 shadow-lg"
                >
                  <img src="/logo.svg" alt="SchemeGuide Logo" className="h-full w-full object-contain p-1" />
                </motion.div>

                <motion.h2
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.2 }}
                  className="bg-gradient-to-b from-white to-white/80 bg-clip-text text-xl font-bold text-transparent"
                >
                  {isSignUp ? 'Create Account' : 'Welcome Back'}
                </motion.h2>

                <motion.p
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 0.3 }}
                  className="text-xs text-white/60"
                >
                  {isSignUp ? 'Sign up to check eligibility & save schemes' : 'Sign in to continue to SchemeGuide'}
                </motion.p>
              </div>

              {/* Form */}
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-3">
                  {/* Email */}
                  <motion.div
                    className={cx('relative', focusedInput === 'email' ? 'z-10' : '')}
                    whileHover={{ scale: 1.01 }}
                    transition={{ type: 'spring', stiffness: 400, damping: 25 }}
                  >
                    <div className="relative flex items-center overflow-hidden rounded-lg">
                      <Mail
                        className={cx(
                          'absolute left-3 h-4 w-4 transition-all duration-300',
                          focusedInput === 'email' ? 'text-white' : 'text-white/40',
                        )}
                      />
                      <Input
                        type="email"
                        autoComplete="email"
                        required
                        placeholder="Email address"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        onFocus={() => setFocusedInput('email')}
                        onBlur={() => setFocusedInput(null)}
                        className="w-full border-transparent bg-white/5 pl-10 pr-3 text-white transition-all duration-300 placeholder:text-white/30 focus-visible:border-white/20 focus-visible:bg-white/10 focus-visible:ring-white/10"
                      />
                      {focusedInput === 'email' && (
                        <motion.div
                          layoutId="input-highlight"
                          className="absolute inset-0 -z-10 bg-white/5"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.2 }}
                        />
                      )}
                    </div>
                  </motion.div>

                  {/* Password */}
                  <motion.div
                    className={cx('relative', focusedInput === 'password' ? 'z-10' : '')}
                    whileHover={{ scale: 1.01 }}
                    transition={{ type: 'spring', stiffness: 400, damping: 25 }}
                  >
                    <div className="relative flex items-center overflow-hidden rounded-lg">
                      <Lock
                        className={cx(
                          'absolute left-3 h-4 w-4 transition-all duration-300',
                          focusedInput === 'password' ? 'text-white' : 'text-white/40',
                        )}
                      />
                      <Input
                        type={showPassword ? 'text' : 'password'}
                        autoComplete={isSignUp ? 'new-password' : 'current-password'}
                        required
                        minLength={isSignUp ? 6 : undefined}
                        placeholder="Password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        onFocus={() => setFocusedInput('password')}
                        onBlur={() => setFocusedInput(null)}
                        className="w-full border-transparent bg-white/5 pl-10 pr-10 text-white transition-all duration-300 placeholder:text-white/30 focus-visible:border-white/20 focus-visible:bg-white/10 focus-visible:ring-white/10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3 cursor-pointer"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? (
                          <Eye className="h-4 w-4 text-white/40 transition-colors duration-300 hover:text-white" />
                        ) : (
                          <EyeClosed className="h-4 w-4 text-white/40 transition-colors duration-300 hover:text-white" />
                        )}
                      </button>
                      {focusedInput === 'password' && (
                        <motion.div
                          layoutId="input-highlight"
                          className="absolute inset-0 -z-10 bg-white/5"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.2 }}
                        />
                      )}
                    </div>
                  </motion.div>
                </div>

                {/* Remember + forgot */}
                <div className="flex items-center justify-between pt-1">
                  <div className="flex items-center space-x-2">
                    <div className="relative">
                      <input
                        id="remember-me"
                        type="checkbox"
                        checked={rememberMe}
                        onChange={() => setRememberMe(!rememberMe)}
                        className="h-4 w-4 appearance-none rounded border border-white/20 bg-white/5 transition-all duration-200 checked:border-white checked:bg-white focus:outline-none focus:ring-1 focus:ring-white/30"
                      />
                      {rememberMe && (
                        <motion.div
                          initial={{ opacity: 0, scale: 0.5 }}
                          animate={{ opacity: 1, scale: 1 }}
                          className="pointer-events-none absolute inset-0 flex items-center justify-center text-black"
                        >
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            width="12"
                            height="12"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="3"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                        </motion.div>
                      )}
                    </div>
                    <label htmlFor="remember-me" className="text-xs text-white/60 transition-colors duration-200 hover:text-white/80">
                      Remember me
                    </label>
                  </div>

                  <button
                    type="button"
                    onClick={handleForgotPassword}
                    disabled={isLoading}
                    className="text-xs text-white/60 transition-colors duration-200 hover:text-white disabled:opacity-50"
                  >
                    Forgot password?
                  </button>
                </div>

                {/* Auth Notice / Error Banners */}
                {authNotice && (
                  <div className="mt-3 rounded-lg border border-emerald-400/30 bg-emerald-500/10 p-2.5 text-center text-xs text-emerald-200">
                    {authNotice}
                  </div>
                )}
                {authError && (
                  <div className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 p-2.5 text-center text-xs text-red-300">
                    {authError}
                  </div>
                )}
                {needsConfirmation && (
                  <button
                    type="button"
                    onClick={handleResendConfirmation}
                    disabled={isLoading}
                    className="mt-1 w-full rounded-lg border border-white/20 bg-white/5 py-1.5 text-xs font-medium text-white transition hover:bg-white/10 disabled:opacity-50"
                  >
                    Resend confirmation email
                  </button>
                )}

                {/* Submit */}
                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  type="submit"
                  disabled={isLoading}
                  className="group/button relative mt-5 w-full"
                >
                  <div className="absolute inset-0 rounded-lg bg-white/10 opacity-0 blur-lg transition-opacity duration-300 group-hover/button:opacity-70" />
                  <div className="relative flex h-10 items-center justify-center overflow-hidden rounded-lg bg-white font-medium text-black transition-all duration-300">
                    <motion.div
                      className="absolute inset-0 -z-10 bg-gradient-to-r from-white/0 via-white/30 to-white/0"
                      animate={{ x: ['-100%', '100%'] }}
                      transition={{ duration: 1.5, ease: 'easeInOut', repeat: Infinity, repeatDelay: 1 }}
                      style={{ opacity: isLoading ? 1 : 0, transition: 'opacity 0.3s ease' }}
                    />
                    <AnimatePresence mode="wait">
                      {isLoading ? (
                        <motion.div
                          key="loading"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                        >
                          <div className="h-4 w-4 animate-spin rounded-full border-2 border-black/70 border-t-transparent" />
                        </motion.div>
                      ) : (
                        <motion.span
                          key="label"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          className="flex items-center gap-1 text-sm font-medium"
                        >
                          {isSignUp ? 'Create Account' : 'Sign In'}
                          <ArrowRight className="h-3 w-3 transition-transform duration-300 group-hover/button:translate-x-1" />
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </div>
                </motion.button>

                {/* Divider */}
                <div className="relative mb-5 mt-2 flex items-center">
                  <div className="flex-grow border-t border-white/5" />
                  <motion.span
                    className="mx-3 text-xs text-white/40"
                    animate={{ opacity: [0.7, 0.9, 0.7] }}
                    transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
                  >
                    or
                  </motion.span>
                  <div className="flex-grow border-t border-white/5" />
                </div>

                {/* Google Identity Services button (official) + fallback */}
                <div ref={googleBtnRef} className={cx('flex w-full justify-center', !gisReady && 'hidden')} />
                {!gisReady && (
                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={isLoading}
                  className="group/google relative w-full"
                >
                  <div className="absolute inset-0 rounded-lg bg-white/5 opacity-0 blur transition-opacity duration-300 group-hover/google:opacity-70" />
                  <div className="relative flex h-10 items-center justify-center gap-2 overflow-hidden rounded-lg border border-white/10 bg-white/5 font-medium text-white transition-all duration-300 hover:border-white/20">
                    <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" />
                      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                    </svg>
                    <span className="text-xs text-white/80 transition-colors duration-300 group-hover/google:text-white">
                      Continue with Google
                    </span>
                    <motion.div
                      className="absolute inset-0 bg-gradient-to-r from-white/0 via-white/5 to-white/0"
                      initial={{ x: '-100%' }}
                      whileHover={{ x: '100%' }}
                      transition={{ duration: 1, ease: 'easeInOut' }}
                    />
                  </div>
                </motion.button>
                )}

                {/* Sign up toggle */}
                <motion.p
                  className="mt-4 text-center text-xs text-white/60"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 0.5 }}
                >
                  {isSignUp ? 'Already have an account?' : "Don't have an account?"}{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setIsSignUp(!isSignUp);
                      setAuthError(null);
                      setAuthNotice(null);
                      setNeedsConfirmation(false);
                    }}
                    className="group/signup relative inline-block font-medium text-white transition-colors duration-300 hover:text-white/70 underline underline-offset-2"
                  >
                    {isSignUp ? 'Sign in' : 'Sign up'}
                  </button>
                </motion.p>
              </form>
            </div>
          </div>
        </motion.div>
          </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
