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

## Tables

33 tables, generated from `prisma/schema.prisma` by `npm run docs:db`. The introduction above comes from [database-notes.md](database-notes.md).

### users

| Column | Type | Required | Default | Notes |
|---|---|---|---|---|
| id | uuid | yes | uuid() | Primary key. |
| name | text | yes |  |  |
| username | text | yes |  | Stored lower-case; employees often have no e-mail address. |
| password_hash | text | yes |  |  |
| role | enum UserRole | yes |  |  |
| employee_id | uuid | no |  |  |
| is_active | boolean | yes | true |  |
| failed_login_attempts | integer | yes | 0 |  |
| locked_until | timestamptz(3) | no |  |  |
| last_login_at | timestamptz(3) | no |  |  |
| created_at | timestamptz(3) | yes | now() |  |
| updated_at | timestamptz(3) | yes | on update |  |

- **Foreign key** employee_id → employees, on delete restrict
- **Unique** username
- **Unique** employee_id

### sessions

Opaque server-side sessions. Only a SHA-256 hash of the cookie token is stored.

| Column | Type | Required | Default | Notes |
|---|---|---|---|---|
| id | uuid | yes | uuid() | Primary key. |
| token_hash | text | yes |  |  |
| user_id | uuid | yes |  |  |
| expires_at | timestamptz(3) | yes |  |  |
| ip_address | text | no |  |  |
| user_agent | text | no |  |  |
| created_at | timestamptz(3) | yes | now() |  |

- **Foreign key** user_id → users, on delete cascade
- **Unique** token_hash
- **Indexes** (user_id), (expires_at)

### employees

| Column | Type | Required | Default | Notes |
|---|---|---|---|---|
| id | uuid | yes | uuid() | Primary key. |
| employee_code | text | yes |  |  |
| full_name | text | yes |  |  |
| phone | text | no |  |  |
| address | text | no |  |  |
| joining_date | date | no |  |  |
| status | enum EmployeeStatus | yes | ACTIVE |  |
| notes | text | no |  |  |
| created_at | timestamptz(3) | yes | now() |  |
| updated_at | timestamptz(3) | yes | on update |  |

- **Unique** employee_code
- **Indexes** (status), (full_name)

### production_teams

A named group of employees that can be put on an order together.

| Column | Type | Required | Default | Notes |
|---|---|---|---|---|
| id | uuid | yes | uuid() | Primary key. |
| team_name | text | yes |  |  |
| notes | text | no |  |  |
| is_active | boolean | yes | true |  |
| created_at | timestamptz(3) | yes | now() |  |
| updated_at | timestamptz(3) | yes | on update |  |

- **Unique** team_name

### production_team_members

| Column | Type | Required | Default | Notes |
|---|---|---|---|---|
| team_id | uuid | yes |  |  |
| employee_id | uuid | yes |  |  |
| created_at | timestamptz(3) | yes | now() |  |

- **Foreign key** team_id → production_teams, on delete cascade
- **Foreign key** employee_id → employees, on delete restrict
- **Indexes** (employee_id)

### suppliers

| Column | Type | Required | Default | Notes |
|---|---|---|---|---|
| id | uuid | yes | uuid() | Primary key. |
| supplier_name | text | yes |  |  |
| contact_person | text | no |  |  |
| phone | text | no |  |  |
| email | text | no |  |  |
| address | text | no |  |  |
| notes | text | no |  |  |
| is_active | boolean | yes | true |  |
| created_at | timestamptz(3) | yes | now() |  |
| updated_at | timestamptz(3) | yes | on update |  |

- **Unique** supplier_name

### measurement_units

| Column | Type | Required | Default | Notes |
|---|---|---|---|---|
| id | uuid | yes | uuid() | Primary key. |
| name | text | yes |  |  |
| code | text | yes |  |  |
| dimension | enum UnitDimension | yes |  |  |
| conversion_factor_to_base | decimal(18, 6) | yes |  | How many base units (g, ml, pc) make up one of this unit. |
| is_active | boolean | yes | true |  |
| created_at | timestamptz(3) | yes | now() |  |
| updated_at | timestamptz(3) | yes | on update |  |

