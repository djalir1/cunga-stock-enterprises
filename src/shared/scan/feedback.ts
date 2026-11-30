// Scan feedback: a short beep and a vibration (phones), so people know a scan landed without looking at the screen.
let ctx: AudioContext | null = null;

export function scanFeedback(ok = true) {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctx) {
      ctx ??= new Ctx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = ok ? 1800 : 300;
      gain.gain.value = 0.06;
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + (ok ? 0.08 : 0.25));
    }
  } catch { /* no sound: fine */ }
  try { navigator.vibrate?.(ok ? 60 : [80, 60, 80]); } catch { /* no vibration: fine */ }
}
