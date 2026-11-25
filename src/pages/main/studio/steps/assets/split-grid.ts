import { iconGridOf } from "./chatgpt-pack";

/** "p12-p13-p14.png", "p12_p13 p14.png" → ["p12", "p13", "p14"]; a single code (or "p1-canh-2.png") → null. */
export function gridCodesOf(fileName: string): string[] | null {
  const match = /^p\d+(?:[-_+ ]+p\d+)+(?!\d)/i.exec(fileName);
  return match ? match[0].toLowerCase().split(/[-_+ ]+/) : null;
}

/**
 * Cuts an icon grid (the pack's "LƯỚI ICON") back into one image per icon:
 * `count` icons laid out as `iconGridOf(count)`, equal cells, read left → right,
 * top → bottom. Each cell keeps its margin — the importer trims cutouts to
 * their subject afterwards. Runs in the browser on a canvas.
 */
export async function splitIconGrid(
  file: File,
  count: number,
): Promise<File[]> {
  const { cols, rows } = iconGridOf(count);
  const bitmap = await createImageBitmap(file);
  try {
    const cellW = Math.floor(bitmap.width / cols);
    const cellH = Math.floor(bitmap.height / rows);
    const base = file.name.replace(/\.[^.]+$/, "");
    const cells: File[] = [];
    for (let i = 0; i < count; i++) {
      const canvas = document.createElement("canvas");
      canvas.width = cellW;
      canvas.height = cellH;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas không khả dụng.");
      const col = i % cols;
      const row = Math.floor(i / cols);
      ctx.drawImage(
        bitmap,
        col * cellW,
        row * cellH,
        cellW,
        cellH,
        0,
        0,
        cellW,
        cellH,
      );
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/png"),
      );
      if (!blob) throw new Error("Không cắt được ảnh lưới.");
      cells.push(
        new File([blob], `${base}-${i + 1}.png`, { type: "image/png" }),
      );
    }
    return cells;
  } finally {
    bitmap.close();
  }
}
