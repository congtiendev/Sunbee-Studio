// Read only: the image prompts saved for a video (what went to ChatGPT), optionally only those whose description or
// prompt contains some words — to see why a picture came back the way it did.
//
//   npx tsx scripts/asset-prompts.ts --video <id> [--match "Bố Linh"] [--full]
import { listAssetPrompts } from "../server/modules/assets/repo.js";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const videoId = arg("video");
if (!videoId) throw new Error('usage: asset-prompts.ts --video <id> [--match "words"] [--full]');
const match = arg("match")?.normalize("NFC").toLowerCase();
const full = process.argv.includes("--full");
for (const p of listAssetPrompts(videoId)) {
  const text = `${p.description}\n${p.prompt}`.normalize("NFC").toLowerCase();
  if (match && !text.includes(match)) continue;
  console.log(`\n=== ${p.updatedAt} · ${p.layer ?? "-"} · ${p.description.slice(0, 120)}`);
  console.log(full ? p.prompt : p.prompt.slice(0, 1500));
}
