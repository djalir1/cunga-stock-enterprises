# Cunga Stock Enterprise: hands-on testing guide

This guide takes you through the whole system with your own data, step by step. Every step says **who** signs in,
**where** to go in the menu, and **what** to type. At the end you will have seen every division, every approval and every alert.

---

## 0. Before you start

**Start clean.** In the Supabase dashboard (project *cunga-stock-enterprises-edition*), open **SQL Editor**, paste this line and click **Run**:

```sql
select private.clear_business_data();
```

It deletes every product, customer, sale, project, approval and alert, and **keeps**: the 9 accounts, the 4 divisions,
company settings, and the 10 locations (shops, warehouses, sites, plant, depot). Document numbers restart at 1.
To go back to the full demo later, run `supabase/seed.sql` the same way.

**The accounts** (password for all: `Demo@2026`). On the sign-in page you can also tap a demo button instead of typing.

| Person | Email | Sees |
|---|---|---|
| Owner (CEO) | owner@demo.cungastock.rw | Everything, approves |
| Accountant | accountant@demo.cungastock.rw | Everything, money |
| Construction manager | construction@demo.cungastock.rw | Construction & Real Estate |
| Hardware manager | hardware@demo.cungastock.rw | Hardware Supply |
| Trading manager | trading@demo.cungastock.rw | Commodity Trading |
| Oil manager | oil@demo.cungastock.rw | Industrial Products |
| Cashier | cashier@demo.cungastock.rw | Hardware shops (selling) |
| Storekeeper | store@demo.cungastock.rw | Hardware + Trading stock |
| Site supervisor | site@demo.cungastock.rw | Sites Kibagabaga and Rebero |

**Tip: see alerts arrive live.** Open the app in a normal window signed in as the **owner**, and in a private / incognito
window signed in as the person doing the step. When the second person asks for approval, a message pops up on the owner's
screen and the bell and the Approvals count go up, without reloading.

**What a success looks like:** after every save a small message appears at the top right (on phones, at the top):
green edge = done, red edge = something is wrong (it says what), blue edge = a new alert for you.

---

## 1. Hardware Supply (sign in as **hardware@demo.cungastock.rw**)

### 1.1 Add two suppliers
Menu: **Customers & products → Suppliers → Add supplier**

| Name | Kind | Phone | Country |
|---|---|---|---|
| Kigali Steel Mills Ltd | Manufacturer | +250 788 312 450 | Rwanda |
| Great Lakes Cement | Local supplier | +250 783 455 120 | Rwanda |

### 1.2 Add five products
Menu: **Hardware Supply → Stock → Add product** (the same form is in Customers & products → Products).
Step 1: name, category, counted in. Step 2: prices for one unit. Leave "More details" closed.

| Name | Category | Counted in | Retail | Wholesale | Contractor |
|---|---|---|---|---|---|
| Cement 32.5R 50 kg | Cement | Bag | 13,000 | 12,200 | 11,800 |
| Iron bar Y12 (12 m) | Steel | Piece | 12,300 | 11,400 | 11,000 |
| Iron sheet G28 blue 3 m | Roofing | Sheet | 17,800 | 16,500 | 15,900 |
| Emulsion paint white 4 L | Paint | Piece | 16,900 | 15,700 | 15,100 |
| PVC pipe 1" (6 m) | Plumbing | Piece | 6,400 | 5,900 | 5,700 |

Then tap **Cement 32.5R 50 kg** in the list → **Details** tab → set **Reorder level = 20** → Save. (Used by sale F in step 2 for the low-stock alert.)

### 1.3 Put stock in (receive goods without an order)
Menu: **Hardware Supply → Purchasing → Receive without order**

| Location | Supplier | Product | Quantity | Unit cost | Payment |
|---|---|---|---|---|---|
| Hardware shop Gisozi | Great Lakes Cement | Cement 32.5R 50 kg | 40 | 10,500 | Paid on the spot (Cash) |
| Hardware shop Gisozi | Kigali Steel Mills Ltd | Iron bar Y12 | 100 | 9,800 | Pay later (supplier bill) |
| Hardware warehouse Gikondo | Kigali Steel Mills Ltd | Iron sheet G28 blue | 60 | 14,200 | Pay later |
| Hardware shop Gisozi | Great Lakes Cement | Emulsion paint 4 L | 24 | 13,500 | Cash |
| Hardware shop Gisozi | Great Lakes Cement | PVC pipe 1" | 50 | 5,100 | Cash |

Check: **Stock** now shows the quantities and the stock value; **Money → Bills to pay** shows what you owe Kigali Steel Mills.

### 1.4 Add customers
Menu: **Customers & products → Customers → Add customer**

