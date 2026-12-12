import type {
  BuildPreviewResponse,
  EditBuildEvent,
  EditBuildEventInput,
  FrameBox,
  SpriteRef,
} from "./edit-plan.js";
import {
  BIN,
  centre,
  EDITOR_LAYOUT,
  EditorTeam,
  MAX_VIEW_SCENES,
  timeX,
  trackHeight,
  trackY,
  VIDEO_SECONDS,
  type ClipTiming,
  type ControlEdit,
  type EditorActivity,
  type EditorClip,
  type EditorPlan,
  type EditorWords,
  type Point,
  type PreviewLayer,
  type PreviewTitle,
  type TrackKey,
} from "./swarm-editor.js";
import { seeded } from "./swarm-motion.js";

/**
 * The editor view of a real build (step 3). The video is laid frame by frame — scene by scene, shot by shot: the
 * shot's background dragged to V1, its cut-outs dropped into their boxes, its headline typed — and each frame, once
 * whole, is held on the monitor a moment ("✓ scene 12 · shot 1/3") before the next. It starts at once from the plan
 * saved last time (`BuildPreviewResponse.prior`), and the build's own events replace each scene as they come (a scene
 * already shown is swapped in place, silently). A video never built waits for the build's events. Sounds and
 * subtitles of a scene come after its last frame; music and ambience at the end. Times kept in real ms and mapped
 * onto the 36-second display timeline.
 */

type Source = "prior" | "real";

/** A clip as the build reported it (real ms), with when the view lays it. */
interface LiveClip {
  id: string;
  track: TrackKey;
  startMs: number;
  durationMs: number;
  scene?: number;
  label: string;
  src?: string;
  frameKey?: string;
  source: Source;
  appearAt: number;
  fullAt: number;
  selectedUntil: number;
}

/** One frame: a shot of a scene, its background and cut-outs. */
interface Frame {
  key: string;
  scene: number;
  shot: number;
  source: Source;
  background?: { src?: string; startMs: number; durationMs: number };
  cutouts: {
    box: FrameBox;
    sprite?: SpriteRef;
    crop?: FrameBox;
    startMs: number;
    durationMs: number;
  }[];
  laid: boolean;
}

type ExtraEvent = Extract<EditBuildEventInput, { kind: "audio" | "text" }>;
type TextEvent = Extract<EditBuildEventInput, { kind: "text" }>;

/** How long a whole frame stays on the monitor before the next is laid. */
const HOLD_MS = 1400;
/** Cut-outs of a frame acted out by cursors; the rest drop with the last. */
const DRAGGED_CUTOUTS = 4;

const frameKey = (scene: number, shot: number) => `${scene}|${shot}`;

export class LiveEditorBuild {
  private readonly team: EditorTeam;
  private readonly words: EditorWords;
  private readonly preview: BuildPreviewResponse;
  private clips: LiveClip[] = [];
  private layers: (PreviewLayer & { source: Source })[] = [];
  private titles: (PreviewTitle & { source: Source })[] = [];
  private readonly edits: ControlEdit[] = [];
  private readonly previewScenes: {
    at: number;
    scene: number;
    src?: string;
    key?: string;
  }[] = [];
  private readonly notes: {
    from: number;
    to: number;
    text: string;
    done: boolean;
  }[] = [];
  private readonly spans = new Map<
    number,
    { startMs: number; durationMs: number }
  >();
  /** Where each scene's data comes from now: the saved plan, or this build. */
  private readonly sources = new Map<number, Source>();
  private readonly frames = new Map<string, Frame>();
  /** A scene's sounds and texts, waiting for its last frame. */
  private readonly extras = new Map<
    number,
    { e: ExtraEvent; source: Source }[]
  >();
  /** Music and ambience, laid once every frame is. */
  private tail: { e: ExtraEvent; source: Source }[] = [];
  private tailLaid = false;
  /** The build is having the AI look at the frames: played once every frame is laid. */
  private reviewWaiting = false;
  /** This build has sent sounds / texts: the saved plan's are gone. */
  private realAudio = false;
  private realTexts = false;
  private doneTotalMs = 0;
  /** When the next frame may be laid (the last one's hold ends). */
  private nextAt = 0;
  private playback = {
    start: Number.MAX_SAFE_INTEGER,
    end: Number.MAX_SAFE_INTEGER,
  };
  private exportAt = Number.MAX_SAFE_INTEGER;
  private finaleSpan: { from: number; to: number } | undefined;
  private lastSeq = 0;
  private characterTurn = 0;
  private soundTurn = 0;
  private serial = 0;
  /** The build has ended: what is left is done quickly. */
  private wrapping = false;
  /** While the build waits on the AI: what the team looks at, listens to, tries. */
  private readonly activity: EditorActivity = {
    inspections: [],
    auditions: [],
    probes: [],
  };
  private lastIdle = 0;
  private idleTurn = 0;
  /** Bumped by every change: `plan()` builds a new view only then. */
  private version = 0;
  private cached: { key: string; plan: EditorPlan } | null = null;