- **Unique** name
- **Unique** code
- **Indexes** (dimension)

### raw_materials

| Column | Type | Required | Default | Notes |
|---|---|---|---|---|
| id | uuid | yes | uuid() | Primary key. |
| material_code | text | yes |  |  |
| material_name | text | yes |  |  |
| category | text | no |  |  |
| description | text | no |  |  |
| base_unit_id | uuid | yes |  |  |
| minimum_stock_base | decimal(18, 4) | yes | 0 |  |
| default_purchase_unit_id | uuid | no |  |  |
| is_active | boolean | yes | true |  |
| created_at | timestamptz(3) | yes | now() |  |
| updated_at | timestamptz(3) | yes | on update |  |

- **Foreign key** base_unit_id → measurement_units, on delete restrict
- **Foreign key** default_purchase_unit_id → measurement_units, on delete restrict
- **Unique** material_code
- **Unique** material_name
- **Indexes** (category), (is_active)

### purchases

| Column | Type | Required | Default | Notes |
|---|---|---|---|---|
| id | uuid | yes | uuid() | Primary key. |
| purchase_number | text | yes |  |  |
| supplier_id | uuid | yes |  |  |
| purchase_date | date | yes |  |  |
| invoice_number | text | no |  |  |
| total_amount | decimal(14, 2) | yes | 0 |  |
| notes | text | no |  |  |
| status | enum PurchaseStatus | yes | DRAFT |  |
| created_by | uuid | yes |  |  |
| posted_at | timestamptz(3) | no |  |  |
| cancelled_at | timestamptz(3) | no |  |  |
| cancel_reason | text | no |  |  |
| idempotency_key | text | no |  |  |
| created_at | timestamptz(3) | yes | now() |  |
| updated_at | timestamptz(3) | yes | on update |  |

- **Foreign key** supplier_id → suppliers, on delete restrict
- **Foreign key** created_by → users, on delete restrict
- **Unique** purchase_number
- **Unique** idempotency_key
- **Indexes** (supplier_id), (purchase_date), (status)

### purchase_items

| Column | Type | Required | Default | Notes |
|---|---|---|---|---|
| id | uuid | yes | uuid() | Primary key. |
| purchase_id | uuid | yes |  |  |
| raw_material_id | uuid | yes |  |  |
| quantity | decimal(18, 4) | yes |  |  |
| unit_id | uuid | yes |  |  |
| conversion_factor_snapshot | decimal(18, 6) | yes |  |  |
| quantity_base | decimal(18, 4) | yes |  |  |
| unit_price | decimal(14, 2) | no |  | Null when the rate was not known at the time of recording. |
| total_price | decimal(14, 2) | yes | 0 |  |
| expiry_date | date | no |  | The last day the material may be used. Copied to the batch when the purchase is posted. |
| supplier_batch_number | text | no |  |  |
| created_at | timestamptz(3) | yes | now() |  |
| updated_at | timestamptz(3) | yes | on update |  |

- **Foreign key** purchase_id → purchases, on delete cascade
- **Foreign key** raw_material_id → raw_materials, on delete restrict
- **Foreign key** unit_id → measurement_units, on delete restrict
- **Indexes** (purchase_id), (raw_material_id)

### material_batches

One delivery of one material, with its own quantity, price and expiry date. Stock that did not come from a purchase (opening stock, count differences) has a batch too.

| Column | Type | Required | Default | Notes |
|---|---|---|---|---|
| id | uuid | yes | uuid() | Primary key. |
| batch_number | text | yes |  |  |
| raw_material_id | uuid | yes |  |  |
| purchase_item_id | uuid | no |  |  |
| supplier_batch_number | text | no |  |  |
| received_date | date | yes |  |  |
| expiry_date | date | no |  | The last day the material may be used; null when it has none or it is unknown. |
| received_quantity_base | decimal(18, 4) | yes |  |  |
| total_price | decimal(14, 2) | no |  | Price of the received quantity; null when not known. |
| notes | text | no |  |  |
| created_by | uuid | yes |  |  |
| created_at | timestamptz(3) | yes | now() |  |
| updated_at | timestamptz(3) | yes | on update |  |

