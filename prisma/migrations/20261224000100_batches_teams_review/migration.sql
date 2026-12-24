-- 1. Finished packets wait for approval before they can be sold.
-- 2. Raw material is kept by purchase batch.
-- 3. Orders can be given to teams.
-- 4. A rejected report is linked to the report that corrects it.

-- All or nothing: a failure halfway must not leave stock half converted.
BEGIN;

-- CreateEnum
CREATE TYPE "PacketBucket" AS ENUM ('HELD', 'AVAILABLE');

-- AlterTable
ALTER TABLE "purchase_items" ADD COLUMN     "expiry_date" DATE,
ADD COLUMN     "supplier_batch_number" TEXT;

-- AlterTable
ALTER TABLE "material_stock_movements" ADD COLUMN     "batch_id" UUID;

-- AlterTable
ALTER TABLE "production_assignments" ADD COLUMN     "is_direct" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "material_issue_items" ADD COLUMN     "batch_id" UUID;

-- AlterTable
ALTER TABLE "production_reports" ADD COLUMN     "replaces_report_id" UUID;

-- AlterTable
ALTER TABLE "finished_goods_balances" ADD COLUMN     "held_packets" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "finished_goods_movements" ADD COLUMN     "bucket" "PacketBucket" NOT NULL DEFAULT 'AVAILABLE';

-- CreateTable
CREATE TABLE "production_teams" (
    "id" UUID NOT NULL,
    "team_name" TEXT NOT NULL,
    "notes" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "production_teams_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "production_team_members" (
    "team_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "production_team_members_pkey" PRIMARY KEY ("team_id","employee_id")
);

