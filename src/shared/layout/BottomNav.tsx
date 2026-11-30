import { Link, useLocation } from 'react-router-dom';
import { BarChart3, Boxes, CheckSquare, HardHat, Home, Menu, ShoppingCart } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { usePendingApprovals } from '@/shared/hooks/useBadges';
import { cn } from '@/shared/lib/utils';
import type { MessageKey } from '@/shared/i18n/messages';

interface Tab { key: string; to?: string; icon: LucideIcon; label: MessageKey; badge?: number; onClick?: () => void }

/**
 * Phones: Home · Approvals · Sell/Stock · Reports · More. The middle tab follows the person's job
 * (cashier → POS, storekeeper → stock, site supervisor → their sites).
 */
export function BottomNav({ onMore }: { onMore: () => void }) {
  const t = useT();
  const { pathname } = useLocation();
  const { can, hasDivision, divisions } = useAuth();
  const pending = usePendingApprovals();

  const work: Tab | null =
    can('sales.create') && hasDivision('hardware') ? { key: 'sell', to: '/hardware/pos', icon: ShoppingCart, label: 'nav.bottom.sell' }
    : can('projects.view') && hasDivision('construction') && !can('dashboard.group') ? { key: 'projects', to: '/construction/projects', icon: HardHat, label: 'nav.bottom.projects' }
    : can('stock.view') ? { key: 'stock', to: `/${divisions.find(d => d.code !== 'construction')?.code ?? 'hardware'}/stock`, icon: Boxes, label: 'nav.bottom.stock' }
    : can('projects.view') ? { key: 'projects', to: '/construction/projects', icon: HardHat, label: 'nav.bottom.projects' }
    : null;

  const tabs: Tab[] = [
    { key: 'home', to: '/home', icon: Home, label: 'nav.bottom.home' },
    ...(can('approvals.view') ? [{ key: 'approvals', to: '/approvals', icon: CheckSquare, label: 'nav.bottom.approvals' as MessageKey, badge: pending }] : []),
    ...(work ? [work] : []),
    ...(can('reports.view') ? [{ key: 'reports', to: '/reports', icon: BarChart3, label: 'nav.bottom.reports' as MessageKey }] : []),
    { key: 'more', icon: Menu, label: 'nav.bottom.more', onClick: onMore },
  ];

  return (
    <nav aria-label={t('shell.bottomNav')}
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-border bg-card/95 backdrop-blur-xl pb-[env(safe-area-inset-bottom)]">
      <ul className="grid" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
        {tabs.map(tab => {
          const active = tab.to ? (tab.to === '/home' ? pathname === '/home' : pathname.startsWith(tab.to)) : false;
          const Icon = tab.icon;
          const inner = (
            <>
              <span className="relative">
                <Icon className="w-5 h-5" aria-hidden />
                {!!tab.badge && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-4 h-4 px-1 rounded-full bg-destructive text-destructive-foreground text-[10px] font-bold flex items-center justify-center">
                    {tab.badge > 99 ? '99+' : tab.badge}
                  </span>
                )}
              </span>
              <span className="text-[11px] font-medium leading-none mt-1 truncate max-w-full">{t(tab.label)}</span>
            </>
          );
          const cls = cn('flex flex-col items-center justify-center h-16 px-1 w-full outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md',
            active ? 'text-primary' : 'text-muted-foreground hover:text-foreground');
          return (
            <li key={tab.key}>
              {tab.to
                ? <Link to={tab.to} className={cls} aria-current={active ? 'page' : undefined}>{inner}</Link>
                : <button type="button" onClick={tab.onClick} className={cls}>{inner}</button>}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
