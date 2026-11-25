import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { plainImageQuery } from "../../../shared/image-query.js";
import { DEFAULT_FRAME_RATIO, RENDER_DIMENSIONS } from "../../../shared/frame-ratio.js";
import { realBackgroundGroups } from "../../../shared/real-backgrounds.js";
import type {
  AssetCandidate,
  RealBackgroundFindRequest,
  RealBackgroundFindResponse,
  User,
} from "../../../shared/types.js";
import { badCoverFit } from "../edit-plan/layout.js";
import { firstAvailableProvider, runTask, taskContextFor } from "../../services/ai/task.js";
import { findResearchSource } from "../../services/research/registry.js";
import { getVideo } from "../../services/db/videos-repo.js";
import { probeMedia } from "../../services/capcut/probe.js";
import { getScriptAnalysisById } from "../script/repo.js";
import { setSceneResource } from "./repo.js";
import { checkBackgroundPhotoTask } from "./tasks/check-background-photo.js";
import { searchQueryTask } from "./tasks/search-query.js";
import { downloadWebImage, saveWebImage } from "./web-image.js";

type Caller = Pick<User, "id" | "role">;

/** A background photo narrower than this goes soft on a 1080p frame. */
export const MIN_BACKGROUND_WIDTH = 1280;
/** Longest side kept: a 24-megapixel photo is no use to a 1080p video and slow to carry around. */
const MAX_SIDE = 2560;
/** Candidates tried per query before the next query. */
const CANDIDATES_PER_QUERY = 8;
/** What the search is told on top of the place: a wide, empty, clean photograph. */
const PHOTO_BRIEF = "Ảnh NGANG (landscape) tỉ lệ khoảng 16:9, độ phân giải cao (từ 1920 px chiều rộng), chụp thật nơi chốn, không có người, không chữ, không watermark, không logo.";

/** Whether a photo can be the frame's background: wide enough, and shaped like the frame (it is cropped to cover it). */
export function acceptsBackgroundPhoto(
  size: { width: number; height: number },
  canvas: { width: number; height: number },
): { ok: true } | { ok: false; reason: string } {
  if (!size.width || !size.height) return { ok: false, reason: "không đọc được kích thước" };
  if (size.width < MIN_BACKGROUND_WIDTH) return { ok: false, reason: `quá nhỏ (${size.width}×${size.height}, cần rộng từ ${MIN_BACKGROUND_WIDTH}px)` };
  if (badCoverFit(size, canvas)) return { ok: false, reason: `sai tỉ lệ khung (${size.width}×${size.height})` };
  return { ok: true };
}

function ffmpegRun(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", ["-y", "-loglevel", "error", ...args]);
    let err = "";
    child.stderr.on("data", (chunk: Buffer) => (err += chunk.toString()));
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(err.trim() || `ffmpeg exited ${code}`))));
  });
}

/**
 * The photo as a JPEG ready to be a background: turned upright by its EXIF orientation (ffmpeg applies it), no side
 * longer than MAX_SIDE (never enlarged), WebP/AVIF/PNG read the same way. Its true pixel size comes back with it.
 */
