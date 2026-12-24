import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { conflict, invalid, notFound } from "@/domain/errors";
import { assertSameDimension, toBase } from "@/domain/units";
import { requireOwner, type Actor } from "@/lib/auth/actor";
import { db, inTransaction, type Tx } from "@/lib/db";
import { pageArgs } from "@/lib/pagination";
import { enumFilter, id, nonNegativeQuantity, optionalId, optionalText, pageQuery, positiveQuantity, searchText } from "@/lib/validation";
import { writeAudit } from "@/modules/audit/service";
import { unitMap } from "@/modules/units/service";
import { lock } from "@/services/locks";

const ingredientInput = z.object({
  rawMaterialId: id,
  quantityPerPacket: positiveQuantity,
  unitId: id,
  preparationNotes: optionalText(300),
});
export const recipeInput = z.object({
  preparationInstructions: optionalText(5000),
  mixingInstructions: optionalText(5000),
  packagingInstructions: optionalText(5000),
  yieldPerPacket: z.union([z.literal(""), z.null(), nonNegativeQuantity]).optional().transform((v) => (v && Number(v) > 0 ? v : null)),
  yieldUnitId: optionalId,
  /** A draft may be saved without ingredients; activation needs at least one. */
  ingredients: z.array(ingredientInput).max(60),
  activate: z.boolean().default(false),
});
export const RECIPE_STATUSES = ["DRAFT", "ACTIVE", "ARCHIVED"] as const;
export const recipeQuery = z.object({ ...pageQuery, q: searchText, status: enumFilter(RECIPE_STATUSES) });

const full = {
  product: { include: { packetSizeUnit: true } },
  yieldUnit: true,
  createdBy: { select: { name: true } },
  ingredients: { orderBy: { sequence: "asc" }, include: { unit: true, rawMaterial: { include: { baseUnit: true } } } },
  _count: { select: { productionOrders: true } },
} satisfies Prisma.RecipeVersionInclude;

export async function listRecipes(actor: Actor, query: Partial<z.output<typeof recipeQuery>> = {}) {
  requireOwner(actor);
  const { page, pageSize, skip, take } = pageArgs(query);
  const where: Prisma.RecipeVersionWhereInput = {
    status: query.status,
    product: query.q ? { productName: { contains: query.q, mode: "insensitive" } } : undefined,
  };
  const [rows, total] = await Promise.all([
    db.recipeVersion.findMany({
      where,
      orderBy: [{ product: { productName: "asc" } }, { versionNumber: "desc" }],
      skip,
      take,
      include: { product: { select: { id: true, productName: true } }, _count: { select: { ingredients: true, productionOrders: true } } },
    }),
    db.recipeVersion.count({ where }),
  ]);
  return { rows, total, page, pageSize };
}

export async function listProductRecipes(actor: Actor, productId: string) {
  requireOwner(actor);
  return db.recipeVersion.findMany({ where: { productId }, orderBy: { versionNumber: "desc" }, include: full });
}

export async function getRecipe(actor: Actor, recipeId: string) {
  requireOwner(actor);
  const recipe = await db.recipeVersion.findUnique({ where: { id: recipeId }, include: full });
  if (!recipe) throw notFound("This recipe");
  return recipe;
}

async function buildIngredients(tx: Tx, ingredients: z.output<typeof ingredientInput>[]) {
  const materials = await tx.rawMaterial.findMany({
    where: { id: { in: ingredients.map((i) => i.rawMaterialId) } },
    include: { baseUnit: true },
  });
  const byId = new Map(materials.map((m) => [m.id, m]));
  const units = await unitMap(tx, ingredients.map((i) => i.unitId));
  const seen = new Set<string>();
  return ingredients.map((ingredient, index) => {
    const material = byId.get(ingredient.rawMaterialId);
    if (!material) throw invalid("UNKNOWN_MATERIAL", "A selected ingredient does not exist.");
    if (seen.has(material.id)) throw invalid("DUPLICATE_INGREDIENT", `${material.materialName} is listed twice. Combine the quantities.`);
    seen.add(material.id);
    const unit = units.get(ingredient.unitId)!;
    assertSameDimension(unit, material.baseUnit);
    const base = toBase(ingredient.quantityPerPacket, unit);
    if (base.isZero()) throw invalid("INVALID_QUANTITY", `${material.materialName}: the quantity is too small.`);
    return { ...ingredient, quantityPerPacketBase: base.toFixed(4), sequence: index + 1 };
  });
}

