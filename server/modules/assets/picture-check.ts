import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { handIsSubject, handOwnerInScene } from "../../../shared/hand-owner.js";
import { gridForFrames, namedIn } from "../../../shared/prompt-lock.js";
import type {
  RecurringCharacter,
  PictureCheckItem,
  PictureCheckLook,
  PictureCheckResponse,
  RequiredAsset,
  SceneResource,
  ScriptScene,
  User,
} from "../../../shared/types.js";
import { dropAdvice, isEditorText, needsImage } from "../../../shared/types.js";
import { dataDir } from "../../env.js";
import { firstAvailableProvider, promptOf, runTask, taskContextFor } from "../../services/ai/task.js";
import { logger } from "../../services/logger.js";
import { getFileForUser, saveFile } from "../../services/storage/files.js";
import { loadPlanSetup } from "../edit-plan/plan-setup.js";
import { approvedScenesOf } from "../edit-plan/build-inputs.js";
import { redoMarksOf } from "../edit-plan/review/redo-marks-repo.js";
import { gridFromDescription, isSpriteSheet, sheetGridInImage, type SpriteGrid } from "../edit-plan/sprites.js";
import { probeMedia } from "../../services/capcut/probe.js";
import { setCharacterRoster } from "../script/repo.js";
import { earlierPicksOf, listSceneResources } from "./repo.js";
import {
  deletePictureChecks,
  listPictureChecks,
  savePictureChecks,
  type PictureCheckRow,
} from "./picture-checks-repo.js";
import { beginLiveCheck, type LiveCheck } from "./picture-check-live.js";
import { checkLooksTask, checkPicturesTask, type PictureToCheck } from "./tasks/check-pictures.js";
import { pickedThumbnails, thumbnailKey, type PickedThumbnail } from "./thumbnails.js";
import { readingsOf, thumbnailRows, thumbRowPickKey, type ThumbLayer } from "./thumbnail-check.js";

/**
 * Every picked picture compared with what it was meant to show (V4 24/11/2026, user: "cảnh 1-5 rất phi logic mà bạn vẫn
 * cho qua sau 17 lần test"): the builder and the review of a build look at layout, edges and sound; nothing looked at
 * whether the father wore the same shirt from one shot to the next. Two AI looks (`tasks/check-pictures.ts`):
 *  - per scene, each picture against its description, the roster and the scene's story;
 *  - per character, all of their pictures side by side, for a look that changes between shots.
 * Results are kept per picture with the pick and words they were made from: a new pick or new words are checked again,
 * everything else is read back without an AI call. What is found shows in step 2 and in step 3's list of pictures to
 * make again.
 */

type Caller = Pick<User, "id" | "role">;

/** Bump when what the check is told changes (the prompts themselves are part of the key already). */
const CHECK_VERSION = 7;
/** Scenes checked at once. */
const PARALLEL = 3;
/** Most pictures of one character laid side by side in one look. */
const LOOK_BATCH = 20;
/** Longest side of a picture sent to the AI (a sprite sheet is sent whole, larger, so its cells stay readable). */
const PICTURE_PX = 768;
const SHEET_PX = 1280;

const hash = (...parts: unknown[]) => createHash("sha1").update(JSON.stringify(parts)).digest("hex").slice(0, 20);

interface Picked {
  scene: ScriptScene;
  asset: RequiredAsset;
  pick: SceneResource;
  /** The pick and a signature of the words: what a stored result must match to still count. */
  pickKey: string;
  path: string;
  fileId: string;
  mime: string;
}

/** The pictures of these scenes that have a local image picked. */
function pickedPictures(caller: Caller, videoId: string, scenes: ScriptScene[]): Picked[] {
  const admin = caller.role === "admin";
  const picks = new Map(listSceneResources(videoId).map((r) => [r.assetId, r]));
  const out: Picked[] = [];
  for (const scene of scenes)
    for (const asset of scene.requiredAssets) {
      // (A face sheet is heads with their mouths open: not a picture of the scene to hold against its story.)
      if (!needsImage(asset) || isEditorText(asset) || asset.faceOf) continue;
      const pick = picks.get(asset.id);
      const fileId = pick ? /^\/api\/files\/([^/?#]+)$/.exec(pick.candidate.url)?.[1] : undefined;
      const file = fileId ? getFileForUser(caller.id, admin, fileId) : null;
      if (!pick || !file || !fileId) continue;
      out.push({
        scene,
        asset,
        pick,
        pickKey: `${pick.candidate.url}#${hash(asset.description).slice(0, 8)}`,
        path: file.absolutePath,
        fileId,
        mime: file.mime,
      });
    }
  return out;
}

function ffmpeg(args: string[]): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn("ffmpeg", ["-v", "error", "-y", ...args]);
    child.on("error", () => resolve(false));
    child.on("close", (code) => resolve(code === 0));
  });
}

