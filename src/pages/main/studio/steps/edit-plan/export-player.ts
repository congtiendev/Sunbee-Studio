import { claimSound, soundGroup } from "@/lib/sound-focus";
import { audioContext } from "./editor-audio";

/** The editor's sounds (its own mix and the CapCut export) play as one (`lib/sound-focus.ts`). */
const EDITOR_SOUND_GROUP = "studio-editor";
import { TimelinePlayer, type PlannedSound } from "./editor-playback";

/** Past a frame's start, under one frame (30 fps): a seek to a cut lands on the new shot's first frame. */
const FRAME_NUDGE_MS = 20;

/**
 * A video CapCut exported, played as the editor's source: its picture and its sound are the real render. It plays the
 * stretch of the editor's timeline from `offsetMs` (where its first scene starts) for as long as the file lasts.
 */
class ExportVideo {
  readonly video: HTMLVideoElement;
  private meter: AnalyserNode | null = null;
  private samples: Float32Array<ArrayBuffer> | null = null;
  readonly offsetMs: number;

  constructor(url: string, offsetMs: number, onChange: () => void) {
    this.offsetMs = offsetMs;
    const video = soundGroup(document.createElement("video"), EDITOR_SOUND_GROUP);
    video.preload = "auto";
    video.playsInline = true;
    video.className = "size-full object-contain";
    video.addEventListener("loadedmetadata", onChange);
    video.addEventListener("error", onChange);
    video.src = url;
    this.video = video;
  }

  /** How long the file lasts (ms); 0 until it is known. */
  get durationMs(): number {
    return Number.isFinite(this.video.duration)
      ? this.video.duration * 1000
      : 0;
  }

  /** Whether the timeline moment `ms` falls inside the file (false until its length is known, or when it can't load). */
  covers(ms: number): boolean {
    return (
      !this.video.error &&
      this.durationMs > 0 &&
      ms >= this.offsetMs &&
      ms < this.offsetMs + this.durationMs - 30
    );
  }

  now(): number {
    return this.offsetMs + this.video.currentTime * 1000;
  }

  level(): number {
    if (!this.meter || !this.samples || this.video.paused) return 0;
    this.meter.getFloatTimeDomainData(this.samples);
    let peak = 0;
    for (const v of this.samples) peak = Math.max(peak, Math.abs(v));
    return Math.min(1, peak * 1.4);
  }

  seek(ms: number): void {
    // A cut falls between frames (30 fps: a shot at 168 666 ms starts on the frame shown from 168.6667 s): the browser
    // shows the frame whose time is at or before the one asked, so a seek right onto a cut showed the LAST frame of the
    // shot before it (26/11/2026: "bấm vào shot … cho ra ảnh khác"). Asked a little inside the frame instead.
    if (this.durationMs > 0)
      this.video.currentTime = Math.max(
        0,
        Math.min(this.durationMs / 1000 - 0.05, (ms - this.offsetMs + FRAME_NUDGE_MS) / 1000),
      );
  }

  async play(ms: number): Promise<void> {
    const ctx = audioContext();
    if (ctx.state !== "running") await ctx.resume();
    if (!this.meter) {
      // Through the editor's audio graph, so the meters can read the render's sound.
      this.meter = ctx.createAnalyser();
      this.meter.fftSize = 512;
      this.samples = new Float32Array(this.meter.fftSize);
      const source = ctx.createMediaElementSource(this.video);
      source.connect(this.meter);
      this.meter.connect(ctx.destination);
    }
    this.seek(ms);
    await this.video.play().catch(() => undefined);
  }

  pause(): void {
    this.video.pause();
  }

  dispose(): void {
    this.video.pause();
    this.video.removeAttribute("src");
    this.video.load();
    this.video.remove();
  }
}

/**
 * The editor's player: the CapCut export wherever one covers the playhead (and it is preferred), the editor's own build
 * (its pictures drawn from the plan, its sounds mixed in the browser) everywhere else — so a video exported for only
 * some of its scenes still plays through. It has the shape of `TimelinePlayer`; `sync()` is called while it plays and
 * hands the sound from one source to the other at the edge of the export.
 */