- **Foreign key** raw_material_id → raw_materials, on delete restrict
- **Foreign key** purchase_item_id → purchase_items, on delete restrict
- **Foreign key** created_by → users, on delete restrict
- **Unique** batch_number
- **Unique** purchase_item_id
- **Unique** id, raw_material_id
- **Indexes** (raw_material_id, expiry_date), (expiry_date)

### material_batch_balances

How much of a batch is where. Per material these rows add up to material_stock_balances.

| Column | Type | Required | Default | Notes |
|---|---|---|---|---|
| id | uuid | yes | uuid() | Primary key. |
| batch_id | uuid | yes |  |  |
| raw_material_id | uuid | yes |  |  |
| bucket_type | enum StockBucket | yes |  |  |
| production_order_id | uuid | no |  |  |
| quantity_base | decimal(18, 4) | yes | 0 |  |
| created_at | timestamptz(3) | yes | now() |  |
| updated_at | timestamptz(3) | yes | now() |  |

- **Foreign key** batch_id, raw_material_id → material_batches, on delete restrict
- **Foreign key** raw_material_id → raw_materials, on delete restrict
- **Foreign key** production_order_id → production_orders, on delete restrict
- **Indexes** (raw_material_id, bucket_type), (production_order_id)

### material_stock_balances

Transactionally maintained balance. The ledger below is the source of truth.

| Column | Type | Required | Default | Notes |
|---|---|---|---|---|
| id | uuid | yes | uuid() | Primary key. |
| raw_material_id | uuid | yes |  |  |
| bucket_type | enum StockBucket | yes |  |  |
| production_order_id | uuid | no |  |  |
| quantity_base | decimal(18, 4) | yes | 0 |  |
| created_at | timestamptz(3) | yes | now() |  |
| updated_at | timestamptz(3) | yes | now() |  |

- **Foreign key** raw_material_id → raw_materials, on delete restrict
- **Foreign key** production_order_id → production_orders, on delete restrict
- **Indexes** (raw_material_id, bucket_type), (production_order_id)

### material_stock_movements

Append-only ledger (UPDATE and DELETE are blocked by a database trigger). Every row belongs to one batch; one action that takes from two batches writes two rows.

| Column | Type | Required | Default | Notes |
|---|---|---|---|---|
| id | uuid | yes | uuid() | Primary key. |
| raw_material_id | uuid | yes |  |  |
| batch_id | uuid | yes |  |  |
| movement_type | enum MaterialMovementType | yes |  |  |
| from_bucket | enum StockBucket | no |  |  |
| to_bucket | enum StockBucket | no |  |  |
| production_order_id | uuid | no |  |  |
| purchase_id | uuid | no |  |  |
| material_issue_id | uuid | no |  |  |
| production_report_id | uuid | no |  |  |
| reversal_of_id | uuid | no |  | Set on REVERSAL rows; unique, so a movement can be reversed only once. |
| adjustment_reason | enum AdjustmentReason | no |  |  |
| quantity_base | decimal(18, 4) | yes |  |  |
| reference_number | text | no |  |  |
| notes | text | no |  |  |
| created_by | uuid | yes |  |  |
| created_at | timestamptz(3) | yes | now() |  |
| idempotency_key | text | yes |  |  |

