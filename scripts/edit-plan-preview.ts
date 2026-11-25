// Still frames of an edit plan, composited with ffmpeg from the resolved timeline — the same
// layout decisions the CapCut writer gets. For reviewing a build without CapCut.
//
//   npx tsx scripts/edit-plan-preview.ts <plan.json> <out.jpg> <seconds…>      frames at these times
//   npx tsx scripts/edit-plan-preview.ts <plan.json> <out.jpg> --every 0.5      contact sheets (30 frames each)
//   npx tsx scripts/edit-plan-preview.ts <plan.json> <out.jpg> --events         a frame before and after every
//                                       cut, item entrance and subtitle change (what 2 fps misses)
//
// <plan.json> is what `edit-plan-dump.ts --json` writes. Parity with CapCut (see the QA report):
// geometry, layer order and timing are the timeline's own; type is approximated (system Arial, not
// the CapCut font; lines broken where the text has them); keyframes are linear; transitions and
// effects aren't drawn.
import { readFileSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import type { ClipTransform, TextStyleRange, Timeline, TimelineKeyframe } from "../shared/timeline.js";
import { textWidth } from "../server/modules/edit-plan/build-timeline.js";
import { readFontInfo, vietnameseFonts } from "../server/services/capcut/fonts.js";

const [planPath, out, ...rest] = process.argv.slice(2);
if (!planPath || !out) throw new Error("usage: edit-plan-preview.ts <plan.json> <out.jpg> (<seconds…> | --every <s> | --events)");
const parsed = JSON.parse(readFileSync(planPath, "utf8")) as { timeline?: Timeline } & Timeline;
const t: Timeline = parsed.timeline ?? parsed;
const W = 960;
const H = 540;
const FONT = process.platform === "win32" ? "C\\:/Windows/Fonts/arialbd.ttf" : "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf";
const media = new Map(t.media.map((m) => [m.id, m]));
// The CapCut fonts' own files, so words are drawn in the face CapCut will use (else Arial).
const faces = await vietnameseFonts().catch(() => []);
const fontFiles = new Map(faces.map((f) => [f.key, f.file.replace(/\\/g, "/").replace(/:/g, "\\:")]));
const faceOf = (font: { key: string } | undefined) => (font && fontFiles.get(font.key)) ?? FONT;
// …and their widths, to place styled parts of a line where CapCut lays them.
const fontInfos = new Map(faces.map((f) => [f.key, readFontInfo(readFileSync(f.file))]));
const emsOf = (font: { key: string } | undefined, text: string) => (font && fontInfos.get(font.key)?.ems(text)) ?? textWidth(text);
/** CapCut sets a text's em at this many times its size (see text-motion.ts). */
const EM_PER_SIZE = 1.07;
const end = Math.max(...t.visual.map((c) => c.startMs + c.durationMs));

/** A clip's transform at a moment: its keyframes, linear, each property on its own. */
function at(clip: { startMs: number; transform: ClipTransform; keyframes?: TimelineKeyframe[] }, ms: number): ClipTransform {
  const rel = ms - clip.startMs;
  const value = { ...clip.transform };
  for (const key of ["x", "y", "scale", "rotation", "opacity"] as const) {
    const points = (clip.keyframes ?? []).filter((k) => k[key] !== undefined).sort((a, b) => a.atMs - b.atMs);
    if (points.length === 0) continue;
    if (rel <= points[0]!.atMs) value[key] = points[0]![key]!;
    else if (rel >= points.at(-1)!.atMs) value[key] = points.at(-1)![key]!;
    else {
      const k = points.findIndex((p) => p.atMs > rel);
      const [a, b] = [points[k - 1]!, points[k]!];
      value[key] = a[key]! + ((b[key]! - a[key]!) * (rel - a.atMs)) / (b.atMs - a.atMs);
    }
  }
  return value;
}
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/:/g, "\\:").replace(/'/g, "\u2019").replace(/%/g, "\\%");

let times: number[];
let sheets = false;
if (rest[0] === "--every") {
  const step = Number(rest[1] ?? 0.5) * 1000;
  times = [];
  for (let ms = step / 2; ms < end; ms += step) times.push(ms);
  sheets = true;
} else if (rest[0] === "--events") {
  // A frame (at 30 fps) before and after each cut, each entrance and each subtitle change.
  const marks = new Set<number>();
  const frame = 1000 / (t.canvas.fps || 30);
  const add = (ms: number) => [ms - frame, ms + frame].forEach((m) => m > 0 && m < end && marks.add(Math.round(m)));
  for (const c of t.visual) if (/-bg-1$|-1$/.test(c.id)) add(c.startMs);
  for (const x of t.texts ?? []) add(x.startMs);
  for (const s of t.subtitles) add(s.startMs);
  times = [...marks].sort((a, b) => a - b);
  sheets = true;
} else times = rest.map((s) => Number(s) * 1000);

const frames: string[] = [];
const jobs: (() => Promise<void>)[] = [];
for (const [n, ms] of times.entries()) {
  const live = (c: { startMs: number; durationMs: number }) => c.startMs <= ms && ms < c.startMs + c.durationMs;
  const inputs = ["-f", "lavfi", "-i", `color=c=0x202020:s=${W}x${H}:d=1`];
  const chain: string[] = [];
  let last = "[0:v]";
  t.visual
    .filter(live)
    .sort((a, b) => a.layer - b.layer)
    .forEach((c, i) => {
      const m = media.get(c.mediaId)!;
      inputs.push("-i", m.path);
      const tr = at(c, ms);
      const mw = m.width ?? W;
      const mh = m.height ?? H;
      const fit = c.fit === "cover" ? Math.max(W / mw, H / mh) : Math.min(W / mw, H / mh);
      const w = Math.max(2, Math.round(mw * fit * tr.scale));
      const h = Math.max(2, Math.round(mh * fit * tr.scale));
      const rad = (tr.rotation * Math.PI) / 180;
      const rot = tr.rotation ? `,rotate=${rad}:c=none:ow=rotw(${rad}):oh=roth(${rad})` : "";
      chain.push(`[${i + 1}:v]format=rgba,scale=${w}:${h}${c.flip?.horizontal ? ",hflip" : ""}${rot},colorchannelmixer=aa=${Math.max(0, Math.min(1, tr.opacity)).toFixed(3)}[l${i}]`);
      chain.push(`${last}[l${i}]overlay=x=${Math.round(((tr.x + 1) / 2) * W)}-overlay_w/2:y=${Math.round(((tr.y + 1) / 2) * H)}-overlay_h/2[v${i}]`);
      last = `[v${i}]`;
    });
  const words = [
    ...(t.texts ?? []).filter(live).map((x) => ({ text: x.text, tr: at(x, ms), style: x.style, ranges: x.ranges })),
    ...t.subtitles.filter(live).map((s) => ({ text: s.text, tr: { ...t.subtitleStyle, x: 0, scale: 1, rotation: 0, opacity: 1 } as ClipTransform, style: t.subtitleStyle, ranges: s.ranges })),
  ];
  let k = 0;
  for (const { text, tr, style, ranges } of words) {
    const size = Math.max(6, Math.round(EM_PER_SIZE * style.size * H * tr.scale));
    const lines = text.split(/\r?\n/);
    const pitch = 1.25 + (style.lineSpacing ?? 0) * 0.05;
    let offset = 0;
    lines.forEach((line, li) => {
      const y = Math.round(((tr.y + 1) / 2) * H + (li - (lines.length - 1) / 2) * size * pitch);
      const plate = style.background ? `:box=1:boxcolor=${style.background.color.replace("#", "0x")}@0.9:boxborderw=${Math.round(size * 0.25)}` : "";
      const cx = Math.round(((tr.x + 1) / 2) * W);
      // Styled parts (words not said yet, key words) are drawn piece by piece, placed by the font's widths.
      const lineEms = emsOf(style.font, line);
      for (const part of pieces(line, offset, ranges)) {
        if (part.alpha === 0 || !part.text.trim()) continue;
        const x = ranges?.length ? `${Math.round(cx + (-lineEms / 2 + (part.from > 0 ? emsOf(style.font, line.slice(0, part.from)) : 0)) * size)}` : `${cx}-text_w/2`;
        // Every part on one baseline: its line box centred on the line, whatever its letters.
        chain.push(
          `${last}drawtext=fontfile='${faceOf(style.font)}':text='${esc(part.text)}':fontsize=${size}:fontcolor=${(part.color ?? style.color).replace("#", "0x")}@${tr.opacity.toFixed(2)}:borderw=${Math.max(1, Math.round((style.strokeWidth ?? 0.08) * size * 0.5))}:bordercolor=${(style.strokeColor ?? "#000000").replace("#", "0x")}@${tr.opacity.toFixed(2)}${shadowOf(style.shadow, size, tr.opacity)}${plate}:x=${x}:y=${y}-(ascent-descent)/2[t${k}]`,
        );
        last = `[t${k++}]`;
      }
      offset += Array.from(line).length + 1;
    });
  }
  chain.push(`${last}drawtext=fontfile='${FONT}':text='${esc((ms / 1000).toFixed(2) + "s")}':fontsize=16:fontcolor=yellow:box=1:boxcolor=black:x=6:y=6[out]`);
  const file = out.replace(/\.jpg$/, `-${String(n).padStart(4, "0")}.png`);
  frames.push(file);
  jobs.push(
    () =>
      new Promise<void>((resolve) => {
        const child = spawn("ffmpeg", ["-loglevel", "error", "-y", ...inputs, "-filter_complex", chain.join(";"), "-map", "[out]", "-frames:v", "1", file]);
        let err = "";
        child.stderr.on("data", (d: Buffer) => (err += d.toString()));
        child.on("close", (code) => {
          if (code) console.error((ms / 1000).toFixed(2), err.slice(0, 300));
          resolve();
        });
      }),
  );
}
let next = 0;
await Promise.all(Array.from({ length: 6 }, async () => { while (next < jobs.length) await jobs[next++]!(); }));

/** A drop shadow as drawtext options (CapCut's distance ≈ px at 1080p, angle clockwise from east). */
function shadowOf(shadow: { color: string; alpha?: number; angle?: number; distance?: number } | undefined, size: number, opacity: number): string {
  if (!shadow) return "";
  const d = ((shadow.distance ?? 5) * size) / 40;
  const a = ((shadow.angle ?? -45) * Math.PI) / 180;
  return `:shadowcolor=${shadow.color.replace("#", "0x")}@${((shadow.alpha ?? 0.9) * opacity).toFixed(2)}:shadowx=${Math.round(Math.cos(a) * d)}:shadowy=${Math.round(-Math.sin(a) * d)}`;
}

/** A line cut where its look changes (ranges count code points from the text's start; `offset` is the line's). */
function pieces(line: string, offset: number, ranges: TextStyleRange[] | undefined): { text: string; from: number; color?: string; alpha?: number }[] {
  if (!ranges?.length) return [{ text: line, from: 0 }];
  const chars = Array.from(line);
  const out: { text: string; from: number; color?: string; alpha?: number }[] = [];
  let from = 0;
  chars.forEach((ch, i) => {
    const r = ranges.find((range) => offset + i >= range.start && offset + i < range.end);
    const prev = out.at(-1);
    if (prev && prev.color === r?.color && prev.alpha === r?.alpha) prev.text += ch;
    else out.push({ text: ch, from, color: r?.color, alpha: r?.alpha });
    from += ch.length;
  });
  return out;
}

/** Frames tiled `cols` wide into one picture. */
function tile(files: string[], target: string, cols: number, cw: number, ch: number, perSheet: number) {
  const args = files.flatMap((f) => ["-i", f]);
  const cells = Array.from({ length: perSheet }, (_, i) => (i < files.length ? `[${i}:v]scale=${cw}:${ch}[c${i}]` : `color=c=black:s=${cw}x${ch}:d=1[c${i}]`)).join(";");
  const layout = Array.from({ length: perSheet }, (_, i) => `${(i % cols) * cw}_${Math.floor(i / cols) * ch}`).join("|");
  const all = Array.from({ length: perSheet }, (_, i) => `[c${i}]`).join("");
  const r = spawnSync("ffmpeg", ["-loglevel", "error", "-y", ...args, "-filter_complex", `${cells};${all}xstack=inputs=${perSheet}:layout=${layout}`, target], { encoding: "utf8" });
  if (r.status) console.error(r.stderr.slice(0, 300));
}
if (sheets) {
  for (let s = 0; s * 30 < frames.length; s++) tile(frames.slice(s * 30, s * 30 + 30), out.replace(/\.jpg$/, `-sheet${s}.jpg`), 5, 480, 270, 30);
  console.log(`${frames.length} frames, ${Math.ceil(frames.length / 30)} sheets`);
} else {
  const cols = Math.min(3, frames.length);
  tile(frames, out, cols, W, H, cols * Math.ceil(frames.length / cols));
  console.log(out);
}
