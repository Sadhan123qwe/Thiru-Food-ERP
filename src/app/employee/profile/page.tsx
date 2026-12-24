import type { Metadata } from "next";
import { PasswordForm } from "@/components/forms/password-form";
import { LogoutButton } from "@/components/layout/logout-button";
import { Card, CardBody, CardHeader, Details } from "@/components/ui/card";
import { employeePage } from "@/lib/auth/page";

export const metadata: Metadata = { title: "My profile" };

export default async function ProfilePage() {
  const actor = await employeePage();
  return (
    <div className="space-y-5">
      <h1 className="font-display text-4xl leading-none text-brand">My profile</h1>
      <Card><CardBody className="pt-5"><Details className="sm:grid-cols-2 lg:grid-cols-2" items={[["Name", actor.name], ["Username", actor.username]]} /></CardBody></Card>
      <Card><CardHeader title="Change password" /><CardBody><PasswordForm /></CardBody></Card>
      <LogoutButton variant="secondary" size="lg" className="w-full" />
    </div>
  );
}
