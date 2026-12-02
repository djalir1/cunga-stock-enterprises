import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Banknote, CheckCircle2, ClipboardList, HandCoins, HardHat, PackageX, Ship, Truck, type LucideIcon } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useI18n } from '@/shared/i18n/I18nProvider';
import { formatDate, formatMoney, formatMoneyShort, formatQty } from '@/shared/lib/format';
import { Pill } from '@/shared/components/StatusPill';
import { Section } from '@/shared/components/Section';
import { Skeleton } from '@/shared/ui/skeleton';
import { Button } from '@/shared/ui/button';
import { DecideButtons } from '@/approvals/components/DecideButtons';
import { cn } from '@/shared/lib/utils';
import type { MessageKey } from '@/shared/i18n/messages';
import type { Attention } from '../hooks/useDashboard';

interface Item { key: string; rank: number; icon: LucideIcon; tone: 'problem' | 'watch' | 'info'; title: ReactNode; sub?: ReactNode; amount?: ReactNode; to?: string; action?: ReactNode }

function Row({ it }: { it: Item }) {
  const Icon = it.icon;
  const body = (
    <div className="py-3">
    <div className="flex items-start gap-3">
      <span className={cn('mt-0.5 w-9 h-9 rounded-xl flex items-center justify-center shrink-0',
        it.tone === 'problem' ? 'bg-destructive/10 text-destructive' : it.tone === 'watch' ? 'bg-warning/15 text-amber-700 dark:text-amber-300' : 'bg-primary/10 text-primary')}>
        <Icon className="w-4 h-4" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-medium text-sm leading-snug line-clamp-2">{it.title}</p>
        {it.sub && <p className="text-xs text-muted-foreground mt-0.5 truncate">{it.sub}</p>}
      </div>
      {it.amount && <div className="text-sm font-semibold tabular-nums text-right shrink-0">{it.amount}</div>}
    </div>
    {it.action && <div className="mt-2 pl-12">{it.action}</div>}
    </div>
  );
  return (
    <li className="border-b border-border last:border-0">
      {it.to && !it.action
        ? <Link to={it.to} className="block rounded-lg -mx-2 px-2 hover:bg-muted/50 outline-none focus-visible:ring-2 focus-visible:ring-ring">{body}</Link>
        : body}
    </li>
  );
}

