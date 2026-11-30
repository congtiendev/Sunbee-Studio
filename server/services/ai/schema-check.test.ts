import assert from "node:assert/strict";
import { test } from "node:test";
import { checkAgainstSchema, extractJson } from "./schema-check.js";

const schema = {
  type: "object",
  required: ["scenes"],
  properties: {
    scenes: {
      type: "array",
      items: {
        type: "object",
        required: ["index", "role"],
        properties: { index: { type: "integer" }, role: { type: "string", enum: ["hook", "body"] } },
      },
    },
  },
};

test("an answer that fits the schema passes", () => {
  assert.equal(checkAgainstSchema({ scenes: [{ index: 1, role: "hook" }] }, schema), null);
});

test("the first problem is named with its path", () => {
  assert.match(checkAgainstSchema({}, schema) ?? "", /thiếu trường "scenes"/);
  assert.match(checkAgainstSchema({ scenes: [{ index: 1.5, role: "hook" }] }, schema) ?? "", /\$\.scenes\[0\]\.index/);
  assert.match(checkAgainstSchema({ scenes: [{ index: 1, role: "tail" }] }, schema) ?? "", /một trong/);
});

test("JSON is found inside a fence or a sentence", () => {
  assert.deepEqual(extractJson('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(extractJson('Đây là kết quả: {"a":[1,2]} xong.'), { a: [1, 2] });
  assert.throws(() => extractJson("không có gì"));
});
