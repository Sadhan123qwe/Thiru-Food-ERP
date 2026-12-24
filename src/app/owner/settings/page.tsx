import type { Metadata } from "next";
import { ConfirmAction } from "@/components/forms/confirm-action";
import { PasswordForm } from "@/components/forms/password-form";
import { PageHeader, TextLink } from "@/components/shared/page";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { TBody, THead, Table, Td, Th } from "@/components/ui/table";
import { ownerPage } from "@/lib/auth/page";
import { formatNumber } from "@/lib/format";
import { getSettings } from "@/modules/settings/service";
import { listUnits } from "@/modules/units/service";
import { BusinessForm, UnitDialog } from "./settings-forms";

export const metadata: Metadata = { title: "Settings" };

const DIMENSION = { MASS: "Weight", VOLUME: "Volume", COUNT: "Count" } as const;
const BASE = { MASS: "g", VOLUME: "ml", COUNT: "pc" } as const;

export default async function SettingsPage() {
  await ownerPage();
  const [settings, units] = await Promise.all([getSettings(), listUnits()]);
  return (
    <>
      <PageHeader title="Settings" description={<>Everything that was changed, and by whom, is in the <TextLink href="/owner/settings/audit-log">audit log</TextLink>.</>} />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card><CardHeader title="Business" description="Shown in the menu, on the sign-in page and on printouts." /><CardBody><BusinessForm settings={{ businessName: settings.businessName, address: settings.address, phone: settings.phone }} /></CardBody></Card>
        <Card><CardHeader title="Your password" description="Other devices are signed out when you change it." /><CardBody><PasswordForm /></CardBody></Card>
        <Card className="lg:col-span-2">
          <CardHeader title="Measurement units" description="Add a unit for the way you buy, for example a 25 kg bag. Stock is always calculated in g, ml or pieces."><UnitDialog /></CardHeader>
          <Table>
            <THead><tr><Th>Unit</Th><Th>Measures</Th><Th numeric>Equals</Th><Th>Status</Th><Th><span className="sr-only">Actions</span></Th></tr></THead>
            <TBody>
              {units.map((u) => (
                <tr key={u.id}>
                  <Td><span className="font-medium">{u.name}</span> <span className="text-soft">{u.code}</span></Td><Td>{DIMENSION[u.dimension]}</Td><Td numeric>{formatNumber(u.conversionFactorToBase)} {BASE[u.dimension]}</Td><Td><StatusBadge status={u.isActive ? "ACTIVE" : "INACTIVE"} /></Td>
                  <Td className="text-right">{u.conversionFactorToBase.equals(1) ? <span className="text-sm text-soft">Base unit</span> : <ConfirmAction size="sm" variant="ghost" label={u.isActive ? "Deactivate" : "Activate"} title={`${u.isActive ? "Deactivate" : "Activate"} ${u.name}?`} description={u.isActive ? "It is no longer offered in forms. Existing records are not affected." : "It is offered in forms again."} path={`/api/units/${u.id}`} method="PATCH" body={{ isActive: !u.isActive }} confirmLabel={u.isActive ? "Deactivate" : "Activate"} success="Unit saved" />}</Td>
                </tr>
              ))}
            </TBody>
          </Table>
        </Card>
      </div>
    </>
  );
}
