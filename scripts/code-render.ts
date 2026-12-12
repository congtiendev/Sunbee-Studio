// Renders a saved edit plan's Timeline to an MP4 WITHOUT CapCut (server/modules/edit-plan/code-render), and optionally
// compares it with an MP4 CapCut exported of the same plan.
//
//   npx tsx scripts/code-render.ts <videoId> [--compare <capcut.mp4>] [--from-s 0] [--to-s 46] [--scale 1]
//                                  [--jobs 6] [--enc nvenc|x264] [--out <dir>] [--fresh]
//
// Reads data/cache/edit-plans/<videoId>.json (the plan step 3 saved) — read only. The output and the kept parts go to
// <out> (default data/scratch/code-render); --fresh forgets the kept parts first. Run it twice to see the parts kept.
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { dataDir } from "../server/env.js";
import { renderTimeline, type CodeEncoder } from "../server/modules/edit-plan/code-render/render.js";
import type { Timeline } from "../shared/timeline.js";

const args = process.argv.slice(2);
const flag = (name: string) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};
const videoId = args[0];
if (!videoId || videoId.startsWith("--")) throw new Error("usage: code-render.ts <videoId> [--compare <capcut.mp4>] [--from-s s] [--to-s s] [--scale n] [--jobs n] [--enc nvenc|x264] [--out dir] [--fresh]");
const outDir = flag("--out") ?? join(dataDir(), "scratch", "code-render");
const scale = Number(flag("--scale") ?? "1");
if (args.includes("--fresh")) rmSync(join(outDir, "cache"), { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const { plan } = JSON.parse(readFileSync(join(dataDir(), "cache", "edit-plans", `${videoId}.json`), "utf8")) as { plan: { timeline: Timeline } };
const fromS = Number(flag("--from-s") ?? "0");
const toS = flag("--to-s");
const outFile = join(outDir, `render-${scale}.mp4`);
const result = await renderTimeline(plan.timeline, {
  outFile,
  cacheDir: join(outDir, "cache"),
  fromMs: Math.round(fromS * 1000),
  ...(toS ? { toMs: Math.round(Number(toS) * 1000) } : {}),
  scale,
  ...(flag("--jobs") ? { jobs: Number(flag("--jobs")) } : {}),
  ...(flag("--enc") ? { encoder: flag("--enc") as CodeEncoder } : {}),
  onProgress: (done, total) => process.stdout.write(`\r  parts ${done}/${total}`),
});
const length = result.frames / plan.timeline.canvas.fps;
console.log(`\n${result.file}  ${result.width}x${result.height}, ${length.toFixed(1)} s, ${result.encoder}`);
console.log(`parts: ${result.parts.total} (drawn ${result.parts.drawn}, kept ${result.parts.kept}); pictures ${result.picturesSeconds.toFixed(1)} s, all ${result.seconds.toFixed(1)} s = ${(result.seconds / length).toFixed(2)}× the video's length`);

const compare = flag("--compare");
if (compare) {
  // SSIM of every frame against CapCut's export, both brought to the export's size.
  const probe = spawn("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0:s=x", compare]);
  let size = "";
  probe.stdout.on("data", (d) => (size += d));
  await new Promise((r) => probe.on("close", r));
  const [cw, ch] = size.trim().split("x").map(Number);
  const stats = "ssim.txt";
  const run = spawn("ffmpeg", ["-loglevel", "error", "-y", "-i", outFile, "-ss", String(fromS), "-t", String(length), "-i", compare, "-lavfi", `[0:v]scale=${cw}:${ch},setpts=PTS-STARTPTS[a];[1:v]setpts=PTS-STARTPTS[b];[a][b]ssim=stats_file=${stats}`, "-f", "null", "-"], { stdio: "inherit", cwd: outDir });
  await new Promise((r) => run.on("close", r));
  const all = readFileSync(join(outDir, stats), "utf8").split("\n").map((l) => /All:([\d.]+)/.exec(l)?.[1]).filter(Boolean).map(Number);
  const sorted = [...all].sort((a, b) => a - b);
  const q = (p: number) => sorted[Math.floor(p * (sorted.length - 1))]!.toFixed(3);
  console.log(`SSIM vs ${compare} (${cw}x${ch}, ${all.length} frames): median ${q(0.5)}, mean ${(all.reduce((a, b) => a + b, 0) / all.length).toFixed(3)}, p10 ${q(0.1)}, worst ${q(0)}`);
  const fps = plan.timeline.canvas.fps;
  const perSecond: string[] = [];
  for (let s = 0; s * fps < all.length; s++) {
    const slice = all.slice(s * fps, (s + 1) * fps).sort((a, b) => a - b);
    perSecond.push(`${s}:${slice[Math.floor(slice.length / 2)]!.toFixed(2)}`);
  }
  console.log("per second (median): " + perSecond.join(" "));
}
