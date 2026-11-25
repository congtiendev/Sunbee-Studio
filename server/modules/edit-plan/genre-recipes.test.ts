// Each genre's default recipe: complete, in range, and every CapCut effect it names exists in the catalog.
// Run: npx tsx --test server/modules/edit-plan/genre-recipes.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_EDIT_RECIPE, defaultRecipeFor, normalizeEditRecipe } from "../../../shared/edit-recipe.js";
import { VIDEO_GENRES } from "../../../shared/video-format.js";
import { capcutRef } from "../../services/capcut/lookup.js";

void test("every genre has a valid recipe whose CapCut effects exist", () => {
  for (const genre of VIDEO_GENRES) {
    const recipe = defaultRecipeFor(genre);
    assert.deepEqual(recipe, normalizeEditRecipe(recipe), `${genre}: out-of-range or missing fields`);
    for (const key of [recipe.capcut.sceneTransition, recipe.capcut.revealIntro, recipe.capcut.textIntro, recipe.capcut.heroEffect]) {
      if (key) assert.ok(capcutRef(key), `${genre}: CapCut effect "${key}" is not in the catalog`);
    }
  }
});

void test("comedy is the plain default; the others differ where the skill says they do", () => {
  assert.deepEqual(defaultRecipeFor("comedy"), DEFAULT_EDIT_RECIPE);
  assert.deepEqual(defaultRecipeFor(null), DEFAULT_EDIT_RECIPE);
  const doc = defaultRecipeFor("documentary");
  // News/documentary: almost no effects, none that dramatise.
  assert.ok(doc.sfx.maxPerMinute < DEFAULT_EDIT_RECIPE.sfx.maxPerMinute / 2);
  assert.equal(doc.sfx.sceneChange, null);
  assert.equal(doc.sfx.hero, null);
  assert.equal(doc.capcut.sceneTransition, "transition:Dissolve");
  assert.equal(defaultRecipeFor("vlog").capcut.sceneTransition, "transition:Horizontal_Blur");
  // The default itself is never changed by asking for a genre.
  assert.equal(DEFAULT_EDIT_RECIPE.capcut.sceneTransition, "transition:Pull_in");
});
