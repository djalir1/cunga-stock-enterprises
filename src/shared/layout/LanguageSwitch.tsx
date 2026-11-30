import { useI18n, ENABLED_LANGS } from '@/shared/i18n/I18nProvider';
import { cn } from '@/shared/lib/utils';

/** Language switch (shown once a second language is complete). Saves on the profile and on this device. */
export function LanguageSwitch({ className, size = 'sm' }: { className?: string; size?: 'sm' | 'md' }) {
  const { lang, setLang, t } = useI18n();
  if (ENABLED_LANGS.length < 2) return null;
  return (
    <div role="radiogroup" aria-label={t('shell.language')}
      className={cn('inline-flex items-center rounded-lg border border-border bg-muted/50 p-0.5', className)}>
      {ENABLED_LANGS.map(l => (
        <button
          key={l}
          type="button"
          role="radio"
          aria-checked={lang === l}
          title={t(`languages.${l}`)}
          onClick={() => setLang(l)}
          className={cn(
            'rounded-md font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
            size === 'sm' ? 'px-2 py-1 text-xs' : 'px-3 py-1.5 text-sm',
            lang === l ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {t(`languages.short.${l}`)}
        </button>
      ))}
    </div>
  );
}