| Name | Type | Phone | Price level | Credit limit | Days to pay |
|---|---|---|---|---|---|
| Umubano Construction Ltd | Contractor | +250 788 421 105 | Contractor / Special | 500,000 | 30 |
| Jean Paul Mugabo | Individual | +250 788 234 567 | Retail | 300,000 | 7 |

### 1.5 Move stock to the other shop
Menu: **Hardware Supply → Stock → Transfer**: from *Hardware warehouse Gikondo* to *Hardware shop Kimironko*,
Iron sheet G28 blue × 20. Check the Stock page "By location" tab.

---

## 2. Selling at the shop (sign in as **cashier@demo.cungastock.rw**)

Menu: **Hardware Supply → Point of sale**, shop **Hardware shop Gisozi**.

| # | What | Customer | Items | Payment | What you should see |
|---|---|---|---|---|---|
| A | Cash sale | (none) | Cement × 5, PVC pipe × 4 | Cash, "Exact amount" | Green "Sale … saved", receipt |
| B | MoMo sale | (none) | Emulsion paint × 2 | MTN MoMo | Saved |
| C | Credit sale | Umubano Construction | Iron bar Y12 × 30 | Credit (on account) | Saved; Umubano now owes money |
| D | Over the credit limit | Umubano Construction | Iron bar Y12 × 20 | Credit | "Waits for the owner's approval" (balance goes above RWF 500,000) |
| E | Big discount | Jean Paul Mugabo | Cement × 10, discount 10,000 | Cash | Waits for approval (discount above 5%) |
| F | Low stock | (none) | Cement × 20 | Cash | Cement drops below 20: low-stock alert for the people who receive stock (storekeeper, hardware manager) |

### 2.1 End of day cash count
Menu: **Money → Cash counts**: location *Hardware shop Gisozi*. The system shows the **expected** cash.
Type a **counted** amount **25,000 less** than expected (anything above the RWF 1,000 tolerance alerts), note "Short at closing", **Save cash count** → the owner is alerted.

---

## 3. The owner approves (sign in as **owner@demo.cungastock.rw**)

1. The bell shows new alerts; **Approvals** shows the waiting requests (sale D, sale E).
2. Open **Approvals**: approve **D**, reject **E** with a comment "Max 5% for walk-in customers".
3. The cashier gets a message for each decision (bell + pop-up if signed in).
4. On **Overview**, look at **Your businesses**: Hardware has sales, the others are still empty. Tap **Hardware** to see its own dashboard.

More approvals to try (each one alerts the owner):

| Who | Where | What to do | Why it needs the owner |
|---|---|---|---|
| hardware@ | Hardware → Purchasing → New purchase order | Kigali Steel Mills, Iron bar Y12 × 150 at 9,800 (= 1,470,000) | Above RWF 1,000,000 |
| hardware@ | Products → open Cement → Prices tab | Retail 13,500, reason "Supplier raised price" | Price changes need approval |
| store@ | Hardware → Stock → ⋯ → Write off | PVC pipe 1" × 3, reason "Cracked in storage" | Write-offs need approval |

After the owner approves the purchase order: **hardware@ → Purchasing → open the order → Receive goods → Receive all**.

---

## 4. Commodity Trading (sign in as **trading@demo.cungastock.rw**)

1. **Customers & products → Products → Add product** (business: Commodity Trading):

| Name | Category | Counted in | Retail | Wholesale | Contractor |
|---|---|---|---|---|---|
| Rice Pakistan IRRI-6 | Rice | Kilogram | 1,500 | 1,380 | 1,320 |
| Red beans | Beans | Kilogram | 1,050 | 960 | 920 |

   Then open each product → **Units** tab → tap **Bag of 50 kg** → **Add unit** (so you can sell by the bag).
2. **Trading → Purchasing → Receive without order**: location *Commodity warehouse Masaka*, supplier: add
   "Nyagatare Beans Traders" (kind Trader) first, Red beans 5,000 kg at 760, Paid on the spot (MTN MoMo).
   Do the same for rice: 10,000 kg at 1,050.
3. **Customers**: add *Kigali Grain Wholesalers*, Shop, +250 788 221 930, Wholesale, credit limit 5,000,000.
4. **Trading → Sales → New order**: Kigali Grain Wholesalers, Rice 40 bags of 50 kg + Red beans 20 bags, pay half by bank.
5. Optional: **Trading → Imports → New import** (Pakistan rice, 20 t, expected next month) to see the import steps.

---

## 5. Industrial Products, cooking oil (sign in as **oil@demo.cungastock.rw**)

1. **Products → Add product** (business: Industrial Products), counted in **Bottle**:

