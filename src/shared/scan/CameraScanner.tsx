import { useEffect, useRef, useState } from 'react';
import { Flashlight, FlashlightOff, Loader2 } from 'lucide-react';
import { useT } from '@/shared/i18n/I18nProvider';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/shared/ui/dialog';
import { scanFeedback } from './feedback';

type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };

// The detector (ZXing compiled to WebAssembly) loads on first use; the .wasm ships with the app (works offline)
let detectorPromise: Promise<Detector> | null = null;
function loadDetector(): Promise<Detector> {
  detectorPromise ??= (async () => {
    const [{ BarcodeDetector, setZXingModuleOverrides }, wasm] = await Promise.all([
      import('barcode-detector/ponyfill'),
      import('zxing-wasm/reader/zxing_reader.wasm?url'),
    ]);
    setZXingModuleOverrides({ locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasm.default : prefix + path) });
    return new BarcodeDetector({ formats: ['qr_code', 'code_128', 'code_39', 'ean_13', 'ean_8', 'upc_a', 'upc_e', 'itf', 'data_matrix'] });
  })();
  return detectorPromise;
}

/** Same code again within this time is the same scan (the camera sees it many times a second) */
const REPEAT_MS = 1500;

/**
 * Camera scanner (back camera, torch when the phone has one). Calls onScan for every code read; `continuous` keeps the
 * camera open for the next scan (counting), otherwise it closes after the first one.
 */
export function CameraScanner({ open, onOpenChange, onScan, continuous = false, title }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onScan: (code: string) => void;
  continuous?: boolean;
  title?: string;
}) {
  const t = useT();
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<'starting' | 'ready' | 'denied' | 'unavailable'>('starting');
  const [torch, setTorch] = useState<{ supported: boolean; on: boolean }>({ supported: false, on: false });
  const [lastCode, setLastCode] = useState('');
  const track = useRef<MediaStreamTrack | null>(null);
  const cb = useRef(onScan);
  cb.current = onScan;

  useEffect(() => {
    if (!open) return;
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer = 0;
    const seen = new Map<string, number>();
    setState('starting');
    setLastCode('');

    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) { setState('unavailable'); return; }
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        if (stopped) { stream.getTracks().forEach(s => s.stop()); return; }
        track.current = stream.getVideoTracks()[0] ?? null;
        const caps = (track.current?.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { torch?: boolean };
        setTorch({ supported: !!caps.torch, on: false });
        if (video.current) {
          video.current.srcObject = stream;
          await video.current.play().catch(() => undefined);
        }
        const detector = await loadDetector();
        if (stopped) return;
        setState('ready');
        const tick = async () => {
          if (stopped || !video.current) return;
          if (video.current.readyState >= 2) {
            try {
              const codes = await detector.detect(video.current);
              const now = Date.now();
              for (const c of codes) {
                const v = c.rawValue?.trim();
                if (!v || now - (seen.get(v) ?? 0) < REPEAT_MS) continue;
                seen.set(v, now);
                scanFeedback(true);
                setLastCode(v);
                cb.current(v);
                if (!continuous) { onOpenChange(false); return; }
              }
            } catch { /* a frame that can't be read: try the next one */ }
          }
          timer = window.setTimeout(tick, 150);
        };
        tick();
      } catch (e) {
        setState((e as DOMException)?.name === 'NotAllowedError' ? 'denied' : 'unavailable');
      }
    })();

    return () => {
      stopped = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach(s => s.stop());
      track.current = null;
    };
  }, [open, continuous, onOpenChange]);

  const toggleTorch = async () => {
    const next = !torch.on;
    try {
      await track.current?.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorch(s => ({ ...s, on: next }));
    } catch { setTorch({ supported: false, on: false }); }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md p-0 gap-0 overflow-hidden">
        <DialogHeader className="px-5 pt-5 pb-3">
          <DialogTitle>{title ?? t('scan.cameraTitle')}</DialogTitle>
          <DialogDescription>{continuous ? t('scan.cameraHintContinuous') : t('scan.cameraHint')}</DialogDescription>
        </DialogHeader>
        <div className="relative bg-black aspect-[4/3]">
          <video ref={video} className="absolute inset-0 w-full h-full object-cover" playsInline muted aria-label={t('scan.cameraTitle')} />
          {/* Aiming frame */}
          <div className="absolute inset-x-[12%] top-1/2 -translate-y-1/2 h-1/3 rounded-lg border-2 border-primary/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" aria-hidden />
          {state === 'starting' && (
            <div className="absolute inset-0 flex items-center justify-center text-white gap-2 text-sm">
              <Loader2 className="w-5 h-5 animate-spin" aria-hidden />{t('scan.starting')}
            </div>
          )}
          {(state === 'denied' || state === 'unavailable') && (
            <div role="alert" className="absolute inset-0 flex items-center justify-center p-6 text-center text-white text-sm">
              {state === 'denied' ? t('scan.denied') : t('scan.unavailable')}
            </div>
          )}
        </div>
        <div className="px-5 py-3 flex items-center gap-2 border-t border-border">
          <p className="flex-1 min-w-0 text-sm truncate" aria-live="polite">
            {lastCode ? <><span className="text-muted-foreground">{t('scan.last')}</span> <span className="font-mono">{lastCode}</span></> : null}
          </p>
          {torch.supported && (
            <Button type="button" variant="outline" size="icon" onClick={toggleTorch} aria-pressed={torch.on}
              aria-label={torch.on ? t('scan.torchOff') : t('scan.torchOn')}>
              {torch.on ? <FlashlightOff className="w-4 h-4" /> : <Flashlight className="w-4 h-4" />}
            </Button>
          )}
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>{t('scan.done')}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