  constructor(opts: {
    seed: string;
    count: number;
    preview: BuildPreviewResponse;
    words: EditorWords;
  }) {
    this.team = new EditorTeam(
      opts.count,
      opts.seed,
      seeded(`${opts.seed}|live`),
    );
    this.words = opts.words;
    this.preview = opts.preview;
    let at = 0;
    for (const s of opts.preview.scenes) {
      this.spans.set(s.index, { startMs: at, durationMs: s.seconds * 1000 });
      at += s.seconds * 1000;
    }
    this.nextAt = this.team.introMs + 300;
    for (const e of opts.preview.prior ?? [])
      this.take(e, this.nextAt, "prior");
    // The monitor starts on the first scene's picture (laid soon), never black.
    const first = opts.preview.scenes[0];
    if (first?.backdropUrl)
      this.previewScenes.push({
        at: this.team.introMs,
        scene: first.index,
        src: first.backdropUrl,
      });
  }

  /** The events after the last one taken; `now` is the view's clock. */
  ingest(events: EditBuildEvent[], now: number): void {
    for (const e of events) {
      if (e.seq <= this.lastSeq) continue;
      this.lastSeq = e.seq;
      this.take(e, Math.max(now, this.team.introMs + 300), "real");
    }
    this.tick(now);
  }

  get seen(): number {
    return this.lastSeq;
  }

  private totalMs(): number {
    if (this.doneTotalMs) return this.doneTotalMs;
    let end = 1000;
    for (const s of this.spans.values())
      end = Math.max(end, s.startMs + s.durationMs);
    return end;
  }

  /** A scene's place in the bin (its first six scenes), or -1. */
  private binIndex(scene: number): number {
    const i = this.preview.scenes.findIndex((s) => s.index === scene);
    return i >= 0 && i < MAX_VIEW_SCENES ? i : -1;
  }

  private sceneAt(ms: number): number | undefined {
    for (const [scene, span] of this.spans)
      if (ms >= span.startMs && ms < span.startMs + span.durationMs)
        return scene;
    return undefined;
  }

  private slot(track: TrackKey, ms: number): Point {
    return {
      x: timeX((ms / this.totalMs()) * VIDEO_SECONDS) + 14,
      y: trackY(track) + trackHeight(track) / 2,
    };
  }

  private add(
    clip: Omit<LiveClip, "fullAt" | "selectedUntil" | "id">,
    openMs = 220,
  ): void {
    this.version++;
    this.clips.push({
      id: `c${this.serial++}`,
      ...clip,
      fullAt: clip.appearAt + openMs,
      selectedUntil: openMs ? clip.appearAt + 650 : clip.appearAt,
    });
  }

  private framesOf(scene: number): Frame[] {
    return [...this.frames.values()]
      .filter((f) => f.scene === scene)
      .sort((a, b) => a.shot - b.shot);
  }

