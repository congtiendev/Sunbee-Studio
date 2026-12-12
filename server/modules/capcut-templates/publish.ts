// Publishing a template from CapCut (5/12/2026, the user: "fill the name and description when publishing, or have an
// AI fill them" → AI suggests + Sunbee types them): the AI writes a name and description within CapCut's limits
// (`capcutTemplates.publishInfo`), and "Đăng làm mẫu" opens CapCut's form on the project and types them in
// (`publish-form.ts`). The person presses CapCut's own "Đăng".
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  publishProblems,
  type CapcutPublishInfo,
  type CapcutTemplateWork,
} from "../../../shared/capcut-templates.js";
import type { User } from "../../../shared/types.js";
import { defaultCapcutDraftsRoot } from "../../services/capcut/paths.js";
import {
  firstAvailableProvider,
  runTask,
  taskContextFor,
} from "../../services/ai/task.js";
import { openDraftInCapcut } from "../edit-plan/capcut-launch.js";
import { capcutRunning } from "../edit-plan/draft-versions.js";
import { logger } from "../../services/logger.js";
import { pruneImportedMedia } from "./draft-writer.js";
import { fillPublishForm, quitCapcut } from "./publish-form.js";
import { getTemplate } from "./service.js";
import { liveDraft } from "./sync.js";
import { publishInfoTask } from "./tasks/publish-info.js";

/** A problem the person can fix (shown as it is). */
export class PublishError extends Error {}

