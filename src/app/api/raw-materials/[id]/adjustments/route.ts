import { route } from "@/lib/http/route";
import { adjustMaterialStock, adjustmentInput } from "@/modules/raw-materials/service";

export const POST = route({ body: adjustmentInput }, ({ actor, id, body }) => adjustMaterialStock(actor, id, body));
