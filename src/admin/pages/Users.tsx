import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { KeyRound, Plus, ShieldCheck, UserRound } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useI18n } from '@/shared/i18n/I18nProvider';
import { must, rpc, useAction, useLocations } from '@/shared/hooks/useData';
import { PageHeader } from '@/shared/components/PageHeader';
import { DataView } from '@/shared/components/DataView';
import { Pill } from '@/shared/components/StatusPill';
import { Section } from '@/shared/components/Section';
import { FormDialog } from '@/shared/forms/FormDialog';
import { SelectField, TextField, hasErrors } from '@/shared/forms/Fields';
import { Button } from '@/shared/ui/button';
import { Checkbox } from '@/shared/ui/checkbox';
import { Switch } from '@/shared/ui/switch';
import { Label } from '@/shared/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/ui/tabs';
import { formatPhone } from '@/shared/lib/format';
import { ROLE_KEYS } from '@/shared/lib/permissions';
import type { MessageKey } from '@/shared/i18n/messages';

interface Person {
  user_id: string; email: string; full_name: string; phone: string | null; role: string; is_active: boolean; last_seen_at: string | null;
  user_divisions: { division_id: string }[]; user_sites: { location_id: string }[];
}
const SEES_ALL = ['owner', 'accountant'];

function newPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  return Array.from(crypto.getRandomValues(new Uint32Array(10)), n => chars[n % chars.length]).join('');
}

