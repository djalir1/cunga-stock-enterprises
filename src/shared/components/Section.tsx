import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/ui/card';
import { cn } from '@/shared/lib/utils';

/** A titled card block with an optional "See all" link or action */
export function Section({ title, description, action, link, linkLabel, children, className, contentClassName }: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  link?: string;
  linkLabel?: string;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
}) {
  return (
    <Card className={className}>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0 p-4 sm:p-5 pb-2 sm:pb-3">
        <div className="min-w-0 flex-1">
          <CardTitle className="text-base">{title}</CardTitle>
          {description && <p className="text-sm text-muted-foreground mt-0.5">{description}</p>}
        </div>
        {action}
        {link && (
          <Link to={link} className="text-sm font-medium text-primary inline-flex items-center gap-0.5 shrink-0 rounded outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {linkLabel} <ChevronRight className="w-4 h-4" aria-hidden />
          </Link>
        )}
      </CardHeader>
      <CardContent className={cn('p-4 sm:p-5 pt-0 sm:pt-0', contentClassName)}>{children}</CardContent>
    </Card>
  );
}

/** Label + value pair for detail pages */
export function Field({ label, children, className }: { label: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn('min-w-0', className)}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium truncate">{children}</dd>
    </div>
  );
}
