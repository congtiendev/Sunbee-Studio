// Regression check for the shot planner: re-plans a range of scenes from scratch (as "Lên shot lại" does) and prints
// the picture counts and rule violations next to a baseline version's same scenes (the old flow's plan), so a change
// to the planning rules can be judged by numbers instead of by eye.
//
//   SUNBEE_DATA_DIR=<scratch copy> npx tsx scripts/shot-plan-regression.ts <videoId> <versionId> <from> <to> [--baseline <versionId>] [--json out.json]
//
// It WRITES the new plan into <versionId> of the data dir, so it refuses to run on the real ./data — copy
// `data/sunbee.db` into a scratch dir first and point SUNBEE_DATA_DIR at it. It calls the AI (a few minutes, real cost).
import { resolve } from "node:path";
import { writeFileSync } from "node:fs";
import type { RequiredAsset, ScriptScene } from "../shared/types.js";
import { needsImage, solidBackdropColor } from "../shared/types.js";
import { getDb } from "../server/services/db/client.js";
import { getScriptAnalysisById } from "../server/modules/script/repo.js";
import { planShotsForRange } from "../server/modules/script/shot-plan-service.js";

const dataDir = process.env.SUNBEE_DATA_DIR;
if (!dataDir || resolve(dataDir) === resolve("data")) {
  throw new Error("Set SUNBEE_DATA_DIR to a scratch copy of the data dir — this script rewrites a version's shots.");
}
const flagValues = new Set(["--baseline", "--json"].filter((f) => process.argv.includes(f)).map((f) => process.argv[process.argv.indexOf(f) + 1]));
const [videoId, versionId, from, to] = process.argv.slice(2).filter((a) => !a.startsWith("--") && !flagValues.has(a));
if (!videoId || !versionId || !from || !to) throw new Error("usage: shot-plan-regression.ts <videoId> <versionId> <from> <to> [--baseline <versionId>]");
const baselineId = process.argv.includes("--baseline") ? process.argv[process.argv.indexOf("--baseline") + 1] : undefined;
const jsonAt = process.argv.indexOf("--json");

const owner = getDb().prepare("SELECT u.id, u.role FROM videos v JOIN users u ON u.id = v.user_id WHERE v.id = ?").get(videoId) as
  | { id: string; role: "admin" | "user" }
  | undefined;
if (!owner) throw new Error("no such video");
const admin = owner.role === "admin";

const isSprite = (a: RequiredAsset) => /sprite sheet/i.test(a.description);
const isItem = (a: RequiredAsset) => /^item\s*:/i.test(a.description.trim());

interface Metrics {
  scenes: number;
  seconds: number;
  shots: number;
  images: number;
  backgrounds: number;
  sprites: number;
  items: number;
  solidBackdrops: number;
  editorText: number;
  distinctPictures: number;
  /** Rule violations, each with where it happened. */
  problems: string[];
}

function measure(scenes: ScriptScene[]): Metrics {
  const m: Metrics = { scenes: scenes.length, seconds: 0, shots: 0, images: 0, backgrounds: 0, sprites: 0, items: 0, solidBackdrops: 0, editorText: 0, distinctPictures: 0, problems: [] };
  const seen = new Set<string>();
  for (const scene of scenes) {
    m.seconds += scene.estimatedDurationSec ?? 0;
    m.shots += scene.shots?.length ?? 0;
    const shotOrders = new Set((scene.shots ?? []).map((s) => s.order));
    const drawn = scene.requiredAssets.filter((a) => (a.type === "image" || a.type === "graphic") && needsImage(a));
    for (const a of scene.requiredAssets) {
      if (a.type !== "image" && a.type !== "graphic") continue;
      if (solidBackdropColor(a)) m.solidBackdrops++;
      else if (!needsImage(a)) m.editorText++;
    }
    for (const a of drawn) {
      m.images++;
      if (isSprite(a)) m.sprites++;
      else if (isItem(a)) m.items++;
      else if (a.layer === "scene") m.backgrounds++;
      seen.add(a.description.trim().toLowerCase());
      const where = `cảnh ${scene.index}: ${a.description.slice(0, 70)}`;
      if (isSprite(a) && a.layer !== "cutout") m.problems.push(`sprite không phải cutout — ${where}`);
      if (a.shot && a.shot > 0 && !shotOrders.has(a.shot)) m.problems.push(`ảnh trỏ tới shot không có — ${where}`);
      if (isSprite(a) && /\b(phòng|giường|cửa sổ|bối cảnh|nền)\b/i.test(a.description) && !/không (vẽ )?(phòng|giường|nền|bối cảnh)|nền (trong suốt|trơn)/i.test(a.description)) {
        m.problems.push(`sprite có thể vẽ cả bối cảnh — ${where}`);
      }
      const nhip = /nhịp\s+(\d+)\s*\/\s*(\d+)/i.exec(a.description);
      if (nhip && Number(nhip[1]) > Number(nhip[2])) m.problems.push(`nhịp sai số — ${where}`);
    }
    for (const shot of scene.shots ?? []) {
      // A solid-colour backdrop or editor text is a picture of the shot too (nothing to generate).
      const pics = scene.requiredAssets.filter((a) => (a.type === "image" || a.type === "graphic") && a.shot === shot.order);
      if (pics.length === 0 && !(shot.technique && /đẩy|zoom/i.test(`${shot.technique} ${shot.purpose}`))) {
        m.problems.push(`shot không có ảnh — cảnh ${scene.index} shot ${shot.order}`);
      }
    }
  }
  m.distinctPictures = seen.size;
  return m;
}

