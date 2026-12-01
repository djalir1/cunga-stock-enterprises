import { createElement, lazy } from 'react';
import { HandCoins, Truck, UserRound, Users } from 'lucide-react';
import { defineNav } from '../types';

const Customers = lazy(() => import('@/customers/pages/Customers'));
const CustomerDetail = lazy(() => import('@/customers/pages/CustomerDetail'));
const Accounts = lazy(() => import('@/customers/pages/Accounts').then(m => ({ default: m.AccountsPage })));
const Suppliers = lazy(() => import('@/suppliers/pages/Suppliers'));

export default defineNav({
  pages: [
    { key: 'customers', section: 'work', order: 10, path: '/customers', icon: UserRound, labelKey: 'nav.pages.customers', screen: Customers },
    { key: 'suppliers', section: 'work', order: 30, path: '/suppliers', icon: Truck, labelKey: 'nav.pages.suppliers', perm: ['suppliers.manage', 'purchases.manage', 'finance.view'], screen: Suppliers },
    { key: 'accounts', section: 'hardware', order: 40, path: '/hardware/accounts', icon: HandCoins, labelKey: 'nav.pages.accounts', division: 'hardware',
      perm: ['customers.manage', 'finance.view', 'sales.create'], screen: () => createElement(Accounts, { division: 'hardware' }) },
    { key: 'distributors', section: 'industrial', order: 40, path: '/industrial/distributors', icon: Users, labelKey: 'nav.pages.distributors', division: 'industrial',
      perm: ['customers.manage', 'finance.view', 'sales.create'],
      screen: () => createElement(Accounts, { division: 'industrial', kinds: ['distributor', 'supermarket', 'hotel', 'institution'] }) },
  ],
  routes: [{ path: '/customers/:id', screen: CustomerDetail }],
});
