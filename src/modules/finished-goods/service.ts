import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { invalid, notFound } from "@/domain/errors";
import { requireOwner, type Actor } from "@/lib/auth/actor";
import { db, inTransaction } from "@/lib/db";
import { dayRange } from "@/lib/dates";
import { pageArgs } from "@/lib/pagination";
import { dateFilter, enumFilter, idFilter, idempotencyKey, optionalText, pageQuery, positivePackets, searchText } from "@/lib/validation";
import { writeAudit } from "@/modules/audit/service";
import { nextDocumentNumber } from "@/modules/numbering/service";
import { applyFinishedGoodsMovement } from "@/services/finished-goods-stock.service";

export const FINISHED_MOVEMENT_TYPES = ["PRODUCTION_RECEIPT", "RELEASE", "SALES_HANDOVER", "ADJUSTMENT_IN", "ADJUSTMENT_OUT", "REVERSAL"] as const;
export const finishedQuery = z.object({ ...pageQuery, q: searchText });
export const finishedLedgerQuery = z.object({
  ...pageQuery, productId: idFilter, type: enumFilter(FINISHED_MOVEMENT_TYPES), from: dateFilter, to: dateFilter,
});
export const finishedAdjustmentInput = z.object({
  direction: z.enum(["IN", "OUT"]),
  packets: positivePackets,
  reason: z.enum(["OPENING_STOCK", "STOCK_COUNT", "DAMAGED", "EXPIRED", "OTHER"]),
  notes: optionalText(500),
  idempotencyKey,
});

export interface FinishedRow {
  productId: string;
  productName: string;
  productCode: string;
  /** Approved and not yet sold. */
  available: number;
  /** Reported, but not approved yet. */
  held: number;
  produced: number;
  handedOver: number;
  damaged: number;
}

/** Totals come from the ledger, net of reversals. */
export async function listFinishedGoods(actor: Actor, query: Partial<z.output<typeof finishedQuery>> = {}) {
  requireOwner(actor);
  const { page, pageSize, skip, take } = pageArgs(query);
  const like = `%${(query.q ?? "").replace(/[\\%_]/g, "\\$&")}%`;
  const [rows, count] = await Promise.all([
    db.$queryRaw<FinishedRow[]>`
      SELECT p.id AS "productId", p.product_name AS "productName", p.product_code AS "productCode",
             COALESCE(b.available_packets, 0)::int AS available, COALESCE(b.held_packets, 0)::int AS held,
             COALESCE(SUM(m.quantity_packets) FILTER (WHERE m.movement_type = 'PRODUCTION_RECEIPT'), 0)::int AS produced,
             COALESCE(-SUM(m.quantity_packets) FILTER (WHERE m.movement_type = 'SALES_HANDOVER'), 0)::int AS "handedOver",
             COALESCE(-SUM(m.quantity_packets) FILTER (WHERE m.movement_type = 'ADJUSTMENT_OUT'
               AND m.adjustment_reason IN ('DAMAGED', 'EXPIRED')), 0)::int AS damaged
      FROM products p
      LEFT JOIN finished_goods_balances b ON b.product_id = p.id
      LEFT JOIN finished_goods_movements m ON m.product_id = p.id AND m.movement_type <> 'REVERSAL'
        AND NOT EXISTS (SELECT 1 FROM finished_goods_movements r WHERE r.reversal_of_id = m.id)
      WHERE p.product_name ILIKE ${like} AND (p.status = 'ACTIVE' OR COALESCE(b.available_packets + b.held_packets, 0) > 0)
      GROUP BY p.id, b.available_packets, b.held_packets
      ORDER BY p.product_name LIMIT ${take} OFFSET ${skip}`,
    db.$queryRaw<{ total: number }[]>`
      SELECT COUNT(*)::int AS total FROM products p LEFT JOIN finished_goods_balances b ON b.product_id = p.id
      WHERE p.product_name ILIKE ${like} AND (p.status = 'ACTIVE' OR COALESCE(b.available_packets + b.held_packets, 0) > 0)`,
  ]);
  return { rows, total: count[0]?.total ?? 0, page, pageSize };
}

export async function getFinishedGoods(actor: Actor, productId: string) {
  requireOwner(actor);
  const product = await db.product.findUnique({ where: { id: productId }, include: { finishedGoodsBalance: true, packetSizeUnit: true } });
  if (!product) throw notFound("This product");
  return { ...product, available: product.finishedGoodsBalance?.availablePackets ?? 0, held: product.finishedGoodsBalance?.heldPackets ?? 0 };
}

export async function finishedLedger(actor: Actor, query: Partial<z.output<typeof finishedLedgerQuery>> = {}) {
  requireOwner(actor);
  const { page, pageSize, skip, take } = pageArgs(query);
  const where: Prisma.FinishedGoodsMovementWhereInput = {
    productId: query.productId,
    movementType: query.type,
    createdAt: query.from || query.to ? dayRange(query.from ?? "2000-01-01", query.to ?? "2999-12-31") : undefined,
  };
  const [rows, total] = await Promise.all([
    db.finishedGoodsMovement.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip,
      take,
      include: {
        product: { select: { productName: true } },
        createdBy: { select: { name: true } },
        productionOrder: { select: { id: true, orderNumber: true } },
        salesHandover: { select: { id: true, handoverNumber: true } },
      },
    }),
    db.finishedGoodsMovement.count({ where }),
  ]);
  return { rows, total, page, pageSize };
}

export async function adjustFinishedGoods(actor: Actor, productId: string, input: z.output<typeof finishedAdjustmentInput>) {
  requireOwner(actor);
  if (input.reason === "OTHER" && !input.notes) throw invalid("NOTES_REQUIRED", "Describe the reason in the notes.");
  if (input.reason === "OPENING_STOCK" && input.direction === "OUT") throw invalid("INVALID_REASON", "Opening stock can only be added.");
  if ((input.reason === "DAMAGED" || input.reason === "EXPIRED") && input.direction === "IN") {
    throw invalid("INVALID_REASON", "Damaged or expired packets can only be removed.");
  }
  await getFinishedGoods(actor, productId);
  await inTransaction(async (tx) => {
    const reference = await nextDocumentNumber(tx, "ADJ");
    const key = `adjustment:${input.idempotencyKey ?? reference}`;
    if (await tx.finishedGoodsMovement.findUnique({ where: { idempotencyKey: key } })) return;
    await applyFinishedGoodsMovement(tx, actor.userId, {
      type: input.direction === "IN" ? "ADJUSTMENT_IN" : "ADJUSTMENT_OUT",
      productId,
      packets: input.packets,
      adjustmentReason: input.reason,
      referenceNumber: reference,
      notes: input.notes,
      key,
    });
    await writeAudit(tx, actor, "FINISHED_STOCK_ADJUSTED", "Product", productId, { new: { ...input, reference } });
  });
  return getFinishedGoods(actor, productId);
}
