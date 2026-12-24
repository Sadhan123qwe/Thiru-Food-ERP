import { route } from "@/lib/http/route";
import { createPurchase, createPurchaseInput, listPurchases, purchaseQuery } from "@/modules/purchases/service";

export const GET = route({ query: purchaseQuery }, ({ actor, query }) => listPurchases(actor, query));
export const POST = route({ body: createPurchaseInput, status: 201 }, ({ actor, body }) => createPurchase(actor, body));
