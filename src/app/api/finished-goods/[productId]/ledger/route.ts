import { route } from "@/lib/http/route";
import { finishedLedger, finishedLedgerQuery } from "@/modules/finished-goods/service";

export const GET = route({ query: finishedLedgerQuery }, ({ actor, id, query }) => finishedLedger(actor, { ...query, productId: id }));