/**
 * Cutouts written as a single picture that came back drawn as a sprite sheet, by file: the builder cuts them into
 * their frames (`sheetGridInImage`), so the check sees them as the sheet they are, not as "12 fathers on screen".
 */
const seenSheets = new Map<string, SpriteGrid | null>();
async function noteSeenSheets(pictures: Picked[]): Promise<void> {
  for (const p of pictures) {
    if (seenSheets.has(p.fileId) || p.asset.layer !== "cutout" || isSpriteSheet(p.asset.description)) continue;
    const size = await probeMedia(p.path).catch(() => null);
    const grid = size?.width && size.height ? await sheetGridInImage(p.path, size.width, size.height).catch(() => null) : null;
    seenSheets.set(p.fileId, grid);
  }
}
const seenSheetOf = (p: Picked) => seenSheets.get(p.fileId) ?? null;
const isSheetPicked = (p: Picked) => isSpriteSheet(p.asset.description) || seenSheetOf(p) !== null;

/** A JPEG of the picture small enough to send, cached by file. */
async function pictureDataUrl(p: Picked): Promise<string | null> {
  return fileDataUrl(p.path, p.fileId, isSheetPicked(p) ? SHEET_PX : PICTURE_PX);
}

async function fileDataUrl(path: string, fileId: string, px: number): Promise<string | null> {
  const out = join(dataDir(), "cache", "picture-check", `${fileId}_${px}.jpg`);
  if (!existsSync(out)) {
    await mkdir(dirname(out), { recursive: true });
    const ok = await new Promise<boolean>((resolve) => {
      const child = spawn("ffmpeg", [
        "-v",
        "error",
        "-y",
        "-i",
        path,
        "-vf",
        // Transparent cutouts on white, as they are drawn on paper.
        `scale=${px}:${px}:force_original_aspect_ratio=decrease,format=rgba,split[a][b];[a]drawbox=c=white:t=fill[w];[w][b]overlay`,
        "-frames:v",
        "1",
        "-q:v",
        "3",
        out,
      ]);
      child.on("error", () => resolve(false));
      child.on("close", (code) => resolve(code === 0));
    });
    if (!ok) return null;
  }
  return `data:image/jpeg;base64,${(await readFile(out)).toString("base64")}`;
}

export { clothingOf, handOwner } from "../../../shared/hand-owner.js";

const layerLabel = (a: RequiredAsset) =>
  a.layer === "scene"
    ? "nền"
    : isSpriteSheet(a.description)
      ? "lớp tách nền (sprite sheet)"
      : a.layer === "cutout"
        ? "lớp tách nền"
        : a.type;
const labelOf = (p: Picked) => {
  const seen = seenSheetOf(p);
  const layer = seen
    ? `lớp tách nền vẽ thành sprite sheet ${seen.cols}×${seen.rows} (mô tả ghi ảnh đơn; bộ dựng tự cắt từng khung và phát lần lượt, nên dạng lưới KHÔNG phải lỗi — chỉ xét nội dung từng khung)`
    : layerLabel(p.asset);
  return `Cảnh ${p.scene.index}${p.asset.shot !== undefined ? ` · shot ${p.asset.shot}` : ""} · ${layer}`;
};

/**
 * The results of these pictures that still hold (same pick, same words) — and of their shots' scene thumbnails: a
 * layer's measure on its thumbnail (`thumb`) holds while both picks do, a thumbnail's own check (`thumbnail`) while it does.
 */
function liveRows(rows: PictureCheckRow[], pictures: Picked[], thumbnails: PickedThumbnail[] = []): Map<string, PictureCheckRow[]> {
  const keyOf = new Map(pictures.map((p) => [p.asset.id, p.pickKey]));
  const thumbUrlOf = new Map(thumbnails.map((t) => [thumbnailKey(t.sceneIndex, t.shotOrder), t.url]));
  const measuredKeyOf = new Map(
    pictures.flatMap((p) => {
      const url = p.asset.shot !== undefined ? thumbUrlOf.get(thumbnailKey(p.scene.index, p.asset.shot)) : undefined;
      return url ? [[p.asset.id, thumbRowPickKey(p.pickKey, url)] as const] : [];
    }),
  );
  const thumbnailKeyOf = new Map(thumbnails.map((t) => [t.id, t.url]));
  const out = new Map<string, PictureCheckRow[]>();
  for (const r of rows) {
    const expected = r.kind === "thumb" ? measuredKeyOf.get(r.assetId) : r.kind === "thumbnail" ? thumbnailKeyOf.get(r.assetId) : keyOf.get(r.assetId);
    if (expected !== r.pickKey) continue;
    out.set(r.assetId, [...(out.get(r.assetId) ?? []), r]);
  }
  return out;
}

