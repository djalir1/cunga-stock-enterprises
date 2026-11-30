# Inganda Edition audit — what Enterprise kept and what it removed

Cunga Stock Enterprise Edition started as a copy of Cunga Stock Inganda Edition (the factory product).
This file is the record of that split. It is the only file in the repo that names the old edition.

## KEEP (design foundation and plumbing)

| Area | Files | Why |
|---|---|---|
| Design tokens | `src/index.css`, `tailwind.config.ts`, `components.json` | Colours, radius, shadows, sidebar palette, dark mode. The Cunga Stock family look. |
| UI components | `src/shared/ui/*` (shadcn/Radix: button, card, dialog, sheet, table, tabs, select, badge, skeleton, toast, sonner, chart…) | Every screen is built from these. |
| Layout shell | `src/shared/layout/*` (AppShell, SidebarNav, BrandMark, UserMenu, CommandPalette, LanguageSwitch, breadcrumbs) | Sidebar on desktop and drawer on phones. Rewired to divisions; a bottom bar was added for phones. |
| Page parts | `PageHeader`, `EmptyState`, `NotAllowed`, `StatCard` | Same headers, empty states and KPI cards. |
| Forms | `src/shared/forms/FormDialog`, `MoneyInput`, `PhotoInput` | Form dialogs and the receipt/proof photo input. |
| i18n engine | `src/shared/i18n/*`, `scripts/gen-messages.mjs`, `scripts/check-i18n.mjs` | Typed keys and EN/RW dictionaries. Enterprise ships English first; RW/FR can be added per namespace. |
| Theme | `src/contexts/ThemeContext.tsx` | Light/dark switch. |
| PWA | `public/sw.js`, `src/shared/lib/pwa.ts`, `src/shared/pwa/*`, `scripts/make_icons.py` | Service worker, install prompt, update banner and icon generator. Rebranded; offline data cache added. |
| Utilities | `src/shared/lib/{utils,format,authStorage,image}.ts`, `src/shared/hooks/*` | `cn`, money/date formatting, clock-safe auth storage, photo resizing, toasts. |
| Camera scanner | `src/shared/scan/CameraScanner.tsx`, `feedback.ts`, `useScanListener.ts` | Barcode scanning, reused by the POS. |
| Supabase client | `src/integrations/supabase/client.ts` | Same client. Points at the new Enterprise project; `types.ts` is regenerated. |
| Tooling | Vite, ESLint, TypeScript, `vercel.json` | Unchanged build. |

## REMOVE (factory business domain)

| Area | What was removed |
|---|---|
| Pages & logic | `src/{inventory,stock,production,batches,warehouse,procurement,costing,sales,audit,users,settings,dashboard,notifications,import,reports,site,config}/*`, `src/auth/components/*` (factory setup wizard, pending approval) |
| Kit & factory helpers | `src/shared/kit/*`, `src/shared/custom-fields/*`, factory-specific scan lookup (`lookup.ts`, `LinkBarcodeDialog`, `ScanField`), `src/shared/lib/{modules,permissions,realtime,types}.ts` (replaced) |
| Navigation | `src/shared/nav/entries/*` (17 factory modules), module keys |
| Copy | 52 i18n namespaces (factory wording: items, BOMs, production orders, batches, QC, GRN…) |
| Database | 58 migrations (factories, stock ledger, production, batches, procurement, costing, sales, EBM), `migrations_archive/` (clothing), `seed.sql`, `reset_demo.sql`, 11 SQL test files |
| Edge functions & email | `supabase/functions/{invite-user,notify}`, `supabase/templates/*` |
| Docs | `CLAUDE.md` (rewritten), `docs/{ROADMAP,CORE_STAGES,DB_PLAN,EBM_READINESS,MODULE_KIT,RELEASE_CHECKLIST,AUDIT}.md`, `docs/specs`, `docs/progress`, `docs/user-guide`, feature catalogue PDFs |
| Scripts | `scripts/db.mjs`, `save-types.mjs`, `test-stock-concurrency.mjs` (factory DB tooling; replaced by `scripts/db.mjs` for Enterprise) |
| Assets | Old logos (`cunga-logo*.{png,jpg}`, `preview.webp`). Icons are regenerated from the new logo. |
| Env & names | Package name, manifest name, storage keys (`inganda-*` → `cse-*`), the old Supabase project id, git remotes |

## Grep check

`grep -ri inganda` over the repo (excluding `node_modules`, `dist`, `.git`) must return only this file.
The logo source `public/new_logo.jpeg` has the old edition's pill painted into the image. Icons use only the
hexagon mark. The wordmark (`public/brand/cunga-stock-wordmark.png`) is cropped above the pill, and the
"Enterprise Edition" pill is drawn in HTML.
