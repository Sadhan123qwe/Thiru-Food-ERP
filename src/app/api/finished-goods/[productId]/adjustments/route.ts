import { route } from "@/lib/http/route";
import { adjustFinishedGoods, finishedAdjustmentInput } from "@/modules/finished-goods/service";

export const POST = route({ body: finishedAdjustmentInput }, ({ actor, id, body }) => adjustFinishedGoods(actor, id, body));
