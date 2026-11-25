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
}

export interface BatchFixOutcome {
  item: BatchFixItem;
  ok: boolean;
  /** Why it was left for a look by hand. */
  reason?: "none" | "tooBig" | "error";
  detail?: string;
}

/** A picture whose erase would take out more than this share of a frame is left for a look by hand. */
const MAX_ERASED_SHARE = 0.3;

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

/**
 * Fixes the pictures one by one, as a person would in the image tools: the AI picks the part, the eraser takes it out
 * in every frame, the result is saved and picked for the video. A picture the AI can't pick on, or whose erase would
 * take out a suspiciously big share of a frame, is left untouched for a look by hand.
 */
export async function runBatchFix(
  videoId: string,
  items: BatchFixItem[],
  options: { shouldStop: () => boolean; onProgress: (done: number, item: BatchFixItem) => void },
): Promise<BatchFixOutcome[]> {
  const outcomes: BatchFixOutcome[] = [];
  for (const [index, item] of items.entries()) {
    if (options.shouldStop()) break;
    options.onProgress(index, item);
    const target = { fileId: item.fileId, videoId, assetId: item.assetId };
    try {
      const info = await apiClient.imageTools.info(target);
      const proposal = await apiClient.imageTools.propose({ ...target, grid: info.grid, frame: 0, instruction: item.instruction });
      if (proposal.ids.length === 0) {
        outcomes.push({ item, ok: false, reason: "none", detail: proposal.cannot.join("; ") });
        continue;
      }
      const erased = await apiClient.imageTools.erase({ ...target, grid: info.grid, frame: 0, ids: proposal.ids });
      const biggest = Math.max(0, ...(erased.erased ?? []));
      if (biggest > MAX_ERASED_SHARE) {
        outcomes.push({ item, ok: false, reason: "tooBig", detail: `${Math.round(biggest * 100)}%` });
        continue;
      }
      await apiClient.imageTools.save({
        fileId: erased.fileId,
        sourceFileId: item.fileId,
        videoId,
        assetId: item.assetId,
        note: `sửa tự động: bỏ ${proposal.parts.join(", ") || "phần thừa"}`,
      });
      outcomes.push({ item, ok: true });
    } catch (err) {
      outcomes.push({ item, ok: false, reason: "error", detail: err instanceof Error ? err.message : String(err) });
    }
  }
  options.onProgress(outcomes.length, items[Math.max(0, outcomes.length - 1)]!);
  return outcomes;
}
