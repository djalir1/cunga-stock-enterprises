import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Bell, ChevronLeft, ChevronRight, Menu, Moon, Search, Sun } from 'lucide-react';
import { toast } from 'sonner';
import { useTheme } from '@/contexts/ThemeContext';
import { useAuth } from '@/contexts/AuthContext';
import { WELCOME_KEY } from '@/auth/welcome';
import { useT } from '@/shared/i18n/I18nProvider';
import { findPage, isSingle } from '@/shared/nav/navigation';
import { useLiveBadges, useUnreadNotifications } from '@/shared/hooks/useBadges';
import { Button } from '@/shared/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/shared/ui/sheet';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/shared/ui/tooltip';
import {
  Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator,
} from '@/shared/ui/breadcrumb';
import { AppBanners } from '@/shared/pwa/AppBanners';
import { InstallButton } from '@/shared/pwa/InstallApp';
import { cn } from '@/shared/lib/utils';
import { SidebarNav } from './SidebarNav';
import { BrandMark } from './BrandMark';
import { LanguageSwitch } from './LanguageSwitch';
import { UserMenu } from './UserMenu';
import { CommandPalette } from './CommandPalette';
import { DivisionSwitcher } from './DivisionSwitcher';
import { BottomNav } from './BottomNav';
import { CrumbProvider, useCrumbTail } from './breadcrumbs';

const COLLAPSED_KEY = 'cse-nav-collapsed';
const isMac = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform);

function Crumbs() {
  const t = useT();
  const { pathname } = useLocation();
  const tail = useCrumbTail();
  const page = findPage(pathname);
  if (!page) return null;
  const onPage = pathname === page.path;
  return (
    <Breadcrumb className="min-w-0 hidden md:block">
      <BreadcrumbList className="flex-nowrap">
        {!isSingle(page.section) && (
          <>
            <BreadcrumbItem className="hidden xl:inline-flex">
              <span className="text-muted-foreground truncate">{t(page.section.labelKey)}</span>
            </BreadcrumbItem>
            <BreadcrumbSeparator className="hidden xl:block" />
          </>
        )}
        <BreadcrumbItem className="min-w-0">
          {onPage
            ? <BreadcrumbPage className="font-semibold truncate">{t(page.labelKey)}</BreadcrumbPage>
            : <BreadcrumbLink asChild><Link to={page.path} className="truncate">{t(page.labelKey)}</Link></BreadcrumbLink>}
        </BreadcrumbItem>
        {!onPage && tail && (
          <>
            <BreadcrumbSeparator />
            <BreadcrumbItem className="min-w-0"><BreadcrumbPage className="font-semibold truncate">{tail}</BreadcrumbPage></BreadcrumbItem>
          </>
        )}
      </BreadcrumbList>
    </Breadcrumb>
  );
}