/** Ranked by urgency: approvals first (with Approve / Reject right here), then cash differences, overdue money, projects, shipments, stock. */
export function AttentionInbox({ data, loading, limit = 8, className }: { data?: Attention; loading?: boolean; limit?: number; className?: string }) {
  const { t, tc, timeAgo } = useI18n();
  const { can } = useAuth();
  const [all, setAll] = useState(false);
  const canDecide = can('approvals.decide');

  const items: Item[] = [];
  if (data) {
    data.approvals.forEach(a => items.push({
      key: `a-${a.id}`, rank: 1, icon: ClipboardList, tone: 'watch',
      title: a.title,
      sub: [t(`status.approval_${a.type}` as MessageKey), a.division, a.requested_by, timeAgo(a.created_at)].filter(Boolean).join(' · '),
      amount: a.amount ? formatMoneyShort(a.amount) : undefined,
      to: `/approvals?id=${a.id}`,
      action: canDecide ? <DecideButtons id={a.id} title={a.title} /> : undefined,
    }));
    data.cash_differences.forEach(c => items.push({
      key: `c-${c.id}`, rank: 2, icon: Banknote, tone: 'problem',
      title: t('dashboard.attention.cashDifference', { location: c.location }),
      sub: `${formatDate(c.date)} · ${t('dashboard.attention.expectedCounted', { expected: formatMoney(c.expected), counted: formatMoney(c.counted) })}`,
      amount: <span className="text-destructive">{formatMoney(c.difference)}</span>, to: '/finance/cash',
    }));
    data.overdue.forEach(o => items.push({
      key: `o-${o.customer_id}`, rank: 3, icon: HandCoins, tone: 'problem',
      title: t('dashboard.attention.overdue', { name: o.name }),
      sub: [o.oldest ? t('dashboard.attention.since', { date: formatDate(o.oldest) }) : null, o.phone].filter(Boolean).join(' · '),
      amount: formatMoneyShort(o.overdue), to: `/customers/${o.customer_id}`,
    }));
    data.projects.forEach(p => items.push({
      key: `p-${p.project_id}`, rank: p.health === 'over_budget' ? 3 : 4, icon: HardHat, tone: p.health === 'over_budget' ? 'problem' : 'watch',
      title: t(p.health === 'over_budget' ? 'dashboard.attention.overBudget' : 'dashboard.attention.atRisk', { name: p.name }),
      sub: t('dashboard.attention.projectSub', { spent: Math.round(p.spent_pct ?? 0), done: Math.round(p.progress_pct) }),
      amount: formatMoneyShort(p.actual_cost - p.budget > 0 ? p.actual_cost - p.budget : p.actual_cost), to: `/construction/projects/${p.project_id}`,
    }));
    data.shipments.forEach(s => items.push({
      key: `s-${s.id}`, rank: 4, icon: Ship, tone: s.days_late > 14 ? 'problem' : 'watch',
      title: t('dashboard.attention.shipmentLate', { number: s.number, origin: s.origin }),
      sub: `${tc('dashboard.attention.daysLate', s.days_late)} · ${t(`status.${s.status}` as MessageKey)}`, to: `/trading/shipments/${s.id}`,
    }));
    data.material_requests.forEach(m => items.push({
      key: `m-${m.id}`, rank: 5, icon: ClipboardList, tone: 'info',
      title: t('dashboard.attention.materialRequest', { number: m.number, project: m.project }), sub: timeAgo(m.created_at), to: `/construction/materials?id=${m.id}`,
    }));
    data.deliveries.forEach(d => items.push({
      key: `d-${d.id}`, rank: 5, icon: Truck, tone: 'watch',
      title: t('dashboard.attention.deliveryLate', { number: d.number }), sub: [formatDate(d.scheduled_date), d.destination].filter(Boolean).join(' · '),
      to: '/industrial/deliveries',
    }));
    data.low_stock.forEach(l => items.push({
      key: `l-${l.product_id}`, rank: l.is_out ? 4 : 6, icon: l.is_out ? PackageX : AlertTriangle, tone: l.is_out ? 'problem' : 'watch',
      title: t(l.is_out ? 'dashboard.attention.outOfStock' : 'dashboard.attention.lowStock', { name: l.name }),
      sub: t('dashboard.attention.stockSub', { qty: formatQty(l.on_hand, l.unit), reorder: formatQty(l.reorder_level, l.unit) }),
      to: `/products?id=${l.product_id}`,
    }));
  }
  items.sort((a, b) => a.rank - b.rank);
  const shown = all ? items : items.slice(0, limit);
  const count = (data?.approvals_count ?? 0) + (data?.cash_differences.length ?? 0) + (data?.overdue.length ?? 0) + (data?.projects.length ?? 0)
    + (data?.shipments.length ?? 0) + (data?.low_stock_count ?? 0) + (data?.material_requests.length ?? 0) + (data?.deliveries.length ?? 0);

  return (
    <Section className={className}
      title={<span className="flex items-center gap-2">{t('dashboard.attention.title')}{count > 0 && <Pill tone="watch" icon={null}>{count}</Pill>}</span>}
      link={data && data.approvals_count > 0 ? '/approvals' : undefined} linkLabel={t('dashboard.attention.allApprovals', { count: data?.approvals_count ?? 0 })}>
      {loading && !data ? (
        <div className="space-y-3">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-14" />)}</div>
      ) : items.length === 0 ? (
        <div className="flex items-center gap-3 py-4 text-sm">
          <CheckCircle2 className="w-6 h-6 text-success shrink-0" aria-hidden />
          <span><b>{t('dashboard.attention.allClear')}</b> <span className="text-muted-foreground">{t('dashboard.attention.allClearText')}</span></span>
        </div>
      ) : (
        <>
          <ul>{shown.map(it => <Row key={it.key} it={it} />)}</ul>
          {items.length > limit && (
            <Button variant="ghost" size="sm" className="w-full mt-1" onClick={() => setAll(a => !a)}>
              {all ? t('dashboard.attention.showLess') : t('dashboard.attention.showMore', { count: items.length - limit })}
            </Button>
          )}
        </>
      )}
    </Section>
  );
}
