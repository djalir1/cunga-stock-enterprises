import { WELCOME_KEY } from '../welcome';
import { useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { z } from 'zod';
import { Loader2, LogIn, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import type { MessageKey } from '@/shared/i18n/messages';
import { errorText } from '@/shared/lib/errors';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/ui/card';

const schema = z.object({
  email: z.string().trim().email('validation.email'),
  password: z.string().min(6, 'validation.passwordMin'),
});
type Errors = Partial<Record<'email' | 'password', MessageKey>>;

// Shown only when VITE_DEMO_MODE=true (never in production)
const DEMO_MODE = import.meta.env.VITE_DEMO_MODE === 'true';
const DEMO_PASSWORD = 'Demo@2026';
const DEMO_ACCOUNTS: { email: string; label: MessageKey; scope: MessageKey }[] = [
  { email: 'owner@demo.cungastock.rw', label: 'auth.demo.owner', scope: 'auth.demo.allDivisions' },
  { email: 'accountant@demo.cungastock.rw', label: 'auth.demo.accountant', scope: 'auth.demo.allDivisions' },
  { email: 'construction@demo.cungastock.rw', label: 'auth.demo.manager', scope: 'auth.demo.construction' },
  { email: 'hardware@demo.cungastock.rw', label: 'auth.demo.manager', scope: 'auth.demo.hardware' },
  { email: 'trading@demo.cungastock.rw', label: 'auth.demo.manager', scope: 'auth.demo.trading' },
  { email: 'oil@demo.cungastock.rw', label: 'auth.demo.manager', scope: 'auth.demo.industrial' },
  { email: 'cashier@demo.cungastock.rw', label: 'auth.demo.cashier', scope: 'auth.demo.hardware' },
  { email: 'store@demo.cungastock.rw', label: 'auth.demo.storekeeper', scope: 'auth.demo.hardwareTrading' },
  { email: 'site@demo.cungastock.rw', label: 'auth.demo.site', scope: 'auth.demo.sites' },
];



export default function Auth() {
  const t = useT();
  const location = useLocation();
  const { signIn, user } = useAuth();
  const [form, setForm] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);

  const from = (location.state as { from?: string } | null)?.from;
  if (user) return <Navigate to={from && from.startsWith('/') && !from.startsWith('/auth') ? from : '/home'} replace />;

  const submit = async (email: string, password: string) => {
    const parsed = schema.safeParse({ email, password });
    if (!parsed.success) {
      const out: Errors = {};
      for (const e of parsed.error.errors) out[e.path[0] as keyof Errors] ??= e.message as MessageKey;
      setErrors(out);
      return;
    }
    setErrors({});
    setBusy(true);
    const { error } = await signIn(parsed.data.email, parsed.data.password);
    setBusy(false);
    if (error) toast.error(t('auth.loginFailed'), { description: /invalid/i.test(error.message) ? t('auth.wrongPassword') : errorText(error, t) });
    // The app greets the person by name once their account has loaded (AppShell)
    else { try { sessionStorage.setItem(WELCOME_KEY, '1'); } catch { /* private mode */ } }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4 py-10">
      <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden>
        <div className="absolute top-0 left-1/4 w-96 h-96 bg-primary/10 rounded-full blur-3xl" />
        <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-success/10 rounded-full blur-3xl" />
      </div>

      <div className="w-full max-w-md relative space-y-4">
        <Card className="animate-scale-in">
          <CardHeader className="text-center pb-2">
            <img src="/brand/cunga-stock-wordmark.png" alt={t('common.appFullName')} className="mx-auto w-60 max-w-full h-auto object-contain rounded-2xl bg-white p-3" />
            <CardTitle className="sr-only">{t('common.appFullName')}</CardTitle>
            <CardDescription className="pt-2">{t('auth.tagline')}</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={e => { e.preventDefault(); submit(form.email, form.password); }} className="space-y-4" noValidate>
              <div className="space-y-2">
                <Label htmlFor="email">{t('auth.email')}</Label>
                <Input id="email" type="email" autoComplete="email" inputMode="email" placeholder={t('auth.emailPlaceholder')} className="h-12"
                  value={form.email} onChange={e => setForm({ ...form, email: e.target.value })}
                  aria-invalid={!!errors.email} aria-describedby={errors.email ? 'email-error' : undefined} />
                {errors.email && <p id="email-error" role="alert" className="text-sm text-destructive">{t(errors.email)}</p>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">{t('auth.password')}</Label>
                <Input id="password" type="password" autoComplete="current-password" placeholder="••••••••" className="h-12"
                  value={form.password} onChange={e => setForm({ ...form, password: e.target.value })}
                  aria-invalid={!!errors.password} aria-describedby={errors.password ? 'password-error' : undefined} />
                {errors.password && <p id="password-error" role="alert" className="text-sm text-destructive">{t(errors.password)}</p>}
              </div>
              <Button type="submit" className="w-full h-12 text-base" disabled={busy}>
                {busy ? <Loader2 className="mr-2 h-5 w-5 animate-spin" aria-hidden /> : <LogIn className="mr-2 h-5 w-5" aria-hidden />}
                {busy ? t('auth.loggingIn') : t('auth.login')}
              </Button>
              <p className="text-xs text-muted-foreground text-center">{t('auth.noAccount')}</p>
            </form>
          </CardContent>
        </Card>

        {DEMO_MODE && (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">{t('auth.demo.title')}</CardTitle>
              <CardDescription>{t('auth.demo.text')}</CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {DEMO_ACCOUNTS.map(a => (
                <Button key={a.email} type="button" variant="outline" disabled={busy} className="h-auto py-2.5 justify-start text-left"
                  onClick={() => { setForm({ email: a.email, password: DEMO_PASSWORD }); submit(a.email, DEMO_PASSWORD); }}>
                  <UserRound className="w-4 h-4 mr-2 shrink-0 text-primary" aria-hidden />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold truncate">{t(a.label)}</span>
                    <span className="block text-xs text-muted-foreground font-normal truncate">{t(a.scope)}</span>
                  </span>
                </Button>
              ))}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
