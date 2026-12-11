import { createElement, lazy } from 'react';
import { Boxes, ClipboardList, LayoutGrid, PackagePlus, Truck } from 'lucide-react';
import { defineNav } from '../types';

const Catalogue = lazy(() => import('@/industrial/pages/Catalogue'));
const Orders = lazy(() => import('@/orders/pages/OrdersPage'));
const Stock = lazy(() => import('@/stock/pages/StockPage').then(m => ({ default: m.StockPage })));
const Purchasing = lazy(() => import('@/purchasing/pages/PurchasingPage').then(m => ({ default: m.PurchasingPage })));
const Deliveries = lazy(() => import('@/orders/pages/DeliveriesPage'));

export default defineNav({
  pages: [
    { key: 'catalogue', section: 'industrial', order: 10, path: '/industrial/catalogue', icon: LayoutGrid, labelKey: 'nav.pages.catalogue', division: 'industrial',
      perm: ['products.manage', 'sales.create', 'stock.view'], screen: Catalogue, hidden: true },
    { key: 'industrial-orders', section: 'industrial', order: 20, path: '/industrial/orders', icon: ClipboardList, labelKey: 'nav.pages.orders', division: 'industrial',
      perm: ['sales.create', 'finance.view', 'reports.view'], screen: () => createElement(Orders, { division: 'industrial' }) },
    { key: 'industrial-stock', section: 'industrial', order: 30, path: '/industrial/stock', icon: Boxes, labelKey: 'nav.pages.industrialStock', division: 'industrial',
      perm: 'stock.view', screen: () => createElement(Stock, { division: 'industrial' }) },
    { key: 'industrial-purchasing', section: 'industrial', order: 35, path: '/industrial/purchasing', icon: PackagePlus, labelKey: 'nav.pages.purchasing', division: 'industrial',
      perm: ['purchases.manage', 'stock.receive'], screen: () => createElement(Purchasing, { division: 'industrial' }) },
    { key: 'deliveries', section: 'industrial', order: 50, path: '/industrial/deliveries', icon: Truck, labelKey: 'nav.pages.deliveries', division: 'industrial',
      perm: ['deliveries.manage', 'stock.view'], screen: () => createElement(Deliveries, { division: 'industrial' }) },
  ],
});
