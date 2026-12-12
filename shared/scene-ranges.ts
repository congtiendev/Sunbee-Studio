/**
 * Scene numbers typed as ranges: "1-5, 8, 12-20" → [1,5], [8,8], [12,20]. Spaces and ";" separate like commas; "–",
 * "—" and ".." work as the dash; a backwards range ("5-1") is read forwards. What can't be read is left out.
 */
export function parseSceneRanges(text: string): [number, number][] {
  const normal = text.replace(/\s*(?:-|–|—|\.\.)\s*/g, "-");
  const ranges: [number, number][] = [];
  for (const token of normal.split(/[,;\s]+/)) {
    const single = /^(\d+)$/.exec(token);
    if (single) {
      ranges.push([Number(single[1]), Number(single[1])]);
      continue;
    }
    const range = /^(\d+)-(\d+)$/.exec(token);
    if (range)
      ranges.push([
        Math.min(Number(range[1]), Number(range[2])),
        Math.max(Number(range[1]), Number(range[2])),
      ]);
  }
  return ranges;
}

/** Whether a scene number falls in any of the ranges. */
export function inSceneRanges(
  index: number,
  ranges: [number, number][],
): boolean {
  return ranges.some(([from, to]) => index >= from && index <= to);
}

/** Scene numbers written the short way: [1,2,3,4,5,8,12,13] → "1–5, 8, 12–13". */
export function formatSceneRanges(indices: Iterable<number>): string {
  const sorted = [...new Set(indices)].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < sorted.length;) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j]! + 1) j++;
    parts.push(j > i ? `${sorted[i]}–${sorted[j]}` : String(sorted[i]));
    i = j + 1;
  }
  return parts.join(", ");
}
