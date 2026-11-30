import { useState } from 'react';
import { useInstall } from '@/shared/lib/pwa';
import { useT } from '@/shared/i18n/I18nProvider';
import { Button } from '@/shared/ui/button';
import { Card, CardContent } from '@/shared/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/shared/ui/dialog';
import { Download, Share, PlusSquare, Smartphone, X } from 'lucide-react';

const DISMISS_KEY = 'cse-install-dismissed';

function IosSteps({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useT();
  const step = 'w-6 h-6 rounded-full bg-primary text-primary-foreground text-xs flex items-center justify-center shrink-0';
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{t('install.iosTitle')}</DialogTitle>
          <DialogDescription>{t('install.iosSubtitle')}</DialogDescription>
        </DialogHeader>
        <ol className="space-y-3 text-sm">
          <li className="flex items-center gap-3"><span className={step}>1</span> {t('install.iosStep1')}</li>
          <li className="flex items-center gap-3"><span className={step}>2</span> <Share className="w-4 h-4 text-primary" aria-hidden /> {t('install.iosStep2')}</li>
          <li className="flex items-center gap-3"><span className={step}>3</span> <PlusSquare className="w-4 h-4" aria-hidden /> {t('install.iosStep3')}</li>
        </ol>
      </DialogContent>
    </Dialog>
  );
}

/** "Install app" button. Renders nothing when not possible or already installed. */
export function InstallButton({ className, compact = false }: { className?: string; compact?: boolean }) {
  const t = useT();
  const { state, install } = useInstall();
  const [ios, setIos] = useState(false);
  if (state === 'installed' || state === 'unavailable') return null;
  return (
    <>
      <Button variant="outline" size={compact ? 'icon' : 'sm'} className={className}
        onClick={() => (state === 'prompt' ? install() : setIos(true))} aria-label={t('install.button')}>
        <Download className="w-4 h-4" />{!compact && <span className="ml-2">{t('install.button')}</span>}
      </Button>
      <IosSteps open={ios} onOpenChange={setIos} />
    </>
  );
}

/** Dashboard card inviting staff to install the app on their phone (can be dismissed). */
export function InstallCard() {
  const t = useT();
  const { state, install } = useInstall();
  const [ios, setIos] = useState(false);
  const [dismissed, setDismissed] = useState(() => {
    try { return localStorage.getItem(DISMISS_KEY) === '1'; } catch { return false; }
  });
  if (dismissed || state === 'installed' || state === 'unavailable') return null;
  const dismiss = () => {
    setDismissed(true);
    try { localStorage.setItem(DISMISS_KEY, '1'); } catch { /* private mode */ }
  };
  return (
    <Card className="border-primary/30 bg-gradient-to-r from-primary/10 to-accent/10">
      <CardContent className="p-4 flex flex-wrap sm:flex-nowrap items-center gap-4">
        <img src="/icon-maskable-192.png" alt="" className="w-12 h-12 rounded-xl shadow-sm" />
        <div className="flex-1 min-w-0">
          <p className="font-semibold flex items-center gap-1.5"><Smartphone className="w-4 h-4 text-primary" aria-hidden /> {t('install.cardTitle')}</p>
          <p className="text-sm text-muted-foreground">{t('install.cardText')}</p>
        </div>
        <Button className="gap-2 shrink-0" onClick={() => (state === 'prompt' ? install() : setIos(true))}>
          <Download className="w-4 h-4" /> {t('install.short')}
        </Button>
        <Button size="icon" variant="ghost" className="shrink-0" onClick={dismiss} aria-label={t('common.notNow')}><X className="w-4 h-4" /></Button>
        <IosSteps open={ios} onOpenChange={setIos} />
      </CardContent>
    </Card>
  );
}
