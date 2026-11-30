import { apiClient } from "@/lib/api-client";
import type { EditPictureToRedo } from "@shared/edit-plan";

/** A picture the batch fix works on. */
export interface BatchFixItem {
  fileId: string;
  assetId: string;
  sceneIndex: number;
  shotOrder: number;
  /** What to take out, in words for the AI. */
  instruction: string;
  /** What was wrong, as reported: the fix is checked against it before it is saved. */
  problem?: string;
}

export interface BatchFixOutcome {
  item: BatchFixItem;
  ok: boolean;
  /** Why it was left for a look by hand. */
  /** none: the AI found nothing to take out; over: what is wrong lies over the character (erasing would leave a hole). */
  reason?: "none" | "over" | "surface" | "tooBig" | "notFixed" | "error";
  detail?: string;
}

/** A picture whose erase would take out more than this share of a frame is left for a look by hand. */
export const MAX_ERASED_SHARE = 0.3;

/** Where a picture of the run stands, step by step (each as the app really does it). */
export type BatchFixStage =
  | { kind: "read" }
  | { kind: "look" }
  | { kind: "found"; parts: string[] }
  | { kind: "erase" }
  | { kind: "erased"; url: string; share: number }
  | { kind: "save" }
  | { kind: "done"; outcome: BatchFixOutcome };

