// Run: npx tsx --test server/modules/edit-plan/review/issues-repo.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// A scratch data dir: never the real data/.
const dir = mkdtempSync(join(tmpdir(), "sunbee-issues-"));
process.env.SUNBEE_DATA_DIR = dir;
const {
  listIssues,
  resolveByKeys,
  resolveIssues,
  upsertIssue,
  issuesMarkdown,
  isPictureIssue,
  resolvePictureIssuesOfScenes,
  resolveIssuesNotFoundAgain,
} = await import("./issues-repo.js");
const { getDb } = await import("../../../services/db/client.js");

const issue = (key: string, extra: Record<string, unknown> = {}) => ({
  key,
  kind: "fix-ignored" as const,
  sceneIndex: 6,
  shotOrder: 1,
  problem: "AI đặt lại khung nhưng bản dựng không giữ.",
  tried: "AI yêu cầu: trái 75%. Bản dựng đang đặt: trái 39%.",
  rules: ["LAY_PEOPLE_SPREAD"],
  ...extra,
});

void test("a problem found again counts again; resolving and coming back opens it again", () => {
  upsertIssue("u1", "v1", issue("fix-ignored|box|6|1|linh"), 26);
  upsertIssue(
    "u1",
    "v1",
    issue("fix-ignored|box|6|1|linh", { framePath: "d:/x/f.jpg" }),
    26,
  );
  const [first] = listIssues("v1");
  assert.equal(first?.occurrences, 2);
  assert.equal(first?.framePath, "d:/x/f.jpg");
  assert.deepEqual(first?.rules, ["LAY_PEOPLE_SPREAD"]);

  assert.equal(resolveByKeys("v1", ["fix-ignored|box|6|1|linh"]), 1);
  assert.equal(listIssues("v1").length, 0);
  assert.equal(listIssues("v1", true)[0]?.status, "resolved");

  // It came back (the same fix ignored again): open, counted again, the frame kept when the new one has none.
  upsertIssue("u1", "v1", issue("fix-ignored|box|6|1|linh"), 27);
  assert.equal(listIssues("v1")[0]?.status, "open");
  assert.equal(listIssues("v1")[0]?.framePath, "d:/x/f.jpg");
});

void test("only this video's problems are touched by the user's buttons", () => {
  upsertIssue("u1", "v2", issue("k2"), 26);
  const [mine] = listIssues("v2");
  assert.equal(resolveIssues("v1", [mine!.id], true), 0);
  assert.equal(resolveIssues("v2", [mine!.id], true), 1);
  assert.equal(resolveIssues("v2", [mine!.id], false), 1);
  assert.equal(listIssues("v2")[0]?.status, "open");
});

void test("the report names where, what was tried, the rules and the frame", () => {
  const md = issuesMarkdown("v1", listIssues("v1"));
  assert.match(md, /Cảnh 6 · shot 1/);
  assert.match(md, /Đã thử: AI yêu cầu/);
  assert.match(md, /LAY_PEOPLE_SPREAD/);
  assert.match(md, /d:\/x\/f\.jpg/);
  assert.match(issuesMarkdown("none", []), /Không có lỗi nào đang mở/);
});

void test("only problems a new picture can put right offer the redo", () => {
  // The box moved twice and the AI still sees it wrong; seen but no fix in the build; seen in the exported video.
  assert.equal(isPictureIssue("persists|box|6|1|linh"), true);
  assert.equal(isPictureIssue("unfixed|s10/1|Mẹ ngồi trên bàn"), true);
  assert.equal(isPictureIssue("export|s6/1|Linh lơ lửng"), true);
  // The builder overrode or could not apply a fix: its rule, not the picture. Sound is never the picture.
  assert.equal(isPictureIssue("fix-ignored|box|6|1|linh"), false);
  assert.equal(isPictureIssue("not-applied|s6/1|sfx.move"), false);
  assert.equal(isPictureIssue("export|audio-silence|30"), false);
  assert.equal(isPictureIssue("export|audio-loudness"), false);
});

void test("planning scenes again closes their open picture problems, not the builder's or other scenes'", () => {
  upsertIssue("u", "v9", issue("persists|box|6|1|linh", { sceneIndex: 6 }), 1);
  upsertIssue(
    "u",
    "v9",
    issue("fix-ignored|box|6|1|tung", { sceneIndex: 6 }),
    1,
  );
  upsertIssue("u", "v9", issue("unfixed|s7/1|x", { sceneIndex: 7 }), 1);
  assert.equal(resolvePictureIssuesOfScenes("v9", [6]), 1);
  assert.deepEqual(
    listIssues("v9")
      .map((i) => i.sceneIndex)
      .sort(),
    [6, 7],
  );
  assert.equal(resolvePictureIssuesOfScenes("v9", []), 0);
});

void test("a problem the review looked at again and did not raise is closed; others stay", () => {
  upsertIssue(
    "u",
    "v10",
    issue("unfixed|s1/2|a", { kind: "unfixed", sceneIndex: 1, shotOrder: 2 }),
    1,
  );
  upsertIssue(
    "u",
    "v10",
    issue("persists|box|3|1|x", {
      kind: "persists",
      sceneIndex: 3,
      shotOrder: 1,
    }),
    1,
  );
  upsertIssue(
    "u",
    "v10",
    issue("unfixed|s5/1|b", { kind: "unfixed", sceneIndex: 5, shotOrder: 1 }),
    1,
  );
  upsertIssue(
    "u",
    "v10",
    issue("fix-ignored|box|1|2|y", { sceneIndex: 1, shotOrder: 2 }),
    1,
  );
  // Looked at s1/2 and s3/1 again; s3/1's problem was raised again; s5/1 was not looked at.
  const closed = resolveIssuesNotFoundAgain(
    "v10",
    new Set(["s1/2", "s3/1"]),
    new Set(["persists|box|3|1|x"]),
  );
  assert.equal(closed, 1);
  assert.deepEqual(
    listIssues("v10")
      .map((i) => `${i.kind}@s${i.sceneIndex}/${i.shotOrder}`)
      .sort(),
    ["fix-ignored@s1/2", "persists@s3/1", "unfixed@s5/1"],
  );
});

void test("cleanup", () => {
  getDb().close();
  rmSync(dir, { recursive: true, force: true });
});
