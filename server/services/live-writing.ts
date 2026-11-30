import { AsyncLocalStorage } from "node:async_hooks";
import type {
  ScriptAnalysisLive,
  ScriptAnalysisLiveLook,
  ScriptAnalysisLiveScene,
  ScriptAnalysisPhase,
  ScriptLive,
  ScriptLiveCheck,
  ScriptLiveSource,
} from "../../shared/types.js";
import { parsePartialJson } from "./partial-json.js";

/**
 * What a script being written, or analysed into scenes, looks like while the AI works: the text (or the scenes) as
 * it arrives, the things it was given, the checks. A route wraps its work in `withLiveWriting` / `withLiveAnalysis`;
 * the AI providers push the text they stream into whatever session is running (found through AsyncLocalStorage, so no
 * task has to pass anything along), and `GET /api/script/live` / `/analysis-live` hand the state to the page.
 * Nothing here is made up: when nothing runs, nothing shows.
 */

interface WritingSession extends Omit<ScriptLive, "elapsedMs" | "active"> {
  kind: "writing";
  startedAt: number;
  finished: boolean;
}

interface Passage {
  chars: number;
  head: string;
  state: "waiting" | "working" | "done";
  /** The JSON of its answer as far as it has come. */
  buffer: string;
}

interface AnalysisSession {
  kind: "analysis";
  startedAt: number;
  finished: boolean;
  phase: ScriptAnalysisPhase;
  scriptChars: number;
  passages: Passage[];
  roster: ScriptAnalysisLive["roster"];
}

type Session = WritingSession | AnalysisSession;

const sessions = new Map<string, Session>();
const store = new AsyncLocalStorage<Session>();
/** Which passage of an analysis the running call belongs to (passages are asked at the same time). */
const passageStore = new AsyncLocalStorage<number>();

/** A finished session stays this long, so a page that polls late still sees it end instead of finding nothing. */
const KEEP_MS = 15_000;

const keyOf = (
  kind: Session["kind"],
  userId: string,
  videoId: string | undefined,
) => `${kind}:${userId}:${videoId ?? ""}`;

async function run<T>(
  session: Session,
  key: string,
  work: () => Promise<T>,
): Promise<T> {
  sessions.set(key, session);
  try {
    return await store.run(session, work);
  } finally {
    session.finished = true;
    session.phase = "done";
    setTimeout(() => {
      if (sessions.get(key) === session) sessions.delete(key);
    }, KEEP_MS).unref();
  }
}

/** Runs `work` as the live writing of `videoId` for `userId`; the session ends with it, however it ends. */
export function withLiveWriting<T>(
  userId: string,
  videoId: string | undefined,
  work: () => Promise<T>,
): Promise<T> {
  return run(
    {
      kind: "writing",
      phase: "reading",
      attempt: 1,
      text: "",
      previous: "",
      sources: [],
      checks: [],
      startedAt: Date.now(),
      finished: false,
    },
    keyOf("writing", userId, videoId),
    work,
  );
}

/** The state of the writing of `videoId` for `userId`, or `{ active: false }`. */
export function liveWritingOf(
  userId: string,
  videoId: string | undefined,
): ScriptLive {
  const s = sessions.get(keyOf("writing", userId, videoId));
  if (s?.kind !== "writing") {
    return {
      active: false,
      phase: "done",
      attempt: 1,
      text: "",
      previous: "",
      sources: [],
      checks: [],
      elapsedMs: 0,
    };
  }
  return {
    active: !s.finished,
    phase: s.phase,
    attempt: s.attempt,
    text: s.text,
    previous: s.previous,
    sources: s.sources,
    checks: s.checks,
    elapsedMs: Date.now() - s.startedAt,
  };
}

/** What the AI is given to write from (called once the task has gathered it). No-op outside a writing session. */
export function liveSources(sources: ScriptLiveSource[]): void {
  const s = store.getStore();
  if (s?.kind === "writing") s.sources = sources;
}

/** The length check of a finished draft. No-op outside a writing session. */
export function liveCheck(check: ScriptLiveCheck): void {
  const s = store.getStore();
  if (s?.kind !== "writing") return;
  s.phase = "measuring";
  s.checks = [...s.checks, check];
  // The draft just measured stays on screen if it is turned down and the next try has to start from nothing.
  s.previous = s.text;
}

/**
 * Taken by a provider before it streams: `null` when no page is watching this call. `begin()` starts a try (a
 * dropped stream asked again, or a rewrite, starts from an empty draft), `push()` adds the text that arrived.
 */
export interface LiveSink {
  begin(): void;
  push(delta: string): void;
}

