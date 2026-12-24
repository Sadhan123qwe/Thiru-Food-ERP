import { route } from "@/lib/http/route";
import { loginDetails, setEmployeeLogin } from "@/modules/employees/service";

export const POST = route({ body: loginDetails }, ({ actor, id, body }) => setEmployeeLogin(actor, id, body));
