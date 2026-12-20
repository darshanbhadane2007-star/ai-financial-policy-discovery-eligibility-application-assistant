import { AiDiscoveryAssistant } from './components/domain/AiDiscoveryAssistant';
import { RouterProvider, Routes, useNavigate } from './lib/router';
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
  if(loading) return <p>Checking your session…</p>;
  if(!user) return <SignInCard/>;
  return (
    <AppShell><div className="text-sm p-2">Course project · Illustrative scheme rules only. Use sample details. Applications and payments are disabled.</div>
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
              routes={[{ path: '/', element: <SignInCard /> },{path:'/explore',element:<main style={{maxWidth:1100,margin:'auto',padding:'30px 16px'}}><a href="/">← SchemeGuide</a><h1 style={{fontSize:30,fontWeight:700,margin:'25px 0 5px'}}>Explore schemes</h1><p style={{marginBottom:24}}>Academic reference only. Use sample details. Verify current rules with the issuing agency.</p><AiDiscoveryAssistant/></main> }]}
              fallback={<AuthedApp />}
            />
          </CaseProvider>
        </AuthProvider>
      </ToastProvider>
    </RouterProvider>
  );
}

