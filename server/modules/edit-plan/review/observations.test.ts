// Run: npx tsx --test server/modules/edit-plan/review/observations.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { observedProblems, type ReviewObservation } from "./observations.js";

const person = (
  who: string,
  pose: "sitting" | "standing" | "lying" | "other",
  restsOn: ReviewObservation["people"][number]["restsOn"],
  hiddenByOther = false,
) => ({ who, pose, restsOn, hiddenByOther });

void test("a person sitting on the table (the V4 night scene) is an error whatever the verdict was", () => {
  const found = observedProblems([
    { shot: "s10/1", people: [person("Mẹ Linh", "sitting", "table-or-shelf")] },
  ]);
  assert.equal(found.length, 1);
  assert.equal(found[0]!.shot, "s10/1");
  assert.match(found[0]!.problem, /Mẹ Linh ngồi nhưng .*TRÊN mặt bàn/);
});

void test("sitting on the backrest, hanging in the air and being hidden by someone are errors", () => {
  const found = observedProblems([
    {
      shot: "s6/1",
      people: [
        person("Linh", "sitting", "backrest-or-armrest"),
        person("Tùng", "standing", "air"),
        person("Mẹ", "sitting", "seat", true),
      ],
    },
  ]);
  assert.deepEqual(
    found.map((f) => f.problem.split(" ")[0]),
    ["Linh", "Tùng", "Mẹ"],
  );
});

void test("people on a seat or the floor, cut off by the frame, or lying are fine", () => {
  assert.deepEqual(
    observedProblems([
      {
        shot: "s7/1",
        people: [
          person("Bố", "sitting", "seat"),
          person("Tùng", "standing", "floor"),
          person("Linh", "sitting", "not-visible"),
          person("Bé", "lying", "table-or-shelf"),
        ],
      },
    ]),
    [],
  );
});

void test("an empty or missing list of people is fine", () => {
  assert.deepEqual(
    observedProblems([
      { shot: "s8/1", people: [] },
      { shot: "s9/1" } as unknown as ReviewObservation,
    ]),
    [],
  );
  assert.deepEqual(observedProblems([]), []);
});
