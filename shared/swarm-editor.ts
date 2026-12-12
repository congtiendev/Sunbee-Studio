import { SWARM_COLORS, seeded } from "./swarm-motion.js";

/**
 * "Đội agent dựng video": a team of cursors building a video in a desktop-style editor (bin, program monitor, effect
 * controls, timeline with V4…V1 / A1…A4), doing what step 3's builder does, in its order: narration for scenes
 * without it, pictures timed to the voice, picture labels, layer places, motion and transitions, sound effects,
 * music, ambience, levels, headlines and subtitles, the AI's look at the frames, and the CapCut draft. Written for
 * Sunbee; the page draws any moment from this plan. Coordinates are a 1280×720 editor screen.
 */

export const EDITOR_SCREEN = { width: 1280, height: 720 } as const;

export type TrackKey =
  | "subtitle"
  | "text"
  | "layer"
  | "video"
  | "voice"
  | "sfx"
  | "music"
  | "ambience";
/** Top to bottom, as editors stack them: video tracks (V4…V1), then audio (A1…A4). */
export const TRACKS: TrackKey[] = [
  "subtitle",
  "text",
  "layer",
  "video",
  "voice",
  "sfx",
  "music",
  "ambience",
];
export const TRACK_CODE: Record<TrackKey, string> = {
  subtitle: "V4",
  text: "V3",
  layer: "V2",
  video: "V1",
  voice: "A1",
  sfx: "A2",
  music: "A3",
  ambience: "A4",
};

/** Where everything sits on the editor screen. */
export const EDITOR_LAYOUT = {
  topBar: { h: 34 },
  bin: { x: 4, y: 38, w: 300, h: 376 },
  program: { x: 308, y: 38, w: 640, h: 376 },
  preview: { x: 372, y: 68, w: 512, h: 288 },
  side: { x: 952, y: 38, w: 324, h: 376 },
  timeline: {
    x: 4,
    y: 418,
    w: 1272,
    h: 298,
    rulerY: 436,
    left: 176,
    right: 1234,
  },
  trackTop: 458,
  trackHeights: {
    subtitle: 22,
    text: 22,
    layer: 24,
    video: 40,
    voice: 30,
    sfx: 22,
    music: 26,
    ambience: 22,
  } as Record<TrackKey, number>,
  trackGap: 2,
  exportButton: { x: 1214, y: 17 },
} as const;

/** Scene lengths of the sample video (seconds), when no real scenes are given. */
const SAMPLE_SECONDS = [5.5, 6, 6.5, 5, 7, 6];
/** The timeline always spans this many "display" seconds; real lengths are scaled to it (`EditorPlan.timeScale`). */
export const VIDEO_SECONDS = 36;
/** The view shows at most this many scenes (the bin holds six pictures). */
export const MAX_VIEW_SCENES = 6;

export interface Point {
  x: number;
  y: number;
}
export interface Box extends Point {
  w: number;
  h: number;
}

export const pxPerSecond =
  (EDITOR_LAYOUT.timeline.right - EDITOR_LAYOUT.timeline.left) / VIDEO_SECONDS;
export const trackHeight = (track: TrackKey) =>
  EDITOR_LAYOUT.trackHeights[track];
export const trackY = (track: TrackKey) =>
  EDITOR_LAYOUT.trackTop +
  TRACKS.slice(0, TRACKS.indexOf(track)).reduce(
    (sum, t) => sum + trackHeight(t) + EDITOR_LAYOUT.trackGap,
    0,
  );
export const timeX = (seconds: number) =>
  EDITOR_LAYOUT.timeline.left + seconds * pxPerSecond;

/** The bin: a 3-wide grid (six scene pictures, two cut-out characters, the title card), then the audio rows. */
const binCell = (k: number): Box => ({
  x: 12 + (k % 3) * 96,
  y: 88 + Math.floor(k / 3) * 66,
  w: 90,
  h: 50,
});
export const BIN = {
  cell: binCell,
  scene: (i: number) => binCell(i),
  character: (i: number) => binCell(6 + i),
  title: () => binCell(8),
  audioRow: (i: number): Box => ({ x: 12, y: 290 + i * 21, w: 280, h: 19 }),
};
export const BIN_AUDIO = ["sfx1", "sfx2", "music", "ambience"] as const;

export interface EditorClip {
  id: string;
  track: TrackKey;
  start: number;
  length: number;
  scene?: number;
  label: string;
  /** The real picture of a picture clip (the video's own). */
  src?: string;
  /** Live view: the frame (scene + shot) a picture clip belongs to (what the monitor shows while it plays). */
  frameKey?: string;
}

export interface ClipTiming {
  clip: EditorClip;
  /** Dropped on the track at… (it snaps open), fully laid at `fullAt` (a wave grows until then). */
  appearAt: number;
  fullAt: number;
  selectedUntil: number;
  /** A label chip put on it by the labelling pass. */
  tagAt?: number;
  tag?: string;
  /** Keyframes (0..1 along the clip), each set at… */
  keyframes?: { pos: number; at: number }[];
  /** Level points (seconds of the video, gain −1..1), each set at… */
  levels?: { sec: number; gain: number; at: number }[];
}

export interface PreviewLayer {
  scene: number;
  box: Box;
  character: number;
  dropAt: number;
  /** The real cut-out, if known (a sprite sheet shows its first cell). */
  sprite?: { src: string; cols: number; rows: number };
  /** Live view: the frame (scene + shot) it belongs to — the monitor shows only that frame's layers. */
  key?: string;
  /** The part of the sheet's cell the box shows, in the cell's pixels (a sprite frame cut close to the drawing). */
  crop?: { x: number; y: number; w: number; h: number };
}

export interface PreviewTitle {
  scene: number;
  text: string;
  typeStart: number;
  typeEnd: number;
  key?: string;
}

/** A transition between two picture clips, at a cut (seconds), set at… */
export interface TransitionMark {
  sec: number;
  at: number;
}

