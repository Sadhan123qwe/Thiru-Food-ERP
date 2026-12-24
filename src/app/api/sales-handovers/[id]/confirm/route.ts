import { route } from "@/lib/http/route";
import { confirmHandover } from "@/modules/sales-handover/service";

export const POST = route({}, ({ actor, id }) => confirmHandover(actor, id));