/** Sidebar (desktop) or bottom bar + drawer (phones), top bar with division switcher, search and alerts. */
export function AppShell({ children }: { children: ReactNode }) {
  const t = useT();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  useLiveBadges();
  const unread = useUnreadNotifications();
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(COLLAPSED_KEY) === '1'; } catch { return false; }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const { access } = useAuth();

  // "Welcome, Jean" once, right after signing in (set by the sign-in page)
  useEffect(() => {
    if (!access?.full_name) return;
    try {
      if (sessionStorage.getItem(WELCOME_KEY) !== '1') return;
      sessionStorage.removeItem(WELCOME_KEY);
    } catch { return; }
    toast.success(t('auth.signedIn', { name: access.full_name.split(' ')[0] }), { description: t('auth.signedInText') });
  }, [access?.full_name, t]);

  useEffect(() => {
    try { localStorage.setItem(COLLAPSED_KEY, collapsed ? '1' : '0'); } catch { /* private mode */ }
  }, [collapsed]);

  useEffect(() => { setMobileOpen(false); }, [location.pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPaletteOpen(o => !o); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <CrumbProvider>
      <div className="min-h-screen bg-background">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[60] focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground">
          {t('shell.skipToContent')}
        </a>

        <aside className={cn(
          'hidden lg:flex fixed left-0 top-0 z-40 h-screen flex-col bg-sidebar border-r border-sidebar-border transition-[width] duration-300 ease-in-out',
          collapsed ? 'w-[76px]' : 'w-64',
        )}>
          <div className={cn('flex items-center h-16 px-3 border-b border-sidebar-border', collapsed && 'justify-center')}>
            <Link to="/home" className="rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring min-w-0">
              <BrandMark compact={collapsed} />
            </Link>
          </div>
          <div className="flex-1 overflow-y-auto px-3 py-4"><SidebarNav collapsed={collapsed} /></div>
          <div className="border-t border-sidebar-border p-3">
            <InstallButton compact={collapsed} className="w-full bg-transparent text-sidebar-foreground border-sidebar-border hover:bg-sidebar-accent hover:text-sidebar-foreground" />
          </div>
          <Button variant="ghost" size="icon" onClick={() => setCollapsed(c => !c)}
            aria-label={collapsed ? t('shell.expandMenu') : t('shell.collapseMenu')} aria-expanded={!collapsed}
            className="absolute -right-3 top-20 h-6 w-6 rounded-full border border-sidebar-border bg-sidebar shadow-md text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent">
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </Button>
        </aside>

        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetContent side="left" className="w-[85vw] max-w-xs p-0 bg-sidebar border-sidebar-border text-sidebar-foreground flex flex-col">
            <SheetTitle className="sr-only">{t('shell.mainNav')}</SheetTitle>
            <SheetDescription className="sr-only">{t('shell.mainNavHint')}</SheetDescription>
            <div className="flex items-center h-16 px-4 border-b border-sidebar-border"><BrandMark /></div>
            <div className="flex-1 overflow-y-auto px-3 py-4"><SidebarNav large onNavigate={() => setMobileOpen(false)} /></div>
            <div className="border-t border-sidebar-border p-3">
              <InstallButton className="w-full bg-transparent text-sidebar-foreground border-sidebar-border hover:bg-sidebar-accent hover:text-sidebar-foreground" />
            </div>
          </SheetContent>
        </Sheet>

        <div className={cn('min-h-screen transition-[margin] duration-300', collapsed ? 'lg:ml-[76px]' : 'lg:ml-64')}>
          <header className="sticky top-0 z-30 border-b border-border bg-card/80 backdrop-blur-xl pt-[env(safe-area-inset-top)]">
            <div className="flex h-16 items-center justify-between gap-2 px-3 sm:px-4 lg:px-6">
              <div className="flex flex-1 items-center gap-2 min-w-0">
                <Button variant="ghost" size="icon" className="lg:hidden shrink-0" onClick={() => setMobileOpen(true)}
                  aria-label={t('shell.openMenu')} aria-expanded={mobileOpen}>
                  <Menu className="h-5 w-5" />
                </Button>
                <Link to="/home" className="lg:hidden shrink-0 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <img src="/brand/cunga-mark.png" alt={t('common.appFullName')} className="w-8 h-8 rounded-md bg-white object-contain" />
                </Link>
                <DivisionSwitcher />
                <Crumbs />
              </div>

              <div className="flex items-center gap-1 sm:gap-2 shrink-0">
                <button type="button" onClick={() => setPaletteOpen(true)}
                  className="hidden md:flex items-center gap-2 h-9 w-56 lg:w-72 rounded-lg bg-muted/50 px-3 text-sm text-muted-foreground hover:bg-muted transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <Search className="h-4 w-4" aria-hidden />
                  <span className="flex-1 text-left truncate">{t('shell.searchPlaceholder')}</span>
                  <kbd className="hidden lg:inline-flex items-center gap-0.5 rounded border border-border bg-background px-1.5 font-mono text-[10px]">
                    {isMac ? '⌘' : 'Ctrl'} K
                  </kbd>
                </button>
                <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setPaletteOpen(true)} aria-label={t('shell.search')}>
                  <Search className="h-5 w-5" />
                </Button>

                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button variant="ghost" size="icon" className="relative" asChild>
                      <Link to="/notifications" aria-label={unread ? t('shell.notificationsCount', { count: unread }) : t('shell.notifications')}>
                        <Bell className="h-5 w-5" />
                        {unread > 0 && (
                          <span className="absolute top-1 right-1 min-w-4 h-4 px-1 rounded-full bg-destructive text-destructive-foreground text-[10px] font-bold flex items-center justify-center" aria-hidden>
                            {unread > 99 ? '99+' : unread}
                          </span>
                        )}
                      </Link>
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>{t('shell.notifications')}</TooltipContent>
                </Tooltip>

                <LanguageSwitch className="hidden sm:inline-flex" />

                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button variant="ghost" size="icon" onClick={toggleTheme} className="hidden sm:inline-flex"
                      aria-label={theme === 'light' ? t('shell.darkMode') : t('shell.lightMode')}>
                      {theme === 'light' ? <Moon className="h-5 w-5" /> : <Sun className="h-5 w-5" />}
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>{theme === 'light' ? t('shell.darkMode') : t('shell.lightMode')}</TooltipContent>
                </Tooltip>

                <div className="pl-1 sm:pl-2 sm:border-l border-border"><UserMenu /></div>
              </div>
            </div>
          </header>

          <main id="main" tabIndex={-1} className="p-4 lg:p-6 pb-28 lg:pb-8 overflow-x-hidden outline-none">
            <AppBanners />
            {children}
          </main>
        </div>

        <BottomNav onMore={() => setMobileOpen(true)} />
        <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
      </div>
    </CrumbProvider>
  );
}
