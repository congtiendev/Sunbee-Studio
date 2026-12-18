import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { copyFile, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { registerAnswerReview, type ReviewImage } from "../../../services/ai/answer-checks.js";
import { logger } from "../../../services/logger.js";
import { chromePath, paperDir, sceneDir } from "./kit.js";
import { contactSheet, framesAt, heroClips, shootAt, withScene } from "./runtime.js";

/**
 * A scene program looked at BEFORE a queue worker's answer is taken (plan "tối ưu token", 17/12/2026). The paper films'
 * first pass was written blind: 7 of 11 scenes came back with a thumbs-up read as a rude finger, a bottle too small to read,
 * a head cut off, and were filmed again (a tenth of the tokens went to the redo, nine tenths to the blind first pass and
 * the first look at it). So the submit tool runs this on every program: it must run, the camera and the hero's cards must
 * be sound, two runs must give the same frame; then the app sends back one frame per shot and the 2 fps sheet. The worker
 * looks at them, mends what is wrong, and sends the program again (as it is, when the pictures are right). The scene is
 * looked at by the app a second time when it is filmed (`film.ts`), which is cheap: no model is involved.
 */

/** What the check is sent with (JSON: it travels in the queue row). */
/** The test card's marker: not 0, because a video may number its first scene 0. */
export const TEST_CARD_SCENE = -1;

export interface PreviewData {
  videoId: string;
  /** The scene's number (a video may number its scenes from 0); `TEST_CARD_SCENE` = the material test card. */
  scene: number;
  frame: { width: number; height: number };
}

/** A program looked at once per distinct version; later ones are sent again as they are once looked at. */
const MAX_LOOKS = 4;
/** A preview that takes longer than this lets the answer through (the film's own look will find the faults). */
const PREVIEW_TIMEOUT_MS = 240_000;

export const testCardDir = (videoId: string) => join(paperDir(videoId), "testcard");

/** What a scene program must not call (motion is a function of the harness clock; the kit's rules say so). */
const FORBIDDEN = /\b(Date\.now|performance\.now|requestAnimationFrame|setTimeout|setInterval|Math\.random|fetch)\s*\(/g;

/** Program text without comments and strings' obvious cousins: a word in a comment is not a call. */
const withoutComments = (code: string) => code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\])\/\/.*$/gm, "$1");

