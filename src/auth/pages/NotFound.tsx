import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { useT } from '@/shared/i18n/I18nProvider';
import { Button } from '@/shared/ui/button';
import { EmptyState } from '@/shared/components/EmptyState';

export default function NotFound() {
  const t = useT();
  return (
    <div className="min-h-[70vh] flex items-center justify-center p-4">
      <EmptyState icon={Compass} title="404" text={t('notFound.text')}
        action={<Button asChild><Link to="/home">{t('notFound.home')}</Link></Button>} />
    </div>
  );
}
