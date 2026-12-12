import { existsSync } from "node:fs";
import { readFile, readdir, stat } from "node:fs/promises";
import { join } from "node:path";

/**
 * Reads a CapCut project back — only what is needed to see what a person changed (segment timing,
 * volume, text, audio files). The draft format isn't public, so nothing else is trusted: anything
 * not found is skipped, and a file that isn't shaped like a draft is an error, not a guess.
 */

export interface DraftSegment {
  id: string;
  trackName: string;
  trackType: string;
  startMs: number;
  durationMs: number;
  /** Audio segments. */
  volume: number;
  materialId: string;
  /** Where in its file the segment starts (CapCut's source range), when it has one. */
  sourceStartMs?: number;
}

export interface DraftRead {
  /** The file read. */
  file: string;
  /** When CapCut last saved it. */
  savedAt: Date;
  segments: Map<string, DraftSegment>;
  /** Audio material id → the file CapCut plays, and its length. */
  audios: Map<string, { path: string; durationMs: number }>;
  /** Text material id → its words. */
  texts: Map<string, string>;
}

interface RawDraft {
  materials?: {
    audios?: { id: string; path?: string; duration?: number }[];
    texts?: { id: string; content?: string }[];
  };
  tracks?: {
    name?: string;
    type?: string;
    segments?: {
      id: string;
      material_id?: string;
      volume?: number;
      target_timerange?: { start: number; duration: number };
      source_timerange?: { start: number; duration: number } | null;
    }[];
  }[];
}

/** CapCut keeps the live project in `Timelines/<id>/draft_content.json` and mirrors it at the root: the newest wins. */
async function newestDraftFile(folderPath: string): Promise<{ file: string; savedAt: Date } | null> {
  const candidates = [join(folderPath, "draft_content.json")];
  const timelines = join(folderPath, "Timelines");
  if (existsSync(timelines)) {
    for (const entry of await readdir(timelines, { withFileTypes: true })) {
      if (entry.isDirectory()) candidates.push(join(timelines, entry.name, "draft_content.json"));
    }
  }
  let best: { file: string; savedAt: Date } | null = null;
  for (const file of candidates) {
    const info = await stat(file).catch(() => null);
    if (info && (!best || info.mtime > best.savedAt)) best = { file, savedAt: info.mtime };
  }
  return best;
}

/** When CapCut last saved the project (null: it was never opened in CapCut, so there's nothing to read back). */
export async function draftSavedAt(folderPath: string): Promise<Date | null> {
  return (await newestDraftFile(folderPath))?.savedAt ?? null;
}

/** The project as CapCut saved it; null when CapCut never opened it. */
export async function readDraft(folderPath: string): Promise<DraftRead | null> {
  const found = await newestDraftFile(folderPath);
  if (!found) return null;
  let raw: RawDraft;
  try {
    raw = JSON.parse(await readFile(found.file, "utf8")) as RawDraft;
  } catch {
    throw new Error("Không đọc được file dự án CapCut (có thể CapCut đang ghi dở — thử lại sau vài giây).");
  }
  if (!Array.isArray(raw.tracks)) throw new Error("File dự án CapCut có cấu trúc lạ: không thấy danh sách track.");
  const segments = new Map<string, DraftSegment>();
  for (const track of raw.tracks) {
    for (const segment of track.segments ?? []) {
      const range = segment.target_timerange;
      if (!segment.id || !range) continue;
      segments.set(segment.id, {
        id: segment.id,
        trackName: track.name ?? "",
        trackType: track.type ?? "",
        startMs: Math.round(range.start / 1000),
        durationMs: Math.round(range.duration / 1000),
        volume: typeof segment.volume === "number" ? segment.volume : 1,
        materialId: segment.material_id ?? "",
        ...(typeof segment.source_timerange?.start === "number" ? { sourceStartMs: Math.round(segment.source_timerange.start / 1000) } : {}),
      });
    }
  }
  const audios = new Map<string, { path: string; durationMs: number }>();
  for (const audio of raw.materials?.audios ?? []) {
    if (audio.id && audio.path) audios.set(audio.id, { path: audio.path, durationMs: Math.round((audio.duration ?? 0) / 1000) });
  }
  const texts = new Map<string, string>();
  for (const text of raw.materials?.texts ?? []) {
    if (!text.id || !text.content) continue;
    try {
      const words = (JSON.parse(text.content) as { text?: string }).text;
      if (typeof words === "string") texts.set(text.id, words);
    } catch {
      // not JSON: leave it
    }
  }
  return { file: found.file, savedAt: found.savedAt, segments, audios, texts };
}
