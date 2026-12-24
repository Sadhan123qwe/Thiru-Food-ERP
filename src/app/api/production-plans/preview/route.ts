import { route } from "@/lib/http/route";
import { previewInput, previewRequirements } from "@/modules/production-plans/service";

export const POST = route({ body: previewInput }, ({ actor, body }) => previewRequirements(actor, body));
