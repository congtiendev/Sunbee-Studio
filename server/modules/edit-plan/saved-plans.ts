import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { EditPlanResponse } from "../../../shared/edit-plan.js";
import { dataDir } from "../../env.js";
import type { BuildKeys } from "./build-inputs.js";

/**
 * The plan last built for each video, so step 3 opens on it at once instead of building (a minute or more when
 * the AI has new scenes to look at). Building happens only when the person asks; each build replaces the saved
 * one. Derived data, kept in the cache folder: losing it only means the next visit asks for a build.
 */

const fileOf = (videoId: string) => join(dataDir(), "cache", "edit-plans", `${videoId.replace(/[^\w-]/g, "")}.json`);

/** A saved plan and the fingerprint of what it was built from (`planInputsKey`): a different one now means it's out of date. */
export interface SavedPlan {
  plan: EditPlanResponse;
  inputsKey: string;
  /** What each scene and the shared settings were built from (older saves have none: every scene counts as to build). */
  keys?: BuildKeys;
  /** The fingerprint of the build that was last written to a CapCut draft: equal to `inputsKey` means this build is already in CapCut. */
  exportedKey?: string;
}

export async function savePlan(videoId: string, saved: SavedPlan): Promise<void> {
  const file = fileOf(videoId);
  await mkdir(dirname(file), { recursive: true });
  // Written beside, then swapped in: a page opening mid-write never reads half a plan.
  await writeFile(`${file}.tmp`, JSON.stringify(saved));
  await rename(`${file}.tmp`, file);
}

export async function loadSavedPlan(videoId: string): Promise<SavedPlan | null> {
  try {
    const saved = JSON.parse(await readFile(fileOf(videoId), "utf8")) as Partial<SavedPlan>;
    return saved.plan && saved.inputsKey ? (saved as SavedPlan) : null;
  } catch {
    return null;
  }
}
