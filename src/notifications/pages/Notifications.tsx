import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bell, CheckCheck } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useI18n } from '@/shared/i18n/I18nProvider';
import { must, rpc, useAction } from '@/shared/hooks/useData';
import { PageHeader } from '@/shared/components/PageHeader';
import { EmptyState } from '@/shared/components/EmptyState';
import { ErrorState, ListSkeleton } from '@/shared/components/DataView';
import { Button } from '@/shared/ui/button';
import { Card, CardContent } from '@/shared/ui/card';
import { cn } from '@/shared/lib/utils';

interface Notification { id: string; kind: string; title: string; body: string; link: string | null; read_at: string | null; created_at: string }

/** In-app alerts (approvals, low stock, material requests, cash differences). Rows are channel-agnostic, so SMS/WhatsApp can send them later. */
export default function Notifications() {
  const { t, timeAgo } = useI18n();
  const navigate = useNavigate();
  const q = useQuery({
    queryKey: ['notifications'],
    queryFn: async () => must(await supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(100)) as Notification[],
  });
  const inv = [['notifications'], ['badge', 'notifications']];
  const markAll = useAction(() => rpc('mark_notifications_read', { p_ids: null }), { invalidate: inv });
  const markOne = useAction((id: string) => rpc('mark_notifications_read', { p_ids: [id] }), { invalidate: inv });
  const unread = (q.data ?? []).filter(n => !n.read_at).length;

  return (
    <div className="space-y-4 max-w-3xl mx-auto">
      <PageHeader title={t('notifications.title')} description={t('notifications.subtitle')}
        actions={unread > 0 && <Button variant="outline" onClick={() => markAll.mutate(undefined)} disabled={markAll.isPending}><CheckCheck className="w-4 h-4 mr-2" aria-hidden />{t('notifications.markAll')}</Button>} />
      <Card>
        <CardContent className="p-0">
          {q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} />
            : q.isLoading ? <ListSkeleton />
            : !q.data?.length ? <EmptyState icon={Bell} title={t('notifications.empty')} text={t('notifications.emptyText')} />
            : (
              <ul>
                {q.data.map(n => (
                  <li key={n.id} className="border-b border-border last:border-0">
                    <button type="button" className={cn('w-full text-left px-4 py-3 flex gap-3 hover:bg-muted/40 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring', !n.read_at && 'bg-primary/5')}
                      onClick={() => { if (!n.read_at) markOne.mutate(n.id); if (n.link) navigate(n.link); }}>
                      <span className={cn('mt-1.5 w-2 h-2 rounded-full shrink-0', n.read_at ? 'bg-transparent' : 'bg-primary')} aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className={cn('block text-sm', !n.read_at && 'font-semibold')}>{n.title}</span>
                        {n.body && <span className="block text-sm text-muted-foreground">{n.body}</span>}
                        <span className="block text-xs text-muted-foreground mt-0.5">{timeAgo(n.created_at)}{!n.read_at && <span className="sr-only"> · {t('notifications.unread')}</span>}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
        </CardContent>
      </Card>
    </div>
  );
}