  private take(e: EditBuildEventInput, at: number, source: Source): void {
    this.version++;
    switch (e.kind) {
      case "voice": {
        if (this.clips.some((c) => c.track === "voice" && c.scene === e.scene))
          return;
        const span = this.spans.get(e.scene);
        const startMs = span?.startMs ?? 0;
        const who = this.team.goTo(
          this.slot("voice", startMs),
          at,
          "arrow",
          "Narrator",
        );
        const laid = this.team.pause(who, 120, "arrow", true);
        this.add(
          {
            track: "voice",
            startMs,
            durationMs: span?.durationMs ?? 3000,
            scene: e.scene,
            label: `${this.words.voice} ${e.scene}`,
            source,
            appearAt: laid,
          },
          650,
        );
        return;
      }
      case "scene": {
        if (source === "prior" && this.sources.get(e.scene) === "real") return;
        if (source === "real" && this.sources.get(e.scene) !== "real")
          this.realScene(e.scene);
        this.sources.set(e.scene, source);
        this.spans.set(e.scene, {
          startMs: e.startMs,
          durationMs: e.durationMs,
        });
        for (const c of this.clips)
          if (c.track === "voice" && c.scene === e.scene)
            Object.assign(c, { startMs: e.startMs, durationMs: e.durationMs });
        return;
      }
      case "clip": {
        if (this.sources.get(e.scene) !== source) return;
        const key = frameKey(e.scene, e.shot);
        let frame = this.frames.get(key);
        if (!frame) {
          frame = {
            key,
            scene: e.scene,
            shot: e.shot,
            source,
            cutouts: [],
            laid: false,
          };
          this.frames.set(key, frame);
        }
        const ref = e.assetId ? this.preview.pictures[e.assetId] : undefined;
        if (e.layer === "background") {
          const src = ref && ref.cols * ref.rows === 1 ? ref.src : undefined;
          frame.background = {
            ...(src ? { src } : {}),
            startMs: e.startMs,
            durationMs: e.durationMs,
          };
        } else
          frame.cutouts.push({
            box: e.box,
            ...(ref ? { sprite: ref } : {}),
            ...(e.crop ? { crop: e.crop } : {}),
            startMs: e.startMs,
            durationMs: e.durationMs,
          });
        // A scene already on screen when this build's version came: its frames swap in place.
        if (frame.laid) this.laySilently(frame, at);
        return;
      }
      case "audio":
      case "text": {
        if (source === "real") this.dropPrior(e.kind);
        else if (
          (e.kind === "audio" && this.realAudio) ||
          (e.kind === "text" && this.realTexts)
        )
          return;
        if (e.kind === "audio" && e.role !== "sfx") {
          if (this.tailLaid) this.layExtra(e, at, source, true);
          else this.tail.push({ e, source });
          return;
        }
        const scene = this.sceneAt(e.startMs);
        const frames = scene === undefined ? [] : this.framesOf(scene);
        if (
          scene === undefined ||
          (frames.length > 0 && frames.every((f) => f.laid))
        )
          this.layExtra(e, at, source, false);
        else
          this.extras.set(scene, [
            ...(this.extras.get(scene) ?? []),
            { e, source },
          ]);
        return;
      }
      case "review": {
        // The AI's look plays the video through once every frame is on screen.
        this.reviewWaiting = true;
        return;
      }
      case "done": {
        this.doneTotalMs = e.totalMs;
        return;
      }
    }
  }

  /**
   * This build's version of a scene arrived. The saved plan's frames of it not laid yet go (this build's come under
   * the same keys and are laid in their turn); those already on screen are emptied and refilled in place, silently.
   */
  private realScene(scene: number): void {
    for (const [key, f] of this.frames) {
      if (f.scene !== scene || f.source !== "prior") continue;
      if (!f.laid) this.frames.delete(key);
      else
        Object.assign(f, {
          source: "real",
          background: undefined,
          cutouts: [],
        });
    }
    this.clips = this.clips.filter(
      (c) =>
        !(
          c.scene === scene &&
          c.source === "prior" &&
          (c.track === "video" || c.track === "layer")
        ),
    );
    this.layers = this.layers.filter(
      (l) => !(l.key?.startsWith(`${scene}|`) && l.source === "prior"),
    );
  }