export function liveSink(): LiveSink | null {
  const s = store.getStore();
  if (!s) return null;
  if (s.kind === "writing") {
    return {
      begin() {
        // Every length check that came back wrong is one earlier try; a dropped stream asked again is the same try.
        s.attempt = s.checks.length + 1;
        s.text = "";
        s.phase = "thinking";
      },
      push(delta) {
        s.phase = "writing";
        s.text += delta;
      },
    };
  }
  // An analysis: only the calls that answer with a passage's scenes are watched (not the roster, not the checks).
  const passage = s.passages[passageStore.getStore() ?? -1];
  if (!passage) return null;
  return {
    begin() {
      passage.buffer = "";
      passage.state = "working";
    },
    push(delta) {
      passage.buffer += delta;
    },
  };
}

// ------------------------------------------------------------------ analysis

/** Runs `work` as the live analysis of `videoId`'s script for `userId`. */
export function withLiveAnalysis<T>(
  userId: string,
  videoId: string | undefined,
  work: () => Promise<T>,
): Promise<T> {
  return run(
    {
      kind: "analysis",
      startedAt: Date.now(),
      finished: false,
      phase: "reading",
      scriptChars: 0,
      passages: [],
      roster: null,
    },
    keyOf("analysis", userId, videoId),
    work,
  );
}

/** The script has been split into these passages (each is asked at the same time as the others). */
export function liveAnalysisStart(
  scriptChars: number,
  passages: string[],
): void {
  const s = store.getStore();
  if (s?.kind !== "analysis") return;
  s.scriptChars = scriptChars;
  s.passages = passages.map((text) => ({
    chars: text.length,
    head: text.replace(/\s+/g, " ").trim().slice(0, 90),
    state: "waiting",
    buffer: "",
  }));
}

export function liveAnalysisPhase(phase: ScriptAnalysisPhase): void {
  const s = store.getStore();
  if (s?.kind === "analysis") s.phase = phase;
}

/** The characters and objects found by reading the whole script once. */
export function liveRoster(
  characters: ScriptAnalysisLiveLook[],
  objects: ScriptAnalysisLiveLook[],
): void {
  const s = store.getStore();
  if (s?.kind === "analysis") s.roster = { characters, objects };
}

/** Runs the AI call that answers passage `index`, so what it streams is that passage's scenes. */
export async function liveChunk<T>(
  index: number,
  work: () => Promise<T>,
): Promise<T> {
  const s = store.getStore();
  try {
    return await passageStore.run(index, work);
  } finally {
    const passage = s?.kind === "analysis" ? s.passages[index] : undefined;
    // Failed or not, this passage is not worked on any more (a failure stops the whole analysis).
    if (passage) passage.state = "done";
  }
}

const text = (v: unknown) => (typeof v === "string" && v ? v : undefined);

/** The scenes in one passage's answer as far as it has come. */
function scenesOf(passage: Passage, index: number): ScriptAnalysisLiveScene[] {
  if (!passage.buffer) return [];
  const root = parsePartialJson(passage.buffer) as { scenes?: unknown } | null;
  const raw = Array.isArray(root?.scenes) ? (root.scenes as unknown[]) : [];
  return raw.map((item, i): ScriptAnalysisLiveScene => {
    const scene = (item && typeof item === "object" ? item : {}) as Record<
      string,
      unknown
    >;
    const names = Array.isArray(scene.characters)
      ? (scene.characters as { name?: unknown }[])
          .map((c) => text(c?.name))
          .filter((n): n is string => Boolean(n))
      : undefined;
    return {
      passage: index,
      content: text(scene.content),
      narration: text(scene.narration),
      visualDescription: text(scene.visualDescription),
      durationSec:
        typeof scene.estimatedDurationSec === "number"
          ? scene.estimatedDurationSec
          : undefined,
      role: text(scene.narrativeRole),
      shotSize: text(scene.shotSize),
      characters: names,
      // A scene is settled when the AI has started the next one, or the passage is finished.
      done: passage.state === "done" || i < raw.length - 1,
    };
  });
}

/** The state of the analysis of `videoId`'s script for `userId`, or `{ active: false }`. */
export function liveAnalysisOf(
  userId: string,
  videoId: string | undefined,
): ScriptAnalysisLive {
  const s = sessions.get(keyOf("analysis", userId, videoId));
  if (s?.kind !== "analysis") {
    return {
      active: false,
      phase: "done",
      scriptChars: 0,
      passages: [],
      roster: null,
      scenes: [],
      elapsedMs: 0,
    };
  }
  const perPassage = s.passages.map((p, i) => scenesOf(p, i));
  return {
    active: !s.finished,
    phase: s.phase,
    scriptChars: s.scriptChars,
    passages: s.passages.map((p, i) => ({
      chars: p.chars,
      head: p.head,
      state: p.state,
      sceneCount: perPassage[i]!.length,
    })),
    roster: s.roster,
    scenes: perPassage.flat(),
    elapsedMs: Date.now() - s.startedAt,
  };
}
