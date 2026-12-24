import { route } from "@/lib/http/route";


export const GET = route({ role: "ANY" }, async ({ actor }) => ({ name: actor.name, username: actor.username, role: actor.role }));