  /** The first sounds / texts of this build: the saved plan's (laid or waiting) go. */
  private dropPrior(kind: "audio" | "text"): void {
    if (kind === "audio" ? this.realAudio : this.realTexts) return;
    if (kind === "audio") this.realAudio = true;
    else this.realTexts = true;
    const tracks: TrackKey[] =
      kind === "audio" ? ["sfx", "music", "ambience"] : ["text", "subtitle"];
    this.clips = this.clips.filter(
      (c) => !(c.source === "prior" && tracks.includes(c.track)),
    );
    if (kind === "text")
      this.titles = this.titles.filter((t) => t.source !== "prior");
    for (const [scene, list] of this.extras)
      this.extras.set(
        scene,
        list.filter((x) => x.source !== "prior" || x.e.kind !== kind),
      );
    this.tail = this.tail.filter(
      (x) => x.source !== "prior" || x.e.kind !== kind,
    );
  }

  /** The next frame to lay: the first, by scene then shot, not laid yet. */
  private nextFrame(): Frame | undefined {
    let best: Frame | undefined;
    for (const f of this.frames.values()) {
      if (f.laid) continue;
      if (
        !best ||
        f.scene < best.scene ||
        (f.scene === best.scene && f.shot < best.shot)
      )
        best = f;
    }
    return best;
  }

  /** Lays the frames whose turn has come; called by the view's clock every few hundred ms. */
  tick(now: number): void {
    if (this.wrapping || now < this.team.introMs) return;
    this.team.speed = 1.15;
    for (
      let next = this.nextFrame();
      next && this.nextAt <= now + 400;
      next = this.nextFrame()
    ) {
      const end = this.layFrame(next, Math.max(now, this.nextAt));
      this.nextAt = end + HOLD_MS;
    }
    // A scene's sounds go through once its frames are all on screen; a scene with no frame, once those after it are.
    const next = this.nextFrame();
    if (this.frames.size > 0) {
      for (const scene of [...this.extras.keys()]) {
        const frames = this.framesOf(scene);
        if (
          frames.length
            ? frames.every((f) => f.laid)
            : !next || next.scene > scene
        )
          this.layExtras(scene, Math.max(now, this.nextAt - HOLD_MS));
      }
    }
    if (!next && this.frames.size > 0 && !this.tailLaid && this.nextAt <= now)
      this.layTail(now);
    if (!next && this.reviewWaiting && this.nextAt <= now)
      this.play(Math.max(now, this.team.busyUntil()) + 200);
  }

  private play(start: number): void {
    this.reviewWaiting = false;
    this.version++;
    this.playback = { start, end: start + 3200 };
  }

  private note(frame: Frame, done: boolean): string {
    const shots = this.framesOf(frame.scene).length;
    const template =
      (done ? this.words.frameDone : this.words.frameArranging) ??
      "{scene} · {shot}/{shots}";
    return template
      .replace("{scene}", String(frame.scene))
      .replace("{shot}", String(frame.shot))
      .replace("{shots}", String(Math.max(shots, frame.shot)));
  }

  private srcOf(frame: Frame): string | undefined {
    return (
      frame.background?.src ??
      this.preview.scenes.find((s) => s.index === frame.scene)?.backdropUrl
    );
  }

