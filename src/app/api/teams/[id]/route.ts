import { route } from "@/lib/http/route";
import { getTeam, teamInput, updateTeam } from "@/modules/teams/service";

export const GET = route({}, ({ actor, id }) => getTeam(actor, id));
export const PATCH = route({ body: teamInput }, ({ actor, id, body }) => updateTeam(actor, id, body));