- **Foreign key** raw_material_id → raw_materials, on delete restrict
- **Foreign key** batch_id, raw_material_id → material_batches, on delete restrict
- **Foreign key** production_order_id → production_orders, on delete restrict
- **Foreign key** purchase_id → purchases, on delete restrict
- **Foreign key** material_issue_id → material_issues, on delete restrict
- **Foreign key** production_report_id → production_reports, on delete restrict
- **Foreign key** reversal_of_id → material_stock_movements, on delete restrict
- **Foreign key** created_by → users, on delete restrict
- **Unique** reversal_of_id
- **Unique** idempotency_key
- **Indexes** (raw_material_id, created_at), (batch_id), (movement_type, created_at), (production_order_id), (purchase_id), (material_issue_id), (production_report_id), (created_at)

### products

| Column | Type | Required | Default | Notes |
|---|---|---|---|---|
| id | uuid | yes | uuid() | Primary key. |
| product_code | text | yes |  |  |
| product_name | text | yes |  |  |
| category | text | no |  |  |
| description | text | no |  |  |
| packet_size | decimal(18, 4) | yes |  |  |
| packet_size_unit_id | uuid | yes |  |  |
| selling_price | decimal(14, 2) | no |  |  |
| status | enum ProductStatus | yes | ACTIVE |  |
| created_at | timestamptz(3) | yes | now() |  |
| updated_at | timestamptz(3) | yes | on update |  |

- **Foreign key** packet_size_unit_id → measurement_units, on delete restrict
- **Unique** product_code
- **Unique** product_name
- **Indexes** (status), (category)

### recipe_versions

Only DRAFT versions are editable. ACTIVE and ARCHIVED versions are frozen.

| Column | Type | Required | Default | Notes |
|---|---|---|---|---|
| id | uuid | yes | uuid() | Primary key. |
| product_id | uuid | yes |  |  |
| version_number | integer | yes |  |  |
| preparation_instructions | text | no |  |  |
| mixing_instructions | text | no |  |  |
| packaging_instructions | text | no |  |  |
| yield_per_packet | decimal(18, 4) | no |  |  |
| yield_unit_id | uuid | no |  |  |
| effective_from | timestamptz(3) | no |  |  |
| status | enum RecipeStatus | yes | DRAFT |  |
| created_by | uuid | yes |  |  |
| created_at | timestamptz(3) | yes | now() |  |
| updated_at | timestamptz(3) | yes | on update |  |

- **Foreign key** product_id → products, on delete restrict
- **Foreign key** yield_unit_id → measurement_units, on delete restrict
- **Foreign key** created_by → users, on delete restrict
- **Unique** product_id, version_number
- **Indexes** (status)

### recipe_ingredients

| Column | Type | Required | Default | Notes |
|---|---|---|---|---|
| id | uuid | yes | uuid() | Primary key. |
| recipe_version_id | uuid | yes |  |  |
| raw_material_id | uuid | yes |  |  |
| quantity_per_packet | decimal(18, 4) | yes |  |  |
| unit_id | uuid | yes |  |  |
| quantity_per_packet_base | decimal(18, 4) | yes |  |  |
| preparation_notes | text | no |  |  |
| sequence | integer | yes |  |  |
| created_at | timestamptz(3) | yes | now() |  |
| updated_at | timestamptz(3) | yes | on update |  |

- **Foreign key** recipe_version_id → recipe_versions, on delete cascade
- **Foreign key** raw_material_id → raw_materials, on delete restrict
- **Foreign key** unit_id → measurement_units, on delete restrict
- **Unique** recipe_version_id, raw_material_id
- **Indexes** (raw_material_id)

### production_plans

| Column | Type | Required | Default | Notes |
|---|---|---|---|---|
| id | uuid | yes | uuid() | Primary key. |
| plan_number | text | yes |  |  |
| production_date | date | yes |  |  |
| title | text | no |  |  |
| notes | text | no |  |  |
| status | enum PlanStatus | yes | DRAFT |  |
| shortage_override_reason | text | no |  | Documented owner authorisation to activate despite a stock shortage. |
| idempotency_key | text | no |  |  |
| created_by | uuid | yes |  |  |
| created_at | timestamptz(3) | yes | now() |  |
| updated_at | timestamptz(3) | yes | on update |  |

