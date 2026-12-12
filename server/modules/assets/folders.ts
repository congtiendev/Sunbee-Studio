import type { LibraryAsset } from "../../../shared/types.js";
import { INSTAGRAM_LIBRARY_CATEGORY } from "../../../shared/capcut-templates.js";
import { PHOTO_LIBRARY_CATEGORY } from "../../../shared/photo-catalog.js";
import { getDb } from "../../services/db/client.js";

/**
 * The folders of the media library, so it never shows everything in one heap: the background clips (tagged
 * `video-nen`, the looping backdrops of the Threads videos), the background photos (the free photo catalog's and the
 * pictures downloaded from Instagram — the templates' slot pictures), the background music, the memes (stickers and reaction pictures
 * tagged `meme-ghep`), one folder per project for the pictures its videos were made with (found through the scene
 * resources that list them), the audio, and what is left.
 */

export interface LibraryFolder {
  key: string;
  kind:
    "background" | "photo" | "music" | "meme" | "project" | "audio" | "other";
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

/** A background photo: the free photo catalog's ("Ảnh nền") or a picture downloaded from an Instagram post. */
const isPhoto = (a: Pick<LibraryAsset, "tags" | "mediaType" | "category">) =>
  a.mediaType === "image" &&
  (a.tags.includes("anh-nen") ||
    a.tags.includes("instagram") ||
    a.category === PHOTO_LIBRARY_CATEGORY ||
    a.category === INSTAGRAM_LIBRARY_CATEGORY);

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

/**
 * Tags of pictures the studio made or brought in for a video (imported prompt packs, image tools, found real photos,
 * scratch pictures): they belong to their projects, not to a template's slot picker (4/12/2026).
 */
const STUDIO_TAGS = [
  "batch-import",
  "cong-cu-anh",
  "tim-tu-dong",
  "anh-tam",
  "item-anh-that",
  "nen-anh-that",
];

/** The items that are not a studio project's pictures (none of the project folders, none of the studio's tags). */
export function withoutStudioPictures(
  userId: string,
  assets: readonly LibraryAsset[],
): LibraryAsset[] {
  const keys = folderKeys(userId, assets);
  return assets.filter(
    (a) =>
      !keys.get(a.id)?.startsWith("project:") &&
      !a.tags.some((t) => STUDIO_TAGS.includes(t)),
  );
}

/** The folder key of each item, by asset id. */
export function folderKeys(
  userId: string,
  assets: readonly LibraryAsset[],
): Map<string, string> {
  const projects = projectsOfAssets(
    userId,
    assets.filter(
      (a) =>
        a.mediaType !== "audio" &&
        !isMeme(a) &&
        !isBackground(a) &&
        !isPhoto(a),
    ),
  );
  const out = new Map<string, string>();
  for (const a of assets) {
    if (isBackground(a)) out.set(a.id, "background");
    else if (isPhoto(a)) out.set(a.id, "photo");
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

/**
 * The folders in the order the page shows them: backdrops, background photos, music, memes, the projects (biggest
 * first), audio, the rest. Only the ones that hold something — but the background photos and the music always, as
 * the page adds to them there (Instagram, a video's sound).
 */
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
  const one = (
    key: string,
    kind: LibraryFolder["kind"],
    always = false,
  ): LibraryFolder[] =>
    counts.get(key) || always
      ? [{ key, kind, count: counts.get(key) ?? 0 }]
      : [];
  return [
    ...one("background", "background"),
    ...one("photo", "photo", true),
    ...one("music", "music", true),
    ...one("meme", "meme"),
    ...projectFolders,
    ...one("audio", "audio"),
    ...one("other", "other"),
  ];
}
