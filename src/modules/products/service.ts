import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { notFound } from "@/domain/errors";
import { requireOwner, type Actor } from "@/lib/auth/actor";
import { db, inTransaction } from "@/lib/db";
import { pageArgs } from "@/lib/pagination";
import { enumFilter, id, optionalMoney, optionalText, pageQuery, positiveQuantity, requiredText, searchText } from "@/lib/validation";
import { writeAudit } from "@/modules/audit/service";
import { nextCode } from "@/modules/numbering/service";
import { unitMap } from "@/modules/units/service";

const fields = {
  productName: requiredText("Product name", 150),
  category: optionalText(80),
  description: optionalText(),
  packetSize: positiveQuantity,
  packetSizeUnitId: id,
  sellingPrice: optionalMoney,
  status: z.enum(["ACTIVE", "INACTIVE"]).default("ACTIVE"),
};
export const createProductInput = z.object({ ...fields, productCode: optionalText(30) });
export const updateProductInput = z.object({ ...fields, productCode: requiredText("Product code", 30) });
export const productQuery = z.object({ ...pageQuery, q: searchText, status: enumFilter(["ACTIVE", "INACTIVE"]) });

export async function listProducts(actor: Actor, query: Partial<z.output<typeof productQuery>> = {}) {
  requireOwner(actor);
  const { page, pageSize, skip, take } = pageArgs(query);
  const where: Prisma.ProductWhereInput = {
    status: query.status,
    OR: query.q
      ? [
          { productName: { contains: query.q, mode: "insensitive" } },
          { productCode: { contains: query.q, mode: "insensitive" } },
          { category: { contains: query.q, mode: "insensitive" } },
        ]
      : undefined,
  };
  const [rows, total] = await Promise.all([
    db.product.findMany({
      where,
      orderBy: [{ status: "asc" }, { productName: "asc" }],
      skip,
      take,
      include: {
        packetSizeUnit: true,
        finishedGoodsBalance: true,
        recipeVersions: { where: { status: "ACTIVE" }, select: { id: true, versionNumber: true } },
      },
    }),
    db.product.count({ where }),
  ]);
  return { rows, total, page, pageSize };
}

/** Active products for planning; `recipe` is null when none has been activated yet. */
export async function productOptions(actor: Actor) {
  requireOwner(actor);
  const products = await db.product.findMany({
    where: { status: "ACTIVE" },
    orderBy: { productName: "asc" },
    select: {
      id: true,
      productName: true,
      finishedGoodsBalance: { select: { availablePackets: true } },
      recipeVersions: { where: { status: "ACTIVE" }, select: { versionNumber: true } },
    },
  });
  return products.map((product) => ({
    id: product.id,
    productName: product.productName,
    available: product.finishedGoodsBalance?.availablePackets ?? 0,
    recipeVersion: product.recipeVersions[0]?.versionNumber ?? null,
  }));
}

export async function getProduct(actor: Actor, productId: string) {
  requireOwner(actor);
  const product = await db.product.findUnique({
    where: { id: productId },
    include: { packetSizeUnit: true, finishedGoodsBalance: true },
  });
  if (!product) throw notFound("This product");
  return product;
}

export async function createProduct(actor: Actor, input: z.output<typeof createProductInput>) {
  requireOwner(actor);
  return inTransaction(async (tx) => {
    await unitMap(tx, [input.packetSizeUnitId]);
    const productCode =
      input.productCode ??
      (await nextCode(tx, "PRD", async (code) => (await tx.product.count({ where: { productCode: code } })) > 0));
    const product = await tx.product.create({ data: { ...input, productCode, finishedGoodsBalance: { create: {} } } });
    await writeAudit(tx, actor, "PRODUCT_CREATED", "Product", product.id, { new: { ...input, productCode } });
    return product;
  });
}

export async function updateProduct(actor: Actor, productId: string, input: z.output<typeof updateProductInput>) {
  requireOwner(actor);
  return inTransaction(async (tx) => {
    await unitMap(tx, [input.packetSizeUnitId]);
    const before = await tx.product.findUnique({ where: { id: productId } });
    if (!before) throw notFound("This product");
    const product = await tx.product.update({ where: { id: productId }, data: input });
    await writeAudit(tx, actor, "PRODUCT_UPDATED", "Product", productId, { old: before, new: input });
    return product;
  });
}