- **Foreign key** created_by → users, on delete restrict
- **Unique** plan_number
- **Unique** idempotency_key
- **Indexes** (production_date), (status)

### production_orders

| Column | Type | Required | Default | Notes |
|---|---|---|---|---|
| id | uuid | yes | uuid() | Primary key. |
| order_number | text | yes |  |  |
| production_plan_id | uuid | yes |  |  |
| product_id | uuid | yes |  |  |
| recipe_version_id | uuid | yes |  |  |
| product_name_snapshot | text | yes |  |  |
| packet_size_snapshot | decimal(18, 4) | yes |  |  |
| packet_unit_code_snapshot | text | yes |  |  |
| target_packets | integer | yes |  |  |
| overproduction_allowance | integer | yes | 0 | Extra packets above target that the owner has explicitly authorised. |
| completed_good_packets | integer | yes | 0 |  |
| rejected_packets | integer | yes | 0 |  |
| priority | enum OrderPriority | yes | NORMAL |  |
| status | enum OrderStatus | yes | DRAFT |  |
| instructions | text | no |  |  |
| shortfall_reason | text | no |  |  |
| cancel_reason | text | no |  |  |
| material_exception_reason | text | no |  | Documented owner authorisation to start before every ingredient is issued. |
| material_exception_by | uuid | no |  |  |
| material_exception_at | timestamptz(3) | no |  |  |
| planned_start_at | timestamptz(3) | no |  |  |
| planned_end_at | timestamptz(3) | no |  |  |
| actual_start_at | timestamptz(3) | no |  |  |
| actual_completed_at | timestamptz(3) | no |  |  |
| created_by | uuid | yes |  |  |
| version | integer | yes | 1 |  |
| created_at | timestamptz(3) | yes | now() |  |
| updated_at | timestamptz(3) | yes | on update |  |

- **Foreign key** production_plan_id → production_plans, on delete restrict
- **Foreign key** product_id → products, on delete restrict
- **Foreign key** recipe_version_id → recipe_versions, on delete restrict
- **Foreign key** created_by → users, on delete restrict
- **Foreign key** material_exception_by → users, on delete restrict
- **Unique** order_number
- **Indexes** (production_plan_id), (product_id), (recipe_version_id), (status), (actual_completed_at)

### production_order_ingredients

Ingredient requirement frozen at planning time.

| Column | Type | Required | Default | Notes |
|---|---|---|---|---|
| id | uuid | yes | uuid() | Primary key. |
| production_order_id | uuid | yes |  |  |
| raw_material_id | uuid | yes |  |  |
| recipe_quantity_per_packet_base | decimal(18, 4) | yes |  |  |
| total_required_base | decimal(18, 4) | yes |  |  |
| material_name_snapshot | text | yes |  |  |
| unit_code_snapshot | text | yes |  |  |
| preparation_notes | text | no |  |  |
| sequence | integer | yes |  |  |
| created_at | timestamptz(3) | yes | now() |  |
| updated_at | timestamptz(3) | yes | on update |  |

- **Foreign key** production_order_id → production_orders, on delete cascade
- **Foreign key** raw_material_id → raw_materials, on delete restrict
- **Unique** production_order_id, raw_material_id
- **Indexes** (raw_material_id)

### production_order_teams

Teams put on an order. Their members get rows in production_assignments.

| Column | Type | Required | Default | Notes |
|---|---|---|---|---|
| production_order_id | uuid | yes |  |  |
| team_id | uuid | yes |  |  |
| created_at | timestamptz(3) | yes | now() |  |

- **Foreign key** production_order_id → production_orders, on delete cascade
- **Foreign key** team_id → production_teams, on delete restrict
- **Indexes** (team_id)

### production_assignments

Who may see and work on an order: chosen one by one, through a team, or both.

