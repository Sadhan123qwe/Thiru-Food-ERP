import { route } from "@/lib/http/route";
import { z } from "zod";
import { dateFilter } from "@/lib/validation";
import { ownerDashboard } from "@/modules/dashboard/service";

export const GET = route({ query: z.object({ date: dateFilter }) }, ({ actor, query }) => ownerDashboard(actor, query.date));
