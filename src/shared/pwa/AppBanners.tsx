import { useUpdateReady } from '@/shared/lib/pwa';
import { useOnline, usePosQueue } from '@/shared/lib/offline';
import { useOfflineDataTime } from '@/shared/hooks/useCachedQuery';
import { useI18n } from '@/shared/i18n/I18nProvider';
import { formatTime } from '@/shared/lib/format';
import { Button } from '@/shared/ui/button';
import { CloudUpload, Sparkles, WifiOff } from 'lucide-react';
import { Link } from 'react-router-dom';

/** Offline warning (with the time of the data shown), sales waiting to be sent, and "new version ready". */
export function AppBanners() {
  const { t, tc } = useI18n();
  const online = useOnline();
  const shownFrom = useOfflineDataTime();
  const queue = usePosQueue();
  const update = useUpdateReady();
  return (
    <>
      {(!online || shownFrom) && (
        <div role="status" className="mb-4 flex items-center gap-2 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-foreground">
          <WifiOff className="w-4 h-4 shrink-0 text-warning" aria-hidden />
          <span>
            <b>{t('banners.offlineTitle')}</b>{' '}
            {shownFrom ? t('banners.offlineText', { time: formatTime(shownFrom) }) : t('banners.offlineNoData')}
          </span>
        </div>
      )}
      {queue.length > 0 && (
        <div role="status" className="mb-4 flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/10 px-4 py-3 text-sm">
          <CloudUpload className="w-4 h-4 text-primary shrink-0" aria-hidden />
          <span className="flex-1">{tc('banners.queued', queue.length)}</span>
          <Button size="sm" variant="outline" asChild><Link to="/hardware/pos">{t('banners.sendNow')}</Link></Button>
        </div>
      )}
      {update.ready && (
        <div role="status" className="mb-4 flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/10 px-4 py-3 text-sm">
          <Sparkles className="w-4 h-4 text-primary shrink-0" aria-hidden />
          <span className="flex-1">{t('banners.updateText')}</span>
          <Button size="sm" onClick={update.apply}>{t('banners.updateNow')}</Button>
        </div>
      )}
    </>
  );
}
