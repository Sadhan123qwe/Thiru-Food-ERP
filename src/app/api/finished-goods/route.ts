import { route } from "@/lib/http/route";
import { finishedQuery, listFinishedGoods } from "@/modules/finished-goods/service";

export const GET = route({ query: finishedQuery }, ({ actor, query }) => listFinishedGoods(actor, query));
