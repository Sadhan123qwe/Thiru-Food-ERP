import { route } from "@/lib/http/route";
import { createOrder, createOrderInput, listOrders, orderQuery } from "@/modules/production-orders/service";

export const GET = route({ query: orderQuery }, ({ actor, query }) => listOrders(actor, query));
export const POST = route({ body: createOrderInput, status: 201 }, ({ actor, body }) => createOrder(actor, body));
