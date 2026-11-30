import { lazy, createElement } from 'react';
import { Bell, CheckSquare, Droplets, HardHat, LayoutDashboard, Wheat, Wrench } from 'lucide-react';
import { defineNav } from '../types';

const Home = lazy(() => import('@/dashboard/pages/Home'));
const Division = lazy(() => import('@/dashboard/pages/DivisionDashboard').then(m => ({ default: m.DivisionDashboard })));
const Approvals = lazy(() => import('@/approvals/pages/Approvals'));
const Notifications = lazy(() => import('@/notifications/pages/Notifications'));

export default defineNav({
  pages: [
    { key: 'home', section: 'home', order: 0, path: '/home', icon: LayoutDashboard, labelKey: 'nav.pages.home', screen: Home },
    { key: 'construction-home', section: 'construction', order: 0, path: '/construction', icon: HardHat, labelKey: 'nav.pages.constructionHome',
      division: 'construction', screen: () => createElement(Division, { code: 'construction' }) },
    { key: 'hardware-home', section: 'hardware', order: 0, path: '/hardware', icon: Wrench, labelKey: 'nav.pages.hardwareHome',
      division: 'hardware', screen: () => createElement(Division, { code: 'hardware' }) },
    { key: 'trading-home', section: 'trading', order: 0, path: '/trading', icon: Wheat, labelKey: 'nav.pages.tradingHome',
      division: 'trading', screen: () => createElement(Division, { code: 'trading' }) },
    { key: 'industrial-home', section: 'industrial', order: 0, path: '/industrial', icon: Droplets, labelKey: 'nav.pages.industrialHome',
      division: 'industrial', screen: () => createElement(Division, { code: 'industrial' }) },
    { key: 'approvals', section: 'home', order: 10, path: '/approvals', icon: CheckSquare, labelKey: 'nav.pages.approvals', perm: 'approvals.view', screen: Approvals },
    { key: 'notifications', section: 'home', order: 20, path: '/notifications', icon: Bell, labelKey: 'nav.pages.notifications', screen: Notifications, hidden: true },
  ],
});
