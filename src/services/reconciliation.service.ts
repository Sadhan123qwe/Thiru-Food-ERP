import type { Db } from "@/lib/db";

export interface Discrepancy {
  kind: "STORE" | "PRODUCTION" | "BATCH_STORE" | "BATCH_PRODUCTION" | "FINISHED" | "FINISHED_HELD" | "UNACCOUNTED";
  item: string;
  balance: string;
  ledger: string;
}

/**
 * Compares stored balances with the sum of their ledger movements, per material, per batch
 * and per product, and finds closed orders that still hold material.
 */
export async function findDiscrepancies(client: Db): Promise<Discrepancy[]> {
  const materials = await client.$queryRaw<Discrepancy[]>`
    WITH effects AS (
      SELECT raw_material_id, to_bucket AS bucket,
             CASE WHEN to_bucket = 'PRODUCTION' THEN production_order_id END AS order_id, quantity_base AS amount
      FROM material_stock_movements WHERE to_bucket IS NOT NULL
      UNION ALL
      SELECT raw_material_id, from_bucket,
             CASE WHEN from_bucket = 'PRODUCTION' THEN production_order_id END, -quantity_base
      FROM material_stock_movements WHERE from_bucket IS NOT NULL
    ), ledger AS (
      SELECT raw_material_id, bucket, order_id, SUM(amount) AS total FROM effects GROUP BY 1, 2, 3
    )
    SELECT COALESCE(b.bucket_type, l.bucket)::text AS kind,
           m.material_name || COALESCE(' / ' || o.order_number, '') AS item,
           COALESCE(b.quantity_base, 0)::text AS balance, COALESCE(l.total, 0)::text AS ledger
    FROM material_stock_balances b
    FULL JOIN ledger l ON l.raw_material_id = b.raw_material_id AND l.bucket = b.bucket_type
      AND l.order_id IS NOT DISTINCT FROM b.production_order_id
    JOIN raw_materials m ON m.id = COALESCE(b.raw_material_id, l.raw_material_id)
    LEFT JOIN production_orders o ON o.id = COALESCE(b.production_order_id, l.order_id)
    WHERE COALESCE(b.quantity_base, 0) <> COALESCE(l.total, 0)`;
  const batches = await client.$queryRaw<Discrepancy[]>`
    WITH effects AS (
      SELECT batch_id, to_bucket AS bucket,
             CASE WHEN to_bucket = 'PRODUCTION' THEN production_order_id END AS order_id, quantity_base AS amount
      FROM material_stock_movements WHERE to_bucket IS NOT NULL
      UNION ALL
      SELECT batch_id, from_bucket,
             CASE WHEN from_bucket = 'PRODUCTION' THEN production_order_id END, -quantity_base
      FROM material_stock_movements WHERE from_bucket IS NOT NULL
    ), ledger AS (
      SELECT batch_id, bucket, order_id, SUM(amount) AS total FROM effects GROUP BY 1, 2, 3
    )
    SELECT 'BATCH_' || COALESCE(b.bucket_type, l.bucket)::text AS kind,
           m.material_name || ' / ' || t.batch_number || COALESCE(' / ' || o.order_number, '') AS item,
           COALESCE(b.quantity_base, 0)::text AS balance, COALESCE(l.total, 0)::text AS ledger
    FROM material_batch_balances b
    FULL JOIN ledger l ON l.batch_id = b.batch_id AND l.bucket = b.bucket_type
      AND l.order_id IS NOT DISTINCT FROM b.production_order_id
    JOIN material_batches t ON t.id = COALESCE(b.batch_id, l.batch_id)
    JOIN raw_materials m ON m.id = t.raw_material_id
    LEFT JOIN production_orders o ON o.id = COALESCE(b.production_order_id, l.order_id)
    WHERE COALESCE(b.quantity_base, 0) <> COALESCE(l.total, 0)`;
  const finished = await client.$queryRaw<Discrepancy[]>`
    WITH ledger AS (
      SELECT product_id, bucket, SUM(quantity_packets) AS total FROM finished_goods_movements GROUP BY 1, 2
    ), balances AS (
      SELECT product_id, 'AVAILABLE'::"PacketBucket" AS bucket, available_packets AS packets FROM finished_goods_balances
      UNION ALL
      SELECT product_id, 'HELD', held_packets FROM finished_goods_balances
    )
    SELECT CASE COALESCE(b.bucket, l.bucket) WHEN 'HELD' THEN 'FINISHED_HELD' ELSE 'FINISHED' END AS kind, p.product_name AS item,
           COALESCE(b.packets, 0)::text AS balance, COALESCE(l.total, 0)::text AS ledger
    FROM balances b
    FULL JOIN ledger l ON l.product_id = b.product_id AND l.bucket = b.bucket
    JOIN products p ON p.id = COALESCE(b.product_id, l.product_id)
    WHERE COALESCE(b.packets, 0) <> COALESCE(l.total, 0)`;
  const unaccounted = await client.$queryRaw<Discrepancy[]>`
    SELECT 'UNACCOUNTED' AS kind, m.material_name || ' / ' || o.order_number AS item, b.quantity_base::text AS balance, '0' AS ledger
    FROM material_stock_balances b
    JOIN production_orders o ON o.id = b.production_order_id
    JOIN raw_materials m ON m.id = b.raw_material_id
    WHERE b.quantity_base > 0 AND o.status IN ('COMPLETED', 'CANCELLED')`;
  return [...materials, ...batches, ...finished, ...unaccounted];
}
