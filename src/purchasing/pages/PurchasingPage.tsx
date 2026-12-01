import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { FileText, PackagePlus, Plus, Receipt, Truck } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { must, useDivision } from '@/shared/hooks/useData';
import { PageHeader } from '@/shared/components/PageHeader';
import { DataView } from '@/shared/components/DataView';
import { Pill, StatusPill } from '@/shared/components/StatusPill';
import { NotAllowed } from '@/shared/components/NotAllowed';
import { Button } from '@/shared/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/ui/tabs';
import { formatDate, formatMoney, today } from '@/shared/lib/format';
import type { DivisionCode } from '@/shared/lib/types';
import { DirectReceiptDialog, NewPoDialog, PayBillDialog, PoDetailDialog, type Po } from '../components/PoDialogs';

interface Bill { id: string; number: string; supplier_id: string; bill_date: string; due_date: string | null; amount: number; paid_amount: number; balance: number; supplier_invoice_no: string | null; suppliers: { name: string } | null }
interface Grn { id: string; number: string; received_at: string; total_rwf: number; supplier_invoice_no: string | null; po_id: string | null; suppliers: { name: string } | null }

/** Purchase orders, goods received (partial deliveries allowed), direct local purchases and supplier bills */
export function PurchasingPage({ division }: { division: DivisionCode }) {
  const t = useT();
  const { can } = useAuth();
  const { division: div, divisionId } = useDivision(division);
  const [newPo, setNewPo] = useState(false);
  const [direct, setDirect] = useState(false);
  const [po, setPo] = useState<Po | null>(null);
  const [bill, setBill] = useState<Bill | null>(null);

  const pos = useQuery({
    queryKey: ['purchasing', 'pos', divisionId],
    enabled: !!divisionId,
    queryFn: async () => must(await supabase.from('purchase_orders').select('*, suppliers(name)').eq('division_id', divisionId!).order('created_at', { ascending: false }).limit(100)) as Po[],
  });
  const grns = useQuery({
    queryKey: ['purchasing', 'grns', divisionId],
    enabled: !!divisionId,
    queryFn: async () => must(await supabase.from('goods_receipts').select('id, number, received_at, total_rwf, supplier_invoice_no, po_id, suppliers(name)')
      .eq('division_id', divisionId!).order('received_at', { ascending: false }).limit(100)) as unknown as Grn[],
  });
  const bills = useQuery({
    queryKey: ['purchasing', 'bills', divisionId],
    enabled: !!divisionId && (can('finance.view') || can('purchases.manage')),
    queryFn: async () => must(await supabase.from('supplier_bills').select('*, suppliers(name)').eq('division_id', divisionId!).order('bill_date', { ascending: false }).limit(150)) as Bill[],
  });
  if (!div) return <NotAllowed />;
  const owed = (bills.data ?? []).reduce((s, b) => s + Number(b.balance), 0);
  const d = today();

  return (
    <div className="space-y-4 max-w-6xl mx-auto">
      <PageHeader title={t('nav.pages.purchasing')} description={t('purchasing.subtitle', { division: div.short_name })}
        actions={<>
          {can('stock.receive') && <Button variant="outline" onClick={() => setDirect(true)}><PackagePlus className="w-4 h-4 mr-2" />{t('purchasing.direct.button')}</Button>}
          {can('purchases.manage') && <Button onClick={() => setNewPo(true)}><Plus className="w-4 h-4 mr-2" />{t('purchasing.po.new')}</Button>}
        </>} />
      <Tabs defaultValue="pos">
        <TabsList className="grid grid-cols-3 w-full sm:w-auto sm:inline-grid">
          <TabsTrigger value="pos">{t('purchasing.tabs.orders')}</TabsTrigger>
          <TabsTrigger value="grns">{t('purchasing.tabs.received')}</TabsTrigger>
          <TabsTrigger value="bills">{t('purchasing.tabs.bills')}</TabsTrigger>
        </TabsList>
        <TabsContent value="pos" className="mt-3">
          <DataView rows={pos.data} loading={pos.isLoading} error={pos.error} onRetry={() => pos.refetch()} rowKey={r => r.id} onRowClick={r => setPo(r)}
            empty={{ icon: FileText, title: t('purchasing.po.empty'), text: t('purchasing.po.emptyText') }}
            card={{ primary: r => r.suppliers?.name ?? '—', secondary: r => `${r.number} · ${formatDate(r.order_date)}`, aside: r => <StatusPill status={r.status} /> }}
            columns={[
              { key: 'n', header: t('common.number'), hideOnCard: true, cell: r => <span className="font-medium">{r.number}</span> },
              { key: 's', header: t('common.supplier'), hideOnCard: true, cell: r => r.suppliers?.name },
              { key: 'd', header: t('common.date'), hideOnCard: true, cell: r => formatDate(r.order_date) },
              { key: 'e', header: t('purchasing.expected'), cell: r => formatDate(r.expected_date) },
              { key: 'a', header: t('common.total'), align: 'right', cell: r => formatMoney(r.total_rwf) },
              { key: 'st', header: t('common.status'), hideOnCard: true, cell: r => <StatusPill status={r.status} /> },
            ]} />
        </TabsContent>
        <TabsContent value="grns" className="mt-3">
          <DataView rows={grns.data} loading={grns.isLoading} error={grns.error} onRetry={() => grns.refetch()} rowKey={r => r.id}
            empty={{ icon: Truck, title: t('purchasing.grn.empty') }}
            card={{ primary: r => r.suppliers?.name ?? '—', secondary: r => `${r.number} · ${formatDate(r.received_at)}`, aside: r => <span className="font-semibold">{formatMoney(r.total_rwf)}</span> }}
            columns={[
              { key: 'n', header: t('common.number'), hideOnCard: true, cell: r => <span className="font-medium">{r.number}</span> },
              { key: 'd', header: t('common.date'), hideOnCard: true, cell: r => formatDate(r.received_at) },
              { key: 's', header: t('common.supplier'), hideOnCard: true, cell: r => r.suppliers?.name ?? '—' },
              { key: 'i', header: t('purchasing.supplierInvoice'), cell: r => r.supplier_invoice_no ?? '—' },
              { key: 'k', header: t('common.type'), cell: r => r.po_id ? t('purchasing.grn.againstPo') : t('purchasing.grn.direct') },
              { key: 'v', header: t('common.value'), align: 'right', hideOnCard: true, cell: r => formatMoney(r.total_rwf) },
            ]} />
        </TabsContent>
        <TabsContent value="bills" className="mt-3 space-y-3">
          <div className="flex items-center justify-between text-sm">
            <span>{t('purchasing.bills.owed', { amount: formatMoney(owed) })}</span>
            <Link to="/suppliers" className="text-primary font-medium">{t('nav.pages.suppliers')}</Link>
          </div>
          <DataView rows={bills.data} loading={bills.isLoading} error={bills.error} onRetry={() => bills.refetch()} rowKey={r => r.id}
            empty={{ icon: Receipt, title: t('purchasing.bills.empty') }}
            card={{ primary: r => r.suppliers?.name ?? '—', secondary: r => `${r.number} · ${t('common.due')} ${formatDate(r.due_date)}`,
              aside: r => <span className="font-semibold tabular-nums">{formatMoney(r.balance)}</span> }}
            columns={[
              { key: 'n', header: t('common.number'), hideOnCard: true, cell: r => <span className="font-medium">{r.number}</span> },
              { key: 's', header: t('common.supplier'), hideOnCard: true, cell: r => r.suppliers?.name },
              { key: 'a', header: t('common.amount'), align: 'right', cell: r => formatMoney(r.amount) },
              { key: 'b', header: t('common.balance'), align: 'right', hideOnCard: true, cell: r => formatMoney(r.balance) },
              { key: 'st', header: t('common.status'), cell: r => Number(r.balance) <= 0 ? <StatusPill status="paid" />
                : r.due_date && r.due_date < d ? <Pill tone="problem">{t('common.overdue')}</Pill> : <StatusPill status={Number(r.paid_amount) > 0 ? 'partly_paid' : 'unpaid'} /> },
              ...(can('payments.record') ? [{ key: 'p', header: t('common.actions'), cell: (r: Bill) => Number(r.balance) > 0
                ? <Button size="sm" variant="outline" onClick={e => { e.stopPropagation(); setBill(r); }}>{t('purchasing.bills.pay')}</Button> : null }] : []),
            ]} />
        </TabsContent>
      </Tabs>
      <NewPoDialog open={newPo} onOpenChange={setNewPo} divisionId={divisionId} />
      <DirectReceiptDialog open={direct} onOpenChange={setDirect} divisionId={divisionId} />
      {po && <PoDetailDialog po={po} onClose={() => setPo(null)} />}
      {bill && <PayBillDialog bill={bill} divisionId={divisionId} onClose={() => setBill(null)} />}
    </div>
  );
}

export const HardwarePurchasing = () => <PurchasingPage division="hardware" />;
export const TradingPurchasing = () => <PurchasingPage division="trading" />;
