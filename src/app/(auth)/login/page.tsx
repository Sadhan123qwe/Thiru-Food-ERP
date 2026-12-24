import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Leaves } from "@/components/brand/leaves";
import { Logo } from "@/components/brand/logo";
import { currentActor, homeFor } from "@/lib/auth/page";
import { hasOwner } from "@/modules/auth/service";
import { getSettings } from "@/modules/settings/service";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage() {
  const actor = await currentActor();
  if (actor) redirect(homeFor(actor));
  const [{ businessName }, ready] = await Promise.all([getSettings(), hasOwner()]);
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <Leaves place="login" />
      <div className="w-full max-w-sm">
        <Logo name={businessName} className="mx-auto w-76 animate-reveal" />
        <div className="glass mt-8 animate-rise rounded-card border p-6">
          <h1 className="mb-4 text-center font-display text-4xl leading-none text-brand">Sign in</h1>
          {ready ? <><LoginForm /><p className="mt-4 text-center text-sm text-soft">Forgot your password? The owner can set a new one.</p></> : (
            <p className="text-sm">No owner account exists yet. Run <code className="rounded bg-sunken px-1.5 py-0.5">npm run setup:owner</code> on the server, then reload this page.</p>
          )}
        </div>
        </div>
    </main>
  );
}
