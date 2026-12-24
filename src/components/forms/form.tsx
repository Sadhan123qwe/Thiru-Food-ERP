"use client";
import { useState } from "react";
import { CircleAlert, LoaderCircle } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { FieldErrors } from "@/components/ui/field";
import type { ApiError } from "@/lib/http/client";
import { newRequestKey } from "@/lib/request-key";
import { useAction } from "./use-action";

export function FormError({ error, fields }: { error: ApiError | null; fields?: Record<string, string> }) {
  if (!error) return null;
  const extra = Object.values(fields ?? {});
  return (
    <div role="alert" className="flex gap-2.5 rounded-control bg-bad-tint px-3.5 py-3 text-sm text-bad">
      <CircleAlert className="mt-0.5 size-4 shrink-0" />
      <div>
        <p className="font-medium">{error.message}</p>
        {extra.length > 0 && extra.length <= 3 ? <p className="mt-0.5">{[...new Set(extra)].join(" ")}</p> : null}
      </div>
    </div>
  );
}

export function SubmitButton({ pending, children, ...props }: ButtonProps & { pending: boolean }) {
  return (
    <Button type="submit" disabled={pending || props.disabled} {...props}>
      {pending ? <LoaderCircle className="animate-spin" /> : null}
      {children}
    </Button>
  );
}

export type FormValues = Record<string, string>;

/** Button that opens a small form in a dialog. Stays open, with messages, when the API refuses. */
export function FormDialog({
  trigger, triggerProps, title, description, submitLabel = "Save", submitDisabled, success, wide, danger, onSubmit, children,
}: {
  trigger: React.ReactNode;
  triggerProps?: ButtonProps;
  title: string;
  description?: React.ReactNode;
  submitLabel?: string;
  submitDisabled?: boolean;
  success?: string;
  wide?: boolean;
  danger?: boolean;
  onSubmit: (values: FormValues, context: { requestKey: string; form: FormData }) => Promise<unknown>;
  children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [requestKey, setRequestKey] = useState("");
  const { run, reset, pending, errors, error } = useAction();

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) {
          reset();
          setRequestKey(newRequestKey());
        }
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="secondary" {...triggerProps}>{trigger}</Button>
      </DialogTrigger>
      <DialogContent title={title} description={description} wide={wide}>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const values = Object.fromEntries([...form].filter((entry): entry is [string, string] => typeof entry[1] === "string"));
            void run(() => onSubmit(values, { requestKey, form }), { success, onSuccess: () => setOpen(false) });
          }}
          className="space-y-4"
        >
          <FieldErrors value={errors}>{children}</FieldErrors>
          <FormError error={error} />
          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <DialogClose asChild><Button variant="ghost">Close</Button></DialogClose>
            <SubmitButton pending={pending} disabled={pending || submitDisabled} variant={danger ? "danger" : "primary"}>{submitLabel}</SubmitButton>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
