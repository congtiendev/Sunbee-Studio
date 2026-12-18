// Run: npx tsx --test server/modules/script/skill-coverage.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { CODE_ONLY_KINDS, sectionsOf, SKILLS_DIR, WANTED, FORMAT, FORMAT_SKILL, type RulesKind } from "./edit-skill-rules.js";

/**
 * No step of making a video works without its skill by oversight (15/12/2026: the film of a code video, the export
 * review, the picture check and the Threads choices read none, and nothing said so). A new AI task fails here until it
 * is listed with the rules it reads, or the reason it needs none; a rule section no step reads fails too.
 */

/** Every AI task: the rule kinds it reads, or why it reads none. */
const TASKS: Record<string, RulesKind[] | string> = {
  "script.analyze": ["breakdown"],
  "script.planShots": ["shots", "faces"],
  "script.planReuse": ["reuse"],
  "script.planEdit": ["plan"],
  "asset.imagePrompt": ["prompt", "thumbnail"],
  "asset.checkPictures": ["pictures"],
  "voiceover.planDelivery": ["voice"],
  "editPlan.placeLayers": ["layout"],
  "editPlan.composeShot": ["layout"],
  "editPlan.pickFiller": ["layout"],
  "editPlan.textMotion": ["text"],
  "editPlan.pickFonts": ["text"],
  "editPlan.pickSounds": ["sound"],
  "editPlan.pickMusicCues": ["music"],
  "editPlan.pickAmbience": ["ambience"],
  "editPlan.reviewVideo": ["review"],
  "editPlan.reviewExport": ["review"],
  "threadsVideo.speechText": ["voice"],
  "threadsVideo.pickMemes": ["threads"],
  "threadsVideo.pickAnswers": ["threads"],
  "threadsVideo.chooseStyle": ["threads"],

  // Writing the script: follows the video's own script skill (`buildContext`), which holds the voice and the structure.
  "script.fromIdea": "kịch bản theo skill kịch bản của video (buildContext)",
  "script.fromTemplate": "kịch bản theo skill kịch bản của video (buildContext)",
  "script.fromDocument": "kịch bản theo skill kịch bản của video (buildContext)",
  "script.package": "tiêu đề, ảnh bìa: luật cứng ở shared/packaging.ts",
  "script.caption": "caption + hashtag đăng bài: luật cứng ở shared/caption.ts",
  // Reading what is there, not deciding how the video is made.
  "script.cleanCaptions": "làm sạch phụ đề nguồn",
  "script.describeCharacters": "tả nhân vật từ nguồn",
  "script.describeFrames": "tả khung hình nguồn",
  "script.extractCharacters": "trích nhân vật từ kịch bản",
  "script.extractNarration": "trích lời đọc",
  "script.verifyTranscript": "so lời chép với tiếng",
  "script.pickSettingDetails": "chọn chi tiết từ tài liệu bối cảnh của video",
  "script.planAmbience": "tìm vật chuyển động trong ảnh nền; luật trong prompt",
  "asset.checkBackgroundPhoto": "kiểm ảnh thật đạt/không; luật trong prompt",
  "asset.checkLooks": "chỉ so dáng vẻ một nhân vật giữa các ảnh",
  "asset.findImages": "tìm ảnh thật",
  "asset.readThumbnail": "đo ảnh cảnh mẫu",
  "asset.searchQuery": "viết từ khoá tìm ảnh",
  "asset.productPhotoPlan": "đếm ảnh sản phẩm các cảnh đòi hỏi; luật trong prompt",
  "asset.webResearch": "tra cứu",
  // A paper film reads the whole skill `papercraft` itself (code-video/paper/kit.ts), above the house rules.
  "codeVideo.paperPlan": "skill papercraft, đọc trực tiếp",
  "codeVideo.paperScene": "skill papercraft, đọc trực tiếp",
  "codeVideo.paperReview": "skill papercraft, đọc trực tiếp",
  // "Giấy pop-up v2": the published skill alone (papercraft-v2), no house rules.
  "codeVideo.paperV2Plan": "skill papercraft-v2, đọc trực tiếp, không luật nhà",
  "codeVideo.paperV2Scene": "skill papercraft-v2, đọc trực tiếp, không luật nhà",
  "codeVideo.paperV2Review": "skill papercraft-v2, đọc trực tiếp, không luật nhà",
  "codeVideo.cartoonPlan": "liệt kê nền/đồ vật/nhân vật theo luật trong prompt (không có skill)",
  "codeVideo.cartoonScene": "GUIDE.md của bộ vẽ Hoạt hình (cartoon/kit), đưa nguyên văn vào lời nhắc",
  "codeVideo.cartoonReview": "soát khung hình theo luật trong prompt",
  "editPlan.learnStyle": "học phong cách từ video mẫu",
  "editPlan.tagElements": "gắn nhãn hình",
  "editPlan.placeAmbient": "đo chỗ của vật động trên ảnh nền",
  "imageTools.boxParts": "công cụ sửa ảnh",
  "imageTools.findDuplicates": "công cụ sửa ảnh",
  "imageTools.verifyFix": "công cụ sửa ảnh",
  "capcutTemplates.publishInfo": "thông tin đăng mẫu",
  "threadsVideo.caption": "caption đăng bài, không dựng video",
  "threadsVideo.classify": "xếp chủ đề bài",
  "threadsVideo.rateVideo": "chấm bài trước khi làm video",
  "training.digest": "tạo ra skill",
  "training.editingStyle": "tạo ra skill",
  "training.graphicsStyle": "tạo ra skill",
  "training.promptLesson": "tạo ra skill",
  "training.skill": "tạo ra skill",
};

