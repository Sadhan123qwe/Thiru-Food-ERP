import { redirect } from "next/navigation";
import { currentActor, homeFor } from "@/lib/auth/page";

export default async function Home() {
  const actor = await currentActor();
  redirect(actor ? homeFor(actor) : "/login");
}
