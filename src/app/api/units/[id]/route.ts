import { route } from "@/lib/http/route";
import { setUnitActive, unitStatusInput } from "@/modules/units/service";

export const PATCH = route({ body: unitStatusInput }, ({ actor, id, body }) => setUnitActive(actor, id, body.isActive));
