import type { Prisma } from "@/generated/prisma/client";
import type { Actor } from "@/lib/auth/actor";
import type { Tx } from "@/lib/db";
import { nextDocumentNumber } from "@/modules/numbering/service";

type BatchInput = Pick<
  Prisma.MaterialBatchUncheckedCreateInput,
  "rawMaterialId" | "purchaseItemId" | "supplierBatchNumber" | "receivedDate" | "expiryDate" | "receivedQuantityBase" | "totalPrice" | "notes"
>;

/** A batch starts empty; the stock movement that follows fills it. */
export async function createBatch(tx: Tx, actor: Actor, input: BatchInput) {
  return tx.materialBatch.create({ data: { ...input, batchNumber: await nextDocumentNumber(tx, "BAT"), createdById: actor.userId } });
}
