/**
 * Minimal Prisma schema parser used by the schema-rules tests.
 * It understands exactly the constructs used in prisma/schema.prisma.
 */
export interface FieldDef {
  name: string;
  type: string; // base type without ? or []
  optional: boolean;
  list: boolean;
  attrs: string;
  relationFields: string[] | null; // set when this field declares @relation(fields: [...])
}

export interface ModelDef {
  name: string;
  fields: FieldDef[];
  /** Column lists of @@index, @@unique, @@id and single-field @id/@unique. */
  indexes: string[][];
}

export interface SchemaDef {
  models: Map<string, ModelDef>;
  enums: Set<string>;
}

const stripComment = (line: string) => line.replace(/\/\/.*$/, "").trim();
const listOf = (s: string) =>
  s
    .split(",")
    .map((x) => x.trim().replace(/\(.*$/, ""))
    .filter(Boolean);

export function parseSchema(text: string): SchemaDef {
  const models = new Map<string, ModelDef>();
  const enums = new Set<string>();
  const blockRe = /^(model|enum)\s+(\w+)\s*\{([\s\S]*?)^\}/gm;
  for (const m of text.matchAll(blockRe)) {
    const [, kind, name, body] = m as unknown as [string, string, string, string];
    if (kind === "enum") {
      enums.add(name);
      continue;
    }
    const model: ModelDef = { name, fields: [], indexes: [] };
    for (const raw of body.split(/\r?\n/)) {
      const line = stripComment(raw);
      if (!line || line.startsWith("///")) continue;
      if (line.startsWith("@@")) {
        const idx = /^@@(index|unique|id)\(\[([^\]]*)\]/.exec(line);
        if (idx) model.indexes.push(listOf(idx[2] ?? ""));
        continue;
      }
      const fm = /^(\w+)\s+(\w+)(\[\])?(\?)?\s*(.*)$/.exec(line);
      if (!fm) continue;
      const [, fname, ftype, list, opt, attrs = ""] = fm as unknown as [string, string, string, string?, string?, string?];
      const rel = /@relation\([^)]*fields:\s*\[([^\]]*)\]/.exec(attrs);
      model.fields.push({
        name: fname,
        type: ftype,
        list: Boolean(list),
        optional: Boolean(opt),
        attrs,
        relationFields: rel ? listOf(rel[1] ?? "") : null,
      });
      if (/@id\b/.test(attrs) || /@unique\b/.test(attrs)) model.indexes.push([fname]);
    }
    models.set(name, model);
  }
  return { models, enums };
}

/** True when `cols` is a leading prefix of some index on the model. */
export function isIndexed(model: ModelDef, cols: string[]): boolean {
  return model.indexes.some((idx) => cols.every((c, i) => idx[i] === c));
}