  /** Lays one frame, acted out from `at`; returns when it is whole. */
  private layFrame(f: Frame, at: number): number {
    f.laid = true;
    this.version++;
    const t = this.team;
    const cell = Math.max(0, this.binIndex(f.scene));
    const src = this.srcOf(f);
    let drop = at;
    if (f.background) {
      const who = t.goTo(centre(BIN.scene(cell)), at, "arrow", "Timer");
      drop = t.dragTo(who, this.slot("video", f.background.startMs), {
        kind: "scene",
        ref: cell,
      });
      this.add({
        track: "video",
        startMs: f.background.startMs,
        durationMs: f.background.durationMs,
        scene: f.scene,
        label: `${this.words.picture} ${f.scene}`,
        ...(src ? { src } : {}),
        frameKey: f.key,
        source: f.source,
        appearAt: drop,
      });
    }
    this.previewScenes.push({
      at: drop,
      scene: f.scene,
      key: f.key,
      ...(src ? { src } : {}),
    });
    if (!this.clips.some((c) => c.track === "voice" && c.scene === f.scene)) {
      const span = this.spans.get(f.scene);
      if (span)
        this.add(
          {
            track: "voice",
            startMs: span.startMs,
            durationMs: span.durationMs,
            scene: f.scene,
            label: `${this.words.voice} ${f.scene}`,
            source: f.source,
            appearAt: drop + 120,
          },
          500,
        );
    }
    let end = drop + 350;
    const { preview } = EDITOR_LAYOUT;
    f.cutouts.forEach((c, i) => {
      const point = {
        x: preview.x + (c.box.x + c.box.w / 2) * preview.w,
        y: preview.y + (c.box.y + c.box.h / 2) * preview.h,
      };
      const turn = this.characterTurn++ % 2;
      let laid = end;
      if (i < DRAGGED_CUTOUTS) {
        const who = t.goTo(
          centre(BIN.character(turn)),
          drop - 300 + i * 180,
          "arrow",
          "Placer",
        );
        laid = t.dragTo(who, point, { kind: "character", ref: turn }, "cross");
        this.edits.push({
          at: laid,
          source: `${this.words.character} · ${this.words.picture} ${f.scene}`,
          from: { x: 960, y: 540, scale: 100, volume: 0 },
          to: {
            x: Math.round((c.box.x + c.box.w / 2) * 1920),
            y: Math.round((c.box.y + c.box.h / 2) * 1080),
            scale: Math.round(c.box.h * 160),
            volume: 0,
          },
        });
      }
      this.layers.push({
        scene: f.scene,
        key: f.key,
        box: c.box,
        character: turn,
        dropAt: laid,
        source: f.source,
        ...(c.sprite ? { sprite: c.sprite } : {}),
        ...(c.crop ? { crop: c.crop } : {}),
      });
      this.add({
        track: "layer",
        startMs: c.startMs,
        durationMs: c.durationMs,
        scene: f.scene,
        label: this.words.character,
        source: f.source,
        appearAt: laid + 120,
      });
      end = Math.max(end, laid + 260);
    });
    // The headline shown in this shot is typed on it.
    const span = f.background ?? f.cutouts[0];
    const waiting = this.extras.get(f.scene) ?? [];
    const headline = span
      ? waiting.find(
          (x) =>
            x.e.kind === "text" &&
            !x.e.subtitle &&
            x.e.startMs >= span.startMs - 50 &&
            x.e.startMs < span.startMs + span.durationMs,
        )
      : undefined;
    if (headline) {
      const e = headline.e as TextEvent;
      const who = t.goTo(centre(BIN.title()), end - 200, "arrow", "Typesetter");
      const dropped = t.dragTo(who, this.slot("text", e.startMs), {
        kind: "title",
        ref: 0,
      });
      const typed = t.typeAt(
        who,
        { x: preview.x + preview.w * 0.1, y: preview.y + preview.h * 0.14 },
        Math.min(40, e.text.length),
        Math.min(preview.w * 0.78, e.text.length * 12),
      );
      this.titles.push({
        scene: f.scene,
        key: f.key,
        text: e.text,
        typeStart: typed.start,
        typeEnd: typed.end,
        source: headline.source,
      });
      this.add(
        {
          track: "text",
          startMs: e.startMs,
          durationMs: e.durationMs,
          label: e.text,
          source: headline.source,
          appearAt: dropped,
        },
        200,
      );
      this.extras.set(
        f.scene,
        waiting.filter((x) => x !== headline),
      );
      end = Math.max(end, typed.end + 200);
    }
    this.notes.push(
      { from: drop, to: end, text: this.note(f, false), done: false },
      { from: end, to: end + HOLD_MS, text: this.note(f, true), done: true },
    );
    if (this.framesOf(f.scene).every((x) => x.laid))
      this.layExtras(f.scene, end);
    return end;
  }