| Column | Type | Required | Default | Notes |
|---|---|---|---|---|
| id | uuid | yes | uuid() | Primary key. |
| production_order_id | uuid | yes |  |  |
| employee_id | uuid | yes |  |  |
| assigned_by | uuid | yes |  |  |
| assigned_at | timestamptz(3) | yes | now() |  |
| is_active | boolean | yes | true |  |
| is_direct | boolean | yes | true | Chosen personally, not only as a member of a team. |
| notes | text | no |  |  |
| created_at | timestamptz(3) | yes | now() |  |
| updated_at | timestamptz(3) | yes | on update |  |

- **Foreign key** production_order_id → production_orders, on delete cascade
- **Foreign key** employee_id → employees, on delete restrict
- **Foreign key** assigned_by → users, on delete restrict
- **Unique** production_order_id, employee_id
- **Indexes** (employee_id, is_active)

### material_issues

| Column | Type | Required | Default | Notes |
|---|---|---|---|---|
| id | uuid | yes | uuid() | Primary key. |
| issue_number | text | yes |  |  |
| production_order_id | uuid | yes |  |  |
| issued_by | uuid | yes |  |  |
| issue_date | date | yes |  |  |
| status | enum MaterialIssueStatus | yes | DRAFT |  |
| notes | text | no |  |  |
| posted_at | timestamptz(3) | no |  |  |
| cancelled_at | timestamptz(3) | no |  |  |
| cancel_reason | text | no |  |  |
| idempotency_key | text | no |  |  |
| created_at | timestamptz(3) | yes | now() |  |
| updated_at | timestamptz(3) | yes | on update |  |

- **Foreign key** production_order_id → production_orders, on delete restrict
- **Foreign key** issued_by → users, on delete restrict
- **Unique** issue_number
- **Unique** idempotency_key
- **Indexes** (production_order_id, status), (issue_date)

### material_issue_items

| Column | Type | Required | Default | Notes |
|---|---|---|---|---|
| id | uuid | yes | uuid() | Primary key. |
| material_issue_id | uuid | yes |  |  |
| raw_material_id | uuid | yes |  |  |
| requested_quantity_base | decimal(18, 4) | yes |  | What was still outstanding for the order when this issue was prepared. |
| issued_quantity_base | decimal(18, 4) | yes |  |  |
| batch_id | uuid | no |  | The batch the owner chose; null means the one that expires first. |
| unit_id | uuid | yes |  |  |
| notes | text | no |  |  |
| created_at | timestamptz(3) | yes | now() |  |
| updated_at | timestamptz(3) | yes | on update |  |

- **Foreign key** material_issue_id → material_issues, on delete cascade
- **Foreign key** batch_id, raw_material_id → material_batches, on delete restrict
- **Foreign key** raw_material_id → raw_materials, on delete restrict
- **Foreign key** unit_id → measurement_units, on delete restrict
- **Unique** material_issue_id, raw_material_id
- **Indexes** (raw_material_id), (batch_id)

### production_reports

One production increment. Submission uses the material and holds the packets for review, approval releases the packets for sale, rejection reverses everything.

| Column | Type | Required | Default | Notes |
|---|---|---|---|---|
| id | uuid | yes | uuid() | Primary key. |
| report_number | text | yes |  |  |
| production_order_id | uuid | yes |  |  |
| employee_id | uuid | yes |  |  |
| report_date | date | yes |  |  |
| good_packets_produced | integer | yes | 0 |  |
| rejected_packets | integer | yes | 0 |  |
| notes | text | no |  |  |
| status | enum ReportStatus | yes | DRAFT |  |
| submitted_at | timestamptz(3) | no |  |  |
| reviewed_by | uuid | no |  |  |
| reviewed_at | timestamptz(3) | no |  |  |
| review_notes | text | no |  |  |
| replaces_report_id | uuid | no |  | The rejected report that this one corrects. Each report is corrected at most once. |
| idempotency_key | text | no |  |  |
| created_at | timestamptz(3) | yes | now() |  |
| updated_at | timestamptz(3) | yes | on update |  |

