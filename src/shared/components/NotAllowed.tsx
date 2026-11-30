import { Link } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { useT } from '@/shared/i18n/I18nProvider';
import { Button } from '@/shared/ui/button';
import { Card, CardContent } from '@/shared/ui/card';
import { EmptyState } from './EmptyState';

/** The page exists, but this role may not open it. */
export function NotAllowed() {
  const t = useT();
  return (
    <Card className="max-w-xl mx-auto">
      <CardContent>
        <EmptyState icon={Lock} title={t('notAllowed.title')} text={t('notAllowed.text')}
          action={<Button asChild variant="outline"><Link to="/home">{t('notFound.home')}</Link></Button>} />
      </CardContent>
    </Card>
  );
}