const fileIdOf = (url: string | undefined) => (url ? /^\/api\/files\/([^/?#]+)/.exec(url)?.[1] : undefined);


/**
 * The words for the AI: only the piece of furniture the sprite carries — never what lies in front of the person (a
 * mic over the chest: what was behind it was never drawn, erasing it would leave a hole).
 */
export function instructionFor(things: string[]): string {
  return things.includes("bàn")
    ? "chỉ dải mặt bàn ở dưới tay — giữ nguyên micro, tay, giấy và mọi thứ khác"
    : `chỉ mẩu ${things.join(", ")} ở dưới người — giữ nguyên người và mọi thứ khác`;
}

/**
 * The pictures sent back for the same fault, grouped (user 25/11/2026: "các lỗi này khá giống nhau, gom lại fix một
 * loạt"): today the sprites carrying a piece of furniture. One picture once, however many slots show it (a shared
 * sprite is picked for all of them when saved).
 */
export function batchFixGroups(items: EditPictureToRedo[]): { key: string; things: string[]; items: BatchFixItem[] }[] {
  const groups = new Map<string, { key: string; things: string[]; items: BatchFixItem[]; files: Set<string> }>();
  for (const item of items) {
    const fileId = fileIdOf(item.imageUrl);
    if (item.reason !== "seated" || !item.things?.length || !item.assetId || !fileId) continue;
    const key = item.things.join(", ");
    const group = groups.get(key) ?? { key, things: item.things, items: [], files: new Set<string>() };
    groups.set(key, group);
    if (group.files.has(fileId)) continue;
    group.files.add(fileId);
    group.items.push({
      fileId,
      assetId: item.assetId,
      sceneIndex: item.sceneIndex,
      shotOrder: item.shotOrder ?? 1,
      instruction: instructionFor(item.things),
    });
  }
  return [...groups.values()].map(({ key, things, items: list }) => ({ key, things, items: list }));
}

/** The share of a picture a mask (white where the parts are) covers, read on a small copy. */
async function maskShare(mask: string): Promise<number> {
  const img = new Image();
  img.src = mask;
  await img.decode();
  const w = 160;
  const h = Math.max(1, Math.round((img.naturalHeight / Math.max(1, img.naturalWidth)) * w));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d");
  if (!g) return 0;
  g.drawImage(img, 0, 0, w, h);
  const data = g.getImageData(0, 0, w, h).data;
  let on = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i]! > 127) on++;
  return on / (w * h);
}

/** Whether the AI can try to fix this line's picture by erasing (it has a picked picture, and erasing can be the fix). */
export function autoFixable(item: EditPictureToRedo): boolean {
  // "seated": the desk strip the sprite carries is erased (only a long thin band — the eraser refuses anything else, so a
  // hoodie is never taken for the desk edge again, V4 s13/2 26/11/2026).
  return (
    Boolean(item.assetId && fileIdOf(item.imageUrl)) &&
    (item.reason === "check" || item.reason === "review" || (item.reason === "seated" && Boolean(item.things?.length)))
  );
}

/**
 * The lines the AI fixes on its own (user 26/11/2026: "bấm ai tự tìm chỗ sai và tự xoá luôn và hỗ trợ hàng loạt"): each
 * picture once, told what is wrong with it. The AI picks only what drawing too much made wrong (an extra headphone, a
 * second mic, a desk strip); a fault that erasing can't fix (a wrong pose, a wrong place, something missing) it leaves —
 * that picture is skipped and shown as such, never smeared.
 */
export function autoFixItems(items: EditPictureToRedo[]): BatchFixItem[] {
  const out: BatchFixItem[] = [];
  const files = new Set<string>();
  for (const item of items) {
    const fileId = fileIdOf(item.imageUrl);
    if (!autoFixable(item) || !fileId || files.has(fileId)) continue;
    files.add(fileId);
    out.push({
      fileId,
      assetId: item.assetId!,
      sceneIndex: item.sceneIndex,
      shotOrder: item.shotOrder ?? 1,
      problem: item.description,
      instruction:
        item.reason === "seated" && item.things?.length
          ? instructionFor(item.things)
          : `chỉ phần vẽ THỪA hoặc vẽ SAI mà lỗi này nói tới: "${item.description}" — giữ nguyên người và mọi thứ khác; chỉ xoá VẬT ĐỨNG RIÊNG (micro, cốc, đồ vật…), KHÔNG BAO GIỜ xoá mặt bàn, mép bàn, sàn, tường, ghế hay mảng lớn của nền dù lỗi có nhắc (mép bàn trùng được bộ dựng tự ghép); nếu lỗi không sửa được bằng cách xoá bớt (sai dáng, sai chỗ, thiếu thứ gì) thì không chọn gì`,
    });
  }
  return out;
}

/**
 * Fixes the pictures one by one, as a person would in the image tools: the AI picks the part, the eraser takes it out
 * in every frame, the result is saved and picked for the video. A picture the AI can't pick on, or whose erase would
 * take out a suspiciously big share of a frame, is left untouched for a look by hand.
 */
export async function runBatchFix(
  videoId: string,
  items: BatchFixItem[],
  options: {
    shouldStop: () => boolean;
    onProgress: (done: number, item: BatchFixItem) => void;
    /** Each step of each picture, as it starts (and what it gave). */
    onStage?: (index: number, stage: BatchFixStage) => void;
  },
): Promise<BatchFixOutcome[]> {
  const outcomes: BatchFixOutcome[] = [];
  const stage = options.onStage ?? (() => undefined);
  // The fix is looked at before it is saved: the fault gone, nothing else torn (26/11/2026: an erase of two ear pads
  // was saved as done with the headphones still on the head).
  const verifyOf = (item: BatchFixItem, afterFileId: string, grid: { cols: number; rows: number }) =>
    apiClient.imageTools.verify({
      videoId,
      assetId: item.assetId,
      beforeFileId: item.fileId,
      afterFileId,
      grid,
      problem: item.problem ?? item.instruction,
    });
  const settle = (index: number, outcome: BatchFixOutcome) => {
    outcomes.push(outcome);
    stage(index, { kind: "done", outcome });
  };
  for (const [index, item] of items.entries()) {
    if (options.shouldStop()) break;
    options.onProgress(index, item);
    const target = { fileId: item.fileId, videoId, assetId: item.assetId };
    try {
      stage(index, { kind: "read" });
      const info = await apiClient.imageTools.info(target);
      stage(index, { kind: "look" });
      const proposal = await apiClient.imageTools.propose({ ...target, grid: info.grid, frame: 0, instruction: item.instruction });
      // A WHOLE picture (a background, a photo): the AI marks the thing, SAM outlines it and LaMa paints what was behind
      // — the way the image tools do it by hand (26/11/2026: a background's second mic was "left for a look by hand"
      // because only a cutout's outlined areas were taken).
      if (info.whole) {
        const marks = proposal.marks ?? [];
        if (marks.length === 0) {
          settle(index, { item, ok: false, reason: proposal.cannot.length ? "over" : "none", detail: proposal.cannot.join("; ") });
          continue;
        }
        stage(index, { kind: "found", parts: proposal.parts });
        stage(index, { kind: "erase" });
        const { mask } = await apiClient.imageTools.mask({ ...target, marks });
        const share = await maskShare(mask);
        if (share > MAX_ERASED_SHARE) {
          settle(index, { item, ok: false, reason: "tooBig", detail: `${Math.round(share * 100)}%` });
          continue;
        }
        const filled = await apiClient.imageTools.fill({ ...target, marks });
        stage(index, { kind: "erased", url: filled.url, share });
        const check = await verifyOf(item, filled.fileId, info.grid);
        if (!check.fixed) {
          settle(index, { item, ok: false, reason: "notFixed", detail: check.note });
          continue;
        }
        stage(index, { kind: "save" });
        await apiClient.imageTools.save({
          fileId: filled.fileId,
          sourceFileId: item.fileId,
          videoId,
          assetId: item.assetId,
          note: `sửa tự động: bỏ ${proposal.parts.join(", ") || "phần thừa"}`,
        });
        settle(index, { item, ok: true });
        continue;
      }
      if (proposal.ids.length === 0) {
        settle(index, { item, ok: false, reason: proposal.cannot.length ? "over" : "none", detail: proposal.cannot.join("; ") });
        continue;
      }
      stage(index, { kind: "found", parts: proposal.parts });
      stage(index, { kind: "erase" });
      const erased = await apiClient.imageTools.erase({ ...target, grid: info.grid, frame: 0, ids: proposal.ids });
      const biggest = Math.max(0, ...(erased.erased ?? []));
      stage(index, { kind: "erased", url: erased.url, share: biggest });
      if (biggest > MAX_ERASED_SHARE) {
        settle(index, { item, ok: false, reason: "tooBig", detail: `${Math.round(biggest * 100)}%` });
        continue;
      }
      const check = await verifyOf(item, erased.fileId, info.grid);
      if (!check.fixed) {
        settle(index, { item, ok: false, reason: "notFixed", detail: check.note });
        continue;
      }
      stage(index, { kind: "save" });
      await apiClient.imageTools.save({
        fileId: erased.fileId,
        sourceFileId: item.fileId,
        videoId,
        assetId: item.assetId,
        note: `sửa tự động: bỏ ${proposal.parts.join(", ") || "phần thừa"}`,
      });
      settle(index, { item, ok: true });
    } catch (err) {
      settle(index, { item, ok: false, reason: "error", detail: err instanceof Error ? err.message : String(err) });
    }
  }
  options.onProgress(outcomes.length, items[Math.max(0, outcomes.length - 1)]!);
  return outcomes;
}
