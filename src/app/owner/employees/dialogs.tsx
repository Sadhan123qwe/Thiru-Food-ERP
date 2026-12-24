"use client";
import { Plus } from "lucide-react";
import { FormDialog } from "@/components/forms/form";
import { Field, Input, Textarea } from "@/components/ui/field";
import { api } from "@/lib/http/client";

interface EmployeeValues {
  id: string; employeeCode: string; fullName: string; phone: string | null; address: string | null; joiningDate: string | null; notes: string | null;
}

export function EmployeeDialog({ employee }: { employee?: EmployeeValues }) {
  return (
    <FormDialog
      trigger={employee ? "Edit" : <><Plus /> Add employee</>}
      triggerProps={employee ? { variant: "ghost", size: "sm" } : { variant: "primary" }}
      title={employee ? "Edit employee" : "Add employee"}
      submitLabel={employee ? "Save changes" : "Add employee"}
      success={employee ? "Employee saved" : "Employee added"}
      onSubmit={({ username, password, ...values }) =>
        employee
          ? api(`/api/employees/${employee.id}`, "PATCH", values)
          : api("/api/employees", "POST", { ...values, login: username || password ? { username, password } : null })
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="fullName" label="Full name" required><Input defaultValue={employee?.fullName} /></Field>
        <Field name="employeeCode" label="Employee code" required={Boolean(employee)} hint={employee ? undefined : "Leave empty to number automatically."}><Input defaultValue={employee?.employeeCode} /></Field>
        <Field name="phone" label="Phone"><Input type="tel" defaultValue={employee?.phone ?? ""} /></Field>
        <Field name="joiningDate" label="Joining date"><Input type="date" defaultValue={employee?.joiningDate ?? ""} /></Field>
      </div>
      <Field name="address" label="Address"><Input defaultValue={employee?.address ?? ""} /></Field>
      <Field name="notes" label="Notes"><Textarea rows={2} defaultValue={employee?.notes ?? ""} /></Field>
      {employee ? null : (
        <fieldset className="rounded-control bg-sunken p-4">
          <legend className="sr-only">Sign-in details</legend>
          <p className="mb-3 text-sm text-soft">Sign-in details. You can also add these later.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field name="login.username" label="Username"><Input name="username" autoComplete="off" autoCapitalize="none" /></Field>
            <Field name="login.password" label="Password" hint="At least 8 characters."><Input name="password" type="password" autoComplete="new-password" /></Field>
          </div>
        </fieldset>
      )}
    </FormDialog>
  );
}

export function LoginDialog({ employeeId, name, username }: { employeeId: string; name: string; username: string | null }) {
  return (
    <FormDialog
      trigger={username ? "Reset password" : "Create login"}
      triggerProps={{ variant: "ghost", size: "sm" }}
      title={username ? `Reset sign-in for ${name}` : `Create sign-in for ${name}`}
      description={username ? "The employee is signed out everywhere and must use the new password." : undefined}
      submitLabel={username ? "Save new password" : "Create login"}
      success="Sign-in details saved"
      onSubmit={(values) => api(`/api/employees/${employeeId}/login`, "POST", values)}
    >
      <Field name="username" label="Username" required><Input defaultValue={username ?? ""} autoComplete="off" autoCapitalize="none" /></Field>
      <Field name="password" label="New password" hint="At least 8 characters. Tell it to the employee in person." required><Input type="password" autoComplete="new-password" /></Field>
    </FormDialog>
  );
}
