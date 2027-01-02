import { Component, Suspense, lazy, useEffect, useState, type ReactNode } from 'react';
import { Analytics } from '@vercel/analytics/react';
import { RouterProvider, Routes, useLocation, useNavigate } from './lib/router';
import { LanguageProvider } from './lib/i18n';
import { ThemeProvider } from './lib/theme';
import { AuthProvider, useAuth } from './lib/context/AuthContext';
import { CaseProvider } from './lib/context/CaseContext';
import { AppShell } from './components/layout/AppShell';
import { ToastProvider, Icon, Button, Skeleton } from './components/ui';
import { SignInCard } from './components/ui/sign-in-card';
import { fetchUserLocation } from './lib/locationApi';

// Route-level code splitting keeps the initial landing bundle lean
const Onboarding = lazy(() => import('./pages/Onboarding').then((m) => ({ default: m.Onboarding })));
const PortalPage = lazy(() => import('./pages/PortalPage').then((m) => ({ default: m.PortalPage })));
const SchemeDetailPage = lazy(() => import('./pages/SchemeDetailPage').then((m) => ({ default: m.SchemeDetailPage })));
const Dashboard = lazy(() => import('./pages/Dashboard').then((m) => ({ default: m.Dashboard })));
const Discover = lazy(() => import('./pages/Discover').then((m) => ({ default: m.Discover })));
const Eligibility = lazy(() => import('./pages/Eligibility').then((m) => ({ default: m.Eligibility })));
const SchemeCompare = lazy(() => import('./pages/SchemeCompare').then((m) => ({ default: m.SchemeCompare })));
const Applications = lazy(() => import('./pages/Applications').then((m) => ({ default: m.Applications })));
const ApplicationGuide = lazy(() => import('./pages/ApplicationGuide').then((m) => ({ default: m.ApplicationGuide })));
const DocumentVault = lazy(() => import('./pages/DocumentVault').then((m) => ({ default: m.DocumentVault })));
const SavedSchemes = lazy(() => import('./pages/SavedSchemes').then((m) => ({ default: m.SavedSchemes })));
const Notifications = lazy(() => import('./pages/Notifications').then((m) => ({ default: m.Notifications })));
const NewAssessment = lazy(() => import('./pages/Assessment').then((m) => ({ default: m.NewAssessment })));
const Upload = lazy(() => import('./pages/Assessment').then((m) => ({ default: m.Upload })));
const Processing = lazy(() => import('./pages/Assessment').then((m) => ({ default: m.Processing })));
const ExtractionReview = lazy(() => import('./pages/Assessment').then((m) => ({ default: m.ExtractionReview })));
const SchemeResults = lazy(() => import('./pages/SchemeResults').then((m) => ({ default: m.SchemeResults })));
const SchemeDetail = lazy(() => import('./pages/SchemeDetail').then((m) => ({ default: m.SchemeDetail })));
const Reviews = lazy(() => import('./pages/Reviews').then((m) => ({ default: m.Reviews })));
const Guidance = lazy(() => import('./pages/Guidance').then((m) => ({ default: m.Guidance })));
const PaymentHistoryPage = lazy(() => import('./pages/PaymentHistoryPage').then((m) => ({ default: m.PaymentHistoryPage })));
const AdminPaymentsPage = lazy(() => import('./pages/AdminPaymentsPage').then((m) => ({ default: m.AdminPaymentsPage })));
const Settings = lazy(() => import('./pages/Settings').then((m) => ({ default: m.Settings })));
const LiquidNavbarDemo = lazy(() => import('./pages/LiquidNavbarDemo').then((m) => ({ default: m.LiquidNavbarDemo })));
const PeakChartDemo = lazy(() => import('./pages/PeakChartDemo').then((m) => ({ default: m.PeakChartDemo })));
const PaymentFormDemo = lazy(() => import('./pages/PaymentFormDemo').then((m) => ({ default: m.PaymentFormDemo })));

function RouteFallback() {
  return (
    <div className="space-y-4 py-2" aria-busy="true" aria-label="Loading page">
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-4 w-96 max-w-full" />
      <div className="grid gap-4 pt-2 sm:grid-cols-2 lg:grid-cols-3">
        <Skeleton className="h-32" />
        <Skeleton className="h-32" />
        <Skeleton className="h-32" />
      </div>
    </div>
  );
}

function Shell404() {
  const navigate = useNavigate();
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center">
      <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-surface-sunken text-faint">
        <Icon name="alert" size={26} />
      </span>
      <p className="font-display text-xl font-semibold text-ink">Page not found</p>
      <p className="mt-2 max-w-sm text-sm text-muted">
        The page you requested does not exist or has been moved.
      </p>
      <Button variant="secondary" className="mt-5" onClick={() => navigate('/dashboard')}>
        Go to overview
      </Button>
    </div>
  );
}

