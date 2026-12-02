import type { ReactNode } from 'react';
import { AlertCircle, ChevronRight, type LucideIcon } from 'lucide-react';
import { useT } from '@/shared/i18n/I18nProvider';
import { errorText } from '@/shared/lib/errors';
import { Button } from '@/shared/ui/button';
import { Card, CardContent } from '@/shared/ui/card';
import { Skeleton } from '@/shared/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/ui/table';
import { cn } from '@/shared/lib/utils';
import { EmptyState } from './EmptyState';

export interface Column<T> {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** Right-align numbers and money */
  align?: 'left' | 'right' | 'center';
  className?: string;
  /** Hide on the phone card (the card shows `primary`, `secondary`, `aside` and these as label: value) */
  hideOnCard?: boolean;
}

/** Error with a retry button */
export function ErrorState({ error, onRetry, className }: { error: unknown; onRetry?: () => void; className?: string }) {
  const t = useT();
  return (
    <div role="alert" className={cn('text-center py-10 px-4', className)}>
      <div className="w-12 h-12 mx-auto rounded-2xl bg-destructive/10 flex items-center justify-center mb-3">
        <AlertCircle className="w-6 h-6 text-destructive" aria-hidden />
      </div>
      <p className="font-semibold">{t('errors.loadFailed')}</p>
      <p className="text-sm text-muted-foreground mt-1">{errorText(error, t)}</p>
      {onRetry && <Button variant="outline" size="sm" className="mt-4" onClick={onRetry}>{t('common.retry')}</Button>}
    </div>
  );
}

/** Skeleton rows while a list loads (never a spinner for a whole page) */
export function ListSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="space-y-2 p-4" aria-busy="true">
      {Array.from({ length: rows }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}
    </div>
  );
}

/**
 * A list that is a table on tablets/desktops and cards on phones, with loading, empty and error states built in.
 * On phones each card shows `card.primary` (bold), `card.secondary` (muted), `card.aside` (right) and the columns.
 */
export function DataView<T>({ rows, columns, rowKey, loading, error, onRetry, empty, onRowClick, card, footer, className }: {
  rows: T[] | undefined;
  columns: Column<T>[];
  rowKey: (row: T) => string;
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  empty: { icon: LucideIcon; title: ReactNode; text?: ReactNode; action?: ReactNode };
  onRowClick?: (row: T) => void;
  card?: { primary: (row: T) => ReactNode; secondary?: (row: T) => ReactNode; aside?: (row: T) => ReactNode };
  footer?: ReactNode;
  className?: string;
}) {
  if (error) return <Card className={className}><CardContent className="p-0"><ErrorState error={error} onRetry={onRetry} /></CardContent></Card>;
  if (loading || !rows) return <Card className={className}><CardContent className="p-0"><ListSkeleton /></CardContent></Card>;
  if (rows.length === 0) return <Card className={className}><CardContent className="p-0"><EmptyState {...empty} /></CardContent></Card>;
  const align = (a?: string) => (a === 'right' ? 'text-right' : a === 'center' ? 'text-center' : '');
  const cardCols = columns.filter(c => !c.hideOnCard);
  return (
    <div className={className}>
      {/* Phones: cards */}
      <ul className="md:hidden space-y-2">
        {rows.map(row => {
          const inner = (
            <CardContent className="p-4">
              {card && (
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold break-words">{card.primary(row)}</p>
                    {card.secondary && <p className="text-sm text-muted-foreground break-words line-clamp-2">{card.secondary(row)}</p>}
                  </div>
                  <div className="flex items-center gap-1 shrink-0 max-w-[50%]">
                    {card.aside && <div className="text-right">{card.aside(row)}</div>}
                    {onRowClick && <ChevronRight className="w-4 h-4 text-muted-foreground" aria-hidden />}
                  </div>
                </div>
              )}
              {cardCols.length > 0 && (
                <dl className={cn('grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm', card && 'mt-3')}>
                  {cardCols.map(c => (
                    <div key={c.key} className="min-w-0">
                      <dt className="text-xs text-muted-foreground">{c.header}</dt>
                      <dd className="break-words">{c.cell(row)}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </CardContent>
          );
          return (
            <li key={rowKey(row)}>
              {onRowClick
                ? <button type="button" onClick={() => onRowClick(row)} className="w-full text-left rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"><Card className="hover:bg-muted/40 transition-colors">{inner}</Card></button>
                : <Card>{inner}</Card>}
            </li>
          );
        })}
      </ul>
      {/* Tablets / desktops: table */}
      <Card className="hidden md:block overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                {columns.map(c => <TableHead key={c.key} className={cn(align(c.align), 'whitespace-nowrap', c.className)}>{c.header}</TableHead>)}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(row => (
                <TableRow key={rowKey(row)}
                  className={cn(onRowClick && 'cursor-pointer')}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  onKeyDown={onRowClick ? e => { if (e.key === 'Enter') onRowClick(row); } : undefined}
                  tabIndex={onRowClick ? 0 : undefined}>
                  {columns.map(c => <TableCell key={c.key} className={cn(align(c.align), c.align === 'right' && 'tabular-nums whitespace-nowrap', c.className)}>{c.cell(row)}</TableCell>)}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Card>
      {footer}
    </div>
  );
}

/** Previous / next pager for server-paged lists */
export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const t = useT();
  if (total <= pageSize) return null;
  const pages = Math.ceil(total / pageSize);
  return (
    <nav aria-label={t('pagination.label')} className="flex items-center justify-between gap-2 pt-3 text-sm">
      <span className="text-muted-foreground">
        {t('pagination.showing', { from: page * pageSize + 1, to: Math.min(total, (page + 1) * pageSize), total })}
      </span>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={page === 0} onClick={() => onPage(page - 1)}>{t('pagination.previous')}</Button>
        <Button variant="outline" size="sm" disabled={page + 1 >= pages} onClick={() => onPage(page + 1)}>{t('pagination.next')}</Button>
      </div>
    </nav>
  );
}
