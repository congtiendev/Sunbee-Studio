import { isVideoFormat, isVideoGenre, type VideoFormat, type VideoGenre } from "../../../shared/video-format.js";
import type { SkillType, StyleTemplate } from "../../../shared/types.js";
import { snapshotOf } from "../../modules/training/guide.js";
import { insertSkillVersion } from "../../modules/training/repo.js";
import { getDb } from "../db/client.js";
import { createDocument, deleteDocument, linkDocument, listLinkedDocuments } from "../db/documents-repo.js";
import { getTemplateBySourceKey, saveTemplate, updateTemplate } from "../db/style-templates-repo.js";
import { parseSkillMd } from "./skill-md.js";
import { withSkillDefaults, type Caller } from "./skills.js";

/**
 * A genre skill, kept as files in the repo (`.claude/skills/genre-<genre>/`) — read by Claude Code as a
 * skill — and synced into the app's skill library, so the app's AI uses the very same text ("one source,
 * used by both"). A folder holds:
 * - `SKILL.md`: frontmatter `name`, `description`, `sunbee-genre: comedy`, `sunbee-format: any|image|clip`;
 * - `script.md`: how to write the genre's scripts → a "script" skill (its instructions);
 * - `edit.md`: how to break them into scenes and edit → an "editing" skill (its editing style);
 * - anything else (text): reference documents attached to the script skill.
 * A re-sync updates the same two skills in place (matched by `source_key`, not by name: users rename
 * skills), after saving a snapshot to the skill's versions so the old text can be restored.
 */

export interface GenreFolderFile {
  /** Relative to the folder, "/"-separated: "SKILL.md", "script.md", "references/hooks.md". */
  path: string;
  text: string;
}

export interface GenreSyncResult {
  genre: VideoGenre;
  format: VideoFormat | null;
  created: StyleTemplate[];
  updated: StyleTemplate[];
  warnings: string[];
}

/** buildContext keeps this much of a skill's instructions (BUDGET.instructions); more is cut. */
const INSTRUCTIONS_LIMIT = 24000;

/** How a genre is named in the library (the skills are data, written in Vietnamese like the rest). */
const GENRE_NAMES: Record<VideoGenre, string> = {
  comedy: "Hài hước",
  drama: "Phim",
  storytelling: "Kể chuyện",
  documentary: "Phim tài liệu",
  ad: "Quảng cáo",
  sales: "Bán hàng",
  vlog: "Vlog",
};

/** The genre a SKILL.md declares, or null when it isn't a genre skill. */
export function genreOfSkillMd(skillMd: string): VideoGenre | null {
  const genre = parseSkillMd(skillMd).meta["sunbee-genre"];
  return isVideoGenre(genre) ? genre : null;
}

export function syncGenreFolder(caller: Caller, folderName: string, files: GenreFolderFile[]): GenreSyncResult {
  const byPath = new Map(files.map((f) => [f.path.replace(/\\/g, "/"), f.text]));
  const skillMd = byPath.get("SKILL.md");
  if (!skillMd) throw new Error(`${folderName}: thiếu SKILL.md.`);
  const { meta } = parseSkillMd(skillMd);
  const genre = meta["sunbee-genre"];
  if (!isVideoGenre(genre)) throw new Error(`${folderName}: SKILL.md thiếu "sunbee-genre" hợp lệ (comedy, drama, storytelling, documentary, ad, sales, vlog).`);
  const formatValue = meta["sunbee-format"] ?? "any";
  if (formatValue !== "any" && !isVideoFormat(formatValue)) throw new Error(`${folderName}: "sunbee-format" phải là any, image, code hoặc clip.`);
  const format = formatValue === "any" ? null : (formatValue as VideoFormat);
  const slug = (meta.name || folderName).trim();
  const label = `${GENRE_NAMES[genre]}${format ? ` (${format === "image" ? "ảnh" : format === "code" ? "code" : "clip"})` : ""}`;
  const description = meta.description ?? "";
  const scriptText = byPath.get("script.md");
  const editText = byPath.get("edit.md");
  if (!scriptText && !editText) throw new Error(`${folderName}: cần ít nhất một trong script.md, edit.md.`);
  const references = files.filter((f) => !["SKILL.md", "script.md", "edit.md"].includes(f.path.replace(/\\/g, "/")));

  const result: GenreSyncResult = { genre, format, created: [], updated: [], warnings: [] };
  if (scriptText && scriptText.length > INSTRUCTIONS_LIMIT) {
    result.warnings.push(`${folderName}/script.md dài ${scriptText.length} ký tự — AI chỉ đọc ${INSTRUCTIONS_LIMIT} ký tự đầu; chuyển phần chi tiết sang file tham khảo.`);
  }

  const db = getDb();
  db.transaction(() => {
    const upsert = (part: "script" | "edit", type: SkillType, fields: { instructions?: string; editingStyle?: string }) => {
      const sourceKey = `${slug}#${part}`;
      const values = {
        ...fields,
        type,
        description,
        genre: GENRE_NAMES[genre],
        origin: "anthropic" as const,
        skillMd,
        videoGenre: genre,
        videoFormat: format,
        sourceKey,
      };
      const existing = getTemplateBySourceKey(caller.id, sourceKey);
      if (existing) {
        // The text before this sync stays restorable from the skill's versions.
        insertSkillVersion({ skillId: existing.id, userId: caller.id, kind: "snapshot", note: `Trước khi đồng bộ lại từ ${folderName}`, snapshot: snapshotOf(existing) });
        const updated = updateTemplate(caller.id, false, existing.id, values)!;
        result.updated.push(updated);
        return updated;
      }
      const created = saveTemplate(
        caller.id,
        withSkillDefaults({ ...values, videoFormat: format ?? undefined, name: `${label} · ${part === "script" ? "Kịch bản" : "Dựng"}` }),
      );
      result.created.push(created);
      return created;
    };
    const script = scriptText ? upsert("script", "script", { instructions: scriptText }) : null;
    if (editText) upsert("edit", "editing", { editingStyle: editText });

    // Reference files go with the script skill; the ones a previous sync attached (titled "<slug>/…") are replaced.
    const holder = script;
    if (holder) {
      for (const doc of listLinkedDocuments("skill", holder.id)) {
        if (doc.title.startsWith(`${slug}/`)) deleteDocument(caller.id, false, doc.id);
      }
      for (const file of references) {
        const doc = createDocument(caller.id, { title: `${slug}/${file.path}`, mime: "text/plain", textContent: file.text });
        linkDocument(doc.id, "skill", holder.id);
      }
    } else if (references.length) {
      result.warnings.push(`${folderName}: có file tham khảo nhưng không có script.md để gắn vào — bỏ qua.`);
    }
  })();
  return result;
}
