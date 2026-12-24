import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { isExpired } from "@/domain/batches";
import { ZERO, dec, sum } from "@/domain/decimal";
import { invalid, notFound } from "@/domain/errors";
import { assertSameDimension, toBase } from "@/domain/units";
import { requireOwner, type Actor } from "@/lib/auth/actor";
import { db, inTransaction, type Tx } from "@/lib/db";
import { dateString, dayRange, parseDate, today } from "@/lib/dates";
import { pageArgs, type PageInput } from "@/lib/pagination";
import {
  dateFilter, enumFilter, id, idFilter, idempotencyKey, nonNegativeQuantity, optionalDate, optionalId, optionalText, pageQuery,
  positiveQuantity, requiredText, searchText,
} from "@/lib/validation";
import { writeAudit } from "@/modules/audit/service";
import { createBatch } from "@/modules/material-batches/create";
import { nextCode, nextDocumentNumber } from "@/modules/numbering/service";
import { applyMaterialMovement, isPosted } from "@/services/material-stock.service";

const fields = {
  materialName: requiredText("Material name", 150),
  category: optionalText(80),
  description: optionalText(),
  /** Low-stock level, entered in any unit of the same kind. */
  minimumStock: nonNegativeQuantity,
  minimumStockUnitId: id,
  defaultPurchaseUnitId: optionalId,
  isActive: z.boolean().default(true),
};
export const createMaterialInput = z.object({
  ...fields,
  materialCode: optionalText(30),
  dimension: z.enum(["MASS", "VOLUME", "COUNT"]),
});
export const updateMaterialInput = z.object({ ...fields, materialCode: requiredText("Material code", 30) });

export const STOCK_LEVELS = ["NORMAL", "LOW", "OUT"] as const;
export type StockLevel = (typeof STOCK_LEVELS)[number];

export const materialQuery = z.object({
  ...pageQuery,
  q: searchText,
  category: searchText,
  status: enumFilter(["ACTIVE", "INACTIVE"]),
  stock: enumFilter(STOCK_LEVELS),
  sort: enumFilter(["name", "stock", "code"]),
  dir: enumFilter(["asc", "desc"]),
});

export const adjustmentInput = z.object({
  direction: z.enum(["IN", "OUT"]),
  quantity: positiveQuantity,
  unitId: id,
  reason: z.enum(["OPENING_STOCK", "STOCK_COUNT", "DAMAGED", "EXPIRED", "OTHER"]),
  /** Adding: empty makes a new batch. Removing: empty takes from the batch that expires first. */
  batchId: optionalId,
  /** Only for a new batch. */
  expiryDate: optionalDate,
  notes: optionalText(500),
  idempotencyKey,
});

export const MATERIAL_MOVEMENT_TYPES = [
  "PURCHASE", "ISSUE_TO_PRODUCTION", "RETURN_FROM_PRODUCTION", "CONSUMPTION", "WASTAGE", "ADJUSTMENT_IN", "ADJUSTMENT_OUT", "REVERSAL",
] as const;
export const ledgerQuery = z.object({
  ...pageQuery,
  materialId: idFilter,
  type: enumFilter(MATERIAL_MOVEMENT_TYPES),
  from: dateFilter,
  to: dateFilter,
});

export interface MaterialRow {
  id: string;
  materialCode: string;
  materialName: string;
  category: string | null;
  isActive: boolean;
  unitCode: string;
  /** Everything in the store, also what has expired. */
  stock: Prisma.Decimal;
  expired: Prisma.Decimal;
  minimum: Prisma.Decimal;
  /** Judged by what can still be used. */
  level: StockLevel;
}

const usable = () => Prisma.sql`(COALESCE(b.quantity_base, 0) - x.expired)`;
const level = () => Prisma.sql`CASE
  WHEN ${usable()} <= 0 THEN 'OUT'
  WHEN ${usable()} <= m.minimum_stock_base THEN 'LOW'
  ELSE 'NORMAL' END`;
