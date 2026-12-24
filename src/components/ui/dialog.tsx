"use client";
import { Dialog as Radix } from "radix-ui";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";

export const Dialog = Radix.Root;
export const DialogTrigger = Radix.Trigger;
export const DialogClose = Radix.Close;

/** A sheet from the bottom on phones, a centred window on larger screens. */
export function DialogContent({
  title, description, wide, className, children,
}: { title: string; description?: React.ReactNode; wide?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <Radix.Portal>
      <Radix.Overlay className="fixed inset-0 z-40 bg-ink/45 print:hidden" />
      <Radix.Content
        {...(description ? {} : { "aria-describedby": undefined })}
        className={cn(
          "fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] flex-col rounded-t-card bg-canvas shadow-xl",
          "sm:inset-x-auto sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:w-[calc(100vw-2rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-card",
          wide ? "sm:max-w-3xl" : "sm:max-w-lg",
          className,
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b px-5 py-4">
          <div className="min-w-0">
            <Radix.Title className="font-display text-[1.75rem] leading-tight text-brand">{title}</Radix.Title>
            {description ? <Radix.Description className="mt-1 text-sm text-soft">{description}</Radix.Description> : null}
          </div>
          <Radix.Close className="-mr-2 grid size-10 shrink-0 place-items-center rounded-full text-soft hover:bg-brand/10" aria-label="Close">
            <X className="size-5" />
          </Radix.Close>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
      </Radix.Content>
    </Radix.Portal>
  );
}
