import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import * as Accordion from '@radix-ui/react-accordion';
import { ChevronDown } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { visibleNav, isSingle, findPage, type NavSection, type NavPage } from '@/shared/nav/navigation';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/shared/ui/tooltip';
import { cn } from '@/shared/lib/utils';
import { usePendingApprovals } from '@/shared/hooks/useBadges';

const OPEN_KEY = 'cse-nav-open';

function readOpen(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(OPEN_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter(x => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Open groups, remembered on this device; the group of the current page always opens. */
function useOpenGroups(activeSection: string | undefined) {
  const [open, setOpen] = useState<string[]>(readOpen);
  useEffect(() => {
    if (activeSection) setOpen(o => (o.includes(activeSection) ? o : [...o, activeSection]));
  }, [activeSection]);
  useEffect(() => {
    try { localStorage.setItem(OPEN_KEY, JSON.stringify(open)); } catch { /* private mode */ }
  }, [open]);
  return [open, setOpen] as const;
}

const focusRing = 'outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar';

function PageLink({ page, active, large, onNavigate, indent }: {
  page: NavPage; active: boolean; large?: boolean; onNavigate?: () => void; indent?: boolean;
}) {
  const t = useT();
  const Icon = page.icon;
  // Requests waiting for a decision show on the Approvals link
  const pending = usePendingApprovals();
  const badge = page.key === 'approvals' ? pending : 0;
  return (
    <Link
      to={page.path}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'group flex items-center gap-3 rounded-lg px-3 text-sm transition-colors',
        large ? 'h-12' : 'h-10',
        indent && 'pl-9',
        active
          ? 'bg-sidebar-primary text-sidebar-primary-foreground shadow-md font-medium'
          : 'text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent',
        focusRing,
      )}
    >
      <Icon className={cn('h-4 w-4 flex-shrink-0', indent && 'opacity-80')} aria-hidden />
      <span className="flex-1 truncate">{t(page.labelKey)}</span>
      {badge > 0 && (
        <span className="min-w-5 h-5 px-1.5 rounded-full bg-warning text-warning-foreground text-[11px] font-semibold flex items-center justify-center"
          aria-label={t('approvals.pendingBadge', { count: badge })}>{badge}</span>
      )}
    </Link>
  );
}

/** Collapsed sidebar: a section icon that opens its pages in a flyout (hover or click). */
function SectionFlyout({ section, activePath }: { section: NavSection; activePath?: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const timer = useRef<number>();
  const active = section.pages.some(p => p.path === activePath);
  const Icon = section.icon;
  const show = () => { window.clearTimeout(timer.current); setOpen(true); };
  const hide = () => { timer.current = window.setTimeout(() => setOpen(false), 150); };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          onMouseEnter={show}
          onMouseLeave={hide}
          aria-label={t(section.labelKey)}
          className={cn(
            'w-full h-11 flex items-center justify-center rounded-lg transition-colors',
            active ? 'bg-sidebar-primary text-sidebar-primary-foreground shadow-md'
              : 'text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent',
            focusRing,
          )}
        >
          <Icon className="h-5 w-5" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="right"
        align="start"
        sideOffset={12}
        onMouseEnter={show}
        onMouseLeave={hide}
        className="w-64 p-2 bg-sidebar border-sidebar-border text-sidebar-foreground"
      >
        <p className="px-3 pt-1 pb-2 text-xs font-semibold uppercase tracking-wider text-sidebar-foreground/50">{t(section.labelKey)}</p>
        <div className="space-y-0.5">
          {section.pages.map(p => (
            <PageLink key={p.key} page={p} active={p.path === activePath} onNavigate={() => setOpen(false)} />
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/**
 * The main menu, built from shared/nav/navigation.ts and filtered by the user's permissions and divisions. `collapsed` = icons with flyouts; `large` = bigger tap targets (phones).
 */
export function SidebarNav({ collapsed = false, large = false, onNavigate }: {
  collapsed?: boolean;
  large?: boolean;
  onNavigate?: () => void;
}) {
  const t = useT();
  const { can, hasDivision } = useAuth();
  const location = useLocation();
  const sections = visibleNav(can, hasDivision);
  const current = findPage(location.pathname);
  const [open, setOpen] = useOpenGroups(current?.section.key);

  if (collapsed) {
    return (
      <nav aria-label={t('shell.mainNav')} className="space-y-1">
        {sections.map(s => {
          if (!isSingle(s)) return <SectionFlyout key={s.key} section={s} activePath={current?.path} />;
          const p = s.pages[0];
          const Icon = p.icon;
          const active = current?.path === p.path;
          return (
            <Tooltip key={s.key} delayDuration={0}>
              <TooltipTrigger asChild>
                <Link
                  to={p.path}
                  aria-label={t(p.labelKey)}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'w-full h-11 flex items-center justify-center rounded-lg transition-colors',
                    active ? 'bg-sidebar-primary text-sidebar-primary-foreground shadow-md'
                      : 'text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent',
                    focusRing,
                  )}
                >
                  <Icon className="h-5 w-5" aria-hidden />
                </Link>
              </TooltipTrigger>
              <TooltipContent side="right">{t(p.labelKey)}</TooltipContent>
            </Tooltip>
          );
        })}
      </nav>
    );
  }

  return (
    <nav aria-label={t('shell.mainNav')}>
      <Accordion.Root type="multiple" value={open} onValueChange={setOpen} className="space-y-1">
        {sections.map(s => {
          if (isSingle(s)) {
            return (
              <PageLink key={s.key} page={s.pages[0]} active={current?.path === s.pages[0].path}
                large={large} onNavigate={onNavigate} />
            );
          }
          const Icon = s.icon;
          const containsActive = current?.section.key === s.key;
          return (
            <Accordion.Item key={s.key} value={s.key}>
              <Accordion.Header>
                <Accordion.Trigger
                  className={cn(
                    'group w-full flex items-center gap-3 rounded-lg px-3 text-sm transition-colors',
                    large ? 'h-12' : 'h-10',
                    containsActive
                      ? 'text-sidebar-foreground font-semibold bg-sidebar-accent/60'
                      : 'text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent',
                    focusRing,
                  )}
                >
                  <Icon className={cn('h-4 w-4 flex-shrink-0', containsActive && 'text-sidebar-primary')} aria-hidden />
                  <span className="flex-1 text-left truncate">{t(s.labelKey)}</span>
                  <ChevronDown className="h-4 w-4 opacity-60 transition-transform duration-200 group-data-[state=open]:rotate-180" aria-hidden />
                </Accordion.Trigger>
              </Accordion.Header>
              <Accordion.Content className="overflow-hidden data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down">
                <div className="relative mt-1 space-y-0.5 pb-1">
                  <span className="absolute left-[1.15rem] top-1 bottom-2 w-px bg-sidebar-border" aria-hidden />
                  {s.pages.map(p => (
                    <PageLink key={p.key} page={p} active={current?.path === p.path}
                      large={large} indent onNavigate={onNavigate} />
                  ))}
                </div>
              </Accordion.Content>
            </Accordion.Item>
          );
        })}
      </Accordion.Root>
    </nav>
  );
}
