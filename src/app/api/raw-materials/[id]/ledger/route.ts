import { route } from "@/lib/http/route";
import { ledgerQuery, materialLedger } from "@/modules/raw-materials/service";

export const GET = route({ query: ledgerQuery }, ({ actor, id, query }) => materialLedger(actor, { ...query, materialId: id }));
