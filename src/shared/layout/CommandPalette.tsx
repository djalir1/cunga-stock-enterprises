import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Boxes, FileText, HardHat, Ship, Truck, UserRound } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { visibleNav } from '@/shared/nav/navigation';
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/shared/ui/command';
import type { MessageKey } from '@/shared/i18n/messages';

interface Hit { kind: 'customer' | 'product' | 'sale' | 'project' | 'supplier' | 'shipment'; id: string; title: string; sub: string | null }

const ICON = { customer: UserRound, product: Boxes, sale: FileText, project: HardHat, supplier: Truck, shipment: Ship };
const LINK: Record<Hit['kind'], (id: string) => string> = {
  customer: id => `/customers/${id}`,
  product: id => `/products?id=${id}`,
  sale: id => `/sales/${id}`,
  project: id => `/construction/projects/${id}`,
  supplier: id => `/suppliers?id=${id}`,
  shipment: id => `/trading/shipments/${id}`,
};

function useDebounced<T>(value: T, ms = 250) {
  const [v, setV] = useState(value);
  useEffect(() => { const h = setTimeout(() => setV(value), ms); return () => clearTimeout(h); }, [value, ms]);
  return v;
}

/** Global search: pages plus customers, products, invoices, projects, suppliers and shipments (Ctrl/⌘ K). */
export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useT();
  const navigate = useNavigate();
  const { can, hasDivision } = useAuth();
  const [q, setQ] = useState('');
  const term = useDebounced(q.trim());
  const pages = useMemo(() => visibleNav(can, hasDivision).flatMap(s => s.pages.map(p => ({ ...p, sectionLabel: s.labelKey }))), [can, hasDivision]);

  const { data: hits = [], isFetching } = useQuery({
    queryKey: ['global-search', term],
    enabled: open && term.length >= 2,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('global_search', { q: term });
      if (error) throw error;
      return (data ?? []) as Hit[];
    },
  });

  useEffect(() => { if (!open) setQ(''); }, [open]);
  const go = (to: string) => { onOpenChange(false); navigate(to); };
  const ql = q.trim().toLowerCase();
  const matchingPages = pages.filter(p => !ql || t(p.labelKey).toLowerCase().includes(ql) || t(p.sectionLabel).toLowerCase().includes(ql)).slice(0, ql ? 8 : 12);

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput placeholder={t('shell.palette.placeholder')} value={q} onValueChange={setQ} aria-label={t('shell.search')} />
      <CommandList>
        <CommandEmpty>{isFetching ? t('common.loading') : t('shell.palette.empty')}</CommandEmpty>
        {hits.length > 0 && (
          <CommandGroup heading={t('shell.palette.results')}>
            {hits.map(h => {
              const Icon = ICON[h.kind];
              return (
                <CommandItem key={`${h.kind}-${h.id}`} value={`${h.kind} ${h.title} ${h.sub ?? ''} ${h.id}`} onSelect={() => go(LINK[h.kind](h.id))}>
                  <Icon className="w-4 h-4 mr-2 text-muted-foreground" aria-hidden />
                  <span className="flex-1 truncate">{h.title}</span>
                  <span className="text-xs text-muted-foreground truncate max-w-[40%]">{h.sub}</span>
                  <span className="ml-2 text-[10px] rounded bg-muted px-1.5 py-0.5 text-muted-foreground">{t(`shell.palette.${h.kind}` as MessageKey)}</span>
                </CommandItem>
              );
            })}
          </CommandGroup>
        )}
        {matchingPages.length > 0 && (
          <CommandGroup heading={t('shell.palette.pages')}>
            {matchingPages.map(p => {
              const Icon = p.icon;
              return (
                <CommandItem key={p.key} value={`page ${t(p.labelKey)} ${t(p.sectionLabel)}`} onSelect={() => go(p.path)}>
                  <Icon className="w-4 h-4 mr-2 text-muted-foreground" aria-hidden />
                  <span className="flex-1">{t(p.labelKey)}</span>
                  <span className="text-xs text-muted-foreground">{t(p.sectionLabel)}</span>
                </CommandItem>
              );
            })}
          </CommandGroup>
        )}
        {ql.length > 0 && ql.length < 2 && <p className="px-4 py-2 text-xs text-muted-foreground">{t('shell.palette.typeMore')}</p>}
      </CommandList>
    </CommandDialog>
  );
}
