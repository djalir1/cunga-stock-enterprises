# Data model — Cunga Stock Enterprise

Supabase Postgres, project `cunga-stock-enterprises-edition`. All tables in `public` have RLS. Business tables carry
`division_id`, `created_at`, `created_by` (and `updated_at`), and an activity trigger that writes `activity_log`
(who, what, when, before/after). Money `numeric(14,2)` RWF; quantities `numeric(14,3)` in the product's base unit.
Definer functions live in `private` (not exposed by the API); the API calls same-signature wrappers in `public`.

```
divisions ─┬─< user_divisions >── profiles (role → roles ─< role_permissions >─ permissions)
           │                      └─< user_sites >── locations (site)
           ├─< locations (office | shop | warehouse | site | plant)
           ├─< products ─< product_units, product_prices (per price level)
           │       └─< stock_movements (immutable ledger) → views stock_levels, product_stock
           ├─< sales ─< sale_lines            customers ─< customer_divisions; customers ─< sales, contracts, contract_schedule, payments
           ├─< payments ─< payment_allocations → sale | contract_schedule | supplier_bill
           ├─< expenses, cash_counts          suppliers (shared) ─< purchase_orders, supplier_bills, shipments
           ├─< purchase_orders ─< purchase_order_lines;  goods_receipts ─< goods_receipt_lines;  supplier_bills
           ├─< stock_transfers ─< stock_transfer_lines (→ project when sent to a site)
           ├─< stock_counts ─< stock_count_lines
           ├─< shipments ─< shipment_lines, shipment_costs → view shipment_landed_costs
           ├─< milling_runs ─< milling_outputs
           ├─< projects ─< project_phases, project_updates, material_requests ─< material_request_lines,
           │              workers ─< attendance, expenses (project_id) → view project_costs
           ├─< properties (parent_id: building → units) ─< contracts ─< contract_schedule
           ├─< deliveries (→ sale, proof photo)
           └─< approval_requests (type, amount, details, ref_type/ref_id, status, decided_by, comment)
notifications (per user) · activity_log · company_settings (one row: thresholds, rules, lists) · units · document_sequences
```

## Key tables

| Table | Purpose |
|---|---|
| `divisions` | construction, hardware, trading, industrial |
| `profiles` | one per auth user: name, phone, role, active |
| `roles`, `permissions`, `role_permissions` | what each role may do (keys checked by `private.has_perm`) |
| `user_divisions`, `user_sites` | which divisions / construction sites a person sees |
| `company_settings` | company info, approval thresholds and switches, VAT, price levels, bag sizes, payment methods, expense categories, health rules |
| `locations` | shops, warehouses, sites, plant, office (division or group level) |
| `customers`, `suppliers` | customer price level, credit limit, terms; suppliers are shared |
| `customer_divisions` | which divisions a customer buys from (drives who sees the customer); added by `save_customer` and automatically on sale / contract / payment |
| `products`, `product_units`, `product_prices` | catalogue per division; units with size in base units; price per level per base unit |
| `stock_movements` | every stock change (opening, receipt, sale, transfer, issue to project, adjustment, write-off, milling) with grade and batch; never edited |
| `sales`, `sale_lines` | POS sales and orders; total, paid, balance (generated), cost, EBM no, delivery status, client_ref (offline idempotency) |
| `payments`, `payment_allocations` | money in/out; allocation to invoices, instalments or supplier bills (keeps their paid amount) |
| `purchase_orders` (+lines), `goods_receipts` (+lines), `supplier_bills` | purchasing with partial receipts and payables |
| `stock_transfers` (+lines), `stock_counts` (+lines) | moves between locations / to sites; counts with variances |
| `shipments` (+lines, +costs) | imports with status steps and landed cost |
| `milling_runs`, `milling_outputs` | maize in → flour + by-products, yield and loss |
| `projects`, `project_phases`, `project_updates` | construction projects, budgets, progress log |
| `material_requests` (+lines) | site requests → approve → issue from Hardware stock or buy outside |
| `properties`, `contracts`, `contract_schedule` | buildings/units/plots; sale (deposit + instalments) and rental contracts |
| `workers`, `attendance` | labour, pay basis, daily attendance and pay |
| `expenses`, `cash_counts` | spending per division/project with receipt photo; end-of-day cash vs expected |
| `deliveries` | vehicle, driver, route, status, received by, proof photo |
| `approval_requests` | the one approvals engine for all modules |
| `notifications`, `activity_log` | in-app alerts; who did what, when |

## Views and functions used by screens

- Views (security invoker): `stock_levels`, `product_stock`, `customer_balances` (with ageing), `supplier_balances`,
  `shipment_landed_costs`, `project_costs` (actual cost, % spent, health).
- Dashboard: `dash_kpis`, `dash_divisions`, `dash_attention`, `dash_group`. Reports: `report_pnl`, `report_sales_summary`,
  `customer_statement`, `global_search`.
- Writes: `create_sale`, `record_payment`, `save_purchase_order`, `receive_goods`, `create_transfer`, `start_stock_count`,
  `submit_stock_count`, `request_writeoff`, `request_price_change`, `receive_shipment`, `record_milling`,
  `create_material_request`, `decide_material_request`, `issue_material_request`, `mark_material_purchased`,
  `create_contract`, `pay_workers`, `record_cash_count`, `expected_cash`, `decide_approval`, `cancel_approval`,
  `admin_create_user`, `admin_update_user`, `mark_notifications_read`, `my_access`.
- Helpers: `auth_role()`, `has_division_access(division_id)`, `private.has_perm(key)`, `private.my_division_ids()`,
  `private.site_ok(location)`, `private.post_movement(...)` (the only way stock changes).

## Storage buckets

`receipts`, `proofs`, `documents` (private, signed links) · `branding`, `products` (public).
