import { lazy } from 'react';
import { BarChart3, History, MapPin, Settings, Users } from 'lucide-react';
import { defineNav } from '../types';

const Reports = lazy(() => import('@/reports/pages/Reports'));
const Activity = lazy(() => import('@/activity/pages/Activity'));
const UsersPage = lazy(() => import('@/admin/pages/Users'));
const SettingsPage = lazy(() => import('@/admin/pages/Settings'));
const Locations = lazy(() => import('@/admin/pages/Locations'));

export default defineNav({
  pages: [
    { key: 'reports', section: 'insight', order: 10, path: '/reports', icon: BarChart3, labelKey: 'nav.pages.reports', perm: 'reports.view', screen: Reports },
    { key: 'activity', section: 'insight', order: 20, path: '/activity', icon: History, labelKey: 'nav.pages.activity', perm: 'activity.view', screen: Activity },
    { key: 'users', section: 'admin', order: 10, path: '/admin/users', icon: Users, labelKey: 'nav.pages.users', perm: 'users.manage', screen: UsersPage },
    { key: 'settings', section: 'admin', order: 20, path: '/admin/settings', icon: Settings, labelKey: 'nav.pages.settings', perm: 'settings.edit', screen: SettingsPage },
    { key: 'locations', section: 'admin', order: 30, path: '/admin/locations', icon: MapPin, labelKey: 'nav.pages.locations', perm: ['products.manage', 'settings.edit'], screen: Locations },
  ],
});
