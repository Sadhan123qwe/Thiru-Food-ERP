"use client";
import { useState } from "react";
import { FormError, SubmitButton } from "@/components/forms/form";
import { useAction } from "@/components/forms/use-action";
import { Field, FieldErrors, Input } from "@/components/ui/field";
import { api } from "@/lib/http/client";

export function PasswordForm() {
  const { run, pending, errors, error } = useAction();
  const [mismatch, setMismatch] = useState(false);
  return (
    <FieldErrors value={errors}>
      <form method="post" className="space-y-4" onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const { currentPassword, newPassword, repeat } = Object.fromEntries(new FormData(form));
        setMismatch(newPassword !== repeat);
        if (newPassword !== repeat) return;
        void run(() => api("/api/auth/password", "POST", { currentPassword, newPassword }), { success: "Password changed", onSuccess: () => form.reset() });
      }}>
        <Field name="currentPassword" label="Current password" required><Input type="password" autoComplete="current-password" /></Field>
        <Field name="newPassword" label="New password" hint="At least 8 characters." required><Input type="password" autoComplete="new-password" /></Field>
        <Field name="repeat" label="Repeat new password" error={mismatch ? "The two passwords are different." : undefined} required><Input type="password" autoComplete="new-password" /></Field>
        <FormError error={error} />
        <SubmitButton pending={pending}>Change password</SubmitButton>
      </form>
    </FieldErrors>
  );
}
