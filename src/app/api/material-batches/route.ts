import { route } from "@/lib/http/route";
import { batchQuery, listBatches } from "@/modules/material-batches/service";

export const GET = route({ query: batchQuery }, ({ actor, query }) => listBatches(actor, query));