  /** A frame of a scene already shown, from this build: in place at once, no one acting it out. */
  private laySilently(f: Frame, at: number): void {
    this.version++;
    const src = this.srcOf(f);
    if (
      f.background &&
      !this.clips.some(
        (x) =>
          x.frameKey === f.key && x.track === "video" && x.source === "real",
      )
    ) {
      this.add(
        {
          track: "video",
          startMs: f.background.startMs,
          durationMs: f.background.durationMs,
          scene: f.scene,
          label: `${this.words.picture} ${f.scene}`,
          ...(src ? { src } : {}),
          frameKey: f.key,
          source: "real",
          appearAt: at,
        },
        0,
      );
      if (this.previewScenes.at(-1)?.scene === f.scene)
        this.previewScenes.push({
          at,
          scene: f.scene,
          key: f.key,
          ...(src ? { src } : {}),
        });
    }
    const laidLayers = this.layers.filter(
      (l) => l.key === f.key && l.source === "real",
    ).length;
    for (const cut of f.cutouts.slice(laidLayers)) {
      this.layers.push({
        scene: f.scene,
        key: f.key,
        box: cut.box,
        character: 0,
        dropAt: at - 2000,
        source: "real",
        ...(cut.sprite ? { sprite: cut.sprite } : {}),
        ...(cut.crop ? { crop: cut.crop } : {}),
      });
      this.add(
        {
          track: "layer",
          startMs: cut.startMs,
          durationMs: cut.durationMs,
          scene: f.scene,
          label: this.words.character,
          source: "real",
          appearAt: at,
        },
        0,
      );
    }
  }

  /** A scene's sounds and subtitles, once its last frame is whole. */
  private layExtras(scene: number, at: number): void {
    const list = this.extras.get(scene) ?? [];
    this.extras.delete(scene);
    let dragged = 0;
    list.forEach((x, i) => {
      const acted = x.e.kind === "audio" && dragged < 2 && !this.wrapping;
      if (acted) dragged++;
      this.layExtra(x.e, at + i * 40, x.source, acted);
    });
  }

  private layExtra(
    e: ExtraEvent,
    at: number,
    source: Source,
    acted: boolean,
  ): void {
    this.version++;
    if (e.kind === "text") {
      this.add(
        {
          track: e.subtitle ? "subtitle" : "text",
          startMs: e.startMs,
          durationMs: e.durationMs,
          label: e.text,
          source,
          appearAt: at,
        },
        160,
      );
      return;
    }
    const track: TrackKey = e.role === "sfx" ? "sfx" : e.role;
    const row =
      e.role === "sfx" ? this.soundTurn++ % 2 : e.role === "music" ? 2 : 3;
    let laid = at;
    if (acted) {
      const who = this.team.goTo(
        centre(BIN.audioRow(row)),
        at,
        "arrow",
        e.role === "sfx" ? "Foley" : e.role === "music" ? "Composer" : "Atmos",
      );
      laid = this.team.dragTo(who, this.slot(track, e.startMs), {
        kind: "audio",
        ref: row,
      });
    }
    this.add(
      {
        track,
        startMs: e.startMs,
        durationMs: e.durationMs,
        label: e.name,
        source,
        appearAt: laid,
      },
      e.role === "sfx" ? 180 : 450,
    );
  }

  /** Music and ambience, after every frame. */
  private layTail(at: number): void {
    this.tailLaid = true;
    this.tail.forEach((x, i) =>
      this.layExtra(x.e, at + i * 120, x.source, i < 2 && !this.wrapping),
    );
    this.tail = [];
  }

