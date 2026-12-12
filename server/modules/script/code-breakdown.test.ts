// Step 1's scene breakdown of a code video is asked with the code scene rule (one place per scene) and answers each
// scene's `place`; an image video's request is as it was. Runs the app's own analysis through the AI queue, answered
// here. Run: npx tsx --test server/modules/script/code-breakdown.test.ts
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";

mkdirSync(join(process.cwd(), "data", "scratch"), { recursive: true });
const dir = mkdtempSync(join(process.cwd(), "data", "scratch", "code-breakdown-"));
process.env.SUNBEE_DATA_DIR = dir;
delete process.env.SUNBEE_AI_OFFLINE;
const { createUser } = await import("../../services/db/users-repo.js");
const { createProject } = await import("../../services/db/projects-repo.js");
const { createCategory } = await import("../../services/db/categories-repo.js");
const { createVideo } = await import("../../services/db/videos-repo.js");
const { setSettings } = await import("../../settings-store.js");
const { claimNext, completeRow } = await import("../../services/ai/queue-repo.js");
const { analyzeScriptForUser } = await import("./service.js");
after(() => {
  // The database stays open until the process ends: a locked file is left for data/scratch's clean-up.
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    /* EBUSY on Windows */
  }
});

const user = createUser("code-breakdown@test.local", "T", "password-123");
setSettings(user.id, { aiSource: "desktop" });
const category = createCategory(user.id, createProject(user.id, "P").id, "C");

const SCRIPT = "Sáng thứ hai, bạn ngồi ở quán cà phê đầu hẻm. Chiều, bạn quay lại quán cà phê đầu hẻm, gọi thêm một ly.";
const scene = (index: number, extra: Record<string, unknown>) => ({
  index,
  content: "Bạn ngồi uống cà phê.",
  narration: index === 1 ? "Sáng thứ hai, bạn ngồi ở quán cà phê đầu hẻm." : "Chiều, bạn quay lại quán cà phê đầu hẻm, gọi thêm một ly.",
  visualDescription: "Quán cà phê nhỏ đầu hẻm, bàn nhựa thấp, bạn ngồi một mình.",
  estimatedDurationSec: 4,
  narrativeRole: "hook",
  shotSize: "medium",
  cameraMovement: "zoom",
  heroMoment: false,
  music: { use: false, mood: "", reason: "" },
  characters: [{ name: "Bạn", action: "ngồi uống cà phê" }],
  ...extra,
});

/** Runs step 1's analysis of a video of `format`, answers its two queued requests, and gives what the breakdown was asked with. */
async function analyzed(format: "code" | "image") {
  const video = createVideo(user.id, category.id, format, { videoFormat: format, ...(format === "code" ? { codeStyle: "cartoon" } : {}) });
  const running = analyzeScriptForUser(user, { scriptText: SCRIPT, sourceType: "import", videoId: video.id });
  const next = async () => {
    for (let i = 0; i < 200; i++) {
      const row = claimNext(user.id);
      if (row) return row;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error("no request queued");
  };
  const roster = await next();
  completeRow(roster.id, user.id, JSON.stringify({ characters: [{ name: "Bạn", appearance: "Nam, trẻ, áo sơ mi xanh." }], objects: [] }));
  const breakdown = await next();
  const place = format === "code" ? { place: "quán cà phê đầu hẻm", time: "morning", shotSize: undefined, cameraMovement: undefined } : {};
  completeRow(
    breakdown.id,
    user.id,
    JSON.stringify({ scenes: [scene(1, place), scene(2, place)], resources: { shotCount: 2, voiceover: "", music: "", images: [], notes: "" }, style: { genre: "", styleTags: [], toneDescription: "" } }),
  );
  return { request: breakdown.request, result: await running };
}

type Schema = { properties: { scenes: { items: { properties: Record<string, unknown>; required: string[] } } } };

void test("a code video's breakdown is asked for one place per scene, and each scene keeps its place", async () => {
  const { request, result } = await analyzed("code");
  assert.match(request.system ?? "", /MỘT NƠI/);
  const items = (request.schema as Schema).properties.scenes.items;
  assert.ok("place" in items.properties, "the answer names each scene's place");
  assert.ok(items.required.includes("place"));
  assert.deepEqual(
    result.scenes.map((s) => s.place),
    ["quán cà phê đầu hẻm", "quán cà phê đầu hẻm"],
  );
  assert.deepEqual(
    result.scenes.map((s) => s.time),
    ["morning", "morning"],
  );
});

void test("a code video's breakdown asks for no shot size, camera move or framing: those belong to the storyboard and the painter", async () => {
  const { request } = await analyzed("code");
  const system = request.system ?? "";
  assert.doesNotMatch(system, /shotSize|cameraMovement|PHÂN SHOT|shot-design|bố cục khung hình/);
  assert.match(system, /Every scene needs a turn you can see with the sound off/);
});

void test("an image video's breakdown is asked as before: no place rule, no place field", async () => {
  const { request } = await analyzed("image");
  assert.doesNotMatch(request.system ?? "", /MỘT NƠI/);
  assert.ok(!("place" in (request.schema as Schema).properties.scenes.items.properties));
});
