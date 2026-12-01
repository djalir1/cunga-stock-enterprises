import { cn } from '@/shared/lib/utils';
import { pct } from '../hooks';

/** Thin bar with an accessible value; `tone` colours it (never the only signal: the number is always shown next to it) */
export function ProgressBar({ value, label, tone = 'primary', className }: { value: number | null | undefined; label: string; tone?: 'primary' | 'success' | 'warning' | 'destructive'; className?: string }) {
  const v = pct(value);
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100}
      className={cn('h-2 rounded-full bg-muted overflow-hidden', className)}>
      <div className={cn('h-full rounded-full transition-all', {
        'bg-primary': tone === 'primary', 'bg-success': tone === 'success', 'bg-warning': tone === 'warning', 'bg-destructive': tone === 'destructive',
      })} style={{ width: `${v}%` }} />
    </div>
  );
}
