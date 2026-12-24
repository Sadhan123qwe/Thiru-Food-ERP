"use client";
import { createContext, use, useId } from "react";
import { cn } from "@/lib/cn";

/** Messages from the API, keyed by field path such as "items.0.quantity". */
export const FieldErrors = createContext<Record<string, string>>({});

interface FieldState {
  id: string;
  name?: string;
  invalid: boolean;
  describedBy?: string;
  required?: boolean;
}
const FieldContext = createContext<FieldState | null>(null);

export function Field({
  name, label, hint, required, className, children, hideLabel, error: ownError,
}: {
  name?: string;
  label: string;
  hint?: React.ReactNode;
  required?: boolean;
  className?: string;
  hideLabel?: boolean;
  error?: string;
  children: React.ReactNode;
}) {
  const id = useId();
  const errors = use(FieldErrors);
  const error = ownError ?? (name ? errors[name] : undefined);
  const messageId = error || hint ? `${id}-message` : undefined;
  return (
    <div className={cn("min-w-0 space-y-1.5", className)}>
      <label htmlFor={id} className={hideLabel ? "sr-only" : "block text-sm font-medium"}>
        {label}
        {required && !hideLabel ? <span className="text-bad" aria-hidden> *</span> : null}
      </label>
      <FieldContext value={{ id, name, invalid: Boolean(error), describedBy: messageId, required }}>{children}</FieldContext>
      {error ? (
        <p id={messageId} role="alert" className="text-sm text-bad">{error}</p>
      ) : hint ? (
        <p id={messageId} className="text-sm text-soft">{hint}</p>
      ) : null}
    </div>
  );
}

function useFieldProps() {
  const field = use(FieldContext);
  return field
    ? { id: field.id, name: field.name, required: field.required, "aria-invalid": field.invalid || undefined, "aria-describedby": field.describedBy }
    : {};
}

const control =
  "w-full rounded-control border border-line-strong bg-surface px-3.5 text-base sm:text-sm placeholder:text-soft/70 aria-invalid:border-bad disabled:bg-sunken disabled:text-soft";

export function Input({ className, ...props }: React.ComponentProps<"input">) {
  return <input {...useFieldProps()} className={cn(control, "h-11", props.type === "number" && "tabular-nums", className)} {...props} />;
}

/** Decimal entry that opens the number keypad on phones without float side effects. */
export function NumberInput({ className, whole, ...props }: React.ComponentProps<"input"> & { whole?: boolean }) {
  return (
    <input
      {...useFieldProps()}
      type="text"
      inputMode={whole ? "numeric" : "decimal"}
      autoComplete="off"
      pattern={whole ? "[0-9]*" : "[0-9]*[.]?[0-9]*"}
      title={whole ? "Whole numbers only" : "Numbers only"}
      className={cn(control, "h-11 text-right tabular-nums", className)}
      {...props}
    />
  );
}

export function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return <textarea {...useFieldProps()} rows={3} className={cn(control, "py-2 leading-relaxed", className)} {...props} />;
}

export function Select({ className, ...props }: React.ComponentProps<"select">) {
  return <select {...useFieldProps()} className={cn(control, "h-11 pr-8", className)} {...props} />;
}

export function Checkbox({ label, className, ...props }: React.ComponentProps<"input"> & { label: React.ReactNode }) {
  return (
    <label className={cn("flex min-h-10 items-center gap-2.5 text-sm", className)}>
      <input type="checkbox" className="size-4.5 shrink-0 accent-brand" {...props} />
      <span>{label}</span>
    </label>
  );
}
