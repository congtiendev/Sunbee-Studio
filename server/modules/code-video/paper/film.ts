import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { appendFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { PaperScene, PaperShot, PaperStage } from "../../../../shared/paper-film.js";
import type { ScriptScene, User } from "../../../../shared/types.js";
import { paperEditionOf, type PaperEdition } from "../../../../shared/code-styles.js";
import { VIDEO_GENRE_WORDS } from "../../../../shared/video-format.js";
import { runTask, taskContextFor } from "../../../services/ai/task.js";
import { logger } from "../../../services/logger.js";
import { getFileForUser } from "../../../services/storage/files.js";
import { speechPauses, alignLines, subtitleLines } from "../../edit-plan/build-timeline.js";
import { python } from "../../edit-plan/code-render/render.js";
import { loadPlanSetup, type PlanSetup } from "../../edit-plan/plan-setup.js";
import { voiceMissing } from "../../edit-plan/build-inputs.js";
import { listVoiceoverLines, sceneVoiceHash } from "../../voiceover/narration.js";
import { paperPlanTask, paperV2PlanTask, type PaperPlanScene, type PlannedShot } from "../tasks/paper-plan.js";
import { paperReviewTask, paperV2ReviewTask, type PaperProblem } from "../tasks/paper-review.js";
import { paperSceneTask, paperV2SceneTask } from "../tasks/paper-scene.js";
import { galleryFiles, kitDir, paperDir, sceneDir, skillDir } from "./kit.js";
import { photosOfScene, productPhotosInto } from "./products.js";
import { checkClip, contactSheet, dataUrl, ffmpeg, filmScene, framesAt, heroClips, shootAt, withScene, zoomCrop } from "./runtime.js";
import { runFaults, TEST_CARD_SCENE } from "./scene-preview.js";
import { layShots, paletteOf, sceneData, sceneMs } from "./timing.js";

/**
 * Films the scenes of a code video in pop-up paper, by the whole workflow of the skill `papercraft` (§5): the gallery,
 * the paper spec and storyboard; the material proven on a test card; each scene's program; its frames measured, looked
 * at and mended (at most three rounds); the clip, read back; and what was and wasn't checked. No step of the skill is
 * left out; house rules come after it. Everything is kept under `data/cache/paper-film/<video>/` (`log.md` records each
 * round); `assemble.ts` puts the filmed scenes into the film "Dựng" opens.
 */

/**
 * Fast films (`PAPER_FAST=1`, the user's choice on 16/12/2026: a 1-minute video must not take an hour): each scene is
 * looked at once and not mended, its program written at medium effort. The test card, which every scene copies, still
 * gets one mend.
 */
const FAST_LEVEL = Number(process.env.PAPER_FAST) || 0;
const FAST = FAST_LEVEL >= 1;
/**
 * `PAPER_FAST=2` (the user, 18/12/2026: "xem 1 lần và sửa 1 lần"): like 1, but what the one look finds is mended once
 * and the mended program is looked at again (two rounds).
 */
/** Looking and mending rounds (skill: "repeat at most three rounds"). */
const ROUNDS = Math.max(1, Number(process.env.PAPER_ROUNDS) || (FAST_LEVEL >= 2 ? 2 : FAST ? 1 : 3));
const CARD_ROUNDS = FAST ? Math.max(2, ROUNDS) : ROUNDS;
/** Tries to get a program that runs at all. */
const RUN_TRIES = 3;
/** Scenes written at once after the first (each waits on the AI most of the time). */
const AI_AT_ONCE = Math.max(1, Number(process.env.PAPER_AT_ONCE) || 3);
/** Scenes storyboarded in one question. */
const PLAN_BATCH = 10;

export interface PlanFile {
  /** The frame the spec and shots were planned for (`frameWords`); a plan without one was made for the 16:9 default. */
  frame?: string;
  spec: string;
  scenes: Record<string, { voiceHash: string; shots: PlannedShot[] }>;
}

export interface SceneState {
  voiceHash: string;
  place: string;
  voiceMs: number;
  /** The voice take, copied beside the scene ("" = a scene with no words). */
  voiceFile: string;
  lines: { fromMs: number; toMs: number; text: string }[];
  shots: (PaperShot & { sounds: PlannedShot["sounds"] })[];
  problems: string[];
  builtAt: string | null;
  /** Skill §5.8, "report honestly": what was verified and what was not. */
  checks?: { done: string[]; skipped: string[] };
}

export interface SceneReady {
  scene: ScriptScene;
  voiceHash: string;
  voiceMs: number;
  voiceFile: string;
  lines: SceneState["lines"];
}

/** Which scenes the report is about and what is being done to them (`stage` null = done with them); a step of "" only moves stages. */
export type Staged = { scenes: number[]; stage: PaperStage | null };
export type Report = (step: string, staged?: Staged) => void;

/** The copy of the skill a video is filmed by (its style), and the tasks that go with it. */
const editionOf = (setup: PlanSetup): PaperEdition => paperEditionOf(setup.video.codeStyle);
const tasksOf = (edition: PaperEdition) =>
  edition === 2 ? { plan: paperV2PlanTask, scene: paperV2SceneTask, review: paperV2ReviewTask } : { plan: paperPlanTask, scene: paperSceneTask, review: paperReviewTask };

const json = <T>(file: string): Promise<T | null> =>
  readFile(file, "utf8")
    .then((s) => JSON.parse(s) as T)
    .catch(() => null);

export const planFile = (videoId: string) => join(paperDir(videoId), "plan.json");
export const loadPlan = (videoId: string) => json<PlanFile>(planFile(videoId));
export const stateFile = (videoId: string, index: number) => join(sceneDir(videoId, index), "state.json");
export const loadState = (videoId: string, index: number) => json<SceneState>(stateFile(videoId, index));
export const clipFile = (videoId: string, index: number) => join(sceneDir(videoId, index), "clip.mp4");
export const stillFile = (videoId: string, index: number, order: number) => join(sceneDir(videoId, index), `still-${order}.jpg`);
const codeFile = (videoId: string, index: number) => join(sceneDir(videoId, index), "scene.js");

/** A scene's film is current: filmed, and its words and voice unchanged since. */
export const isBuilt = (videoId: string, scene: ScriptScene, state: SceneState | null): boolean =>
  Boolean(state?.builtAt) && state!.voiceHash === sceneVoiceHash(scene) && existsSync(clipFile(videoId, scene.index));

export async function paperScenes(videoId: string, scenes: ScriptScene[]): Promise<PaperScene[]> {
  const plan = await loadPlan(videoId);
  return Promise.all(
    scenes.map(async (scene) => {
      const state = await loadState(videoId, scene.index);
      const built = isBuilt(videoId, scene, state);
      const planned = plan?.scenes[scene.index]?.shots ?? [];
      const shots: PaperShot[] = state?.shots.length
        ? state.shots.map(({ sounds: _sounds, ...shot }) => shot)
        : layShots(planned, 0).map(({ sounds: _sounds, seconds: _seconds, ...shot }) => shot);
      return {
        index: scene.index,
        place: scene.place ?? "",
        narration: scene.narration ?? "",
        status: built ? "built" : planned.length ? "planned" : "none",
        shots,
        durationMs: sceneMs(shots),
        problems: built ? state!.problems : [],
        builtAt: built ? state!.builtAt : null,
        ...(built && state!.checks ? { checks: state!.checks } : {}),
      } satisfies PaperScene;
    }),
  );
}

/** Each scene's voice take (copied beside the scene) and its words with their times in it. */
async function voiced(user: User, videoId: string, scenes: ScriptScene[]): Promise<SceneReady[]> {
  const takes = listVoiceoverLines(videoId);
  return Promise.all(
    scenes.map(async (scene) => {
      const dir = sceneDir(videoId, scene.index);
      await mkdir(dir, { recursive: true });
      const voiceHash = sceneVoiceHash(scene);
      const narration = scene.narration?.trim() ?? "";
      if (!narration) return { scene, voiceHash, voiceMs: 0, voiceFile: "", lines: [] };
      const take = takes.get(scene.index);
      const file = take && take.textHash === voiceHash ? getFileForUser(user.id, user.role === "admin", take.fileId) : null;
      if (!take || !file) throw new Error(`Cảnh ${scene.index} chưa có giọng đọc: chọn giọng ở "Cài đặt dựng" rồi dựng lại.`);
      const voiceFile = join(dir, "voice.wav");
      await writeFile(voiceFile, await readFile(file.absolutePath));
      const words = subtitleLines(narration);
      const times = alignLines(words, take.durationMs, await speechPauses(voiceFile));
      const lines = words.map((text, i) => ({ fromMs: Math.round(times[i]![0]), toMs: Math.round(times[i]![1]), text }));
      return { scene, voiceHash, voiceMs: take.durationMs, voiceFile, lines };
    }),
  );
}

const record = (videoId: string, entry: string) => appendFile(join(paperDir(videoId), "log.md"), `- ${new Date().toISOString()} ${entry}\n`);

/** The skill's gallery on one sheet (skill §2, §5.1), made once per video. "" when the kit has no pictures. */
async function gallerySheet(videoId: string, edition: PaperEdition): Promise<string> {
  const out = join(paperDir(videoId), "gallery.jpg");
  const files = galleryFiles(edition);
  if (files.length === 0) return "";
  if (!existsSync(out)) {
    await mkdir(paperDir(videoId), { recursive: true });
    const dir = await mkdtemp(join(paperDir(videoId), "gallery-"));
    try {
      const small: Buffer[] = [];
      for (const [i, file] of files.entries()) {
        const tile = join(dir, `${i}.jpg`);
        // One pixel format for every tile: a picture in another one (skill 0.8.0's railway-rising.jpg is 4:4:4) restarts
        // ffmpeg's tile filter half-way and the sheet came out with 3 pictures of 27 (18/12/2026).
        await ffmpeg(["-i", file, "-vf", "scale=384:216:force_original_aspect_ratio=decrease,pad=384:216:(ow-iw)/2:(oh-ih)/2,format=yuvj420p", "-q:v", "3", tile]);
        small.push(await readFile(tile));
      }
      await contactSheet(small, dir, out);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
  return dataUrl(await readFile(out));
}

const frameWords = (setup: PlanSetup) => `${setup.canvas.ratio} (${setup.canvas.width}x${setup.canvas.height})`;
/** What `frameWords` said for a video that never picked a frame (every plan made before plans kept their frame). */
const DEFAULT_FRAME_WORDS = "16:9 (1920x1080)";

/**
 * The spec, storyboard, test card and scene programs are made for one frame (the lens, the safe areas and every shot's
 * composition follow it): when the video's frame is another one now, they are dropped so everything is planned and
 * written again for the new frame. The gallery and the log stay.
 */
async function dropOtherFrame(setup: PlanSetup): Promise<void> {
  const plan = await loadPlan(setup.videoId);
  if (!plan || (plan.frame ?? DEFAULT_FRAME_WORDS) === frameWords(setup)) return;
  const dir = paperDir(setup.videoId);
  await rm(planFile(setup.videoId), { force: true });
  await rm(join(dir, "testcard"), { recursive: true, force: true });
  for (const name of await readdir(dir).catch(() => [] as string[]))
    if (/^scene\d+$/.test(name)) await rm(join(dir, name), { recursive: true, force: true });
  await appendFile(join(dir, "log.md"), `\n## Khung đổi ${plan.frame ?? DEFAULT_FRAME_WORDS} → ${frameWords(setup)}: kế hoạch, tấm bìa thử và các cảnh làm lại.\n`).catch(() => undefined);
}

/** The spec and shots of the scenes that have none (or whose words or voice changed). */
async function storyboard(setup: PlanSetup, user: User, ready: SceneReady[], redo: boolean, report: Report): Promise<PlanFile> {
  const videoId = setup.videoId;
  await dropOtherFrame(setup);
  const plan: PlanFile = (await loadPlan(videoId)) ?? { spec: "", scenes: {} };
  plan.frame = frameWords(setup);
  const todo = ready.filter((r) => redo || plan.scenes[r.scene.index]?.voiceHash !== r.voiceHash);
  const ctx = taskContextFor(user.id);
  const edition = editionOf(setup);
  for (let from = 0; from < todo.length; from += PLAN_BATCH) {
    const batch = todo.slice(from, from + PLAN_BATCH);
    report(`Phân cảnh (skill ${edition === 2 ? "papercraft-v2" : "papercraft"}): cảnh ${batch.map((r) => r.scene.index).join(", ")}`, { scenes: batch.map((r) => r.scene.index), stage: "plan" });
    const scenes: PaperPlanScene[] = batch.map((r) => ({
      index: r.scene.index,
      place: r.scene.place ?? "",
      time: r.scene.time ?? "",
      visual: r.scene.visualDescription ?? "",
      characters: (r.scene.characters ?? []).map((c) => c.name).join(", "),
      lines: r.lines.map((l) => ({ from: l.fromMs / 1000, to: l.toMs / 1000, text: l.text })),
      voiceSec: r.voiceMs / 1000,
      ...(isSalesEnding(setup, r.scene) ? { salesEnding: true } : {}),
    }));
    const answer = await runTask(
      tasksOf(edition).plan,
      {
        title: setup.video.name,
        ...(setup.video.videoGenre ? { genre: VIDEO_GENRE_WORDS[setup.video.videoGenre] } : {}),
        frame: frameWords(setup),
        scenes,
        ...(plan.spec ? { spec: plan.spec } : {}),
        gallery: (await gallerySheet(videoId, edition)) || undefined,
      },
      ctx,
    );
    plan.spec = answer.spec;
    for (const r of batch) {
      const shots = answer.scenes.find((s) => s.index === r.scene.index)?.shots;
      if (!shots?.length) throw new Error(`AI chưa phân shot cho cảnh ${r.scene.index}.`);
      plan.scenes[r.scene.index] = { voiceHash: r.voiceHash, shots };
    }
    await mkdir(paperDir(videoId), { recursive: true });
    await writeFile(planFile(videoId), JSON.stringify(plan, null, 1));
    report("", { scenes: batch.map((r) => r.scene.index), stage: null });
  }
  return plan;
}

/** `measure.py` of the skill on these stills, against the spec's palette: its own words, or nothing when it can't run. */
function measure(files: string[], profile: string, palette: string[], edition: PaperEdition): Promise<string> {
  return new Promise((done) => {
    const against = palette.length > 1 ? ["--palette", palette.join(",")] : [];
    const child = spawn(python(), ["-I", join(skillDir(edition), "scripts", "measure.py"), "--compact", "--profile", profile, ...against, ...files], { stdio: ["ignore", "pipe", "ignore"] });
    let out = "";
    child.stdout.on("data", (c: Buffer) => (out += c.toString("utf8")));
    child.on("error", () => done(""));
    child.on("close", () => done(out.trim()));
  });
}

const profileOf = (time: string | undefined) => (time === "night" ? "night" : ["golden", "sunset", "twilight", "dawn"].includes(time ?? "") ? "dusk" : "storybook");

/** Skill §5.6: the frame while the world is still rising. */
const MID_RISE_MS = 800;

interface Look {
  errors: string[];
  images: string[];
  labels: string[];
  measures: string;
  /** What the app's checks found, as facts for the reviewer. */
  facts: string[];
  /** What the app's checks found wrong: mended like a reviewer's "must". */
  faults: string[];
}

/**
 * Runs the scene's program and takes what the skill looks at: two frames per shot, the mid-rise frame, the settled
 * frames at 3x, the 2 fps sheet; and runs the checks of its capture tool (the hero's cards, the camera path, two runs
 * alike, the cards in frame).
 */
async function look(setup: PlanSetup, index: number, shots: SceneState["shots"], time: string | undefined, palette: string[]): Promise<Look> {
  const dir = sceneDir(setup.videoId, index);
  const total = sceneMs(shots);
  return withScene(setup.videoId, dir, setup.canvas, async ({ page, errors, warnings }) => {
    const none = { errors, images: [], labels: [], measures: "", facts: [], faults: [] };
    if (errors.length) return none;
    const clips = await heroClips(page);
    const perShot = shots.flatMap((s) => [
      { shot: s, ms: s.startMs + Math.min(1000, s.durationMs * 0.25) },
      { shot: s, ms: s.startMs + s.durationMs * 0.75 },
    ]);
    const sheetTimes = Array.from({ length: Math.ceil((total / 1000) * 2) }, (_, i) => i * 500 + 250);
    const { frames, cards } = await shootAt(page, [...perShot.map((p) => p.ms), MID_RISE_MS, ...sheetTimes]);
    const [once] = await framesAt(page, [total / 2]);
    const [again] = await framesAt(page, [total / 2]);
    if (errors.length) return { ...none, errors };
    const settled = perShot.map((p, i) => ({ ...p, frame: frames[i]!, cards: cards[i]! })).filter((_, i) => i % 2 === 1);
    const stills: string[] = [];
    for (const p of settled) {
      const file = stillFile(setup.videoId, index, p.shot.order);
      await writeFile(file, p.frame);
      stills.push(file);
    }
    const crops: Buffer[] = [];
    for (const p of settled) crops.push(await zoomCrop(p.frame, dir));
    const sheet = join(dir, "sheet.jpg");
    await contactSheet(frames.slice(perShot.length + 1), dir, sheet);
    const faults = runFaults({ clips, warnings, same: once!.equals(again!) });
    return {
      errors,
      images: [...frames.slice(0, perShot.length + 1), ...crops, await readFile(sheet)].map(dataUrl),
      labels: [
        ...perShot.map((p) => `Shot ${p.shot.order} tại ${(p.ms / 1000).toFixed(1)} s`),
        "Đang dựng lên tại 0.8 s",
        ...settled.map((p) => `Shot ${p.shot.order} phóng 3 lần (phần giữa khung)`),
        "Tấm liên hoàn 2 hình/giây (trái sang phải, trên xuống dưới)",
      ],
      measures: await measure(stills, profileOf(time), palette, editionOf(setup)),
      facts: [
        `Tấm bìa đứng trong khung theo shot: ${settled.map((p) => `shot ${p.shot.order}: ${p.cards < 0 ? "?" : p.cards}`).join(", ")} (skill luật 8: cả thế giới mô hình, 100–250 mảnh).`,
        clips.length ? "Nhân vật đi lại có mảnh xuyên nhau." : "Kiểm mảnh nhân vật đi lại: không xuyên nhau (hoặc cảnh không có nhân vật đi lại).",
        once!.equals(again!) ? "Hai lần chạy cho khung giống hệt." : "Hai lần chạy cho khung KHÁC nhau.",
      ],
      faults,
    };
  });
}

const isSalesEnding = (setup: PlanSetup, scene: ScriptScene) =>
  editionOf(setup) === 1 &&
  setup.video.videoGenre === "sales" && scene.index === Math.max(...setup.version.scenes.map((s) => s.index));

const briefOf = (scene: ScriptScene, salesEnding = false) =>
  [
    `CẢNH ${scene.index}: nơi ${scene.place || "?"}, lúc ${scene.time || "?"}.`,
    `Chuyện trên hình: ${scene.visualDescription ?? ""}`,
    `Nhân vật: ${(scene.characters ?? []).map((c) => c.name).join(", ") || "—"}`,
    ...(salesEnding
      ? [
          "KẾT VIDEO BÁN HÀNG: shot cuối là cận ảnh sản phẩm thật, to và nét, giữ tới hết phim. Mũi tên chỉ góc giỏ hàng vẽ theo toạ độ MÀN HÌNH (ghim ở một chỗ cố định của khung bằng H.camera unproject mỗi bước, xoay chỉ đúng góc DƯỚI BÊN TRÁI — khung 9:16 khoảng 65° dưới phương ngang), không dùng mũi tên nằm trong thế giới (nhìn thành chỉ sang cạnh trái).",
        ]
      : []),
  ].join("\n");

const words = (problems: PaperProblem[]) => problems.map((p) => `Shot ${p.shot}: ${p.problem} → ${p.fix}`);

/**
 * Workflow step 2 (skill §5, process.md §3): the material on one test card under the final light and lens, proven before
 * any scene is built; once per video. Returns the program every scene keeps the material of.
 */
async function testCard(setup: PlanSetup, user: User, ready: SceneReady, plan: PlanFile, report: Report): Promise<string> {
  const videoId = setup.videoId;
  const dir = join(paperDir(videoId), "testcard");
  const code_ = join(dir, "scene.js");
  const proven = await json<{ builtAt: string }>(join(dir, "state.json"));
  if (proven?.builtAt) {
    const kept = await readFile(code_, "utf8").catch(() => null);
    if (kept) return kept;
  }
  await mkdir(dir, { recursive: true });
  const data = "export const DURATION = 4;\nexport const SHOTS = [];\nexport const LINES = [];\n";
  await writeFile(join(dir, "data.js"), data);
  const ctx = taskContextFor(user.id);
  const products = await productPhotosInto(user, videoId, dir);
  const base = { spec: plan.spec, frame: setup.canvas, brief: briefOf(ready.scene), data, testCard: true, preview: { videoId, scene: TEST_CARD_SCENE }, ...(products.length ? { products } : {}) };
  const edition = editionOf(setup);
  const write = async (previous?: { code: string; problems: string[]; stills: string[] }) =>
    (await runTask(tasksOf(edition).scene, { ...base, ...(previous ? { previous } : {}) }, ctx)).code;

  // A card from a run that stopped half-way is looked at again, not thrown away.
  const draft = await readFile(code_, "utf8").catch(() => null);
  const cardScene = [ready.scene.index];
  if (!draft) report("Tấm bìa thử: AI viết mã", { scenes: cardScene, stage: "write" });
  let code = draft ?? (await write());
  let good: { code: string; problems: string[] } | null = null;
  let broken = 0;
  for (let round = 1; round <= CARD_ROUNDS; ) {
    await writeFile(code_, code);
    report(`Tấm bìa thử: chụp và soát chất liệu (vòng ${round}/${CARD_ROUNDS})`, { scenes: cardScene, stage: "check" });
    const shoot = (query: string) =>
      withScene(setup.videoId, dir, setup.canvas, async ({ page, errors }) => ({ errors, frame: errors.length ? null : (await framesAt(page, [3000]))[0]! }), query);
    const lit = await shoot("&test");
    if (lit.errors.length) {
      if (++broken >= RUN_TRIES) {
        if (good) break;
        throw new Error(`Tấm bìa thử vẫn lỗi sau ${RUN_TRIES} lần — ${lit.errors[0]}`);
      }
      code = await write({ code, problems: [`Mã không chạy: ${lit.errors.slice(0, 5).join("; ")}`], stills: [] });
      continue;
    }
    const key = await shoot("&test&diag=key");
    const still = join(dir, "card.jpg");
    await writeFile(still, lit.frame!);
    const images = [lit.frame!, await zoomCrop(lit.frame!, dir), ...(key.frame ? [key.frame] : [])].map(dataUrl);
    const review = await runTask(
      tasksOf(edition).review,
      {
        spec: plan.spec,
        shots: [],
        images,
        labels: ["Tấm bìa thử", "Tấm bìa thử phóng 3 lần", ...(key.frame ? ["Chỉ còn đèn chính (diag=key): soát bóng"] : [])],
        measures: await measure([still], profileOf(ready.scene.time), paletteOf(plan.spec), edition),
        testCard: true,
      },
      ctx,
    );
    const must = review.problems.filter((p) => p.severity === "must").slice(0, 3);
    await record(videoId, `tấm bìa thử vòng ${round}: ${must.length ? words(must).join("; ") : "đạt"}${review.explained.length ? ` | cảnh báo đo được giải thích: ${review.explained.join("; ")}` : ""}`);
    good = { code, problems: words(must) };
    if (must.length === 0 || round === CARD_ROUNDS) break;
    round++;
    broken = 0;
    code = await write({ code, problems: words(must), stills: images });
  }
  await writeFile(code_, good!.code);
  await writeFile(join(dir, "state.json"), JSON.stringify({ builtAt: new Date().toISOString(), problems: good!.problems }, null, 1));
  await rm(join(dir, "preview"), { recursive: true, force: true });
  return good!.code;
}

/** One scene: write, run, measure, look, mend, film, read the film back. `reference` is a filmed scene's program. */
async function filmOne(
  setup: PlanSetup,
  user: User,
  ready: SceneReady,
  plan: PlanFile,
  card: string,
  reference: string | undefined,
  options: { redo: boolean; note?: string },
  report: Report,
): Promise<string> {
  const { scene } = ready;
  const index = scene.index;
  const dir = sceneDir(setup.videoId, index);
  const before = await loadState(setup.videoId, index);
  const shots: SceneState["shots"] = layShots(plan.scenes[index]!.shots, ready.voiceMs).map(({ seconds: _seconds, ...shot }) => shot);
  const data = sceneData(shots, ready.lines);
  // The state is "not filmed" until the new clip exists, so a stopped run is never taken for done.
  const state: SceneState = { voiceHash: ready.voiceHash, place: scene.place ?? "", voiceMs: ready.voiceMs, voiceFile: ready.voiceFile, lines: ready.lines, shots, problems: [], builtAt: null };
  await writeFile(join(dir, "data.js"), data);
  await writeFile(stateFile(setup.videoId, index), JSON.stringify(state, null, 1));

  const ctx = taskContextFor(user.id);
  const products = photosOfScene(await productPhotosInto(user, setup.videoId, dir), index);
  const base = { spec: plan.spec, frame: setup.canvas, brief: briefOf(scene, isSalesEnding(setup, scene)), data, card, preview: { videoId: setup.videoId, scene: index }, ...(reference ? { reference } : {}), ...(products.length ? { products } : {}) };
  const edition = editionOf(setup);
  const write = async (previous?: { code: string; problems: string[]; stills: string[] }, note?: string) =>
    (await runTask(tasksOf(edition).scene, { ...base, ...(previous ? { previous } : {}), ...(note ? { note } : {}) }, ctx)).code;

  // A program from before is mended (a change the person asked for, or a run that stopped half-way), not thrown away.
  const kept = before?.voiceHash === ready.voiceHash ? await readFile(codeFile(setup.videoId, index), "utf8").catch(() => null) : null;
  let code: string;
  if (kept && !options.note && !options.redo) code = kept;
  else {
    report(`Cảnh ${index}: AI viết mã`, { scenes: [index], stage: "write" });
    code = await write(kept && options.note ? { code: kept, problems: [], stills: [] } : undefined, options.note);
  }

  const palette = paletteOf(plan.spec);
  let good: { code: string; problems: string[]; measured: boolean; rounds: number } | null = null;
  let broken = 0;
  for (let round = 1; round <= ROUNDS; ) {
    await writeFile(codeFile(setup.videoId, index), code);
    report(`Cảnh ${index}: dựng thử, đo và chụp khung (vòng ${round}/${ROUNDS})`, { scenes: [index], stage: "check" });
    const seen = await look(setup, index, shots, scene.time, palette);
    if (seen.errors.length) {
      broken++;
      if (broken >= RUN_TRIES) {
        if (good) break;
        throw new Error(`Cảnh ${index}: mã cảnh vẫn lỗi sau ${RUN_TRIES} lần — ${seen.errors[0]}`);
      }
      report(`Cảnh ${index}: AI sửa lỗi chạy`, { scenes: [index], stage: "write" });
      code = await write({ code, problems: [`Mã không chạy: ${seen.errors.slice(0, 5).join("; ")}`], stills: [] });
      continue;
    }
    report(`Cảnh ${index}: AI soát khung hình (vòng ${round}/${ROUNDS})`, { scenes: [index], stage: "look" });
    const review = await runTask(
      tasksOf(edition).review,
      { spec: plan.spec, shots: shots.map((s) => ({ order: s.order, from: s.startMs / 1000, to: (s.startMs + s.durationMs) / 1000, what: s.what, camera: s.camera })), images: seen.images, labels: seen.labels, measures: seen.measures, facts: seen.facts },
      ctx,
    );
    // Skill §11 (film): the camera path is checked before it is filmed.
    const faults = [...seen.faults, ...(code.includes("checkContinuity(") ? [] : ["Chưa gọi checkContinuity cho đường máy (motion.md mục 11)"])];
    const must = review.problems.filter((p) => p.severity === "must");
    const fix = [...faults, ...words(must)].slice(0, 3);
    await record(setup.videoId, `cảnh ${index} vòng ${round}: ${fix.length ? fix.join("; ") : "đạt"}${review.explained.length ? ` | cảnh báo đo được giải thích: ${review.explained.join("; ")}` : ""}`);
    good = { code, problems: fix, measured: seen.measures !== "", rounds: round };
    if (fix.length === 0 || round === ROUNDS) break;
    round++;
    broken = 0;
    report(`Cảnh ${index}: AI sửa ${fix.length} lỗi`, { scenes: [index], stage: "write" });
    code = await write({ code, problems: fix, stills: seen.images.filter((_, i) => must.some((p) => seen.labels[i]!.startsWith(`Shot ${p.shot} `))) });
  }

  // The last program that ran (a mend that broke the scene is put aside).
  const best = good!;
  await writeFile(codeFile(setup.videoId, index), best.code);
  report(`Cảnh ${index}: quay phim (${(sceneMs(shots) / 1000).toFixed(0)} s)`, { scenes: [index], stage: "film" });
  await withScene(setup.videoId, dir, setup.canvas, async ({ page, errors }) => {
    if (errors.length) throw new Error(`Cảnh ${index}: ${errors[0]}`);
    // Stills of the program that is filmed (a set-aside mend may have left its own).
    const times = shots.map((s) => s.startMs + s.durationMs * 0.75);
    const stills = await framesAt(page, times);
    for (const [i, still] of stills.entries()) await writeFile(stillFile(setup.videoId, index, shots[i]!.order), still);
    const clip = clipFile(setup.videoId, index);
    const progress = (share: number) => report(`Cảnh ${index}: quay phim ${Math.round(share * 100)}%`);
    // Both editions are filmed as a silent picture: the sound is the app's, laid when the film is put together.
    await filmScene(page, sceneMs(shots), clip, progress);
    if (errors.length) {
      await rm(clip, { force: true });
      throw new Error(`Cảnh ${index}: lỗi khi quay — ${errors[0]}`);
    }
    report(`Cảnh ${index}: đọc lại MP4`);
    const wrong = await checkClip(clip, sceneMs(shots), times.map((ms, i) => ({ ms, frame: stills[i]! })).slice(0, 4), dir);
    if (wrong.length) {
      await rm(clip, { force: true });
      throw new Error(`Cảnh ${index}: MP4 sai — ${wrong.join("; ")}`);
    }
  });
  state.problems = best.problems;
  state.checks = {
    done: [
      "Gallery, bản đặc tả giấy và storyboard (mục 2–3, 5.1)",
      "Tấm bìa thử chất liệu, kể cả bóng khi chỉ còn đèn chính (mục 5.2)",
      "Cảnh chạy không lỗi trang; hai lần chụp được so với nhau",
      "Mảnh của nhân vật đi lại xuyên nhau (công cụ kiểm của bộ kit)",
      ...(best.measured ? ["measure.py trên ảnh tĩnh, so bảng màu của đặc tả"] : []),
      `AI soát khung giữa dựng, khung đã yên, ảnh phóng 3 lần, tấm 2 hình/giây theo checklist mục 8 (${best.rounds} vòng, tối đa ${ROUNDS})`,
      "MP4 đủ số khung và khớp ảnh chụp",
    ],
    skipped: [
      ...(best.measured ? [] : ["measure.py không chạy được trên máy này: chưa đo"]),
      "So mù A/B với ảnh đích (process.md mục 7): video này không có ảnh đích",
      "Mảnh xuyên nhau ở công trình chuyển động ngoài nhân vật đi lại (cardClips): chưa kiểm tự động",
      ...(edition === 2
        ? ["Luật nhà và âm của Sunbee: không dùng theo yêu cầu (thêm tay ở bước Dựng)", "Quay bằng Chrome của app thay vì Playwright của capture.py (khung PNG trên cùng đồng hồ, cùng bộ mã hoá)"]
        : ["Phần âm của bộ kit: bỏ theo yêu cầu (âm do Sunbee)"]),
      "Người duyệt (process.md mục 8): chờ bạn xem clip",
      ...(FAST && best.problems.length ? ["Bản nhanh: lỗi soát thấy chưa được tự sửa"] : []),
    ],
  };
  state.builtAt = new Date().toISOString();
  await writeFile(stateFile(setup.videoId, index), JSON.stringify(state, null, 1));
  // What the submit check ran and photographed for the worker (copies of the data and the product photos) is not kept.
  await rm(join(dir, "preview"), { recursive: true, force: true });
  return best.code;
}

/** The program of a filmed scene to write from: one of the same place, else the first filmed. */
async function referenceFor(videoId: string, scene: ScriptScene, all: ScriptScene[]): Promise<string | undefined> {
  let first: string | undefined;
  for (const other of all) {
    if (other.index === scene.index) continue;
    const state = await loadState(videoId, other.index);
    if (!isBuilt(videoId, other, state)) continue;
    const code = await readFile(codeFile(videoId, other.index), "utf8").catch(() => null);
    if (!code) continue;
    if (state!.place && state!.place === (scene.place ?? "")) return code;
    first ??= code;
  }
  return first;
}

export interface FilmRequest {
  scenes?: number[];
  redo?: boolean;
  note?: string;
}

/**
 * Only the first half of `filmScenes`: reads the words of the asked scenes (every scene when none are named) and plans
 * their spec and shots (the storyboard), without writing or filming any scene. The product photos are not needed yet:
 * they are laid in when a scene's program is written, so they can be added after this. Returns what the person should know.
 */
export async function planPaperShots(user: User, videoId: string, scenesAsked: number[], report: Report): Promise<string[]> {
  const setup = loadPlanSetup(user, videoId);
  const wanted = scenesAsked.length ? setup.version.scenes.filter((s) => scenesAsked.includes(s.index)) : setup.version.scenes;
  if (wanted.length === 0) return [];
  const notes: string[] = [];
  const indexes = wanted.map((s) => s.index);
  const voice = await voiceMissing(user, videoId, { fromScene: Math.min(...indexes), toScene: Math.max(...indexes) }, (read, of) =>
    report(`Đọc lời cho các cảnh chưa có giọng (${read}/${of})`),
  );
  if (voice.note) notes.push(voice.note);
  const fresh = loadPlanSetup(user, videoId);
  const scenes = fresh.version.scenes.filter((s) => indexes.includes(s.index));
  await storyboard(fresh, user, await voiced(user, videoId, scenes), false, report);
  return notes;
}

/**
 * Films the asked scenes (every unfilmed one when none are named). A scene that fails is reported and the others go on.
 * Returns what the person should know.
 */
export async function filmScenes(user: User, videoId: string, request: FilmRequest, report: Report, progress: (done: number, total: number) => void): Promise<string[]> {
  const setup = loadPlanSetup(user, videoId);
  const edition = editionOf(setup);
  if (!existsSync(kitDir(edition))) throw new Error(`Thiếu skill ${edition === 2 ? "papercraft-v2 (.claude/skills/papercraft-v2)" : "papercraft (.claude/skills/papercraft)"}.`);
  const all = setup.version.scenes;
  const asked = request.scenes?.length ? all.filter((s) => request.scenes!.includes(s.index)) : all;
  const wanted: ScriptScene[] = [];
  for (const scene of asked) {
    if (request.redo || !isBuilt(videoId, scene, await loadState(videoId, scene.index))) wanted.push(scene);
  }
  if (wanted.length === 0) return [];
  const notes: string[] = [];

  const wantedIndexes = wanted.map((s) => s.index);
  report("Đọc lời cho các cảnh chưa có giọng", { scenes: wantedIndexes, stage: "voice" });
  // The reading shows its own bar (a scene read of the stretch), the way the filming does after it.
  const voice = await voiceMissing(user, videoId, { fromScene: Math.min(...wantedIndexes), toScene: Math.max(...wantedIndexes) }, (read, of) => {
    progress(read, of);
    report(`Đọc lời cho các cảnh chưa có giọng (${read}/${of})`);
  }).finally(() => report("", { scenes: wantedIndexes, stage: null }));
  if (voice.note) notes.push(voice.note);
  // Reading may have planned how each scene is read, which its hash holds: the scenes as they are now.
  const fresh = loadPlanSetup(user, videoId);
  const scenes = fresh.version.scenes.filter((s) => wanted.some((w) => w.index === s.index));
  const ready = await voiced(user, videoId, scenes);
  // A change the person asks for keeps the storyboard; "film it again" without one asks for a new one.
  const plan = await storyboard(fresh, user, ready, Boolean(request.redo && !request.note), report);

  // Skill workflow step 2: the material is proven on a test card before any scene is built.
  const card = await testCard(fresh, user, ready[0]!, plan, report).finally(() => report("", { scenes: [ready[0]!.scene.index], stage: null }));
  let done = 0;
  progress(0, ready.length);
  const one = async (r: SceneReady) => {
    try {
      await filmOne(fresh, user, r, plan, card, await referenceFor(videoId, r.scene, fresh.version.scenes), { redo: Boolean(request.redo), ...(request.note ? { note: request.note } : {}) }, report);
      const state = await loadState(videoId, r.scene.index);
      if (state?.problems.length) notes.push(`Cảnh ${r.scene.index} còn lỗi sau ${ROUNDS} vòng soát: ${state.problems.join("; ")}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.warn("paper scene failed", { videoId, scene: r.scene.index, error: message });
      notes.push(message);
    }
    report("", { scenes: [r.scene.index], stage: null });
    progress(++done, ready.length);
  };
  // The first scene sets the people and the print: the rest are written from it, a few at a time.
  const queue = [...ready];
  if (queue.length) await one(queue.shift()!);
  await Promise.all(
    Array.from({ length: Math.min(AI_AT_ONCE, queue.length) }, async () => {
      for (let r = queue.shift(); r; r = queue.shift()) await one(r);
    }),
  );
  return notes;
}

