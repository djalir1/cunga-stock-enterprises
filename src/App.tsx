import { Suspense, type ReactNode } from 'react';
import { Toaster as Sonner } from '@/shared/ui/sonner';
import { TooltipProvider } from '@/shared/ui/tooltip';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { I18nProvider } from '@/shared/i18n/I18nProvider';
import { ALL_PAGES, ROUTES, findPage, pageAllowed } from '@/shared/nav/navigation';
import { AppShell } from '@/shared/layout/AppShell';
import { NotAllowed } from '@/shared/components/NotAllowed';
import { PageSkeleton } from '@/shared/components/PageSkeleton';
import { NoAccess } from '@/auth/components/NoAccess';
import Auth from '@/auth/pages/Auth';
import NotFound from '@/auth/pages/NotFound';

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } } });

function FullScreenLoader() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-background" role="status" aria-busy="true">
      <img src="/brand/cunga-mark.png" alt="" className="w-16 h-16 rounded-2xl bg-white p-1 shadow-md animate-pulse" />
    </div>
  );
}

function Protected({ children, bare = false }: { children: ReactNode; bare?: boolean }) {
  const { user, access, loading, can, hasDivision } = useAuth();
  const location = useLocation();
  if (loading) return <FullScreenLoader />;
  if (!user) return <Navigate to="/auth" replace state={{ from: `${location.pathname}${location.search}` }} />;
  if (!access?.is_active) return <NoAccess />;
  const page = findPage(location.pathname);
  const allowed = !page || pageAllowed(page, can, hasDivision);
  if (bare) return <Suspense fallback={<FullScreenLoader />}>{allowed ? children : <NotAllowed />}</Suspense>;
  return (
    <AppShell>
      <Suspense fallback={<PageSkeleton />}>{allowed ? children : <NotAllowed />}</Suspense>
    </AppShell>
  );
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/home" replace />} />
      <Route path="/auth" element={<Auth />} />
      {/* Pages and routes come from shared/nav/entries/*.ts */}
      {ALL_PAGES.map(p => {
        const Screen = p.screen;
        return <Route key={p.key} path={p.path} element={<Protected><Screen /></Protected>} />;
      })}
      {ROUTES.map(({ path, screen: Screen, bare }) => <Route key={path} path={path} element={<Protected bare={bare}><Screen /></Protected>} />)}
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

function I18nFromAuth({ children }: { children: ReactNode }) {
  const { user, access } = useAuth();
  return <I18nProvider userId={user?.id ?? null} profileLang={access?.language}>{children}</I18nProvider>;
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <ThemeProvider>
      <AuthProvider>
        <I18nFromAuth>
          <TooltipProvider>
            <Sonner position="top-center" richColors closeButton />
            <BrowserRouter>
              <AppRoutes />
            </BrowserRouter>
          </TooltipProvider>
        </I18nFromAuth>
      </AuthProvider>
    </ThemeProvider>
  </QueryClientProvider>
);

export default App;
