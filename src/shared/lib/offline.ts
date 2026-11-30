import { useEffect, useState, useSyncExternalStore } from 'react';

// Offline support.
// 1. Read cache: the last answer of important queries (dashboards, product lists) is kept on the device, so the app
//    can show "Offline — showing data from 10:42" instead of an empty screen.
// 2. POS queue: sales made without internet are kept on the device and sent when the connection is back.
//    Each queued sale carries a client_ref, so sending it twice never makes two sales (create_sale is idempotent).

const PREFIX = 'cse-cache:';

export interface Cached<T> { data: T; at: number }

export function writeCache<T>(key: string, data: T) {
  try { localStorage.setItem(PREFIX + key, JSON.stringify({ data, at: Date.now() })); } catch { /* full or private mode */ }
}

export function readCache<T>(key: string): Cached<T> | null {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as Cached<T>) : null;
  } catch {
    return null;
  }
}

/** Forget every cached answer (on sign-out, so the next person on the phone sees nothing of the previous one) */
export function clearCache() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX)) localStorage.removeItem(k);
  } catch { /* ignore */ }
}

// ───────────── Online status ─────────────
const onlineListeners = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => onlineListeners.forEach(l => l()));
  window.addEventListener('offline', () => onlineListeners.forEach(l => l()));
}
export function useOnline(): boolean {
  return useSyncExternalStore(
    l => { onlineListeners.add(l); return () => onlineListeners.delete(l); },
    () => navigator.onLine,
    () => true,
  );
}

// ───────────── POS queue ─────────────
const QUEUE_KEY = 'cse-pos-queue';
export interface QueuedSale { client_ref: string; payload: Record<string, unknown>; created_at: number; error?: string }

const queueListeners = new Set<() => void>();
let queueSnapshot: QueuedSale[] = readQueue();

function readQueue(): QueuedSale[] {
  try { return JSON.parse(localStorage.getItem(QUEUE_KEY) ?? '[]') as QueuedSale[]; } catch { return []; }
}
function saveQueue(q: QueuedSale[]) {
  queueSnapshot = q;
  try { localStorage.setItem(QUEUE_KEY, JSON.stringify(q)); } catch { /* ignore */ }
  queueListeners.forEach(l => l());
}

export function enqueueSale(payload: Record<string, unknown> & { client_ref: string }) {
  saveQueue([...queueSnapshot, { client_ref: payload.client_ref, payload, created_at: Date.now() }]);
}

export function usePosQueue(): QueuedSale[] {
  return useSyncExternalStore(l => { queueListeners.add(l); return () => queueListeners.delete(l); }, () => queueSnapshot, () => queueSnapshot);
}

let flushing = false;
/** Sends queued sales one by one. A sale the server refuses (e.g. not enough stock) stays with its error for review. */
export async function flushQueue(send: (payload: Record<string, unknown>) => Promise<void>): Promise<{ sent: number; failed: number }> {
  if (flushing || !navigator.onLine) return { sent: 0, failed: 0 };
  flushing = true;
  let sent = 0; let failed = 0;
  try {
    for (const item of [...queueSnapshot]) {
      try {
        await send(item.payload);
        saveQueue(queueSnapshot.filter(q => q.client_ref !== item.client_ref));
        sent++;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        // Network trouble: stop and try again later. A refusal from the server: keep it with the reason.
        if (/fetch|network|Failed to fetch|timeout/i.test(msg)) break;
        saveQueue(queueSnapshot.map(q => (q.client_ref === item.client_ref ? { ...q, error: msg } : q)));
        failed++;
      }
    }
  } finally {
    flushing = false;
  }
  return { sent, failed };
}

export function dropQueued(clientRef: string) {
  saveQueue(queueSnapshot.filter(q => q.client_ref !== clientRef));
}

/** Re-runs a function when the device comes back online */
export function useOnReconnect(fn: () => void) {
  const [, force] = useState(0);
  useEffect(() => {
    const on = () => { fn(); force(n => n + 1); };
    window.addEventListener('online', on);
    return () => window.removeEventListener('online', on);
  }, [fn]);
}
