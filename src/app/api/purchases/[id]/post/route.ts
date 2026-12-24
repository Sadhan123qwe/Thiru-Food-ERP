import { route } from "@/lib/http/route";
import { postPurchase } from "@/modules/purchases/service";

export const POST = route({}, ({ actor, id }) => postPurchase(actor, id));
