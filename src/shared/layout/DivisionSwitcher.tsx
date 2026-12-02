import { Link, useLocation } from 'react-router-dom';
import { Check, ChevronsUpDown, LayoutDashboard } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { DIVISION_ICON } from '@/shared/nav/sections';
import { Button } from '@/shared/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu';
import { cn } from '@/shared/lib/utils';
import type { DivisionCode } from '@/shared/lib/types';

/** The division the current page belongs to (from the address: /hardware/…, /trading/…) */
export function useCurrentDivision(): DivisionCode | null {
  const { pathname } = useLocation();
  const first = pathname.split('/')[1];
  return (['construction', 'hardware', 'trading', 'industrial'] as const).find(c => c === first) ?? null;
}

/** Top-bar switch between the company overview and each division dashboard (people with more than one place to go). */
export function DivisionSwitcher({ className }: { className?: string }) {
  const t = useT();
  const { divisions, can } = useAuth();
  const current = useCurrentDivision();
  const group = can('dashboard.group');
  if (divisions.length + (group ? 1 : 0) < 2) return null;
  const cur = divisions.find(d => d.code === current);
  const CurIcon = cur ? DIVISION_ICON[cur.code] : LayoutDashboard;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className={cn('gap-2 h-9 min-w-0 max-w-full sm:max-w-xs px-2.5 shrink', className)} aria-label={t('shell.switchDivision')}>
          <CurIcon className="w-4 h-4 shrink-0 text-primary" aria-hidden />
          <span className="truncate">{cur ? cur.short_name : t('shell.companyOverview')}</span>
          <ChevronsUpDown className="w-3.5 h-3.5 opacity-60 shrink-0" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel>{t('shell.switchDivision')}</DropdownMenuLabel>
        {group && (
          <DropdownMenuItem asChild>
            <Link to="/home" className="gap-2">
              <LayoutDashboard className="w-4 h-4" aria-hidden />
              <span className="flex-1">{t('shell.companyOverview')}</span>
              {!current && <Check className="w-4 h-4 text-primary" aria-hidden />}
            </Link>
          </DropdownMenuItem>
        )}
        {group && <DropdownMenuSeparator />}
        {divisions.map(d => {
          const Icon = DIVISION_ICON[d.code];
          return (
            <DropdownMenuItem key={d.id} asChild>
              <Link to={`/${d.code}`} className="gap-2">
                <Icon className="w-4 h-4" aria-hidden />
                <span className="flex-1">{d.name}</span>
                {current === d.code && <Check className="w-4 h-4 text-primary" aria-hidden />}
              </Link>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
