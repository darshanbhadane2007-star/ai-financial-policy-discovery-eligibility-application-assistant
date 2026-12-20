
import { RouterProvider, Routes, useNavigate, useLocation } from './lib/router';
import { AuthProvider, useAuth } from './lib/context/AuthContext';
import { CaseProvider } from './lib/context/CaseContext';
import { AppShell } from './components/layout/AppShell';
import { ToastProvider, Icon, Button } from './components/ui';
import { SignInCard } from './components/ui/sign-in-card';
import { Dashboard } from './pages/Dashboard';
import { NewAssessment, Upload, Processing, ExtractionReview } from './pages/Assessment';
import { SchemeResults } from './pages/SchemeResults';
import { SchemeDetail } from './pages/SchemeDetail';
import { Reviews } from './pages/Reviews';
import { Guidance } from './pages/Guidance';
import { PaymentHistoryPage } from './pages/PaymentHistoryPage';
import { Settings } from './pages/Settings';

function Shell404() {
  const navigate = useNavigate();
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center">
      <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-surface-sunken text-faint">
        <Icon name="alert" size={26} />
      </span>
      <p className="font-display text-xl font-bold text-ink">Page not found</p>
      <p className="mt-2 text-sm text-muted">The route you requested doesn't exist in this prototype.</p>
      <Button variant="secondary" className="mt-5" onClick={() => navigate('/dashboard')}>
        Go to dashboard
      </Button>
    </div>
  );
}

const SHELL_ROUTES = [
  { path: '/explore', element: <Dashboard /> },
  { path: '/dashboard', element: <Dashboard /> },
  { path: '/assessment/new', element: <NewAssessment /> },
  { path: '/assessment/:id/upload', element: <Upload /> },
  { path: '/assessment/:id/processing', element: <Processing /> },
  { path: '/assessment/:id/extraction', element: <ExtractionReview /> },
  { path: '/assessment/:id/schemes', element: <SchemeResults /> },
  { path: '/assessment/:id/schemes/:sid', element: <SchemeDetail /> },
  { path: '/assessment/:id/guidance', element: <Guidance /> },
  { path: '/reviews', element: <Reviews /> },
  { path: '/payment/history', element: <PaymentHistoryPage /> },
  { path: '/settings', element: <Settings /> },
];

function AuthedApp() {
  const {user, loading} = useAuth();
  const path = useLocation();
  if (loading && path !== '/explore') return <p>Checking your session…</p>;
  const guest = !user && path !== '/explore';
  if (guest && !path.startsWith('/assessment/case-2025-0417/') && path !== '/dashboard' && path !== '/reviews') return <SignInCard/>;
  return (
    <AppShell><div className="mb-4 flex flex-wrap justify-between items-center gap-2 text-xs text-muted">
        <span>Sample profile · Check current rules with the issuing agency. Payments are disabled.</span>
        {!user && <a href="/" className="font-semibold text-brand">Sign in →</a>}
      </div>
      <Routes routes={SHELL_ROUTES} fallback={<Shell404 />} />
    </AppShell>
  );
}

export default function App() {
  return (
    <RouterProvider>
      <ToastProvider>
        <AuthProvider>
          <CaseProvider>
            <Routes
              routes={[{ path: '/', element: <SignInCard /> }]}
              fallback={<AuthedApp />}
            />
          </CaseProvider>
        </AuthProvider>
      </ToastProvider>
    </RouterProvider>
  );
}

