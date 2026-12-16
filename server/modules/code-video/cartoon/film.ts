import { existsSync } from "node:fs";
import { appendFile, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { CartoonScene, CartoonScenePlan, CartoonStage } from "../../../../shared/cartoon-film.js";
import { needsProductImages, photosBySlot } from "../../../../shared/product-images.js";
import type { ScriptScene, User } from "../../../../shared/types.js";
import { runTask, taskContextFor } from "../../../services/ai/task.js";
import { getProductPhotoPlan, listProductImages } from "../../../services/db/product-images-repo.js";
import { logger } from "../../../services/logger.js";
import { getFileForUser } from "../../../services/storage/files.js";
import { voiceMissing } from "../../edit-plan/build-inputs.js";
import { productObjectOf } from "../../assets/product-photo-plan-service.js";
import { loadPlanSetup } from "../../edit-plan/plan-setup.js";
import { listVoiceoverLines, sceneVoiceHash } from "../../voiceover/narration.js";
import { cartoonPlanTask } from "../tasks/cartoon-plan.js";
import { cartoonReviewTask } from "../tasks/cartoon-review.js";
import { cartoonSceneTask } from "../tasks/cartoon-scene.js";
import { cartoonDir, clipFile, kitFrameOf, prepare, runKit, sceneFile, sheetFile, tail, voiceFile } from "./kit.js";
import { DEFAULT_FRAME_RATIO } from "../../../../shared/frame-ratio.js";
import type { FrameRatio } from "../../../../shared/types.js";

/**
 * Draws the scenes of a "Hoạt hình" code video: for each scene the AI writes its program on the drawing kit, the app
 * runs the kit's own `check`, draws a contact sheet that the AI looks at, mends what must be mended (at most three
 * rounds), then films the clip. Everything is kept in `data/cache/cartoon-film/<video>/` (`log.md` notes each step).
 */

/** Looking and mending rounds. */
const ROUNDS = 3;
/** Tries to get a program that runs at all. */
const RUN_TRIES = 3;
const MINUTE = 60_000;

export interface SceneFileState {
  /** The frame the clip was drawn in, "1080x1920" (a clip of another shape is drawn again). Absent: 1920x1080. */
  frame?: string;
  voiceHash: string;
  builtAt: string | null;
  problems: string[];
  durationMs: number;
  shots: number;
}

export type Stage = (index: number, stage: CartoonStage) => void;
export type Report = (step: string) => void;

export const stateFile = (videoId: string, index: number) => join(cartoonDir(videoId), `scene${index}.state.json`);
export const loadState = (videoId: string, index: number): Promise<SceneFileState | null> =>
  readFile(stateFile(videoId, index), "utf8")
    .then((s) => JSON.parse(s) as SceneFileState)
    .catch(() => null);
export const saveState = (videoId: string, index: number, state: SceneFileState) => writeFile(stateFile(videoId, index), JSON.stringify(state, null, 1));
export const planFile = (videoId: string, index: number) => join(cartoonDir(videoId), `scene${index}.plan.json`);
export const loadPlan = (videoId: string, index: number): Promise<CartoonScenePlan | null> =>
  readFile(planFile(videoId, index), "utf8")
    .then((s) => JSON.parse(s) as CartoonScenePlan)
    .catch(() => null);
const record = (videoId: string, entry: string) => appendFile(join(cartoonDir(videoId), "log.md"), `- ${new Date().toISOString()} ${entry}\n`);

export const isBuilt = (videoId: string, scene: ScriptScene, state: SceneFileState | null, ratio: FrameRatio = DEFAULT_FRAME_RATIO): boolean =>
  Boolean(state?.builtAt) &&
  state!.voiceHash === sceneVoiceHash(scene) &&
  (state!.frame ?? "1920x1080") === kitFrameOf(ratio) &&
  existsSync(clipFile(videoId, scene.index));

/** What the step lists: each scene and how far its drawing is. */
export async function cartoonScenes(videoId: string, scenes: ScriptScene[], ratio: FrameRatio = DEFAULT_FRAME_RATIO): Promise<CartoonScene[]> {
  return Promise.all(
    scenes.map(async (scene) => {
      const state = await loadState(videoId, scene.index);
      const built = isBuilt(videoId, scene, state, ratio);
      const plan = await loadPlan(videoId, scene.index);
      return {
        index: scene.index,
        place: scene.place ?? "",
        narration: scene.narration ?? "",
        status: built ? "built" : existsSync(sceneFile(videoId, scene.index)) ? "drawn" : "none",
        durationMs: state?.durationMs ?? 0,
        problems: built ? (state?.problems ?? []) : [],
        builtAt: built ? state!.builtAt : null,
        shots: state?.shots ?? 0,
        plan,
      } satisfies CartoonScene;
    }),
  );
}

/** The scene's voice take, copied where the kit reads it (`voice/sceneN.wav`). */
async function placeVoice(user: User, videoId: string, scene: ScriptScene, takes: ReturnType<typeof listVoiceoverLines>): Promise<void> {
  const take = takes.get(scene.index);
  const file = take && take.textHash === sceneVoiceHash(scene) ? getFileForUser(user.id, user.role === "admin", take.fileId) : null;
  if (!take || !file) throw new Error(`Cảnh ${scene.index} chưa có giọng đọc: chọn giọng ở "Cài đặt dựng" rồi vẽ lại.`);
  await writeFile(voiceFile(videoId, scene.index), await readFile(file.absolutePath));
}

/** The scenes' words for the kit (`lib.narration` reads every `scenes*.json` of the folder). */
const writeScenes = (videoId: string, scenes: ScriptScene[]) =>
  writeFile(
    join(cartoonDir(videoId), "scenes-app.json"),
    JSON.stringify(scenes.map((s) => ({ index: s.index, narration: s.narration ?? "", visualDescription: s.visualDescription ?? "" })), null, 1),
  );

/** The product photos the plan lays in this scene: copied beside the scene files as `product-N.png`. */
async function productPhotos(user: User, videoId: string, scene: ScriptScene, genre: Parameters<typeof needsProductImages>[0]): Promise<string[]> {
  if (!needsProductImages(genre)) return [];
  const plan = getProductPhotoPlan(videoId);
  if (!plan) return [];
  const slots = photosBySlot(listProductImages(videoId), plan.photos.length);
  const lines: string[] = [];
  for (const [i, need] of plan.photos.entries()) {
    const image = slots[i];
    if (!image || !need.scenes.includes(scene.index)) continue;
    const file = getFileForUser(user.id, user.role === "admin", image.fileId);
    if (!file) continue;
    const name = `product-${i + 1}.png`;
    await writeFile(join(cartoonDir(videoId), name), await readFile(file.absolutePath));
    lines.push(`- ${name}: ${need.label}${image.cutout ? " (đã tách nền)" : " (còn nền: chỉ dùng như một tấm ảnh)"}`);
  }
  return lines;
}

interface SceneJob {
  text: string;
  durationSec: number;
}

/** The scene's work sheet (what `job.py` made by hand): words, the beats to follow, the times of each word, the photos. */
async function jobOf(user: User, videoId: string, scene: ScriptScene, genre: Parameters<typeof needsProductImages>[0], frame: string): Promise<SceneJob> {
  const plan = await loadPlan(videoId, scene.index);
  const info = await runKit(videoId, ["lib.py", "info", String(scene.index)], 15 * MINUTE, frame);
  if (!info.ok) throw new Error(`Không đọc được mốc từ của cảnh ${scene.index}: ${tail(info.err, 600)}`);
  const photos = await productPhotos(user, videoId, scene, genre);
  const text = [
    `# Phiếu việc: cảnh ${scene.index}`,
    frameLine(frame),
    `Lời đọc: ${scene.narration ?? ""}`,
    `Tả cảnh: ${scene.visualDescription ?? ""}`,
    ...(scene.place ? [`Nơi: ${scene.place}${scene.time ? ` (${scene.time})` : ""}`] : []),
    ...(scene.characters?.length ? [`Nhân vật: ${scene.characters.map(characterText).join("; ")}`] : []),
    ...(scene.voiceDirection ? [`Giọng: ${scene.voiceDirection}`] : []),
    ...(plan
      ? [
          "DANH SÁCH CẦN VẼ đã lên cho cảnh này (vẽ đủ các món, theo các shot này):",
          ...plan.shots.map((shot) => `- shot ${shot.order} (${shot.framing}): ${shot.what}`),
          ...plan.items.map((item) => `- ${item.kind} ${item.name} (shot ${item.shot}): ${item.description}`),
        ]
      : []),
    "Mốc từ và phụ đề (giây của cảnh):",
    info.out.trim(),
    ...(photos.length ? ["", "ẢNH SẢN PHẨM có sẵn trong thư mục (ảnh thật, dùng đúng ảnh này, không vẽ lại sản phẩm):", ...photos] : []),
  ].join("\n");
  return { text, durationSec: Number(/,\s*([\d.]+)\s*s\b/.exec(info.out)?.[1] ?? 0) };
}

/** A scene's person as a line: the name and what they do. */
const characterText = (c: { name: string; action: string }) => (c.action ? `${c.name}: ${c.action}` : c.name);

/** The work sheet's line about the film's shape: the AI draws in that shape (GUIDE.md, "Khung hình"). */
const frameLine = (frame: string): string => {
  const [w, h] = frame.split("x").map(Number);
  const shape = h! > w! ? "DỌC" : h === w ? "VUÔNG" : "NGANG";
  return `KHUNG HÌNH CỦA PHIM: ${w}×${h} (${shape}). Mọi toạ độ trong cảnh theo khung này (lib.FW × lib.FH, tâm lib.CX, lib.CY); nền vẽ đúng khung này, không vẽ cho khung khác. Đọc mục "Khung hình" của GUIDE.md.`;
};

const dataUrl = (bytes: Buffer) => `data:image/jpeg;base64,${bytes.toString("base64")}`;

async function writeCode(videoId: string, index: number, code: string, art: string): Promise<void> {
  await writeFile(sceneFile(videoId, index), code);
  if (art.trim()) await writeFile(join(cartoonDir(videoId), `scene${index}_art.py`), art);
}

/** One scene, from words to clip. */
async function drawOne(
  user: User,
  videoId: string,
  scene: ScriptScene,
  genre: Parameters<typeof needsProductImages>[0],
  reference: string | undefined,
  request: { redo: boolean; note?: string },
  stage: Stage,
  frame: string,
): Promise<string[]> {
  const ctx = taskContextFor(user.id);
  const index = scene.index;
  stage(index, "voice");
  const job = await jobOf(user, videoId, scene, genre, frame);
  const write = (previous?: { code: string; problems: string[] }, stills?: string[]) =>
    runTask(
      cartoonSceneTask,
      {
        job: job.text,
        index,
        ...(reference ? { reference } : {}),
        ...(previous ? { previous } : {}),
        ...(stills?.length ? { stills } : {}),
        ...(request.note ? { note: request.note } : {}),
      },
      ctx,
    );

  // A scene already written is kept unless it is drawn again; "draw again" with a note mends the old program.
  const existing = existsSync(sceneFile(videoId, index)) ? await readFile(sceneFile(videoId, index), "utf8") : "";
  stage(index, "write");
  let answer = await write(request.redo && existing && request.note ? { code: existing, problems: [request.note] } : undefined);
  await writeCode(videoId, index, answer.code, answer.art);
  await record(videoId, `scene ${index}: written. ${answer.notes}`);

  // The program must run: the kit's own check, mended up to RUN_TRIES.
  let tries = 0;
  for (;;) {
    stage(index, "check");
    const check = await runKit(videoId, [`scene${index}.py`, "check"], 20 * MINUTE, frame);
    if (check.ok) break;
    if (++tries >= RUN_TRIES) throw new Error(`Cảnh ${index}: mã không chạy được sau ${RUN_TRIES} lần sửa. ${tail(check.err, 500)}`);
    await record(videoId, `scene ${index}: check failed (${tries}): ${tail(check.err, 800)}`);
    stage(index, "write");
    answer = await write({ code: answer.code, problems: [`Lỗi khi chạy \`check\`:\n${tail(check.err)}`] });
    await writeCode(videoId, index, answer.code, answer.art);
  }

  // Looking and mending.
  let problems: string[] = [];
  for (let round = 1; round <= ROUNDS; round++) {
    stage(index, "look");
    const sheet = await runKit(videoId, [`scene${index}.py`, "sheet"], 30 * MINUTE, frame);
    if (!sheet.ok || !existsSync(sheetFile(videoId, index))) throw new Error(`Cảnh ${index}: không vẽ được tấm ảnh kiểm. ${tail(sheet.err, 500)}`);
    const picture = dataUrl(await readFile(sheetFile(videoId, index)));
    const review = await runTask(cartoonReviewTask, { job: job.text, sheet: picture, facts: [tail(sheet.out, 600).trim()].filter(Boolean) }, ctx);
    const must = review.problems.filter((p) => p.severity === "must");
    problems = review.problems.map((p) => `${p.problem} → ${p.fix}`);
    await record(videoId, `scene ${index}: round ${round}: ${problems.length ? problems.join(" | ") : "no problems"}`);
    if (must.length === 0 || round === ROUNDS) {
      if (must.length === 0) problems = review.problems.filter((p) => p.severity === "minor").map((p) => `${p.problem} → ${p.fix}`);
      break;
    }
    stage(index, "write");
    answer = await write({ code: answer.code, problems: must.map((p) => `${p.problem} → ${p.fix}`) }, [picture]);
    await writeCode(videoId, index, answer.code, answer.art);
    const again = await runKit(videoId, [`scene${index}.py`, "check"], 20 * MINUTE, frame);
    if (!again.ok) {
      problems = [`Bản sửa không chạy được: ${tail(again.err, 300)}`];
      break;
    }
  }

  stage(index, "film");
  const film = await runKit(videoId, [`scene${index}.py`], 90 * MINUTE, frame);
  if (!film.ok || !existsSync(clipFile(videoId, index))) throw new Error(`Cảnh ${index}: không quay được. ${tail(film.err, 500)}`);
  const shots = (answer.code.match(/\.shot\(/g) ?? []).length;
  await saveState(videoId, index, { frame, voiceHash: sceneVoiceHash(scene), builtAt: new Date().toISOString(), problems, durationMs: Math.round(job.durationSec * 1000), shots });
  await record(videoId, `scene ${index}: filmed (${shots} shots, ${job.durationSec}s)`);
  stage(index, "done");
  return problems.length ? [`Cảnh ${index} còn lỗi sau ${ROUNDS} vòng soát: ${problems.join("; ")}`] : [];
}

export interface CartoonRequest {
  scenes: number[];
  redo: boolean;
  note?: string;
  /** Only list what the scenes need drawn. */
  planOnly?: boolean;
}

/** Draws the asked scenes one after another (the kit films one at a time); returns what the person should know. */
export async function drawScenes(
  user: User,
  videoId: string,
  request: CartoonRequest,
  report: Report,
  progress: (done: number, total: number) => void,
  stage: Stage,
): Promise<string[]> {
  const setup = loadPlanSetup(user, videoId);
  const all = setup.version.scenes;
  const wanted = all.filter((s) => request.scenes.length === 0 || request.scenes.includes(s.index));
  if (wanted.length === 0) throw new Error("Không có cảnh nào để vẽ.");
  const notes: string[] = [];
  for (const scene of wanted) stage(scene.index, "voice");

  report("Đọc lời cho các cảnh chưa có giọng");
  const voice = await voiceMissing(user, videoId, { fromScene: Math.min(...wanted.map((s) => s.index)), toScene: Math.max(...wanted.map((s) => s.index)) });
  if (voice.note) notes.push(voice.note);
  const fresh = loadPlanSetup(user, videoId).version.scenes;
  const scenes = fresh.filter((s) => wanted.some((w) => w.index === s.index));

  await prepare(videoId);
  await writeScenes(videoId, fresh);
  const takes = listVoiceoverLines(videoId);
  progress(0, scenes.length);
  let done = 0;
  for (const scene of scenes) {
    try {
      if (!scene.narration?.trim()) throw new Error(`Cảnh ${scene.index} không có lời đọc để vẽ theo.`);
      await placeVoice(user, videoId, scene, takes);
      report(`Vẽ cảnh ${scene.index} (${done + 1}/${scenes.length})`);
      const reference = await referenceFor(videoId, fresh, scene.index);
      notes.push(...(await drawOne(user, videoId, scene, setup.video.videoGenre, reference, { redo: request.redo, ...(request.note ? { note: request.note } : {}) }, stage, kitFrameOf(setup.video.frameRatio ?? DEFAULT_FRAME_RATIO))));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.warn("cartoon scene failed", { videoId, scene: scene.index, error: message });
      await record(videoId, `scene ${scene.index}: FAILED ${message}`).catch(() => undefined);
      stage(scene.index, "failed");
      notes.push(message);
    }
    progress(++done, scenes.length);
  }
  return notes;
}

/** Lists what the asked scenes need drawn (one AI answer for the lot), keeping the names already used by other scenes. */
export async function planScenes(user: User, videoId: string, request: CartoonRequest, report: Report, stage: Stage): Promise<string[]> {
  const setup = loadPlanSetup(user, videoId);
  const all = setup.version.scenes;
  const wanted = all.filter((s) => request.scenes.length === 0 || request.scenes.includes(s.index));
  if (wanted.length === 0) throw new Error("Không có cảnh nào để lập danh sách.");
  const todo = wanted.filter((s) => request.redo || !existsSync(planFile(videoId, s.index)));
  if (todo.length === 0) return [];
  await prepare(videoId);
  for (const scene of todo) stage(scene.index, "plan");
  report(`Lên danh sách cần vẽ cho ${todo.length} cảnh`);
  const known: { kind: string; name: string }[] = [];
  for (const scene of all) {
    if (todo.some((t) => t.index === scene.index)) continue;
    const plan = await loadPlan(videoId, scene.index);
    for (const item of plan?.items ?? []) if (!known.some((k) => k.name === item.name)) known.push({ kind: item.kind, name: item.name });
  }
  const photoPlan = needsProductImages(setup.video.videoGenre) ? getProductPhotoPlan(videoId) : null;
  const product = photoPlan ? productObjectOf(photoPlan, setup.version)?.name : undefined;
  const notes: string[] = [];
  const answer = await runTask(
    cartoonPlanTask,
    {
      title: setup.video.name,
      ...(product ? { product } : {}),
      known,
      scenes: todo.map((s) => ({
        index: s.index,
        place: s.place ?? "",
        time: s.time ?? "",
        narration: s.narration ?? "",
        visual: s.visualDescription ?? "",
        characters: (s.characters ?? []).map(characterText),
      })),
    },
    taskContextFor(user.id),
  );
  for (const scene of todo) {
    const plan = answer.scenes.find((p) => p.index === scene.index);
    if (!plan || plan.items.length === 0) {
      notes.push(`Cảnh ${scene.index}: AI không liệt kê được gì.`);
      stage(scene.index, "failed");
      continue;
    }
    await writeFile(planFile(videoId, scene.index), JSON.stringify({ shots: plan.shots, items: plan.items } satisfies CartoonScenePlan, null, 1));
    await record(videoId, `scene ${scene.index}: planned (${plan.shots.length} shots, ${plan.items.length} items)`);
    stage(scene.index, "done");
  }
  return notes;
}

/** The nearest scene already drawn: same people, same look for the one being written (its program, whole). */
async function referenceFor(videoId: string, scenes: ScriptScene[], index: number): Promise<string | undefined> {
  const drawn = scenes
    .filter((s) => s.index !== index && existsSync(sceneFile(videoId, s.index)))
    .sort((a, b) => Math.abs(a.index - index) - Math.abs(b.index - index));
  return drawn[0] ? readFile(sceneFile(videoId, drawn[0].index), "utf8") : undefined;
}
