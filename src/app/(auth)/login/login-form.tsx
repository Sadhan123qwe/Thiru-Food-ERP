"use client";
import { FormError, SubmitButton } from "@/components/forms/form";
import { useAction } from "@/components/forms/use-action";
import { Field, FieldErrors, Input } from "@/components/ui/field";
import { api } from "@/lib/http/client";

export function LoginForm() {
  const { run, pending, errors, error } = useAction();
  return (
    <FieldErrors value={errors}>
      {/* method="post" keeps the password out of the address bar if it is sent before scripts load. */}
      <form
        method="post"
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          const { username, password } = Object.fromEntries(new FormData(event.currentTarget));
          void run(() => api<{ role: string }>("/api/auth/login", "POST", { username, password }), {
            redirect: (user) => (user.role === "OWNER" ? "/owner/dashboard" : "/employee/dashboard"),
          });
        }}
      >
        <Field name="username" label="Username"><Input className="h-12" autoComplete="username" autoCapitalize="none" spellCheck={false} autoFocus required /></Field>
        <Field name="password" label="Password"><Input className="h-12" type="password" autoComplete="current-password" required /></Field>
        <FormError error={error?.code === "VALIDATION_ERROR" ? null : error} />
        <SubmitButton pending={pending} size="lg" className="w-full">Sign in</SubmitButton>
      </form>
    </FieldErrors>
  );
}
