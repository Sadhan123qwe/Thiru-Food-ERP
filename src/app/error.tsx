"use client";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="grid min-h-[70dvh] place-items-center px-6 text-center">
      <div>
        <h1 className="font-display text-4xl text-brand">This page could not be loaded</h1>
        <p className="mt-2 text-soft">Your data is safe. Check the connection and try again.{error.digest ? ` Reference: ${error.digest}` : ""}</p>
        <Button className="mt-5" onClick={reset}>Try again</Button>
      </div>
    </main>
  );
}
