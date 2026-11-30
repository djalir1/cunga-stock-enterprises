import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { setCompanyFormat } from '@/shared/lib/format';
import { authStorage } from '@/shared/lib/authStorage';
import { readCache, writeCache } from '@/shared/lib/offline';
import type { Can, Permission } from '@/shared/lib/permissions';
import type { Access, CompanySettings, Division, DivisionCode } from '@/shared/lib/types';

interface AuthContextType {
  user: User | null;
  session: Session | null;
  /** Role, permissions and divisions (null = signed in but no profile) */
  access: Access | null;
  /** The ONE permission check for the UI (mirrors private.has_perm): hides pages, menus and buttons */
  can: Can;
  /** Divisions this person can open, in display order */
  divisions: Division[];
  divisionByCode: (code: DivisionCode) => Division | undefined;
  divisionById: (id: string | null | undefined) => Division | undefined;
  hasDivision: (code: DivisionCode) => boolean;
  settings: CompanySettings | null;
  loading: boolean;
  /** Reloads access, divisions and settings (after changing settings or a user's role) */
  refresh: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

interface Loaded { access: Access | null; divisions: Division[]; settings: CompanySettings | null }
const EMPTY: Loaded = { access: null, divisions: [], settings: null };

async function load(): Promise<Loaded> {
  const { data, error } = await supabase.rpc('my_access');
  if (error) throw error;
  const access = (data as unknown as Access | null) ?? null;
  if (!access?.is_active) return { access, divisions: [], settings: null };
  const [{ data: divs, error: dErr }, { data: settings, error: sErr }] = await Promise.all([
    supabase.from('divisions').select('id, code, name, short_name, description, icon, sort_order').eq('is_active', true).order('sort_order'),
    supabase.from('company_settings').select('*').eq('id', 1).maybeSingle(),
  ]);
  if (dErr) throw dErr;
  if (sErr) throw sErr;
  const allowed = new Set(access.division_ids);
  return {
    access,
    divisions: ((divs ?? []) as unknown as Division[]).filter(d => access.sees_all || allowed.has(d.id)),
    settings: (settings as unknown as CompanySettings) ?? null,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [state, setState] = useState<Loaded>(EMPTY);
  const [loading, setLoading] = useState(true);
  const loadedFor = useRef<string | null>(null);
  const queryClient = useQueryClient();

  const apply = useCallback((s: Loaded) => {
    setState(s);
    setCompanyFormat(s.settings?.timezone, s.settings?.currency);
  }, []);

  const fetchFor = useCallback(async (userId: string) => {
    try {
      const s = await load();
      apply(s);
      writeCache(`access:${userId}`, s);
      supabase.rpc('touch_presence').then(({ error }) => { if (error) console.warn('Presence not saved', error.message); });
    } catch (err) {
      // Offline: open with what this device saw last, so the app still works on a bad connection
      const cached = readCache<Loaded>(`access:${userId}`);
      if (cached) apply(cached.data);
      else throw err;
    }
  }, [apply]);

  useEffect(() => {
    let cancelled = false;
    const applySession = async (s: Session | null) => {
      setSession(s);
      setUser(s?.user ?? null);
      if (!s?.user) {
        loadedFor.current = null;
        apply(EMPTY);
        setLoading(false);
        return;
      }
      if (loadedFor.current === s.user.id) { setLoading(false); return; }
      setLoading(true);
      for (let attempt = 0; attempt < 3 && !cancelled; attempt++) {
        try {
          await fetchFor(s.user.id);
          loadedFor.current = s.user.id;
          break;
        } catch (err) {
          console.warn('Access not loaded, retrying', err);
          await new Promise(r => setTimeout(r, 800 * (attempt + 1)));
        }
      }
      if (!cancelled) setLoading(false);
    };
    // Never await Supabase calls inside this callback (it holds the auth lock): defer instead
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, s) => {
      setTimeout(() => { if (!cancelled) applySession(s); }, 0);
    });
    return () => { cancelled = true; subscription.unsubscribe(); };
  }, [fetchFor, apply]);

  // Role, divisions or settings changed by the owner: pick it up live
  useEffect(() => {
    if (!user) return;
    const reload = () => { fetchFor(user.id).catch(() => {}); };
    const channel = supabase.channel(`me-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles', filter: `user_id=eq.${user.id}` }, reload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'user_divisions', filter: `user_id=eq.${user.id}` }, reload)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'company_settings' }, reload)
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user, fetchFor]);

  const refresh = useCallback(async () => { if (user) await fetchFor(user.id); }, [user, fetchFor]);

  const signIn = useCallback(async (email: string, password: string) => {
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    if (error) setLoading(false);
    return { error };
  }, []);

  const signOut = useCallback(async () => {
    // Only this device: signing out on the office computer must not sign the owner out of their phone
    const result = await Promise.race([
      supabase.auth.signOut({ scope: 'local' }),
      new Promise<{ error: Error }>(r => setTimeout(() => r({ error: new Error('timeout') }), 5000)),
    ]).catch((e: Error) => ({ error: e }));
    queryClient.clear(); // the next person on this phone never sees the previous person's data
    if (result.error) {
      try {
        for (const key of Object.keys(localStorage)) if (key.startsWith('sb-') && key.includes('-auth-token')) authStorage.removeItem(key);
      } catch { /* storage blocked */ }
      window.location.replace('/auth');
    }
  }, [queryClient]);

  const can = useMemo<Can>(() => {
    const granted = new Set<Permission>(state.access?.is_active ? state.access.permissions : []);
    return (key: Permission) => granted.has(key);
  }, [state.access]);

  const value = useMemo<AuthContextType>(() => ({
    user, session, access: state.access, can, divisions: state.divisions, settings: state.settings, loading, refresh, signIn, signOut,
    divisionByCode: code => state.divisions.find(d => d.code === code),
    divisionById: id => state.divisions.find(d => d.id === id),
    hasDivision: code => state.divisions.some(d => d.code === code),
  }), [user, session, state, can, loading, refresh, signIn, signOut]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
}