const materialRows = () => Prisma.sql`
  FROM raw_materials m
  JOIN measurement_units u ON u.id = m.base_unit_id
  LEFT JOIN material_stock_balances b ON b.raw_material_id = m.id AND b.bucket_type = 'STORE'
  CROSS JOIN LATERAL (
    SELECT COALESCE(SUM(s.quantity_base), 0) AS expired FROM material_batch_balances s JOIN material_batches t ON t.id = s.batch_id
    WHERE s.raw_material_id = m.id AND s.bucket_type = 'STORE' AND t.expiry_date < ${parseDate(today())}::date
  ) x`;
const materialFields = () => Prisma.sql`
  m.id, m.material_code AS "materialCode", m.material_name AS "materialName", m.category, m.is_active AS "isActive", u.code AS "unitCode",
  COALESCE(b.quantity_base, 0) AS stock, x.expired, m.minimum_stock_base AS minimum, ${level()} AS level`;

export async function listMaterials(actor: Actor, query: Partial<z.output<typeof materialQuery>> = {}) {
  requireOwner(actor);
  const { page, pageSize, skip, take } = pageArgs(query);
  const conditions: Prisma.Sql[] = [Prisma.sql`TRUE`];
  if (query.q) {
    const like = `%${query.q.replace(/[\\%_]/g, "\\$&")}%`;
    conditions.push(Prisma.sql`(m.material_name ILIKE ${like} OR m.material_code ILIKE ${like})`);
  }
  if (query.category) conditions.push(Prisma.sql`m.category = ${query.category}`);
  if (query.status) conditions.push(Prisma.sql`m.is_active = ${query.status === "ACTIVE"}`);
  if (query.stock) conditions.push(Prisma.sql`${level()} = ${query.stock}`);
  const where = Prisma.join(conditions, " AND ");
  const column = { name: "lower(m.material_name)", code: "m.material_code", stock: "COALESCE(b.quantity_base, 0)" }[query.sort ?? "name"];
  const order = Prisma.raw(`${column} ${query.dir === "desc" ? "DESC" : "ASC"}, m.id`);

  const [rows, count] = await Promise.all([
    db.$queryRaw<MaterialRow[]>`
      SELECT ${materialFields()} ${materialRows()} WHERE ${where} ORDER BY ${order} LIMIT ${take} OFFSET ${skip}`,
    db.$queryRaw<{ total: number }[]>`SELECT COUNT(*)::int AS total ${materialRows()} WHERE ${where}`,
  ]);
  return { rows, total: count[0]?.total ?? 0, page, pageSize };
}

/** Active materials at or below their low-stock level. A level of 0 means no alert. */
export async function lowStockMaterials(actor: Actor): Promise<MaterialRow[]> {
  requireOwner(actor);
  return db.$queryRaw<MaterialRow[]>`
    SELECT ${materialFields()} ${materialRows()}
    WHERE m.is_active AND m.minimum_stock_base > 0 AND ${usable()} <= m.minimum_stock_base
    ORDER BY ${usable()} / m.minimum_stock_base, m.material_name`;
}

export async function materialOptions(actor: Actor) {
  requireOwner(actor);
  return db.rawMaterial.findMany({
    where: { isActive: true },
    orderBy: { materialName: "asc" },
    select: {
      id: true,
      materialName: true,
      defaultPurchaseUnitId: true,
      baseUnit: { select: { id: true, code: true, dimension: true } },
    },
  });
}

export async function materialCategories(actor: Actor): Promise<string[]> {
  requireOwner(actor);
  const rows = await db.rawMaterial.findMany({
    where: { category: { not: null } }, distinct: ["category"], select: { category: true }, orderBy: { category: "asc" },
  });
  return rows.map((row) => row.category!);
}

