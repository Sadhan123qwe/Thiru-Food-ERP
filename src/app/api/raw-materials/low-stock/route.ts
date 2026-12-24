import { route } from "@/lib/http/route";
import { lowStockMaterials } from "@/modules/raw-materials/service";

export const GET = route({}, ({ actor }) => lowStockMaterials(actor));
