"use client";
import { Plus } from "lucide-react";
import type { EmployeeOption } from "@/components/forms/assignment-fields";
import { FormDialog } from "@/components/forms/form";
import { Checkbox, Field, Input } from "@/components/ui/field";
import { api } from "@/lib/http/client";

export function TeamDialog({ employees, team }: { employees: EmployeeOption[]; team?: { id: string; teamName: string; notes: string | null; isActive: boolean; employeeIds: string[]; openOrders: number } }) {
  return (
    <FormDialog
      trigger={team ? "Edit" : <><Plus /> Add team</>} triggerProps={team ? { variant: "ghost", size: "sm" } : { variant: "primary" }}
      title={team ? "Edit team" : "Add team"} submitLabel={team ? "Save changes" : "Add team"} success={team ? "Team saved" : "Team added"}
      description={team && team.openOrders > 0 ? "New members get the team's open orders at once. People you remove no longer see them." : undefined}
      onSubmit={(values, { form }) => {
        const body = { teamName: values.teamName, notes: values.notes, isActive: team ? values.isActive === "on" : true, employeeIds: form.getAll("employeeIds") };
        return team ? api(`/api/teams/${team.id}`, "PATCH", body) : api("/api/teams", "POST", body);
      }}
    >
      <Field name="teamName" label="Team name" required><Input defaultValue={team?.teamName} placeholder="For example Packing team" /></Field>
      <fieldset>
        <legend className="text-sm font-medium">Members</legend>
        <div className="mt-1 flex flex-wrap gap-x-5">{employees.map((e) => <Checkbox key={e.id} name="employeeIds" value={e.id} label={e.fullName} defaultChecked={team?.employeeIds.includes(e.id)} />)}</div>
      </fieldset>
      <Field name="notes" label="Notes"><Input defaultValue={team?.notes ?? ""} /></Field>
      {team ? <Checkbox name="isActive" defaultChecked={team.isActive} label="Active (can be put on new orders)" /> : null}
    </FormDialog>
  );
}
