import { AlertOctagon, AlertTriangle, CheckCircle2, Circle, Clock, XCircle, type LucideIcon } from 'lucide-react';
import { useT } from '@/shared/i18n/I18nProvider';
import { cn } from '@/shared/lib/utils';
import type { HealthStatus } from '@/shared/lib/types';
import type { MessageKey } from '@/shared/i18n/messages';

export type Tone = 'good' | 'watch' | 'problem' | 'info' | 'neutral' | 'pending';

const TONES: Record<Tone, { cls: string; icon: LucideIcon }> = {
  good: { cls: 'bg-success/10 text-green-800 dark:text-green-400 border-success/30', icon: CheckCircle2 },
  watch: { cls: 'bg-warning/10 text-amber-800 dark:text-amber-300 border-warning/40', icon: AlertTriangle },
  problem: { cls: 'bg-destructive/10 text-red-700 dark:text-red-400 border-destructive/30', icon: AlertOctagon },
  info: { cls: 'bg-primary/10 text-primary border-primary/30', icon: Circle },
  pending: { cls: 'bg-warning/10 text-amber-800 dark:text-amber-300 border-warning/40', icon: Clock },
  neutral: { cls: 'bg-muted text-muted-foreground border-border', icon: XCircle },
};

/** Colour + icon + text (never colour alone). */
export function Pill({ tone, children, className, icon }: { tone: Tone; children: React.ReactNode; className?: string; icon?: LucideIcon | null }) {
  const { cls, icon: Def } = TONES[tone];
  const Icon = icon === null ? null : icon ?? Def;
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold whitespace-nowrap', cls, className)}>
      {Icon && <Icon className="w-3.5 h-3.5" aria-hidden />}
      {children}
    </span>
  );
}

/** Good / Watch / Problem */
export function HealthPill({ status, className }: { status: HealthStatus; className?: string }) {
  const t = useT();
  return <Pill tone={status} className={className}>{t(`common.${status}` as MessageKey)}</Pill>;
}

/** Tone of a document status code, shared by every module */
export function statusTone(status: string): Tone {
  switch (status) {
    case 'completed': case 'approved': case 'received': case 'delivered': case 'in_warehouse': case 'issued': case 'purchased':
    case 'paid': case 'available': case 'on_track': case 'active': case 'done': return 'good';
    case 'pending': case 'pending_approval': case 'partially_received': case 'out': case 'shipped': case 'at_port': case 'clearing':
    case 'reserved': case 'at_risk': case 'open': case 'partly_paid': case 'planning': case 'on_hold': case 'ordered': return 'pending';
    case 'rejected': case 'failed': case 'over_budget': case 'overdue': case 'cancelled': return 'problem';
    case 'sold': case 'rented': return 'info';
    default: return 'neutral';
  }
}

/** A document status, translated from status.<code> */
export function StatusPill({ status, className }: { status: string; className?: string }) {
  const t = useT();
  const key = `status.${status}` as MessageKey;
  const label = t(key);
  return <Pill tone={statusTone(status)} className={className}>{label === key ? status : label}</Pill>;
}
