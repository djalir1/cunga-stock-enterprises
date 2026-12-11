# Assumptions (until MVBC answers the discovery questionnaire)

Everything below is a best guess. Items marked **⚙ Settings** can be changed by the owner in *Admin › Settings*
without code. Items marked **🛠 Code** need a (small) change.

## Money, tax, prices

| # | Assumption | Where it lives |
|---|---|---|
| 1 | RWF is the main currency; all reports are in RWF. | ⚙ `company_settings.currency` |
| 2 | Imports (and some purchases) can be in USD; the exchange rate is saved on each purchase order / shipment and amounts are converted to RWF when goods arrive. | Per document (`fx_rate`) |
| 3 | Payment methods: Cash, MTN MoMo, Airtel Money, Bank transfer, Cheque, Credit (on account). Credit is not a payment: the unpaid part of a sale becomes a balance on the customer's account. | ⚙ names; codes fixed |
| 4 | VAT 18 %, switchable per product. **Selling prices include VAT**; the VAT share is shown on receipts and invoices. | ⚙ `vat_rate`, `prices_include_vat`; product `vat_applicable` |
| 5 | An **EBM receipt number** can be typed on sales and invoices. There is no RRA EBM integration in this phase. | Sale field |
| 6 | Three price levels: Retail, Wholesale, Contractor / Special. A customer has a default level. Prices are kept per base unit; a bag/carton/tonne price = base price × unit size. | ⚙ `price_levels` |
| 7 | Stock is valued at **moving average cost**; cost of goods sold uses that cost at the time of sale. | 🛠 |
| 8 | Imported goods are valued at **landed cost**: goods value × rate + freight + customs + clearing + inland transport + insurance + storage, spread over the lines by value. | 🛠 `receive_shipment` |
| 9 | Milling cost: the maize put in is spread evenly over every kg that comes out (flour and by-products), so losses raise the cost per kg. | 🛠 `record_milling` |

## Approvals (owner)

| # | Rule | Default |
|---|---|---|
| 10 | Purchase orders above a threshold wait for the owner. | ⚙ RWF 1,000,000 |
| 11 | Discounts above a percentage of the sale wait for the owner. | ⚙ 5 % |
| 12 | Price changes wait for the owner (a new product's first prices do not). | ⚙ on |
| 13 | Write-offs and stock-count differences wait for the owner. | ⚙ on |
| 14 | A credit sale that takes the customer's balance (all divisions) above their credit limit waits for the owner. | ⚙ on; limit per customer |
| 15 | Only the owner approves. The owner's own actions never wait. A rejection needs a short reason. | 🛠 permission `approvals.decide` |
| 16 | A sale waiting for approval does not move stock or take payment until approved; the payment typed at the till is applied on approval. | 🛠 |

## People and access

| # | Assumption |
|---|---|
| 17 | Roles: Owner, Accountant, Division manager, Storekeeper, Cashier / Sales, Site supervisor. What each can do is a list of permission keys per role (`role_permissions`), editable later without code. |
| 18 | Owner and Accountant see all divisions. Everyone else sees only the divisions given to them; a person can have several. Division managers cannot see other divisions. |
| 19 | Site supervisors see only the construction sites given to them. |
| 20 | Accounts are created by the owner with a first password (shared by phone); there is no public sign-up and no email server is needed. Forgotten passwords are reset by the owner. |
| 21 | Customers belong to the divisions they buy from (`customer_divisions`). Division staff see only their divisions' customers; owner and accountant see all. A customer who buys from two divisions is **one** record linked to both, with one combined balance broken down per division. Adding a customer whose phone number is already on file links that customer instead of making a duplicate. Selling, signing a contract or receiving a payment links the customer automatically. One shared supplier list. |

## Divisions

| # | Assumption |
|---|---|
| 22 | **Hardware**: two shops and one warehouse; shops are restocked from the warehouse by transfers; contractors buy on credit with 30-day terms. |
| 23 | **Site materials** issued from Hardware stock are an internal transfer **at cost** (no internal sale or margin). The cost goes to the project. Materials bought outside are recorded as a project expense. |
| 24 | **Commodity Trading**: stock in kg; rice by grade (1/2/3) and batch (the shipment number). Bag sizes 25 kg and 50 kg, sold also by tonne. Selling without naming a batch takes the oldest batch first (FIFO). | 
| 25 | Import shipment steps: Ordered → Shipped → At port → Clearing → In warehouse. A shipment is "late" when its expected arrival date has passed and it is not in the warehouse. Stock is added only at "In warehouse". |
| 26 | The **Kayonza maize plant** is a location of Commodity Trading (type *plant*); milling runs are recorded there. |
| 27 | **Industrial Products**: each brand × pack size (1 L, 3 L, 5 L, 20 L) is its own product counted in bottles/jerrycans and sold by piece or carton; bulk oil is counted in litres. Distributors are customers of type *distributor* with the Contractor / Special price level. |
| 28 | **Construction**: a project has phases with budgets; project progress = phases weighted by budget. Actual cost = materials issued + labour (attendance × rate) + project expenses. A project is *over budget* when actual cost > budget; *at risk* when its end date passed unfinished, when it is more than 15 points behind the time elapsed, or when % spent runs more than 15 points ahead of % done. |
| 29 | Property sales: deposit on the start date + equal monthly instalments. Rentals: monthly rent for the contract period (12 months if no end date), optional deposit. Instalments and rent due count as money owed. |
| 30 | Labour: workers paid per day (half days allowed), per week or per task; payments record which days were paid. |

## Dashboard and alerts

| # | Assumption |
|---|---|
| 31 | "Today / This week / This month" compare with the same span of the previous period (today until now vs yesterday until the same time). |
| 32 | Division health (Good / Watch / Problem) from simple rules: sales drop vs previous period (watch 10 %, problem 30 %), overdue money (watch RWF 1M, problem RWF 10M), items out of stock (watch 1, problem 5), projects over budget (problem when > 10 % over) or behind, late shipments (watch). ⚙ `health_rules` |
| 33 | Cash differences above RWF 1,000 between expected and counted cash are flagged to the owner. ⚙ |
| 34 | Ageing of money owed: 0–30 / 31–60 / 61–90 / 90+ days since the invoice (or the instalment due date). Overdue = past due date. |
| 35 | Notifications are in-app (bell). Each notification is a row in `notifications`, so SMS / WhatsApp / email senders can be added later without changing the modules. |

## Language, devices, offline, printing

| # | Assumption |
|---|---|
| 36 | English first. All text is in i18n files (`src/shared/i18n/locales/en`). Kinyarwanda (and French) are added by translating those files; missing keys fall back to English. The language switch appears once a second language is enabled (`ENABLED_LANGS`). |
| 37 | Phone first for the owner and site supervisors; tablet/desktop for shops and office. |
| 38 | Offline: the app shell opens offline; dashboards and the POS product list show the last data seen on the device with the time ("Offline — showing data from 10:42"). **POS sales made offline are queued on the device and sent when the connection is back** (each carries an id, so a sale is never recorded twice). Other forms need a connection. |
| 39 | Printing: 80 mm receipts and A4 invoices / delivery notes as print-friendly pages (print or "Save as PDF" from the browser); reports export to PDF and Excel. |
| 40 | Timezone Africa/Kigali for all day boundaries. ⚙ |
