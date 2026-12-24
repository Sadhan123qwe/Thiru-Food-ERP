import { route } from "@/lib/http/route";
import { createTeam, listTeams, teamInput } from "@/modules/teams/service";

export const GET = route({}, ({ actor }) => listTeams(actor));
export const POST = route({ body: teamInput, status: 201 }, ({ actor, body }) => createTeam(actor, body));
