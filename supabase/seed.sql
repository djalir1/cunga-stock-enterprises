-- Cunga Stock Enterprise — demo data (re-runnable). Run in the Supabase SQL editor, or `npm run db:seed`.
-- Wipes the demo business data and the @demo.cungastock.rw accounts, then rebuilds 90 days of activity.
-- 9 demo accounts, password Demo@2026 (see README). Each step is its own statement to stay under API time limits.
select private.reset_demo_data();
select private.seed_demo_base();          -- accounts, divisions access, locations, customers, suppliers, ~170 products
select private.seed_demo_hardware();      -- opening stock, fortnightly POs, weekly shop transfers, 90 days of POS sales
select private.seed_demo_trading();       -- 3 rice imports (one late), farmer purchases, milling at Kayonza, wholesale & export
select private.seed_demo_industrial();    -- cooking oil containers, distributor orders, deliveries with proof
select private.seed_demo_construction();  -- 3 projects (one over budget), workers, material requests, properties, contracts
select private.seed_demo_finance();       -- opening balances, overheads, end-of-day cash counts
select private.seed_demo_finish();        -- reorder levels, low/out of stock, 6 pending approvals, notifications
