import { missingRosterNames } from "../../../shared/roster.js";
import type { RecurringCharacter, ScriptAnalysisRecord, User } from "../../../shared/types.js";
import { MissingApiKeyError, hasProviderKey, runTask, taskContextFor } from "../../services/ai/task.js";
import { getScriptAnalysisById, setCharacterRoster } from "./repo.js";
import { describeCharactersTask } from "./tasks/describe-characters.js";

type Caller = Pick<User, "id" | "role">;

/** At most this many actions of a character are shown to the writer (enough to see who they are). */
const ACTIONS_SHOWN = 3;

const keyOf = (name: string) => name.normalize("NFC").trim().toLowerCase();

/**
 * Gives a look to every character the version's scenes use in 2+ scenes that its roster has no entry for (the
 * roster pass keeps only the people present throughout). Existing entries — and their reference images — are
 * untouched; the new ones are added after them. Saved in place. Returns the version.
 */
export async function completeRosterForVersion(caller: Caller, versionId: string): Promise<ScriptAnalysisRecord> {
  const admin = caller.role === "admin";
  const version = getScriptAnalysisById(caller.id, admin, versionId);
  if (!version || version.kind !== "analyzed") throw new Error("Không tìm thấy bản phân cảnh này.");
  const roster = version.characterRoster ?? [];
  const missing = missingRosterNames(version.scenes, roster);
  if (missing.length === 0) return version;
  const ctx = taskContextFor(caller.id);
  if (!hasProviderKey(ctx, "claude")) throw new MissingApiKeyError("claude");

  const actionsOf = (name: string) => [
    ...new Set(
      version.scenes
        .flatMap((s) => (s.characters ?? []).filter((c) => keyOf(c.name) === keyOf(name)).map((c) => c.action?.trim() ?? ""))
        .filter(Boolean),
    ),
  ].slice(0, ACTIONS_SHOWN);

  const result = await runTask(
    describeCharactersTask,
    {
      scriptText: version.scriptText,
      needed: missing.map((m) => ({ name: m.name, scenes: m.scenes, actions: actionsOf(m.name) })),
      existing: roster.map((c) => ({ name: c.name, appearance: c.appearance })),
      provider: "claude",
    },
    ctx,
  );
  const wanted = new Map(missing.map((m) => [keyOf(m.name), m.name]));
  const added: RecurringCharacter[] = [];
  for (const c of result.characters) {
    const name = wanted.get(keyOf(c.name));
    if (name && c.appearance.trim() && !added.some((a) => keyOf(a.name) === keyOf(name))) added.push({ name, appearance: c.appearance.trim() });
  }
  if (added.length === 0) return version;
  return setCharacterRoster(caller.id, admin, version.id, [...roster, ...added]) ?? version;
}
