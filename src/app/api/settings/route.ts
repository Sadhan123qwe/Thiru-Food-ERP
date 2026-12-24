import { route } from "@/lib/http/route";
import { getSettings, settingsInput, updateSettings } from "@/modules/settings/service";

export const GET = route({}, () => getSettings());
export const PATCH = route({ body: settingsInput }, ({ actor, body }) => updateSettings(actor, body));
