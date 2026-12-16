import { isSpriteSheetText } from "../../../shared/prompt-lock.js";
import { DEFAULT_EDIT_RECIPE } from "../../../shared/edit-recipe.js";
import type { SpritePreviewResponse, SpritePreviewTalk } from "../../../shared/edit-plan.js";
import type { User } from "../../../shared/types.js";
import { probeMedia } from "../../services/capcut/probe.js";
import { getFileForUser } from "../../services/storage/files.js";
import { listSceneResources } from "../assets/repo.js";
import {
  BUST_SHOT,
  ENTERS,
  LOOP_SHAPE_MAX,
  POSE_MIN_MS,
  SPREAD_MAX_FRAME_MS,
  isLimbDescription,
  poseGroups,
  spriteMode,
  spriteSchedule,
  tailFrames,
} from "./build-timeline.js";
import { loadPlanSetup } from "./plan-setup.js";
import { gridFromDescription, gridFromImage, sheetGridInImage, spriteFrames, type FrameHints, type SpriteGrid } from "./sprites.js";

/** How long the preview plays the builder's schedule, and the voice pattern it plays it against. */
const PREVIEW_MS = 9000;
const TALK_ON_MS = 2000;
const TALK_CYCLE_MS = 3000;

const speakingOf = (talk: SpritePreviewTalk) =>
  talk === "always" ? () => true : talk === "never" ? () => false : (ms: number) => ms % TALK_CYCLE_MS < TALK_ON_MS;

/**
 * Step 2's sprite preview: a picked sprite sheet cut into its frames by the builder's own `spriteFrames` (same grid,
 * same line-up) and the order the builder would show them in a shot (`spriteSchedule`, its pose groups and loop
 * frames) against a made-up voice — so the person sees before the build whether the drawings play smoothly.
 * The builder reads what a picture is from the AI's tags; this reads it from the words (the tags' fallback), and the
 * person can say it is a person or a thing.
 */
export async function spritePreview(
  user: User,
  videoId: string,
  assetId: string,
  opts: { person?: boolean; talk?: SpritePreviewTalk } = {},
): Promise<SpritePreviewResponse & { paths: string[] }> {
  const { version, admin, recipe } = loadPlanSetup(user, videoId);
  const asset = version.scenes.flatMap((s) => s.requiredAssets).find((a) => a.id === assetId);
  if (!asset) throw new Error("Không tìm thấy ảnh này trong kịch bản.");
  const pick = listSceneResources(videoId).find((p) => p.assetId === assetId);
  const local = pick ? /^\/api\/files\/([^/?#]+)$/.exec(pick.candidate.url) : null;
  const file = local ? getFileForUser(user.id, admin, local[1]!) : null;
  if (!pick || !file) throw new Error("Ảnh này chưa được chọn (hoặc không nằm trong thư viện).");
  const size = await probeMedia(file.absolutePath);
  if (!size.width || !size.height) throw new Error("Không đọc được ảnh.");
  const image = { path: file.absolutePath, width: size.width, height: size.height, cacheKey: file.id };

  // The grid as the builder finds it: written in the words, else read off the picture.
  let grid: SpriteGrid | null = null;
  let gridFrom: SpritePreviewResponse["gridFrom"] = "none";
  if (isSpriteSheetText(asset.description)) {
    grid = gridFromDescription(asset.description);
    gridFrom = grid ? "words" : "none";
    if (!grid) {
      grid = await gridFromImage(image.path, image.width, image.height);
      if (grid) gridFrom = "gutters";
    }
  } else if (asset.layer === "cutout") {
    grid = await sheetGridInImage(image.path, image.width, image.height);
    if (grid) gridFrom = "picture";
  }
  const sheet = grid ?? { cols: 1, rows: 1, frames: 1 };

  const roster = [...(version.characterRoster ?? []).map((c) => c.name), ...version.scenes.flatMap((s) => (s.characters ?? []).map((c) => c.name))]
    .map((n) => n.trim().toLowerCase())
    .filter(Boolean);
  const guessedPerson =
    asset.layer === "cutout" && asset.type !== "graphic" && (roster.some((n) => asset.description.toLowerCase().includes(n)) || /người dẫn|nhân vật/i.test(asset.description));
  const person = opts.person ?? guessedPerson;
  const hints: FrameHints = {
    character: person,
    bust: person && BUST_SHOT.test(`${asset.description} ${asset.placement ?? ""}`),
    inPlace: person && !ENTERS.test(`${asset.description} ${asset.placement ?? ""}`),
    ...(asset.layer === "cutout" && isLimbDescription(asset.description) ? { limb: true } : {}),
  };
  const media = await spriteFrames(image, sheet, hints);

  // How the builder plays it (see `pushLayer` in build-timeline.ts).
  const talk = opts.talk ?? "pattern";
  const speaking = speakingOf(talk);
  const count = media.paths.length;
  const shapes = media.motion?.frameShape;
  let mode = spriteMode(asset.description);
  let used = Array.from({ length: count }, (_, k) => k);
  if (mode === "loop" && shapes && shapes.length === count) {
    const steady = used.filter((k) => (shapes[k] ?? 1) <= LOOP_SHAPE_MAX);
    if (steady.length < 2) mode = "spread";
    else used = steady;
  }
  const baseMs = recipe?.sprite?.frameMs ?? DEFAULT_EDIT_RECIPE.sprite.frameMs;
  const frameMs = mode === "spread" ? Math.min(SPREAD_MAX_FRAME_MS, Math.max(baseMs, Math.floor((PREVIEW_MS * 0.85) / Math.max(1, used.length)))) : baseMs;
  const grouped = person && mode !== "loop" ? poseGroups(count, shapes).filter((g) => g.length >= 2) : [];
  const poses = grouped.length >= 2 && grouped.length * POSE_MIN_MS <= PREVIEW_MS ? grouped : [];
  const slots = spriteSchedule(
    used.length,
    0,
    PREVIEW_MS,
    frameMs,
    mode === "loop",
    person ? speaking : undefined,
    person && mode !== "loop" ? tailFrames(count, shapes) : [],
    poses,
  ).map((s) => ({ ...s, frame: used[s.frame] ?? s.frame }));

  return {
    assetId,
    sourceUrl: pick.candidate.url,
    sourceWidth: image.width,
    sourceHeight: image.height,
    grid: sheet,
    gridFrom,
    person,
    guessedPerson,
    hints: { bust: Boolean(hints.bust), inPlace: Boolean(hints.inPlace), limb: Boolean(hints.limb) },
    frameWidth: media.width,
    frameHeight: media.height,
    frames: count,
    frameShape: media.motion?.frameShape,
    frameStep: media.motion?.frameStep,
    distinct: media.motion?.distinct,
    mode,
    frameMs,
    loopFrames: mode === "loop" ? used : undefined,
    poses: poses.length ? poses : undefined,
    talk,
    talkPattern: { onMs: TALK_ON_MS, cycleMs: TALK_CYCLE_MS },
    durationMs: PREVIEW_MS,
    schedule: slots,
    paths: media.paths,
  };
}