export class EditorPlayer {
  private readonly build = new TimelinePlayer([]);
  private exported: ExportVideo | null = null;
  private prefer = true;
  private active: "build" | "export" = "build";
  /** Playing, as the user asked (the file ending or a source change doesn't clear it). */
  private running = false;
  private listener: () => void = () => undefined;
  /** Lets go of the app's sound (`claimSound`). */
  private release: () => void = () => undefined;

  /** `fn` is called when something the view shows changed on its own (the file's length arrived). */
  listen(fn: () => void): void {
    this.listener = fn;
  }

  get playing(): boolean {
    return this.running;
  }

  /** The video element of the export, to put in the monitor; null without one. */
  get video(): HTMLVideoElement | null {
    return this.exported?.video ?? null;
  }

  /** Whether the export has `ms` in it (whatever is preferred). */
  coversAt(ms: number): boolean {
    return this.exported?.covers(ms) ?? false;
  }

  /** Whether the CapCut export is what shows and sounds at `ms`. */
  exportAt(ms: number): boolean {
    return this.prefer && this.exported !== null && this.exported.covers(ms);
  }

  /** Uses this exported video (its first scene starts at `offsetMs` of the timeline); null to use none. */
  setExport(url: string | null, offsetMs = 0): void {
    const at = this.now();
    const was = this.running;
    this.exported?.dispose();
    this.exported = url
      ? new ExportVideo(url, offsetMs, () => this.listener())
      : null;
    this.active = "build";
    this.build.seek(at);
    if (was) void this.play(at);
    this.listener();
  }

  /** Prefer the CapCut export (true) or the editor's own build (false). */
  setPrefer(prefer: boolean): void {
    this.prefer = prefer;
    const at = this.now();
    if (this.running) void this.play(at);
    else this.active = this.exportAt(at) ? "export" : "build";
    this.listener();
  }

  /** New sounds for the build's own mix (an edit staged); the export's sound is the render's. */
  setSounds(sounds: PlannedSound[]): void {
    this.build.setSounds(sounds);
  }

  now(): number {
    return this.active === "export" && this.exported
      ? this.exported.now()
      : this.build.now();
  }

  level(): number {
    return this.active === "export" && this.exported
      ? this.exported.level()
      : this.build.level();
  }

  async play(fromMs: number): Promise<void> {
    this.running = true;
    // While it plays the editor owns the sound: another sound starting anywhere pauses it (`lib/sound-focus.ts`).
    this.release();
    this.release = claimSound(EDITOR_SOUND_GROUP, () => {
      this.pause();
      this.listener();
    });
    if (this.exportAt(fromMs)) {
      this.active = "export";
      this.build.pause();
      await this.exported!.play(fromMs);
    } else {
      this.active = "build";
      this.exported?.pause();
      await this.build.play(fromMs);
    }
  }

  pause(): void {
    const at = this.now();
    this.running = false;
    this.release();
    this.build.pause();
    this.exported?.pause();
    // Both sources stand where the playhead is, so a later change of source starts from the right place (the export
    // that was playing already is: seeking it again would nudge it a frame on at every pause).
    this.build.seek(at);
    if (this.active !== "export" && this.exported?.covers(at)) this.exported.seek(at);
  }

  seek(ms: number): void {
    if (this.running) {
      void this.play(ms);
      return;
    }
    this.active = this.exportAt(ms) ? "export" : "build";
    this.build.seek(ms);
    if (this.exported?.covers(ms)) this.exported.seek(ms);
  }

  /** While playing: at the edge of the export the other source takes over. */
  sync(): void {
    if (!this.running) return;
    const at = this.now();
    if ((this.active === "export") !== this.exportAt(at)) void this.play(at);
  }

  dispose(): void {
    this.running = false;
    this.build.dispose();
    this.exported?.dispose();
    this.exported = null;
  }
}
