import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { messages, type Lang, type MessageKey } from './messages';
import { companyTimezone } from '@/shared/lib/format';

const STORAGE_KEY = 'cse-lang';
export const LANGS: Lang[] = ['en', 'rw'];
/** Languages offered in the switcher. Kinyarwanda is added here once its dictionary is complete. */
export const ENABLED_LANGS: Lang[] = ['en'];

type Vars = Record<string, string | number>;

interface I18nContextValue {
  lang: Lang;
  /** Saves on this device, and on the profile when someone is signed in */
  setLang: (lang: Lang) => void;
  t: (key: MessageKey, vars?: Vars) => string;
  /** Counted text: uses `<key>_one` for 1 and `<key>_other` otherwise */
  tc: (key: string, count: number, vars?: Vars) => string;
  formatNumber: (n: number, digits?: number) => string;
  /** "12 Oct 2026, 14:05" in the user's language */
  formatDate: (d: string | Date, withTime?: boolean) => string;
  /** "5 minutes ago" / "hashize iminota 5" */
  timeAgo: (d: string | Date) => string;
}

const I18nContext = createContext<I18nContextValue | undefined>(undefined);

function lookup(lang: Lang, key: string): string | undefined {
  let node: unknown = messages[lang];
  for (const part of key.split('.')) {
    if (node && typeof node === 'object') node = (node as Record<string, unknown>)[part];
    else return undefined;
  }
  return typeof node === 'string' ? node : undefined;
}

const fill = (text: string, vars?: Vars) =>
  vars ? text.replace(/\{(\w+)\}/g, (m, name) => (name in vars ? String(vars[name]) : m)) : text;

function readStored(): Lang {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return (v === 'rw' || v === 'en') && ENABLED_LANGS.includes(v) ? v : 'en';
  } catch {
    return 'en';
  }
}

/**
 * Language for the whole app. Default English. The profile's language wins once the
 * user is signed in, so the choice follows them to every device.
 */
export function I18nProvider({ children, userId, profileLang, overrides }: {
  children: ReactNode;
  userId: string | null;
  profileLang: string | null | undefined;
  /** Renamed labels: key → {en, rw}; they win over the i18n files */
  overrides?: Record<string, { en?: string | null; rw?: string | null }>;
}) {
  const [lang, setLangState] = useState<Lang>(readStored);

  useEffect(() => {
    if ((profileLang === 'en' || profileLang === 'rw') && ENABLED_LANGS.includes(profileLang)) setLangState(profileLang);
  }, [profileLang]);

  useEffect(() => {
    document.documentElement.lang = lang === 'rw' ? 'rw' : 'en';
    try { localStorage.setItem(STORAGE_KEY, lang); } catch { /* private mode */ }
  }, [lang]);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    if (userId) {
      supabase.from('profiles').update({ language: next }).eq('user_id', userId).then(({ error }: { error: { message: string } | null }) => {
        if (error) console.warn('Language not saved to profile', error);
      });
    }
  }, [userId]);

  const value = useMemo<I18nContextValue>(() => {
    const t = (key: MessageKey, vars?: Vars) =>
      fill(overrides?.[key]?.[lang] || lookup(lang, key) || overrides?.[key]?.en || lookup('en', key) || key, vars);
    const tc = (key: string, count: number, vars?: Vars) => {
      const form = count === 1 ? `${key}_one` : `${key}_other`;
      const text = lookup(lang, form) ?? lookup('en', form) ?? key;
      return fill(text, { count: formatNumber(count), ...vars });
    };
    // Same thousand separators in both languages ("1,250,000")
    const nf = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });
    const formatNumber = (n: number, digits?: number) =>
      digits === undefined ? nf.format(n) : new Intl.NumberFormat('en-US', { maximumFractionDigits: digits }).format(n);
    const locale = lang === 'rw' ? 'rw-RW' : 'en-GB';
    const formatDate = (d: string | Date, withTime = true) => {
      // A plain day ("2026-10-05") is a calendar date: never shift it by the browser's timezone
      const dayOnly = typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
      const date = dayOnly ? new Date(`${d}T12:00:00Z`) : typeof d === 'string' ? new Date(d) : d;
      try {
        if (dayOnly) return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(date);
        // Moments are shown in the company's timezone, wherever the viewer is
        return new Intl.DateTimeFormat(locale, withTime ? { dateStyle: 'medium', timeStyle: 'short', timeZone: companyTimezone() }
          : { dateStyle: 'medium', timeZone: companyTimezone() }).format(date);
      } catch {
        return date.toISOString().slice(0, withTime ? 16 : 10).replace('T', ' ');
      }
    };
    const timeAgo = (d: string | Date) => {
      const secs = Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 1000));
      if (secs < 45) return t('time.justNow');
      const mins = Math.round(secs / 60);
      if (mins < 60) return tc('time.minutesAgo', mins);
      const hours = Math.round(mins / 60);
      if (hours < 24) return tc('time.hoursAgo', hours);
      const days = Math.round(hours / 24);
      if (days < 30) return tc('time.daysAgo', days);
      return formatDate(d, false);
    };
    return { lang, setLang, t, tc, formatNumber, formatDate, timeAgo };
  }, [lang, setLang, overrides]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}

/** Shortcut for the translate function */
export const useT = () => useI18n().t;
