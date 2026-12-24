# ER diagram

Generated from `prisma/schema.prisma` by `npm run docs:db`. Do not edit by hand. Field descriptions, indexes and constraints are in [database-design.md](database-design.md).

```mermaid
erDiagram
    employees |o--o| users : "employee"
    users ||--o{ sessions : "user"
    production_teams ||--o{ production_team_members : "team"
    employees ||--o{ production_team_members : "employee"
    measurement_units ||--o{ raw_materials : "baseUnit"
    measurement_units |o--o{ raw_materials : "defaultPurchaseUnit"
    suppliers ||--o{ purchases : "supplier"
    users ||--o{ purchases : "createdBy"
    purchases ||--o{ purchase_items : "purchase"
    raw_materials ||--o{ purchase_items : "rawMaterial"
    measurement_units ||--o{ purchase_items : "unit"
    raw_materials ||--o{ material_batches : "rawMaterial"
    purchase_items |o--o| material_batches : "purchaseItem"
    users ||--o{ material_batches : "createdBy"
    material_batches ||--o{ material_batch_balances : "batch"
    raw_materials ||--o{ material_batch_balances : "rawMaterial"
    production_orders |o--o{ material_batch_balances : "productionOrder"
    raw_materials ||--o{ material_stock_balances : "rawMaterial"
    production_orders |o--o{ material_stock_balances : "productionOrder"
    raw_materials ||--o{ material_stock_movements : "rawMaterial"
    material_batches ||--o{ material_stock_movements : "batch"
    production_orders |o--o{ material_stock_movements : "productionOrder"
    purchases |o--o{ material_stock_movements : "purchase"
    material_issues |o--o{ material_stock_movements : "materialIssue"
    production_reports |o--o{ material_stock_movements : "productionReport"
    material_stock_movements |o--o| material_stock_movements : "reversalOf"
    users ||--o{ material_stock_movements : "createdBy"
    measurement_units ||--o{ products : "packetSizeUnit"
    products ||--o{ recipe_versions : "product"
    measurement_units |o--o{ recipe_versions : "yieldUnit"
    users ||--o{ recipe_versions : "createdBy"
    recipe_versions ||--o{ recipe_ingredients : "recipeVersion"
    raw_materials ||--o{ recipe_ingredients : "rawMaterial"
    measurement_units ||--o{ recipe_ingredients : "unit"
    users ||--o{ production_plans : "createdBy"
    production_plans ||--o{ production_orders : "productionPlan"
    products ||--o{ production_orders : "product"
    recipe_versions ||--o{ production_orders : "recipeVersion"
    users ||--o{ production_orders : "createdBy"
    users |o--o{ production_orders : "materialExceptionBy"
    production_orders ||--o{ production_order_ingredients : "productionOrder"
    raw_materials ||--o{ production_order_ingredients : "rawMaterial"
    production_orders ||--o{ production_order_teams : "productionOrder"
    production_teams ||--o{ production_order_teams : "team"
    production_orders ||--o{ production_assignments : "productionOrder"
    employees ||--o{ production_assignments : "employee"
    users ||--o{ production_assignments : "assignedBy"
    production_orders ||--o{ material_issues : "productionOrder"
    users ||--o{ material_issues : "issuedBy"
    material_issues ||--o{ material_issue_items : "materialIssue"
    material_batches |o--o{ material_issue_items : "batch"
    raw_materials ||--o{ material_issue_items : "rawMaterial"
    measurement_units ||--o{ material_issue_items : "unit"
    production_reports |o--o| production_reports : "replacesReport"
    production_orders ||--o{ production_reports : "productionOrder"
    employees ||--o{ production_reports : "employee"
    users |o--o{ production_reports : "reviewedBy"
    production_reports ||--o{ production_report_materials : "productionReport"
    raw_materials ||--o{ production_report_materials : "rawMaterial"
    products ||--o| finished_goods_balances : "product"
    products ||--o{ finished_goods_movements : "product"
    production_orders |o--o{ finished_goods_movements : "productionOrder"
    production_reports |o--o{ finished_goods_movements : "productionReport"
    sales_handovers |o--o{ finished_goods_movements : "salesHandover"
    finished_goods_movements |o--o| finished_goods_movements : "reversalOf"
    users ||--o{ finished_goods_movements : "createdBy"
    users ||--o{ sales_handovers : "handedOverBy"
    sales_handovers ||--o{ sales_handover_items : "salesHandover"
    products ||--o{ sales_handover_items : "product"
    users |o--o{ audit_logs : "user"
    users {
        uuid id PK
        text name
        text username UK
        text password_hash
        UserRole role
        uuid employee_id FK, UK "optional"
        boolean is_active
        integer failed_login_attempts
        timestamptz_3 locked_until "optional"
        timestamptz_3 last_login_at "optional"
        timestamptz_3 created_at
        timestamptz_3 updated_at
    }
    sessions {
        uuid id PK
        text token_hash UK
        uuid user_id FK
        timestamptz_3 expires_at
        text ip_address "optional"
        text user_agent "optional"
        timestamptz_3 created_at
    }
    employees {
        uuid id PK
        text employee_code UK
        text full_name
        text phone "optional"
        text address "optional"
        date joining_date "optional"
        EmployeeStatus status
        text notes "optional"
        timestamptz_3 created_at
        timestamptz_3 updated_at
    }
    production_teams {
        uuid id PK
        text team_name UK
        text notes "optional"
        boolean is_active
        timestamptz_3 created_at
        timestamptz_3 updated_at
    }
    production_team_members {
        uuid team_id FK
        uuid employee_id FK
        timestamptz_3 created_at
    }
    suppliers {
        uuid id PK
        text supplier_name UK
        text contact_person "optional"
        text phone "optional"
        text email "optional"
        text address "optional"
        text notes "optional"
        boolean is_active
        timestamptz_3 created_at
        timestamptz_3 updated_at
    }
    measurement_units {
        uuid id PK
        text name UK
        text code UK
        UnitDimension dimension
        decimal_18_6 conversion_factor_to_base
        boolean is_active
        timestamptz_3 created_at
        timestamptz_3 updated_at
    }
    raw_materials {
        uuid id PK
        text material_code UK
        text material_name UK
        text category "optional"
        text description "optional"
        uuid base_unit_id FK
        decimal_18_4 minimum_stock_base
        uuid default_purchase_unit_id FK "optional"
        boolean is_active
        timestamptz_3 created_at
        timestamptz_3 updated_at
    }
    purchases {
        uuid id PK
        text purchase_number UK
        uuid supplier_id FK
        date purchase_date
        text invoice_number "optional"
        decimal_14_2 total_amount
        text notes "optional"
        PurchaseStatus status
        uuid created_by FK
        timestamptz_3 posted_at "optional"
        timestamptz_3 cancelled_at "optional"
        text cancel_reason "optional"
        text idempotency_key UK "optional"
        timestamptz_3 created_at
        timestamptz_3 updated_at
    }
    purchase_items {
        uuid id PK
        uuid purchase_id FK
        uuid raw_material_id FK
        decimal_18_4 quantity
        uuid unit_id FK
        decimal_18_6 conversion_factor_snapshot
        decimal_18_4 quantity_base
        decimal_14_2 unit_price "optional"
        decimal_14_2 total_price
        date expiry_date "optional"
        text supplier_batch_number "optional"
        timestamptz_3 created_at
        timestamptz_3 updated_at
    }
    material_batches {
        uuid id PK
        text batch_number UK
        uuid raw_material_id FK
        uuid purchase_item_id FK, UK "optional"
        text supplier_batch_number "optional"
        date received_date
        date expiry_date "optional"
        decimal_18_4 received_quantity_base
        decimal_14_2 total_price "optional"
        text notes "optional"
        uuid created_by FK
        timestamptz_3 created_at
        timestamptz_3 updated_at
    }
    material_batch_balances {
        uuid id PK
        uuid batch_id FK
        uuid raw_material_id FK
        StockBucket bucket_type
        uuid production_order_id FK "optional"
        decimal_18_4 quantity_base
        timestamptz_3 created_at
        timestamptz_3 updated_at
    }
    material_stock_balances {
        uuid id PK
        uuid raw_material_id FK
        StockBucket bucket_type
        uuid production_order_id FK "optional"
        decimal_18_4 quantity_base
        timestamptz_3 created_at
        timestamptz_3 updated_at
    }
    material_stock_movements {
        uuid id PK
        uuid raw_material_id FK
        uuid batch_id FK
        MaterialMovementType movement_type
        StockBucket from_bucket "optional"
        StockBucket to_bucket "optional"
        uuid production_order_id FK "optional"
        uuid purchase_id FK "optional"
        uuid material_issue_id FK "optional"
        uuid production_report_id FK "optional"
        uuid reversal_of_id FK, UK "optional"
        AdjustmentReason adjustment_reason "optional"
        decimal_18_4 quantity_base
        text reference_number "optional"
        text notes "optional"
        uuid created_by FK
        timestamptz_3 created_at
        text idempotency_key UK
    }
    products {
        uuid id PK
        text product_code UK
        text product_name UK
        text category "optional"
        text description "optional"
        decimal_18_4 packet_size
        uuid packet_size_unit_id FK
        decimal_14_2 selling_price "optional"
        ProductStatus status
        timestamptz_3 created_at
        timestamptz_3 updated_at
    }
    recipe_versions {
        uuid id PK
        uuid product_id FK
        integer version_number
        text preparation_instructions "optional"
        text mixing_instructions "optional"
        text packaging_instructions "optional"
        decimal_18_4 yield_per_packet "optional"
        uuid yield_unit_id FK "optional"
        timestamptz_3 effective_from "optional"
        RecipeStatus status
        uuid created_by FK
        timestamptz_3 created_at
        timestamptz_3 updated_at
    }
    recipe_ingredients {
        uuid id PK
        uuid recipe_version_id FK
        uuid raw_material_id FK
        decimal_18_4 quantity_per_packet
        uuid unit_id FK
        decimal_18_4 quantity_per_packet_base
        text preparation_notes "optional"
        integer sequence
        timestamptz_3 created_at
        timestamptz_3 updated_at
    }
    production_plans {
        uuid id PK
        text plan_number UK
        date production_date
        text title "optional"
        text notes "optional"
        PlanStatus status
        text shortage_override_reason "optional"
        text idempotency_key UK "optional"
        uuid created_by FK
        timestamptz_3 created_at
        timestamptz_3 updated_at
    }
    production_orders {
        uuid id PK
        text order_number UK
        uuid production_plan_id FK
        uuid product_id FK
        uuid recipe_version_id FK
        text product_name_snapshot
        decimal_18_4 packet_size_snapshot
        text packet_unit_code_snapshot
        integer target_packets
        integer overproduction_allowance
        integer completed_good_packets
        integer rejected_packets
        OrderPriority priority
        OrderStatus status
        text instructions "optional"
        text shortfall_reason "optional"
        text cancel_reason "optional"
        text material_exception_reason "optional"
        uuid material_exception_by FK "optional"
        timestamptz_3 material_exception_at "optional"
        timestamptz_3 planned_start_at "optional"
        timestamptz_3 planned_end_at "optional"
        timestamptz_3 actual_start_at "optional"
        timestamptz_3 actual_completed_at "optional"
        uuid created_by FK
        integer version
        timestamptz_3 created_at
        timestamptz_3 updated_at
    }
    production_order_ingredients {
        uuid id PK
        uuid production_order_id FK
        uuid raw_material_id FK
        decimal_18_4 recipe_quantity_per_packet_base
        decimal_18_4 total_required_base
        text material_name_snapshot
        text unit_code_snapshot
        text preparation_notes "optional"
        integer sequence
        timestamptz_3 created_at
        timestamptz_3 updated_at
    }
    production_order_teams {
        uuid production_order_id FK
        uuid team_id FK
        timestamptz_3 created_at
    }
    production_assignments {
        uuid id PK
        uuid production_order_id FK
        uuid employee_id FK
        uuid assigned_by FK
        timestamptz_3 assigned_at
        boolean is_active
        boolean is_direct
        text notes "optional"
        timestamptz_3 created_at
        timestamptz_3 updated_at
    }
    material_issues {
        uuid id PK
        text issue_number UK
        uuid production_order_id FK
        uuid issued_by FK
        date issue_date
        MaterialIssueStatus status
        text notes "optional"
        timestamptz_3 posted_at "optional"
        timestamptz_3 cancelled_at "optional"
        text cancel_reason "optional"
        text idempotency_key UK "optional"
        timestamptz_3 created_at
        timestamptz_3 updated_at
    }
    material_issue_items {
        uuid id PK
        uuid material_issue_id FK
        uuid raw_material_id FK
        decimal_18_4 requested_quantity_base
        decimal_18_4 issued_quantity_base
        uuid batch_id FK "optional"
        uuid unit_id FK
        text notes "optional"
        timestamptz_3 created_at
        timestamptz_3 updated_at
    }
    production_reports {
        uuid id PK
        text report_number UK
        uuid production_order_id FK
        uuid employee_id FK
        date report_date
        integer good_packets_produced
        integer rejected_packets
        text notes "optional"
        ReportStatus status
        timestamptz_3 submitted_at "optional"
        uuid reviewed_by FK "optional"
        timestamptz_3 reviewed_at "optional"
        text review_notes "optional"
        uuid replaces_report_id FK, UK "optional"
        text idempotency_key UK "optional"
        timestamptz_3 created_at
        timestamptz_3 updated_at
    }
    production_report_materials {
        uuid id PK
        uuid production_report_id FK
        uuid raw_material_id FK
        decimal_18_4 actual_consumed_base
        decimal_18_4 returned_base
        decimal_18_4 wasted_base
        text wastage_reason "optional"
        text notes "optional"
        timestamptz_3 created_at
        timestamptz_3 updated_at
    }
    finished_goods_balances {
        uuid id PK
        uuid product_id FK, UK
        integer available_packets
        integer held_packets
        timestamptz_3 created_at
        timestamptz_3 updated_at
    }
    finished_goods_movements {
        uuid id PK
        uuid product_id FK
        FinishedGoodsMovementType movement_type
        PacketBucket bucket
        integer quantity_packets
        uuid production_order_id FK "optional"
        uuid production_report_id FK "optional"
        uuid sales_handover_id FK "optional"
        uuid reversal_of_id FK, UK "optional"
        AdjustmentReason adjustment_reason "optional"
        text reference_number "optional"
        text notes "optional"
        uuid created_by FK
        timestamptz_3 created_at
        text idempotency_key UK
    }
    sales_handovers {
        uuid id PK
        text handover_number UK
        date handover_date
        uuid handed_over_by FK
        text received_by
        text notes "optional"
        HandoverStatus status
        timestamptz_3 confirmed_at "optional"
        timestamptz_3 cancelled_at "optional"
        text cancel_reason "optional"
        text idempotency_key UK "optional"
        timestamptz_3 created_at
        timestamptz_3 updated_at
    }
    sales_handover_items {
        uuid id PK
        uuid sales_handover_id FK
        uuid product_id FK
        integer quantity_packets
        text notes "optional"
        timestamptz_3 created_at
        timestamptz_3 updated_at
    }
    audit_logs {
        uuid id PK
        uuid user_id FK "optional"
        text action
        text entity_type
        text entity_id "optional"
        jsonb old_values "optional"
        jsonb new_values "optional"
        text ip_address "optional"
        timestamptz_3 created_at
    }
    document_counters {
        text key PK
        integer last_value
        timestamptz_3 updated_at
    }
    app_settings {
        integer id PK
        text business_name
        text address "optional"
        text phone "optional"
        timestamptz_3 created_at
        timestamptz_3 updated_at
    }
```
