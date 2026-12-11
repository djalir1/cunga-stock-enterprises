import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';

/** Approval requests waiting for a decision (only for people who can decide) */
export function usePendingApprovals(): number {
  const { can, user } = useAuth();
  const enabled = !!user && can('approvals.decide');
  const { data = 0 } = useQuery({
    queryKey: ['badge', 'approvals'],
    enabled,
    staleTime: 30_000,
    refetchInterval: 60_000, // safety net if the live connection drops
    queryFn: async () => {
      const { count, error } = await supabase.from('approval_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending');
      if (error) throw error;
      return count ?? 0;
    },
  });
  return enabled ? data : 0;
}

export function useUnreadNotifications(): number {
  const { user } = useAuth();
  const { data = 0 } = useQuery({
    queryKey: ['badge', 'notifications', user?.id],
    enabled: !!user,
    staleTime: 30_000,
    refetchInterval: 60_000, // safety net if the live connection drops
    queryFn: async () => {
      const { count, error } = await supabase.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null);
      if (error) throw error;
      return count ?? 0;
    },
  });
  return data;
}

/** Keeps badges and the approval queue live: new requests and notifications appear without reloading */
export function useLiveBadges() {
  const { user } = useAuth();
  const qc = useQueryClient();
  useEffect(() => {
    if (!user) return;
    const ch = supabase.channel(`badges-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'approval_requests' }, () => {
        qc.invalidateQueries({ queryKey: ['badge', 'approvals'] });
        qc.invalidateQueries({ queryKey: ['approvals'] });
        qc.invalidateQueries({ queryKey: ['dash'] });
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` }, payload => {
        qc.invalidateQueries({ queryKey: ['badge', 'notifications'] });
        qc.invalidateQueries({ queryKey: ['notifications'] });
        // Pop the new alert on screen too, so nobody has to watch the bell
        const n = payload.new as { title?: string; body?: string };
        if (n.title) toast.info(n.title, { description: n.body || undefined, duration: 6000 });
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [user, qc]);
}
