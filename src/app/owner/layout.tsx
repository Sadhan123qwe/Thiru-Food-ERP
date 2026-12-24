import { OwnerShell } from "@/components/layout/owner-shell";
import { ownerPage } from "@/lib/auth/page";
import { getSettings } from "@/modules/settings/service";

export default async function OwnerLayout({ children }: { children: React.ReactNode }) {
  // First, so that the build sees a per-user page and never needs a database.
  const actor = await ownerPage();
  const settings = await getSettings();
  return <OwnerShell businessName={settings.businessName} userName={actor.name}>{children}</OwnerShell>;
}