  /**
   * The build is waiting (an AI call, a check) and no frame is being laid: keep a few of the team busy with what that
   * stage is about — pictures looked over, sounds listened to, places tried in the monitor.
   */
  idle(now: number, stage: string): void {
    if (
      this.wrapping ||
      now < this.team.introMs + 800 ||
      now - this.lastIdle < 300 ||
      this.nextAt > now - 200
    )
      return;
    this.lastIdle = now;
    const busy = this.team.free.filter((f) => f.t > now).length;
    if (busy >= 3) return;
    this.version++;
    const t = this.team;
    const turn = this.idleTurn++;
    const scenes = this.preview.scenes.slice(0, MAX_VIEW_SCENES);
    const looks = ["pictures", "labels", "review", "export"].includes(stage);
    const listens = ["voice", "sounds", "music", "ambience", "levels"].includes(
      stage,
    );
    if (looks && scenes.length) {
      const cell = turn % scenes.length;
      const who = t.goTo(
        centre(BIN.scene(cell)),
        now,
        "arrow",
        stage === "review" ? "Reviewer" : "Curator",
      );
      const from = t.free[who]!.t;
      const to = t.pause(who, 900 + (turn % 3) * 250);
      this.activity.inspections.push({ cell, from, to });
      // Before any frame is laid the monitor follows the picture looked at; after, it keeps the last whole frame.
      const scene = scenes[cell]!;
      if (scene.backdropUrl && !this.clips.some((c) => c.track === "video"))
        this.previewScenes.push({
          at: from,
          scene: scene.index,
          src: scene.backdropUrl,
        });
    } else if (listens) {
      const row = stage === "music" ? 2 : stage === "ambience" ? 3 : turn % 2;
      const target = centre(BIN.audioRow(row));
      const who = t.goTo(
        { x: target.x + 60 + (turn % 4) * 18, y: target.y },
        now,
        "arrow",
        stage === "voice"
          ? "Narrator"
          : stage === "music"
            ? "Composer"
            : stage === "ambience"
              ? "Atmos"
              : stage === "levels"
                ? "Mixer"
                : "Foley",
      );
      const from = t.free[who]!.t;
      const to = t.pause(who, 1100);
      this.activity.auditions.push({ row, from, to });
    } else {
      const { preview } = EDITOR_LAYOUT;
      const box = {
        x: 0.15 + ((turn * 0.23) % 0.55),
        y: 0.25 + ((turn * 0.17) % 0.3),
        w: 0.22,
        h: 0.45,
      };
      const start = {
        x: preview.x + (box.x + box.w / 2) * preview.w,
        y: preview.y + (box.y + box.h / 2) * preview.h,
      };
      const who = t.goTo(
        start,
        now,
        "cross",
        stage === "motion" ? "Animator" : "Placer",
      );
      const from = t.free[who]!.t;
      const to = t.dragTo(
        who,
        { x: start.x + 24 - (turn % 3) * 18, y: start.y + 10 },
        { kind: "transition", ref: -1 },
        "cross",
      );
      this.activity.probes.push({ box, from, to: to + 300 });
    }
  }

  /**
   * The build has ended: the frames left are laid quickly (a short look at each), then the sounds, then someone
   * presses Export. Returns when the view can close.
   */
  finish(now: number): number {
    this.tick(now);
    this.wrapping = true;
    this.version++;
    this.team.speed = 2.4;
    const left = [...this.frames.values()]
      .filter((f) => !f.laid)
      .sort((a, b) => a.scene - b.scene || a.shot - b.shot);
    const per = Math.max(150, Math.min(700, 5000 / Math.max(1, left.length)));
    let at = Math.max(now, this.nextAt - HOLD_MS / 2);
    for (const f of left) {
      f.laid = true;
      const src = this.srcOf(f);
      if (f.background)
        this.add({
          track: "video",
          startMs: f.background.startMs,
          durationMs: f.background.durationMs,
          scene: f.scene,
          label: `${this.words.picture} ${f.scene}`,
          ...(src ? { src } : {}),
          frameKey: f.key,
          source: f.source,
          appearAt: at,
        });
      this.previewScenes.push({
        at,
        scene: f.scene,
        key: f.key,
        ...(src ? { src } : {}),
      });
      const span = this.spans.get(f.scene);
      if (
        span &&
        !this.clips.some((c) => c.track === "voice" && c.scene === f.scene)
      )
        this.add(
          {
            track: "voice",
            startMs: span.startMs,
            durationMs: span.durationMs,
            scene: f.scene,
            label: `${this.words.voice} ${f.scene}`,
            source: f.source,
            appearAt: at,
          },
          300,
        );
      for (const c of f.cutouts) {
        this.layers.push({
          scene: f.scene,
          key: f.key,
          box: c.box,
          character: 0,
          dropAt: at,
          source: f.source,
          ...(c.sprite ? { sprite: c.sprite } : {}),
          ...(c.crop ? { crop: c.crop } : {}),
        });
        this.add({
          track: "layer",
          startMs: c.startMs,
          durationMs: c.durationMs,
          scene: f.scene,
          label: this.words.character,
          source: f.source,
          appearAt: at,
        });
      }
      this.notes.push({
        from: at,
        to: at + per,
        text: this.note(f, true),
        done: true,
      });
      at += per;
    }
    for (const scene of [...this.extras.keys()]) this.layExtras(scene, at);
    if (!this.tailLaid) this.layTail(at);
    if (this.reviewWaiting) this.play(at + 200);
    if (this.exportAt === Number.MAX_SAFE_INTEGER) {
      const who = this.team.goTo(
        EDITOR_LAYOUT.exportButton,
        Math.max(at, this.team.busyUntil() - 1500),
        "arrow",
        "Exporter",
      );
      this.exportAt = this.team.pause(who, 160, "arrow", true);
    }
    // Each to its own station for a last click while "done" shows, then off the screen.
    if (!this.finaleSpan) {
      const after = Math.max(
        this.exportAt + 400,
        this.playback.end === Number.MAX_SAFE_INTEGER
          ? 0
          : this.playback.end + 200,
      );
      const { gathered, end } = this.team.finale(after);
      this.finaleSpan = { from: gathered - 300, to: end };
    }
    return this.finaleSpan.to + 300;
  }

