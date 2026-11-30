import { useEffect, useState, type ReactNode } from 'react';
import { Check, ChevronsUpDown, UserRound } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { useCustomers, useLocations, useProducts, useSuppliers, priceOf, type CustomerRow, type LocationRow, type ProductRow } from '@/shared/hooks/useData';
import { formatMoney, formatQty } from '@/shared/lib/format';
import { Button } from '@/shared/ui/button';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/shared/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/ui/popover';
import { cn } from '@/shared/lib/utils';
import { FormField, SelectField, type Option } from './Fields';
import type { MessageKey } from '@/shared/i18n/messages';

function useDebounced<T>(value: T, ms = 250) {
  const [v, setV] = useState(value);
  useEffect(() => { const h = setTimeout(() => setV(value), ms); return () => clearTimeout(h); }, [value, ms]);
  return v;
}

/** Search-as-you-type product chooser for one division (name, SKU or barcode) */
export function ProductPicker({ divisionId, value, onChange, label, error, priceLevel, stock, className, placeholder }: {
  divisionId: string | undefined;
  value: ProductRow | null;
  onChange: (p: ProductRow) => void;
  label?: ReactNode;
  error?: string | null;
  /** Show the price at this level in the list */
  priceLevel?: string;
  /** Show stock on hand (product id → qty) */
  stock?: Map<string, number>;
  className?: string;
  placeholder?: string;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const term = useDebounced(q);
  const { data = [], isFetching } = useProducts(divisionId, term, { enabled: open });
  const trigger = (ids?: object) => (
    <PopoverTrigger asChild>
      <Button {...ids} type="button" variant="outline" role="combobox" aria-expanded={open} className={cn('w-full h-11 justify-between font-normal', !value && 'text-muted-foreground')}>
        <span className="truncate">{value ? value.name : placeholder ?? t('common.choose')}</span>
        <ChevronsUpDown className="w-4 h-4 opacity-60 shrink-0" aria-hidden />
      </Button>
    </PopoverTrigger>
  );
  const list = (
    <PopoverContent className="p-0 w-[--radix-popover-trigger-width] min-w-72" align="start">
      <Command shouldFilter={false}>
        <CommandInput placeholder={t('common.searchPlaceholder')} value={q} onValueChange={setQ} />
        <CommandList>
          <CommandEmpty>{isFetching ? t('common.loading') : t('common.noResults')}</CommandEmpty>
          <CommandGroup>
            {data.map(p => {
              const price = priceLevel ? priceOf(p, priceLevel) : null;
              const onHand = stock?.get(p.id);
              return (
                <CommandItem key={p.id} value={p.id} onSelect={() => { onChange(p); setOpen(false); }} className="py-2">
                  <Check className={cn('w-4 h-4 mr-2', value?.id === p.id ? 'opacity-100' : 'opacity-0')} aria-hidden />
                  <div className="flex-1 min-w-0">
                    <p className="truncate">{p.name}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      {p.sku}{onHand !== undefined && ` · ${formatQty(onHand, p.base_unit)}`}
                    </p>
                  </div>
                  {price !== null && <span className="text-xs tabular-nums ml-2">{formatMoney(price)}</span>}
                </CommandItem>
              );
            })}
          </CommandGroup>
        </CommandList>
      </Command>
    </PopoverContent>
  );
  return label
    ? <FormField label={label} error={error} className={className}>{ids => <Popover open={open} onOpenChange={setOpen}>{trigger(ids)}{list}</Popover>}</FormField>
    : <div className={className}><Popover open={open} onOpenChange={setOpen}>{trigger()}{list}</Popover></div>;
}

/** Customer chooser with search; `allowWalkIn` adds "Walk-in customer" (null) */
export function CustomerPicker({ value, onChange, label, error, allowWalkIn, kinds, className }: {
  value: CustomerRow | null;
  onChange: (c: CustomerRow | null) => void;
  label?: ReactNode;
  error?: string | null;
  allowWalkIn?: boolean;
  kinds?: string[];
  className?: string;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const term = useDebounced(q);
  const { data = [], isFetching } = useCustomers(term, kinds);
  const body = (ids?: object) => (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button {...ids} type="button" variant="outline" role="combobox" aria-expanded={open} className="w-full h-11 justify-between font-normal">
          <span className="flex items-center gap-2 truncate">
            <UserRound className="w-4 h-4 text-muted-foreground shrink-0" aria-hidden />
            <span className="truncate">{value ? value.name : allowWalkIn ? t('common.walkIn') : t('common.choose')}</span>
          </span>
          <ChevronsUpDown className="w-4 h-4 opacity-60 shrink-0" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="p-0 w-[--radix-popover-trigger-width] min-w-72" align="start">
        <Command shouldFilter={false}>
          <CommandInput placeholder={t('common.searchPlaceholder')} value={q} onValueChange={setQ} />
          <CommandList>
            <CommandEmpty>{isFetching ? t('common.loading') : t('common.noResults')}</CommandEmpty>
            <CommandGroup>
              {allowWalkIn && (
                <CommandItem value="walk-in" onSelect={() => { onChange(null); setOpen(false); }}>
                  <Check className={cn('w-4 h-4 mr-2', !value ? 'opacity-100' : 'opacity-0')} aria-hidden /> {t('common.walkIn')}
                </CommandItem>
              )}
              {data.map(c => (
                <CommandItem key={c.id} value={c.id} onSelect={() => { onChange(c); setOpen(false); }} className="py-2">
                  <Check className={cn('w-4 h-4 mr-2', value?.id === c.id ? 'opacity-100' : 'opacity-0')} aria-hidden />
                  <div className="flex-1 min-w-0">
                    <p className="truncate">{c.name}</p>
                    <p className="text-xs text-muted-foreground truncate">{c.phone ?? ''}</p>
                  </div>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
  return label ? <FormField label={label} error={error} className={className}>{ids => body(ids)}</FormField> : <div className={className}>{body()}</div>;
}

export function LocationSelect({ divisionId, types, value, onChange, label, error, className, exclude }: {
  divisionId?: string | null; types?: LocationRow['type'][]; value: string; onChange: (id: string) => void;
  label: ReactNode; error?: string | null; className?: string; exclude?: string;
}) {
  const t = useT();
  const { data = [] } = useLocations(divisionId, types);
  const options: Option[] = data.filter(l => l.id !== exclude).map(l => ({ value: l.id, label: `${l.name} · ${t(`status.location_${l.type}` as MessageKey)}` }));
  return <SelectField label={label} value={value} onChange={onChange} options={options} error={error} className={className} placeholder={t('common.choose')} />;
}

export function SupplierSelect({ value, onChange, label, error, className }: { value: string; onChange: (id: string) => void; label: ReactNode; error?: string | null; className?: string }) {
  const t = useT();
  const { data = [] } = useSuppliers();
  return <SelectField label={label} value={value} onChange={onChange} error={error} className={className} placeholder={t('common.choose')}
    options={data.map(s => ({ value: s.id, label: `${s.name}${s.country !== 'Rwanda' ? ` · ${s.country}` : ''}` }))} />;
}

/** Cash, MTN MoMo, Airtel Money, Bank, Cheque (+ Credit when `withCredit`) from company settings */
export function usePaymentMethods(withCredit = false): Option[] {
  const { settings } = useAuth();
  return (settings?.payment_methods ?? []).filter(m => withCredit || m.code !== 'credit').map(m => ({ value: m.code, label: m.name }));
}

export function MethodSelect({ value, onChange, label, error, className, withCredit }: {
  value: string; onChange: (v: string) => void; label: ReactNode; error?: string | null; className?: string; withCredit?: boolean;
}) {
  const options = usePaymentMethods(withCredit);
  return <SelectField label={label} value={value} onChange={onChange} options={options} error={error} className={className} />;
}

export function usePriceLevels(): Option[] {
  const { settings } = useAuth();
  return (settings?.price_levels ?? []).map(l => ({ value: l.code, label: l.name }));
}

export function useDivisionOptions(): Option[] {
  const { divisions } = useAuth();
  return divisions.map(d => ({ value: d.id, label: d.name }));
}
