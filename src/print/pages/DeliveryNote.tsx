import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { must } from '@/shared/hooks/useData';
import { formatDate, formatQty } from '@/shared/lib/format';
import { SALE_SELECT, type SaleFull } from '@/sales/pages/SaleDetail';
import { PrintFrame } from '../components/PrintFrame';
import { DocHeader } from '../components/DocHeader';

interface Delivery { id: string; number: string; sale_id: string | null; vehicle: string | null; driver: string | null; driver_phone: string | null;
  route: string | null; destination: string | null; scheduled_date: string; received_by_name: string | null }

/** A4 delivery note. The id may be a delivery or a sale (a sale without a planned delivery prints without truck details). */
export default function DeliveryNote() {
  const t = useT();
  const { id } = useParams();
  const { settings } = useAuth();
  const q = useQuery({
    queryKey: ['print', 'delivery', id],
    queryFn: async () => {
      let delivery = must(await supabase.from('deliveries').select('*').eq('id', id!).maybeSingle()) as Delivery | null;
      const saleId = delivery?.sale_id ?? id!;
      if (!delivery) delivery = must(await supabase.from('deliveries').select('*').eq('sale_id', saleId).order('created_at', { ascending: false }).limit(1).maybeSingle()) as Delivery | null;
      const sale = must(await supabase.from('sales').select(SALE_SELECT).eq('id', saleId).maybeSingle()) as SaleFull | null;
      return { delivery, sale };
    },
  });
  const d = q.data?.delivery; const s = q.data?.sale;
  return (
    <PrintFrame size="A4" ready={!!s && !!settings} error={q.error}>
      {s && settings && (
        <div className="space-y-6">
          <DocHeader settings={settings} title={t('print.deliveryNote')} number={d?.number ?? s.number} date={formatDate(d?.scheduled_date ?? s.sale_date)}
            extra={[[t('print.orderNo'), s.number]]} />
          <div className="grid grid-cols-2 gap-6">
            <div>
              <p className="text-xs uppercase tracking-wide text-gray-500">{t('print.deliverTo')}</p>
              <p className="font-semibold">{s.customers?.name ?? t('common.walkIn')}</p>
              <p>{d?.destination ?? s.customers?.address ?? ''}</p>
              {s.customers?.phone && <p>{s.customers.phone}</p>}
            </div>
            <div>
              <p className="text-xs uppercase tracking-wide text-gray-500">{t('print.transport')}</p>
              <p>{t('print.vehicle')}: {d?.vehicle ?? '……………'}</p>
              <p>{t('print.driver')}: {d?.driver ?? '……………'} {d?.driver_phone ?? ''}</p>
              {d?.route && <p>{t('print.route')}: {d.route}</p>}
              <p>{t('print.from')}: {s.locations?.name}</p>
            </div>
          </div>
          <table className="w-full border-collapse">
            <thead>
              <tr className="bg-[#0B2A5B] text-white text-left">
                <th className="p-2">#</th><th className="p-2">{t('common.product')}</th><th className="p-2 text-right">{t('common.qty')}</th><th className="p-2 text-right">{t('print.received')}</th>
              </tr>
            </thead>
            <tbody>
              {s.sale_lines.map((l, i) => (
                <tr key={l.id} className="border-b border-gray-200">
                  <td className="p-2">{i + 1}</td>
                  <td className="p-2">{l.products?.name}{l.grade ? ` · ${t('common.grade')} ${l.grade}` : ''}</td>
                  <td className="p-2 text-right">{formatQty(l.qty, l.unit_code)}</td>
                  <td className="p-2 text-right">……………</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="grid grid-cols-3 gap-6 pt-16 text-sm">
            {[t('print.dispatchedBy'), t('print.driverSignature'), t('print.receivedBy')].map(x => (
              <div key={x} className="border-t border-black pt-1">{x}{x === t('print.receivedBy') && d?.received_by_name ? `: ${d.received_by_name}` : ''}</div>
            ))}
          </div>
        </div>
      )}
    </PrintFrame>
  );
}
