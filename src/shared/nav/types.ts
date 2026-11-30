import type { ComponentType } from 'react';
import type { LucideIcon } from 'lucide-react';
import type { Permission } from '@/shared/lib/permissions';
import type { DivisionCode } from '@/shared/lib/types';
import type { MessageKey } from '@/shared/i18n/messages';

/** Sidebar sections (fixed order in sections.ts). A division section shows only to people with that division. */
export type SectionKey = 'home' | 'construction' | 'hardware' | 'trading' | 'industrial' | 'work' | 'money' | 'insight' | 'admin';

export interface NavPage {
  key: string;
  section: SectionKey;
  /** Position inside the section (steps of 10 leave room for later pages) */
  order: number;
  path: string;
  icon: LucideIcon;
  labelKey: MessageKey;
  /** Lazy screen */
  screen: ComponentType;
  /** Permission needed to open it (any of a list). Leave out = every active user who can see the section. Never a role name. */
  perm?: Permission | Permission[];
  /** The page belongs to a division: only people with access to that division see it */
  division?: DivisionCode;
  /** Hidden from the sidebar (still routable, e.g. the POS shortcut on phones) */
  hidden?: boolean;
}

/** An address that is not a sidebar page (detail pages, print pages). Access follows the page whose path it starts with. */
export interface NavRoute {
  path: string;
  screen: ComponentType;
  /** Print pages render without the app shell */
  bare?: boolean;
}

/** One file per module in shared/nav/entries/: its pages and extra routes. */
export interface NavEntry {
  pages: NavPage[];
  routes?: NavRoute[];
}

export interface NavSection {
  key: SectionKey;
  labelKey: MessageKey;
  icon: LucideIcon;
  division?: DivisionCode;
  pages: NavPage[];
}

export const defineNav = (e: NavEntry) => e;