/** What a stored row says besides its problems (`seen` holds JSON since CHECK_VERSION 2; older rows hold plain text). */
interface RowNote {
  seen?: string;
  minor?: string[];
  reference?: string;
  rosterNote?: string;
  rosterLook?: string;
}
function noteOf(row: PictureCheckRow | undefined): RowNote {
  if (!row?.seen) return {};
  try {
    return JSON.parse(row.seen) as RowNote;
  } catch {
    return { seen: row.seen };
  }
}

function summary(
  pictures: Picked[],
  rows: PictureCheckRow[],
  characters: RecurringCharacter[],
  earlier: ReadonlyMap<string, number>,
  thumbnails: PickedThumbnail[],
  calls?: number,
): PictureCheckResponse {
  const live = liveRows(rows, pictures, thumbnails);
  const looks = new Map<string, PictureCheckLook>();
  const characterOf = new Map(characters.map((c) => [c.name, c]));
  for (const row of [...live.values()].flat()) {
    if (!row.kind.startsWith("look:") || looks.has(row.kind)) continue;
    const note = noteOf(row);
    const name = row.kind.slice(5);
    const character = characterOf.get(name);
    if (note.reference)
      looks.set(row.kind, {
        name,
        reference: note.reference,
        character: Boolean(character),
        ...(note.rosterNote ? { rosterNote: note.rosterNote } : {}),
        // Offered only while the roster still says something else.
        ...(note.rosterNote && note.rosterLook && character && character.appearance.trim() !== note.rosterLook
          ? { rosterLook: note.rosterLook }
          : {}),
        ...(character?.appearanceImageFileId ? { referenceUrl: `/api/files/${character.appearanceImageFileId}` } : {}),
      });
  }
  const items: PictureCheckItem[] = [];
  let okCount = 0;
  let unchecked = 0;
  for (const p of pictures) {
    const mine = live.get(p.asset.id) ?? [];
    // (A layer the pixel measure found different from its scene thumbnail shows even before the AI has looked at it.)
    if (!mine.some((r) => r.kind === "scene" || (r.kind === "thumb" && r.problems.length > 0))) {
      unchecked += 1;
      continue;
    }
    const problems = [...new Set(mine.flatMap((r) => r.problems))];
    if (problems.length === 0) {
      okCount += 1;
      continue;
    }
    items.push({
      assetId: p.asset.id,
      sceneIndex: p.scene.index,
      ...(p.asset.shot !== undefined ? { shotOrder: p.asset.shot } : {}),
      description: p.asset.description.replace(/\s+/g, " ").slice(0, 140),
      imageUrl: p.pick.candidate.previewUrl ?? p.pick.candidate.url,
      problems,
      checkedAt: mine.map((r) => r.checkedAt).sort((a, b) => a.localeCompare(b)).at(-1)!,
      ...(() => {
        const note = noteOf(mine.find((r) => r.kind === "scene") ?? mine.find((r) => r.kind === "thumb"));
        return { ...(note.seen ? { seen: note.seen } : {}), ...(note.minor?.length ? { minor: note.minor } : {}) };
      })(),
      ...dropAdvice(p.asset, 1 + (earlier.get(p.asset.id) ?? 0)),
    });
  }
  // The scene thumbnails found wrong themselves (a thing to read in the subtitle band, a hand off the frame's edge).
  for (const t of thumbnails) {
    const mine = (live.get(t.id) ?? []).filter((r) => r.kind === "thumbnail");
    const problems = [...new Set(mine.flatMap((r) => r.problems))];
    if (problems.length === 0) continue;
    items.push({
      assetId: t.id,
      sceneIndex: t.sceneIndex,
      shotOrder: t.shotOrder,
      description: `Ảnh cảnh mẫu — cảnh ${t.sceneIndex} · shot ${t.shotOrder}`,
      imageUrl: t.previewUrl,
      problems,
      checkedAt: mine.map((r) => r.checkedAt).sort((a, b) => a.localeCompare(b)).at(-1)!,
      thumbnail: true,
    });
  }
  items.sort((a, b) => a.sceneIndex - b.sceneIndex || (a.shotOrder ?? 0) - (b.shotOrder ?? 0));
  return { items, okCount, unchecked, looks: [...looks.values()], ...(calls !== undefined ? { calls } : {}) };
}

