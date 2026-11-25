import { hasProviderKey, promptOf, runTask, taskContextFor } from "../../services/ai/task.js";
import { logger } from "../../services/logger.js";
import { editSkillRules } from "../script/edit-skill-rules.js";
import { addToItemCache, itemKey, readItemCache } from "./item-cache.js";
import { reviewTextChoice } from "./text-direction-review.js";
import { textMotionTask, type TextMotionChoice, type TextMotionItem } from "./tasks/text-motion.js";
import type { TextDirection } from "./text-motion.js";

type Caller = { id: string; role: string };

/** Bump when what's cached per text changes. */
const DIRECTION_VERSION = 4;
const CACHE_DIR = "text-direction";

/**
 * How each on-screen text of a video moves, chosen by AI for its moment (what
 * it says, what the voice says around it, the scene's part): a map from item
 * id. Cached per text by everything the AI sees for it, so a rebuild asks only
 * about new or changed texts (the scenes already built keep theirs). Empty when there's no key or the AI fails (the builder's defaults apply).
 */
export async function textDirectionFor(
  caller: Caller,
  style: { name: string; summary: string },
  items: TextMotionItem[],
): Promise<{ directions: Map<string, TextDirection>; note: string }> {
  const empty = (note: string) => ({ directions: new Map<string, TextDirection>(), note });
  if (items.length === 0) return empty("");
  const ctx = taskContextFor(caller.id);
  const provider = "claude" as const;
  if (!hasProviderKey(ctx, provider)) return empty("Chưa có API key Claude để AI chọn hiệu ứng chữ — dùng hiệu ứng mặc định.");
  // The text rules are read each time; a change to them is a change to every cached answer.
  const skillRules = editSkillRules("text");
  const promptHash = itemKey([promptOf(ctx, textMotionTask, "system"), skillRules ?? ""]);
  const keyOf = ({ id: _id, ...item }: TextMotionItem) => itemKey([DIRECTION_VERSION, style, promptHash, item]);
  const cache = await readItemCache<Omit<TextMotionChoice, "id">>(CACHE_DIR);
  const todo = items.filter((item) => !(keyOf(item) in cache));
  if (todo.length > 0) {
    try {
      const out = await runTask(textMotionTask, { styleName: style.name, styleSummary: style.summary, items: todo, ...(skillRules ? { skillRules } : {}), provider }, ctx);
      const added: Record<string, Omit<TextMotionChoice, "id">> = {};
      for (const { id, ...choice } of out.items) {
        const item = todo.find((i) => i.id === id);
        if (item) added[keyOf(item)] = choice;
      }
      Object.assign(cache, added);
      await addToItemCache(CACHE_DIR, added);
    } catch (err) {
      logger.warn("text motion", { error: err instanceof Error ? err.message : String(err) });
      return empty(`AI chưa chọn được hiệu ứng chữ (${err instanceof Error ? err.message : String(err)}) — dùng hiệu ứng mặc định.`);
    }
  }
  const choices: TextMotionChoice[] = items.flatMap((item) => {
    const cached = cache[keyOf(item)];
    return cached ? [{ ...cached, id: item.id }] : [];
  });
  const byId = new Map(items.map((i) => [i.id, i]));
  const directions = new Map<string, TextDirection>();
  const fixes: string[] = [];
  for (const choice of choices) {
    const item = byId.get(choice.id);
    if (!item) continue;
    // Look back: the choice checked against the text skill's checklist, what it forbids or the edit cannot do corrected.
    const reviewed = reviewTextChoice({ id: item.id, text: item.text, role: item.role, spoken: item.spoken }, { entrance: choice.entrance, emphasis: choice.emphasis, counter: choice.counter });
    for (const why of reviewed.fixed) fixes.push(why);
    directions.set(choice.id, { entrance: reviewed.choice.entrance, emphasis: reviewed.choice.emphasis.slice(0, 1), ...(reviewed.choice.counter ? { counter: true } : {}) });
  }
  const counts = new Map<string, number>();
  for (const d of directions.values()) counts.set(d.entrance, (counts.get(d.entrance) ?? 0) + 1);
  const counters = [...directions.values()].filter((d) => d.counter).length;
  return {
    directions,
    note: `Hiệu ứng chữ (AI chọn theo tình huống): ${[...counts].map(([k, n]) => `${k} ×${n}`).join(", ")}${counters ? `, bộ đếm số ×${counters}` : ""}.${fixes.length ? ` Xem lại theo skill: sửa ${fixes.length} (${[...new Set(fixes)].join("; ")}).` : ""}`,
  };
}
