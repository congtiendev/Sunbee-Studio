import { spawn } from "node:child_process";

/**
 * How alike the exported MP4 is to the template's preview video (skill capcut-templates §7): ffmpeg's SSIM, frame by
 * frame, both small and grey at 10 fps; the median of the frames. ~0.93 = the same edit after CapCut's re-encode.
 */

const COMPARE_PX = 360;
const FPS = 10;

export async function ssimMedian(
  a: string,
  b: string,
): Promise<{ median: number | null; samples: number }> {
  const values = await new Promise<number[]>((resolve) => {
    const child = spawn("ffmpeg", [
      "-hide_banner",
      "-nostats",
      "-i",
      a,
      "-i",
      b,
      "-lavfi",
      `[0:v]fps=${FPS},scale=${COMPARE_PX}:-2,format=gray[x];[1:v]fps=${FPS},scale=${COMPARE_PX}:-2,format=gray[y];[x][y]scale2ref[x2][y2];[x2][y2]ssim=stats_file=-`,
      "-f",
      "null",
      "-",
    ]);
    let out = "";
    child.stdout.on("data", (d) => (out += String(d)));
    child.stderr.on("data", () => {});
    child.on("error", () => resolve([]));
    child.on("close", () =>
      resolve(
        [...out.matchAll(/All:([\d.]+)/g)]
          .map((m) => Number(m[1]))
          .filter((n) => Number.isFinite(n)),
      ),
    );
  });
  if (values.length === 0) return { median: null, samples: 0 };
  const sorted = [...values].sort((x, y) => x - y);
  return {
    median: Math.round(sorted[Math.floor(sorted.length / 2)]! * 1000) / 1000,
    samples: values.length,
  };
}