const SHELL_ROUTES = [
  { path: '/dashboard', element: <Dashboard /> },
  { path: '/discover', element: <Discover /> },
  { path: '/portals/mahadbt', element: <PortalPage /> },
  { path: '/schemes/:schemeId', element: <SchemeDetailPage /> },
  { path: '/eligibility', element: <Eligibility /> },
  { path: '/compare', element: <SchemeCompare /> },
  { path: '/applications', element: <Applications /> },
  { path: '/guide', element: <ApplicationGuide /> },
  { path: '/vault', element: <DocumentVault /> },
  { path: '/saved', element: <SavedSchemes /> },
  { path: '/notifications', element: <Notifications /> },
  { path: '/assessment/new', element: <NewAssessment /> },
  { path: '/assessment/:id/upload', element: <Upload /> },
  { path: '/assessment/:id/processing', element: <Processing /> },
  { path: '/assessment/:id/extraction', element: <ExtractionReview /> },
  { path: '/assessment/:id/schemes', element: <SchemeResults /> },
  { path: '/assessment/:id/schemes/:sid', element: <SchemeDetail /> },
  { path: '/assessment/:id/guidance', element: <Guidance /> },
  { path: '/reviews', element: <Reviews /> },
  { path: '/payment/history', element: <PaymentHistoryPage /> },
  { path: '/admin/payments', element: <AdminPaymentsPage /> },
  { path: '/settings', element: <Settings /> },
  ...(import.meta.env.DEV
    ? [
        { path: '/demo/liquid-navbar', element: <LiquidNavbarDemo /> },
        { path: '/demo/peak-chart', element: <PeakChartDemo /> },
        { path: '/demo/payment-form', element: <PaymentFormDemo /> },
      ]
    : []),
];

function AuthedApp() {
  const { user, loading } = useAuth();
  const path = useLocation();
  const navigate = useNavigate();
  const [onboardingState, setOnboardingState] = useState<{
    userId: string;
    completed: boolean;
  } | null>(null);

  useEffect(() => {
    if (!user) {
      setOnboardingState(null);
      return;
    }
    let active = true;
    const syncLocation = (ev?: Event) => {
      const detail = (ev as CustomEvent<{ completed?: boolean }> | undefined)?.detail;
      if (typeof detail?.completed === 'boolean') {
        setOnboardingState({ userId: user.id, completed: detail.completed });
        return;
      }
      fetchUserLocation(user)
        .then((loc) => {
          if (active) {
            setOnboardingState({
              userId: user.id,
              completed: Boolean(loc?.onboarding_completed),
            });
          }
        })
        .catch(() => {
          if (active) setOnboardingState({ userId: user.id, completed: false });
        });
    };
    syncLocation();
    window.addEventListener('schemeguide_location_change', syncLocation);
    return () => {
      active = false;
      window.removeEventListener('schemeguide_location_change', syncLocation);
    };
  }, [user]);

  const resolvedForUser = Boolean(user && onboardingState?.userId === user.id);
  const needsOnboarding = resolvedForUser && !onboardingState?.completed;

  useEffect(() => {
    if (needsOnboarding && path === '/dashboard') {
      navigate('/onboarding', { replace: true });
    }
  }, [needsOnboarding, path, navigate]);

  if (loading) return null;
  if (!user) return <SignInCard />;

  // First-time onboarding runs full-screen outside the sidebar shell
  if (path === '/onboarding') {
    return (
      <Suspense fallback={<div className="min-h-screen bg-zinc-50/70 p-8"><RouteFallback /></div>}>
        <Onboarding />
      </Suspense>
    );
  }

  // Wait briefly on /dashboard only until onboarding_completed is known to prevent flash
  if (path === '/dashboard' && (!resolvedForUser || needsOnboarding)) {
    return (
      <div className="min-h-screen bg-zinc-50/70 p-8">
        <RouteFallback />
      </div>
    );
  }

  return (
    <AppShell>
      <Suspense fallback={<RouteFallback />}>
        <Routes routes={SHELL_ROUTES} fallback={<Shell404 />} />
      </Suspense>
    </AppShell>
  );
}

class AppErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div role="alert" className="flex min-h-[60vh] flex-col items-center justify-center px-6 text-center">
          <p className="font-display text-xl font-semibold text-ink">Something went wrong loading this view</p>
          <p className="mt-2 max-w-md text-sm text-muted">
            Please reload the page to retry. If the issue persists after a deployment update, clear cached site data.
          </p>
          <Button variant="secondary" className="mt-5" onClick={() => window.location.reload()}>
            Reload page
          </Button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <RouterProvider>
          <ToastProvider>
            <AuthProvider>
              <CaseProvider>
                <AppErrorBoundary>
                  <Routes
                    routes={[{ path: '/', element: <SignInCard /> }]}
                    fallback={<AuthedApp />}
                  />
                </AppErrorBoundary>
              </CaseProvider>
            </AuthProvider>
          </ToastProvider>
          <Analytics />
        </RouterProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
}
