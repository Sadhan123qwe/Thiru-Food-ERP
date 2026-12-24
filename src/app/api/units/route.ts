import { route } from "@/lib/http/route";
import { createUnit, listUnits, unitInput } from "@/modules/units/service";

export const GET = route({ role: "ANY" }, () => listUnits());
export const POST = route({ body: unitInput, status: 201 }, ({ actor, body }) => createUnit(actor, body));