/** The AI's name and description for the template, from its words (the page's work, else the saved draft); null = not the user's. */
export async function suggestPublishInfo(
  user: User,
  id: string,
  work: Partial<CapcutTemplateWork> | null,
): Promise<CapcutPublishInfo | null> {
  const template = getTemplate(user, id);
  if (!template) return null;
  const now = work ?? template.draft ?? template.project?.work ?? null;
  const cover = now?.cover;
  const coverWords = (
    cover?.layout
      ? cover.layout.map((line) => line.text ?? "")
      : cover?.texts?.length
        ? cover.texts.map((t, i) => t ?? template.cover?.texts[i]?.text ?? "")
        : (template.cover?.texts.map((t) => t.text) ?? [])
  )
    .map((t) => t.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const voiceLines = (now?.voice?.lines ?? [])
    .map((line) => line.text.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const ctx = taskContextFor(user.id);
  const provider = firstAvailableProvider(ctx);
  if (!provider && ctx.aiSource !== "desktop")
    throw new PublishError(
      "Chưa có AI để viết tên và mô tả (thêm khoá API hoặc bật hàng đợi).",
    );
  return runTask(
    publishInfoTask,
    {
      title: template.title,
      originalTitle: template.originalTitle,
      originalDescription: template.description,
      coverWords,
      voiceLines,
      durationMs: template.durationMs,
      slots: template.slots,
      provider: provider ?? "claude",
    },
    ctx,
  );
}

type Obj = Record<string, unknown>;
const forward = (path: string) => path.replace(/\\/g, "/").toLowerCase();

/**
 * The project made CapCut's newest (its modified time now, in the project's own meta and CapCut's list), so it is the
 * first card when CapCut starts — the card `openDraftInCapcut` opens. Only while CapCut is closed: it reads both then.
 */
export async function bringDraftFirst(root: string, folderPath: string) {
  const nowUs = Date.now() * 1000;
  const metaFile = join(folderPath, "draft_meta_info.json");
  try {
    const meta = JSON.parse(await readFile(metaFile, "utf8")) as Obj;
    meta.tm_draft_modified = nowUs;
    await writeFile(metaFile, JSON.stringify(meta), "utf8");
  } catch (error) {
    logger.warn("capcut publish: meta not touched", { error });
  }
  const listFile = join(root, "root_meta_info.json");
  if (!existsSync(listFile)) return;
  try {
    const list = JSON.parse(await readFile(listFile, "utf8")) as Obj;
    const store = (list.all_draft_store as Obj[] | undefined) ?? [];
    const at = store.findIndex(
      (entry) =>
        forward(
          typeof entry.draft_fold_path === "string"
            ? entry.draft_fold_path
            : "",
        ) === forward(folderPath),
    );
    if (at < 0) return;
    const [entry] = store.splice(at, 1);
    entry!.tm_draft_modified = nowUs;
    store.unshift(entry!);
    await writeFile(listFile, JSON.stringify(list), "utf8");
  } catch (error) {
    logger.warn("capcut publish: list not touched", { error });
  }
}

/**
 * How many replaceable pictures show in more than one segment. On the phone every segment showing a replaceable
 * material is a slot of its own, so one picture in two segments asks for it twice (6/12/2026: "HotrenHY", 2 pictures,
 * asked for 3 — a 1-frame cover layer shared the first slot's material). CapCut's own templates give every segment
 * its own material.
 */
async function sharedSlotCount(folderPath: string): Promise<number> {
  const draft = (await liveDraft(folderPath))?.draft;
  const ids = new Set(
    (
      ((draft?.mutable_config as Obj | undefined)?.mutable_materials as
        Obj[] | undefined) ?? []
    ).map((m) => String(m.id)),
  );
  const uses = new Map<string, number>();
  for (const track of (draft?.tracks as Obj[] | undefined) ?? [])
    for (const segment of (track.segments as Obj[] | undefined) ?? []) {
      const id = String(segment.material_id);
      if (ids.has(id)) uses.set(id, (uses.get(id) ?? 0) + 1);
    }
  return [...uses.values()].filter((n) => n > 1).length;
}

/**
 * What stays open on the publish window's timeline (5/12/2026, the user: only the pictures and the words may change —
 * no effects): the template's slots (the video segments of the materials it lets its user replace, `mutable_config`)
 * and every text segment, each by its row — from the main track up, the video tracks in the draft's order, then the
 * text tracks — and start; slots first. And where the main track ends (the window's scale is read from it).
 */
async function publishPlaces(folderPath: string) {
  const draft = (await liveDraft(folderPath))?.draft;
  const ids = new Set(
    (
      ((draft?.mutable_config as Obj | undefined)?.mutable_materials as
        Obj[] | undefined) ?? []
    ).map((m) => String(m.id)),
  );
  const tracks = (draft?.tracks as Obj[] | undefined) ?? [];
  const videoTracks = tracks.filter((t) => t.type === "video");
  const textTracks = tracks.filter((t) => t.type === "text");
  const segmentsOf = (track: Obj) =>
    (track.segments as Obj[] | undefined) ?? [];
  const startOf = (segment: Obj) =>
    Number((segment.target_timerange as Obj | undefined)?.start ?? 0) / 1e6;
  const endOf = (segment: Obj) => {
    const range = segment.target_timerange as Obj | undefined;
    return (Number(range?.start ?? 0) + Number(range?.duration ?? 0)) / 1e6;
  };
  const slots = videoTracks.flatMap((track, row) =>
    segmentsOf(track)
      .filter((segment) => ids.has(String(segment.material_id)))
      .map((segment) => ({ row, startSec: startOf(segment) })),
  );
  const words = textTracks.flatMap((track, place) =>
    segmentsOf(track).map((segment) => ({
      row: videoTracks.length + place,
      startSec: startOf(segment),
    })),
  );
  const mainEndSec = Math.max(
    0,
    ...segmentsOf(videoTracks[0] ?? {}).map(endOf),
  );
  return {
    opens: slots.length ? [...slots, ...words] : [],
    rows: videoTracks.length + textTracks.length,
    mainEndSec,
  };
}

/**
 * Opens the template's project in a fresh CapCut — a running CapCut is closed first, whatever it shows (5/12/2026, the
 * user: a "Đăng làm mẫu" left open kept "Đang mở CapCut…" waiting) — then CapCut's "Đăng làm mẫu" with the name and
 * description typed in. Returns a note for the person; null = not the user's template.
 */
export async function openPublishForm(
  user: User,
  id: string,
  info: CapcutPublishInfo,
): Promise<{ filled: boolean; note: string } | null> {
  const template = getTemplate(user, id);
  if (!template) return null;
  const problems = publishProblems(info);
  if (problems.length) throw new PublishError(problems.join(" "));
  const root = defaultCapcutDraftsRoot();
  const folderName = template.project?.folderName;
  if (!root || !folderName)
    throw new PublishError("Mẫu này chưa có dự án CapCut: bấm Tạo dự án.");
  const folderPath = join(root, folderName);
  if (!existsSync(folderPath))
    throw new PublishError(
      `Không thấy dự án "${folderName}" trong CapCut: bấm Tạo dự án.`,
    );
  if (await sharedSlotCount(folderPath))
    throw new PublishError(
      "Dự án có ảnh thay được nằm ở nhiều đoạn: mẫu sẽ đòi ảnh đó nhiều lần. Bấm Cập nhật CapCut rồi đăng lại.",
    );
  if (capcutRunning() && !(await quitCapcut()))
    return {
      filled: false,
      note: "CapCut chưa đóng được (có thể đang hỏi gì đó): đóng CapCut rồi bấm lại.",
    };
  // A media entry left pointing at a gone file makes CapCut ask to "Liên kết tệp phương tiện" on open, a box that
  // blocks "Đăng" (5/12/2026: an earlier update's voice take).
  await pruneImportedMedia(folderPath);
  await bringDraftFirst(root, folderPath);
  const opened = await openDraftInCapcut(folderPath, folderName, {
    expectedMs: template.durationMs,
  });
  if (!opened.opened)
    return {
      filled: false,
      note: `${opened.note} Mở dự án "${folderName}" trong CapCut rồi bấm lại.`,
    };
  const stopped = await fillPublishForm(
    folderName,
    info,
    await publishPlaces(folderPath),
  );
  return stopped
    ? { filled: false, note: stopped }
    : {
        filled: true,
        note: 'Đã điền tên và mô tả trong "Đăng làm mẫu" của CapCut: xem lại rồi bấm Đăng trong CapCut.',
      };
}
