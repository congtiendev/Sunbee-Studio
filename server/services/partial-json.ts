/** `text` with its open string, arrays and objects closed, so a JSON answer cut half way can be read as far as it goes. */
function closed(text: string): string {
  const stack: string[] = [];
  let inString = false;
  let escaped = false;
  for (const ch of text) {
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") stack.push("}");
    else if (ch === "[") stack.push("]");
    else if (ch === "}" || ch === "]") stack.pop();
  }
  let out = text;
  if (inString) out = (escaped ? out.slice(0, -1) : out) + '"';
  return out + stack.reverse().join("");
}

/**
 * Reads a JSON answer that is still being written: the part that is complete, plus the string the model is in the
 * middle of (cut where it stands). A dangling key, colon or comma is dropped. Returns null when nothing can be read.
 */
export function parsePartialJson(text: string): unknown {
  let cut = text;
  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      return JSON.parse(closed(cut));
    } catch {
      const at = Math.max(
        cut.lastIndexOf(","),
        cut.lastIndexOf("{"),
        cut.lastIndexOf("["),
      );
      if (at < 0) return null;
      cut = cut.slice(0, cut[at] === "," ? at : at + 1);
    }
  }
  return null;
}
