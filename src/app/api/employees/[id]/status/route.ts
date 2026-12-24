import { route } from "@/lib/http/route";
import { employeeStatusInput, setEmployeeStatus } from "@/modules/employees/service";

export const PATCH = route({ body: employeeStatusInput }, ({ actor, id, body }) => setEmployeeStatus(actor, id, body.status));
