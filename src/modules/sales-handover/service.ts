import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { conflict, invalid, notFound } from "@/domain/errors";
import { requireOwner, type Actor } from "@/lib/auth/actor";
import { parseDate } from "@/lib/dates";
import { db, inTransaction, type Tx } from "@/lib/db";
import { pageArgs } from "@/lib/pagination";
import {
  dateFilter, dateOnly, enumFilter, id, idempotencyKey, optionalText, pageQuery, positivePackets, requiredText, searchText,
} from "@/lib/validation";
import { writeAudit } from "@/modules/audit/service";
import { nextDocumentNumber } from "@/modules/numbering/service";
import { applyFinishedGoodsMovement, reverseFinishedGoodsMovements } from "@/services/finished-goods-stock.service";
import { createOnce } from "@/services/idempotency";
import { lock } from "@/services/locks";

export const handoverInput = z.object({
  handoverDate: dateOnly,
  receivedBy: requiredText("The receiver", 120),
  notes: optionalText(),
  items: z.array(z.object({ productId: id, quantityPackets: positivePackets, notes: optionalText(300) })).min(1, "Enter a quantity for at least one product.").max(100),
});
export const createHandoverInput = handoverInput.extend({ confirm: z.boolean().default(false), idempotencyKey });
export const HANDOVER_STATUSES = ["DRAFT", "CONFIRMED", "CANCELLED"] as const;
export const handoverQuery = z.object({ ...pageQuery, q: searchText, status: enumFilter(HANDOVER_STATUSES), from: dateFilter, to: dateFilter });

const full = {
  handedOverBy: { select: { name: true } },
  items: { include: { product: { include: { finishedGoodsBalance: true } } }, orderBy: { createdAt: "asc" } },
} satisfies Prisma.SalesHandoverInclude;

export async function listHandovers(actor: Actor, query: Partial<z.output<typeof handoverQuery>> = {}) {
  requireOwner(actor);
  const { page, pageSize, skip, take } = pageArgs(query);
  const where: Prisma.SalesHandoverWhereInput = {
    status: query.status,
    handoverDate: { gte: query.from ? parseDate(query.from) : undefined, lte: query.to ? parseDate(query.to) : undefined },
    OR: query.q
      ? [
          { handoverNumber: { contains: query.q, mode: "insensitive" } },
          { receivedBy: { contains: query.q, mode: "insensitive" } },
        ]
      : undefined,
  };
  const [rows, total] = await Promise.all([
    db.salesHandover.findMany({ where, orderBy: [{ handoverDate: "desc" }, { createdAt: "desc" }], skip, take, include: { items: { select: { quantityPackets: true } } } }),
    db.salesHandover.count({ where }),
  ]);
  return { rows, total, page, pageSize };
}

export async function getHandover(actor: Actor, handoverId: string) {
  requireOwner(actor);
  const handover = await db.salesHandover.findUnique({ where: { id: handoverId }, include: full });
  if (!handover) throw notFound("This sales handover");
  return handover;
}

function assertDistinct(items: { productId: string }[]) {
  if (new Set(items.map((i) => i.productId)).size !== items.length) throw invalid("DUPLICATE_PRODUCT", "Each product can appear only once.");
}

export async function createHandover(actor: Actor, input: z.output<typeof createHandoverInput>) {
  requireOwner(actor);
  assertDistinct(input.items);
  const { id: handoverId } = await createOnce(
    input.idempotencyKey,
    actor.userId,
    async (key) => {
      const found = await db.salesHandover.findUnique({ where: { idempotencyKey: key } });
      return found && { id: found.id, ownerId: found.handedOverById };
    },
    () =>
      inTransaction(async (tx) => {
        const handover = await tx.salesHandover.create({
          data: {
            handoverNumber: await nextDocumentNumber(tx, "HO"),
            handoverDate: parseDate(input.handoverDate),
            receivedBy: input.receivedBy,
            notes: input.notes,
            handedOverById: actor.userId,
            idempotencyKey: input.idempotencyKey ?? null,
            items: { create: input.items },
          },
        });
        await writeAudit(tx, actor, "HANDOVER_CREATED", "SalesHandover", handover.id, { new: { handoverNumber: handover.handoverNumber, items: input.items } });
        if (input.confirm) await confirmInside(tx, actor, handover.id);
        return { id: handover.id, ownerId: actor.userId };
      }),
  );
  return getHandover(actor, handoverId);
}

export async function updateHandover(actor: Actor, handoverId: string, input: z.output<typeof handoverInput>) {
  requireOwner(actor);
  assertDistinct(input.items);
  await inTransaction(async (tx) => {
    await lock(tx, "handover", handoverId);
    const handover = await tx.salesHandover.findUniqueOrThrow({ where: { id: handoverId } });
    if (handover.status !== "DRAFT") throw conflict("NOT_EDITABLE", "Only a draft handover can be changed.");
    await tx.salesHandoverItem.deleteMany({ where: { salesHandoverId: handoverId } });
    await tx.salesHandover.update({
      where: { id: handoverId },
      data: { handoverDate: parseDate(input.handoverDate), receivedBy: input.receivedBy, notes: input.notes, items: { create: input.items } },
    });
    await writeAudit(tx, actor, "HANDOVER_UPDATED", "SalesHandover", handoverId, { new: input });
  });
  return getHandover(actor, handoverId);
}

async function confirmInside(tx: Tx, actor: Actor, handoverId: string): Promise<void> {
  await lock(tx, "handover", handoverId);
  const handover = await tx.salesHandover.findUniqueOrThrow({ where: { id: handoverId }, include: { items: { orderBy: { productId: "asc" } } } });
  if (handover.status === "CONFIRMED") return; // A repeated request changes nothing.
  if (handover.status === "CANCELLED") throw conflict("HANDOVER_CANCELLED", "A cancelled handover cannot be confirmed.");
  for (const item of handover.items) {
    await applyFinishedGoodsMovement(tx, actor.userId, {
      type: "SALES_HANDOVER",
      productId: item.productId,
      packets: item.quantityPackets,
      salesHandoverId: handoverId,
      referenceNumber: handover.handoverNumber,
      notes: `Received by ${handover.receivedBy}`,
      key: `handover:${handoverId}:${item.productId}`,
    });
  }
  await tx.salesHandover.update({ where: { id: handoverId }, data: { status: "CONFIRMED", confirmedAt: new Date() } });
  await writeAudit(tx, actor, "HANDOVER_CONFIRMED", "SalesHandover", handoverId, { new: { handoverNumber: handover.handoverNumber } });
}

export async function confirmHandover(actor: Actor, handoverId: string) {
  requireOwner(actor);
  await inTransaction((tx) => confirmInside(tx, actor, handoverId));
  return getHandover(actor, handoverId);
}

export async function cancelHandover(actor: Actor, handoverId: string, reason: string) {
  requireOwner(actor);
  await inTransaction(async (tx) => {
    await lock(tx, "handover", handoverId);
    const handover = await tx.salesHandover.findUniqueOrThrow({ where: { id: handoverId } });
    if (handover.status === "CANCELLED") return;
    if (handover.status === "CONFIRMED") {
      await reverseFinishedGoodsMovements(tx, actor.userId, { salesHandoverId: handoverId }, `Handover cancelled: ${reason}`);
    }
    await tx.salesHandover.update({ where: { id: handoverId }, data: { status: "CANCELLED", cancelledAt: new Date(), cancelReason: reason } });
    await writeAudit(tx, actor, "HANDOVER_CANCELLED", "SalesHandover", handoverId, { old: { status: handover.status }, new: { reason } });
  });
  return getHandover(actor, handoverId);
}
