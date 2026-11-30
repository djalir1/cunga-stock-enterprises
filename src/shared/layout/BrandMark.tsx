import { useT } from '@/shared/i18n/I18nProvider';
import { cn } from '@/shared/lib/utils';

/** Logo mark + product name + edition pill, as in every Cunga Stock edition. */
export function BrandMark({ compact = false, className, tone = 'sidebar' }: {
  compact?: boolean;
  className?: string;
  /** 'sidebar' = light text on the dark sidebar; 'page' = normal text */
  tone?: 'sidebar' | 'page';
}) {
  const t = useT();
  return (
    <div className={cn('flex items-center gap-2.5 min-w-0', className)}>
      <img
        src="/brand/cunga-mark.png"
        alt={t('common.appFullName')}
        className="w-10 h-10 rounded-lg object-contain bg-white p-0.5 flex-shrink-0 shadow-md"
      />
      {!compact && (
        <div className="min-w-0 animate-fade-in">
          <p className={cn('font-bold text-base leading-tight truncate', tone === 'sidebar' ? 'text-sidebar-foreground' : 'text-foreground')}>
            {t('common.appName')}
          </p>
          <span className="mt-0.5 inline-block rounded-full bg-success px-2 py-px text-[10px] font-semibold uppercase tracking-wide text-success-foreground">
            {t('common.appEdition')}
          </span>
        </div>
      )}
    </div>
  );
}
