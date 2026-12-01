# Cunga Stock Enterprise Edition

Multi-division business system for **Multivariate Business Company Ltd (MVBC)**, Gasabo, Gisozi, Kigali.
Four divisions (Construction & Real Estate, Hardware Supply, Commodity Trading, Industrial Products / cooking oil),
one Central Admin (the owner) who sees everything. Client brief assumptions: `docs/ASSUMPTIONS.md`. Data model: `docs/DATA_MODEL.md`.

## Structure

```
src/  App.tsx (providers; routes come from nav entries)  contexts/ (AuthContext: access, can(), divisions, settings; Theme)
      integrations/supabase/client.ts (untyped client; row types live next to each feature)
      shared/  nav/ (entries/<module>.ts, sections.ts, types.ts)  i18n/locales/en/<namespace>.json (+ rw/ when translated)
               components/ (PageHeader, EmptyState, KpiCard, StatusPill, DataView, Section, PeriodSwitch, PageSkeleton)
               forms/ (FormDialog, Fields, Pickers, MoneyInput, PhotoInput)  hooks/ (useData, useCachedQuery, useBadges)
               lib/ (format, export, offline, permissions, types, errors, image, pwa)  layout/  ui/ (shadcn)  pwa/  scan/
      dashboard/ approvals/ notifications/ customers/ suppliers/ products/ stock/ purchasing/ sales/ finance/ reports/
      activity/ admin/ print/ hardware/ trading/ construction/ industrial/ auth/
supabase/  migrations/ (<version>_<name>.sql = the MCP version)  seed.sql (demo, re-runnable)  tests/*.sql
scripts/   check-i18n.mjs, gen-messages.mjs, make_icons.py, db.mjs
docs/      ASSUMPTIONS.md  DATA_MODEL.md  *_AUDIT.md (record of what was kept from the base product)  client/ (MVBC profile)
```

Vite + React 18 + TypeScript strict, Tailwind + shadcn/ui, React Query, Supabase JS. Imports use `@/`. Pages are default
exports (lazy); components and hooks are named exports. Single quotes. Comments explain why, briefly.

## Design

- **Fixed:** design tokens (`src/index.css`, `tailwind.config.ts`), dark/light mode, typography, the Cunga Stock logo
  (`public/brand/cunga-stock-logo-source.jpeg` → `python scripts/make_icons.py`). No new colours or visual styles.
- **Owner first:** the owner understands every business in under 60 seconds on a phone. Summary first, details one tap away.
- Phone first for owner and site supervisors; tables become cards on phones (`DataView`); big tap targets; plain words
  ("Money owed to us", not "Accounts receivable"); amounts `RWF 1,250,000`; dates `30 Nov 2026`.
- Status = colour + icon + text (`StatusPill`, `HealthPill`). Skeletons, not spinners. Every list: loading / empty / error.
- **No hardcoded text:** every label is an i18n key (`useT()`), English complete; `npm run check:i18n`.
- Every write button hidden unless `can('area.action')`; the server checks again.
- Accessibility: visible focus, aria labels on icon buttons, `aria-invalid` + `aria-describedby`, errors `role="alert"`.

## Data rules

1. **Database:** Supabase project `bmdnfgrmfusnsufnyzqi` (cunga-stock-enterprises-edition) through the Supabase MCP.
   Never touch any other project.
2. **Every business table** has `division_id`, `created_at`, `created_by` (+ `updated_at`), RLS, and the activity trigger
   (`private.track(table)`). Owner and accountant see all divisions; everyone else only `user_divisions`;
   site supervisors only `user_sites` (`private.site_ok`).
3. **Permissions only via keys:** SQL `(select private.has_perm('area.action'))`; app `can('area.action')`. Never a role name.
   New keys: `public.permissions` + `role_permissions` in a migration **and** `src/shared/lib/permissions.ts`.
4. **Stock only via `private.post_movement`.** `stock_movements` is immutable; stock on hand = sum of movements.
5. **RPCs:** multi-step writes are definers in `private` (`search_path = ''`) with a same-signature SECURITY INVOKER wrapper
   in `public`. Dashboards/reports are SECURITY INVOKER SQL so RLS limits them. Errors raise stable keys → `errors.db.*`.
6. **Approvals** go through `private.request_approval` and are applied in `private.decide_approval`. Thresholds and rules
   live in `company_settings` — never hard-code them.
7. Money `numeric(14,2)` in RWF; quantities `numeric(14,3)` in the product's base unit. Company timezone via
   `public.local_day()` / `today_local()`; client `today()`, `localDay()`.

## Workflow

- Schema change = migration file in `supabase/migrations` **and** `apply_migration` through the MCP; rename the file to
  the version the MCP stamped. Then `get_advisors` (security) and fix new findings.
- Demo data: `supabase/seed.sql` (calls `private.reset_demo_data()`, then rebuilds 90 days). 9 demo accounts, password `Demo@2026`.
- Verify with `npm run check` (lint + typecheck + i18n) and `supabase/tests/*.sql` (each one rolled-back transaction).
- Commit after each logical part; **no `Co-Authored-By` lines** in commit messages. Never commit `.env*`.