function scenesIn(caller: Caller, videoId: string, range: { fromScene?: number; toScene?: number }) {
  const { version, canvas } = loadPlanSetup(caller, videoId);
  const scenes = version.scenes.filter(
    (s) => (range.fromScene === undefined || s.index >= range.fromScene) && (range.toScene === undefined || s.index <= range.toScene),
  );
  return { version, scenes, canvas };
}

/** The scene thumbnails of these scenes picked now (and still holding). */
const thumbnailsIn = (caller: Caller, videoId: string, scenes: ScriptScene[]) =>
  [...pickedThumbnails(caller, new Map(listSceneResources(videoId).map((r) => [r.assetId, r])), scenes).values()];

/** The stored results for the pictures picked now — no AI call. */
export function storedPictureChecks(caller: Caller, videoId: string, range: { fromScene?: number; toScene?: number } = {}): PictureCheckResponse {
  const { version, scenes } = scenesIn(caller, videoId, range);
  return summary(
    pickedPictures(caller, videoId, scenes),
    listPictureChecks(videoId),
    version.characterRoster ?? [],
    earlierPicksOf(videoId),
    thumbnailsIn(caller, videoId, scenes),
  );
}

/** Runs `fn` over the items, `limit` at a time. */
async function inBatches<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  for (let i = 0; i < items.length; i += limit) await Promise.all(items.slice(i, i + limit).map(fn));
}

/**
 * Checks the picked pictures of these scenes (only the ones whose pick, words or prompt changed since their last check)
 * and returns what is wrong with them.
 */
async function runCheck(
  caller: Caller,
  videoId: string,
  range: { fromScene?: number; toScene?: number } = {},
  report?: (label: string) => void,
): Promise<PictureCheckResponse> {
  const live = beginLiveCheck(videoId);
  try {
    return await checkWith(caller, videoId, range, live, report);
  } finally {
    live.finish();
  }
}

/** The picture as the page shows it in the live check. */
const livePicture = (p: Picked) => ({ assetId: p.asset.id, imageUrl: p.pick.candidate.previewUrl ?? p.pick.candidate.url, label: labelOf(p) });

