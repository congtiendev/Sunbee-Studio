// Run: npx tsx --test server/modules/voiceover/delivery-rules.test.ts
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";

// A scratch data dir under data/scratch: never the real data/, nothing on C:.
mkdirSync(join(process.cwd(), "data", "scratch"), { recursive: true });
const dir = mkdtempSync(join(process.cwd(), "data", "scratch", "delivery-rules-"));
process.env.SUNBEE_DATA_DIR = dir;
const { deliveryRules } = await import("./narration.js");
const { editSkillRules } = await import("../script/edit-skill-rules.js");
after(() => rmSync(dir, { recursive: true, force: true }));

void test("a code video's reading is planned with the code video's own numbers, not the image video's", () => {
  const code = deliveryRules("code") ?? "";
  assert.match(code, /Số riêng của video code/);
  assert.doesNotMatch(code, /Số riêng của video ảnh/);
  assert.equal(deliveryRules(undefined), editSkillRules("voice"), "a video from before formats reads what image videos read");
});
