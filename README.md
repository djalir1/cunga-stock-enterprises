# Cunga Stock Enterprise Edition

Multi-division business system for **Multivariate Business Company Ltd (MVBC)**, Gasabo, Gisozi, Kigali — built on the
Cunga Stock design. Four divisions, each with its own dashboard, and one **Central Admin** view for the owner:

| Division | Main features |
|---|---|
| **Owner (Central Admin)** | Company overview (today/week/month KPIs vs previous period, "Needs your attention" with approve/reject in place, division health Good/Watch/Problem, group charts), users & roles, approvals, reports & exports, alerts & activity log |
| **Construction & Real Estate** | Projects & sites (phases, budget vs actual, health), site materials (requests → approve → issue from Hardware stock), properties & units, sale/rental contracts with instalment and rent schedules, labour & site expenses |
| **Hardware Supply** | Point of sale (barcode, units, price levels, discounts, split payments, credit, 80 mm receipt, works offline), inventory & counts, purchasing & supplier bills, customer accounts & ageing, stock transfers |
| **Commodity Trading** | Imports (Ordered → Shipped → At port → Clearing → In warehouse, delay flags), stock by grade & batch, maize milling (yield %), wholesale & export sales, landed cost & margin |
| **Industrial Products** | Cooking-oil catalogue by brand × pack size, orders, stock by pack size, distributor accounts, deliveries with proof |

Business rules and open questions for MVBC: [`docs/ASSUMPTIONS.md`](docs/ASSUMPTIONS.md). Tables and functions:
[`docs/DATA_MODEL.md`](docs/DATA_MODEL.md).

## Stack

Vite + React 18 + TypeScript (strict) · Tailwind + shadcn/ui · React Query · Supabase (Postgres, Auth, RLS, Storage) · PWA.

## Setup

```bash
npm install
cp .env.example .env.local      # then fill in the values below
npm run dev                     # http://localhost:8020
```

| Variable | What |
|---|---|
| `VITE_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase › Project settings › API keys (publishable / anon) |
| `VITE_SUPABASE_PROJECT_ID` | project ref |
| `VITE_DEMO_MODE` | `true` shows "Try a demo account" buttons on the login page. **Set `false` in production.** |
| `SUPABASE_DB_URL` | optional, for `npm run db:seed` / `npm test` (Supabase › Connect › Session pooler URI) |

Never commit `.env*` files (only `.env.example`).

## Database

Schema, RLS and functions are SQL migrations in `supabase/migrations/` (apply in order to a new project, e.g. with
`supabase db push`). Every table has row-level security: owner and accountant see all divisions, everyone else only
their divisions (site supervisors only their sites). Stock changes only through `private.post_movement`; the stock
ledger is immutable.

**Demo data** (re-runnable, 90 days across all divisions): run `supabase/seed.sql` in the Supabase SQL editor, or
`npm run db:seed`. **Tests:** `npm test` runs `supabase/tests/*.sql` (RLS and permission checks, rolled back).

After creating a new Supabase project, turn on *Auth › Leaked password protection* (security advisor recommendation).

## Demo accounts (password `Demo@2026`)

| Email | Role | Divisions |
|---|---|---|
| owner@demo.cungastock.rw | Owner | All |
| accountant@demo.cungastock.rw | Accountant | All |
| construction@demo.cungastock.rw | Division manager | Construction & Real Estate |
| hardware@demo.cungastock.rw | Division manager | Hardware Supply |
| trading@demo.cungastock.rw | Division manager | Commodity Trading |
| oil@demo.cungastock.rw | Division manager | Industrial Products |
| cashier@demo.cungastock.rw | Cashier | Hardware Supply |
| store@demo.cungastock.rw | Storekeeper | Hardware Supply + Commodity Trading |
| site@demo.cungastock.rw | Site supervisor | Construction (2 sites) |

New users are created by the owner in *Admin › Users & roles* (with a first password).

## Commands

`npm run dev` · `npm run build` · `npm run lint` · `npm run typecheck` · `npm run check:i18n` ·
`npm run check` (lint + typecheck + i18n) · `npm run db:seed` · `npm test`

## PWA

Installable on Android and iPhone ("Cunga Stock", standalone, theme `#0B2A5B`). Icons come from the Cunga Stock mark
(`python scripts/make_icons.py`). The app shell opens offline; dashboards show the last data seen with its time; POS
sales made offline are queued and sent when the connection returns.

## Languages

English first. All text lives in `src/shared/i18n/locales/en/*.json`; add `locales/rw/*.json` (Kinyarwanda) or French
and enable it in `ENABLED_LANGS` (`src/shared/i18n/I18nProvider.tsx`). Missing keys fall back to English.
