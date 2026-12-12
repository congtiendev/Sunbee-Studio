import { existsSync, readFileSync } from "node:fs";
import type { User } from "../../../shared/types.js";
import { logger } from "../../services/logger.js";
import { musicFromFile } from "../assets/music-extract.js";
import { findAssetIdBySourcePack } from "../assets/repo.js";
import { originalIn, isTemplatePath, type DraftJson } from "./media.js";
import { listTemplates, originalsDir, templateFiles } from "./service.js";

/**
 * Every CapCut template's song in the background-music library (8/12/2026, the user: "take the music out of the
 * templates into Nhạc nền, category CapCut"): the template's own music file — the longest music in its package or
 * CapCut PC's template cache — else the preview video's sound (the music mixed with the template's effects), made an
 * MP3 tagged `capcut` in "Nhạc nền". Each template once (`sourcePackId` `capcut-template:<CapCut id>`), even after the
 * track is renamed; a track deleted from the library comes back only when asked again.
 */

/** The tag of a background track taken from a CapCut template (its group "CapCut" in the library). */
export const TEMPLATE_MUSIC_TAG = "capcut";
const sourceOf = (capcutId: string) => `capcut-template:${capcutId}`;

type Obj = Record<string, unknown>;

/** The template's song: its own music file (the longest found), else the preview's sound; and the song's name. */
function songOf(
  id: string,
): { file: string; name: string; own: boolean } | null {
  const files = templateFiles(id);
  let draft: DraftJson | null = null;
  try {
    draft = JSON.parse(readFileSync(files.draft, "utf8")) as DraftJson;
  } catch {
    /* no template.json: only the preview's sound */
  }
  if (draft) {
    const dir = originalsDir(id, draft);
    const audios = ((draft.materials?.audios ?? []) as Obj[])
      .filter((a) => isTemplatePath(a.path))
      .map((a) => ({
        file: dir ? originalIn(dir, String(a.path)) : null,
        name: typeof a.name === "string" ? a.name.trim() : "",
        music: /music/i.test(String(a.type ?? "")),
        duration: Number(a.duration ?? 0),
      }))
      .filter((a) => a.file !== null)
      // Music before sound effects, then the longest.
      .sort(
        (a, b) => Number(b.music) - Number(a.music) || b.duration - a.duration,
      );
    const best = audios[0];
    if (best?.file) return { file: best.file, name: best.name, own: true };
  }
  return existsSync(files.sound)
    ? { file: files.sound, name: "", own: false }
    : null;
}

/**
 * A song's name worth showing: not a file name, a number or CapCut's own "extracted" label ("Đã trích xuất20260225-07",
 * "Âm thanh đã trích xuất1" — every template's music is named so).
 */
const realName = (name: string) =>
  name &&
  !/^[\w-]+\.(mp3|m4a|aac|wav)$/i.test(name) &&
  !/^\d+$/.test(name) &&
  !/(đã trích xuất|extracted)/i.test(name)
    ? name
    : "";

export interface TemplateMusicResult {
  added: number;
  /** Templates whose song is already in the library. */
  known: number;
  /** Templates with no sound to take. */
  none: number;
  failed: string[];
}

/** Puts the song of every template of the user's (or only `onlyId`) not yet in the library into "Nhạc nền". */
export async function importTemplateMusic(
  user: User,
  onlyId?: string,
): Promise<TemplateMusicResult> {
  const result: TemplateMusicResult = {
    added: 0,
    known: 0,
    none: 0,
    failed: [],
  };
  for (const template of listTemplates(user)) {
    if (onlyId && template.id !== onlyId) continue;
    const source = sourceOf(template.templateId);
    if (findAssetIdBySourcePack(user.id, source)) {
      result.known++;
      continue;
    }
    const song = songOf(template.id);
    if (!song) {
      result.none++;
      continue;
    }
    const song_ = realName(song.name);
    const name =
      song_ && song_.toLowerCase() !== template.title.toLowerCase()
        ? `${song_} – ${template.title}`
        : template.title;
    try {
      await musicFromFile(
        user.id,
        song.file,
        name,
        `Nhạc của mẫu CapCut "${template.title}"${template.link ? ` (${template.link})` : ""}${
          song.own
            ? ""
            : " — tách từ video xem trước, có lẫn hiệu ứng âm thanh của mẫu"
        }. Chỉ dùng khi có quyền dùng bản nhạc này.`,
        { tags: [TEMPLATE_MUSIC_TAG], sourcePackId: source },
      );
      result.added++;
    } catch (error) {
      logger.warn("template music: not taken", {
        template: template.id,
        error,
      });
      result.failed.push(template.title);
    }
  }
  return result;
}
