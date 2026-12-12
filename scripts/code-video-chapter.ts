// The code-video trial run (plan 2026-12-08-code-video-format, B5/B6): one chapter's scenes rendered (cached per scene)
// and assembled into one MP4 with their narration takes and subtitles. Scratch data only.
//
//   SUNBEE_DATA_DIR=data/scratch/<trial-data> npx tsx scripts/code-video-chapter.ts --dir <trial> [--workers 2]
//       [--concurrency 1] [--out film.mp4]
//
// <trial>/chapter.json: { "fps": 30, "scenes": [{ "plan": <ScenePlan, layer files relative to <trial>>,
//   "narration": "...", "take": "<audio file>" }] }. A scene's length is its take's (+ the plan's tail when longer).
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import type { ScenePlan } from "../shared/code-video.js";
import { dataDir } from "../server/env.js";
import { assembleMp4, assSubtitles } from "../server/modules/code-video/assemble.js";
import { renderScenes } from "../server/modules/code-video/render-scenes.js";
import { wordTimes, type WordTime } from "../server/modules/code-video/word-times.js";

const arg = (name: string, fallback?: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1]! : fallback;
};
const scratchRoot = resolve("data", "scratch") + sep;
if (!dataDir().startsWith(scratchRoot)) {
  console.error(`SUNBEE_DATA_DIR must be a folder under data/scratch (now ${dataDir()}).`);
  process.exit(2);
}
const dir = resolve(arg("dir") ?? "");
const workers = Number(arg("workers", "2"));
const concurrency = Number(arg("concurrency", "1"));
const out = resolve(dir, arg("out", `film-w${workers}-c${concurrency}.mp4`)!);

interface ChapterScene {
  plan: ScenePlan;
  narration: string;
  take: string;
}
const chapter = JSON.parse(readFileSync(join(dir, "chapter.json"), "utf8")) as { fps: number; scenes: ChapterScene[] };
const fps = chapter.fps ?? 30;
const seconds = (file: string) =>
  Number(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" }).stdout.trim());

// 1. Word times per scene (cached per scene voice in the scratch data's cache).
const started = performance.now();
const scenes: { plan: ScenePlan; words: WordTime[]; take: string }[] = [];
for (const s of chapter.scenes) {
  const take = resolve(dir, s.take);
  const words = await wordTimes({ narration: s.narration }, take);
  const durationMs = Math.max(Math.round(seconds(take) * 1000), s.plan.durationMs ?? 0);
  const layers = s.plan.layers.map((l) => ({ ...l, file: resolve(dir, l.file) }));
  scenes.push({ plan: { ...s.plan, durationMs, layers }, words, take });
}
const alignedMs = performance.now() - started;

// 2. The scenes' clips.
const renderStart = performance.now();
const rendered = await renderScenes(
  scenes.map(({ plan, words }) => ({ plan, words })),
  { workers, concurrency, fps, onScene: (r) => console.log(`${r.sceneId}: ${r.cached ? "cached" : `${(r.ms / 1000).toFixed(1)} s`}`) },
);
const renderMs = performance.now() - renderStart;

// 3. The film: takes laid scene after scene, subtitles from the word times (a line ends at a mark or after 7 words).
let at = 0;
const audio: { file: string; startMs: number; volume: number }[] = [];
const lines: { startMs: number; endMs: number; text: string }[] = [];
for (const s of scenes) {
  audio.push({ file: s.take, startMs: at, volume: 1 });
  let line: WordTime[] = [];
  const flush = () => {
    if (line.length) lines.push({ startMs: at + line[0]!.startMs, endMs: at + line.at(-1)!.endMs + 250, text: line.map((w) => w.word).join(" ") });
    line = [];
  };
  for (const w of s.words) {
    line.push(w);
    if (/[,.!?:;…]$/.test(w.word) || line.length >= 7) flush();
  }
  flush();
  at += s.plan.durationMs;
}
// A line held after its last word ends where the next one starts (two lines on screen at once stack up).
lines.forEach((l, i) => {
  const next = lines[i + 1];
  if (next && l.endMs > next.startMs) l.endMs = next.startMs;
});
const assembleStart = performance.now();
await assembleMp4(rendered.map((r) => r.file), audio, assSubtitles(lines, { w: 1920, h: 1080 }), out);
const assembleMs = performance.now() - assembleStart;

const filmS = seconds(out);
const report = {
  workers,
  concurrency,
  scenes: rendered.length,
  cached: rendered.filter((r) => r.cached).length,
  filmSeconds: filmS,
  alignSeconds: alignedMs / 1000,
  renderSeconds: renderMs / 1000,
  assembleSeconds: assembleMs / 1000,
  renderPerFilmSecond: renderMs / 1000 / filmS,
  totalPerFilmSecond: (performance.now() - started) / 1000 / filmS,
  out,
};
console.log(JSON.stringify(report, null, 1));
writeFileSync(out.replace(/\.mp4$/, ".report.json"), JSON.stringify({ ...report, perScene: rendered }, null, 1));