-- CreateTable
CREATE TABLE "material_batches" (
    "id" UUID NOT NULL,
    "batch_number" TEXT NOT NULL,
    "raw_material_id" UUID NOT NULL,
    "purchase_item_id" UUID,
    "supplier_batch_number" TEXT,
    "received_date" DATE NOT NULL,
    "expiry_date" DATE,
    "received_quantity_base" DECIMAL(18,4) NOT NULL,
    "total_price" DECIMAL(14,2),
    "notes" TEXT,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "material_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_batch_balances" (
    "id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "raw_material_id" UUID NOT NULL,
    "bucket_type" "StockBucket" NOT NULL,
    "production_order_id" UUID,
    "quantity_base" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "material_batch_balances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "production_order_teams" (
    "production_order_id" UUID NOT NULL,
    "team_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "production_order_teams_pkey" PRIMARY KEY ("production_order_id","team_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "production_teams_team_name_key" ON "production_teams"("team_name");

-- CreateIndex
CREATE INDEX "production_team_members_employee_id_idx" ON "production_team_members"("employee_id");

-- CreateIndex
CREATE UNIQUE INDEX "material_batches_batch_number_key" ON "material_batches"("batch_number");

-- CreateIndex
CREATE UNIQUE INDEX "material_batches_purchase_item_id_key" ON "material_batches"("purchase_item_id");

-- CreateIndex
CREATE INDEX "material_batches_raw_material_id_expiry_date_idx" ON "material_batches"("raw_material_id", "expiry_date");

-- CreateIndex
CREATE INDEX "material_batches_expiry_date_idx" ON "material_batches"("expiry_date");

-- CreateIndex
CREATE UNIQUE INDEX "material_batches_id_raw_material_id_key" ON "material_batches"("id", "raw_material_id");

-- CreateIndex
CREATE INDEX "material_batch_balances_raw_material_id_bucket_type_idx" ON "material_batch_balances"("raw_material_id", "bucket_type");

-- CreateIndex
CREATE INDEX "material_batch_balances_production_order_id_idx" ON "material_batch_balances"("production_order_id");

-- CreateIndex
CREATE INDEX "production_order_teams_team_id_idx" ON "production_order_teams"("team_id");

-- CreateIndex
CREATE INDEX "material_stock_movements_batch_id_idx" ON "material_stock_movements"("batch_id");

-- CreateIndex
CREATE INDEX "material_issue_items_batch_id_idx" ON "material_issue_items"("batch_id");

-- CreateIndex
CREATE UNIQUE INDEX "production_reports_replaces_report_id_key" ON "production_reports"("replaces_report_id");

-- ─────────────── Existing stock ───────────────

-- Before this migration stock was not separated by delivery, so everything a material
-- ever moved becomes one batch. Its price and expiry date can be added by the owner.
WITH firsts AS (
  SELECT DISTINCT ON (raw_material_id) raw_material_id, created_by, created_at
  FROM material_stock_movements ORDER BY raw_material_id, created_at, id
), received AS (
  SELECT raw_material_id, SUM(CASE WHEN from_bucket IS NULL THEN quantity_base ELSE -quantity_base END) AS quantity
  FROM material_stock_movements m
  WHERE (from_bucket IS NULL AND movement_type <> 'REVERSAL')
     OR (movement_type = 'REVERSAL' AND to_bucket IS NULL
         AND EXISTS (SELECT 1 FROM material_stock_movements o WHERE o.id = m.reversal_of_id AND o.from_bucket IS NULL))
  GROUP BY raw_material_id
)
INSERT INTO material_batches (id, batch_number, raw_material_id, received_date, received_quantity_base, notes, created_by, updated_at)
SELECT gen_random_uuid(),
       'BAT-' || to_char(now(), 'YYYY') || '-' || lpad((ROW_NUMBER() OVER (ORDER BY f.created_at, f.raw_material_id))::text, 4, '0'),
       f.raw_material_id, f.created_at::date, COALESCE(r.quantity, 0), 'Stock from before batches were recorded', f.created_by, now()
FROM firsts f LEFT JOIN received r ON r.raw_material_id = f.raw_material_id;

INSERT INTO document_counters (key, last_value, updated_at)
SELECT 'BAT-' || to_char(now(), 'YYYY'), COUNT(*)::int, now() FROM material_batches HAVING COUNT(*) > 0;

INSERT INTO material_batch_balances (id, batch_id, raw_material_id, bucket_type, production_order_id, quantity_base)
SELECT gen_random_uuid(), b.id, s.raw_material_id, s.bucket_type, s.production_order_id, s.quantity_base
FROM material_stock_balances s JOIN material_batches b ON b.raw_material_id = s.raw_material_id
WHERE s.quantity_base > 0;

-- The only time ledger rows are touched: they get the batch they always belonged to.
ALTER TABLE material_stock_movements DISABLE TRIGGER material_stock_movements_append_only;
UPDATE material_stock_movements m SET batch_id = b.id FROM material_batches b WHERE b.raw_material_id = m.raw_material_id;
ALTER TABLE material_stock_movements ENABLE TRIGGER material_stock_movements_append_only;
ALTER TABLE material_stock_movements ALTER COLUMN batch_id SET NOT NULL;

-- Packets of reports that still wait for approval move to HELD, where the product still has them all.
CREATE TEMPORARY TABLE waiting_receipts ON COMMIT DROP AS
SELECT m.id, m.product_id, m.quantity_packets FROM finished_goods_movements m
JOIN production_reports r ON r.id = m.production_report_id AND r.status = 'SUBMITTED'
WHERE m.movement_type = 'PRODUCTION_RECEIPT' AND NOT EXISTS (SELECT 1 FROM finished_goods_movements x WHERE x.reversal_of_id = m.id);
DELETE FROM waiting_receipts w USING finished_goods_balances b
WHERE b.product_id = w.product_id
  AND b.available_packets < (SELECT SUM(quantity_packets) FROM waiting_receipts s WHERE s.product_id = w.product_id);
ALTER TABLE finished_goods_movements DISABLE TRIGGER finished_goods_movements_append_only;
UPDATE finished_goods_movements m SET bucket = 'HELD' FROM waiting_receipts w WHERE w.id = m.id;
ALTER TABLE finished_goods_movements ENABLE TRIGGER finished_goods_movements_append_only;
UPDATE finished_goods_balances b SET available_packets = b.available_packets - w.packets, held_packets = w.packets, updated_at = now()
FROM (SELECT product_id, SUM(quantity_packets)::int AS packets FROM waiting_receipts GROUP BY product_id) w WHERE w.product_id = b.product_id;

-- ─────────────── References ───────────────

-- AddForeignKey
ALTER TABLE "production_team_members" ADD CONSTRAINT "production_team_members_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "production_teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_team_members" ADD CONSTRAINT "production_team_members_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_batches" ADD CONSTRAINT "material_batches_raw_material_id_fkey" FOREIGN KEY ("raw_material_id") REFERENCES "raw_materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_batches" ADD CONSTRAINT "material_batches_purchase_item_id_fkey" FOREIGN KEY ("purchase_item_id") REFERENCES "purchase_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_batches" ADD CONSTRAINT "material_batches_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_batch_balances" ADD CONSTRAINT "material_batch_balances_batch_id_raw_material_id_fkey" FOREIGN KEY ("batch_id", "raw_material_id") REFERENCES "material_batches"("id", "raw_material_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_batch_balances" ADD CONSTRAINT "material_batch_balances_raw_material_id_fkey" FOREIGN KEY ("raw_material_id") REFERENCES "raw_materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_batch_balances" ADD CONSTRAINT "material_batch_balances_production_order_id_fkey" FOREIGN KEY ("production_order_id") REFERENCES "production_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_stock_movements" ADD CONSTRAINT "material_stock_movements_batch_id_raw_material_id_fkey" FOREIGN KEY ("batch_id", "raw_material_id") REFERENCES "material_batches"("id", "raw_material_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_order_teams" ADD CONSTRAINT "production_order_teams_production_order_id_fkey" FOREIGN KEY ("production_order_id") REFERENCES "production_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_order_teams" ADD CONSTRAINT "production_order_teams_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "production_teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_issue_items" ADD CONSTRAINT "material_issue_items_batch_id_raw_material_id_fkey" FOREIGN KEY ("batch_id", "raw_material_id") REFERENCES "material_batches"("id", "raw_material_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_reports" ADD CONSTRAINT "production_reports_replaces_report_id_fkey" FOREIGN KEY ("replaces_report_id") REFERENCES "production_reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ─────────────── Rules that must hold even if application code has a bug ───────────────

CREATE UNIQUE INDEX material_batch_balances_store_key
  ON material_batch_balances (batch_id) WHERE bucket_type = 'STORE';
CREATE UNIQUE INDEX material_batch_balances_production_key
  ON material_batch_balances (batch_id, production_order_id) WHERE bucket_type = 'PRODUCTION';
ALTER TABLE material_batch_balances
  ADD CONSTRAINT material_batch_balances_not_negative CHECK (quantity_base >= 0),
  ADD CONSTRAINT material_batch_balances_scope CHECK ((bucket_type = 'PRODUCTION') = (production_order_id IS NOT NULL));
ALTER TABLE material_batches
  ADD CONSTRAINT material_batches_values CHECK (received_quantity_base >= 0 AND (total_price IS NULL OR total_price >= 0));

ALTER TABLE finished_goods_balances ADD CONSTRAINT finished_goods_balances_held CHECK (held_packets >= 0);
ALTER TABLE finished_goods_movements DROP CONSTRAINT finished_goods_movements_sign;
ALTER TABLE finished_goods_movements ADD CONSTRAINT finished_goods_movements_sign CHECK (
  CASE movement_type
    WHEN 'PRODUCTION_RECEIPT' THEN quantity_packets > 0
    WHEN 'RELEASE' THEN quantity_packets <> 0 AND (bucket = 'HELD') = (quantity_packets < 0)
    WHEN 'ADJUSTMENT_IN' THEN quantity_packets > 0 AND bucket = 'AVAILABLE'
    WHEN 'SALES_HANDOVER' THEN quantity_packets < 0 AND bucket = 'AVAILABLE'
    WHEN 'ADJUSTMENT_OUT' THEN quantity_packets < 0 AND bucket = 'AVAILABLE'
    ELSE quantity_packets <> 0
  END
);
ALTER TABLE production_reports ADD CONSTRAINT production_reports_not_own_correction CHECK (replaces_report_id <> id);

COMMIT;