/** Faults visible in the text of the program (no run needed). */
export function textFaults(code: string, testCard: boolean): string[] {
  const faults: string[] = [];
  const bare = withoutComments(code);
  const used = [...new Set([...bare.matchAll(FORBIDDEN)].map((m) => m[1]!))];
  if (used.length) faults.push(`Gọi ${used.join(", ")}: mọi chuyển động phải là hàm của đồng hồ harness và ngẫu nhiên phải có seed (P2.rng), không mạng`);
  if (!/\bH\.start\s*\(/.test(bare)) faults.push("Thiếu `H.start()` ở cuối file");
  if (!testCard && !bare.includes("checkContinuity(")) faults.push("Chưa gọi checkContinuity cho đường máy (motion.md mục 11)");
  return faults;
}

/** What running the program showed wrong, in the words both the preview and the film's own look use. */
export function runFaults(found: { clips: string[]; warnings: string[]; same: boolean }): string[] {
  return [
    ...(found.clips.length ? [`Mảnh của nhân vật xuyên vào nhau: ${found.clips.slice(0, 4).join("; ")} (mechanisms.md mục 12)`] : []),
    ...found.warnings.filter((w) => /jump|continuity/i.test(w)).map((w) => `Máy quay nhảy: ${w}`),
    ...(found.same ? [] : ["Chạy lại từ 0 ra khung khác (SKILL.md mục 5.6): mọi ngẫu nhiên phải có seed, mọi chuyển động theo đồng hồ harness"]),
  ];
}

export interface Preview {
  errors: string[];
  faults: string[];
  /** One frame per shot, once it has settled (tiled), and the 2 fps sheet; null when the program did not run. */
  shotsImage: Buffer | null;
  sheetImage: Buffer | null;
  /** Where they were written (for a person or a command line to open). */
  files: { shots: string; sheet: string };
}

interface TimedShot {
  order: number;
  startMs: number;
  durationMs: number;
}

/** The scene's shots as the film laid them (state.json, written before the program is asked for), or the data.js length. */
async function shotsOf(dir: string): Promise<TimedShot[]> {
  const state = await readFile(join(dir, "state.json"), "utf8")
    .then((s) => JSON.parse(s) as { shots?: TimedShot[] })
    .catch(() => null);
  if (state?.shots?.length) return state.shots;
  const data = await readFile(join(dir, "data.js"), "utf8").catch(() => "");
  const seconds = Number(/DURATION\s*=\s*([\d.]+)/.exec(data)?.[1]) || 6;
  return [{ order: 1, startMs: 0, durationMs: Math.round(seconds * 1000) }];
}

/** Runs `code` as the program of the scene in `dir` (its `data.js` and product photos copied beside it) and looks at it. */
export async function previewScene(videoId: string, dir: string, size: { width: number; height: number }, code: string, testCard = false): Promise<Preview> {
  const work = join(dir, "preview");
  await rm(work, { recursive: true, force: true });
  await mkdir(work, { recursive: true });
  for (const name of await readdir(dir)) if (name === "data.js" || /^product-\d+\.(png|jpg)$/.test(name)) await copyFile(join(dir, name), join(work, name));
  await writeFile(join(work, "scene.js"), code);
  const files = { shots: join(work, "shots.jpg"), sheet: join(work, "sheet.jpg") };
  const shots = testCard ? [] : await shotsOf(dir);
  const total = shots.reduce((end, s) => Math.max(end, s.startMs + s.durationMs), 0);

  return withScene(
    videoId,
    work,
    size,
    async ({ page, errors, warnings }) => {
      const none: Preview = { errors, faults: [], shotsImage: null, sheetImage: null, files };
      if (errors.length) return none;
      const settled = testCard ? [3000] : shots.map((s) => s.startMs + s.durationMs * 0.75);
      const sheetTimes = testCard ? [] : Array.from({ length: Math.ceil((total / 1000) * 2) }, (_, i) => i * 500 + 250);
      const probe = testCard ? 2000 : total / 2;
      let clips: string[];
      let frames: Buffer[];
      let once: Buffer;
      let again: Buffer;
      try {
        clips = await heroClips(page);
        frames = (await shootAt(page, [...settled, ...sheetTimes])).frames;
        once = (await framesAt(page, [probe]))[0]!;
        again = (await framesAt(page, [probe]))[0]!;
      } catch (err) {
        // A step that throws while the scene plays (a name used before it exists, …) is the program's fault, not the app's.
        return { ...none, errors: [...errors, (err instanceof Error ? err.message : String(err)).split("\n").slice(0, 3).join(" | ")] };
      }
      if (errors.length) return { ...none, errors };
      // Wide tiles for the settled frames (a face, a hand, a label has to be readable), small ones for the sheet (motion).
      const columns = settled.length >= 3 ? 3 : settled.length;
      await contactSheet(frames.slice(0, settled.length), work, files.shots, { width: 420, columns, quality: 4 });
      if (sheetTimes.length) await contactSheet(frames.slice(settled.length), work, files.sheet, { width: 200, columns: 6, quality: 5 });
      return {
        errors,
        faults: runFaults({ clips, warnings, same: once.equals(again) }),
        shotsImage: await readFile(files.shots),
        sheetImage: sheetTimes.length ? await readFile(files.sheet) : null,
        files,
      };
    },
    testCard ? "&test" : "",
  );
}

const hashOf = (code: string) => createHash("sha1").update(code).digest("hex");

/** Queue row → the program last looked at (its hash), how many were looked at, and whether it ran at all. */
const looked = new Map<string, { hash: string; looks: number; ran: boolean }>();

const jpeg = (label: string, bytes: Buffer): ReviewImage => ({ label, data: bytes.toString("base64"), mimeType: "image/jpeg" });

const timeout = (ms: number) => new Promise<never>((_, fail) => setTimeout(() => fail(new Error("quá thời gian xem thử")), ms));

registerAnswerReview("codeVideo.paperScene", async (raw, value, rowId) => {
  const data = raw as PreviewData;
  const code = (value as { code?: string }).code ?? "";
  if (!chromePath() || !code) return { problems: [] };
  const hash = hashOf(code);
  const before = looked.get(rowId);
  // The same program sent again after the pictures were looked at: taken (unless it did not even run).
  if (before?.hash === hash && before.ran) return { problems: [] };
  const looks = (before?.looks ?? 0) + 1;
  if (looks > MAX_LOOKS) return { problems: [] };

  const testCard = data.scene === TEST_CARD_SCENE;
  const dir = testCard ? testCardDir(data.videoId) : sceneDir(data.videoId, data.scene);
  if (!existsSync(dir)) return { problems: [] };
  let seen: Preview;
  try {
    seen = await Promise.race([previewScene(data.videoId, dir, data.frame, code, testCard), timeout(PREVIEW_TIMEOUT_MS)]);
  } catch (err) {
    logger.warn("paper scene preview failed", { videoId: data.videoId, scene: data.scene, error: err instanceof Error ? err.message : String(err) });
    return { problems: [] };
  }
  looked.set(rowId, { hash, looks, ran: seen.errors.length === 0 });

  if (seen.errors.length)
    return { problems: [`Mã không chạy: ${seen.errors.slice(0, 5).join(" | ")}`], hint: "Sửa lỗi này rồi nộp lại (chưa có ảnh vì cảnh không dựng được)." };

  const problems = [...textFaults(code, testCard), ...seen.faults];
  const images = [
    ...(seen.shotsImage ? [jpeg(testCard ? "Tấm bìa thử tại 3 s" : "Mỗi shot một khung, lúc đã yên (trái sang phải, trên xuống dưới, theo thứ tự shot)", seen.shotsImage)] : []),
    ...(seen.sheetImage ? [jpeg("Tấm liên hoàn 2 hình/giây cả cảnh (trái sang phải, trên xuống dưới)", seen.sheetImage)] : []),
  ];
  if (problems.length)
    return { problems, images, hint: "Sửa các lỗi trên (xem ảnh xem thử kèm theo) rồi nộp lại." };
  return {
    problems: ["Mã chạy được, máy quay và mảnh nhân vật đúng. App đã dựng thử và chụp lại: XEM ẢNH ĐÍNH KÈM trước khi nộp"],
    images,
    hint:
      "Đối chiếu từng shot với việc trên hình: bàn tay và ngón có đúng hình dáng (không đọc thành cử chỉ khác), đồ vật đủ lớn và đọc được, sản phẩm thật to và nét, đầu/tay không bị cắt hay đứt rời, " +
      "vật không xuyên nhau, không chỗ trống hay tối đen, phụ đề (1/5 dưới khung) không che mặt. Có chỗ sai thì sửa rồi nộp lại; mọi thứ đúng thì nộp lại Y NGUYÊN mã này.",
  };
});
