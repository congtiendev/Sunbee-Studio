import assert from "node:assert/strict";
import { test } from "node:test";
import { ASSET_LAYER_RULE, breakdownSchemaFor, DIRECTOR_RULE, formatRules, SCENE_BREAKDOWN_SCHEMA } from "./schema.js";

void test("a code video's scene rules are cinecode's story step: no image director, no picture layers", () => {
  const rules = formatRules("code");
  assert.ok(!rules.includes(DIRECTOR_RULE.split("\n")[0]!), "the image video's director rule is not read");
  assert.doesNotMatch(rules, /PHÂN SHOT/);
  assert.match(rules, /MỘT NƠI/);
  assert.match(rules, /Every scene needs a turn you can see with the sound off/);
  assert.ok(!rules.includes(ASSET_LAYER_RULE));
});

void test("an image video's scene rules are as before", () => {
  assert.equal(formatRules("image"), DIRECTOR_RULE + "\n" + ASSET_LAYER_RULE);
});

type Items = { properties: Record<string, { enum?: readonly string[] }>; required: string[] };
const itemsOf = (schema: unknown) => (schema as { properties: { scenes: { items: Items } } }).properties.scenes.items;

void test("a code video's scene has a place and a time of day, no shot size or camera move", () => {
  const items = itemsOf(breakdownSchemaFor("code"));
  assert.ok(!("shotSize" in items.properties));
  assert.ok(!("cameraMovement" in items.properties));
  assert.ok(!items.required.includes("shotSize") && !items.required.includes("cameraMovement"));
  assert.ok(items.required.includes("place") && items.required.includes("time"));
  assert.deepEqual(items.properties.time!.enum, ["dawn", "morning", "noon", "afternoon", "golden", "sunset", "twilight", "night"]);
});

void test("an image video's breakdown schema is unchanged", () => {
  assert.equal(breakdownSchemaFor("image"), SCENE_BREAKDOWN_SCHEMA);
  assert.ok("shotSize" in itemsOf(SCENE_BREAKDOWN_SCHEMA).properties);
});