  /** What the editor draws now (the same object while nothing changed). */
  plan(): EditorPlan {
    const total = this.totalMs();
    const key = `${this.version}|${total}`;
    if (this.cached?.key === key) return this.cached.plan;
    const plan = this.build(total);
    this.cached = { key, plan };
    return plan;
  }

  private build(total: number): EditorPlan {
    const toDisplay = (ms: number) => (ms / total) * VIDEO_SECONDS;
    const clips: ClipTiming[] = this.clips.map((c) => {
      const clip: EditorClip = {
        id: c.id,
        track: c.track,
        start: toDisplay(c.startMs),
        length: Math.max(0.15, toDisplay(c.durationMs)),
        label: c.label,
        ...(c.scene !== undefined
          ? { scene: Math.max(0, this.binIndex(c.scene)) }
          : {}),
        ...(c.src ? { src: c.src } : {}),
        ...(c.frameKey ? { frameKey: c.frameKey } : {}),
      };
      return {
        clip,
        appearAt: c.appearAt,
        fullAt: c.fullAt,
        selectedUntil: c.selectedUntil,
      };
    });
    const scenes = this.preview.scenes.slice(0, MAX_VIEW_SCENES).map((s) => {
      const span = this.spans.get(s.index)!;
      return {
        start: toDisplay(span.startMs),
        length: toDisplay(span.durationMs),
      };
    });
    const bin = <T extends { scene: number; source: Source }>({
      source: _source,
      ...x
    }: T) => ({ ...x, scene: Math.max(0, this.binIndex(x.scene)) });
    return {
      durationMs: Number.MAX_SAFE_INTEGER,
      timeScale: total / 1000 / VIDEO_SECONDS,
      introMs: this.team.introMs,
      cursors: this.team.cursors,
      clips,
      layers: this.layers.map(bin),
      titles: this.titles.map(bin),
      transitions: [],
      edits: this.edits,
      stages: [],
      playback: this.playback,
      exportAt: this.exportAt,
      scenes,
      previewScenes: this.previewScenes
        .map((p) => ({ ...p, scene: Math.max(0, this.binIndex(p.scene)) }))
        .sort((a, b) => a.at - b.at),
      notes: this.notes,
      ...(this.finaleSpan ? { finale: this.finaleSpan } : {}),
      activity: this.activity,
    };
  }
}

/** The build's stages in the order it reports them, with the per cent each starts at (`reportBuild` in the builder). */
export const LIVE_STAGES: { key: string; from: number }[] = [
  { key: "voice", from: 0 },
  { key: "pictures", from: 24 },
  { key: "labels", from: 30 },
  { key: "layers", from: 42 },
  { key: "motion", from: 55 },
  { key: "sounds", from: 78 },
  { key: "music", from: 84 },
  { key: "ambience", from: 88 },
  { key: "levels", from: 91 },
  { key: "text", from: 94 },
  { key: "review", from: 97 },
  { key: "export", from: 99 },
];

/** Each stage's progress (0..1) at the build's real per cent. */
export function liveStages(
  percent: number,
): { key: string; progress: number }[] {
  return LIVE_STAGES.map((s, i) => {
    const to = LIVE_STAGES[i + 1]?.from ?? 100;
    return {
      key: s.key,
      progress: Math.max(
        0,
        Math.min(1, (percent - s.from) / Math.max(1, to - s.from)),
      ),
    };
  });
}
