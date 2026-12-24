import type { AdjustmentReason, FinishedGoodsMovementType, PacketBucket, Prisma } from "@/generated/prisma/client";
import { conflict } from "@/domain/errors";
import type { Tx } from "@/lib/db";

/**
 * The only code that changes finished-goods balances. Quantities are signed: + in, − out.
 * Reported packets are HELD for review. Only approval makes them AVAILABLE for sale.
 */

interface Links {
  productionOrderId?: string | null;
  productionReportId?: string | null;
  salesHandoverId?: string | null;
  adjustmentReason?: AdjustmentReason | null;
  referenceNumber?: string | null;
  notes?: string | null;
}

export interface FinishedMovementInput extends Links {
  type: Exclude<FinishedGoodsMovementType, "REVERSAL" | "RELEASE">;
  productId: string;
  packets: number;
  key: string;
}

const EFFECT: Record<FinishedMovementInput["type"], { bucket: PacketBucket; sign: 1 | -1 }> = {
  PRODUCTION_RECEIPT: { bucket: "HELD", sign: 1 },
  ADJUSTMENT_IN: { bucket: "AVAILABLE", sign: 1 },
  SALES_HANDOVER: { bucket: "AVAILABLE", sign: -1 },
  ADJUSTMENT_OUT: { bucket: "AVAILABLE", sign: -1 },
};

export async function applyFinishedGoodsMovement(tx: Tx, userId: string, input: FinishedMovementInput): Promise<void> {
  if (!Number.isInteger(input.packets) || input.packets <= 0) throw new Error("Packets must be a positive whole number.");
  const { bucket, sign } = EFFECT[input.type];
  await move(tx, userId, { ...input, movementType: input.type, bucket, change: sign * input.packets, reversalOfId: null });
}

/** Approval: the packets this report still holds become available for sale. Returns how many. */
export async function releaseReportPackets(
  tx: Tx,
  userId: string,
  report: { id: string; reportNumber: string; productionOrderId: string; productId: string },
): Promise<number> {
  const { _sum } = await tx.finishedGoodsMovement.aggregate({ where: { productionReportId: report.id, bucket: "HELD" }, _sum: { quantityPackets: true } });
  const packets = _sum.quantityPackets ?? 0;
  if (packets <= 0) return 0;
  const links = { productId: report.productId, productionOrderId: report.productionOrderId, productionReportId: report.id, referenceNumber: report.reportNumber };
  for (const [bucket, change] of [["HELD", -packets], ["AVAILABLE", packets]] as const) {
    await move(tx, userId, { ...links, movementType: "RELEASE", bucket, change, reversalOfId: null, key: `report:${report.id}:release:${bucket}` });
  }
  return packets;
}

export async function reverseFinishedGoodsMovements(
  tx: Tx,
  userId: string,
  where: Pick<Prisma.FinishedGoodsMovementWhereInput, "productionReportId" | "salesHandoverId">,
  notes: string,
): Promise<void> {
  const originals = await tx.finishedGoodsMovement.findMany({
    where: { ...where, movementType: { not: "REVERSAL" }, reversedBy: { is: null } },
    // Outgoing rows first: putting those packets back makes room for taking the incoming ones out.
    orderBy: [{ productId: "asc" }, { quantityPackets: "asc" }],
  });
  for (const original of originals) {
    await move(tx, userId, {
      movementType: "REVERSAL",
      productId: original.productId,
      bucket: original.bucket,
      change: -original.quantityPackets,
      productionOrderId: original.productionOrderId,
      productionReportId: original.productionReportId,
      salesHandoverId: original.salesHandoverId,
      referenceNumber: original.referenceNumber,
      notes,
      reversalOfId: original.id,
      key: `reversal:${original.id}`,
    });
  }
}

async function move(
  tx: Tx,
  userId: string,
  input: Links & {
    movementType: FinishedGoodsMovementType;
    productId: string;
    bucket: PacketBucket;
    change: number;
    reversalOfId: string | null;
    key: string;
  },
): Promise<void> {
  const available = input.bucket === "AVAILABLE" ? input.change : 0;
  const held = input.bucket === "HELD" ? input.change : 0;
  if (input.change > 0) {
    await tx.$executeRaw`
      INSERT INTO finished_goods_balances (id, product_id, available_packets, held_packets, updated_at)
      VALUES (gen_random_uuid(), ${input.productId}::uuid, ${available}::int, ${held}::int, now())
      ON CONFLICT (product_id)
      DO UPDATE SET available_packets = finished_goods_balances.available_packets + EXCLUDED.available_packets,
        held_packets = finished_goods_balances.held_packets + EXCLUDED.held_packets, updated_at = now()`;
  } else {
    const changed = await tx.$executeRaw`
      UPDATE finished_goods_balances
      SET available_packets = available_packets + ${available}::int, held_packets = held_packets + ${held}::int, updated_at = now()
      WHERE product_id = ${input.productId}::uuid AND available_packets + ${available}::int >= 0 AND held_packets + ${held}::int >= 0`;
    if (changed !== 1) throw await shortOfPackets(tx, input.productId, input.bucket, -input.change);
  }
  await tx.finishedGoodsMovement.create({
    data: {
      productId: input.productId,
      movementType: input.movementType,
      bucket: input.bucket,
      quantityPackets: input.change,
      productionOrderId: input.productionOrderId ?? null,
      productionReportId: input.productionReportId ?? null,
      salesHandoverId: input.salesHandoverId ?? null,
      adjustmentReason: input.adjustmentReason ?? null,
      reversalOfId: input.reversalOfId,
      referenceNumber: input.referenceNumber ?? null,
      notes: input.notes ?? null,
      createdById: userId,
      idempotencyKey: input.key,
    },
  });
}

async function shortOfPackets(tx: Tx, productId: string, bucket: PacketBucket, needed: number) {
  const product = await tx.product.findUnique({ where: { id: productId }, include: { finishedGoodsBalance: true } });
  const available = product?.finishedGoodsBalance?.availablePackets ?? 0;
  const held = product?.finishedGoodsBalance?.heldPackets ?? 0;
  const name = product?.productName ?? "finished stock";
  return conflict(
    "INSUFFICIENT_FINISHED_STOCK",
    bucket === "HELD"
      ? `Not enough ${name}: ${needed} packets should be waiting for approval, but only ${held} are.`
      : `Not enough ${name}: ${needed} packets needed, ${available} available.${held > 0 ? ` ${held} more wait for your approval.` : ""}`,
    { productId, needed, available, held },
  );
}
