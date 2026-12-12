// Run: npx tsx --test server/services/db/videos-code-style.test.ts
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";

// A scratch data dir under data/scratch: never the real data/, nothing on C:.
mkdirSync(join(process.cwd(), "data", "scratch"), { recursive: true });
const dir = mkdtempSync(join(process.cwd(), "data", "scratch", "videos-code-style-"));
process.env.SUNBEE_DATA_DIR = dir;
const { getDb } = await import("./client.js");
const { createUser } = await import("./users-repo.js");
const { createProject } = await import("./projects-repo.js");
const { createCategory } = await import("./categories-repo.js");
const { createVideo, getVideo, updateVideoPipeline } = await import("./videos-repo.js");

after(() => {
  getDb().close();
  rmSync(dir, { recursive: true, force: true });
});

const user = createUser("code-style@test.local", "T", "password-123");
const category = createCategory(user.id, createProject(user.id, "P").id, "C");

void test("a code video keeps its style; without one it is the default", () => {
  const plain = createVideo(user.id, category.id, "a", { videoFormat: "code" });
  assert.equal(getVideo(user.id, false, plain.id)?.codeStyle, "cartoon");
  const picked = createVideo(user.id, category.id, "b", { videoFormat: "code", codeStyle: "cartoon" });
  assert.equal(getVideo(user.id, false, picked.id)?.codeStyle, "cartoon");
  updateVideoPipeline(picked.id, { codeStyle: "watercolor" });
  assert.equal(getVideo(user.id, false, picked.id)?.codeStyle, "watercolor");
});

void test("an image video has no style, even when one is given; an unknown stored style reads as the default", () => {
  const image = createVideo(user.id, category.id, "c", { videoFormat: "image", codeStyle: "cartoon" });
  assert.equal(getVideo(user.id, false, image.id)?.codeStyle, null);
  const code = createVideo(user.id, category.id, "d", { videoFormat: "code" });
  getDb().prepare("UPDATE videos SET code_style = 'gone' WHERE id = ?").run(code.id);
  assert.equal(getVideo(user.id, false, code.id)?.codeStyle, "cartoon");
});
