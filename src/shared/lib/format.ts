// Company-wide formatting: currency and timezone come from company settings (set by AuthContext on sign-in).
// Amounts read "RWF 1,250,000"; dates read "30 Nov 2026".
let settings = { timezone: 'Africa/Kigali', currency: 'RWF' };

export function setCompanyFormat(timezone?: string | null, currency?: string | null) {
  settings = { timezone: timezone || 'Africa/Kigali', currency: currency || 'RWF' };
}

export const companyTimezone = () => settings.timezone;
export const companyCurrency = () => settings.currency;

const grouped = (digits: number) => new Intl.NumberFormat('en-US', { maximumFractionDigits: digits, minimumFractionDigits: 0 });

/** 1250000 → "RWF 1,250,000" */
export function formatMoney(amount: number | string | null | undefined, digits = 0, currency?: string): string {
  const n = typeof amount === 'string' ? Number(amount) : amount;
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  return `${currency ?? settings.currency} ${grouped(digits).format(n)}`;
}

/** Short money for cards and charts: 1,250,000 → "RWF 1.25M" */
export function formatMoneyShort(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) return '—';
  const abs = Math.abs(amount);
  if (abs < 100_000) return formatMoney(amount);
  return `${settings.currency} ${new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: abs >= 1e9 ? 2 : 1 }).format(amount)}`;
}

/** Quantities: up to 3 decimals, no trailing zeros */
export function formatQty(n: number | string | null | undefined, unit?: string | null): string {
  const v = typeof n === 'string' ? Number(n) : n;
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  return `${grouped(3).format(v)}${unit ? ` ${unit}` : ''}`;
}

/** Short numbers for chart axes: 1,250,000 → "1.3M" */
export function formatCompact(n: number): string {
  return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
}

export function formatPct(n: number | null | undefined, digits = 1): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  return `${grouped(digits).format(n)}%`;
}

/** "30 Nov 2026" (a plain YYYY-MM-DD is a calendar day and is never shifted by timezone) */
export function formatDate(d: string | Date | null | undefined): string {
  if (!d) return '—';
  const dayOnly = typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
  const date = dayOnly ? new Date(`${d}T12:00:00Z`) : new Date(d);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: dayOnly ? 'UTC' : settings.timezone }).format(date);
}

/** "30 Nov 2026, 14:05" */
export function formatDateTime(d: string | Date | null | undefined): string {
  if (!d) return '—';
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: settings.timezone }).format(date);
}

/** "14:05" */
export function formatTime(d: string | Date | number): string {
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: settings.timezone }).format(new Date(d));
}

/** Today in the company's timezone, as YYYY-MM-DD */
export function today(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: settings.timezone }).format(new Date());
}

/** The company-local day of a timestamp, as YYYY-MM-DD */
export function localDay(ts: string | Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: settings.timezone }).format(typeof ts === 'string' ? new Date(ts) : ts);
}

/** Calendar arithmetic on YYYY-MM-DD strings (no timezone involved) */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((new Date(`${to}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) / 86_400_000);
}

/** First day of the month / week (Monday) of a YYYY-MM-DD */
export function startOfMonth(day: string): string { return `${day.slice(0, 7)}-01`; }
export function startOfWeek(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7;
  return addDays(day, -dow);
}

/** % change between two numbers (null when there is nothing to compare with) */
export function pctChange(now: number, before: number): number | null {
  if (!before) return null;
  return ((now - before) / Math.abs(before)) * 100;
}

/** Rwandan phone numbers for display: +250 788 123 456 */
export function formatPhone(p: string | null | undefined): string {
  if (!p) return '—';
  const digits = p.replace(/\D/g, '');
  const local = digits.startsWith('250') ? digits.slice(3) : digits.replace(/^0/, '');
  if (local.length === 9) return `+250 ${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`;
  return p;
}
