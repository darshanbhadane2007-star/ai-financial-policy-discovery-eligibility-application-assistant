import { RouterProvider, Routes, useNavigate } from './lib/router';
import { LanguageProvider } from './lib/i18n';
import { ThemeProvider } from './lib/theme';
import { AuthProvider, useAuth } from './lib/context/AuthContext';
import { CaseProvider } from './lib/context/CaseContext';
import { AppShell } from './components/layout/AppShell';
import { ToastProvider, Icon, Button } from './components/ui';
import { SignInCard } from './components/ui/sign-in-card';
import { Dashboard } from './pages/Dashboard';
import { Discover } from './pages/Discover';
import { Eligibility } from './pages/Eligibility';
import { SchemeCompare } from './pages/SchemeCompare';
import { Applications } from './pages/Applications';
import { ApplicationGuide } from './pages/ApplicationGuide';
import { DocumentVault } from './pages/DocumentVault';
import { SavedSchemes } from './pages/SavedSchemes';
import { Notifications } from './pages/Notifications';
import { NewAssessment, Upload, Processing, ExtractionReview } from './pages/Assessment';
import { SchemeResults } from './pages/SchemeResults';
import { SchemeDetail } from './pages/SchemeDetail';
import { Reviews } from './pages/Reviews';
import { Guidance } from './pages/Guidance';
import { PaymentHistoryPage } from './pages/PaymentHistoryPage';
import { AdminPaymentsPage } from './pages/AdminPaymentsPage';
import { Settings } from './pages/Settings';
import { LiquidNavbarDemo } from './pages/LiquidNavbarDemo';
import { PeakChartDemo } from './pages/PeakChartDemo';
import { PaymentFormDemo } from './pages/PaymentFormDemo';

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
  { path: '/dashboard', element: <Dashboard /> },
  { path: '/discover', element: <Discover /> },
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
  if (loading) return null;
  if (!user) return <SignInCard />;
  return (
    <AppShell>
      <Routes routes={SHELL_ROUTES} fallback={<Shell404 />} />
    </AppShell>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <LanguageProvider>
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
      </LanguageProvider>
    </ThemeProvider>
  );
}
