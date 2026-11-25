/**
 * The AI's coordinates made safe. It is asked for parts of the frame (0–1) but sometimes answers in percent or in the
 * grid picture's pixels (V4 s12/1, 25/11/2026: "point 1,1 box 1,1,1,1" after clamping — and the eraser worked on the
 * picture's corner). Values are brought back to 0–1 by the scale they were given in; a mark that still makes no sense
 * (outside the frame, flat, the point not inside its box) is dropped, never applied.
 */
export function normalizeMark(
  raw: { box?: unknown; point?: unknown },
  /** The grid picture the AI looked at (its pixels). */
  size: { width: number; height: number },
): { box: [number, number, number, number]; point: [number, number]; scale: (n: number, axis: "x" | "y") => number } | null {
  const box = (Array.isArray(raw.box) ? raw.box : []).slice(0, 4).map(Number);
  const point = (Array.isArray(raw.point) ? raw.point : []).slice(0, 2).map(Number);
  if (box.length !== 4 || point.length !== 2 || [...box, ...point].some((n) => !Number.isFinite(n) || n < 0)) return null;
  const all = [...box, ...point];
  const max = Math.max(...all);
  // 0–1 as asked; up to 100: percent; beyond: the grid picture's pixels.
  const toUnit = (n: number, axis: "x" | "y") =>
    max <= 1.0001 ? n : max <= 100 ? n / 100 : n / (axis === "x" ? size.width : size.height);
  const [l, t, w, h] = [toUnit(box[0]!, "x"), toUnit(box[1]!, "y"), toUnit(box[2]!, "x"), toUnit(box[3]!, "y")];
  const [px, py] = [toUnit(point[0]!, "x"), toUnit(point[1]!, "y")];
  const slack = 0.02;
  const sane =
    l < 1 && t < 1 && w > 0.005 && h > 0.005 && l + w <= 1 + slack && t + h <= 1 + slack &&
    px >= l - slack && px <= l + w + slack && py >= t - slack && py <= t + h + slack;
  if (!sane) return null;
  const unit = (n: number) => Math.min(1, Math.max(0, n));
  return {
    box: [unit(l), unit(t), unit(Math.min(w, 1 - l)), unit(Math.min(h, 1 - t))],
    point: [unit(px), unit(py)],
    // The same scale for other points the AI gave with this mark (its "keep" points).
    scale: (n, axis) => unit(toUnit(n, axis)),
  };
}