async function checkWith(
  caller: Caller,
  videoId: string,
  range: { fromScene?: number; toScene?: number },
  live: LiveCheck,
  report?: (label: string) => void,
): Promise<PictureCheckResponse> {
  const { version, scenes, canvas } = scenesIn(caller, videoId, range);
  const ctx = taskContextFor(caller.id);
  const provider = firstAvailableProvider(ctx, "claude");
  if (!provider) throw new Error("Cần thiết lập API key (Anthropic hoặc OpenAI) để AI kiểm ảnh.");
  // Scenes the user approved (and unchanged since) are not looked at again (user 26/11/2026: "cảnh nào đã duyệt thì
  // không quét lại lỗi"); their pictures still stand beside the others when a character's looks are compared.
  const approved = approvedScenesOf(caller, videoId);
  // Nor a picture whose line the user marked done or skipped while it is still the picture picked (user 26/11/2026:
  // "đánh dấu bỏ qua hoặc đã sửa thì không quét lại lỗi đó nữa") — a mark holds the picked picture in its key.
  const marks = redoMarksOf(videoId);
  const marked = (p: Picked) => marks.has(`check|${p.asset.id}|${p.pick.candidate.previewUrl ?? p.pick.candidate.url}`);
  const pictures = pickedPictures(caller, videoId, scenes.filter((s) => !approved.has(s.index))).filter((p) => !marked(p));
  const everyPicture = pickedPictures(caller, videoId, version.scenes);
  await noteSeenSheets(everyPicture);
  const roster = [...(version.characterRoster ?? []), ...(version.objectRoster ?? [])];
  const names = roster.map((r) => r.name);
  const lookOf = new Map(roster.map((r) => [r.name, r.appearance]));
  const objects = new Set((version.objectRoster ?? []).map((r) => r.name));
  const characterOf = new Map((version.characterRoster ?? []).map((c) => [c.name, c]));
  const scenePrompt = promptOf(ctx, checkPicturesTask, "system");
  const looksPrompt = promptOf(ctx, checkLooksTask, "system");
  const stored = listPictureChecks(videoId);
  const storedKey = new Map(stored.map((r) => [`${r.assetId}|${r.kind}`, r]));
  const images = new Map<string, string | null>();
  const imageOf = async (p: Picked) => {
    if (!images.has(p.asset.id)) images.set(p.asset.id, await pictureDataUrl(p));
    return images.get(p.asset.id) ?? null;
  };
  let calls = 0;
  // The scene thumbnails of the shots (28/11/2026): each scene's pictures are compared with them too.
  const thumbnails = thumbnailsIn(caller, videoId, scenes);
  const thumbnailsOfScene = (index: number) => thumbnails.filter((t) => t.sceneIndex === index);

  // 1. Each scene: its pictures against their words, the roster and the story.
  const byScene = new Map<number, Picked[]>();
  for (const p of pictures) byScene.set(p.scene.index, [...(byScene.get(p.scene.index) ?? []), p]);
  const sceneJobs = [...byScene.entries()].map(([index, mine]) => {
    const scene = mine[0]!.scene;
    const named = new Set(namedIn([scene.narration ?? "", scene.content, ...mine.map((p) => p.asset.description)].join(" \n "), names));
    // Names only: looks are compared across pictures by the look check, not against the roster's words here.
    const rosterLines = names.filter((n) => named.has(n));
    const story = `${scene.narration ?? scene.content}`.replace(/\s+/g, " ").trim();
    // A picture seen to be a sheet is looked at again once, told so (its old verdict judged 12 figures at once).
    const inputKey = (p: Picked) => {
      const seen = seenSheetOf(p);
      const parts = [
        CHECK_VERSION,
        scenePrompt,
        story,
        rosterLines,
        p.pickKey,
        mine.map((m) => m.pickKey),
        // Only a scene with thumbnails gets a new key (the others keep their results: no new AI look).
        ...(thumbnailsOfScene(index).length ? [thumbnailsOfScene(index).map((t) => t.url)] : []),
      ];
      return seen ? hash(...parts, `sheet:${seen.cols}x${seen.rows}`) : hash(...parts);
    };
    const fresh = mine.every((p) => {
      const row = storedKey.get(`${p.asset.id}|scene`);
      return row && row.pickKey === p.pickKey && row.inputKey === inputKey(p);
    });
    return { index, mine, story, rosterLines, inputKey, fresh };
  });
  const toCheck = sceneJobs.filter((j) => !j.fresh);
  live.scenes(toCheck.map((job) => ({ index: job.index, pictures: job.mine.map(livePicture) })));
  let done = 0;
  await inBatches(toCheck, PARALLEL, async (job) => {
    live.sceneStarted(job.index);
    const sent: PictureToCheck[] = [];
    const pickedOf = new Map<string, Picked>();
    for (const p of job.mine) {
      const image = await imageOf(p);
      if (!image) continue;
      sent.push({ id: p.asset.id, label: labelOf(p), description: p.asset.description, image });
      pickedOf.set(p.asset.id, p);
    }
    if (sent.length === 0) {
      live.sceneDone(job.index, new Set());
      return;
    }
    const shots = new Set(job.mine.map((p) => p.asset.shot));
    const thumbs = (
      await Promise.all(
        thumbnailsOfScene(job.index)
          .filter((t) => shots.has(t.shotOrder))
          .map(async (t) => ({ shot: t.shotOrder, image: await fileDataUrl(t.path, t.fileId, PICTURE_PX) })),
      )
    ).filter((t): t is { shot: number; image: string } => Boolean(t.image));
    calls += 1;
    const verdicts = await runTask(
      checkPicturesTask,
      {
        sceneIndex: job.index,
        story: job.story,
        roster: job.rosterLines,
        pictures: sent,
        ...(thumbs.length ? { thumbnails: thumbs } : {}),
        provider,
      },
      ctx,
    );
    const byId = new Map(verdicts.map((v) => [v.id, v]));
    live.sceneDone(job.index, new Set(verdicts.filter((v) => v.problems.length === 0).map((v) => v.id)));
    savePictureChecks(
      sent
        .filter((s) => byId.has(s.id))
        .map((s) => {
          const v = byId.get(s.id)!;
          const picked = pickedOf.get(s.id)!;
          return {
            videoId,
            assetId: s.id,
            kind: "scene",
            pickKey: picked.pickKey,
            inputKey: job.inputKey(picked),
            ok: v.problems.length === 0,
            problems: v.problems,
            seen: JSON.stringify({ seen: v.seen, minor: v.minor }),
          };
        }),
    );
    done += 1;
    report?.(`Kiểm ảnh với mô tả: cảnh ${done}/${toCheck.length}`);
  });

  // 1b. Each shot with a scene thumbnail (2/12/2026): the thumbnail read like a drawing (AI, once per thumbnail), its own
  // geometry checked (a thing to read in the subtitle band, a hand off the frame's edge), and every picked layer of the
  // shot measured on it by its pixels — the builder's own measure, so a layer it could not lay from the thumbnail is
  // found here, on that picture, before a build. Not the approved scenes', nor a line the user marked.
  const thumbsInScope = thumbnails.filter((t) => !approved.has(t.sceneIndex) && !marks.has(`check|${t.id}|${t.previewUrl}`));
  if (thumbsInScope.length > 0) {
    report?.(`Đọc ảnh cảnh mẫu (${thumbsInScope.length})`);
    const { readings, asked } = await readingsOf(caller, scenes, thumbsInScope, { provider }, report);
    calls += asked;
    const layers: ThumbLayer[] = pictures.map((p) => ({
      scene: p.scene,
      asset: p.asset,
      pickKey: p.pickKey,
      fileId: p.fileId,
      path: p.path,
      // The grid the builder cuts the picture by (`thumbnail-locate.ts` gridOf): its words, else the one seen in it.
      grid: isSpriteSheet(p.asset.description) ? gridFromDescription(p.asset.description) : seenSheetOf(p),
    }));
    savePictureChecks(await thumbnailRows(caller, videoId, version, canvas, thumbsInScope, readings, layers, report));
  }

  // 2. Each character: ALL of their pictures in the video side by side, whatever range the scene check had (a look
  // compared within scenes 1–5 only is another comparison, and its rows would overwrite the whole video's).
  const ownerOf = handOwners(everyPicture, version.characterRoster ?? []);
  for (const name of names) {
    const handOf = (p: Picked) => !objects.has(name) && ownerOf.get(p.asset.id) === name;
    const theirs = everyPicture.filter((p) => namedIn(p.asset.description, names).includes(name) || handOf(p));
    const kind = `look:${name}`;
    // Fewer than two pictures: nothing to compare — and an earlier comparison's rows no longer hold.
    deletePictureChecks(videoId, kind, theirs.length < 2 ? [] : theirs.map((p) => p.asset.id));
    if (theirs.length < 2) continue;
    for (let i = 0; i < theirs.length; i += LOOK_BATCH) {
      const batch = theirs.slice(i, i + LOOK_BATCH);
      // (The reference picture is not part of the key: it is locked FROM these pictures, so locking it must not make
      // the next check look at them all again.)
      const referenceId = characterOf.get(name)?.appearanceImageFileId;
      const inputKey = hash(CHECK_VERSION, looksPrompt, name, lookOf.get(name) ?? "", batch.map((p) => `${p.pickKey}|${handOf(p)}`));
      const fresh = batch.every((p) => {
        const row = storedKey.get(`${p.asset.id}|${kind}`);
        return row && row.pickKey === p.pickKey && row.inputKey === inputKey;
      });
      if (fresh) continue;
      const sent: PictureToCheck[] = [];
      // The approved reference picture first: the look the others are held to.
      const referenceFile = referenceId ? getFileForUser(caller.id, caller.role === "admin", referenceId) : null;
      const referenceImage = referenceFile && referenceId ? await fileDataUrl(referenceFile.absolutePath, referenceId, PICTURE_PX) : null;
      if (referenceImage)
        sent.push({ id: REFERENCE_ID, label: `ẢNH MẪU đã duyệt của ${name}`, description: `Ảnh mẫu của ${name}`, image: referenceImage });
      // One picture reused in several scenes is sent once (three copies of one picture made a "majority").
      const firstOfFile = new Map<string, Picked>();
      for (const p of batch) if (!firstOfFile.has(p.fileId)) firstOfFile.set(p.fileId, p);
      for (const p of firstOfFile.values()) {
        const image = await imageOf(p);
        if (image) sent.push({ id: p.asset.id, label: `${labelOf(p)}${handOf(p) ? ` · chỉ thấy tay của ${name}` : ""}`, description: p.asset.description, image });
      }
      if (sent.filter((x) => x.id !== REFERENCE_ID).length < 2) continue;
      report?.(`So dáng vẻ ${name} qua ${sent.length} ảnh`);
      calls += 1;
      live.lookStarted(name, [...firstOfFile.values()].map(livePicture));
      const verdict = await runTask(checkLooksTask, { name, object: objects.has(name), look: lookOf.get(name) ?? "", pictures: sent, provider }, ctx);
      live.lookDone(name, new Set(verdict.differs.map((d) => d.id)));
      const problemOf = new Map<string, string[]>();
      for (const d of verdict.differs) {
        const fileId = everyPicture.find((p) => p.asset.id === d.id)?.fileId;
        if (fileId) problemOf.set(fileId, [...(problemOf.get(fileId) ?? []), d.problem]);
      }
      savePictureChecks(
        batch.map((p) => ({
          videoId,
          assetId: p.asset.id,
          kind,
          pickKey: p.pickKey,
          inputKey,
          ok: !problemOf.has(p.fileId),
          problems: problemOf.get(p.fileId) ?? [],
          seen: JSON.stringify({
            reference: verdict.reference,
            rosterNote: verdict.rosterDiffers ? verdict.rosterNote : "",
            rosterLook: verdict.rosterLook,
          }),
        })),
      );
    }
  }
  // 3. A character with no reference picture yet gets one: their clearest picture that matches the others.
  live.references();
  const characters = await lockReferencePictures(caller, videoId, version.id, everyPicture);
  logger.info("picture check", { videoId, pictures: pictures.length, calls });
  return summary(pictures, listPictureChecks(videoId), characters, earlierPicksOf(videoId), thumbsInScope, calls);
}

