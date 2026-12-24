import { route } from "@/lib/http/route";
import { postIssue } from "@/modules/material-issues/service";

export const POST = route({}, ({ actor, id }) => postIssue(actor, id));
