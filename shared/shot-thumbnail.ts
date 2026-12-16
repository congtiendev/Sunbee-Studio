import type {
  AssetBox,
  RequiredAsset,
  SceneShot,
  ScriptScene,
} from "./types.js";
import { isAmbient, isEditorText, needsImage } from "./types.js";

/**
 * The SCENE THUMBNAIL of a shot (28/11/2026, user: "trước khi dựng cảnh ảnh là tạo ảnh của cảnh đó trước, sau đó mới bóc
 * tách các phần tử lẻ … chatgpt sẽ dựa theo thumbnail đó để tránh tạo sai ảnh và ở phần dựng video AI cũng dựa vào đó mà
 * sắp xếp phần tử"): one whole 16:9 picture of the shot as it should look on screen — background, people facing the right
 * way, items, titles and labels in their places, the subtitle band left free. ChatGPT draws it FIRST; every separate
 * picture of the shot (background, sprite sheets, cutout items) is then drawn to match it, and the edit lays its layers
 * where the thumbnail shows them. It is a reference only, never a picture of the video.
 *
 * It is not one of the scene's `requiredAssets` (the builder, the picture check and the shot planner never see it as a
 * layer): its pick is kept in `scene_resources` under `shotThumbnailId` and its prompt in `asset_prompts` under
 * `thumbnailDescription`, like any picture's.
 */

/** Pictures of a shot the thumbnail shows: every picture to make or find for it (not the editor's own words). */
export function shotPictures(
  scene: ScriptScene,
  shot: Pick<SceneShot, "order">,
): RequiredAsset[] {
  return scene.requiredAssets.filter(
    // (Not a background's ambient sprite: it is part of its background, drawn over its own spot.)
    // (Nor a puppet body's face sheet: the body is what the frame shows.)
    (a) => a.shot === shot.order && needsImage(a) && !isEditorText(a) && !isAmbient(a) && !a.faceOf,
  );
}

/** The editor's words of a shot (titles, labels): drawn on the thumbnail only to show where they go and how big. */
export function shotWords(
  scene: ScriptScene,
  shot: Pick<SceneShot, "order">,
): RequiredAsset[] {
  return scene.requiredAssets.filter(
    (a) => a.shot === shot.order && isEditorText(a),
  );
}

/** A shot made of two or more pictures (a background and what is laid on it) gets a thumbnail; one picture alone does not. */
export function needsThumbnail(
  scene: ScriptScene,
  shot: Pick<SceneShot, "order">,
): boolean {
  return shotPictures(scene, shot).length >= 2;
}

