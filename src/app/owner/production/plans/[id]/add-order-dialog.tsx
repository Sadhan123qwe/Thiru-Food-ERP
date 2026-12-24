"use client";
import { AssignmentFields, type EmployeeOption, type TeamChoice } from "@/components/forms/assignment-fields";
import { FormDialog } from "@/components/forms/form";
import { Field, Input, NumberInput, Select, Textarea } from "@/components/ui/field";
import { api } from "@/lib/http/client";
import type { ProductOption } from "../plan-form";

export function AddOrderDialog({ planId, products, teams, employees }: { planId: string; products: ProductOption[]; teams: TeamChoice[]; employees: EmployeeOption[] }) {
  return (
    <FormDialog
      trigger="Add product" title="Add a product to this plan" submitLabel="Add product" success="Product added to the plan"
      onSubmit={(values, { form }) => api("/api/production-orders", "POST", {
        productionPlanId: planId, productId: values.productId, targetPackets: values.targetPackets, priority: values.priority, instructions: values.instructions,
        shortageOverrideReason: values.shortageOverrideReason, teamIds: form.getAll("teamIds"), employeeIds: form.getAll("employeeIds"),
      })}
    >
      <Field name="productId" label="Product" required>
        <Select defaultValue=""><option value="" disabled>Choose a product</option>{products.map((p) => <option key={p.id} value={p.id} disabled={p.recipeVersion === null}>{p.productName}</option>)}</Select>
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field name="targetPackets" label="Target packets" required><NumberInput whole /></Field>
        <Field name="priority" label="Priority"><Select defaultValue="NORMAL"><option value="HIGH">High</option><option value="NORMAL">Normal</option><option value="LOW">Low</option></Select></Field>
      </div>
      <AssignmentFields teams={teams} employees={employees} />
      <Field name="instructions" label="Notes for the employees"><Input /></Field>
      <Field name="shortageOverrideReason" label="Reason if ingredients are short" hint="Only needed when there is not enough stock."><Textarea rows={2} /></Field>
    </FormDialog>
  );
}
