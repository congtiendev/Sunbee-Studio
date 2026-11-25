// What the picture check found in the pictures picked now (the same list step 2's "Kiểm ảnh với mô tả" shows).
// Read only by default; --run asks the AI first (like the dialog's "Kiểm" button: only new picks are looked at).
//
//   npx tsx scripts/picture-check.ts --video <id> [--run] [--scenes 1-5] [--apply-roster "Name"]…
import { applyRosterLook, checkPictures, storedPictureChecks } from "../server/modules/assets/picture-check.js";
import { getDb } from "../server/services/db/client.js";
import { getUserById } from "../server/services/db/users-repo.js";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const videoId = arg("video");
if (!videoId) throw new Error("usage: picture-check.ts --video <id> [--run] [--scenes a-b]");
const range = /^(\d+)-(\d+)$/.exec(arg("scenes") ?? "");
const scenes = range ? { fromScene: Number(range[1]), toScene: Number(range[2]) } : {};
const owner = (getDb().prepare("SELECT user_id FROM videos WHERE id = ?").get(videoId) as { user_id: string } | undefined)?.user_id;
const user = owner ? getUserById(owner) : null;
if (!user) throw new Error("video or its owner not found");
// --apply-roster "Bố Linh" (repeatable): the dialog's "Sửa bảng theo ảnh" — the roster takes the look the pictures draw.
for (let i = 0; i < process.argv.length; i++)
  if (process.argv[i] === "--apply-roster" && process.argv[i + 1]) {
    applyRosterLook(user, videoId, process.argv[i + 1]!);
    console.log(`roster: ${process.argv[i + 1]} ← the pictures' look`);
  }
const result = process.argv.includes("--run")
  ? await checkPictures(user, videoId, scenes, (label) => console.log(`… ${label}`))
  : storedPictureChecks(user, videoId, scenes);
console.log(`${result.items.length} wrong · ${result.okCount} right · ${result.unchecked} not checked${result.calls !== undefined ? ` · ${result.calls} AI calls` : ""}`);
for (const item of result.items) {
  console.log(`\ns${item.sceneIndex}/${item.shotOrder ?? "-"} ${item.assetId.slice(0, 8)} — ${item.description.slice(0, 90)}`);
  for (const p of item.problems) console.log(`   ✗ ${p}`);
  if (item.seen) console.log(`   AI thấy: ${item.seen.slice(0, 300)}`);
}
for (const look of result.looks)
  console.log(
    `\nDáng vẻ ${look.name}: ${look.reference}` +
      (look.rosterNote ? `\n   ≠ bảng nhân vật: ${look.rosterNote}` : "") +
      (look.rosterLook ? `\n   → bảng mới: ${look.rosterLook}` : "") +
      (look.referenceUrl ? `\n   ảnh mẫu: ${look.referenceUrl}` : ""),
  );
