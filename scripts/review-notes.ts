// The AI review's picture notes of a video (what it said only a new picture can fix), and deleting the wrong ones —
// the same functions as step 3's "Xoá ghi chú" button.
//
//   npx tsx scripts/review-notes.ts --video <id>                    list (only reads)
//   npx tsx scripts/review-notes.ts --video <id> --dismiss <noteId> delete one note
import { currentReview, dismissPictureNotes } from "../server/modules/edit-plan/review/review-loop.js";
import { getDb } from "../server/services/db/client.js";
import { getUserById } from "../server/services/db/users-repo.js";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const videoId = arg("video");
if (!videoId) throw new Error("usage: review-notes.ts --video <id> [--dismiss <noteId>]");
const owner = (getDb().prepare("SELECT user_id FROM videos WHERE id = ?").get(videoId) as { user_id: string } | undefined)?.user_id;
const user = owner ? getUserById(owner) : null;
if (!user) throw new Error("video or its owner not found");

const dismiss = arg("dismiss");
if (dismiss) console.log(`deleted ${await dismissPictureNotes(videoId, [dismiss])} note(s)`);
const { pictures } = await currentReview(user, videoId);
console.log(`picture notes still about the pictures picked (${pictures.length}):`);
for (const n of pictures)
  console.log(`  ${n.id}  s${n.sceneIndex}/${n.shotOrder}${n.redo ? " redo" : ""} :: ${n.problem.replace(/\s+/g, " ").slice(0, 90)}`);
