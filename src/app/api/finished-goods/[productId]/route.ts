import { route } from "@/lib/http/route";
import { getFinishedGoods } from "@/modules/finished-goods/service";

export const GET = route({}, ({ actor, id }) => getFinishedGoods(actor, id));
