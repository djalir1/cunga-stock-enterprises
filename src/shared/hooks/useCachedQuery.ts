import { useEffect, useSyncExternalStore } from 'react';
import { useQuery, type QueryKey } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { readCache, writeCache } from '@/shared/lib/offline';

// When the device is offline, cached queries answer with the last data this device saw, and the banner says
// "Offline — showing data from 10:42". This store keeps the oldest such time on screen.
let shownFrom: number | null = null;
const listeners = new Set<() => void>();
function setShownFrom(at: number | null) {
  if (shownFrom === at) return;
  shownFrom = at;
  listeners.forEach(l => l());
}
export function useOfflineDataTime(): number | null {
  return useSyncExternalStore(l => { listeners.add(l); return () => listeners.delete(l); }, () => shownFrom, () => null);
}

/**
 * React Query + device cache. Use for dashboards and lists people need on a bad connection.
 * Returns `cachedAt` when the data shown is the saved copy instead of a fresh answer.
 */
export function useCachedQuery<T>(key: QueryKey, fn: () => Promise<T>, opts: { enabled?: boolean; staleTime?: number } = {}) {
  const { user } = useAuth();
  const cacheKey = `${user?.id ?? 'anon'}:${JSON.stringify(key)}`;
  const q = useQuery({
    queryKey: key,
    enabled: opts.enabled ?? true,
    staleTime: opts.staleTime ?? 60_000,
    retry: (count, err) => navigator.onLine && count < 1 && !!err,
    queryFn: async () => {
      try {
        const data = await fn();
        writeCache(cacheKey, data);
        return { data, cachedAt: null as number | null };
      } catch (err) {
        const cached = readCache<T>(cacheKey);
        if (cached && !navigator.onLine) return { data: cached.data, cachedAt: cached.at };
        if (cached && /fetch|network/i.test(String((err as Error)?.message))) return { data: cached.data, cachedAt: cached.at };
        throw err;
      }
    },
    // Show the saved copy at once while the fresh one loads (fast first paint on 3G/4G). It is not "offline data":
    // the banner only appears when the fresh request actually failed.
    placeholderData: () => {
      const cached = readCache<T>(cacheKey);
      return cached ? { data: cached.data, cachedAt: null } : undefined;
    },
  });
  const cachedAt = q.isPlaceholderData ? null : q.data?.cachedAt ?? null;
  useEffect(() => {
    if (cachedAt) setShownFrom(cachedAt);
    else if (q.isSuccess && !q.isPlaceholderData) setShownFrom(null);
  }, [cachedAt, q.isSuccess, q.isPlaceholderData]);
  // Leaving the page must not leave the banner behind
  useEffect(() => () => { if (cachedAt) setShownFrom(null); }, [cachedAt]);
  return { ...q, data: q.data?.data, cachedAt, isLoading: q.isLoading && !q.data };
}