/** What the effect controls show: the last thing edited and its values moving to where they were set. */
export interface ControlEdit {
  at: number;
  source: string;
  from: { x: number; y: number; scale: number; volume: number };
  to: { x: number; y: number; scale: number; volume: number };
}

export interface EditorStage {
  key: string;
  start: number;
  end: number;
}

export type CarryKind =
  "scene" | "character" | "audio" | "title" | "transition";
export type EditorShape = "arrow" | "cross" | "ibeam";

export type Segment =
  | {
      kind: "path";
      start: number;
      end: number;
      points: Point[];
      stepMs: number;
    }
  | {
      kind: "move";
      start: number;
      end: number;
      from: Point;
      to: Point;
      ctrl: Point;
      shape: EditorShape;
      carry?: { kind: CarryKind; ref: number };
      busy?: boolean;
    }
  | {
      kind: "hold";
      start: number;
      end: number;
      at: Point;
      shape: EditorShape;
      press?: boolean;
      carry?: { kind: CarryKind; ref: number };
      busy?: boolean;
    }
  | {
      kind: "leave";
      start: number;
      end: number;
      from: Point;
      to: Point;
      ctrl: Point;
    };

export interface EditorCursor {
  name: string;
  color: string;
  segments: Segment[];
  sway: number;
}

export interface EditorPlan {
  durationMs: number;
  /** Real seconds per display second (timecodes show real time). */
  timeScale: number;
  /** The real second the timeline's 0 stands for (the editor after a build scrolls through the video). */
  timeOffset?: number;
  introMs: number;
  cursors: EditorCursor[];
  clips: ClipTiming[];
  layers: PreviewLayer[];
  titles: PreviewTitle[];
  transitions: TransitionMark[];
  edits: ControlEdit[];
  stages: EditorStage[];
  /** The AI's look at the frames: the playhead runs the whole video. */
  playback: { start: number; end: number };
  /** The CapCut draft written. */
  exportAt: number;
  scenes: { start: number; length: number }[];
  /** Which scene the program monitor shows, from when (in order), with its real picture when known. */
  previewScenes: { at: number; scene: number; src?: string; key?: string }[];
  /** Live view: the build is done — "done" shows in the monitor while the team circles it. */
  finale?: { from: number; to: number };
  /** Live view: notes over the monitor (a frame being laid, a frame laid whole). */
  notes?: { from: number; to: number; text: string; done: boolean }[];
  /** What the team does while the build waits on the AI (live builds): looks it draws while it lasts. */
  activity?: EditorActivity;
}

/** Work shown while the build waits: a bin picture looked over, an audio row listened to, a place tried in the monitor. */
export interface EditorActivity {
  inspections: { cell: number; from: number; to: number }[];
  auditions: { row: number; from: number; to: number }[];
  probes: { box: Box; from: number; to: number }[];
}