/**
 * Checks run now, per video: the check after an import, the dialog's button and a build share one run instead of
 * each paying for the same AI calls (and each locking its own reference picture).
 */
const running = new Map<string, { range: string; run: Promise<PictureCheckResponse> }>();
export function checkPictures(
  caller: Caller,
  videoId: string,
  range: { fromScene?: number; toScene?: number } = {},
  report?: (label: string) => void,
): Promise<PictureCheckResponse> {
  const rangeKey = `${range.fromScene ?? ""}|${range.toScene ?? ""}`;
  const current = running.get(videoId);
  // The same ask while one runs: the same answer.
  if (current?.range === rangeKey) return current.run;
  // Another range while one runs (a build's scenes 1–5 during the dialog's whole check): it waits, then reads back what
  // that run just paid for — one run per video at a time, so looks are compared and references locked once.
  const run = (current?.run ?? Promise.resolve())
    .catch(() => undefined)
    .then(() => runCheck(caller, videoId, range, report))
    .finally(() => {
      if (running.get(videoId)?.run === run) running.delete(videoId);
    });
  running.set(videoId, { range: rangeKey, run });
  return run;
}

/** The owner of every hand-only picture that names no one (asset id → roster name). */
function handOwners(pictures: Picked[], characters: RecurringCharacter[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const p of pictures) {
    // (A background is never a hand picture: "không người, không bàn tay" beside a hand of the same shot was taken for one.)
    const owner = p.asset.layer === "scene" ? null : handOwnerInScene(p.asset.description, p.scene, characters, p.asset.shot);
    if (owner) out.set(p.asset.id, owner);
  }
  return out;
}

