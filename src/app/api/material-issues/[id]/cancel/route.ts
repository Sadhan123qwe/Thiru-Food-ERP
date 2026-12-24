import { route } from "@/lib/http/route";
import { cancelIssue } from "@/modules/material-issues/service";
import { reasonInput } from "@/modules/production-orders/service";

export const POST = route({ body: reasonInput }, ({ actor, id, body }) => cancelIssue(actor, id, body.reason));
