import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";

export type Filter =
  | { type: "search"; name: string; label: string; placeholder?: string }
  | { type: "date"; name: string; label: string }
  | { type: "select"; name: string; label: string; all?: string; options: { value: string; label: string }[] };

/** A plain GET form: works without scripts, and the filtered view can be bookmarked. */
export function FilterBar({ filters, values, keep }: { filters: Filter[]; values: Record<string, string>; keep?: string[] }) {
  const active = filters.some((filter) => values[filter.name]);
  return (
    <form method="get" className="flex flex-wrap items-end gap-3 px-5 py-4 print:hidden">
      {keep?.map((name) => (values[name] ? <input key={name} type="hidden" name={name} value={values[name]} /> : null))}
      {filters.map((filter) => (
        <Field key={filter.name} name={filter.name} label={filter.label} className={filter.type === "search" ? "w-full sm:w-56" : "w-[calc(50%-0.375rem)] sm:w-44"}>
          {filter.type === "select" ? (
            // The key resets the control when the URL changes through a link.
            <Select key={values[filter.name] ?? ""} defaultValue={values[filter.name] ?? ""}>
              <option value="">{filter.all ?? "All"}</option>
              {filter.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </Select>
          ) : (
            <Input
              key={values[filter.name] ?? ""}
              type={filter.type}
              defaultValue={values[filter.name] ?? ""}
              placeholder={filter.type === "search" ? filter.placeholder : undefined}
            />
          )}
        </Field>
      ))}
      <Button type="submit" variant="secondary">Apply</Button>
      {active ? <Button asChild variant="ghost"><Link href="?">Clear</Link></Button> : null}
    </form>
  );
}
