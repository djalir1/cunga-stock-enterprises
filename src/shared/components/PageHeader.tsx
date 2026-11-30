import type { ReactNode } from 'react';
import { Badge } from '@/shared/ui/badge';
import { ShieldCheck } from 'lucide-react';
import { useT } from '@/shared/i18n/I18nProvider';

/** Title, one-line description and actions at the top of every page. */
export function PageHeader({ title, description, actions, viewOnly = false }: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** Shows a "View only" badge next to the description */
  viewOnly?: boolean;
}) {
  const t = useT();
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">{title}</h1>
        {(description || viewOnly) && (
          <div className="flex flex-wrap items-center gap-2 mt-1">
            {description && <p className="text-muted-foreground">{description}</p>}
            {viewOnly && (
              <Badge variant="outline" className="text-primary border-primary/30 gap-1">
                <ShieldCheck className="w-3 h-3" aria-hidden /> {t('common.viewOnly')}
              </Badge>
            )}
          </div>
        )}
      </div>
      {actions && <div className="flex flex-wrap gap-2 shrink-0">{actions}</div>}
    </div>
  );
}
