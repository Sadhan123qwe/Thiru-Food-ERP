import { Prisma } from "@/generated/prisma/client";
import { EXPIRY_NOTICE_DAYS } from "@/domain/batches";
import { addDays, dayRange, parseDate, today } from "@/lib/dates";
import { env } from "@/lib/env";

export type ColumnType = "text" | "date" | "count" | "quantity" | "money" | "percent";
export interface Column {
  key: string;
  label: string;
  type: ColumnType;
  /** Show the sum of all matching rows, not just the visible page. */
  total?: boolean;
}
export type FilterName = "dates" | "productId" | "employeeId" | "materialId" | "status";
export interface ReportFilters {
  from?: string;
  to?: string;
  productId?: string;
  employeeId?: string;
  materialId?: string;
  status?: string;
}
interface Definition {
  title: string;
  description: string;
  filters: FilterName[];
  statuses?: readonly string[];
  columns: Column[];
  /** Fixed text, never user input. */
  orderBy: string;
  sql: (filters: ReportFilters) => Prisma.Sql;
}

const col = (key: string, label: string, type: ColumnType = "text", total = false): Column => ({ key, label, type, total });
const and = (conditions: (Prisma.Sql | undefined | false | "")[]) =>
  Prisma.join([Prisma.sql`TRUE`, ...conditions.filter((c): c is Prisma.Sql => Boolean(c))], " AND ");

/** For DATE columns such as the production date. Column names are fixed text. */
const dateBetween = (column: string, f: ReportFilters) => [
  f.from && Prisma.sql`${Prisma.raw(column)} >= ${parseDate(f.from)}::date`,
  f.to && Prisma.sql`${Prisma.raw(column)} <= ${parseDate(f.to)}::date`,
];
/** For timestamps, cut at midnight in the business's time zone. */
const createdBetween = (alias: string, f: ReportFilters) => [
  f.from && Prisma.sql`${Prisma.raw(alias)}.created_at >= ${dayRange(f.from).gte}`,
  f.to && Prisma.sql`${Prisma.raw(alias)}.created_at < ${dayRange(f.to).lt}`,
];
const localDate = (column: string) => Prisma.sql`(${Prisma.raw(column)} AT TIME ZONE ${env().BUSINESS_TIMEZONE})::date`;
const MATERIAL_NOT_REVERSED = Prisma.sql`NOT EXISTS (SELECT 1 FROM material_stock_movements r WHERE r.reversal_of_id = m.id)`;
const COUNTED_REPORT = Prisma.sql`r.status IN ('SUBMITTED', 'APPROVED')`;

/** One row per wasted or returned quantity. */
const materialMovements = (type: "WASTAGE" | "RETURN_FROM_PRODUCTION") => (f: ReportFilters) => Prisma.sql`
  SELECT ${localDate("m.created_at")} AS date, o.order_number AS "orderNumber", o.product_name_snapshot AS product,
         rm.material_name AS material, m.quantity_base::text AS quantity, u.code AS unit,
         COALESCE(e.full_name, us.name) AS person, m.notes AS reason, m.created_at AS sort
  FROM material_stock_movements m
  JOIN raw_materials rm ON rm.id = m.raw_material_id
  JOIN measurement_units u ON u.id = rm.base_unit_id
  JOIN production_orders o ON o.id = m.production_order_id
  JOIN users us ON us.id = m.created_by
  LEFT JOIN production_reports r ON r.id = m.production_report_id
  LEFT JOIN employees e ON e.id = r.employee_id
  WHERE ${and([
    Prisma.sql`m.movement_type = ${type}::"MaterialMovementType"`, MATERIAL_NOT_REVERSED, ...createdBetween("m", f),
    f.materialId && Prisma.sql`m.raw_material_id = ${f.materialId}::uuid`,
    f.productId && Prisma.sql`o.product_id = ${f.productId}::uuid`,
    f.employeeId && Prisma.sql`r.employee_id = ${f.employeeId}::uuid`,
  ])}`;
const movementColumns = (reasonLabel: string) => [
  col("date", "Date", "date"), col("orderNumber", "Order"), col("product", "Product"), col("material", "Material"),
  col("quantity", "Quantity", "quantity"), col("person", "Recorded by"), col("reason", reasonLabel),
];

