-- Rules that must hold even if application code has a bug.

-- One STORE balance per material, one PRODUCTION balance per material and order.
CREATE UNIQUE INDEX material_stock_balances_store_key
  ON material_stock_balances (raw_material_id) WHERE bucket_type = 'STORE';
CREATE UNIQUE INDEX material_stock_balances_production_key
  ON material_stock_balances (raw_material_id, production_order_id) WHERE bucket_type = 'PRODUCTION';
ALTER TABLE material_stock_balances
  ADD CONSTRAINT material_stock_balances_not_negative CHECK (quantity_base >= 0),
  ADD CONSTRAINT material_stock_balances_scope CHECK ((bucket_type = 'PRODUCTION') = (production_order_id IS NOT NULL));

ALTER TABLE material_stock_movements
  ADD CONSTRAINT material_stock_movements_positive CHECK (quantity_base > 0),
  ADD CONSTRAINT material_stock_movements_direction CHECK (from_bucket IS NOT NULL OR to_bucket IS NOT NULL),
  ADD CONSTRAINT material_stock_movements_reversal CHECK ((movement_type = 'REVERSAL') = (reversal_of_id IS NOT NULL)),
  ADD CONSTRAINT material_stock_movements_order CHECK (
    (from_bucket IS DISTINCT FROM 'PRODUCTION' AND to_bucket IS DISTINCT FROM 'PRODUCTION') OR production_order_id IS NOT NULL
  );

ALTER TABLE finished_goods_balances
  ADD CONSTRAINT finished_goods_balances_not_negative CHECK (available_packets >= 0);
ALTER TABLE finished_goods_movements
  ADD CONSTRAINT finished_goods_movements_sign CHECK (
    CASE movement_type
      WHEN 'PRODUCTION_RECEIPT' THEN quantity_packets > 0
      WHEN 'ADJUSTMENT_IN' THEN quantity_packets > 0
      WHEN 'SALES_HANDOVER' THEN quantity_packets < 0
      WHEN 'ADJUSTMENT_OUT' THEN quantity_packets < 0
      ELSE quantity_packets <> 0
    END
  ),
  ADD CONSTRAINT finished_goods_movements_reversal CHECK ((movement_type = 'REVERSAL') = (reversal_of_id IS NOT NULL));

-- At most one active recipe per product.
CREATE UNIQUE INDEX recipe_versions_one_active_key ON recipe_versions (product_id) WHERE status = 'ACTIVE';

-- Quantities and amounts.
ALTER TABLE measurement_units ADD CONSTRAINT measurement_units_factor CHECK (conversion_factor_to_base > 0);
ALTER TABLE raw_materials ADD CONSTRAINT raw_materials_minimum CHECK (minimum_stock_base >= 0);
ALTER TABLE purchases ADD CONSTRAINT purchases_total CHECK (total_amount >= 0);
ALTER TABLE purchase_items ADD CONSTRAINT purchase_items_values
  CHECK (quantity > 0 AND quantity_base > 0 AND total_price >= 0 AND (unit_price IS NULL OR unit_price >= 0));
ALTER TABLE products ADD CONSTRAINT products_values
  CHECK (packet_size > 0 AND (selling_price IS NULL OR selling_price >= 0));
ALTER TABLE recipe_ingredients ADD CONSTRAINT recipe_ingredients_values
  CHECK (quantity_per_packet > 0 AND quantity_per_packet_base > 0);
ALTER TABLE production_orders ADD CONSTRAINT production_orders_packets CHECK (
  target_packets > 0 AND overproduction_allowance >= 0 AND completed_good_packets >= 0 AND rejected_packets >= 0
  AND completed_good_packets + rejected_packets <= target_packets + overproduction_allowance
);
ALTER TABLE production_order_ingredients ADD CONSTRAINT production_order_ingredients_values
  CHECK (recipe_quantity_per_packet_base > 0 AND total_required_base > 0);
ALTER TABLE material_issue_items ADD CONSTRAINT material_issue_items_values
  CHECK (issued_quantity_base > 0 AND requested_quantity_base >= 0);
ALTER TABLE production_reports ADD CONSTRAINT production_reports_packets
  CHECK (good_packets_produced >= 0 AND rejected_packets >= 0);
ALTER TABLE production_report_materials ADD CONSTRAINT production_report_materials_values
  CHECK (actual_consumed_base >= 0 AND returned_base >= 0 AND wasted_base >= 0);
ALTER TABLE sales_handover_items ADD CONSTRAINT sales_handover_items_packets CHECK (quantity_packets > 0);
ALTER TABLE users ADD CONSTRAINT users_employee_role CHECK ((role = 'EMPLOYEE') = (employee_id IS NOT NULL));
ALTER TABLE app_settings ADD CONSTRAINT app_settings_single_row CHECK (id = 1);

-- Ledgers and the audit log are append-only. Corrections are new REVERSAL rows.
CREATE FUNCTION forbid_history_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only: % is not allowed', TG_TABLE_NAME, TG_OP;
END;
$$;
CREATE TRIGGER material_stock_movements_append_only BEFORE UPDATE OR DELETE ON material_stock_movements
  FOR EACH ROW EXECUTE FUNCTION forbid_history_change();
CREATE TRIGGER finished_goods_movements_append_only BEFORE UPDATE OR DELETE ON finished_goods_movements
  FOR EACH ROW EXECUTE FUNCTION forbid_history_change();
CREATE TRIGGER audit_logs_append_only BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION forbid_history_change();

-- Activated recipes are frozen; only drafts may be edited.
CREATE FUNCTION forbid_frozen_recipe_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  current_status "RecipeStatus";
BEGIN
  SELECT status INTO current_status FROM recipe_versions
    WHERE id = CASE WHEN TG_OP = 'INSERT' THEN NEW.recipe_version_id ELSE OLD.recipe_version_id END;
  IF current_status IS NOT NULL AND current_status <> 'DRAFT' THEN
    RAISE EXCEPTION 'Ingredients of an activated recipe cannot be changed';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
CREATE TRIGGER recipe_ingredients_frozen BEFORE INSERT OR UPDATE OR DELETE ON recipe_ingredients
  FOR EACH ROW EXECUTE FUNCTION forbid_frozen_recipe_change();
