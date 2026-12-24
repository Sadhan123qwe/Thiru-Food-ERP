"use client";
import { useState } from "react";
import { Checkbox } from "@/components/ui/field";

export interface EmployeeOption { id: string; fullName: string }
export interface TeamChoice { id: string; teamName: string; members: EmployeeOption[] }
export interface Assignment { teamIds: string[]; employeeIds: string[] }

const toggle = (list: string[], id: string, on: boolean) => (on ? [...list, id] : list.filter((x) => x !== id));

/** Whole teams, single employees, or both. Sent as "teamIds" and "employeeIds". */
export function AssignmentFields({ teams, employees, value, onChange }: { teams: TeamChoice[]; employees: EmployeeOption[]; value?: Assignment; onChange?: (value: Assignment) => void }) {
  const [chosen, setChosen] = useState<Assignment>(value ?? { teamIds: [], employeeIds: [] });
  const change = (next: Assignment) => { setChosen(next); onChange?.(next); };
  const people = new Map([
    ...teams.filter((t) => chosen.teamIds.includes(t.id)).flatMap((t) => t.members),
    ...employees.filter((e) => chosen.employeeIds.includes(e.id)),
  ].map((e) => [e.id, e.fullName]));
  if (employees.length === 0) return <p className="text-sm text-soft">There are no active employees yet. Add one under Employees first.</p>;
  return (
    <div className="space-y-3">
      {teams.length > 0 ? (
        <fieldset>
          <legend className="text-sm font-medium">Teams</legend>
          <div className="mt-1 flex flex-wrap gap-x-5">
            {teams.map((t) => <Checkbox key={t.id} name="teamIds" value={t.id} label={t.teamName} checked={chosen.teamIds.includes(t.id)} onChange={(e) => change({ ...chosen, teamIds: toggle(chosen.teamIds, t.id, e.target.checked) })} />)}
          </div>
        </fieldset>
      ) : null}
      <fieldset>
        <legend className="text-sm font-medium">{teams.length > 0 ? "Single employees" : "Employees"}</legend>
        <div className="mt-1 flex flex-wrap gap-x-5">
          {employees.map((e) => <Checkbox key={e.id} name="employeeIds" value={e.id} label={e.fullName} checked={chosen.employeeIds.includes(e.id)} onChange={(event) => change({ ...chosen, employeeIds: toggle(chosen.employeeIds, e.id, event.target.checked) })} />)}
        </div>
      </fieldset>
      <p className="text-sm text-soft" aria-live="polite">{people.size === 0 ? "Nobody gets this order yet." : `${people.size === 1 ? "1 person gets" : `${people.size} people get`} this order: ${[...people.values()].join(", ")}.`}</p>
    </div>
  );
}
