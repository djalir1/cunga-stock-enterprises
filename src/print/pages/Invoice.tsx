import { useParams } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { formatDate, formatMoney, formatQty } from '@/shared/lib/format';
import { useSale } from '@/sales/pages/SaleDetail';
import { PrintFrame } from '../components/PrintFrame';
import { DocHeader } from '../components/DocHeader';

/** A4 invoice */
export default function Invoice() {
  const t = useT();
  const { id } = useParams();
  const { settings, divisionById } = useAuth();
  const q = useSale(id);
  const s = q.data;
  return (
    <PrintFrame size="A4" ready={!!s && !!settings} error={q.error}>
      {s && settings && (
        <div className="space-y-6">
          <DocHeader settings={settings} title={t('print.invoice')} number={s.number} date={formatDate(s.sale_date)}
            extra={[[t('print.dueDate'), formatDate(s.due_date)], [t('common.division'), divisionById(s.division_id)?.name ?? '']]} />
          <div className="grid grid-cols-2 gap-6">
            <div>
              <p className="text-xs uppercase tracking-wide text-gray-500">{t('print.billTo')}</p>
              <p className="font-semibold">{s.customers?.name ?? t('common.walkIn')}</p>
              {s.customers?.address && <p>{s.customers.address}</p>}
              {s.customers?.phone && <p>{s.customers.phone}</p>}
              {s.customers?.tin && <p>{t('print.tin')} {s.customers.tin}</p>}
            </div>
            <div className="text-right">
              {s.ebm_receipt_no && <p>{t('print.ebm')} <b>{s.ebm_receipt_no}</b></p>}
              {s.destination && <p>{t('print.destination')}: {s.destination}</p>}
            </div>
          </div>
          <table className="w-full border-collapse">
            <thead>
              <tr className="bg-[#0B2A5B] text-white text-left">
                <th className="p-2">{t('common.product')}</th><th className="p-2 text-right">{t('common.qty')}</th>
                <th className="p-2 text-right">{t('common.price')}</th><th className="p-2 text-right">{t('print.vat')}</th><th className="p-2 text-right">{t('common.amount')}</th>
              </tr>
            </thead>
            <tbody>
              {s.sale_lines.map(l => (
                <tr key={l.id} className="border-b border-gray-200">
                  <td className="p-2">{l.products?.name}{l.grade ? ` · ${t('common.grade')} ${l.grade}` : ''}</td>
                  <td className="p-2 text-right">{formatQty(l.qty, l.unit_code)}</td>
                  <td className="p-2 text-right">{formatMoney(l.unit_price)}</td>
                  <td className="p-2 text-right">{Number(l.vat_rate) > 0 ? `${l.vat_rate}%` : '—'}</td>
                  <td className="p-2 text-right">{formatMoney(l.line_total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="ml-auto w-72 space-y-1">
            <p className="flex justify-between"><span>{t('common.subtotal')}</span><span>{formatMoney(s.subtotal)}</span></p>
            {Number(s.discount_amount) > 0 && <p className="flex justify-between"><span>{t('print.discount')}</span><span>-{formatMoney(s.discount_amount)}</span></p>}
            <p className="flex justify-between font-bold text-base border-t border-gray-300 pt-1"><span>{t('common.total')}</span><span>{formatMoney(s.total)}</span></p>
            <p className="flex justify-between text-gray-600"><span>{t('print.vatIncluded')}</span><span>{formatMoney(s.vat_amount)}</span></p>
            <p className="flex justify-between"><span>{t('common.paid')}</span><span>{formatMoney(s.paid_amount)}</span></p>
            <p className="flex justify-between font-bold"><span>{t('print.balanceDue')}</span><span>{formatMoney(s.balance)}</span></p>
          </div>
          <p className="text-xs text-gray-500 pt-8">{t('print.invoiceFooter')}</p>
        </div>
      )}
    </PrintFrame>
  );
}
