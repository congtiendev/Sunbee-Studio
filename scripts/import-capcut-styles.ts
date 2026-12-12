/**
 * Puts the templates learned from their timelines into Sunbee as "Tạo template" styles: `data/capcut-styles/<key>/`
 * = `recipe.json` (the learned edit), `media/` (its fixed clips and stills; `standins.json` lists slates that are
 * never laid), `cover.jpg` and `style.json` (`StyleMeta`: the template's beat grid in its own timeline + its cut).
 *
 *   npx tsx scripts/import-capcut-styles.ts [--from D:/Projects/capcut-mcp/rebuild] [--only <key>]
 *
 * The grid comes from CapCut's own beat file in the template package (Level4 = beats, Level1 = bar starts), else
 * `beats.py` on the template's music. Rerun after learning a new template; a style is replaced whole.
 */
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { dataDir } from "../server/env.js";
import {
  barStarts,
  songBeats,
} from "../server/modules/capcut-templates/auto/beats.js";
import {
  mainTrack,
  type ASeg2,
  type Recipe2,
  type StyleMeta,
} from "../server/modules/capcut-templates/auto/recipe.js";

import type { DraftJson as Obj } from "../server/modules/capcut-templates/media.js";
const args = process.argv.slice(2);
const opt = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const from = opt("--from") ?? "D:/Projects/capcut-mcp/rebuild";
const only = opt("--only");
const learn = join(from, "learn");
const ids = new Map(
  readFileSync(join(learn, "slugs.txt"), "utf8")
    .split(/\r?\n/)
    .filter(Boolean)
    .map((l) => l.trim().split(/\s+/) as [string, string]),
);
const labels = new Map(
  readFileSync(join(learn, "names.txt"), "utf8")
    .split(/\r?\n/)
    .filter(Boolean)
    .map((l) => {
      const [k, ...rest] = l.split("|");
      return [k!.trim(), rest.join("|").trim()] as [string, string];
    }),
);

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)]! : 0;
};

for (const [key, templateId] of ids) {
  if (only && key !== only) continue;
  const recipeFile = join(from, "recipes", `${key}.json`);
  const mediaDir = join(dataDir(), "capcut-learn", key, "media");
  if (!existsSync(recipeFile) || !existsSync(mediaDir)) {
    console.log(`${key}: no recipe or media, skipped`);
    continue;
  }
  const recipe = JSON.parse(readFileSync(recipeFile, "utf8")) as Recipe2;
  const main = mainTrack(recipe);
  const cutUs = main?.segments[1]?.startUs;
  if (!main || main.segments.length < 2 || cutUs === undefined) {
    console.log(`${key}: not a 2-photo template, skipped`);
    continue;
  }
  // The music: the longest audio segment. Song ms → timeline µs.
  const music = recipe.tracks
    .flatMap((t) => (t.kind === "audio" ? t.segments : []))
    .sort((a, b) => b.durUs - a.durUs)[0] as ASeg2 | undefined;
  if (!music) {
    console.log(`${key}: no music, skipped`);
    continue;
  }
  const toTimeline = (songUs: number) =>
    Math.round((songUs - music.sourceStartUs) / music.speed + music.startUs);
  const inside = (us: number) =>
    us > -300_000 && us < recipe.durationUs + 300_000;

  let beatsUs: number[] = [];
  let barsUs: number[] = [];
  let grid: StyleMeta["grid"] = "capcut";
  const tplDir = join(dataDir(), "capcut-templates", templateId);
  const template = existsSync(join(tplDir, "template.json"))
    ? (JSON.parse(readFileSync(join(tplDir, "template.json"), "utf8")) as Obj)
    : null;
  const beatsPath = (template?.materials?.beats as Obj[] | undefined)?.[0]
    ?.ai_beats?.beats_path as string | undefined;
  const beatFile = beatsPath ? join(tplDir, "package", beatsPath) : "";
  if (beatFile && existsSync(beatFile)) {
    const levels = Object.fromEntries(
      (
        (JSON.parse(readFileSync(beatFile, "utf8")) as Obj).beat_infos as Obj[]
      ).map((b) => [
        b.type as string,
        (b.points as number[]).map((ms) => toTimeline(ms * 1000)),
      ]),
    );
    beatsUs = (levels.Level4 ?? []).filter(inside);
    barsUs = (levels.Level1 ?? []).filter(inside);
  }
  if (beatsUs.length < 8) {
    grid = "heard";
    try {
      const heard = await songBeats(
        join(mediaDir, music.media.replace(/^\/+/, "")),
      );
      beatsUs = heard.beats.map((s) => toTimeline(s * 1e6)).filter(inside);
      barsUs = barStarts(heard.beats, heard.downbeat)
        .map((s) => toTimeline(s * 1e6))
        .filter(inside);
    } catch {
      // A calm song with no beat to hear (its style has nothing on the beat): a plain 120 BPM grid from 0.
      grid = "none";
      beatsUs = Array.from(
        { length: Math.ceil(recipe.durationUs / 500_000) + 1 },
        (_, i) => i * 500_000,
      );
      barsUs = beatsUs.filter((_, i) => i % 4 === 0);
    }
  }
  const period = median(beatsUs.slice(1).map((b, i) => b - beatsUs[i]!));
  const meta: StyleMeta = {
    key,
    label: labels.get(key) ?? recipe.name,
    templateId,
    durationUs: recipe.durationUs,
    cutUs,
    beatsUs,
    barsUs,
    bpm: period > 0 ? Math.round((60e6 / period) * 10) / 10 : 0,
    grid,
  };
  const out = join(dataDir(), "capcut-styles", key);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "recipe.json"), JSON.stringify(recipe));
  writeFileSync(join(out, "style.json"), JSON.stringify(meta, null, 1));
  cpSync(mediaDir, join(out, "media"), { recursive: true });
  if (existsSync(join(tplDir, "cover.jpg")))
    copyFileSync(join(tplDir, "cover.jpg"), join(out, "cover.jpg"));
  console.log(
    `${key}: ${meta.label} · ${meta.bpm} BPM (${grid}) · ${beatsUs.length} beats · cut ${(cutUs / 1e6).toFixed(2)} s`,
  );
}