export async function getMaterial(actor: Actor, materialId: string) {
  requireOwner(actor);
  const material = await db.rawMaterial.findUnique({
    where: { id: materialId },
    include: {
      baseUnit: true,
      defaultPurchaseUnit: true,
      balances: { where: { quantityBase: { gt: 0 } }, include: { productionOrder: { select: { id: true, orderNumber: true, status: true } } } },
      batchBalances: { where: { bucketType: "STORE", quantityBase: { gt: 0 } }, select: { quantityBase: true, batch: { select: { expiryDate: true } } } },
    },
  });
  if (!material) throw notFound("This material");
  const { balances, batchBalances, ...rest } = material;
  const now = today();
  const stock = dec(balances.find((b) => b.bucketType === "STORE")?.quantityBase ?? ZERO);
  const expired = sum(batchBalances.filter((b) => isExpired(b.batch.expiryDate && dateString(b.batch.expiryDate), now)).map((b) => b.quantityBase));
  const usableStock = stock.minus(expired);
  return {
    ...rest,
    stock,
    expired,
    level: (usableStock.lessThanOrEqualTo(ZERO) ? "OUT" : usableStock.lessThanOrEqualTo(dec(rest.minimumStockBase)) ? "LOW" : "NORMAL") as StockLevel,
    inProduction: balances
      .filter((b) => b.bucketType === "PRODUCTION")
      .map((b) => ({ order: b.productionOrder!, quantityBase: b.quantityBase })),
  };
}

async function resolveUnits(tx: Tx, dimension: "MASS" | "VOLUME" | "COUNT", input: { minimumStock: string; minimumStockUnitId: string; defaultPurchaseUnitId: string | null }) {
  const baseUnit = await tx.measurementUnit.findFirstOrThrow({ where: { dimension, conversionFactorToBase: 1 }, orderBy: { createdAt: "asc" } });
  const load = async (unitId: string) => {
    const unit = await tx.measurementUnit.findUnique({ where: { id: unitId } });
    if (!unit) throw invalid("UNKNOWN_UNIT", "The selected unit does not exist.");
    assertSameDimension(unit, baseUnit);
    return unit;
  };
  const minimumUnit = await load(input.minimumStockUnitId);
  if (input.defaultPurchaseUnitId) await load(input.defaultPurchaseUnitId);
  return { baseUnit, minimumStockBase: toBase(input.minimumStock, minimumUnit).toFixed(4) };
}

export async function createMaterial(actor: Actor, input: z.output<typeof createMaterialInput>) {
  requireOwner(actor);
  return inTransaction(async (tx) => {
    const { baseUnit, minimumStockBase } = await resolveUnits(tx, input.dimension, input);
    const materialCode =
      input.materialCode ??
      (await nextCode(tx, "RM", async (code) => (await tx.rawMaterial.count({ where: { materialCode: code } })) > 0));
    const material = await tx.rawMaterial.create({
      data: {
        materialCode,
        materialName: input.materialName,
        category: input.category,
        description: input.description,
        baseUnitId: baseUnit.id,
        minimumStockBase,
        defaultPurchaseUnitId: input.defaultPurchaseUnitId,
        isActive: input.isActive,
        balances: { create: { bucketType: "STORE" } },
      },
    });
    await writeAudit(tx, actor, "MATERIAL_CREATED", "RawMaterial", material.id, { new: input });
    return material;
  });
}

/** How a material is measured is fixed at creation; every past quantity depends on it. */
export async function updateMaterial(actor: Actor, materialId: string, input: z.output<typeof updateMaterialInput>) {
  requireOwner(actor);
  return inTransaction(async (tx) => {
    const before = await tx.rawMaterial.findUnique({ where: { id: materialId }, include: { baseUnit: true } });
    if (!before) throw notFound("This material");
    const { minimumStockBase } = await resolveUnits(tx, before.baseUnit.dimension, input);
    const material = await tx.rawMaterial.update({
      where: { id: materialId },
      data: {
        materialCode: input.materialCode,
        materialName: input.materialName,
        category: input.category,
        description: input.description,
        minimumStockBase,
        defaultPurchaseUnitId: input.defaultPurchaseUnitId,
        isActive: input.isActive,
      },
    });
    await writeAudit(tx, actor, "MATERIAL_UPDATED", "RawMaterial", materialId, { old: before, new: input });
    return material;
  });
}