- **Foreign key** replaces_report_id → production_reports, on delete restrict
- **Foreign key** production_order_id → production_orders, on delete restrict
- **Foreign key** employee_id → employees, on delete restrict
- **Foreign key** reviewed_by → users, on delete restrict
- **Unique** report_number
- **Unique** replaces_report_id
- **Unique** idempotency_key
- **Indexes** (production_order_id, status), (employee_id, report_date), (report_date, status)

### production_report_materials

| Column | Type | Required | Default | Notes |
|---|---|---|---|---|
| id | uuid | yes | uuid() | Primary key. |
| production_report_id | uuid | yes |  |  |
| raw_material_id | uuid | yes |  |  |
| actual_consumed_base | decimal(18, 4) | yes | 0 |  |
| returned_base | decimal(18, 4) | yes | 0 |  |
| wasted_base | decimal(18, 4) | yes | 0 |  |
| wastage_reason | text | no |  |  |
| notes | text | no |  |  |
| created_at | timestamptz(3) | yes | now() |  |
| updated_at | timestamptz(3) | yes | on update |  |

- **Foreign key** production_report_id → production_reports, on delete cascade
- **Foreign key** raw_material_id → raw_materials, on delete restrict
- **Unique** production_report_id, raw_material_id
- **Indexes** (raw_material_id)

### finished_goods_balances

| Column | Type | Required | Default | Notes |
|---|---|---|---|---|
| id | uuid | yes | uuid() | Primary key. |
| product_id | uuid | yes |  |  |
| available_packets | integer | yes | 0 | Approved packets that can be sold. |
| held_packets | integer | yes | 0 | Reported packets that wait for the owner's approval. |
| created_at | timestamptz(3) | yes | now() |  |
| updated_at | timestamptz(3) | yes | now() |  |

- **Foreign key** product_id → products, on delete restrict
- **Unique** product_id

### finished_goods_movements

Append-only ledger. quantityPackets is signed: positive in, negative out. Approval writes two RELEASE rows: out of HELD and into AVAILABLE.

| Column | Type | Required | Default | Notes |
|---|---|---|---|---|
| id | uuid | yes | uuid() | Primary key. |
| product_id | uuid | yes |  |  |
| movement_type | enum FinishedGoodsMovementType | yes |  |  |
| bucket | enum PacketBucket | yes | AVAILABLE |  |
| quantity_packets | integer | yes |  |  |
| production_order_id | uuid | no |  |  |
| production_report_id | uuid | no |  |  |
| sales_handover_id | uuid | no |  |  |
| reversal_of_id | uuid | no |  |  |
| adjustment_reason | enum AdjustmentReason | no |  |  |
| reference_number | text | no |  |  |
| notes | text | no |  |  |
| created_by | uuid | yes |  |  |
| created_at | timestamptz(3) | yes | now() |  |
| idempotency_key | text | yes |  |  |

- **Foreign key** product_id → products, on delete restrict
- **Foreign key** production_order_id → production_orders, on delete restrict
- **Foreign key** production_report_id → production_reports, on delete restrict
- **Foreign key** sales_handover_id → sales_handovers, on delete restrict
- **Foreign key** reversal_of_id → finished_goods_movements, on delete restrict
- **Foreign key** created_by → users, on delete restrict
- **Unique** reversal_of_id
- **Unique** idempotency_key
- **Indexes** (product_id, created_at), (movement_type, created_at), (production_order_id), (production_report_id), (sales_handover_id)

### sales_handovers

| Column | Type | Required | Default | Notes |
|---|---|---|---|---|
| id | uuid | yes | uuid() | Primary key. |
| handover_number | text | yes |  |  |
| handover_date | date | yes |  |  |
| handed_over_by | uuid | yes |  |  |
| received_by | text | yes |  |  |
| notes | text | no |  |  |
| status | enum HandoverStatus | yes | DRAFT |  |
| confirmed_at | timestamptz(3) | no |  |  |
| cancelled_at | timestamptz(3) | no |  |  |
| cancel_reason | text | no |  |  |
| idempotency_key | text | no |  |  |
| created_at | timestamptz(3) | yes | now() |  |
| updated_at | timestamptz(3) | yes | on update |  |

