// Sets a machine up for the image tools: the Python packages and the two models (LaMa, SAM vit_b — both Apache 2.0),
// downloaded once into the models folder and checked against their published checksums.
//
//   npx tsx scripts/setup-image-tools.ts
//
// Everything goes in data/ of the app's folder (one place, git-ignored): the Python environment in data/python, the
// models in data/models (SUNBEE_MODELS_DIR overrides).
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createWriteStream, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const folder = process.env.SUNBEE_MODELS_DIR ?? join(process.cwd(), "data", "models");
const MODELS = [
  {
    file: "big-lama.pt",
    url: "https://github.com/Sanster/models/releases/download/add_big_lama/big-lama.pt",
    md5: "e3aa4aaa15225a33ec84f9f4bc47e500",
  },
  {
    file: "sam_vit_b_01ec64.pth",
    url: "https://dl.fbaipublicfiles.com/segment_anything/sam_vit_b_01ec64.pth",
    md5: "01ec64d29a2fca3f0661936605ae66f8",
  },
];

// Sunbee's own Python environment in data/python, so its packages (torch, ~1 GB) stay out of the user's profile.
const venv = join(process.cwd(), "data", "python");
const venvPython = join(venv, process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
if (!existsSync(venvPython)) {
  console.log("Python environment…");
  const made = spawnSync(process.platform === "win32" ? "python" : "python3", ["-m", "venv", venv], { stdio: "inherit" });
  if (made.status !== 0) throw new Error("could not make data/python (is Python 3 installed?)");
}
const python = process.env.SUNBEE_PYTHON ?? venvPython;
console.log("Python packages…");
const pip = spawnSync(
  python,
  ["-m", "pip", "install", "opencv-python-headless", "numpy", "segment-anything", "torch", "torchvision",
   "--extra-index-url", "https://download.pytorch.org/whl/cpu"],
  { stdio: "inherit" },
);
if (pip.status !== 0) throw new Error("pip install failed");

mkdirSync(folder, { recursive: true });
const md5 = (path: string) => createHash("md5").update(readFileSync(path)).digest("hex");
for (const model of MODELS) {
  const path = join(folder, model.file);
  if (!existsSync(path) || md5(path) !== model.md5) {
    console.log(`Downloading ${model.file}…`);
    const response = await fetch(model.url);
    if (!response.ok || !response.body) throw new Error(`download failed: ${model.url} (${response.status})`);
    await pipeline(Readable.fromWeb(response.body as never), createWriteStream(path));
  }
  if (md5(path) !== model.md5) throw new Error(`${model.file}: checksum does not match`);
  console.log(`${model.file} ok`);
}
console.log(`Image tools ready (models in ${folder}).`);
