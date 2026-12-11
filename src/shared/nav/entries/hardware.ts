import { createElement, lazy } from 'react';
import { ArrowLeftRight, Boxes, HardHat, History, ShoppingCart, Truck } from 'lucide-react';
import { defineNav } from '../types';

const Pos = lazy(() => import('@/hardware/pages/Pos'));
const Stock = lazy(() => import('@/stock/pages/StockPage').then(m => ({ default: m.StockPage })));
const Purchasing = lazy(() => import('@/purchasing/pages/PurchasingPage').then(m => ({ default: m.PurchasingPage })));
const Transfers = lazy(() => import('@/stock/pages/TransfersPage'));
// The store issues site material requests from Hardware stock (same screen as Construction → Site materials)
const SiteRequests = lazy(() => import('@/construction/pages/Materials'));
const Sales = lazy(() => import('@/sales/pages/SalesList').then(m => ({ default: m.SalesList })));

export default defineNav({
  pages: [
    { key: 'pos', section: 'hardware', order: 10, path: '/hardware/pos', icon: ShoppingCart, labelKey: 'nav.pages.pos', division: 'hardware', perm: 'sales.create', screen: Pos },
    { key: 'hardware-stock', section: 'hardware', order: 20, path: '/hardware/stock', icon: Boxes, labelKey: 'nav.pages.hardwareStock', division: 'hardware',
      perm: 'stock.view', screen: () => createElement(Stock, { division: 'hardware' }) },
    { key: 'hardware-purchasing', section: 'hardware', order: 30, path: '/hardware/purchasing', icon: Truck, labelKey: 'nav.pages.purchasing', division: 'hardware',
      perm: ['purchases.manage', 'stock.receive'], screen: () => createElement(Purchasing, { division: 'hardware' }) },
    { key: 'transfers', section: 'hardware', order: 50, path: '/hardware/transfers', icon: ArrowLeftRight, labelKey: 'nav.pages.transfers', division: 'hardware',
      perm: ['stock.transfer', 'stock.view'], screen: Transfers, hidden: true },
    { key: 'site-requests', section: 'hardware', order: 55, path: '/hardware/site-requests', icon: HardHat, labelKey: 'nav.pages.siteRequests', division: 'hardware',
      perm: 'stock.transfer', screen: SiteRequests },
    { key: 'hardware-sales', section: 'hardware', order: 60, path: '/hardware/sales', icon: History, labelKey: 'nav.pages.hardwareSales', division: 'hardware',
      perm: ['sales.create', 'finance.view', 'reports.view'], screen: () => createElement(Sales, { division: 'hardware' }) },
  ],
});
