// Labels the sound library by what each sound really sounds like (CLAP via data/python): `npx tsx scripts/label-sounds.ts`.
// Only new or changed sounds are labelled; the result is data/cache/sound-heard.json, read by sound-library.ts.
import { spawn } from "node:child_process";
import { stat, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { dataDir } from "../server/env.js";
import { soundLibrary } from "../server/modules/edit-plan/sound-library.js";

async function main() {
  const library = await soundLibrary();
  const items = [];
  for (const s of library) {
    const info = await stat(s.path).catch(() => null);
    if (info) items.push({ id: s.id, path: s.path, key: `${info.size}|${Math.round(info.mtimeMs)}|${s.startMs}|${s.activeMs}`, startMs: s.startMs, activeMs: s.activeMs });
  }
  await mkdir(join(dataDir(), "cache"), { recursive: true });
  const input = join(dataDir(), "cache", "sound-heard-input.json");
  await writeFile(input, JSON.stringify(items));
  const python = join(dataDir(), "python", "bin", "python");
  await new Promise<void>((resolve, reject) => {
    const child = spawn(python, ["scripts/label-sounds.py", input, join(dataDir(), "cache", "sound-heard.json")], {
      stdio: "inherit",
      env: { ...process.env, HF_HOME: join(dataDir(), "models", "hf") },
    });
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`labeller exited ${code}`))));
  });
  process.exit(0);
}
void main();