const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, v));
const easeInOut = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
const bezier = (a: Point, c: Point, b: Point, t: number): Point => ({
  x: (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * c.x + t * t * b.x,
  y: (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * c.y + t * t * b.y,
});
export const centre = (b: Box): Point => ({
  x: b.x + b.w / 2,
  y: b.y + b.h / 2,
});

export interface EditorWords {
  titles: string[];
  subtitles: string[];
  picture: string;
  character: string;
  voice: string;
  music: string;
  ambience: string;
  sounds: string[];
  tags: string[];
  /** Live view: the note over a frame being laid / laid whole ({scene}, {shot}, {shots} filled in). */
  frameArranging?: string;
  frameDone?: string;
}

/**
 * The team's roles (user, 29/11/2026: "each agent its own job, named for it, spread out — no flock"): each cursor is
 * one job of the build, named for it in English, waits at its own station and does only the work done in its own part
 * of the editor (`roleAt`): the narration on A1, the pictures on V1, the layers in the monitor, the bin's pictures, the
 * sounds, the music, the ambience, the words, the motion and the levels in the side panel, the playback, the export.
 */
export const EDITOR_ROLES = [
  "Narrator",
  "Timer",
  "Placer",
  "Curator",
  "Foley",
  "Composer",
  "Atmos",
  "Typesetter",
  "Animator",
  "Mixer",
  "Reviewer",
  "Exporter",
] as const;
export type EditorRole = (typeof EDITOR_ROLES)[number];

/** How much brisker a role's moves are than a cursor sent to any job (one cursor does all of its job). */
const ROLE_PACE = 2.0;

/** Which role does each stage of the build. */
const STAGE_ROLE: Record<string, EditorRole> = {
  voice: "Narrator",
  pictures: "Timer",
  labels: "Curator",
  layers: "Placer",
  motion: "Animator",
  sounds: "Foley",
  music: "Composer",
  ambience: "Atmos",
  levels: "Mixer",
  text: "Typesetter",
  export: "Exporter",
};

/** Where each role waits between its jobs (editor pixels). */
const ROLE_STATION: Record<EditorRole, Point> = {
  Narrator: { x: 240, y: 0 },
  Timer: { x: 420, y: 0 },
  Placer: { x: 628, y: 210 },
  Curator: { x: 120, y: 150 },
  Foley: { x: 150, y: 330 },
  Composer: { x: 700, y: 0 },
  Atmos: { x: 980, y: 0 },
  Typesetter: { x: 560, y: 0 },
  Animator: { x: 1060, y: 130 },
  Mixer: { x: 1080, y: 300 },
  Reviewer: { x: 820, y: 438 },
  Exporter: { x: 1170, y: 60 },
};

/** The role whose part of the editor `p` is in. */
export function roleAt(p: Point): EditorRole {
  const L = EDITOR_LAYOUT;
  if (p.y < L.topBar.h + 10 && p.x > L.side.x) return "Exporter";
  if (p.y >= L.trackTop - 4) {
    for (const track of TRACKS) {
      const top = trackY(track);
      if (p.y < top + trackHeight(track) + L.trackGap) {
        if (track === "voice") return "Narrator";
        if (track === "video") return "Timer";
        if (track === "layer") return "Placer";
        if (track === "sfx") return "Foley";
        if (track === "music") return "Composer";
        if (track === "ambience") return "Atmos";
        return "Typesetter";
      }
    }
    return "Atmos";
  }
  if (p.y >= L.timeline.y) return "Reviewer";
  if (p.x < L.bin.x + L.bin.w)
    return p.y >= BIN.audioRow(0).y - 4 ? "Foley" : "Curator";
  if (p.x >= L.side.x)
    return p.y < L.side.y + L.side.h / 2 ? "Animator" : "Mixer";
  return "Placer";
}

/**
 * The team of cursors: each a role (`EDITOR_ROLES`), coming in from the edge nearest its station straight to it, and
 * sent only to the work of its own part of the editor (`roleAt`) — flies over on a curve, presses, drags, lets go,
 * waits — each step a timed segment. Shared by the sample build and the live one (`swarm-live.ts`).
 */
export class EditorTeam {
  readonly cursors: EditorCursor[];
  readonly introMs = 1900;
  /** When each cursor is next free, and where it will be. */
  readonly free: { t: number; at: Point }[];
  private readonly pace: number[];
  private readonly rand: () => number;
  /** Everyone faster (a backlog of work to catch up on). */
  speed = 1;

  constructor(count: number, _seed: string, rand: () => number) {
    this.rand = rand;
    const between = (lo: number, hi: number) => lo + (hi - lo) * rand();
    const introStart = 200;
    const stepMs = 40;
    // A role for each cursor (with fewer cursors than roles, some take two: the role list wraps round them).
    this.roles = Array.from(
      { length: count },
      (_, i) => EDITOR_ROLES[i % EDITOR_ROLES.length]!,
    );
    this.cursors = this.roles.map((role, i) => {
      const station = this.stationOf(role);
      // In from the edge nearest the station, on a light curve, each at its own moment.
      const edges = [
        { x: -60, y: station.y + between(-60, 60), d: station.x },
        {
          x: EDITOR_SCREEN.width + 60,
          y: station.y + between(-60, 60),
          d: EDITOR_SCREEN.width - station.x,
        },
        { x: station.x + between(-80, 80), y: -50, d: station.y },
        {
          x: station.x + between(-80, 80),
          y: EDITOR_SCREEN.height + 50,
          d: EDITOR_SCREEN.height - station.y,
        },
      ].sort((p, q) => p.d - q.d);
      const from = { x: edges[0]!.x, y: edges[0]!.y };
      const begin = introStart + i * 70;
      const ctrl = {
        x: (from.x + station.x) / 2 + between(-90, 90),
        y: (from.y + station.y) / 2 + between(-70, 70),
      };
      const points: Point[] = [];
      for (let t = begin; t <= this.introMs + 1e-9; t += stepMs) {
        const k = easeInOut(Math.min(1, (t - begin) / (this.introMs - begin)));
        points.push(bezier(from, ctrl, station, k));
      }
      const segments: Segment[] = [
        { kind: "hold", start: 0, end: begin, at: from, shape: "arrow" },
        { kind: "path", start: begin, end: this.introMs, points, stepMs },
      ];
      return {
        name: role,
        color: SWARM_COLORS[i % SWARM_COLORS.length]!,
        sway: between(0, Math.PI * 2),
        segments,
      };
    });
    this.pace = this.cursors.map(() => between(0.85, 1.2));
    this.free = this.cursors.map((c) => ({
      t: this.introMs,
      at: {
        ...(c.segments[1] as Extract<Segment, { kind: "path" }>).points.at(-1)!,
      },
    }));
  }

  /** The cursors that hold each role. */
  readonly roles: EditorRole[];

  /** A role's station: x along the timeline tracks uses their own row (`trackY`) where the station leaves y at 0. */
  stationOf(role: EditorRole): Point {
    const s = ROLE_STATION[role];
    if (s.y !== 0) return s;
    const track: TrackKey =
      role === "Narrator"
        ? "voice"
        : role === "Timer"
          ? "video"
          : role === "Composer"
            ? "music"
            : role === "Atmos"
              ? "ambience"
              : "text";
    return { x: s.x, y: trackY(track) + trackHeight(track) / 2 };
  }

  travel(from: Point, to: Point, i: number): number {
    // Each does one job and knows where it goes: brisk moves (ROLE_PACE), so one cursor a job keeps the old pace.
    return (
      clamp(
        150 + Math.sqrt(Math.hypot(to.x - from.x, to.y - from.y)) * 22,
        200,
        900,
      ) /
      (this.pace[i]! * this.speed * ROLE_PACE)
    );
  }

  curve(from: Point, to: Point): Point {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const d = Math.hypot(dx, dy) || 1;
    const bend =
      (0.05 + 0.1 * this.rand()) *
      Math.min(d, 500) *
      (this.rand() < 0.5 ? -1 : 1);
    return {
      x: (from.x + to.x) / 2 + (-dy / d) * bend,
      y: (from.y + to.y) / 2 + (dx / d) * bend,
    };
  }

  push(i: number, seg: Segment): void {
    this.cursors[i]!.segments.push(seg);
  }

  /**
   * The end: each cursor goes back to its own station, gives a last click there (its job done) and leaves the screen
   * by its nearest edge — no gathering, no circling. Returns when the clicks start and when the last one is gone.
   */
  finale(notBefore: number): { gathered: number; end: number } {
    const start = Math.max(notBefore, ...this.free.map((f) => f.t));
    const gathered = start + 650;
    let end = gathered;
    this.cursors.forEach((c, i) => {
      this.waitUntil(i, start);
      const from = this.free[i]!.at;
      const home = this.stationOf(this.roles[i]!);
      c.segments.push({
        kind: "move",
        start,
        end: gathered,
        from,
        to: home,
        ctrl: this.curve(from, home),
        shape: "arrow",
      });
      const click = gathered + i * 90;
      c.segments.push({
        kind: "hold",
        start: gathered,
        end: click,
        at: home,
        shape: "arrow",
      });
      c.segments.push({
        kind: "hold",
        start: click,
        end: click + 160,
        at: home,
        shape: "arrow",
        press: true,
      });
      c.segments.push({
        kind: "hold",
        start: click + 160,
        end: click + 700,
        at: home,
        shape: "arrow",
      });
      const out =
        home.x < EDITOR_SCREEN.width / 2
          ? { x: -80, y: home.y + (this.rand() - 0.5) * 120 }
          : {
              x: EDITOR_SCREEN.width + 80,
              y: home.y + (this.rand() - 0.5) * 120,
            };
      c.segments.push({
        kind: "move",
        start: click + 700,
        end: click + 1400,
        from: home,
        to: out,
        ctrl: this.curve(home, out),
        shape: "arrow",
      });
      this.free[i] = { t: click + 1400, at: out };
      end = Math.max(end, click + 1400);
    });
    return { gathered, end };
  }

  waitUntil(i: number, t: number): void {
    const last = this.cursors[i]!.segments.at(-1)!.end;
    if (t > last)
      this.push(i, {
        kind: "hold",
        start: last,
        end: t,
        at: this.free[i]!.at,
        shape: "arrow",
      });
  }

  /** The job the next moves are for (a stage of the build): its role does them, wherever they start. */
  private current: EditorRole | null = null;
  as(role: EditorRole | null): void {
    this.current = role;
  }

  /**
   * The cursor of the job's role — `role`, else the stage's (`as`), else the one whose part of the editor `to` is in —
   * the soonest there of those that hold it, sent there.
   */
  goTo(
    to: Point,
    notBefore: number,
    shape: EditorShape = "arrow",
    role?: EditorRole,
  ): number {
    let best = 0;
    let bestAt = Infinity;
    role = role ?? this.current ?? roleAt(to);
    const holders = this.roles.flatMap((r, i) => (r === role ? [i] : []));
    // A role no cursor holds (fewer cursors than roles): the one its turn of the list falls to.
    const pool = holders.length
      ? holders
      : [EDITOR_ROLES.indexOf(role) % this.cursors.length];
    for (const i of pool) {
      const at =
        Math.max(this.free[i]!.t, notBefore) +
        this.travel(this.free[i]!.at, to, i);
      if (at < bestAt) {
        bestAt = at;
        best = i;
      }
    }
    const f = this.free[best]!;
    const leave = Math.max(f.t, notBefore);
    this.waitUntil(best, leave);
    this.push(best, {
      kind: "move",
      start: leave,
      end: bestAt,
      from: f.at,
      to,
      ctrl: this.curve(f.at, to),
      shape,
      busy: true,
    });
    this.free[best] = { t: bestAt, at: to };
    return best;
  }

  /** Press, carry `carry` to `to`, let go. Returns when it lets go. */
  dragTo(
    i: number,
    to: Point,
    carry: { kind: CarryKind; ref: number },
    shape: EditorShape = "arrow",
  ): number {
    const f = this.free[i]!;
    this.push(i, {
      kind: "hold",
      start: f.t,
      end: f.t + 90,
      at: f.at,
      shape,
      press: true,
      carry,
      busy: true,
    });
    const end = f.t + 90 + this.travel(f.at, to, i) * 1.15;
    this.push(i, {
      kind: "move",
      start: f.t + 90,
      end,
      from: f.at,
      to,
      ctrl: this.curve(f.at, to),
      shape,
      carry,
      busy: true,
    });
    this.push(i, {
      kind: "hold",
      start: end,
      end: end + 80,
      at: to,
      shape,
      press: true,
      busy: true,
    });
    this.free[i] = { t: end + 80, at: to };
    return end;
  }

  pause(
    i: number,
    ms: number,
    shape: EditorShape = "arrow",
    press = false,
  ): number {
    const f = this.free[i]!;
    this.push(i, {
      kind: "hold",
      start: f.t,
      end: f.t + ms,
      at: f.at,
      shape,
      press,
      busy: true,
    });
    this.free[i] = { t: f.t + ms, at: f.at };
    return f.t + ms;
  }

  /** Over to `spot` as an I-beam and type `chars` characters; returns when typing starts and ends. */
  typeAt(
    i: number,
    spot: Point,
    chars: number,
    widthPx: number,
  ): { start: number; end: number } {
    const f = this.free[i]!;
    const arrive = f.t + this.travel(f.at, spot, i);
    this.push(i, {
      kind: "move",
      start: f.t,
      end: arrive,
      from: f.at,
      to: spot,
      ctrl: this.curve(f.at, spot),
      shape: "ibeam",
      busy: true,
    });
    const start = arrive + 120;
    const end = start + (chars * (34 + 12 * this.rand())) / this.speed;
    const caret = { x: spot.x + widthPx, y: spot.y };
    this.push(i, {
      kind: "hold",
      start: arrive,
      end: start,
      at: spot,
      shape: "ibeam",
      busy: true,
    });
    this.push(i, {
      kind: "move",
      start,
      end,
      from: spot,
      to: caret,
      ctrl: { x: (spot.x + caret.x) / 2, y: spot.y },
      shape: "ibeam",
      busy: true,
    });
    this.push(i, {
      kind: "hold",
      start: end,
      end: end + 150,
      at: caret,
      shape: "ibeam",
      busy: true,
    });
    this.free[i] = { t: end + 150, at: caret };
    return { start, end };
  }

  /** How much work is queued after `at` (the latest moment any cursor is busy until). */
  busyUntil(): number {
    return Math.max(...this.free.map((f) => f.t));
  }
}

export function planEditorBuild(opts: {
  count: number;
  seed: string;
  words: EditorWords;
  /** The video's own scenes (the first `MAX_VIEW_SCENES` are shown): their lengths and whether a cut-out was picked. */
  scenes?: { seconds: number; sprite: boolean }[];
}): EditorPlan {
  const rand = seeded(`${opts.seed}|editor`);
  const between = (lo: number, hi: number) => lo + (hi - lo) * rand();
  const { preview } = EDITOR_LAYOUT;
  const w = opts.words;

  // Real lengths scaled onto the display timeline; a very short scene still gets room to be seen.
  const given = (opts.scenes ?? []).slice(0, MAX_VIEW_SCENES);
  const real = given.length
    ? given.map((x) => Math.max(0.5, x.seconds))
    : SAMPLE_SECONDS;
  const realTotal = real.reduce((a, b) => a + b, 0);
  const floored = real.map((x) => Math.max(x, realTotal * 0.08));
  const flooredTotal = floored.reduce((a, b) => a + b, 0);
  const scenes: { start: number; length: number }[] = [];
  let t0 = 0;
  for (const x of floored) {
    const length = (x / flooredTotal) * VIDEO_SECONDS;
    scenes.push({ start: t0, length });
    t0 += length;
  }
  const timeScale = realTotal / VIDEO_SECONDS;
  // The scenes whose cut-out is placed in the monitor: those with one picked first, then every other scene.
  const withSprite = given.flatMap((x, i) => (x.sprite ? [i] : []));
  const layerScenes = [
    ...new Set([
      ...withSprite,
      ...scenes.map((_, i) => i).filter((i) => i % 2 === 0),
    ]),
  ].slice(0, Math.min(3, scenes.length));
  const titleScenes = [0, Math.min(3, scenes.length - 1)].filter(
    (v, i, all) => all.indexOf(v) === i,
  );

  const team = new EditorTeam(opts.count, opts.seed, rand);
  const { cursors, introMs } = team;
  const free = team.free;
  const push = (i: number, seg: Segment) => team.push(i, seg);
  const waitUntil = (i: number, t: number) => team.waitUntil(i, t);
  const travel = (from: Point, to: Point, i: number) =>
    team.travel(from, to, i);
  const curve = (from: Point, to: Point) => team.curve(from, to);
  const goTo = (to: Point, notBefore: number, shape: EditorShape = "arrow") =>
    team.goTo(to, notBefore, shape);
  const dragTo = (
    i: number,
    to: Point,
    carry: { kind: CarryKind; ref: number },
    shape: EditorShape = "arrow",
  ) => team.dragTo(i, to, carry, shape);
  const pause = (
    i: number,
    ms: number,
    shape: EditorShape = "arrow",
    press = false,
  ) => team.pause(i, ms, shape, press);

  const clips: ClipTiming[] = [];
  const layers: PreviewLayer[] = [];
  const titles: PreviewTitle[] = [];
  const transitions: TransitionMark[] = [];
  const edits: ControlEdit[] = [];
  const stages: EditorStage[] = [];
  const previewScenes: { at: number; scene: number; src?: string }[] = [];
  const slot = (track: TrackKey, seconds: number): Point => ({
    x: timeX(seconds) + 18,
    y: trackY(track) + trackHeight(track) / 2,
  });
  const clip = (id: string) => clips.find((c) => c.clip.id === id)!;
  let stageStart = introMs + 250;
  const stage = (key: string, run: (start: number) => number) => {
    team.as(STAGE_ROLE[key] ?? null);
    const end = run(stageStart);
    team.as(null);
    stages.push({ key, start: stageStart, end });
    stageStart = end + 140;
  };

  // 1. Narration for the scenes without it: a click on A1, the wave grows as it is read.
  stage("voice", (start) => {
    let end = start;
    scenes.forEach((s, i) => {
      const who = goTo(slot("voice", s.start + 0.2), start + i * 70);
      const click = pause(who, 120, "arrow", true);
      clips.push({
        clip: {
          id: `vo${i}`,
          track: "voice",
          start: s.start + 0.2,
          length: s.length - 0.5,
          scene: i,
          label: `${w.voice} ${i + 1}`,
        },
        appearAt: click,
        fullAt: click + 650,
        selectedUntil: click + 800,
      });
      end = Math.max(end, click + 650);
    });
    return end;
  });

  // 2. A picture per scene, dragged from the bin onto V1, cut to its voice.
  stage("pictures", (start) => {
    let end = start;
    scenes.forEach((s, i) => {
      const who = goTo(centre(BIN.scene(i)), start + i * 60);
      const drop = dragTo(who, slot("video", s.start), {
        kind: "scene",
        ref: i,
      });
      clips.push({
        clip: {
          id: `v${i}`,
          track: "video",
          start: s.start,
          length: s.length,
          scene: i,
          label: `${w.picture} ${i + 1}`,
        },
        appearAt: drop,
        fullAt: drop + 220,
        selectedUntil: drop + 650,
      });
      previewScenes.push({ at: drop, scene: i });
      end = Math.max(end, drop + 220);
    });
    return end;
  });

  // 3. Labels: someone looks at each picture and tags it.
  stage("labels", (start) => {
    let end = start;
    scenes.forEach((s, i) => {
      const who = goTo(
        { x: timeX(s.start + s.length / 2), y: trackY("video") + 12 },
        start + i * 50,
      );
      const done = pause(who, 360);
      const c = clip(`v${i}`);
      c.tagAt = done - 120;
      c.tag = w.tags[i % w.tags.length];
      end = Math.max(end, done);
    });
    return end;
  });

  // 4. Layer places: a character dragged into the program monitor; its clip lands on V2; the controls show its place.
  stage("layers", (start) => {
    let end = start;
    layerScenes.forEach((scene, k) => {
      const box = { x: [0.58, 0.2, 0.62][k]!, y: 0.3, w: 0.24, h: 0.62 };
      const drop = {
        x: preview.x + (box.x + box.w / 2) * preview.w,
        y: preview.y + (box.y + box.h / 2) * preview.h,
      };
      const who = goTo(centre(BIN.character(k % 2)), start + k * 90);
      const at = dragTo(who, drop, { kind: "character", ref: k % 2 }, "cross");
      layers.push({ scene, box, character: k % 2, dropAt: at });
      previewScenes.push({ at: at - 500, scene });
      const s = scenes[scene]!;
      clips.push({
        clip: {
          id: `l${scene}`,
          track: "layer",
          start: s.start + 0.4,
          length: s.length - 0.9,
          scene,
          label: w.character,
        },
        appearAt: at + 120,
        fullAt: at + 340,
        selectedUntil: at + 800,
      });
      edits.push({
        at,
        source: `${w.character} · ${w.picture} ${scene + 1}`,
        from: { x: 960, y: 540, scale: 100, volume: 0 },
        to: {
          x: Math.round((box.x + box.w / 2) * 1920),
          y: Math.round((box.y + box.h / 2) * 1080),
          scale: Math.round(between(86, 112)),
          volume: 0,
        },
      });
      end = Math.max(end, at + 340);
    });
    return end;
  });

  // 5. Motion and transitions: keyframes on the layers, a transition at some cuts.
  stage("motion", (start) => {
    let end = start;
    layerScenes.forEach((scene, k) => {
      const c = clip(`l${scene}`);
      const keyframes: { pos: number; at: number }[] = [];
      c.keyframes = keyframes;
      [0.08, 0.92].forEach((pos, j) => {
        const who = goTo(
          {
            x: timeX(c.clip.start + c.clip.length * pos),
            y: trackY("layer") + trackHeight("layer") / 2,
          },
          start + k * 80 + j * 40,
        );
        const set = pause(who, 140, "arrow", true);
        keyframes.push({ pos, at: set });
        end = Math.max(end, set);
      });
    });
    [1, 3, 5]
      .filter((i) => i < scenes.length)
      .forEach((scene, k) => {
        const sec = scenes[scene]!.start;
        const who = goTo(
          { x: timeX(sec), y: trackY("video") + trackHeight("video") / 2 },
          start + 200 + k * 90,
        );
        const set = pause(who, 160, "arrow", true);
        transitions.push({ sec, at: set });
        end = Math.max(end, set);
      });
    return end;
  });

  // 6–8. Sound effects, music, ambience, dragged from the bin's audio rows.
  stage("sounds", (start) => {
    let end = start;
    [2.1, 8.4, 15.2, 21, 30.5].forEach((sec, k) => {
      const who = goTo(centre(BIN.audioRow(k % 2)), start + k * 80);
      const drop = dragTo(who, slot("sfx", sec), { kind: "audio", ref: k % 2 });
      clips.push({
        clip: {
          id: `s${k}`,
          track: "sfx",
          start: sec,
          length: 0.9,
          label: w.sounds[k % 2]!,
        },
        appearAt: drop,
        fullAt: drop + 180,
        selectedUntil: drop + 500,
      });
      end = Math.max(end, drop + 180);
    });
    return end;
  });
  stage("music", (start) => {
    const who = goTo(centre(BIN.audioRow(2)), start);
    const drop = dragTo(who, slot("music", 17.5), { kind: "audio", ref: 2 });
    clips.push({
      clip: {
        id: "m",
        track: "music",
        start: 17.5,
        length: VIDEO_SECONDS - 17.5,
        label: w.music,
      },
      appearAt: drop,
      fullAt: drop + 450,
      selectedUntil: drop + 900,
    });
    return drop + 450;
  });
  stage("ambience", (start) => {
    const who = goTo(centre(BIN.audioRow(3)), start);
    const drop = dragTo(who, slot("ambience", 0.3), { kind: "audio", ref: 3 });
    clips.push({
      clip: {
        id: "a",
        track: "ambience",
        start: 0.3,
        length: 16.8,
        label: w.ambience,
      },
      appearAt: drop,
      fullAt: drop + 420,
      selectedUntil: drop + 800,
    });
    return drop + 420;
  });

  // 9. Levels: points on the music, the volume shown in the controls.
  stage("levels", (start) => {
    const music = clip("m");
    const levels: { sec: number; gain: number; at: number }[] = [];
    music.levels = levels;
    let end = start;
    [
      { sec: 22, gain: 0.5 },
      { sec: 31, gain: -0.55 },
    ].forEach(({ sec, gain }, k) => {
      const point = {
        x: timeX(sec),
        y: trackY("music") + trackHeight("music") / 2,
      };
      const who = goTo(point, start + k * 130);
      const set = dragTo(
        who,
        { x: point.x, y: point.y - gain * 8 },
        { kind: "audio", ref: -1 },
      );
      levels.push({ sec, gain, at: set });
      edits.push({
        at: set,
        source: w.music,
        from: { x: 0, y: 0, scale: 100, volume: 0 },
        to: { x: 0, y: 0, scale: 100, volume: Math.round(gain * 12) },
      });
      end = Math.max(end, set);
    });
    return end;
  });

  // 10. Text: headlines dropped on V3 and typed in the monitor; the subtitles run onto V4 line by line.
  stage("text", (start) => {
    let end = start;
    w.titles.slice(0, titleScenes.length).forEach((text, k) => {
      const scene = titleScenes[k]!;
      const s = scenes[scene]!;
      const who = goTo(centre(BIN.title()), start + k * 420);
      const drop = dragTo(who, slot("text", s.start + 0.3), {
        kind: "title",
        ref: k,
      });
      clips.push({
        clip: {
          id: `t${k}`,
          track: "text",
          start: s.start + 0.3,
          length: 3.2,
          scene,
          label: text,
        },
        appearAt: drop,
        fullAt: drop + 200,
        selectedUntil: drop + 400,
      });
      const spot = {
        x: preview.x + preview.w * 0.1,
        y: preview.y + preview.h * 0.14,
      };
      const f = free[who]!;
      const arrive = f.t + travel(f.at, spot, who);
      push(who, {
        kind: "move",
        start: f.t,
        end: arrive,
        from: f.at,
        to: spot,
        ctrl: curve(f.at, spot),
        shape: "ibeam",
        busy: true,
      });
      const typeStart = arrive + 120;
      const typeEnd = typeStart + text.length * between(34, 46);
      const caret = {
        x: spot.x + Math.min(preview.w * 0.78, text.length * 13),
        y: spot.y,
      };
      push(who, {
        kind: "hold",
        start: arrive,
        end: typeStart,
        at: spot,
        shape: "ibeam",
        busy: true,
      });
      push(who, {
        kind: "move",
        start: typeStart,
        end: typeEnd,
        from: spot,
        to: caret,
        ctrl: { x: (spot.x + caret.x) / 2, y: spot.y },
        shape: "ibeam",
        busy: true,
      });
      push(who, {
        kind: "hold",
        start: typeEnd,
        end: typeEnd + 150,
        at: caret,
        shape: "ibeam",
        busy: true,
      });
      free[who] = { t: typeEnd + 150, at: caret };
      titles.push({ scene, text, typeStart, typeEnd });
      previewScenes.push({ at: arrive - 200, scene });
      end = Math.max(end, typeEnd);
    });
    // Subtitles: two or three lines a scene, appearing one after another.
    let n = 0;
    scenes.forEach((s, i) => {
      const lines = i % 2 === 0 ? 3 : 2;
      for (let k = 0; k < lines; k++) {
        const len = (s.length - 0.4) / lines;
        const at = start + 150 + n * 70;
        clips.push({
          clip: {
            id: `sub${i}-${k}`,
            track: "subtitle",
            start: s.start + 0.2 + k * len,
            length: len - 0.1,
            label: w.subtitles[n % w.subtitles.length]!,
          },
          appearAt: at,
          fullAt: at + 160,
          selectedUntil: at,
        });
        n++;
        end = Math.max(end, at + 160);
      }
    });
    return end;
  });

  // 11. The AI's look at the frames: the playhead runs the whole video.
  const playback = { start: stageStart + 150, end: stageStart + 150 + 3000 };
  stages.push({ key: "review", start: stageStart, end: playback.end });
  stageStart = playback.end + 140;

  // 12. The CapCut draft: someone presses Export.
  let exportAt = stageStart;
  stage("export", (start) => {
    const who = goTo(EDITOR_LAYOUT.exportButton, start);
    exportAt = pause(who, 160, "arrow", true);
    return exportAt + 500;
  });

  // Everyone flies off.
  let durationMs = exportAt + 1200;
  cursors.forEach((c, i) => {
    const f = free[i]!;
    const start = Math.max(f.t, exportAt + 300 + i * 40);
    waitUntil(i, start);
    const dx = f.at.x - EDITOR_SCREEN.width / 2;
    const dy = f.at.y - EDITOR_SCREEN.height / 2;
    const d = Math.hypot(dx, dy) || 1;
    const out = { x: f.at.x + (dx / d) * 1100, y: f.at.y + (dy / d) * 1100 };
    const end = start + between(650, 900);
    c.segments.push({
      kind: "leave",
      start,
      end,
      from: f.at,
      to: out,
      ctrl: curve(f.at, out),
    });
    durationMs = Math.max(durationMs, end);
  });

  return {
    durationMs: durationMs + 1200,
    timeScale,
    introMs,
    cursors,
    clips,
    layers,
    titles,
    transitions,
    edits,
    stages,
    playback,
    exportAt,
    scenes,
    previewScenes: previewScenes.sort((a, b) => a.at - b.at),
  };
}

const ARROW_HEADING = -135;
const headingOf = (dx: number, dy: number) =>
  (Math.atan2(dy, dx) * 180) / Math.PI;
const turn = (heading: number) => {
  let r = heading - ARROW_HEADING;
  while (r > 180) r -= 360;
  while (r < -180) r += 360;
  return r;
};

export interface EditorCursorFrame {
  x: number;
  y: number;
  rotation: number;
  shape: EditorShape;
  press: number;
  /** What it is dragging (drawn under it), if anything. */
  carry?: { kind: CarryKind; ref: number };
  /** On a task (going to it, doing it), not waiting or flying about. */
  busy: boolean;
}

/** How long one small move of a waiting cursor lasts (ms). */
const FIDGET_MS = 2400;

/**
 * A holding cursor's own small move `held` ms into its hold: one every `FIDGET_MS`, its order from its `sway` (cursors
 * never move in step), the first 0.6 s still so a short hold just rests. `busy` (doing the work): smaller moves.
 */
function holdFidget(held: number, sway: number, busy: boolean): { dx: number; dy: number; press: boolean } | null {
  if (held < 600) return null;
  const t = held - 600;
  const cycle = Math.floor(t / FIDGET_MS);
  const p = (t % FIDGET_MS) / FIDGET_MS;
  const size = busy ? 0.4 : 1;
  const bell = Math.sin(Math.min(1, p / 0.6) * Math.PI);
  switch ((cycle * 3 + Math.floor(Math.abs(sway) * 10)) % 5) {
    case 0: {
      const a = Math.min(1, p / 0.7) * Math.PI * 2;
      return { dx: Math.sin(a) * 14 * size, dy: (1 - Math.cos(a)) * 9 * size, press: false };
    }
    case 1:
      return { dx: 46 * size * bell, dy: 0, press: false };
    case 2:
      return { dx: 3, dy: 2, press: !busy && p > 0.35 && p < 0.42 };
    case 3: {
      const along = (p % 0.5) / 0.5;
      return { dx: 34 * size * Math.sin(along * Math.PI * 0.5), dy: (p < 0.5 ? 0 : 14) * size, press: false };
    }
    default:
      return null;
  }
}

export function editorCursorAt(c: EditorCursor, at: number): EditorCursorFrame {
  const ms = Math.max(0, Number.isFinite(at) ? at : 0);
  const seg = c.segments.find((s) => ms < s.end) ?? c.segments.at(-1)!;
  const t = clamp((ms - seg.start) / Math.max(1, seg.end - seg.start), 0, 1);
  switch (seg.kind) {
    case "path": {
      const k = clamp(
        Math.floor((ms - seg.start) / seg.stepMs),
        0,
        seg.points.length - 1,
      );
      const a = seg.points[k]!;
      const b = seg.points[Math.min(seg.points.length - 1, k + 1)]!;
      const f = clamp((ms - seg.start - k * seg.stepMs) / seg.stepMs, 0, 1);
      const ahead = seg.points[Math.min(seg.points.length - 1, k + 3)]!;
      const behind = seg.points[Math.max(0, k - 1)]!;
      return {
        x: a.x + (b.x - a.x) * f,
        y: a.y + (b.y - a.y) * f,
        rotation: turn(headingOf(ahead.x - behind.x, ahead.y - behind.y)),
        shape: "arrow",
        press: 0,
        busy: false,
      };
    }
    case "move": {
      const e = easeInOut(t);
      const p = bezier(seg.from, seg.ctrl, seg.to, e);
      const q = bezier(seg.from, seg.ctrl, seg.to, Math.min(1, e + 0.03));
      const settle = seg.carry ? 0 : t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
      return {
        ...p,
        rotation: turn(headingOf(q.x - p.x, q.y - p.y)) * settle,
        shape: t > 0.8 || seg.carry ? seg.shape : "arrow",
        press: seg.carry ? 1 : 0,
        carry: seg.carry,
        busy: seg.busy === true,
      };
    }
    case "hold": {
      const s = (ms / 1000) * 2.1 + c.sway;
      // Pressing: still. Waiting with nothing to do: a slow drift, so a team that waits still looks alive.
      const amp = seg.press ? 0 : seg.busy ? 2 : 4;
      const slow = seg.busy ? 1 : 0.45;
      // A wait (not pressing, not carrying): small moves of its own one after the other — a circle, a sweep along the
      // line, a pretend click, reading two lines — so a team waiting never stands dead (looks only: nothing changes).
      const fidget = seg.press || seg.carry ? null : holdFidget(ms - seg.start, c.sway, seg.busy === true);
      return {
        x: seg.at.x + Math.sin(s * slow) * amp + (fidget?.dx ?? 0),
        y: seg.at.y + Math.cos(s * 1.3 * slow) * amp * 0.8 + (fidget?.dy ?? 0),
        rotation: seg.busy ? 0 : Math.sin(s * 0.3) * 6,
        shape: seg.shape,
        press: seg.press || fidget?.press ? 1 : 0,
        carry: seg.carry,
        busy: seg.busy === true,
      };
    }
    case "leave": {
      const e = easeInOut(t) * 0.5 + t * 0.5;
      const p = bezier(seg.from, seg.ctrl, seg.to, e);
      const q = bezier(seg.from, seg.ctrl, seg.to, Math.min(1, e + 0.03));
      return {
        ...p,
        rotation: turn(headingOf(q.x - p.x, q.y - p.y)),
        shape: "arrow",
        press: 0,
        busy: false,
      };
    }
  }
}

/** A clip at `ms`: hidden, opening (0..1), selected, tagged, how many keyframes and level points are set. */
export function clipAt(
  c: ClipTiming,
  ms: number,
): {
  visible: boolean;
  open: number;
  selected: boolean;
  tag: number;
  keyframes: number;
  levels: number;
} {
  if (ms < c.appearAt)
    return {
      visible: false,
      open: 0,
      selected: false,
      tag: 0,
      keyframes: 0,
      levels: 0,
    };
  return {
    visible: true,
    open: easeInOut(
      clamp((ms - c.appearAt) / Math.max(1, c.fullAt - c.appearAt), 0, 1),
    ),
    selected: ms < c.selectedUntil,
    tag: c.tagAt === undefined ? 0 : clamp((ms - c.tagAt) / 200, 0, 1),
    keyframes: (c.keyframes ?? []).filter((k) => k.at <= ms).length,
    levels: (c.levels ?? []).filter((l) => l.at <= ms).length,
  };
}

/** Where the playhead is (seconds of the video) at `ms`: at 0 until the AI's look, then it runs the video. */
export function playheadAt(plan: EditorPlan, ms: number): number {
  return (
    VIDEO_SECONDS *
    easeInOut(
      clamp(
        (ms - plan.playback.start) / (plan.playback.end - plan.playback.start),
        0,
        1,
      ),
    )
  );
}

/** The scene the program monitor shows at `ms`. */
export function previewSceneAt(plan: EditorPlan, ms: number): number | null {
  if (ms >= plan.playback.start && ms < plan.playback.end + 600) {
    const s = playheadAt(plan, ms);
    return Math.max(
      0,
      plan.scenes.findIndex(
        (x) => s >= x.start && s < x.start + x.length + 1e-6,
      ),
    );
  }
  const shown = plan.previewScenes.filter((p) => p.at <= ms).at(-1);
  return shown ? shown.scene : null;
}

/** The effect controls at `ms`: the last edit, its values easing from where they were to where they were set. */
export function controlsAt(
  plan: EditorPlan,
  ms: number,
): {
  source: string;
  x: number;
  y: number;
  scale: number;
  volume: number;
} | null {
  const edit = plan.edits.filter((e) => e.at - 300 <= ms).at(-1);
  if (!edit) return null;
  const k = easeInOut(clamp((ms - (edit.at - 300)) / 450, 0, 1));
  const lerp = (a: number, b: number) => a + (b - a) * k;
  return {
    source: edit.source,
    x: lerp(edit.from.x, edit.to.x),
    y: lerp(edit.from.y, edit.to.y),
    scale: lerp(edit.from.scale, edit.to.scale),
    volume: lerp(edit.from.volume, edit.to.volume),
  };
}

/** Each stage at `ms` (0..1) and the whole build in per cent (weighted like the real build reports it). */
export function stageProgress(
  plan: EditorPlan,
  ms: number,
): { stages: { key: string; progress: number }[]; percent: number } {
  const stages = plan.stages.map((s) => ({
    key: s.key,
    progress: clamp((ms - s.start) / Math.max(1, s.end - s.start), 0, 1),
  }));
  const weights: Record<string, number> = {
    voice: 12,
    pictures: 18,
    labels: 10,
    layers: 12,
    motion: 6,
    sounds: 8,
    music: 4,
    ambience: 3,
    levels: 3,
    text: 6,
    review: 14,
    export: 4,
  };
  const total = stages.reduce((sum, s) => sum + (weights[s.key] ?? 5), 0);
  const percent =
    (stages.reduce((sum, s) => sum + (weights[s.key] ?? 5) * s.progress, 0) /
      total) *
    100;
  return { stages, percent };
}
