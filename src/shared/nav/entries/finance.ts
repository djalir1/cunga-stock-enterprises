import { lazy } from 'react';
import { Banknote, FileText, HandCoins, Receipt, Wallet } from 'lucide-react';
import { defineNav } from '../types';

const Payments = lazy(() => import('@/finance/pages/Payments'));
const Expenses = lazy(() => import('@/finance/pages/Expenses'));
const CashCounts = lazy(() => import('@/finance/pages/CashCounts'));
const Receivables = lazy(() => import('@/finance/pages/Receivables'));
const Payables = lazy(() => import('@/finance/pages/Payables'));

export default defineNav({
  pages: [
    { key: 'payments', section: 'money', order: 10, path: '/finance/payments', icon: Wallet, labelKey: 'nav.pages.payments', perm: ['finance.view', 'payments.record'], screen: Payments },
    { key: 'expenses', section: 'money', order: 20, path: '/finance/expenses', icon: Receipt, labelKey: 'nav.pages.expenses', perm: ['finance.view', 'expenses.record'], screen: Expenses },
    { key: 'cash', section: 'money', order: 30, path: '/finance/cash', icon: Banknote, labelKey: 'nav.pages.cash', perm: ['cash.count', 'finance.view'], screen: CashCounts },
    { key: 'receivables', section: 'money', order: 40, path: '/finance/receivables', icon: HandCoins, labelKey: 'nav.pages.receivables', perm: ['finance.view', 'customers.manage'], screen: Receivables },
    { key: 'payables', section: 'money', order: 50, path: '/finance/payables', icon: FileText, labelKey: 'nav.pages.payables', perm: ['finance.view', 'purchases.manage'], screen: Payables },
  ],
});
