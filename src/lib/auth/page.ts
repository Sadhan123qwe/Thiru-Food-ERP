import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Actor } from "./actor";
import { SESSION_COOKIE, actorFromToken } from "./session";

/** One lookup per request, however many components ask. */
export const currentActor = cache(async (): Promise<Actor | null> => {
  const store = await cookies();
  return actorFromToken(store.get(SESSION_COOKIE)?.value);
});

export const homeFor = (actor: Actor) => (actor.role === "OWNER" ? "/owner/dashboard" : "/employee/dashboard");

export async function ownerPage(): Promise<Actor> {
  const actor = await currentActor();
  if (!actor) redirect("/login");
  if (actor.role !== "OWNER") redirect(homeFor(actor));
  return actor;
}

export async function employeePage(): Promise<Actor> {
  const actor = await currentActor();
  if (!actor) redirect("/login");
  if (actor.role !== "EMPLOYEE") redirect(homeFor(actor));
  return actor;
}