const ORDER_STATUSES = ["PLANNED", "MATERIALS_ISSUED", "IN_PROGRESS", "PARTIALLY_COMPLETED", "COMPLETED", "CANCELLED"] as const;

export const REPORTS = {
  production: {
    title: "Daily production",
    description: "Target and output per production day and product.",
    filters: ["dates", "productId"],
    columns: [
      col("date", "Date", "date"), col("product", "Product"), col("orders", "Orders", "count", true), col("target", "Target", "count", true),
      col("good", "Good", "count", true), col("rejected", "Rejected", "count", true), col("remaining", "Remaining", "count", true),
    ],
    orderBy: "date DESC, product",
    sql: (f) => Prisma.sql`
      SELECT p.production_date AS date, pr.product_name AS product, COUNT(*)::int AS orders, SUM(o.target_packets)::int AS target,
             SUM(o.completed_good_packets)::int AS good, SUM(o.rejected_packets)::int AS rejected,
             SUM(CASE WHEN o.status = 'COMPLETED' THEN 0
                 ELSE GREATEST(o.target_packets - o.completed_good_packets - o.rejected_packets, 0) END)::int AS remaining
      FROM production_orders o JOIN production_plans p ON p.id = o.production_plan_id JOIN products pr ON pr.id = o.product_id
      WHERE ${and([
        Prisma.sql`o.status NOT IN ('DRAFT', 'CANCELLED')`, ...dateBetween("p.production_date", f),
        f.productId && Prisma.sql`o.product_id = ${f.productId}::uuid`,
      ])}
      GROUP BY p.production_date, pr.id, pr.product_name`,
  },
  "production-orders": {
    title: "Production order history",
    description: "Every order with its result and shortfall reason.",
    filters: ["dates", "productId", "employeeId", "status"],
    statuses: ORDER_STATUSES,
    columns: [
      col("date", "Date", "date"), col("orderNumber", "Order"), col("product", "Product"), col("employees", "Employees"),
      col("target", "Target", "count", true), col("good", "Good", "count", true), col("rejected", "Rejected", "count", true),
      col("status", "Status"), col("shortfall", "Shortfall reason"),
    ],
    orderBy: `date DESC, "orderNumber" DESC`,
    sql: (f) => Prisma.sql`
      SELECT p.production_date AS date, o.order_number AS "orderNumber", o.product_name_snapshot AS product,
             (SELECT string_agg(e.full_name, ', ' ORDER BY e.full_name) FROM production_assignments a
              JOIN employees e ON e.id = a.employee_id WHERE a.production_order_id = o.id AND a.is_active) AS employees,
             o.target_packets AS target, o.completed_good_packets AS good, o.rejected_packets AS rejected,
             o.status::text AS status, o.shortfall_reason AS shortfall
      FROM production_orders o JOIN production_plans p ON p.id = o.production_plan_id
      WHERE ${and([
        Prisma.sql`o.status <> 'DRAFT'`, ...dateBetween("p.production_date", f),
        f.productId && Prisma.sql`o.product_id = ${f.productId}::uuid`,
        f.status && Prisma.sql`o.status::text = ${f.status}`,
        f.employeeId && Prisma.sql`EXISTS (SELECT 1 FROM production_assignments a WHERE a.production_order_id = o.id AND a.employee_id = ${f.employeeId}::uuid AND a.is_active)`,
      ])}`,
  },
  "employee-production": {
    title: "Production by employee",
    description: "Packets reported by each employee. Rejected reports are not counted.",
    filters: ["dates", "employeeId", "productId"],
    columns: [
      col("employee", "Employee"), col("product", "Product"), col("reports", "Reports", "count", true),
      col("good", "Good", "count", true), col("rejected", "Rejected", "count", true), col("rejectRate", "Reject rate", "percent"),
    ],
    orderBy: "employee, product",
    sql: (f) => Prisma.sql`
      SELECT e.full_name AS employee, pr.product_name AS product, COUNT(*)::int AS reports,
             SUM(r.good_packets_produced)::int AS good, SUM(r.rejected_packets)::int AS rejected,
             ROUND(100.0 * SUM(r.rejected_packets) / NULLIF(SUM(r.good_packets_produced + r.rejected_packets), 0), 1)::text AS "rejectRate"
      FROM production_reports r JOIN employees e ON e.id = r.employee_id
      JOIN production_orders o ON o.id = r.production_order_id JOIN products pr ON pr.id = o.product_id
      WHERE ${and([
        COUNTED_REPORT, ...dateBetween("r.report_date", f),
        f.employeeId && Prisma.sql`r.employee_id = ${f.employeeId}::uuid`, f.productId && Prisma.sql`o.product_id = ${f.productId}::uuid`,
      ])}
      GROUP BY e.id, e.full_name, pr.id, pr.product_name`,
  },
  "product-production": {
    title: "Production by product",
    description: "Packets made per product. Rejected reports are not counted.",
    filters: ["dates", "productId"],
    columns: [
      col("product", "Product"), col("reports", "Reports", "count", true), col("good", "Good", "count", true),
      col("rejected", "Rejected", "count", true), col("rejectRate", "Reject rate", "percent"),
    ],
    orderBy: "product",
    sql: (f) => Prisma.sql`
      SELECT pr.product_name AS product, COUNT(*)::int AS reports, SUM(r.good_packets_produced)::int AS good,
             SUM(r.rejected_packets)::int AS rejected,
             ROUND(100.0 * SUM(r.rejected_packets) / NULLIF(SUM(r.good_packets_produced + r.rejected_packets), 0), 1)::text AS "rejectRate"
      FROM production_reports r JOIN production_orders o ON o.id = r.production_order_id JOIN products pr ON pr.id = o.product_id
      WHERE ${and([COUNTED_REPORT, ...dateBetween("r.report_date", f), f.productId && Prisma.sql`o.product_id = ${f.productId}::uuid`])}
      GROUP BY pr.id, pr.product_name`,
  },
  inventory: {
    title: "Raw material stock",
    description: "What is in the store and what is held in production right now. Expired stock does not count for the status.",
    filters: ["materialId", "status"],
    statuses: ["NORMAL", "LOW", "OUT"],
    columns: [
      col("code", "Code"), col("material", "Material"), col("category", "Category"), col("stock", "In store", "quantity"),
      col("expired", "Of that expired", "quantity"), col("inProduction", "In production", "quantity"), col("minimum", "Low-stock level", "quantity"), col("status", "Status"),
    ],
    orderBy: "material",
    sql: (f) => Prisma.sql`
      SELECT code, material, category, unit, stock::text AS stock, expired::text AS expired, "inProduction", minimum::text AS minimum, status FROM (
        SELECT q.*, CASE WHEN q.stock - q.expired <= 0 THEN 'OUT' WHEN q.stock - q.expired <= q.minimum THEN 'LOW' ELSE 'NORMAL' END AS status FROM (
        SELECT m.material_code AS code, m.material_name AS material, m.category, u.code AS unit,
               COALESCE(s.quantity_base, 0) AS stock,
               COALESCE((SELECT SUM(b.quantity_base) FROM material_batch_balances b JOIN material_batches mb ON mb.id = b.batch_id
                         WHERE b.raw_material_id = m.id AND b.bucket_type = 'STORE' AND mb.expiry_date < ${parseDate(today())}::date), 0) AS expired,
               COALESCE((SELECT SUM(b.quantity_base) FROM material_stock_balances b WHERE b.raw_material_id = m.id AND b.bucket_type = 'PRODUCTION'), 0)::text AS "inProduction",
               m.minimum_stock_base AS minimum
        FROM raw_materials m JOIN measurement_units u ON u.id = m.base_unit_id
        LEFT JOIN material_stock_balances s ON s.raw_material_id = m.id AND s.bucket_type = 'STORE'
        WHERE ${and([Prisma.sql`(m.is_active OR COALESCE(s.quantity_base, 0) > 0)`, f.materialId && Prisma.sql`m.id = ${f.materialId}::uuid`])}
        ) q
      ) x WHERE ${and([f.status && Prisma.sql`x.status = ${f.status}`])}`,
  },
  purchases: {
    title: "Purchase history",
    description: "Purchased materials line by line.",
    filters: ["dates", "materialId", "status"],
    statuses: ["DRAFT", "POSTED", "CANCELLED"],
    columns: [
      col("date", "Date", "date"), col("number", "Purchase"), col("supplier", "Supplier"), col("invoice", "Invoice"), col("material", "Material"),
      col("quantity", "Quantity", "quantity"), col("amount", "Amount", "money", true), col("status", "Status"),
    ],
    orderBy: "date DESC, number DESC, material",
    sql: (f) => Prisma.sql`
      SELECT p.purchase_date AS date, p.purchase_number AS number, s.supplier_name AS supplier, p.invoice_number AS invoice,
             m.material_name AS material, i.quantity_base::text AS quantity, u.code AS unit, i.total_price::text AS amount, p.status::text AS status
      FROM purchase_items i JOIN purchases p ON p.id = i.purchase_id JOIN suppliers s ON s.id = p.supplier_id
      JOIN raw_materials m ON m.id = i.raw_material_id JOIN measurement_units u ON u.id = m.base_unit_id
      WHERE ${and([
        ...dateBetween("p.purchase_date", f), f.materialId && Prisma.sql`i.raw_material_id = ${f.materialId}::uuid`,
        // Drafts and cancelled purchases appear only when asked for, so the total stays meaningful.
        f.status ? Prisma.sql`p.status::text = ${f.status}` : Prisma.sql`p.status = 'POSTED'`,
      ])}`,
  },
  batches: {
    title: "Raw material batches",
    description: "Every purchase batch with its quantity, price, expiry date and what is left of it.",
    filters: ["materialId", "status"],
    statuses: ["OK", "SOON", "EXPIRED", "NO_DATE", "USED_UP", "CANCELLED"],
    columns: [
      col("material", "Material"), col("batch", "Batch"), col("status", "Status"), col("expiry", "Expiry date", "date"),
      col("inStore", "In store", "quantity"), col("inProduction", "In production", "quantity"), col("quantity", "Received", "quantity"), col("price", "Price", "money"),
      col("received", "Received on", "date"), col("purchase", "Purchase"), col("supplier", "Supplier"), col("supplierBatch", "Supplier batch"),
    ],
    orderBy: "material, expiry NULLS LAST, batch",
    sql: (f) => Prisma.sql`
      SELECT material, batch, supplier, purchase, "supplierBatch", received, expiry, unit, quantity, price, "inStore"::text AS "inStore", "inProduction"::text AS "inProduction", status FROM (
        SELECT q.*, CASE WHEN q.cancelled THEN 'CANCELLED' WHEN q."inStore" + q."inProduction" = 0 THEN 'USED_UP' WHEN q.expiry IS NULL THEN 'NO_DATE'
                         WHEN q.expiry < ${parseDate(today())}::date THEN 'EXPIRED' WHEN q.expiry <= ${parseDate(addDays(today(), EXPIRY_NOTICE_DAYS))}::date THEN 'SOON' ELSE 'OK' END AS status
        FROM (
          SELECT rm.material_name AS material, b.batch_number AS batch, s.supplier_name AS supplier, p.purchase_number AS purchase, b.supplier_batch_number AS "supplierBatch",
                 b.received_date AS received, b.expiry_date AS expiry, u.code AS unit, b.received_quantity_base::text AS quantity, b.total_price::text AS price,
                 COALESCE(p.status = 'CANCELLED', FALSE) AS cancelled,
                 COALESCE((SELECT SUM(x.quantity_base) FROM material_batch_balances x WHERE x.batch_id = b.id AND x.bucket_type = 'STORE'), 0) AS "inStore",
                 COALESCE((SELECT SUM(x.quantity_base) FROM material_batch_balances x WHERE x.batch_id = b.id AND x.bucket_type = 'PRODUCTION'), 0) AS "inProduction"
          FROM material_batches b JOIN raw_materials rm ON rm.id = b.raw_material_id JOIN measurement_units u ON u.id = rm.base_unit_id
          LEFT JOIN purchase_items i ON i.id = b.purchase_item_id LEFT JOIN purchases p ON p.id = i.purchase_id LEFT JOIN suppliers s ON s.id = p.supplier_id
          WHERE ${and([f.materialId && Prisma.sql`b.raw_material_id = ${f.materialId}::uuid`])}
        ) q
      ) t WHERE ${and([f.status && Prisma.sql`t.status = ${f.status}`])}`,
  },
  reconciliation: {
    title: "Material reconciliation",
    description: "Per order: allocated = used + returned + wasted + remaining in production. The difference must be 0.",
    filters: ["dates", "productId", "materialId", "status"],
    statuses: ["ACCOUNTED", "IN_PRODUCTION", "MISMATCH"],
    columns: [
      col("date", "Date", "date"), col("orderNumber", "Order"), col("product", "Product"), col("material", "Material"),
      col("allocated", "Allocated", "quantity"), col("used", "Used", "quantity"), col("returned", "Returned", "quantity"), col("wasted", "Wasted", "quantity"),
      col("remaining", "Remaining", "quantity"), col("difference", "Difference", "quantity"), col("status", "Status"),
    ],
    orderBy: `date DESC, "orderNumber" DESC, material`,
    sql: (f) => Prisma.sql`
      SELECT date, "orderNumber", product, material, unit, allocated::text AS allocated, used::text AS used, returned::text AS returned, wasted::text AS wasted,
             remaining::text AS remaining, difference::text AS difference, status FROM (
        SELECT q.*, CASE WHEN q.difference <> 0 THEN 'MISMATCH' WHEN q.remaining > 0 THEN 'IN_PRODUCTION' ELSE 'ACCOUNTED' END AS status FROM (
          SELECT p.production_date AS date, o.order_number AS "orderNumber", o.product_name_snapshot AS product, rm.material_name AS material, u.code AS unit,
                 x.allocated, x.used, x.returned, x.wasted, COALESCE(b.quantity_base, 0) AS remaining,
                 x.allocated - x.used - x.returned - x.wasted - COALESCE(b.quantity_base, 0) AS difference
          FROM (
            SELECT m.production_order_id, m.raw_material_id,
                   COALESCE(SUM(m.quantity_base) FILTER (WHERE m.movement_type = 'ISSUE_TO_PRODUCTION'), 0) AS allocated,
                   COALESCE(SUM(m.quantity_base) FILTER (WHERE m.movement_type = 'CONSUMPTION'), 0) AS used,
                   COALESCE(SUM(m.quantity_base) FILTER (WHERE m.movement_type = 'RETURN_FROM_PRODUCTION'), 0) AS returned,
                   COALESCE(SUM(m.quantity_base) FILTER (WHERE m.movement_type = 'WASTAGE'), 0) AS wasted
            FROM material_stock_movements m
            WHERE m.production_order_id IS NOT NULL AND m.movement_type <> 'REVERSAL' AND ${MATERIAL_NOT_REVERSED}
            GROUP BY m.production_order_id, m.raw_material_id
          ) x
          JOIN production_orders o ON o.id = x.production_order_id JOIN production_plans p ON p.id = o.production_plan_id
          JOIN raw_materials rm ON rm.id = x.raw_material_id JOIN measurement_units u ON u.id = rm.base_unit_id
          LEFT JOIN material_stock_balances b ON b.production_order_id = o.id AND b.raw_material_id = rm.id AND b.bucket_type = 'PRODUCTION'
          WHERE ${and([
            ...dateBetween("p.production_date", f), f.productId && Prisma.sql`o.product_id = ${f.productId}::uuid`,
            f.materialId && Prisma.sql`rm.id = ${f.materialId}::uuid`,
          ])}
        ) q
      ) t WHERE ${and([f.status && Prisma.sql`t.status = ${f.status}`])}`,
  },
  "batch-trace": {
    title: "Batch tracing",
    description: "Which raw material batches went into each finished product batch. The order number is the batch number of the finished product.",
    filters: ["dates", "productId", "materialId"],
    columns: [
      col("date", "Date", "date"), col("orderNumber", "Order"), col("product", "Product"), col("good", "Good packets", "count"), col("material", "Material"),
      col("batch", "Material batch"), col("supplier", "Supplier"), col("supplierBatch", "Supplier batch"), col("expiry", "Expiry date", "date"),
      col("used", "Used", "quantity"), col("wasted", "Wasted", "quantity"),
    ],
    orderBy: `date DESC, "orderNumber" DESC, material, batch`,
    sql: (f) => Prisma.sql`
      SELECT p.production_date AS date, o.order_number AS "orderNumber", o.product_name_snapshot AS product, o.completed_good_packets AS good,
             rm.material_name AS material, b.batch_number AS batch, s.supplier_name AS supplier, b.supplier_batch_number AS "supplierBatch", b.expiry_date AS expiry,
             u.code AS unit, x.used::text AS used, x.wasted::text AS wasted
      FROM (
        SELECT m.production_order_id, m.batch_id, COALESCE(SUM(m.quantity_base) FILTER (WHERE m.movement_type = 'CONSUMPTION'), 0) AS used,
               COALESCE(SUM(m.quantity_base) FILTER (WHERE m.movement_type = 'WASTAGE'), 0) AS wasted
        FROM material_stock_movements m WHERE m.movement_type IN ('CONSUMPTION', 'WASTAGE') AND ${MATERIAL_NOT_REVERSED}
        GROUP BY m.production_order_id, m.batch_id
      ) x
      JOIN production_orders o ON o.id = x.production_order_id JOIN production_plans p ON p.id = o.production_plan_id
      JOIN material_batches b ON b.id = x.batch_id JOIN raw_materials rm ON rm.id = b.raw_material_id JOIN measurement_units u ON u.id = rm.base_unit_id
      LEFT JOIN purchase_items i ON i.id = b.purchase_item_id LEFT JOIN purchases pu ON pu.id = i.purchase_id LEFT JOIN suppliers s ON s.id = pu.supplier_id
      WHERE ${and([
        ...dateBetween("p.production_date", f), f.productId && Prisma.sql`o.product_id = ${f.productId}::uuid`, f.materialId && Prisma.sql`rm.id = ${f.materialId}::uuid`,
      ])}`,
  },
  consumption: {
    title: "Material consumption",
    description: "Material used, per material and product, next to what the recipe expected for the packets made.",
    filters: ["dates", "materialId", "productId"],
    columns: [
      col("material", "Material"), col("product", "Product"), col("consumed", "Consumed", "quantity"),
      col("expected", "Expected by recipe", "quantity"), col("difference", "Difference", "quantity"),
    ],
    orderBy: "material, product",
    sql: (f) => Prisma.sql`
      SELECT material, product, unit, consumed::text AS consumed, expected::text AS expected, (consumed - expected)::text AS difference FROM (
        SELECT rm.material_name AS material, pr.product_name AS product, u.code AS unit, SUM(x.consumed) AS consumed, SUM(x.expected) AS expected
        FROM (
          SELECT m.raw_material_id, o.product_id, m.quantity_base AS consumed, 0::numeric AS expected
          FROM material_stock_movements m JOIN production_orders o ON o.id = m.production_order_id
          WHERE ${and([Prisma.sql`m.movement_type = 'CONSUMPTION'`, MATERIAL_NOT_REVERSED, ...createdBetween("m", f)])}
          UNION ALL
          SELECT i.raw_material_id, o.product_id, 0, i.recipe_quantity_per_packet_base * (r.good_packets_produced + r.rejected_packets)
          FROM production_reports r JOIN production_orders o ON o.id = r.production_order_id
          JOIN production_order_ingredients i ON i.production_order_id = o.id
          WHERE ${and([COUNTED_REPORT, ...dateBetween("r.report_date", f)])}
        ) x
        JOIN raw_materials rm ON rm.id = x.raw_material_id JOIN measurement_units u ON u.id = rm.base_unit_id JOIN products pr ON pr.id = x.product_id
        WHERE ${and([f.materialId && Prisma.sql`rm.id = ${f.materialId}::uuid`, f.productId && Prisma.sql`pr.id = ${f.productId}::uuid`])}
        GROUP BY rm.id, rm.material_name, pr.id, pr.product_name, u.code
      ) t WHERE consumed <> 0 OR expected <> 0`,
  },
  wastage: {
    title: "Material wastage",
    description: "Wasted material with the reason given.",
    filters: ["dates", "materialId", "productId", "employeeId"],
    columns: movementColumns("Reason"),
    orderBy: "sort DESC",
    sql: materialMovements("WASTAGE"),
  },
  returns: {
    title: "Material returns",
    description: "Unused material that went back to the store.",
    filters: ["dates", "materialId", "productId", "employeeId"],
    columns: movementColumns("Notes"),
    orderBy: "sort DESC",
    sql: materialMovements("RETURN_FROM_PRODUCTION"),
  },
  "finished-goods": {
    title: "Finished goods stock",
    description: "Packets that may be sold: opening stock, movements and closing stock for the period. Packets you have not approved yet are shown apart.",
    filters: ["dates", "productId"],
    columns: [
      col("product", "Product"), col("opening", "Opening", "count", true), col("approved", "Approved", "count", true),
      col("adjustedIn", "Added", "count", true), col("handedOver", "Handed over", "count", true),
      col("adjustedOut", "Removed", "count", true), col("closing", "Closing", "count", true),
      col("waiting", "Waiting for approval", "count", true),
    ],
    orderBy: "product",
    sql: (f) => {
      const inPeriod = and(createdBetween("m", f));
      const opening = f.from ? Prisma.sql`m.created_at < ${dayRange(f.from).gte}` : Prisma.sql`FALSE`;
      const closing = f.to ? Prisma.sql`m.created_at < ${dayRange(f.to).lt}` : Prisma.sql`TRUE`;
      // A reversal counts against the kind of movement it corrects.
      const kind = Prisma.sql`COALESCE(orig.movement_type, m.movement_type)`;
      const forSale = Prisma.sql`m.bucket = 'AVAILABLE'`;
      const total = (types: string[], sign: 1 | -1) =>
        Prisma.sql`COALESCE(SUM(m.quantity_packets) FILTER (WHERE ${forSale} AND ${kind}::text IN (${Prisma.join(types)}) AND ${inPeriod}), 0)::int * ${Prisma.raw(String(sign))}`;
      return Prisma.sql`
        SELECT p.product_name AS product,
               COALESCE(SUM(m.quantity_packets) FILTER (WHERE ${forSale} AND ${opening}), 0)::int AS opening,
               ${total(["RELEASE", "PRODUCTION_RECEIPT"], 1)} AS approved, ${total(["ADJUSTMENT_IN"], 1)} AS "adjustedIn",
               ${total(["SALES_HANDOVER"], -1)} AS "handedOver", ${total(["ADJUSTMENT_OUT"], -1)} AS "adjustedOut",
               COALESCE(SUM(m.quantity_packets) FILTER (WHERE ${forSale} AND ${closing}), 0)::int AS closing,
               COALESCE(SUM(m.quantity_packets) FILTER (WHERE NOT (${forSale}) AND ${closing}), 0)::int AS waiting
        FROM products p LEFT JOIN finished_goods_movements m ON m.product_id = p.id
        LEFT JOIN finished_goods_movements orig ON orig.id = m.reversal_of_id
        WHERE ${and([f.productId && Prisma.sql`p.id = ${f.productId}::uuid`])}
        GROUP BY p.id, p.product_name, p.status HAVING p.status = 'ACTIVE' OR COUNT(m.id) > 0`;
    },
  },
  "sales-handovers": {
    title: "Sales handovers",
    description: "Finished packets handed over to sales.",
    filters: ["dates", "productId", "status"],
    statuses: ["DRAFT", "CONFIRMED", "CANCELLED"],
    columns: [
      col("date", "Date", "date"), col("number", "Handover"), col("receivedBy", "Received by"), col("product", "Product"),
      col("packets", "Packets", "count", true), col("status", "Status"),
    ],
    orderBy: "date DESC, number DESC, product",
    sql: (f) => Prisma.sql`
      SELECT h.handover_date AS date, h.handover_number AS number, h.received_by AS "receivedBy", p.product_name AS product,
             i.quantity_packets AS packets, h.status::text AS status
      FROM sales_handover_items i JOIN sales_handovers h ON h.id = i.sales_handover_id JOIN products p ON p.id = i.product_id
      WHERE ${and([
        ...dateBetween("h.handover_date", f), f.productId && Prisma.sql`i.product_id = ${f.productId}::uuid`,
        f.status ? Prisma.sql`h.status::text = ${f.status}` : Prisma.sql`h.status = 'CONFIRMED'`,
      ])}`,
  },
} satisfies Record<string, Definition>;

export type ReportSlug = keyof typeof REPORTS;
export const reportDefinition = (slug: string): Definition | undefined =>
  Object.hasOwn(REPORTS, slug) ? (REPORTS[slug as ReportSlug] as Definition) : undefined;
