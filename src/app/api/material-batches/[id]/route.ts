import { route } from "@/lib/http/route";
import { getBatch, updateBatch, updateBatchInput } from "@/modules/material-batches/service";

export const GET = route({}, ({ actor, id }) => getBatch(actor, id));
export const PATCH = route({ body: updateBatchInput }, ({ actor, id, body }) => updateBatch(actor, id, body));
