/**
 * The layout ledger (plan "tối ưu quy trình", giai đoạn 1, 28/11/2026): which rule changed which layer of a shot, and
 * how. A month of rules added one by one moved the same layers in turn — a person grown by one rule, shrunk by the
 * next and grown again by a third; the AI review's box moved again by later rules — and nothing said so. The builder
 * shows the ledger where its layers live, stage by stage (the boxes, then the transforms, then the laid layers), and
 * marks it each time a rule says it fixed something; the ledger compares each layer with the last mark and puts the
 * change on that rule. A layer is followed across the stages by its picture id: when it moves on to the next stage
 * (box → transform), what that step itself changed is put on the step ("tầng box→base"), not on a rule, and counted only
 * past a wider margin (a picture fitted into its box is a little smaller than the box). At the end of the shot, every
 * layer property that two or more rules changed is a conflict, with its chain of rules.
 *
 * It only reads: the build is the same with or without it.
 */

export type LedgerProp = "x" | "y" | "size" | "flip";

/** A layer as one stage holds it, in shares of the frame (x, y: its middle; size: its height). */
export interface LedgerState {
  x?: number;
  y?: number;
  size?: number;
  flip?: boolean;
}

export interface LedgerConflict {
  layer: string;
  prop: LedgerProp;
  rules: string[];
}

/** Changes smaller than this (share of the frame) are rounding, not a rule's doing. */
const NOISE = 0.004;
/** …and, as a layer moves on to the next stage, what fitting it there changes by less than this. */
const STAGE_NOISE = 0.03;
/** A stage step's own name in the ledger (so it is told apart from a rule). */
export const STAGE_PREFIX = "tầng ";

export class ShotLedger {
  /** The stages, in the order they come in the shot (a later stage holds the layer once it has it). */
  private readonly sources: { name: string; read: () => Map<string, LedgerState> }[] = [];
  /** Per layer: its state at the last mark, and the stage it was read from. */
  private readonly last = new Map<string, { state: LedgerState; source: string }>();
  /** layer → property → rules (and stage steps) that changed it, in order. */
  private readonly writers = new Map<string, Map<LedgerProp, string[]>>();

  /** A stage the builder keeps layers in (read at every mark; a layer is named by its picture id). */
  watch(name: string, read: () => Map<string, LedgerState>): void {
    this.sources.push({ name, read });
  }

  private safeRead(read: () => Map<string, LedgerState>): Map<string, LedgerState> {
    try {
      return read();
    } catch {
      return new Map();
    }
  }

  /** Every layer where it is now: from the latest stage that holds it. */
  private current(): Map<string, { state: LedgerState; source: string }> {
    const out = new Map<string, { state: LedgerState; source: string }>();
    for (const { name, read } of this.sources)
      for (const [layer, state] of this.safeRead(read)) out.set(layer, { state, source: name });
    return out;
  }

  /** A rule just acted: every layer property changed since the last mark is put on it. */
  mark(rule: string): void {
    for (const [layer, now] of this.current()) {
      const before = this.last.get(layer);
      this.last.set(layer, { state: { ...now.state }, source: now.source });
      // (A layer first seen here is where it starts, not a change.)
      if (!before) continue;
      const handover = before.source !== now.source;
      const by = handover ? `${STAGE_PREFIX}${before.source}→${now.source}` : rule;
      for (const prop of ["x", "y", "size", "flip"] as const) {
        const a = before.state[prop];
        const b = now.state[prop];
        if (a === undefined || b === undefined) continue;
        const changed =
          typeof a === "boolean" ? a !== b : Math.abs((a as number) - (b as number)) > (handover ? STAGE_NOISE : NOISE);
        if (!changed) continue;
        const props = this.writers.get(layer) ?? new Map<LedgerProp, string[]>();
        const rules = props.get(prop) ?? [];
        rules.push(by);
        props.set(prop, rules);
        this.writers.set(layer, props);
      }
    }
  }

  /** Every layer property changed by two or more different rules (stage steps aside), in the order they did it. */
  conflicts(): LedgerConflict[] {
    const out: LedgerConflict[] = [];
    for (const [layer, props] of this.writers)
      for (const [prop, rules] of props) {
        const byRules = rules.filter((r) => !r.startsWith(STAGE_PREFIX));
        if (new Set(byRules).size >= 2) out.push({ layer, prop, rules });
      }
    return out;
  }

  /** Every change, for a dump: layer → property → rules. */
  entries(): { layer: string; prop: LedgerProp; rules: string[] }[] {
    return [...this.writers].flatMap(([layer, props]) => [...props].map(([prop, rules]) => ({ layer, prop, rules })));
  }
}

/** Words for a property, in the build's report. */
export const PROP_WORDS: Record<LedgerProp, string> = { x: "ngang", y: "dọc", size: "cỡ", flip: "hướng" };