const row = (label: string, m: Metrics) => {
  const per10 = (n: number) => (m.seconds ? ((n / m.seconds) * 10).toFixed(2) : "—");
  return [
    label.padEnd(10),
    `${m.scenes} cảnh`.padEnd(8),
    `${Math.round(m.seconds)}s`.padEnd(6),
    `shot ${m.shots}`.padEnd(9),
    `ảnh ${m.images}`.padEnd(8),
    `(nền ${m.backgrounds}, sprite ${m.sprites}, item ${m.items})`.padEnd(34),
    `ảnh/10s ${per10(m.images)}`.padEnd(14),
    `khác nhau ${m.distinctPictures}`.padEnd(14),
    `nền trơn ${m.solidBackdrops}`.padEnd(11),
    `lỗi ${m.problems.length}`,
  ].join(" ");
};

const range = (scenes: ScriptScene[]) => scenes.filter((s) => s.index >= Number(from) && s.index <= Number(to));

const baseline = baselineId ? getScriptAnalysisById(owner.id, admin, baselineId) : null;
if (baselineId && !baseline) throw new Error("no such baseline version");
const baselineScenes = baseline ? range(baseline.scenes) : [];

const t0 = Date.now();
await planShotsForRange(owner, { videoId, versionId, fromScene: Number(from), toScene: Number(to), fresh: true, rebuildShared: true });
const version = getScriptAnalysisById(owner.id, admin, versionId)!;
const scenes = range(version.scenes);
console.log(`Lên shot lại cảnh ${from}–${to} trong ${((Date.now() - t0) / 1000).toFixed(0)}s\n`);

const mine = measure(scenes);
if (baseline) console.log(row("cũ (v1)", measure(baselineScenes)));
console.log(row("mới", mine));
if (mine.problems.length) console.log("\nLỗi luật trong bản mới:\n" + mine.problems.map((p) => `  - ${p}`).join("\n"));
if (baseline) {
  const old = measure(baselineScenes);
  if (old.problems.length) console.log("\nLỗi luật trong bản cũ (để so):\n" + old.problems.map((p) => `  - ${p}`).join("\n"));
}
console.log("\nTừng cảnh (mới):");
for (const scene of scenes) {
  console.log(`\n== cảnh ${scene.index} · ${scene.estimatedDurationSec ?? "?"}s · ${scene.shots?.length ?? 0} shot`);
  for (const shot of scene.shots ?? []) {
    const pics = scene.requiredAssets.filter((a) => a.shot === shot.order && (a.type === "image" || a.type === "graphic"));
    console.log(`  shot ${shot.order} ${shot.shotSize}/${shot.angle} ${shot.durationSec ?? "?"}s — ${shot.subject}`);
    for (const a of pics) {
      const kind = solidBackdropColor(a) ? "nền màu" : !needsImage(a) ? "chữ" : isSprite(a) ? "sprite" : isItem(a) ? "item" : a.layer === "scene" ? "nền/khung" : "cutout";
      console.log(`      · [${kind}] ${a.description.slice(0, 150)}`);
    }
  }
}
if (jsonAt > 0) writeFileSync(process.argv[jsonAt + 1]!, JSON.stringify({ mine, baseline: baseline ? measure(baselineScenes) : null, scenes }, null, 2));
