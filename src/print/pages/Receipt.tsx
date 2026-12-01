import { useParams } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { formatDateTime, formatMoney, formatQty } from '@/shared/lib/format';
import { useSale } from '@/sales/pages/SaleDetail';
import type { MessageKey } from '@/shared/i18n/messages';
import { PrintFrame } from '../components/PrintFrame';

const Rule = () => <div className="border-t border-dashed border-black my-1.5" />;

/** 80 mm till receipt */
export default function Receipt() {
  const t = useT();
  const { id } = useParams();
  const { settings } = useAuth();
  const q = useSale(id);
  const s = q.data;
  const paid = s?.payment_allocations ?? [];
  return (
    <PrintFrame size="80mm" ready={!!s} error={q.error}>
      {s && (
        <div>
          <div className="text-center">
            <p className="font-bold text-[13px]">{settings?.company_name}</p>
            <p>{s.locations?.name}</p>
            <p>{settings?.address}</p>
            {settings?.phone && <p>{t('print.tel')} {settings.phone}</p>}
            {settings?.tin && <p>{t('print.tin')} {settings.tin}</p>}
          </div>
          <Rule />
          <p>{t('print.receiptNo')} {s.number}</p>
          <p>{formatDateTime(s.sale_date)}</p>
          <p>{t('common.customer')}: {s.customers?.name ?? t('common.walkIn')}</p>
          {s.creator && <p>{t('print.servedBy')}: {s.creator.full_name}</p>}
          <Rule />
          {s.sale_lines.map(l => (
            <div key={l.id} className="mb-1">
              <p>{l.products?.name}{l.grade ? ` (${t('common.grade')} ${l.grade})` : ''}</p>
              <p className="flex justify-between"><span>{formatQty(l.qty, l.unit_code)} × {formatMoney(l.unit_price)}</span><span>{formatMoney(l.line_total)}</span></p>
            </div>
          ))}
          <Rule />
          <p className="flex justify-between"><span>{t('common.subtotal')}</span><span>{formatMoney(s.subtotal)}</span></p>
          {Number(s.discount_amount) > 0 && <p className="flex justify-between"><span>{t('print.discount')}</span><span>-{formatMoney(s.discount_amount)}</span></p>}
          <p className="flex justify-between font-bold text-[13px]"><span>{t('common.total')}</span><span>{formatMoney(s.total)}</span></p>
          <p className="flex justify-between"><span>{t('print.vatIncluded')}</span><span>{formatMoney(s.vat_amount)}</span></p>
          <Rule />
          {paid.map((p, i) => (
            <p key={i} className="flex justify-between">
              <span>{t(`status.method_${p.payments?.method}` as MessageKey)}</span><span>{formatMoney(p.amount)}</span>
            </p>
          ))}
          {Number(s.balance) > 0 && <p className="flex justify-between font-bold"><span>{t('print.onAccount')}</span><span>{formatMoney(s.balance)}</span></p>}
          {s.ebm_receipt_no && <><Rule /><p>{t('print.ebm')} {s.ebm_receipt_no}</p></>}
          <Rule />
          <p className="text-center">{t('print.thanks')}</p>
          <p className="text-center text-[9px] mt-1">Cunga Stock Enterprise</p>
        </div>
      )}
    </PrintFrame>
  );
}
