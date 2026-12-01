import { Plus, Trash2 } from 'lucide-react';
import { useT } from '@/shared/i18n/I18nProvider';
import { ProductPicker } from '@/shared/forms/Pickers';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { formatMoney, formatQty } from '@/shared/lib/format';
import type { ProductRow } from '@/shared/hooks/useData';

export interface Line { key: string; product: ProductRow | null; qty: string; cost: string; grade: string }

export const newLine = (): Line => ({ key: crypto.randomUUID(), product: null, qty: '', cost: '', grade: '' });

/** Product + quantity (+ unit cost) rows for transfers, purchase orders and receipts */
export function LinesEditor({ divisionId, lines, onChange, withCost, available, currency, error }: {
  divisionId: string | undefined;
  lines: Line[];
  onChange: (lines: Line[]) => void;
  withCost?: boolean;
  /** Stock on hand per product at the source location */
  available?: Map<string, number>;
  currency?: string;
  error?: string | null;
}) {
  const t = useT();
  const set = (key: string, patch: Partial<Line>) => onChange(lines.map(l => (l.key === key ? { ...l, ...patch } : l)));
  const total = lines.reduce((s, l) => s + (Number(l.qty) || 0) * (Number(l.cost) || 0), 0);
  return (
    <div className="space-y-3">
      {lines.map((l, i) => {
        const avail = l.product ? available?.get(l.product.id) : undefined;
        const over = avail !== undefined && Number(l.qty) > avail;
        return (
          <div key={l.key} className="rounded-xl border border-border p-3 space-y-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-muted-foreground w-5">{i + 1}</span>
              <ProductPicker className="flex-1" divisionId={divisionId} value={l.product} stock={available}
                onChange={p => set(l.key, { product: p, cost: withCost && !l.cost ? String(p.cost_price) : l.cost })} />
              <Button type="button" variant="ghost" size="icon" aria-label={t('common.removeLine')} onClick={() => onChange(lines.filter(x => x.key !== l.key))}>
                <Trash2 className="w-4 h-4" />
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-2 pl-7">
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">{t('common.quantity')}{l.product ? ` (${l.product.base_unit})` : ''}</span>
                <Input type="number" inputMode="decimal" min={0} step="any" value={l.qty} className="h-11 tabular-nums"
                  aria-invalid={over || undefined} onChange={e => set(l.key, { qty: e.target.value })} />
              </label>
              {withCost && (
                <label className="space-y-1">
                  <span className="text-xs text-muted-foreground">{t('stock.lines.unitCost', { currency: currency ?? 'RWF' })}</span>
                  <Input type="number" inputMode="decimal" min={0} step="any" value={l.cost} className="h-11 tabular-nums"
                    onChange={e => set(l.key, { cost: e.target.value })} />
                </label>
              )}
              {l.product?.track_grades && (
                <label className="space-y-1">
                  <span className="text-xs text-muted-foreground">{t('common.grade')}</span>
                  <Input value={l.grade} className="h-11" onChange={e => set(l.key, { grade: e.target.value })} />
                </label>
              )}
            </div>
            {avail !== undefined && (
              <p className={over ? 'text-xs text-destructive pl-7' : 'text-xs text-muted-foreground pl-7'} role={over ? 'alert' : undefined}>
                {t('stock.lines.available', { qty: formatQty(avail, l.product?.base_unit) })}
              </p>
            )}
          </div>
        );
      })}
      <div className="flex items-center justify-between gap-2">
        <Button type="button" variant="outline" onClick={() => onChange([...lines, newLine()])}><Plus className="w-4 h-4 mr-1" />{t('common.addLine')}</Button>
        {withCost && <span className="text-sm font-semibold tabular-nums">{t('common.total')}: {formatMoney(total, 0, currency)}</span>}
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

/** Lines that have a product and a positive quantity */
export const validLines = (lines: Line[]) => lines.filter(l => l.product && Number(l.qty) > 0);