export async function normalizePhoto(image: { buffer: Buffer; mime: string }): Promise<{ buffer: Buffer; mime: string; width: number; height: number }> {
  const dir = await mkdtemp(join(tmpdir(), "sunbee-photo-"));
  try {
    const input = join(dir, "in.bin");
    const output = join(dir, "out.jpg");
    await writeFile(input, image.buffer);
    await ffmpegRun([
      "-i",
      input,
      "-vf",
      `scale=w=min(${MAX_SIDE}\\,iw):h=min(${MAX_SIDE}\\,ih):force_original_aspect_ratio=decrease`,
      "-frames:v",
      "1",
      "-q:v",
      "2",
      output,
    ]);
    const size = await probeMedia(output);
    return { buffer: await readFile(output), mime: "image/jpeg", width: size.width ?? 0, height: size.height ?? 0 };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * Finds a real photo for one real background: asks for a wide, empty photograph of the place, downloads the
 * candidates one by one and takes the FIRST that passes the checks (wide enough, shaped like the frame, and clean when an
 * AI looks at it: no logo, watermark, words or people) — never "the first one found" as the plain real-photo search does. It is saved to the library and picked for every scene that
 * shows the same background. Nothing passing: says why, picks nothing.
 */
export async function findRealBackground(caller: Caller, req: RealBackgroundFindRequest): Promise<RealBackgroundFindResponse> {
  const admin = caller.role === "admin";
  const video = getVideo(caller.id, admin, req.videoId);
  if (!video?.scriptVersionId) throw new Error("Video chưa có bản phân cảnh.");
  const version = getScriptAnalysisById(caller.id, admin, video.scriptVersionId);
  if (!version) throw new Error("Không tìm thấy bản phân cảnh của video này.");
  const group = realBackgroundGroups(version.scenes).find((g) => g.slots.some((s) => s.assetId === req.assetId));
  if (!group) throw new Error("Tài nguyên này không phải nền ảnh thật.");

  const ctx = taskContextFor(caller.id);
  const provider = firstAvailableProvider(ctx);
  const source = findResearchSource("claude-image-search");
  if (!source || !provider) throw new Error("Cần thiết lập Anthropic API key để tìm ảnh trên web.");
  const scene = version.scenes.find((s) => s.index === group.slots[0]!.sceneIndex);
  const sceneContext = scene ? `${scene.content} | ${scene.visualDescription}`.slice(0, 600) : undefined;
  const canvas = RENDER_DIMENSIONS[video.frameRatio ?? DEFAULT_FRAME_RATIO];

  // Short queries for the place (AI when there is a key), each told what kind of photograph is wanted.
  const place = `${group.place}${group.angle ? `, ${group.angle}` : ""}`;
  let queries: string[] = [];
  try {
    queries = await runTask(searchQueryTask, { description: place, sceneContext, mediaType: "image", provider }, ctx);
  } catch {
    // The plain query below stands in.
  }
  if (queries.length === 0) queries = [plainImageQuery(place)];

  let tried = 0;
  const reasons: string[] = [];
  for (const query of queries.slice(0, 2)) {
    let candidates: AssetCandidate[];
    try {
      const found = await source.search(
        { query: `${query}. ${PHOTO_BRIEF}`, mediaType: "image" },
        { userId: caller.id, isAdmin: admin, apiKey: undefined, ai: ctx, description: place, sceneContext, frameRatio: video.frameRatio ?? DEFAULT_FRAME_RATIO },
      );
      candidates = found.candidates;
    } catch (err) {
      reasons.push(err instanceof Error ? err.message : String(err));
      continue;
    }
    for (const candidate of candidates.filter((c) => c.mediaType === "image" && c.url).slice(0, CANDIDATES_PER_QUERY)) {
      tried += 1;
      try {
        const photo = await normalizePhoto(await downloadWebImage(candidate.url!));
        const check = acceptsBackgroundPhoto(photo, canvas);
        if (!check.ok) {
          reasons.push(check.reason);
          continue;
        }
        // A real background never carries someone else's mark: the photo is looked at (logo, watermark, words, people…).
        const verdict = await runTask(checkBackgroundPhotoTask, { image: `data:${photo.mime};base64,${photo.buffer.toString("base64")}`, place, provider }, ctx);
        if (!verdict.clean) {
          reasons.push(`ảnh không sạch: ${verdict.problems.slice(0, 2).join(", ")}`);
          continue;
        }
        const saved = await saveWebImage(caller, photo, {
          name: `${group.code} ${place}`.slice(0, 120),
          tags: ["nen-anh-that", "tim-tu-dong"],
          description: `Nền ảnh thật: ${place}. Nguồn: ${candidate.pageUrl ?? candidate.url}`,
        });
        const fileUrl = `/api/files/${saved.fileId}`;
        const pick: AssetCandidate = {
          sourceKey: "library",
          externalId: saved.id,
          mediaType: "image",
          title: saved.name,
          previewUrl: fileUrl,
          url: fileUrl,
          description: saved.description,
        };
        // The same background in several scenes is one picture: every slot gets it.
        for (const slot of group.slots) {
          setSceneResource(caller.id, { videoId: req.videoId, assetId: slot.assetId, assetDescription: group.description, candidate: pick });
        }
        return { found: true, tried, width: photo.width, height: photo.height, candidate: pick };
      } catch (err) {
        reasons.push(err instanceof Error ? err.message : String(err));
      }
    }
  }
  return { found: false, tried, reason: reasons.length ? [...new Set(reasons)].slice(0, 3).join("; ") : "Không tìm được ảnh phù hợp." };
}