/** Opening stock, count differences and damage. Always leaves a ledger entry with a reason. */
export async function adjustMaterialStock(actor: Actor, materialId: string, input: z.output<typeof adjustmentInput>) {
  requireOwner(actor);
  if (input.reason === "OTHER" && !input.notes) throw invalid("NOTES_REQUIRED", "Describe the reason in the notes.");
  if (input.reason === "OPENING_STOCK" && input.direction === "OUT") {
    throw invalid("INVALID_REASON", "Opening stock can only be added.");
  }
  if ((input.reason === "DAMAGED" || input.reason === "EXPIRED") && input.direction === "IN") {
    throw invalid("INVALID_REASON", "Damaged or expired stock can only be removed.");
  }
  await inTransaction(async (tx) => {
    const material = await tx.rawMaterial.findUnique({ where: { id: materialId }, include: { baseUnit: true } });
    if (!material) throw notFound("This material");
    const unit = await tx.measurementUnit.findUnique({ where: { id: input.unitId } });
    if (!unit) throw invalid("UNKNOWN_UNIT", "The selected unit does not exist.");
    assertSameDimension(unit, material.baseUnit);
    const reference = await nextDocumentNumber(tx, "ADJ");
    const key = `adjustment:${input.idempotencyKey ?? reference}`;
    if (await isPosted(tx, key)) return;
    const quantityBase = toBase(input.quantity, unit);
    if (quantityBase.isZero()) throw invalid("INVALID_QUANTITY", "The quantity is too small.");
    if (input.batchId && !(await tx.materialBatch.findFirst({ where: { id: input.batchId, rawMaterialId: materialId } }))) {
      throw invalid("UNKNOWN_BATCH", "The chosen batch does not belong to this material.");
    }
    const batchId =
      input.batchId ??
      (input.direction === "OUT"
        ? null
        : (
            await createBatch(tx, actor, {
              rawMaterialId: materialId,
              receivedDate: parseDate(today()),
              expiryDate: input.expiryDate ? parseDate(input.expiryDate) : null,
              receivedQuantityBase: quantityBase.toFixed(4),
              notes: input.reason === "OPENING_STOCK" ? "Opening stock" : `Added by ${reference}`,
            })
          ).id);
    await applyMaterialMovement(tx, actor.userId, {
      type: input.direction === "IN" ? "ADJUSTMENT_IN" : "ADJUSTMENT_OUT",
      rawMaterialId: materialId,
      batchId,
      quantityBase,
      adjustmentReason: input.reason,
      referenceNumber: reference,
      notes: input.notes,
      key,
    });
    await writeAudit(tx, actor, "MATERIAL_STOCK_ADJUSTED", "RawMaterial", materialId, {
      new: { ...input, quantityBase: quantityBase.toString(), reference },
    });
  });
  return getMaterial(actor, materialId);
}

export async function materialLedger(actor: Actor, query: Partial<z.output<typeof ledgerQuery>> & PageInput = {}) {
  requireOwner(actor);
  const { page, pageSize, skip, take } = pageArgs(query);
  const where: Prisma.MaterialStockMovementWhereInput = {
    rawMaterialId: query.materialId,
    movementType: query.type,
    createdAt: query.from || query.to ? dayRange(query.from ?? "2000-01-01", query.to ?? "2999-12-31") : undefined,
  };
  const [rows, total] = await Promise.all([
    db.materialStockMovement.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip,
      take,
      include: {
        rawMaterial: { select: { id: true, materialName: true, baseUnit: { select: { code: true } } } },
        batch: { select: { id: true, batchNumber: true } },
        createdBy: { select: { name: true } },
        productionOrder: { select: { id: true, orderNumber: true } },
        purchase: { select: { id: true, purchaseNumber: true } },
      },
    }),
    db.materialStockMovement.count({ where }),
  ]);
  return { rows, total, page, pageSize };
}

export async function materialPurchases(actor: Actor, materialId: string, take = 20) {
  requireOwner(actor);
  return db.purchaseItem.findMany({
    where: { rawMaterialId: materialId, purchase: { status: "POSTED" } },
    orderBy: { purchase: { purchaseDate: "desc" } },
    take,
    include: { unit: true, purchase: { include: { supplier: { select: { supplierName: true } } } } },
  });
}
