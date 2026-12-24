import { route } from "@/lib/http/route";
import { createSupplier, listSuppliers, supplierInput, supplierQuery } from "@/modules/suppliers/service";

export const GET = route({ query: supplierQuery }, ({ actor, query }) => listSuppliers(actor, query));
export const POST = route({ body: supplierInput, status: 201 }, ({ actor, body }) => createSupplier(actor, body));