/** FNV-1a, 32 bits, as 8 hex digits — the same in the browser and on the server. */
function fnv(text: string, seed = 0x811c9dc5): string {
  let h = seed >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

export const THUMBNAIL_PREFIX = "thumb-";

/**
 * The thumbnail's slot id: from the ids of the shot's pictures, so planning the shot again with the same pictures
 * (`keepAssetIds` keeps their ids) keeps its thumbnail, and other pictures make it a new slot.
 */
export function shotThumbnailId(
  scene: ScriptScene,
  shot: Pick<SceneShot, "order">,
): string {
  const ids = shotPictures(scene, shot)
    .map((a) => a.id)
    .sort()
    .join("|");
  return `${THUMBNAIL_PREFIX}${fnv(ids)}${fnv(ids, 0x2545f491)}`;
}

export function isThumbnailId(assetId: string): boolean {
  return assetId.startsWith(THUMBNAIL_PREFIX);
}

/** "ngang 57–93%, dọc 30–90%": where a picture sits on the frame. */
export function areaWords(box: AssetBox): string {
  return `ngang ${Math.round(box.left * 100)}–${Math.round((box.left + box.width) * 100)}%, dọc ${Math.round(box.top * 100)}–${Math.round((box.top + box.height) * 100)}%`;
}

/**
 * The thumbnail's description: what the whole shot shows, picture by picture — its prompt is saved under it, and a pick
 * made for other words is a picture to make again (as for every picture).
 */
export function thumbnailDescription(
  scene: ScriptScene,
  shot: SceneShot,
): string {
  const pictures = shotPictures(scene, shot).map(
    (a) =>
      `- ${a.layer === "scene" ? "[nền] " : ""}${a.description.trim()}${a.box ? ` (vùng ${areaWords(a.box)})` : ""}`,
  );
  const words = shotWords(scene, shot).map(
    (a) =>
      `- [chữ] "${(a.text ?? "").replace(/\s+/g, " ").trim()}"${a.box ? ` (vùng ${areaWords(a.box)})` : ""}`,
  );
  return [
    `Ảnh cảnh mẫu — cảnh ${scene.index} · shot ${shot.order}: ${shot.subject.trim()}`,
    ...pictures,
    ...words,
  ].join("\n");
}

/** Every shot of the scenes that gets a thumbnail, with its slot id and description, in screen order. */
export function thumbnailsOf(
  scenes: ScriptScene[],
): { scene: ScriptScene; shot: SceneShot; id: string; description: string }[] {
  return [...scenes]
    .sort((a, b) => a.index - b.index)
    .flatMap((scene) =>
      [...(scene.shots ?? [])]
        .sort((a, b) => a.order - b.order)
        .filter((shot) => needsThumbnail(scene, shot))
        .map((shot) => ({
          scene,
          shot,
          id: shotThumbnailId(scene, shot),
          description: thumbnailDescription(scene, shot),
        })),
    );
}

/** A readable thing (a screen, a card, a paper) on a scene thumbnail ends this high at most (share of the image height): above the subtitle band with room to spare. */
export const THUMBNAIL_READABLE_BOTTOM_SHARE = 0.75;

const CROPS: [RegExp, string][] = [
  [/toàn thân/i, "full body, feet on the floor"],
  [
    /từ (?:đầu )?gối (?:trở )?lên|cắt (?:ở|ngang) gối/i,
    "from the knees up, cut exactly at the bottom edge of the image",
  ],
  [
    /từ đùi (?:trở )?lên|cắt (?:ở|ngang) đùi/i,
    "from the mid-thighs up, cut exactly at the bottom edge of the image (no knees, legs or floor below)",
  ],
  [
    /từ (?:hông|eo) (?:trở )?lên|cắt (?:ở|ngang) (?:hông|eo|thắt lưng)/i,
    "from the hips up, cut exactly at the bottom edge of the image",
  ],
  [
    /từ ngực (?:trở )?lên|đầu[–-]ngực|cắt (?:ở|ngang) ngực/i,
    "from the chest up, cut exactly at the bottom edge of the image",
  ],
  [
    /đầu[–-]vai|cận (?:mặt|đầu)/i,
    "head and shoulders, the shoulders cut by the bottom edge of the image",
  ],
];
const READABLE =
  /màn hình|điện thoại|thẻ|tờ (?:giấy|đơn|báo)|giấy|biển|bảng|danh sách|thông báo/i;

/**
 * The framing every scene thumbnail prompt must keep, written by code (2/12/2026): how each person of the shot is cut —
 * the same as their own picture's words ("từ đùi lên"), since the layer is laid at the thumbnail's head size and a
 * thumbnail drawing more body leaves the cut floating — and readable things kept above the subtitle band by a number
 * (s5/2: "above the subtitles" in words, the card drawn down to 92% of the frame twice). English, like the prompts.
 */
export function thumbnailFrameRules(description: string): string {
  const lines: string[] = [];
  for (const raw of description.split("\n")) {
    const line = raw.replace(/^-\s*/, "").trim();
    if (
      !line ||
      line.startsWith("[nền]") ||
      line.startsWith("[chữ]") ||
      line.startsWith("Ảnh cảnh mẫu")
    )
      continue;
    // Who or what the line is about: its words after the sprite sheet's header, up to the first comma.
    const subject = (line.split(/nền trong suốt:\s*/i)[1] ?? line)
      .split(/[,;(]/)[0]!
      .trim()
      .slice(0, 60);
    const crop = CROPS.find(([re]) => re.test(line))?.[1];
    if (crop) lines.push(`${subject}: ${crop}.`);
    else if (READABLE.test(line))
      lines.push(
        `${subject}: the readable part (screen, card, paper) ends above ${Math.round(THUMBNAIL_READABLE_BOTTOM_SHARE * 100)}% of the image height — only a hand or wrist holding it may go lower.`,
      );
  }
  return lines.length ? `Framing (must keep): ${lines.join(" ")}` : "";
}
