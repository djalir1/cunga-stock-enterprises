import { BarChart3, Briefcase, Droplets, HardHat, LayoutDashboard, Settings2, Wallet, Wheat, Wrench } from 'lucide-react';
import type { NavSection } from './types';

/** Sidebar sections in display order. Their pages come from shared/nav/entries/*.ts. */
export const SECTIONS: Omit<NavSection, 'pages'>[] = [
  { key: 'home', labelKey: 'nav.sections.home', icon: LayoutDashboard },
  { key: 'construction', labelKey: 'nav.sections.construction', icon: HardHat, division: 'construction' },
  { key: 'hardware', labelKey: 'nav.sections.hardware', icon: Wrench, division: 'hardware' },
  { key: 'trading', labelKey: 'nav.sections.trading', icon: Wheat, division: 'trading' },
  { key: 'industrial', labelKey: 'nav.sections.industrial', icon: Droplets, division: 'industrial' },
  { key: 'work', labelKey: 'nav.sections.work', icon: Briefcase },
  { key: 'money', labelKey: 'nav.sections.money', icon: Wallet },
  { key: 'insight', labelKey: 'nav.sections.insight', icon: BarChart3 },
  { key: 'admin', labelKey: 'nav.sections.admin', icon: Settings2 },
];

/** Colour accent per division (existing tokens only), used on cards and pills */
export const DIVISION_ICON = { construction: HardHat, hardware: Wrench, trading: Wheat, industrial: Droplets } as const;
