import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="grid min-h-[70dvh] place-items-center px-6 text-center">
      <div>
        <h1 className="font-display text-4xl text-brand">This page was not found</h1>
        <p className="mt-2 text-soft">It may have been removed, or you may not have access to it.</p>
        <Button asChild className="mt-5"><Link href="/">Go to the start page</Link></Button>
      </div>
    </main>
  );
}
