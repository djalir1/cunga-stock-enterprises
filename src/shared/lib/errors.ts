import type { MessageKey } from '@/shared/i18n/messages';

type T = (key: MessageKey, vars?: Record<string, string | number>) => string;

/**
 * Turns any error into a plain sentence. Database functions raise stable keys (e.g. 'stock.insufficient');
 * each has a text under errors.db.<key with "." → "_">. Anything else becomes a friendly generic message.
 */
export function errorText(err: unknown, t: T): string {
  const e = err as { message?: string; details?: string; code?: string } | null;
  const msg = (e?.message ?? (typeof err === 'string' ? err : '')).trim();
  if (!msg) return t('errors.generic');
  if (/Failed to fetch|NetworkError|network|timeout/i.test(msg)) return t('errors.offline');
  if (/JWT|not signed in|auth\.not_signed_in/i.test(msg)) return t('errors.db.auth_not_signed_in');
  if (/row-level security|permission denied/i.test(msg)) return t('errors.db.auth_not_allowed');
  if (/duplicate key/i.test(msg)) return t('errors.duplicate');
  if (/^[a-z_]+\.[a-z_]+$/.test(msg)) {
    const key = `errors.db.${msg.replace('.', '_')}` as MessageKey;
    const text = t(key);
    if (text !== key) return e?.details && msg === 'stock.insufficient' ? `${text} ${e.details}` : text;
  }
  return t('errors.generic');
}
