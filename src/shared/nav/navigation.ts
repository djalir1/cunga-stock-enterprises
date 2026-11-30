import type { Can } from '@/shared/lib/permissions';
import type { DivisionCode } from '@/shared/lib/types';
import { SECTIONS } from './sections';
import type { NavEntry, NavPage, NavRoute, NavSection } from './types';

export type { NavPage, NavRoute, NavSection, SectionKey } from './types';

// Every module owns one file in ./entries (picked up automatically), so two people never edit the same nav file.
const ENTRIES = Object.values(import.meta.glob<{ default: NavEntry }>('./entries/*.ts', { eager: true })).map(m => m.default);
const PAGES = ENTRIES.flatMap(e => e.pages);

export const NAV: NavSection[] = SECTIONS
  .map(s => ({ ...s, pages: PAGES.filter(p => p.section === s.key).sort((a, b) => a.order - b.order) }))
  .filter(s => s.pages.length > 0);

export const isSingle = (s: NavSection) => s.pages.filter(p => !p.hidden).length === 1;

export type PageWithSection = Omit<NavPage, 'section'> & { section: NavSection };
export const ALL_PAGES: PageWithSection[] = NAV.flatMap(s => s.pages.map(p => ({ ...p, section: s })));

/** Detail pages and print pages that are not in the sidebar */
export const ROUTES: NavRoute[] = ENTRIES.flatMap(e => e.routes ?? []);

/** May this person open the page? (division access + any of its permissions) */
export function pageAllowed(p: Pick<NavPage, 'perm' | 'division'>, can: Can, hasDivision: (c: DivisionCode) => boolean): boolean {
  if (p.division && !hasDivision(p.division)) return false;
  if (!p.perm) return true;
  return (Array.isArray(p.perm) ? p.perm : [p.perm]).some(can);
}

/** Sections and pages this person may open */
export function visibleNav(can: Can, hasDivision: (c: DivisionCode) => boolean): NavSection[] {
  return NAV
    .filter(s => !s.division || hasDivision(s.division))
    .map(s => ({ ...s, pages: s.pages.filter(p => !p.hidden && pageAllowed(p, can, hasDivision)) }))
    .filter(s => s.pages.length > 0);
}

/** The page an address belongs to (longest matching path wins, so /hardware/pos beats /hardware) */
export function findPage(pathname: string): PageWithSection | undefined {
  return ALL_PAGES
    .filter(p => pathname === p.path || pathname.startsWith(`${p.path}/`))
    .sort((a, b) => b.path.length - a.path.length)[0];
}
