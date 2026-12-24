import { route } from "@/lib/http/route";
import { createEmployee, createEmployeeInput, employeeQuery, listEmployees } from "@/modules/employees/service";

export const GET = route({ query: employeeQuery }, ({ actor, query }) => listEmployees(actor, query));
export const POST = route({ body: createEmployeeInput, status: 201 }, ({ actor, body }) => createEmployee(actor, body));
