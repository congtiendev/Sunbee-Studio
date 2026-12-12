import assert from "node:assert/strict";
import { test } from "node:test";
import { pickGenreSkill, resolveSkillId } from "./skill-resolution.js";
import type { StyleTemplate } from "./types.js";

const skill = (id: string, extra: Partial<StyleTemplate> = {}) =>
  ({
    id,
    type: "script",
    createdAt: "2026-01-01",
    updatedAt: "2026-01-01",
    ...extra,
  }) as StyleTemplate;

void test("no genre on the video: no genre skill", () => {
  const skills = [skill("a", { videoGenre: "comedy" })];
  assert.equal(pickGenreSkill(skills, "script", "image", undefined), null);
  assert.equal(pickGenreSkill(skills, "script", "image", null), null);
});

void test("matches type and genre; a skill for the video's format beats one for any format", () => {
  const skills = [
    skill("any", { videoGenre: "comedy", updatedAt: "2026-05-01" }),
    skill("image", {
      videoGenre: "comedy",
      videoFormat: "image",
      updatedAt: "2026-02-01",
    }),
    skill("clip", {
      videoGenre: "comedy",
      videoFormat: "clip",
      updatedAt: "2026-06-01",
    }),
    skill("edit", { videoGenre: "comedy", type: "editing" }),
    skill("vlog", { videoGenre: "vlog" }),
  ];
  assert.equal(
    pickGenreSkill(skills, "script", "image", "comedy")?.id,
    "image",
  );
  assert.equal(pickGenreSkill(skills, "script", "clip", "comedy")?.id, "clip");
  assert.equal(
    pickGenreSkill(skills, "editing", "image", "comedy")?.id,
    "edit",
  );
  assert.equal(pickGenreSkill(skills, "image", "image", "comedy"), null);
  assert.equal(pickGenreSkill(skills, "script", "image", "documentary"), null);
});

void test("equally fitting: the most recently updated", () => {
  const skills = [
    skill("old", { videoGenre: "ad", updatedAt: "2026-01-02" }),
    skill("new", { videoGenre: "ad", updatedAt: "2026-03-01" }),
  ];
  assert.equal(pickGenreSkill(skills, "script", "image", "ad")?.id, "new");
});

void test("a skill without a type counts as a script skill", () => {
  const skills = [
    {
      ...skill("x", { videoGenre: "vlog" }),
      type: undefined as unknown as StyleTemplate["type"],
    },
  ];
  assert.equal(pickGenreSkill(skills, "script", "image", "vlog")?.id, "x");
});

void test("an explicit pick always wins; '' means none, never the genre skill", () => {
  const genre = { id: "genre" };
  assert.equal(resolveSkillId("picked", genre), "picked");
  assert.equal(resolveSkillId("", genre), undefined);
  assert.equal(resolveSkillId(undefined, genre), "genre");
  assert.equal(resolveSkillId(undefined, null), undefined);
});
