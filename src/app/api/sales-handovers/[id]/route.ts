import { route } from "@/lib/http/route";
import { getHandover, handoverInput, updateHandover } from "@/modules/sales-handover/service";

export const GET = route({}, ({ actor, id }) => getHandover(actor, id));
export const PATCH = route({ body: handoverInput }, ({ actor, id, body }) => updateHandover(actor, id, body));
