import { EmployeeShell } from "@/components/layout/employee-shell";
import { employeePage } from "@/lib/auth/page";
import { getSettings } from "@/modules/settings/service";

export default async function EmployeeLayout({ children }: { children: React.ReactNode }) {
  // First, so that the build sees a per-user page and never needs a database.
  const actor = await employeePage();
  const settings = await getSettings();
  return <EmployeeShell businessName={settings.businessName} userName={actor.name}>{children}</EmployeeShell>;
}