/** Owner: create accounts with a first password, set role, divisions and sites, deactivate */
export default function Users() {
  const { t, timeAgo } = useI18n();
  const { divisions, divisionById, user } = useAuth();
  const { data: sites = [] } = useLocations(null, ['site']);
  const [edit, setEdit] = useState<Person | null | undefined>(undefined);
  const people = useQuery({
    queryKey: ['users'],
    queryFn: async () => must(await supabase.from('profiles').select('*, user_divisions(division_id), user_sites(location_id)').order('full_name')) as unknown as Person[],
  });
  const matrix = useQuery({
    queryKey: ['users', 'matrix'],
    queryFn: async () => {
      const [p, rp] = await Promise.all([supabase.from('permissions').select('key, description').order('key'), supabase.from('role_permissions').select('role_key, permission_key')]);
      return { perms: must(p) as { key: string; description: string }[], grants: new Set((must(rp) as { role_key: string; permission_key: string }[]).map(g => `${g.role_key}:${g.permission_key}`)) };
    },
  });

  const blank = { full_name: '', email: '', phone: '', role: 'cashier', password: '', is_active: true, divisions: [] as string[], sites: [] as string[] };
  const [f, setF] = useState(blank);
  const [e, setE] = useState<Record<string, string | undefined>>({});
  useEffect(() => {
    if (edit === undefined) return;
    setE({});
    setF(edit ? { full_name: edit.full_name, email: edit.email, phone: edit.phone ?? '', role: edit.role, password: '', is_active: edit.is_active,
      divisions: edit.user_divisions.map(d => d.division_id), sites: edit.user_sites.map(s => s.location_id) } : { ...blank, password: newPassword() });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [edit]);
  const toggle = (k: 'divisions' | 'sites', id: string) => setF(s => ({ ...s, [k]: s[k].includes(id) ? s[k].filter(x => x !== id) : [...s[k], id] }));
  const save = useAction(async () => {
    const scope = { division_ids: SEES_ALL.includes(f.role) ? [] : f.divisions, site_ids: f.role === 'site_supervisor' ? f.sites : [] };
    if (edit) await rpc('admin_update_user', { p: { user_id: edit.user_id, full_name: f.full_name, phone: f.phone, role: f.role, is_active: f.is_active, ...scope, password: f.password || undefined } });
    else await rpc('admin_create_user', { p: { email: f.email, password: f.password, full_name: f.full_name, phone: f.phone, role: f.role, ...scope } });
  }, { success: t('admin.users.saved'), invalidate: [['users']], onSuccess: () => setEdit(undefined) });
  const submit = () => {
    const err = {
      full_name: f.full_name.trim().length < 2 ? t('validation.nameMin') : undefined,
      email: !edit && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.trim()) ? t('validation.email') : undefined,
      password: (!edit || f.password) && f.password.length < 8 ? t('validation.passwordMin') : undefined,
      divisions: !SEES_ALL.includes(f.role) && f.divisions.length === 0 ? t('admin.users.pickDivision') : undefined,
    };
    setE(err); if (!hasErrors(err)) save.mutate(undefined);
  };
  const isSelf = edit?.user_id === user?.id;
  const roleOpts = useMemo(() => ROLE_KEYS.map(r => ({ value: r, label: t(`status.role_${r}` as MessageKey) })), [t]);

  return (
    <div className="space-y-4 max-w-6xl mx-auto">
      <PageHeader title={t('nav.pages.users')} description={t('admin.users.subtitle')}
        actions={<Button onClick={() => setEdit(null)}><Plus className="w-4 h-4 mr-2" aria-hidden />{t('admin.users.new')}</Button>} />
      <Tabs defaultValue="people">
        <TabsList><TabsTrigger value="people">{t('admin.users.people')}</TabsTrigger><TabsTrigger value="roles">{t('admin.users.roles')}</TabsTrigger></TabsList>
        <TabsContent value="people" className="mt-3">
          <DataView rows={people.data} loading={people.isLoading} error={people.error} onRetry={() => people.refetch()} rowKey={p => p.user_id} onRowClick={p => setEdit(p)}
            empty={{ icon: UserRound, title: t('admin.users.empty') }}
            card={{ primary: p => p.full_name, secondary: p => p.email, aside: p => <Pill tone={p.is_active ? 'info' : 'neutral'} icon={null}>{t(`status.role_${p.role}` as MessageKey)}</Pill> }}
            columns={[
              { key: 'n', header: t('common.name'), hideOnCard: true, cell: p => <span className="font-medium">{p.full_name}</span> },
              { key: 'e', header: t('common.email'), hideOnCard: true, cell: p => p.email },
              { key: 'p', header: t('common.phone'), cell: p => formatPhone(p.phone) },
              { key: 'r', header: t('admin.users.role'), hideOnCard: true, cell: p => <Pill tone="info" icon={null}>{t(`status.role_${p.role}` as MessageKey)}</Pill> },
              { key: 'd', header: t('admin.users.divisions'), cell: p => (SEES_ALL.includes(p.role) ? t('common.allDivisions') : p.user_divisions.map(d => divisionById(d.division_id)?.short_name).filter(Boolean).join(', ') || '—') },
              { key: 's', header: t('common.status'), cell: p => <Pill tone={p.is_active ? 'good' : 'neutral'}>{p.is_active ? t('common.active') : t('common.inactive')}</Pill> },
              { key: 'l', header: t('admin.users.lastSeen'), hideOnCard: true, cell: p => (p.last_seen_at ? timeAgo(p.last_seen_at) : '—') },
            ]} />
        </TabsContent>
        <TabsContent value="roles" className="mt-3">
          <Section title={t('admin.users.matrix')} description={t('admin.users.matrixText')}>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-xs text-left text-muted-foreground"><th className="py-2 pr-2">{t('admin.users.permission')}</th>
                  {ROLE_KEYS.map(r => <th key={r} className="py-2 px-1 text-center whitespace-nowrap">{t(`status.role_${r}` as MessageKey)}</th>)}</tr></thead>
                <tbody>{(matrix.data?.perms ?? []).map(p => (
                  <tr key={p.key} className="border-t border-border">
                    <td className="py-1.5 pr-2">{p.description}</td>
                    {ROLE_KEYS.map(r => <td key={r} className="text-center">{matrix.data?.grants.has(`${r}:${p.key}`)
                      ? <ShieldCheck className="w-4 h-4 text-success inline" aria-label={t('common.yes')} /> : <span className="text-muted-foreground" aria-label={t('common.no')}>·</span>}</td>)}
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </Section>
        </TabsContent>
      </Tabs>

      <FormDialog open={edit !== undefined} onOpenChange={o => { if (!o) setEdit(undefined); }} title={edit ? t('admin.users.edit') : t('admin.users.new')}
        description={edit ? edit.email : t('admin.users.newText')}
        footer={<><Button variant="outline" onClick={() => setEdit(undefined)}>{t('common.cancel')}</Button><Button onClick={submit} disabled={save.isPending}>{t('common.save')}</Button></>}>
        <TextField label={t('admin.users.fullName')} value={f.full_name} onChange={v => setF({ ...f, full_name: v })} error={e.full_name} required />
        {!edit && <TextField label={t('common.email')} type="email" value={f.email} onChange={v => setF({ ...f, email: v })} error={e.email} required />}
        <TextField label={t('common.phone')} type="tel" value={f.phone} onChange={v => setF({ ...f, phone: v })} placeholder="+250 788 123 456" />
        <SelectField label={t('admin.users.role')} value={f.role} onChange={v => setF({ ...f, role: v })} options={roleOpts} hint={isSelf ? t('admin.users.selfHint') : undefined} />
        {!SEES_ALL.includes(f.role) && (
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">{t('admin.users.divisions')}</legend>
            {divisions.map(d => (
              <label key={d.id} className="flex items-center gap-2 text-sm min-h-9"><Checkbox checked={f.divisions.includes(d.id)} onCheckedChange={() => toggle('divisions', d.id)} />{d.name}</label>
            ))}
            {e.divisions && <p role="alert" className="text-xs font-medium text-destructive">{e.divisions}</p>}
          </fieldset>
        )}
        {f.role === 'site_supervisor' && (
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">{t('admin.users.sites')}</legend>
            {sites.map(s => <label key={s.id} className="flex items-center gap-2 text-sm min-h-9"><Checkbox checked={f.sites.includes(s.id)} onCheckedChange={() => toggle('sites', s.id)} />{s.name}</label>)}
          </fieldset>
        )}
        <div className="space-y-1.5">
          <TextField label={edit ? t('admin.users.newPassword') : t('admin.users.firstPassword')} value={f.password} onChange={v => setF({ ...f, password: v })} error={e.password}
            hint={edit ? t('admin.users.passwordKeep') : t('admin.users.passwordShare')} />
          <Button type="button" variant="outline" size="sm" onClick={() => setF({ ...f, password: newPassword() })}><KeyRound className="w-4 h-4 mr-1" aria-hidden />{t('admin.users.generate')}</Button>
        </div>
        {edit && !isSelf && (
          <div className="flex items-center justify-between rounded-lg border border-border p-3">
            <Label htmlFor="active">{t('admin.users.activeLabel')}</Label>
            <Switch id="active" checked={f.is_active} onCheckedChange={v => setF({ ...f, is_active: v })} />
          </div>
        )}
      </FormDialog>
    </div>
  );
}
