import type { ReactNode } from 'react';
import { useT } from '@/shared/i18n/I18nProvider';
import { useDivisionOptions } from '@/shared/forms/Pickers';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui/select';
import { Card, CardContent } from '@/shared/ui/card';

export interface Choice { value: string; label: string }

/** A labelled select with an "All" choice (value 'all') */
export function FilterSelect({ id, label, value, onChange, options, allLabel }: {
  id: string; label: string; value: string; onChange: (v: string) => void; options: Choice[]; allLabel?: string;
}) {
  const t = useT();
  return (
    <div className="space-y-1 min-w-0">
      <Label htmlFor={id} className="text-xs">{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="h-10"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{allLabel ?? t('common.all')}</SelectItem>
          {options.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

export function DivisionFilter({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const t = useT();
  const options = useDivisionOptions();
  if (options.length < 2) return null;
  return <FilterSelect id="f-division" label={t('common.division')} value={value} onChange={onChange} options={options} allLabel={t('common.allDivisions')} />;
}

export function DateFilter({ id, label, value, onChange, min, max }: { id: string; label: string; value: string; onChange: (v: string) => void; min?: string; max?: string }) {
  return (
    <div className="space-y-1 min-w-0">
      <Label htmlFor={id} className="text-xs">{label}</Label>
      <Input id={id} type="date" value={value} min={min} max={max} onChange={e => onChange(e.target.value)} className="h-10" />
    </div>
  );
}

/** Filters in a card: 2 columns on phones, a row on desktop */
export function FilterBar({ children }: { children: ReactNode }) {
  return (
    <Card>
      <CardContent className="p-3 sm:p-4 grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-3 items-end">{children}</CardContent>
    </Card>
  );
}

/** Small totals strip under filters */
export function Totals({ items }: { items: { label: string; value: ReactNode; tone?: 'good' | 'bad' }[] }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
      {items.map(i => (
        <Card key={i.label}>
          <CardContent className="p-3">
            <p className="text-xs text-muted-foreground truncate">{i.label}</p>
            <p className={`text-base sm:text-lg font-bold tabular-nums truncate ${i.tone === 'bad' ? 'text-destructive' : i.tone === 'good' ? 'text-success' : ''}`}>{i.value}</p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
