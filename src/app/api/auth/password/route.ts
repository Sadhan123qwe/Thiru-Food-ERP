import { route } from "@/lib/http/route";
import { SESSION_COOKIE } from "@/lib/auth/session";
import { changePassword, changePasswordInput } from "@/modules/auth/service";

export const POST = route({ role: "ANY", body: changePasswordInput }, ({ actor, body, req }) =>
  changePassword(actor, body, req.cookies.get(SESSION_COOKIE)?.value),
);
