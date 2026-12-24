-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('OWNER', 'EMPLOYEE');

-- CreateEnum
CREATE TYPE "EmployeeStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "UnitDimension" AS ENUM ('MASS', 'VOLUME', 'COUNT');

-- CreateEnum
CREATE TYPE "PurchaseStatus" AS ENUM ('DRAFT', 'POSTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "StockBucket" AS ENUM ('STORE', 'PRODUCTION');

-- CreateEnum
CREATE TYPE "MaterialMovementType" AS ENUM ('PURCHASE', 'ISSUE_TO_PRODUCTION', 'RETURN_FROM_PRODUCTION', 'CONSUMPTION', 'WASTAGE', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT', 'REVERSAL');

-- CreateEnum
CREATE TYPE "AdjustmentReason" AS ENUM ('OPENING_STOCK', 'STOCK_COUNT', 'DAMAGED', 'EXPIRED', 'OTHER');

-- CreateEnum
CREATE TYPE "ProductStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "RecipeStatus" AS ENUM ('DRAFT', 'ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "PlanStatus" AS ENUM ('DRAFT', 'ACTIVE', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('DRAFT', 'PLANNED', 'MATERIALS_ISSUED', 'IN_PROGRESS', 'PARTIALLY_COMPLETED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "OrderPriority" AS ENUM ('LOW', 'NORMAL', 'HIGH');

-- CreateEnum
CREATE TYPE "MaterialIssueStatus" AS ENUM ('DRAFT', 'POSTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ReportStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "FinishedGoodsMovementType" AS ENUM ('PRODUCTION_RECEIPT', 'SALES_HANDOVER', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT', 'REVERSAL');

-- CreateEnum
CREATE TYPE "HandoverStatus" AS ENUM ('DRAFT', 'CONFIRMED', 'CANCELLED');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "UserRole" NOT NULL,
    "employee_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "failed_login_attempts" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(3),
    "last_login_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "user_id" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "ip_address" TEXT,
    "user_agent" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employees" (
    "id" UUID NOT NULL,
    "employee_code" TEXT NOT NULL,
    "full_name" TEXT NOT NULL,
    "phone" TEXT,
    "address" TEXT,
    "joining_date" DATE,
    "status" "EmployeeStatus" NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "employees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "suppliers" (
    "id" UUID NOT NULL,
    "supplier_name" TEXT NOT NULL,
    "contact_person" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "address" TEXT,
    "notes" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "measurement_units" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "dimension" "UnitDimension" NOT NULL,
    "conversion_factor_to_base" DECIMAL(18,6) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "measurement_units_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "raw_materials" (
    "id" UUID NOT NULL,
    "material_code" TEXT NOT NULL,
    "material_name" TEXT NOT NULL,
    "category" TEXT,
    "description" TEXT,
    "base_unit_id" UUID NOT NULL,
    "minimum_stock_base" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "default_purchase_unit_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "raw_materials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchases" (
    "id" UUID NOT NULL,
    "purchase_number" TEXT NOT NULL,
    "supplier_id" UUID NOT NULL,
    "purchase_date" DATE NOT NULL,
    "invoice_number" TEXT,
    "total_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "notes" TEXT,
    "status" "PurchaseStatus" NOT NULL DEFAULT 'DRAFT',
    "created_by" UUID NOT NULL,
    "posted_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "cancel_reason" TEXT,
    "idempotency_key" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "purchases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_items" (
    "id" UUID NOT NULL,
    "purchase_id" UUID NOT NULL,
    "raw_material_id" UUID NOT NULL,
    "quantity" DECIMAL(18,4) NOT NULL,
    "unit_id" UUID NOT NULL,
    "conversion_factor_snapshot" DECIMAL(18,6) NOT NULL,
    "quantity_base" DECIMAL(18,4) NOT NULL,
    "unit_price" DECIMAL(14,2),
    "total_price" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "purchase_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_stock_balances" (
    "id" UUID NOT NULL,
    "raw_material_id" UUID NOT NULL,
    "bucket_type" "StockBucket" NOT NULL,
    "production_order_id" UUID,
    "quantity_base" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "material_stock_balances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_stock_movements" (
    "id" UUID NOT NULL,
    "raw_material_id" UUID NOT NULL,
    "movement_type" "MaterialMovementType" NOT NULL,
    "from_bucket" "StockBucket",
    "to_bucket" "StockBucket",
    "production_order_id" UUID,
    "purchase_id" UUID,
    "material_issue_id" UUID,
    "production_report_id" UUID,
    "reversal_of_id" UUID,
    "adjustment_reason" "AdjustmentReason",
    "quantity_base" DECIMAL(18,4) NOT NULL,
    "reference_number" TEXT,
    "notes" TEXT,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "idempotency_key" TEXT NOT NULL,

    CONSTRAINT "material_stock_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "products" (
    "id" UUID NOT NULL,
    "product_code" TEXT NOT NULL,
    "product_name" TEXT NOT NULL,
    "category" TEXT,
    "description" TEXT,
    "packet_size" DECIMAL(18,4) NOT NULL,
    "packet_size_unit_id" UUID NOT NULL,
    "selling_price" DECIMAL(14,2),
    "status" "ProductStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recipe_versions" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "version_number" INTEGER NOT NULL,
    "preparation_instructions" TEXT,
    "mixing_instructions" TEXT,
    "packaging_instructions" TEXT,
    "yield_per_packet" DECIMAL(18,4),
    "yield_unit_id" UUID,
    "effective_from" TIMESTAMPTZ(3),
    "status" "RecipeStatus" NOT NULL DEFAULT 'DRAFT',
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "recipe_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recipe_ingredients" (
    "id" UUID NOT NULL,
    "recipe_version_id" UUID NOT NULL,
    "raw_material_id" UUID NOT NULL,
    "quantity_per_packet" DECIMAL(18,4) NOT NULL,
    "unit_id" UUID NOT NULL,
    "quantity_per_packet_base" DECIMAL(18,4) NOT NULL,
    "preparation_notes" TEXT,
    "sequence" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "recipe_ingredients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "production_plans" (
    "id" UUID NOT NULL,
    "plan_number" TEXT NOT NULL,
    "production_date" DATE NOT NULL,
    "title" TEXT,
    "notes" TEXT,
    "status" "PlanStatus" NOT NULL DEFAULT 'DRAFT',
    "shortage_override_reason" TEXT,
    "idempotency_key" TEXT,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "production_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "production_orders" (
    "id" UUID NOT NULL,
    "order_number" TEXT NOT NULL,
    "production_plan_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "recipe_version_id" UUID NOT NULL,
    "product_name_snapshot" TEXT NOT NULL,
    "packet_size_snapshot" DECIMAL(18,4) NOT NULL,
    "packet_unit_code_snapshot" TEXT NOT NULL,
    "target_packets" INTEGER NOT NULL,
    "overproduction_allowance" INTEGER NOT NULL DEFAULT 0,
    "completed_good_packets" INTEGER NOT NULL DEFAULT 0,
    "rejected_packets" INTEGER NOT NULL DEFAULT 0,
    "priority" "OrderPriority" NOT NULL DEFAULT 'NORMAL',
    "status" "OrderStatus" NOT NULL DEFAULT 'DRAFT',
    "instructions" TEXT,
    "shortfall_reason" TEXT,
    "cancel_reason" TEXT,
    "material_exception_reason" TEXT,
    "material_exception_by" UUID,
    "material_exception_at" TIMESTAMPTZ(3),
    "planned_start_at" TIMESTAMPTZ(3),
    "planned_end_at" TIMESTAMPTZ(3),
    "actual_start_at" TIMESTAMPTZ(3),
    "actual_completed_at" TIMESTAMPTZ(3),
    "created_by" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "production_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "production_order_ingredients" (
    "id" UUID NOT NULL,
    "production_order_id" UUID NOT NULL,
    "raw_material_id" UUID NOT NULL,
    "recipe_quantity_per_packet_base" DECIMAL(18,4) NOT NULL,
    "total_required_base" DECIMAL(18,4) NOT NULL,
    "material_name_snapshot" TEXT NOT NULL,
    "unit_code_snapshot" TEXT NOT NULL,
    "preparation_notes" TEXT,
    "sequence" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "production_order_ingredients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "production_assignments" (
    "id" UUID NOT NULL,
    "production_order_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "assigned_by" UUID NOT NULL,
    "assigned_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "production_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_issues" (
    "id" UUID NOT NULL,
    "issue_number" TEXT NOT NULL,
    "production_order_id" UUID NOT NULL,
    "issued_by" UUID NOT NULL,
    "issue_date" DATE NOT NULL,
    "status" "MaterialIssueStatus" NOT NULL DEFAULT 'DRAFT',
    "notes" TEXT,
    "posted_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "cancel_reason" TEXT,
    "idempotency_key" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "material_issues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_issue_items" (
    "id" UUID NOT NULL,
    "material_issue_id" UUID NOT NULL,
    "raw_material_id" UUID NOT NULL,
    "requested_quantity_base" DECIMAL(18,4) NOT NULL,
    "issued_quantity_base" DECIMAL(18,4) NOT NULL,
    "unit_id" UUID NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "material_issue_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "production_reports" (
    "id" UUID NOT NULL,
    "report_number" TEXT NOT NULL,
    "production_order_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "report_date" DATE NOT NULL,
    "good_packets_produced" INTEGER NOT NULL DEFAULT 0,
    "rejected_packets" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "status" "ReportStatus" NOT NULL DEFAULT 'DRAFT',
    "submitted_at" TIMESTAMPTZ(3),
    "reviewed_by" UUID,
    "reviewed_at" TIMESTAMPTZ(3),
    "review_notes" TEXT,
    "idempotency_key" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "production_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "production_report_materials" (
    "id" UUID NOT NULL,
    "production_report_id" UUID NOT NULL,
    "raw_material_id" UUID NOT NULL,
    "actual_consumed_base" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "returned_base" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "wasted_base" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "wastage_reason" TEXT,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "production_report_materials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "finished_goods_balances" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "available_packets" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "finished_goods_balances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "finished_goods_movements" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "movement_type" "FinishedGoodsMovementType" NOT NULL,
    "quantity_packets" INTEGER NOT NULL,
    "production_order_id" UUID,
    "production_report_id" UUID,
    "sales_handover_id" UUID,
    "reversal_of_id" UUID,
    "adjustment_reason" "AdjustmentReason",
    "reference_number" TEXT,
    "notes" TEXT,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "idempotency_key" TEXT NOT NULL,

    CONSTRAINT "finished_goods_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_handovers" (
    "id" UUID NOT NULL,
    "handover_number" TEXT NOT NULL,
    "handover_date" DATE NOT NULL,
    "handed_over_by" UUID NOT NULL,
    "received_by" TEXT NOT NULL,
    "notes" TEXT,
    "status" "HandoverStatus" NOT NULL DEFAULT 'DRAFT',
    "confirmed_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "cancel_reason" TEXT,
    "idempotency_key" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "sales_handovers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_handover_items" (
    "id" UUID NOT NULL,
    "sales_handover_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "quantity_packets" INTEGER NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "sales_handover_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "action" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT,
    "old_values" JSONB,
    "new_values" JSONB,
    "ip_address" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_counters" (
    "key" TEXT NOT NULL,
    "last_value" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_counters_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "app_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "business_name" TEXT NOT NULL DEFAULT 'Food Mix Manufacturing',
    "address" TEXT,
    "phone" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "app_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

-- CreateIndex
CREATE UNIQUE INDEX "users_employee_id_key" ON "users"("employee_id");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_token_hash_key" ON "sessions"("token_hash");

-- CreateIndex
CREATE INDEX "sessions_user_id_idx" ON "sessions"("user_id");

-- CreateIndex
CREATE INDEX "sessions_expires_at_idx" ON "sessions"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "employees_employee_code_key" ON "employees"("employee_code");

-- CreateIndex
CREATE INDEX "employees_status_idx" ON "employees"("status");

-- CreateIndex
CREATE INDEX "employees_full_name_idx" ON "employees"("full_name");

-- CreateIndex
CREATE UNIQUE INDEX "suppliers_supplier_name_key" ON "suppliers"("supplier_name");

-- CreateIndex
CREATE UNIQUE INDEX "measurement_units_name_key" ON "measurement_units"("name");

-- CreateIndex
CREATE UNIQUE INDEX "measurement_units_code_key" ON "measurement_units"("code");

-- CreateIndex
CREATE INDEX "measurement_units_dimension_idx" ON "measurement_units"("dimension");

-- CreateIndex
CREATE UNIQUE INDEX "raw_materials_material_code_key" ON "raw_materials"("material_code");

-- CreateIndex
CREATE UNIQUE INDEX "raw_materials_material_name_key" ON "raw_materials"("material_name");

-- CreateIndex
CREATE INDEX "raw_materials_category_idx" ON "raw_materials"("category");

-- CreateIndex
CREATE INDEX "raw_materials_is_active_idx" ON "raw_materials"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "purchases_purchase_number_key" ON "purchases"("purchase_number");

-- CreateIndex
CREATE UNIQUE INDEX "purchases_idempotency_key_key" ON "purchases"("idempotency_key");

-- CreateIndex
CREATE INDEX "purchases_supplier_id_idx" ON "purchases"("supplier_id");

-- CreateIndex
CREATE INDEX "purchases_purchase_date_idx" ON "purchases"("purchase_date");

-- CreateIndex
CREATE INDEX "purchases_status_idx" ON "purchases"("status");

-- CreateIndex
CREATE INDEX "purchase_items_purchase_id_idx" ON "purchase_items"("purchase_id");

-- CreateIndex
CREATE INDEX "purchase_items_raw_material_id_idx" ON "purchase_items"("raw_material_id");

-- CreateIndex
CREATE INDEX "material_stock_balances_raw_material_id_bucket_type_idx" ON "material_stock_balances"("raw_material_id", "bucket_type");

-- CreateIndex
CREATE INDEX "material_stock_balances_production_order_id_idx" ON "material_stock_balances"("production_order_id");

-- CreateIndex
CREATE UNIQUE INDEX "material_stock_movements_reversal_of_id_key" ON "material_stock_movements"("reversal_of_id");

-- CreateIndex
CREATE UNIQUE INDEX "material_stock_movements_idempotency_key_key" ON "material_stock_movements"("idempotency_key");

-- CreateIndex
CREATE INDEX "material_stock_movements_raw_material_id_created_at_idx" ON "material_stock_movements"("raw_material_id", "created_at");

-- CreateIndex
CREATE INDEX "material_stock_movements_movement_type_created_at_idx" ON "material_stock_movements"("movement_type", "created_at");

-- CreateIndex
CREATE INDEX "material_stock_movements_production_order_id_idx" ON "material_stock_movements"("production_order_id");

-- CreateIndex
CREATE INDEX "material_stock_movements_purchase_id_idx" ON "material_stock_movements"("purchase_id");

-- CreateIndex
CREATE INDEX "material_stock_movements_material_issue_id_idx" ON "material_stock_movements"("material_issue_id");

-- CreateIndex
CREATE INDEX "material_stock_movements_production_report_id_idx" ON "material_stock_movements"("production_report_id");

-- CreateIndex
CREATE INDEX "material_stock_movements_created_at_idx" ON "material_stock_movements"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "products_product_code_key" ON "products"("product_code");

-- CreateIndex
CREATE UNIQUE INDEX "products_product_name_key" ON "products"("product_name");

-- CreateIndex
CREATE INDEX "products_status_idx" ON "products"("status");

-- CreateIndex
CREATE INDEX "products_category_idx" ON "products"("category");

-- CreateIndex
CREATE INDEX "recipe_versions_status_idx" ON "recipe_versions"("status");

-- CreateIndex
CREATE UNIQUE INDEX "recipe_versions_product_id_version_number_key" ON "recipe_versions"("product_id", "version_number");

-- CreateIndex
CREATE INDEX "recipe_ingredients_raw_material_id_idx" ON "recipe_ingredients"("raw_material_id");

-- CreateIndex
CREATE UNIQUE INDEX "recipe_ingredients_recipe_version_id_raw_material_id_key" ON "recipe_ingredients"("recipe_version_id", "raw_material_id");

-- CreateIndex
CREATE UNIQUE INDEX "production_plans_plan_number_key" ON "production_plans"("plan_number");

-- CreateIndex
CREATE UNIQUE INDEX "production_plans_idempotency_key_key" ON "production_plans"("idempotency_key");

-- CreateIndex
CREATE INDEX "production_plans_production_date_idx" ON "production_plans"("production_date");

-- CreateIndex
CREATE INDEX "production_plans_status_idx" ON "production_plans"("status");

-- CreateIndex
CREATE UNIQUE INDEX "production_orders_order_number_key" ON "production_orders"("order_number");

-- CreateIndex
CREATE INDEX "production_orders_production_plan_id_idx" ON "production_orders"("production_plan_id");

-- CreateIndex
CREATE INDEX "production_orders_product_id_idx" ON "production_orders"("product_id");

-- CreateIndex
CREATE INDEX "production_orders_recipe_version_id_idx" ON "production_orders"("recipe_version_id");

-- CreateIndex
CREATE INDEX "production_orders_status_idx" ON "production_orders"("status");

-- CreateIndex
CREATE INDEX "production_orders_actual_completed_at_idx" ON "production_orders"("actual_completed_at");

-- CreateIndex
CREATE INDEX "production_order_ingredients_raw_material_id_idx" ON "production_order_ingredients"("raw_material_id");

-- CreateIndex
CREATE UNIQUE INDEX "production_order_ingredients_production_order_id_raw_materi_key" ON "production_order_ingredients"("production_order_id", "raw_material_id");

-- CreateIndex
CREATE INDEX "production_assignments_employee_id_is_active_idx" ON "production_assignments"("employee_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "production_assignments_production_order_id_employee_id_key" ON "production_assignments"("production_order_id", "employee_id");

-- CreateIndex
CREATE UNIQUE INDEX "material_issues_issue_number_key" ON "material_issues"("issue_number");

-- CreateIndex
CREATE UNIQUE INDEX "material_issues_idempotency_key_key" ON "material_issues"("idempotency_key");

-- CreateIndex
CREATE INDEX "material_issues_production_order_id_status_idx" ON "material_issues"("production_order_id", "status");

-- CreateIndex
CREATE INDEX "material_issues_issue_date_idx" ON "material_issues"("issue_date");

-- CreateIndex
CREATE INDEX "material_issue_items_raw_material_id_idx" ON "material_issue_items"("raw_material_id");

-- CreateIndex
CREATE UNIQUE INDEX "material_issue_items_material_issue_id_raw_material_id_key" ON "material_issue_items"("material_issue_id", "raw_material_id");

-- CreateIndex
CREATE UNIQUE INDEX "production_reports_report_number_key" ON "production_reports"("report_number");

-- CreateIndex
CREATE UNIQUE INDEX "production_reports_idempotency_key_key" ON "production_reports"("idempotency_key");

-- CreateIndex
CREATE INDEX "production_reports_production_order_id_status_idx" ON "production_reports"("production_order_id", "status");

-- CreateIndex
CREATE INDEX "production_reports_employee_id_report_date_idx" ON "production_reports"("employee_id", "report_date");

-- CreateIndex
CREATE INDEX "production_reports_report_date_status_idx" ON "production_reports"("report_date", "status");

-- CreateIndex
CREATE INDEX "production_report_materials_raw_material_id_idx" ON "production_report_materials"("raw_material_id");

-- CreateIndex
CREATE UNIQUE INDEX "production_report_materials_production_report_id_raw_materi_key" ON "production_report_materials"("production_report_id", "raw_material_id");

-- CreateIndex
CREATE UNIQUE INDEX "finished_goods_balances_product_id_key" ON "finished_goods_balances"("product_id");

-- CreateIndex
CREATE UNIQUE INDEX "finished_goods_movements_reversal_of_id_key" ON "finished_goods_movements"("reversal_of_id");

-- CreateIndex
CREATE UNIQUE INDEX "finished_goods_movements_idempotency_key_key" ON "finished_goods_movements"("idempotency_key");

-- CreateIndex
CREATE INDEX "finished_goods_movements_product_id_created_at_idx" ON "finished_goods_movements"("product_id", "created_at");

-- CreateIndex
CREATE INDEX "finished_goods_movements_movement_type_created_at_idx" ON "finished_goods_movements"("movement_type", "created_at");

-- CreateIndex
CREATE INDEX "finished_goods_movements_production_order_id_idx" ON "finished_goods_movements"("production_order_id");

-- CreateIndex
CREATE INDEX "finished_goods_movements_production_report_id_idx" ON "finished_goods_movements"("production_report_id");

-- CreateIndex
CREATE INDEX "finished_goods_movements_sales_handover_id_idx" ON "finished_goods_movements"("sales_handover_id");

-- CreateIndex
CREATE UNIQUE INDEX "sales_handovers_handover_number_key" ON "sales_handovers"("handover_number");

-- CreateIndex
CREATE UNIQUE INDEX "sales_handovers_idempotency_key_key" ON "sales_handovers"("idempotency_key");

-- CreateIndex
CREATE INDEX "sales_handovers_handover_date_idx" ON "sales_handovers"("handover_date");

-- CreateIndex
CREATE INDEX "sales_handovers_status_idx" ON "sales_handovers"("status");

-- CreateIndex
CREATE INDEX "sales_handover_items_product_id_idx" ON "sales_handover_items"("product_id");

-- CreateIndex
CREATE UNIQUE INDEX "sales_handover_items_sales_handover_id_product_id_key" ON "sales_handover_items"("sales_handover_id", "product_id");

-- CreateIndex
CREATE INDEX "audit_logs_entity_type_entity_id_idx" ON "audit_logs"("entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "audit_logs_user_id_created_at_idx" ON "audit_logs"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "raw_materials" ADD CONSTRAINT "raw_materials_base_unit_id_fkey" FOREIGN KEY ("base_unit_id") REFERENCES "measurement_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "raw_materials" ADD CONSTRAINT "raw_materials_default_purchase_unit_id_fkey" FOREIGN KEY ("default_purchase_unit_id") REFERENCES "measurement_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_items" ADD CONSTRAINT "purchase_items_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "purchases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_items" ADD CONSTRAINT "purchase_items_raw_material_id_fkey" FOREIGN KEY ("raw_material_id") REFERENCES "raw_materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_items" ADD CONSTRAINT "purchase_items_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "measurement_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_stock_balances" ADD CONSTRAINT "material_stock_balances_raw_material_id_fkey" FOREIGN KEY ("raw_material_id") REFERENCES "raw_materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_stock_balances" ADD CONSTRAINT "material_stock_balances_production_order_id_fkey" FOREIGN KEY ("production_order_id") REFERENCES "production_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_stock_movements" ADD CONSTRAINT "material_stock_movements_raw_material_id_fkey" FOREIGN KEY ("raw_material_id") REFERENCES "raw_materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_stock_movements" ADD CONSTRAINT "material_stock_movements_production_order_id_fkey" FOREIGN KEY ("production_order_id") REFERENCES "production_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_stock_movements" ADD CONSTRAINT "material_stock_movements_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "purchases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_stock_movements" ADD CONSTRAINT "material_stock_movements_material_issue_id_fkey" FOREIGN KEY ("material_issue_id") REFERENCES "material_issues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_stock_movements" ADD CONSTRAINT "material_stock_movements_production_report_id_fkey" FOREIGN KEY ("production_report_id") REFERENCES "production_reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_stock_movements" ADD CONSTRAINT "material_stock_movements_reversal_of_id_fkey" FOREIGN KEY ("reversal_of_id") REFERENCES "material_stock_movements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_stock_movements" ADD CONSTRAINT "material_stock_movements_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_packet_size_unit_id_fkey" FOREIGN KEY ("packet_size_unit_id") REFERENCES "measurement_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_versions" ADD CONSTRAINT "recipe_versions_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_versions" ADD CONSTRAINT "recipe_versions_yield_unit_id_fkey" FOREIGN KEY ("yield_unit_id") REFERENCES "measurement_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_versions" ADD CONSTRAINT "recipe_versions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_ingredients" ADD CONSTRAINT "recipe_ingredients_recipe_version_id_fkey" FOREIGN KEY ("recipe_version_id") REFERENCES "recipe_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_ingredients" ADD CONSTRAINT "recipe_ingredients_raw_material_id_fkey" FOREIGN KEY ("raw_material_id") REFERENCES "raw_materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_ingredients" ADD CONSTRAINT "recipe_ingredients_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "measurement_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_plans" ADD CONSTRAINT "production_plans_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_orders" ADD CONSTRAINT "production_orders_production_plan_id_fkey" FOREIGN KEY ("production_plan_id") REFERENCES "production_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_orders" ADD CONSTRAINT "production_orders_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_orders" ADD CONSTRAINT "production_orders_recipe_version_id_fkey" FOREIGN KEY ("recipe_version_id") REFERENCES "recipe_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_orders" ADD CONSTRAINT "production_orders_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_orders" ADD CONSTRAINT "production_orders_material_exception_by_fkey" FOREIGN KEY ("material_exception_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_order_ingredients" ADD CONSTRAINT "production_order_ingredients_production_order_id_fkey" FOREIGN KEY ("production_order_id") REFERENCES "production_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_order_ingredients" ADD CONSTRAINT "production_order_ingredients_raw_material_id_fkey" FOREIGN KEY ("raw_material_id") REFERENCES "raw_materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_assignments" ADD CONSTRAINT "production_assignments_production_order_id_fkey" FOREIGN KEY ("production_order_id") REFERENCES "production_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_assignments" ADD CONSTRAINT "production_assignments_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_assignments" ADD CONSTRAINT "production_assignments_assigned_by_fkey" FOREIGN KEY ("assigned_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_issues" ADD CONSTRAINT "material_issues_production_order_id_fkey" FOREIGN KEY ("production_order_id") REFERENCES "production_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_issues" ADD CONSTRAINT "material_issues_issued_by_fkey" FOREIGN KEY ("issued_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_issue_items" ADD CONSTRAINT "material_issue_items_material_issue_id_fkey" FOREIGN KEY ("material_issue_id") REFERENCES "material_issues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_issue_items" ADD CONSTRAINT "material_issue_items_raw_material_id_fkey" FOREIGN KEY ("raw_material_id") REFERENCES "raw_materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_issue_items" ADD CONSTRAINT "material_issue_items_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "measurement_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_reports" ADD CONSTRAINT "production_reports_production_order_id_fkey" FOREIGN KEY ("production_order_id") REFERENCES "production_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_reports" ADD CONSTRAINT "production_reports_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_reports" ADD CONSTRAINT "production_reports_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_report_materials" ADD CONSTRAINT "production_report_materials_production_report_id_fkey" FOREIGN KEY ("production_report_id") REFERENCES "production_reports"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_report_materials" ADD CONSTRAINT "production_report_materials_raw_material_id_fkey" FOREIGN KEY ("raw_material_id") REFERENCES "raw_materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finished_goods_balances" ADD CONSTRAINT "finished_goods_balances_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finished_goods_movements" ADD CONSTRAINT "finished_goods_movements_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finished_goods_movements" ADD CONSTRAINT "finished_goods_movements_production_order_id_fkey" FOREIGN KEY ("production_order_id") REFERENCES "production_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finished_goods_movements" ADD CONSTRAINT "finished_goods_movements_production_report_id_fkey" FOREIGN KEY ("production_report_id") REFERENCES "production_reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finished_goods_movements" ADD CONSTRAINT "finished_goods_movements_sales_handover_id_fkey" FOREIGN KEY ("sales_handover_id") REFERENCES "sales_handovers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finished_goods_movements" ADD CONSTRAINT "finished_goods_movements_reversal_of_id_fkey" FOREIGN KEY ("reversal_of_id") REFERENCES "finished_goods_movements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finished_goods_movements" ADD CONSTRAINT "finished_goods_movements_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_handovers" ADD CONSTRAINT "sales_handovers_handed_over_by_fkey" FOREIGN KEY ("handed_over_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_handover_items" ADD CONSTRAINT "sales_handover_items_sales_handover_id_fkey" FOREIGN KEY ("sales_handover_id") REFERENCES "sales_handovers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_handover_items" ADD CONSTRAINT "sales_handover_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

