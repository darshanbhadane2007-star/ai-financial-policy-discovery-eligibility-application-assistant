// Minimal client-side router built on the History API.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

interface RouterCtx {
  path: string;
  search: string;
  navigate: (to: string, opts?: { replace?: boolean }) => void;
}

const Ctx = createContext<RouterCtx>({ path: '/', search: '', navigate: () => {} });

export function RouterProvider({ children }: { children: ReactNode }) {
  const [loc, setLoc] = useState(() => ({
    path: window.location.pathname || '/',
    search: window.location.search || '',
  }));

  useEffect(() => {
    const onPop = () =>
      setLoc({
        path: window.location.pathname || '/',
        search: window.location.search || '',
      });
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = useCallback((to: string, opts?: { replace?: boolean }) => {
    const url = new URL(to, window.location.origin);
    const nextHref = `${url.pathname}${url.search}${url.hash}`;
    if (opts?.replace) window.history.replaceState({}, '', nextHref);
    else window.history.pushState({}, '', nextHref);
    setLoc({ path: url.pathname || '/', search: url.search || '' });
    window.scrollTo({ top: 0 });
  }, []);

  const value = useMemo(
    () => ({ path: loc.path, search: loc.search, navigate }),
    [loc.path, loc.search, navigate]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useNavigate = () => useContext(Ctx).navigate;
export const useLocation = () => useContext(Ctx).path;
export const useSearch = () => useContext(Ctx).search;

// Pattern matching: "/assessment/:id/schemes/:sid"
function matchPath(pattern: string, path: string): Record<string, string> | null {
  const cleanPath = path.split('?')[0].split('#')[0] || '/';
  const pp = pattern.split('/').filter(Boolean);
  const ap = cleanPath.split('/').filter(Boolean);
  if (pp.length !== ap.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < pp.length; i++) {
    if (pp[i].startsWith(':')) params[pp[i].slice(1)] = decodeURIComponent(ap[i]);
    else if (pp[i] !== ap[i]) return null;
  }
  return params;
}

const ParamsCtx = createContext<Record<string, string>>({});
export const useParams = () => useContext(ParamsCtx);

export interface RouteDef {
  path: string;
  element: ReactNode;
}

export function Routes({ routes, fallback }: { routes: RouteDef[]; fallback: ReactNode }) {
  const path = useLocation();
  for (const r of routes) {
    const params = matchPath(r.path, path);
    if (params) {
      return <ParamsCtx.Provider value={params}>{r.element}</ParamsCtx.Provider>;
    }
  }
  return <>{fallback}</>;
}

export function Link({
  to,
  className,
  children,
  ...rest
}: {
  to: string;
  className?: string;
  children: ReactNode;
} & Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>) {
  const navigate = useNavigate();
  return (
    <a
      href={to}
      className={className}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        navigate(to);
      }}
      {...rest}
    >
      {children}
    </a>
  );
}
