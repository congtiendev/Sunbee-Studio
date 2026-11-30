/**
 * A small JSON-Schema check for answers that come back by hand (Claude Desktop through MCP) rather than from a provider
 * that enforces the schema itself. Covers what Sunbee's schemas use: type, enum, required, properties, items. Returns the
 * first problem as a sentence (with the path), or null when the value fits.
 */
type Schema = Record<string, unknown>;

function typeOf(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

function matchesType(value: unknown, wanted: string): boolean {
  if (wanted === "integer") return typeof value === "number" && Number.isInteger(value);
  if (wanted === "number") return typeof value === "number" && Number.isFinite(value);
  return typeOf(value) === wanted;
}

export function checkAgainstSchema(value: unknown, schema: Schema, path = "$"): string | null {
  const anyOf = (schema.anyOf ?? schema.oneOf) as Schema[] | undefined;
  if (Array.isArray(anyOf)) {
    const problems = anyOf.map((option) => checkAgainstSchema(value, option, path));
    return problems.some((p) => p === null) ? null : `${path}: không khớp phương án nào (${problems[0]})`;
  }
  const wanted = schema.type;
  const types = Array.isArray(wanted) ? (wanted as string[]) : typeof wanted === "string" ? [wanted] : [];
  if (types.length > 0 && !types.some((t) => matchesType(value, t))) {
    return `${path}: cần kiểu ${types.join("/")}, nhận được ${typeOf(value)}`;
  }
  if (Array.isArray(schema.enum) && !schema.enum.some((option) => option === value)) {
    return `${path}: giá trị phải là một trong ${JSON.stringify(schema.enum)}`;
  }
  if (Array.isArray(value)) {
    const items = schema.items as Schema | undefined;
    if (items) {
      for (let i = 0; i < value.length; i++) {
        const problem = checkAgainstSchema(value[i], items, `${path}[${i}]`);
        if (problem) return problem;
      }
    }
    return null;
  }
  if (value && typeof value === "object") {
    const object = value as Record<string, unknown>;
    for (const key of (schema.required as string[] | undefined) ?? []) {
      if (!(key in object)) return `${path}: thiếu trường "${key}"`;
    }
    const properties = (schema.properties as Record<string, Schema> | undefined) ?? {};
    for (const [key, sub] of Object.entries(properties)) {
      if (key in object) {
        const problem = checkAgainstSchema(object[key], sub, `${path}.${key}`);
        if (problem) return problem;
      }
    }
    if (schema.additionalProperties === false) {
      const extra = Object.keys(object).find((key) => !(key in properties));
      if (extra) return `${path}: không có trường "${extra}" trong schema`;
    }
  }
  return null;
}

/** The JSON inside an answer that may be wrapped in a code fence or a sentence. */
export function extractJson(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    // fall through to the fenced / embedded forms
  }
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  if (fenced) return JSON.parse(fenced[1]!.trim());
  const start = trimmed.search(/[[{]/);
  const end = Math.max(trimmed.lastIndexOf("}"), trimmed.lastIndexOf("]"));
  if (start >= 0 && end > start) return JSON.parse(trimmed.slice(start, end + 1));
  throw new Error("không tìm thấy JSON trong câu trả lời");
}
