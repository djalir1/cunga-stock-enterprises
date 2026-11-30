import { Lock } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { Button } from '@/shared/ui/button';
import { Card, CardContent } from '@/shared/ui/card';
import { EmptyState } from '@/shared/components/EmptyState';

/** Signed in, but the account is deactivated (or has no profile yet) */
export function NoAccess() {
  const t = useT();
  const { signOut, user } = useAuth();
  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-background">
      <Card className="max-w-md w-full">
        <CardContent>
          <EmptyState icon={Lock} title={t('auth.noAccessTitle')} text={t('auth.noAccessText', { email: user?.email ?? '' })}
            action={<Button variant="outline" onClick={() => signOut()}>{t('common.signOut')}</Button>} />
        </CardContent>
      </Card>
    </div>
  );
}
