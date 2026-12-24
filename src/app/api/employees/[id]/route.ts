import { route } from "@/lib/http/route";
import { getEmployee, updateEmployee, updateEmployeeInput } from "@/modules/employees/service";

export const GET = route({}, ({ actor, id }) => getEmployee(actor, id));
export const PATCH = route({ body: updateEmployeeInput }, ({ actor, id, body }) => updateEmployee(actor, id, body));
