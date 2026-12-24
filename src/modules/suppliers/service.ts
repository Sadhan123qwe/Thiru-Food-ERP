import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { notFound } from "@/domain/errors";
import { requireOwner, type Actor } from "@/lib/auth/actor";
import { db, inTransaction } from "@/lib/db";
import { pageArgs } from "@/lib/pagination";
import { optionalText, pageQuery, requiredText, searchText } from "@/lib/validation";
import { writeAudit } from "@/modules/audit/service";

export const supplierInput = z.object({
  supplierName: requiredText("Supplier name", 150),
  contactPerson: optionalText(120),
  phone: optionalText(30),
  email: z.union([z.literal(""), z.null(), z.email("Enter a valid e-mail address.")]).optional().transform((v) => v || null),
  address: optionalText(300),
  notes: optionalText(),
  isActive: z.boolean().default(true),
});
export const supplierQuery = z.object({ ...pageQuery, q: searchText });

export async function listSuppliers(actor: Actor, query: Partial<z.output<typeof supplierQuery>> = {}) {
  requireOwner(actor);
  const { page, pageSize, skip, take } = pageArgs(query);
  const where: Prisma.SupplierWhereInput = query.q
    ? {
        OR: [
          { supplierName: { contains: query.q, mode: "insensitive" } },
          { contactPerson: { contains: query.q, mode: "insensitive" } },
          { phone: { contains: query.q } },
        ],
      }
    : {};
  const [rows, total] = await Promise.all([
    db.supplier.findMany({
      where,
      orderBy: [{ isActive: "desc" }, { supplierName: "asc" }],
      skip,
      take,
      include: { _count: { select: { purchases: { where: { status: "POSTED" } } } } },
    }),
    db.supplier.count({ where }),
  ]);
  return { rows, total, page, pageSize };
}

export async function activeSuppliers(actor: Actor) {
  requireOwner(actor);
  return db.supplier.findMany({ where: { isActive: true }, orderBy: { supplierName: "asc" }, select: { id: true, supplierName: true } });
}

export async function getSupplier(actor: Actor, id: string) {
  requireOwner(actor);
  const supplier = await db.supplier.findUnique({ where: { id } });
  if (!supplier) throw notFound("This supplier");
  return supplier;
}

export async function createSupplier(actor: Actor, input: z.output<typeof supplierInput>) {
  requireOwner(actor);
  return inTransaction(async (tx) => {
    const supplier = await tx.supplier.create({ data: input });
    await writeAudit(tx, actor, "SUPPLIER_CREATED", "Supplier", supplier.id, { new: input });
    return supplier;
  });
}

export async function updateSupplier(actor: Actor, id: string, input: z.output<typeof supplierInput>) {
  requireOwner(actor);
  return inTransaction(async (tx) => {
    const before = await tx.supplier.findUnique({ where: { id } });
    if (!before) throw notFound("This supplier");
    const supplier = await tx.supplier.update({ where: { id }, data: input });
    await writeAudit(tx, actor, "SUPPLIER_UPDATED", "Supplier", id, { old: before, new: input });
    return supplier;
  });
}
