// Looks at a draft of a paper scene before it is submitted to the queue (what the submit tool does for you at the end).
//
//   npx tsx scripts/paper-preview.ts <scene.js> --video <videoId> --scene <n>      (--scene -1 = the material test card)
//
// Runs the program in the app's own headless Chrome beside the scene's data.js and product photos, prints what is wrong
// (errors, camera path, cards cutting, two runs unlike) and writes one frame per shot and the 2 fps sheet to
// data/cache/paper-film/<video>/scene<n>/preview/: look at both pictures with the Read tool. Scratch data: set SUNBEE_DATA_DIR.
import { readFileSync } from "node:fs";
import "../server/load-env.js";
import { loadPlan } from "../server/modules/code-video/paper/film.js";
import { sceneDir } from "../server/modules/code-video/paper/kit.js";
import { previewScene, TEST_CARD_SCENE, testCardDir, textFaults } from "../server/modules/code-video/paper/scene-preview.js";

const flag = (name: string) => {
  const at = process.argv.indexOf(name);
  return at >= 0 ? process.argv[at + 1] : undefined;
};
const file = process.argv[2];
const video = flag("--video");
const scene = Number(flag("--scene"));
if (!file || file.startsWith("--") || !video || !Number.isInteger(scene) || scene < 0) {
  console.log("Dùng: npx tsx scripts/paper-preview.ts <file mã cảnh> --video <id video> --scene <số cảnh | -1 = tấm bìa thử>");
  process.exit(1);
}

const plan = await loadPlan(video);
const size = /\((\d+)x(\d+)\)/.exec(plan?.frame ?? "");
const frame = size ? { width: Number(size[1]), height: Number(size[2]) } : { width: 1920, height: 1080 };
const code = readFileSync(file, "utf8");
const seen = await previewScene(video, scene === TEST_CARD_SCENE ? testCardDir(video) : sceneDir(video, scene), frame, code, scene === TEST_CARD_SCENE);

if (seen.errors.length) {
  console.log(`MÃ KHÔNG CHẠY:\n- ${seen.errors.slice(0, 5).join("\n- ")}`);
} else {
  const faults = [...textFaults(code, scene === TEST_CARD_SCENE), ...seen.faults];
  console.log(faults.length ? `LỖI:\n- ${faults.join("\n- ")}` : "Chạy sạch: không lỗi máy quay, không mảnh xuyên nhau, hai lần chạy giống nhau.");
  console.log(`Xem ảnh (Read): ${seen.files.shots}${seen.sheetImage ? `\n và ${seen.files.sheet}` : ""}`);
}
process.exit(0);