- **Foreign key** handed_over_by → users, on delete restrict
- **Unique** handover_number
- **Unique** idempotency_key
- **Indexes** (handover_date), (status)

### sales_handover_items

| Column | Type | Required | Default | Notes |
|---|---|---|---|---|
| id | uuid | yes | uuid() | Primary key. |
| sales_handover_id | uuid | yes |  |  |
| product_id | uuid | yes |  |  |
| quantity_packets | integer | yes |  |  |
| notes | text | no |  |  |
| created_at | timestamptz(3) | yes | now() |  |
| updated_at | timestamptz(3) | yes | on update |  |

- **Foreign key** sales_handover_id → sales_handovers, on delete cascade
- **Foreign key** product_id → products, on delete restrict
- **Unique** sales_handover_id, product_id
- **Indexes** (product_id)

### audit_logs

| Column | Type | Required | Default | Notes |
|---|---|---|---|---|
| id | uuid | yes | uuid() | Primary key. |
| user_id | uuid | no |  |  |
| action | text | yes |  |  |
| entity_type | text | yes |  |  |
| entity_id | text | no |  |  |
| old_values | jsonb | no |  |  |
| new_values | jsonb | no |  |  |
| ip_address | text | no |  |  |
| created_at | timestamptz(3) | yes | now() |  |

- **Foreign key** user_id → users, on delete restrict
- **Indexes** (entity_type, entity_id), (user_id, created_at), (created_at)

### document_counters

Gap-tolerant document numbering, one row per document type and year.

| Column | Type | Required | Default | Notes |
|---|---|---|---|---|
| key | text | yes |  | Primary key. |
| last_value | integer | yes | 0 |  |
| updated_at | timestamptz(3) | yes | now() |  |


### app_settings

Single row (id = 1) with the business details shown in the app and on printouts.

| Column | Type | Required | Default | Notes |
|---|---|---|---|---|
| id | integer | yes | 1 | Primary key. |
| business_name | text | yes | "Food Mix Manufacturing" |  |
| address | text | no |  |  |
| phone | text | no |  |  |
| created_at | timestamptz(3) | yes | now() |  |
| updated_at | timestamptz(3) | yes | on update |  |


## Enumerations

| Type | Values |
|---|---|
| UserRole | OWNER, EMPLOYEE |
| EmployeeStatus | ACTIVE, INACTIVE |
| UnitDimension | MASS, VOLUME, COUNT |
| PurchaseStatus | DRAFT, POSTED, CANCELLED |
| StockBucket | STORE, PRODUCTION |
| MaterialMovementType | PURCHASE, ISSUE_TO_PRODUCTION, RETURN_FROM_PRODUCTION, CONSUMPTION, WASTAGE, ADJUSTMENT_IN, ADJUSTMENT_OUT, REVERSAL |
| AdjustmentReason | OPENING_STOCK, STOCK_COUNT, DAMAGED, EXPIRED, OTHER |
| ProductStatus | ACTIVE, INACTIVE |
| RecipeStatus | DRAFT, ACTIVE, ARCHIVED |
| PlanStatus | DRAFT, ACTIVE, COMPLETED, CANCELLED |
| OrderStatus | DRAFT, PLANNED, MATERIALS_ISSUED, IN_PROGRESS, PARTIALLY_COMPLETED, COMPLETED, CANCELLED |
| OrderPriority | LOW, NORMAL, HIGH |
| MaterialIssueStatus | DRAFT, POSTED, CANCELLED |
| ReportStatus | DRAFT, SUBMITTED, APPROVED, REJECTED |
| PacketBucket | HELD, AVAILABLE |
| FinishedGoodsMovementType | PRODUCTION_RECEIPT, RELEASE, SALES_HANDOVER, ADJUSTMENT_IN, ADJUSTMENT_OUT, REVERSAL |
| HandoverStatus | DRAFT, CONFIRMED, CANCELLED |
