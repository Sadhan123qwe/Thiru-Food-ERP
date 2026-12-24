# Database design

PostgreSQL, managed by Prisma. The diagram is in [er-diagram.md](er-diagram.md).

## Conventions

- Keys are UUIDs. People see separate readable numbers such as `ORD-2026-0001`, handed out by `document_counters`.
- Points in time are `timestamptz`. Business days (production, purchase, handover, report) are `date` and follow `BUSINESS_TIMEZONE`.
- Quantities are `decimal` in the base unit of the material: g, ml or pieces. Money is `decimal`. Floating-point types are never used.
- Purchase and recipe lines keep the quantity and unit as entered, next to the converted base quantity.
- Records with history are deactivated or cancelled, never deleted. Foreign keys restrict deletion.

## How stock stays correct

There are two ledgers, each with its balances. The ledger is the truth; the balance is a fast, checked copy.

| Stock | Ledger | Balance |
|---|---|---|
| Raw material, in the store or held for an order | `material_stock_movements` | `material_stock_balances`, and per batch `material_batch_balances` |
| Finished packets, held for review or available for sale | `finished_goods_movements` | `finished_goods_balances` |

Every material movement belongs to one row of `material_batches`. Taking from two batches writes two movements. The batch balances of a material always add up to its balance.

A material movement names the bucket it leaves and the bucket it enters:

| Movement | From | To |
|---|---|---|
| PURCHASE, ADJUSTMENT_IN | outside | STORE |
| ISSUE_TO_PRODUCTION | STORE | PRODUCTION (order) |
| RETURN_FROM_PRODUCTION | PRODUCTION (order) | STORE |
| CONSUMPTION, WASTAGE | PRODUCTION (order) | outside |
| ADJUSTMENT_OUT | STORE | outside |
| REVERSAL | opposite of the original | opposite of the original |

So for every order and material: **allocated = used + returned + wasted + remaining**, and the remaining part is the PRODUCTION balance. It must be 0 on a completed order.

Finished packets are in one of two buckets:

| Movement | HELD | AVAILABLE |
|---|---|---|
| PRODUCTION_RECEIPT (report submitted) | + | |
| RELEASE (report approved), two rows | − | + |
| ADJUSTMENT_IN | | + |
| SALES_HANDOVER, ADJUSTMENT_OUT | | − |
| REVERSAL | opposite of the original | opposite of the original |

1. Balance and ledger row are written in one transaction.
2. A decrease is a conditional update (`WHERE quantity_base >= x`). Two simultaneous requests can never take the same stock.
3. Every ledger row has a unique `idempotency_key` made from its source document, so nothing posts twice.
4. `reversal_of_id` is unique, so nothing is reversed twice.
5. `npm run db:reconcile` recomputes all balances from the ledgers and reports differences. It also names closed orders that still hold material.

## How recipe versions work

- `recipe_versions` holds numbered versions per product. A partial unique index allows only one `ACTIVE` version.
- Activating a version archives the previous one. A trigger freezes the ingredients of any version that is no longer a draft.
- A production order stores its `recipe_version_id` and copies the ingredient quantities to `production_order_ingredients`. Later recipe changes cannot alter it.

## Rules enforced by the database itself

Prisma cannot express these. They are in the migrations `*_integrity_rules` and `*_batches_teams_review`.

| Table | Rule |
|---|---|
| material_stock_balances | Never negative. One STORE row per material, one PRODUCTION row per material and order |
| material_batches, material_batch_balances | Received quantity above 0, price not negative, balance never negative. One STORE row per batch, one PRODUCTION row per batch and order |
| material_stock_movements | Quantity above 0, a batch of the same material, at least one bucket, PRODUCTION needs an order, REVERSAL needs its original |
| finished_goods_balances | Available and held packets never negative |
| finished_goods_movements | Receipts and additions are positive, handovers and removals negative, REVERSAL needs its original |
| both ledgers, audit_logs | Rows cannot be updated or deleted (trigger) |
| recipe_versions, recipe_ingredients | One active version per product, activated ingredients frozen (trigger) |
| production_orders | Target above 0; good + rejected never above target + allowed extra packets |
| production_order_ingredients, recipe_ingredients | Quantities above 0 |
| purchases, purchase_items | Quantities above 0, prices not negative |
| material_issue_items, sales_handover_items | Quantities above 0 |
| production_reports, production_report_materials | Quantities not negative |
| measurement_units, raw_materials, products | Conversion factor and packet size above 0; minimum stock and price not negative |
| users | An EMPLOYEE is linked to an employee record, an OWNER is not |
| app_settings | Exactly one row |