const header = (input: z.output<typeof recipeInput>) => {
  if (input.yieldPerPacket && !input.yieldUnitId) throw invalid("YIELD_UNIT", "Choose a unit for the yield per packet.");
  return {
    preparationInstructions: input.preparationInstructions,
    mixingInstructions: input.mixingInstructions,
    packagingInstructions: input.packagingInstructions,
    yieldPerPacket: input.yieldPerPacket,
    yieldUnitId: input.yieldPerPacket ? input.yieldUnitId : null,
  };
};

export async function createRecipe(actor: Actor, productId: string, input: z.output<typeof recipeInput>) {
  requireOwner(actor);
  const recipeId = await inTransaction(async (tx) => {
    await lock(tx, "product", productId); // Serialises version numbers.
    const latest = await tx.recipeVersion.aggregate({ where: { productId }, _max: { versionNumber: true } });
    const recipe = await tx.recipeVersion.create({
      data: {
        ...header(input),
        productId,
        versionNumber: (latest._max.versionNumber ?? 0) + 1,
        createdById: actor.userId,
        ingredients: { create: await buildIngredients(tx, input.ingredients) },
      },
    });
    await writeAudit(tx, actor, "RECIPE_CREATED", "RecipeVersion", recipe.id, { new: { productId, versionNumber: recipe.versionNumber, ...input } });
    if (input.activate) await activateInside(tx, actor, recipe.id, productId);
    return recipe.id;
  });
  return getRecipe(actor, recipeId);
}

export async function updateRecipe(actor: Actor, recipeId: string, input: z.output<typeof recipeInput>) {
  requireOwner(actor);
  const { productId } = await getRecipe(actor, recipeId);
  await inTransaction(async (tx) => {
    await lock(tx, "product", productId);
    await lock(tx, "recipe", recipeId);
    const recipe = await tx.recipeVersion.findUniqueOrThrow({ where: { id: recipeId }, include: { ingredients: true } });
    if (recipe.status !== "DRAFT") {
      throw conflict("RECIPE_FROZEN", "An activated recipe cannot be changed. Create a new version instead.");
    }
    const ingredients = await buildIngredients(tx, input.ingredients);
    await tx.recipeIngredient.deleteMany({ where: { recipeVersionId: recipeId } });
    await tx.recipeVersion.update({ where: { id: recipeId }, data: { ...header(input), ingredients: { create: ingredients } } });
    await writeAudit(tx, actor, "RECIPE_UPDATED", "RecipeVersion", recipeId, { old: recipe, new: input });
    if (input.activate) await activateInside(tx, actor, recipeId, productId);
  });
  return getRecipe(actor, recipeId);
}

async function activateInside(tx: Tx, actor: Actor, recipeId: string, productId: string): Promise<void> {
  await lock(tx, "recipe", recipeId);
  const recipe = await tx.recipeVersion.findUniqueOrThrow({ where: { id: recipeId }, include: { ingredients: true } });
  if (recipe.status === "ACTIVE") return;
  if (recipe.status === "ARCHIVED") {
    throw conflict("RECIPE_ARCHIVED", "An old version cannot be activated again. Create a new version from it.");
  }
  if (recipe.ingredients.length === 0) throw invalid("NO_INGREDIENTS", "Add at least one ingredient before activating the recipe.");
  await tx.recipeVersion.updateMany({ where: { productId, status: "ACTIVE" }, data: { status: "ARCHIVED" } });
  await tx.recipeVersion.update({ where: { id: recipeId }, data: { status: "ACTIVE", effectiveFrom: new Date() } });
  await writeAudit(tx, actor, "RECIPE_ACTIVATED", "RecipeVersion", recipeId, { new: { versionNumber: recipe.versionNumber } });
}

export async function activateRecipe(actor: Actor, recipeId: string) {
  requireOwner(actor);
  const { productId } = await getRecipe(actor, recipeId);
  await inTransaction(async (tx) => {
    await lock(tx, "product", productId);
    await activateInside(tx, actor, recipeId, productId);
  });
  return getRecipe(actor, recipeId);
}

/** Drafts were never used by an order, so they may be removed. */
export async function discardRecipeDraft(actor: Actor, recipeId: string): Promise<void> {
  requireOwner(actor);
  await inTransaction(async (tx) => {
    await lock(tx, "recipe", recipeId);
    const recipe = await tx.recipeVersion.findUniqueOrThrow({ where: { id: recipeId } });
    if (recipe.status !== "DRAFT") throw conflict("RECIPE_FROZEN", "Only a draft can be discarded.");
    await tx.recipeIngredient.deleteMany({ where: { recipeVersionId: recipeId } });
    await tx.recipeVersion.delete({ where: { id: recipeId } });
    await writeAudit(tx, actor, "RECIPE_DISCARDED", "RecipeVersion", recipeId, { old: recipe });
  });
}