/** Third-party skills a feature reads whole, file by file, instead of by numbered rule sections. */
const READ_WHOLE = new Set(["papercraft", "papercraft-v2"]); // the paper film: code-video/paper/kit.ts

/** Rule sections no AI step is handed, and who holds them instead. */
const ELSEWHERE: Record<string, string> = {
  "image-assets 0": "danh sách nhân vật: mã ghép đầu prompt",
  "image-assets 1": "thứ tự các bước: mã",
  "image-assets 2": "script/schema.ts (DIRECTOR_RULE, ASSET_LAYER_RULE); bước lên shot đã đầy giới hạn đọc",
  "image-assets 4": "gói ChatGPT: mã gom item",
  "image-assets 6": "công tắc ảnh thật: mã",
  ...Object.fromEntries(["1", "2", "3", "4", "5", "6", "11"].map((n) => [`code-video ${n}`, "phim code dựng ngoài app (data/scratch/code-trial); app kiểm âm của phim (code-film/checks.ts)"])),
  ...Object.fromEntries(["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((n) => [`capcut-templates ${n}`, "luật cho người viết module mẫu CapCut"])),
};

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return sourceFiles(path);
    return path.endsWith(".ts") && !path.endsWith(".test.ts") ? [path] : [];
  });
}

const server = join(import.meta.dirname, "..", "..");
const sources = sourceFiles(server).map((path) => ({ path: relative(server, path), text: readFileSync(path, "utf8") }));
// A task factory may pick its key by a condition (`key: v2 ? "a" : "b"`): every key named on the line counts.
const tasks = sources.flatMap((s) =>
  [...s.text.matchAll(/defineTask[\s\S]{0,200}?\bkey:([^\n]+)/g)].flatMap((m) => [...m[1]!.matchAll(/"([\w.-]+)"/g)].map((k) => ({ key: k[1]!, file: s }))),
);

void test("every AI task says which rules it reads, or why none", () => {
  assert.ok(tasks.length > 40, "không quét được các tác vụ AI");
  assert.deepEqual(tasks.map((t) => t.key).filter((k) => !(k in TASKS)), [], "tác vụ mới chưa khai: đọc luật nào (WANTED) hay vì sao không cần");
  assert.deepEqual(Object.keys(TASKS).filter((k) => !tasks.some((t) => t.key === k)), [], "bảng còn tác vụ đã bỏ");
});

void test("a task listed with rules is really handed them", () => {
  for (const [key, reads] of Object.entries(TASKS)) {
    if (typeof reads === "string") continue;
    const task = tasks.find((t) => t.key === key)!;
    assert.match(task.file.text, /skillRules|skillBlock\(|editSkillRules\(|rulesFor\(/, `${key}: tác vụ không nhận luật`);
  }
  // Each kind is loaded somewhere, for a task to receive it.
  const code = sources.filter((s) => !s.path.endsWith("edit-skill-rules.ts")).map((s) => s.text).join("\n");
  const unloaded = [...new Set(Object.values(TASKS).flatMap((v) => (typeof v === "string" ? [] : v)))].filter(
    // (`editSkillRules()` with no kind is the edit plan.)
    (kind) => !new RegExp(`(?:editSkillRules|skillBlock|rulesFor)\\(\\s*"${kind}"`).test(code) && !(kind === "plan" && /editSkillRules\(\)/.test(code)),
  );
  assert.deepEqual(unloaded, [], "nhóm luật không nơi nào nạp");
});

void test("every rule section reaches a step, or says who holds it", { skip: !existsSync(SKILLS_DIR()) }, () => {
  const listed = new Set(Object.values(TASKS).flatMap((v) => (typeof v === "string" ? [] : v)));
  const read = new Set<string>();
  for (const [kind, wants] of Object.entries(WANTED) as [RulesKind, (typeof WANTED)[RulesKind]][]) {
    // A code video's own steps left the app: their rules are held in ELSEWHERE until a step reads them again.
    if (!listed.has(kind) || CODE_ONLY_KINDS.has(kind)) continue;
    for (const w of wants) {
      const numbers = /\(\?:([\d|]+)\)/.exec(w.heading.source)![1]!.split("|");
      for (const n of numbers) read.add(`${w.skill === FORMAT ? FORMAT_SKILL.image! : w.skill} ${n}`);
    }
  }
  // A genre skill (`genre-<genre>/`: SKILL.md + script.md + edit.md) is synced into the skill library and read whole by buildContext.
  const unread = readdirSync(SKILLS_DIR()).filter((skill) => !READ_WHOLE.has(skill) && !skill.startsWith("genre-")).flatMap((skill) => {
    const file = join(SKILLS_DIR(), skill, "rules.md");
    if (!existsSync(file)) return [`${skill}: không có rules.md`];
    return sectionsOf(readFileSync(file, "utf8"))
      .map((s) => `${skill} ${/^## (\d+)\./.exec(s.heading)?.[1] ?? s.heading}`)
      .filter((id) => !read.has(id) && !(id in ELSEWHERE));
  });
  assert.deepEqual(unread, [], "mục luật không bước nào đọc: thêm vào WANTED hoặc ghi vào ELSEWHERE ai thi hành nó");
});
