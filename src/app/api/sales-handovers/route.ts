import { route } from "@/lib/http/route";
import { createHandover, createHandoverInput, handoverQuery, listHandovers } from "@/modules/sales-handover/service";

export const GET = route({ query: handoverQuery }, ({ actor, query }) => listHandovers(actor, query));
export const POST = route({ body: createHandoverInput, status: 201 }, ({ actor, body }) => createHandover(actor, body));