| Name | Category | Retail | Wholesale | Contractor |
|---|---|---|---|---|
| Zahabu Sunflower Oil 1 L | Cooking oil | 3,000 | 2,770 | 2,670 |
| Zahabu Sunflower Oil 5 L | Cooking oil | 14,000 | 13,000 | 12,500 |

   Open each → **Units** → add unit *Carton*, label "Carton of 12" (1 L) or "Carton of 4" (5 L), factor 12 or 4.
2. **Industrial → Purchasing → Receive without order**: *Oil depot Special Economic Zone*, supplier "Mombasa Edible Oils Ltd"
   (add it: type Foreign supplier, country Kenya), 1 L × 1,200 at 2,450 and 5 L × 400 at 11,500, Pay later.
3. **Customers**: add *Huye Oil Distributors*, Distributor, +250 788 120 456, Contractor / Special, credit 3,000,000.
4. **Industrial → Orders → New order**: Huye Oil Distributors, 1 L × 10 cartons, 5 L × 5 cartons, Credit.
5. **Industrial → Deliveries → Plan delivery**: choose the order, vehicle *RAD 412 C*, driver *Innocent Habyarimana*, route "Kigali to Huye".
   Then tap **On the road**, and later **Delivered**, received by "Store keeper" (add a photo of the signed note if you like).

---

## 6. Construction & Real Estate

**As construction@demo.cungastock.rw:**
1. **Construction → Projects → New project**: "Kibagabaga Apartments – Block A", site *Site Kibagabaga*, budget 850,000,000,
   start today, end in 6 months. Add phases: Foundations 150,000,000 · Structure 300,000,000 · Finishes 400,000,000.
2. **Construction → Properties → Add property**: building "Kibagabaga Apartments – Block A" (type Building).
   Then add 2 units in that building: "Apartment A101" (Apartment, 96 m², 2 bedrooms, sale 78,000,000, rent 520,000)
   and "Apartment A102" (same).
3. **Customers & products → Customers → Add customer**: name "J. P. Mugabo", phone **+250 788 234 567** (Jean Paul's number,
   he already buys at Hardware). The app says this number is already a customer and links **the existing Jean Paul**
   to Construction instead of making a copy.
4. On A101 tap **Sell or rent**: customer *Jean Paul Mugabo*, sale, deposit 23,400,000, 12 instalments.
   → Jean Paul is now one customer of **Hardware and Construction**, with one balance split per business.

**As site@demo.cungastock.rw (site supervisor):**

5. **Construction → Site materials → Request materials**: project Kibagabaga, from Hardware stock:
   Cement × 10, Iron bar Y12 × 15. → The construction manager is alerted.

**As construction@:** 6. Open the request → **Approve**. → The site supervisor is alerted.

**As store@:** 7. **Hardware Supply → Site requests** shows the approved request → **Issue** from *Hardware shop Gisozi*. → Stock goes down at Hardware, the cost goes to the project, and the site supervisor is alerted.

**As site@:** 8. **Projects → Kibagabaga → Log progress**: Foundations 40 %, note "Footings cast", add a photo if you like.

---

## 7. One customer, two businesses (check the edge case)

- As **owner@**, open **Customers**: Jean Paul shows *Hardware, Construction* in the Businesses column, and his page shows
  what he owes per business. There is only one Jean Paul.
- As **trading@**, open **Customers**: Jean Paul is **not** there (he never bought from Trading), and nobody from
  Construction or Hardware is either.
- As **hardware@**, the list shows only Hardware customers.

---

## 8. The owner's view and reports (sign in as **owner@**)

1. **Overview**: switch Today / This week / This month. Each business card shows its health and 3 key numbers. Tap one.
2. **Money → Money owed to us**: Umubano, Jean Paul, Huye Oil, Kigali Grain.
3. **Reports**: tab *Sales*, then **Export PDF** and **Export Excel**: the files carry the Cunga Stock Enterprise logo.
4. **Reports → Activity log**: every action above, who did it and when.

---

## 9. Alerts checklist

| Action | Done by | Who is alerted |
|---|---|---|
| Sale above the customer's credit limit | Cashier | Owner (approval) |
| Discount above 5 % | Cashier | Owner (approval) |
| Purchase order above RWF 1,000,000 | Division manager | Owner (approval) |
| Price change | Division manager | Owner (approval) |
| Write-off | Storekeeper | Owner (approval) |
| Approval decided | Owner | The person who asked |
| Stock falls to or below its reorder level | Any sale / issue | People who receive stock in that division (storekeeper, manager) |
| Cash count with a difference | Cashier | Owner |
| Material request | Site supervisor | Construction manager |
| Material request approved | Construction manager | Site supervisor who asked |
| Materials issued | Storekeeper | Site supervisor who asked |

The thresholds (RWF 1,000,000, 5 %, cash tolerance) are in **Admin → Settings** and can be changed without any code.
