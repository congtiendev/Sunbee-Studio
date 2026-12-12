import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

/** A song's beat grid as `beats.py` hears it (seconds of the song file). */
export interface SongBeats {
  duration: number;
  tempo: number;
  beats: number[];
  /** Which of the first 4 beats starts a bar (0–3). */
  downbeat: number;
  /** Loudness between one beat and the next, 0–1. */
  energy: number[];
  /** Where the sound starts. */
  start: number;
}

const SCRIPT = () =>
  resolve(
    process.cwd(),
    "server",
    "modules",
    "capcut-templates",
    "auto",
    "beats.py",
  );
/** Sunbee's own Python in data/python (numpy), else SUNBEE_PYTHON, else the system's — as the image tools. */
const PYTHON = () => {
  if (process.env.SUNBEE_PYTHON) return process.env.SUNBEE_PYTHON;
  const own = resolve(
    process.cwd(),
    "data",
    "python",
    process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
  );
  return existsSync(own)
    ? own
    : process.platform === "win32"
      ? "python"
      : "python3";
};

/** The beats of a song (any audio or video file ffmpeg reads). */
export function songBeats(file: string): Promise<SongBeats> {
  return new Promise((done, fail) => {
    const child = spawn(PYTHON(), [SCRIPT()], {
      stdio: ["pipe", "pipe", "pipe"],
    });
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk: Buffer) => (out += chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => (err += chunk.toString()));
    child.on("error", () =>
      fail(
        new Error(
          "Dò nhịp cần Python 3 có numpy (đặt SUNBEE_PYTHON nếu Python ở chỗ khác).",
        ),
      ),
    );
    child.on("close", () => {
      const line = out.trim().split(/\r?\n/).pop() ?? "";
      try {
        const answer = JSON.parse(line) as SongBeats & { error?: string };
        if (answer.error) return fail(new Error(answer.error));
        if (!Array.isArray(answer.beats) || answer.beats.length < 8)
          return fail(new Error("Không nghe ra nhịp của bài nhạc này."));
        done(answer);
      } catch {
        // `SystemExit(json)` prints its message on stderr.
        const said = err.trim().split(/\r?\n/).pop() ?? "";
        try {
          const e = JSON.parse(said) as { error?: string };
          if (e.error) return fail(new Error(e.error));
        } catch {
          /* not JSON */
        }
        fail(new Error(`Dò nhịp lỗi: ${said || "không có kết quả"}`));
      }
    });
    child.stdin.end(JSON.stringify({ path: file, ffmpeg: "ffmpeg" }) + "\n");
  });
}

/** Every 4th beat from the downbeat: the bar starts. */
export function barStarts(beats: number[], downbeat: number): number[] {
  return beats.filter((_, i) => i >= downbeat && (i - downbeat) % 4 === 0);
}
