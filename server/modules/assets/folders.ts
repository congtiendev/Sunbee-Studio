import type { LibraryAsset } from "../../../shared/types.js";
import { getDb } from "../../services/db/client.js";

/**
 * The folders of the media library, so it never shows everything in one heap: the background clips (tagged
 * `video-nen`, the looping backdrops of the Threads videos), the memes (stickers and reaction pictures
 * tagged `meme-ghep`), one folder per project for the pictures its videos were made with (found through the scene
 * resources that list them), the audio, and what is left.
 */

export interface LibraryFolder {
  key: string;
  kind: "background" | "music" | "meme" | "project" | "audio" | "other";
  /** A project's name; the other kinds are named by the page. */
  name?: string;
  count: number;
}

/** The tag of a clip made to loop behind a video (a backdrop). */
export const BACKGROUND_TAG = "video-nen";
const isBackground = (a: Pick<LibraryAsset, "tags" | "mediaType">) =>
  a.mediaType === "video" && a.tags.includes(BACKGROUND_TAG);

/** The tag of a track made to play softly under a voice (music, not a sound effect). */
export const MUSIC_TAG = "nhac-nen";
const isMusic = (a: Pick<LibraryAsset, "tags" | "mediaType" | "category">) =>
  a.mediaType === "audio" &&
  (a.tags.includes(MUSIC_TAG) || /nhạc|music/i.test(a.category ?? ""));

const isMeme = (a: Pick<LibraryAsset, "tags" | "category">) =>
  a.category === "meme" || a.tags.includes("meme-ghep");

/** Which project each library item was used in (its first one), by asset id. */
function projectsOfAssets(
  userId: string,
  assets: readonly Pick<LibraryAsset, "id" | "fileId" | "name">[],
): Map<string, { id: string; name: string }> {
  const rows = getDb()
    .prepare(
      `SELECT s.candidate_json AS json, p.id AS project_id, p.name AS project_name
       FROM scene_resources s
       JOIN videos v ON v.id = s.video_id AND v.deleted_at IS NULL
       JOIN categories c ON c.id = v.category_id AND c.deleted_at IS NULL
       JOIN projects p ON p.id = c.project_id AND p.deleted_at IS NULL
       WHERE s.user_id = ? AND s.candidate_json IS NOT NULL`,
    )
    .all(userId) as {
    json: string;
    project_id: string;
    project_name: string;
  }[];
  // A picture made from a video's prompts is named after its description: the prompt that holds the name tells the video.
  const prompts = getDb()
    .prepare(
      `SELECT a.description || ' ' || a.prompt AS text, p.id AS project_id, p.name AS project_name
       FROM asset_prompts a
       JOIN videos v ON v.id = a.video_id AND v.deleted_at IS NULL
       JOIN categories c ON c.id = v.category_id AND c.deleted_at IS NULL
       JOIN projects p ON p.id = c.project_id AND p.deleted_at IS NULL
       WHERE a.user_id = ?`,
    )
    .all(userId) as {
    text: string;
    project_id: string;
    project_name: string;
  }[];
  const out = new Map<string, { id: string; name: string }>();
  for (const a of assets) {
    const row = rows.find(
      (r) => r.json.includes(a.id) || r.json.includes(a.fileId),
    );
    if (row) {
      out.set(a.id, { id: row.project_id, name: row.project_name });
      continue;
    }
    const words = (a.name ?? "")
      .replace(/^(Item|Nền|Sprite sheet[^:]*):\s*/i, "")
      .slice(0, 40);
    if (words.length < 12) continue;
    const prompt = prompts.find((r) => r.text.includes(words));
    if (prompt)
      out.set(a.id, { id: prompt.project_id, name: prompt.project_name });
  }
  return out;
}

/** The folder key of each item, by asset id. */
export function folderKeys(
  userId: string,
  assets: readonly LibraryAsset[],
): Map<string, string> {
  const projects = projectsOfAssets(
    userId,
    assets.filter(
      (a) => a.mediaType !== "audio" && !isMeme(a) && !isBackground(a),
    ),
  );
  const out = new Map<string, string>();
  for (const a of assets) {
    if (isBackground(a)) out.set(a.id, "background");
    else if (isMusic(a)) out.set(a.id, "music");
    else if (isMeme(a)) out.set(a.id, "meme");
    else if (a.mediaType === "audio") out.set(a.id, "audio");
    else {
      const project = projects.get(a.id);
      out.set(a.id, project ? `project:${project.id}` : "other");
    }
  }
  return out;
}

/** The folders that hold something, in the order the page shows them: memes, the projects (biggest first), audio, the rest. */
export function libraryFolders(
  userId: string,
  assets: readonly LibraryAsset[],
): LibraryFolder[] {
  const keys = folderKeys(userId, assets);
  const projects = projectsOfAssets(
    userId,
    assets.filter((a) => keys.get(a.id)?.startsWith("project:")),
  );
  const counts = new Map<string, number>();
  for (const key of keys.values()) counts.set(key, (counts.get(key) ?? 0) + 1);
  const names = new Map(
    [...projects.values()].map((p) => [`project:${p.id}`, p.name]),
  );
  const projectFolders = [...counts]
    .filter(([key]) => key.startsWith("project:"))
    .sort((a, b) => b[1] - a[1])
    .map(([key, count]): LibraryFolder => ({
      key,
      kind: "project",
      name: names.get(key),
      count,
    }));
  const one = (key: string, kind: LibraryFolder["kind"]): LibraryFolder[] =>
    counts.get(key) ? [{ key, kind, count: counts.get(key)! }] : [];
  return [
    ...one("background", "background"),
    ...one("music", "music"),
    ...one("meme", "meme"),
    ...projectFolders,
    ...one("audio", "audio"),
    ...one("other", "other"),
  ];
}
