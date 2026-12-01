import { lazy } from 'react';
import { Package } from 'lucide-react';
import { defineNav } from '../types';

const Products = lazy(() => import('@/products/pages/ProductsPage'));
const SaleDetail = lazy(() => import('@/sales/pages/SaleDetail'));
const Receipt = lazy(() => import('@/print/pages/Receipt'));
const Invoice = lazy(() => import('@/print/pages/Invoice'));
const DeliveryNote = lazy(() => import('@/print/pages/DeliveryNote'));

export default defineNav({
  pages: [
    { key: 'products', section: 'work', order: 20, path: '/products', icon: Package, labelKey: 'nav.pages.products',
      perm: ['products.manage', 'stock.view', 'sales.create'], screen: Products },
  ],
  routes: [
    { path: '/sales/:id', screen: SaleDetail },
    { path: '/print/receipt/:id', screen: Receipt, bare: true },
    { path: '/print/invoice/:id', screen: Invoice, bare: true },
    { path: '/print/delivery/:id', screen: DeliveryNote, bare: true },
  ],
});
