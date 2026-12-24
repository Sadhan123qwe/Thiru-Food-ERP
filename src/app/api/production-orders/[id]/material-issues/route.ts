import { route } from "@/lib/http/route";
import { createIssue, issueInput, listIssues } from "@/modules/material-issues/service";

export const GET = route({}, ({ actor, id }) => listIssues(actor, id));
export const POST = route({ body: issueInput, status: 201 }, ({ actor, id, body }) => createIssue(actor, id, body));
