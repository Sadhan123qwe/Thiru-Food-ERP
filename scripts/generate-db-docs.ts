/** Writes docs/database-design.md and docs/er-diagram.md from prisma/schema.prisma, so they always match it. */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const schema = readFileSync(path.join(root, "prisma/schema.prisma"), "utf8");

interface Field { name: string; column: string; type: string; optional: boolean; list: boolean; attributes: string; doc: string }
interface Model { name: string; table: string; doc: string; fields: Field[]; blocks: string[] }

const models: Model[] = [];
const enums = new Map<string, string[]>();
let model: Model | null = null;
let enumValues: string[] | null = null;
let doc: string[] = [];

for (const raw of schema.split("\n")) {
  const line = raw.trim();
  if (line.startsWith("///")) {
    doc.push(line.slice(3).trim());
    continue;
  }
  const opening = /^(model|enum) (\w+) \{/.exec(line);
  if (opening) {
    if (opening[1] === "model") models.push((model = { name: opening[2]!, table: opening[2]!, doc: doc.join(" "), fields: [], blocks: [] }));
    else enums.set(opening[2]!, (enumValues = []));
  } else if (line === "}") {
    model = null;
    enumValues = null;
  } else if (enumValues && /^\w+$/.test(line)) {
    enumValues.push(line);
  } else if (model && line.startsWith("@@map")) {
    model.table = /"(.+?)"/.exec(line)![1]!;
  } else if (model && line.startsWith("@@")) {
    model.blocks.push(line);
  } else if (model && line && !line.startsWith("//")) {
    const [, name, type, modifier, attributes] = /^(\w+)\s+(\w+)(\?|\[\])?\s*(.*)$/.exec(line)!;
    model.fields.push({
      name: name!, type: type!, optional: modifier === "?", list: modifier === "[]", attributes: attributes!, doc: doc.join(" "),
      column: /@map\("(.+?)"\)/.exec(attributes!)?.[1] ?? name!,
    });
  }
  doc = [];
}

const byName = new Map(models.map((m) => [m.name, m]));
const isColumn = (field: Field) => !byName.has(field.type);
const list = (text: string) => text.split(",").map((part) => part.trim());

function sqlType(field: Field): string {
  const native = /@db\.(\w+)(\([^)]*\))?/.exec(field.attributes);
  if (native) return `${native[1]!.toLowerCase()}${native[2] ?? ""}`;
  if (enums.has(field.type)) return `enum ${field.type}`;
  return ({ String: "text", Int: "integer", Boolean: "boolean", DateTime: "timestamptz", Json: "jsonb", Decimal: "decimal" } as Record<string, string>)[field.type] ?? field.type;
}
const relations = models.flatMap((m) =>
  m.fields.filter((f) => byName.has(f.type) && f.attributes.includes("fields:")).map((f) => {
    const keys = list(/fields: \[(.+?)\]/.exec(f.attributes)![1]!);
    const columns = keys.map((key) => m.fields.find((c) => c.name === key)!);
    return {
      from: m, to: byName.get(f.type)!, name: f.name, columns, optional: f.optional,
      onDelete: /onDelete: (\w+)/.exec(f.attributes)?.[1] ?? (f.optional ? "SetNull" : "Restrict"),
      single: columns.every((c) => c.attributes.includes("@unique")) || m.blocks.some((b) => b.startsWith("@@unique") && list(/\[(.+?)\]/.exec(b)![1]!).join() === keys.join()) || columns.every((c) => /@id\b/.test(c.attributes)),
    };
  }),
);

const er = [
  "# ER diagram", "",
  "Generated from `prisma/schema.prisma` by `npm run docs:db`. Do not edit by hand. Field descriptions, indexes and constraints are in [database-design.md](database-design.md).", "",
  "```mermaid", "erDiagram",
  ...relations.map((r) => `    ${r.to.table} ${r.optional ? "|o" : "||"}--${r.single ? "o|" : "o{"} ${r.from.table} : "${r.name}"`),
  ...models.flatMap((m) => [
    `    ${m.table} {`,
    ...m.fields.filter(isColumn).map((f) => {
      const keys = [/@id\b/.test(f.attributes) && "PK", relations.some((r) => r.from === m && r.columns.includes(f)) && "FK", f.attributes.includes("@unique") && "UK"].filter(Boolean);
      return `        ${sqlType(f).replace(/^enum /, "").replace(/\((\d+), ?(\d+)\)/, "_$1_$2").replace(/\((\d+)\)/, "_$1")} ${f.column}${keys.length ? ` ${keys.join(", ")}` : ""}${f.optional ? ' "optional"' : ""}`;
    }),
    "    }",
  ]),
  "```", "",
];

const columnsOf = (m: Model, text: string) => list(/\[(.+?)\]/.exec(text)![1]!).map((part) => {
  const name = /^\w+/.exec(part)![0];
  return `${m.fields.find((f) => f.name === name)?.column ?? name}${/sort: Desc/.test(part) ? " desc" : ""}`;
}).join(", ");

const tables = models.flatMap((m) => {
  const foreign = relations.filter((r) => r.from === m);
  const unique = [...m.fields.filter((f) => f.attributes.includes("@unique")).map((f) => f.column), ...m.blocks.filter((b) => b.startsWith("@@unique")).map((b) => columnsOf(m, b))];
  const indexes = m.blocks.filter((b) => b.startsWith("@@index")).map((b) => columnsOf(m, b));
  return [
    `### ${m.table}`, "", ...(m.doc ? [m.doc, ""] : []),
    "| Column | Type | Required | Default | Notes |", "|---|---|---|---|---|",
    ...m.fields.filter(isColumn).map((f) => {
      const value = /@default\((.+?)\)(?= |$)/.exec(f.attributes)?.[1] ?? (f.attributes.includes("@updatedAt") ? "on update" : "");
      return `| ${f.column} | ${sqlType(f)} | ${f.optional ? "no" : "yes"} | ${value} | ${[/@id\b/.test(f.attributes) && "Primary key.", f.doc].filter(Boolean).join(" ")} |`;
    }), "",
    ...foreign.map((r) => `- **Foreign key** ${r.columns.map((c) => c.column).join(", ")} → ${r.to.table}, on delete ${r.onDelete === "SetNull" ? "set null" : r.onDelete.toLowerCase()}`),
    ...unique.map((u) => `- **Unique** ${u}`),
    ...(indexes.length ? [`- **Indexes** ${indexes.map((i) => `(${i})`).join(", ")}`] : []), "",
  ];
});

const introduction = readFileSync(path.join(root, "docs/database-notes.md"), "utf8").trimEnd();
const design = [
  introduction, "", "## Tables", "",
  `${models.length} tables, generated from \`prisma/schema.prisma\` by \`npm run docs:db\`. The introduction above comes from [database-notes.md](database-notes.md).`, "",
  ...tables,
  "## Enumerations", "", "| Type | Values |", "|---|---|", ...[...enums].map(([name, values]) => `| ${name} | ${values.join(", ")} |`), "",
];

writeFileSync(path.join(root, "docs/er-diagram.md"), er.join("\n"));
writeFileSync(path.join(root, "docs/database-design.md"), design.join("\n"));
console.log(`✓ ${models.length} tables, ${relations.length} relations, ${enums.size} enumerations documented`);
