import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

/** The script (`eraser.py`, Python + OpenCV), found from the app's folder like the skills are. */
const SCRIPT = () => resolve(process.cwd(), "server", "modules", "image-tools", "eraser.py");
/** Sunbee's own Python in data/python (set up by scripts/setup-image-tools.ts), else SUNBEE_PYTHON, else the system's. */
const PYTHON = () => {
  if (process.env.SUNBEE_PYTHON) return process.env.SUNBEE_PYTHON;
  const own = resolve(process.cwd(), "data", "python", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
  return existsSync(own) ? own : process.platform === "win32" ? "python" : "python3";
};

/** Runs one command of the image tools script; its answer, or an error that says what is missing. */
export function runImageTool<T>(request: Record<string, unknown>): Promise<T> {
  return new Promise((done, fail) => {
    const child = spawn(PYTHON(), [SCRIPT()], { stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk: Buffer) => (out += chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => (err += chunk.toString()));
    child.on("error", () =>
      fail(new Error("Công cụ ảnh cần Python 3 trên máy (đặt SUNBEE_PYTHON nếu Python ở chỗ khác).")),
    );
    child.on("close", () => {
      if (/No module named '(cv2|numpy|torch|segment_anything)'/.test(err) || /missing (LaMa|SAM) model/.test(out)) {
        fail(new Error("Công cụ ảnh chưa được cài trên máy này: chạy npx tsx scripts/setup-image-tools.ts (một lần)."));
        return;
      }
      try {
        const answer = JSON.parse(out) as { ok: boolean; error?: string } & T;
        if (!answer.ok) fail(new Error(`Công cụ ảnh lỗi: ${answer.error ?? "không rõ"}`));
        else done(answer);
      } catch {
        fail(new Error(`Công cụ ảnh lỗi: ${(err || out).trim().slice(-300) || "không có kết quả"}`));
      }
    });
    child.stdin.end(JSON.stringify(request));
  });
}
