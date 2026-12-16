import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DEFAULT_FRAME_RATIO } from "../../../../shared/frame-ratio.js";
import type { User } from "../../../../shared/types.js";
import { filmDir } from "../../edit-plan/code-film/build.js";
import { loadPlanSetup } from "../../edit-plan/plan-setup.js";
import { sceneVoiceHash } from "../../voiceover/narration.js";
import { composeFilm, type FilmRunScene } from "../paper/assemble.js";
import { ffmpeg } from "../paper/runtime.js";
import { saveState } from "./film.js";
import { cartoonDir, clipFile, kitFrameOf, prepare, runKit, tail, voiceFile } from "./kit.js";

/**
 * The drawn scenes put into the film "Dựng" opens (`edit-plan/code-film`), like the paper film's `assemble.ts`: their
 * clips joined, the voice on them, the effects the sound step chose for the moments the scenes asked for (never the pop
 * and click that every card makes: they are left out), the subtitles. The film holds the unbroken run of drawn scenes
 * from the first. It also writes each scene's state so the step "Thế giới" shows them as drawn.
 */

interface ExportedScene {
  index: number;
  durationMs: number;
  leadMs: number;
  voiceMs: number;
  lines: { fromMs: number; toMs: number; text: string }[];
  shots: { order: number; startMs: number; durationMs: number; sounds: { at: number; what: string }[] }[];
}

const stillsDir = (videoId: string) => join(cartoonDir(videoId), "stills");
const stillFile = (videoId: string, scene: number, order: number) => join(stillsDir(videoId), `scene${scene}-${order}.jpg`);

/** The scenes' clips as one picture (copied, not encoded again). */
async function joinClips(videoId: string, clips: string[], stamp: string): Promise<string> {
  const dir = cartoonDir(videoId);
  const out = join(dir, `picture-${createHash("sha1").update(stamp).digest("hex").slice(0, 12)}.mp4`);
  if (!existsSync(out)) {
    const list = join(dir, "picture.txt");
    await writeFile(list, clips.map((c) => `file '${c.split("\\").join("/").replace(/'/g, "'\\''")}'\n`).join(""));
    await ffmpeg(["-f", "concat", "-safe", "0", "-i", list, "-map", "0:v", "-an", "-c", "copy", "-movflags", "+faststart", `${out}.tmp.mp4`]);
    await rename(`${out}.tmp.mp4`, out);
    await rm(list, { force: true });
  }
  for (const name of await readdir(dir)) {
    if (/^picture-\w+\.mp4$/.test(name) && join(dir, name) !== out) await rm(join(dir, name), { force: true }).catch(() => {});
  }
  return out;
}

/** Writes the film's manifest from the drawn scenes. Returns how many scenes it holds, and what to tell the person. */
export async function assembleCartoonFilm(user: User, videoId: string): Promise<{ scenes: number; notes: string[] }> {
  const setup = loadPlanSetup(user, videoId);
  const frame = kitFrameOf(setup.video.frameRatio ?? DEFAULT_FRAME_RATIO);
  const ready = [];
  for (const scene of setup.version.scenes) {
    if (!existsSync(clipFile(videoId, scene.index)) || !existsSync(voiceFile(videoId, scene.index))) break;
    ready.push(scene);
  }
  if (ready.length === 0) return { scenes: 0, notes: ["Cảnh đầu chưa vẽ xong: chưa ghép được phim (phim ghép lần lượt từ cảnh đầu)."] };

  await prepare(videoId);
  const made = await runKit(videoId, ["film_export.py", ...ready.map((s) => String(s.index))], 15 * 60_000, frame);
  if (!made.ok) throw new Error(`Không đọc được các cảnh đã vẽ: ${tail(made.err, 600)}`);
  const exported = JSON.parse(made.out.trim().split("\n").pop() ?? "[]") as ExportedScene[];

  await mkdir(stillsDir(videoId), { recursive: true });
  const run: FilmRunScene[] = [];
  const lead = new Map<number, number>();
  let at = 0;
  for (const scene of ready) {
    const info = exported.find((e) => e.index === scene.index);
    if (!info) break;
    for (const shot of info.shots) {
      await ffmpeg(["-ss", String((shot.startMs + Math.min(300, shot.durationMs / 2)) / 1000), "-i", clipFile(videoId, scene.index), "-frames:v", "1", "-q:v", "3", stillFile(videoId, scene.index, shot.order)]);
    }
    run.push({
      index: scene.index,
      startMs: at,
      durationMs: info.durationMs,
      state: {
        voiceFile: voiceFile(videoId, scene.index),
        voiceMs: info.voiceMs,
        lines: info.lines.map((l) => ({ fromMs: Math.max(0, l.fromMs), toMs: l.toMs, text: l.text })),
        shots: info.shots.map((s) => ({ ...s, startMs: s.startMs, durationMs: s.durationMs, sounds: s.sounds })) as unknown as FilmRunScene["state"]["shots"],
      },
    });
    lead.set(scene.index, info.leadMs);
    at += info.durationMs;
    await saveState(videoId, scene.index, {
      frame,
      voiceHash: sceneVoiceHash(scene),
      builtAt: new Date().toISOString(),
      problems: [],
      durationMs: info.durationMs,
      shots: info.shots.length,
    });
  }
  const picture = await joinClips(videoId, run.map((s) => clipFile(videoId, s.index)), run.map((s) => `${s.index}:${s.durationMs}`).join("|"));
  const result = await composeFilm({
    user, videoId, setup, run, picture, engine: "cartoon", fps: 30, workDir: cartoonDir(videoId),
    leadMs: (scene) => lead.get(scene) ?? 400, stillOf: (scene, order) => stillFile(videoId, scene, order),
  });
  return result;
}

/** How many scenes the drawn film on disk holds (0: none yet; a film made another way is not one). */
export async function cartoonFilmScenes(videoId: string): Promise<number> {
  const manifest = await readFile(join(filmDir(videoId), "manifest.json"), "utf8").catch(() => null);
  if (!manifest) return 0;
  const film = JSON.parse(manifest) as { engine?: string; scenes: unknown[] };
  return film.engine === "cartoon" ? film.scenes.length : 0;
}