/** The id the approved reference picture goes under in a look check (never a picture of the video). */
const REFERENCE_ID = "anh-mau";

/**
 * The grid of a sprite sheet, read as the builder reads it (`gridFromDescription`: "4×2", "lưới 3×4"), else the usual
 * grid of its frame count ("8 khung" → 4×2).
 */
function sheetGrid(description: string): { cols: number; rows: number } {
  const named = gridFromDescription(description);
  if (named) return { cols: named.cols, rows: named.rows };
  const frames = /(\d+)\s*khung/i.exec(description);
  return frames ? gridForFrames(Number(frames[1])) : { cols: 4, rows: 3 };
}

/**
 * Which picture shows a character best on their own: a cutout naming no other PERSON (a phone in their hand is fine),
 * that the look check passed — a single picture before a sprite sheet (whose first cell is taken). Never a background
 * (people drawn in), never a hand. `people` are the roster's characters only (agent test 24/11/2026: with props counted,
 * the father's every picture "named" the phone too and he got no reference at all).
 */
export function referenceCandidate<T extends { description: string; layer?: string; passed: boolean }>(
  name: string,
  people: readonly string[],
  pictures: T[],
): T | null {
  const alone = pictures.filter(
    (p) =>
      p.passed &&
      p.layer === "cutout" &&
      !handIsSubject(p.description) &&
      namedIn(p.description, people).join("|") === name,
  );
  return alone.find((p) => !isSpriteSheet(p.description)) ?? alone[0] ?? null;
}

