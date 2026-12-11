import { createElement, lazy } from 'react';
import { Boxes, Calculator, Factory, Ship, ShoppingBag, Sprout } from 'lucide-react';
import { defineNav } from '../types';

const Shipments = lazy(() => import('@/trading/pages/Shipments'));
const ShipmentDetail = lazy(() => import('@/trading/pages/ShipmentDetail'));
const Stock = lazy(() => import('@/stock/pages/StockPage').then(m => ({ default: m.StockPage })));
const Purchasing = lazy(() => import('@/purchasing/pages/PurchasingPage').then(m => ({ default: m.PurchasingPage })));
const Milling = lazy(() => import('@/trading/pages/Milling'));
const Orders = lazy(() => import('@/orders/pages/OrdersPage'));
const LandedCost = lazy(() => import('@/trading/pages/LandedCost'));

export default defineNav({
  pages: [
    { key: 'shipments', section: 'trading', order: 10, path: '/trading/shipments', icon: Ship, labelKey: 'nav.pages.shipments', division: 'trading',
      perm: ['shipments.manage', 'stock.view'], screen: Shipments },
    { key: 'trading-purchasing', section: 'trading', order: 15, path: '/trading/purchasing', icon: Sprout, labelKey: 'nav.pages.purchasing', division: 'trading',
      perm: ['purchases.manage', 'stock.receive'], screen: () => createElement(Purchasing, { division: 'trading' }) },
    { key: 'trading-stock', section: 'trading', order: 20, path: '/trading/stock', icon: Boxes, labelKey: 'nav.pages.tradingStock', division: 'trading',
      perm: 'stock.view', screen: () => createElement(Stock, { division: 'trading' }) },
    { key: 'milling', section: 'trading', order: 30, path: '/trading/milling', icon: Factory, labelKey: 'nav.pages.milling', division: 'trading',
      perm: ['milling.record', 'stock.view'], screen: Milling },
    { key: 'trading-sales', section: 'trading', order: 40, path: '/trading/sales', icon: ShoppingBag, labelKey: 'nav.pages.tradingSales', division: 'trading',
      perm: ['sales.create', 'finance.view', 'reports.view'], screen: () => createElement(Orders, { division: 'trading' }) },
    { key: 'landed-cost', section: 'trading', order: 50, path: '/trading/landed-cost', icon: Calculator, labelKey: 'nav.pages.landedCost', division: 'trading',
      perm: ['shipments.manage', 'reports.view'], screen: LandedCost, hidden: true },
  ],
  routes: [{ path: '/trading/shipments/:id', screen: ShipmentDetail }],
});