/**
 * Locks each character's look (user 24/11/2026: "khoá dáng vẻ nhân vật bằng ảnh mẫu"): a roster character with no
 * reference picture gets one, saved as their `appearanceImageFileId` — every prompt pack after it attaches it as
 * `nhan-vat-*` and names it in the prompt's fixed looks, so ChatGPT draws them from a picture of themselves instead
 * of guessing from words (or from the style sample's people). Returns the roster as it is now.
 */
async function lockReferencePictures(
  caller: Caller,
  videoId: string,
  versionId: string,
  pictures: Picked[],
): Promise<RecurringCharacter[]> {
  const characters = loadPlanSetup(caller, videoId).version.characterRoster ?? [];
  const people = characters.map((c) => c.name);
  const live = liveRows(listPictureChecks(videoId), pictures);
  const locked = new Map<string, string>();
  for (const character of characters) {
    if (character.appearanceImageFileId) continue;
    const mine = pictures.map((p) => {
      const look = (live.get(p.asset.id) ?? []).find((r) => r.kind === `look:${character.name}`);
      return { picked: p, description: p.asset.description, layer: p.asset.layer, passed: Boolean(look?.ok) };
    });
    const best = referenceCandidate(character.name, people, mine);
    if (!best) continue;
    let image: { buffer: Buffer; mime: string } | null = null;
    if (isSheetPicked(best.picked)) {
      const { cols, rows } = seenSheetOf(best.picked) ?? sheetGrid(best.description);
      const out = join(dataDir(), "cache", "picture-check", `${best.picked.fileId}_cell1_${cols}x${rows}.png`);
      await mkdir(dirname(out), { recursive: true });
      if (await ffmpeg(["-i", best.picked.path, "-vf", `crop=iw/${cols}:ih/${rows}:0:0`, "-frames:v", "1", out]))
        image = { buffer: await readFile(out), mime: "image/png" };
    } else image = { buffer: await readFile(best.picked.path), mime: best.picked.mime };
    if (!image) continue;
    const ext = image.mime === "image/jpeg" ? "jpg" : image.mime === "image/webp" ? "webp" : "png";
    const stored = await saveFile(caller.id, "character-reference", image.buffer, `anh-mau-${character.name}.${ext}`, image.mime);
    locked.set(character.name, stored.id);
    logger.info("reference picture locked", { videoId, name: character.name, from: best.picked.asset.id });
  }
  if (locked.size === 0) return characters;
  // Read the roster again right before writing, and only add the pictures: a look put in meanwhile stays.
  const now = loadPlanSetup(caller, videoId).version.characterRoster ?? [];
  const next = now.map((c) => (!c.appearanceImageFileId && locked.has(c.name) ? { ...c, appearanceImageFileId: locked.get(c.name)! } : c));
  setCharacterRoster(caller.id, caller.role === "admin", versionId, next);
  return next;
}

/**
 * Puts the look most pictures draw into the roster (the check's `rosterLook`), when the user agrees: every prompt
 * after it carries that look, instead of every picture being drawn again to match words nobody followed.
 */
export function applyRosterLook(caller: Caller, videoId: string, name: string): RecurringCharacter[] {
  const { version } = loadPlanSetup(caller, videoId);
  // Only what was seen in the pictures picked NOW.
  const live = liveRows(listPictureChecks(videoId), pickedPictures(caller, videoId, version.scenes));
  const look = [...live.values()]
    .flat()
    .filter((r) => r.kind === `look:${name}`)
    .map((r) => noteOf(r).rosterLook)
    .find(Boolean);
  if (!look) throw new Error("Chưa có dáng vẻ nào để sửa bảng nhân vật — bấm Kiểm trước.");
  const roster = version.characterRoster ?? [];
  if (!roster.some((c) => c.name === name)) throw new Error("Không có nhân vật này trong bảng.");
  const next = roster.map((c) => (c.name === name ? { ...c, appearance: look } : c));
  setCharacterRoster(caller.id, caller.role === "admin", version.id, next);
  return next;
}

/** Lines for step 3's list of pictures to make again: the pictures picked now that the check found wrong. */
export function pictureCheckProblems(caller: Caller, videoId: string): PictureCheckItem[] {
  try {
    // Not the approved scenes' (they are not looked at again, and their old findings are not raised again).
    const approved = approvedScenesOf(caller, videoId);
    return storedPictureChecks(caller, videoId).items.filter((item) => !approved.has(item.sceneIndex));
  } catch {
    return [];
  }
}
