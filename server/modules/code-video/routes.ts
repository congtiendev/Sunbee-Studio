import { Router, type Request, type Response } from "express";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isCartoonStyle, isPaperStyle } from "../../../shared/code-styles.js";
import type { CartoonBuildRequest, CartoonFilmState } from "../../../shared/cartoon-film.js";
import type { PaperBuildRequest, PaperFilmState } from "../../../shared/paper-film.js";
import { requireVideoAccess } from "../../middleware/require-access.js";
import { requireAuth } from "../../middleware/require-auth.js";
import { getVideo } from "../../services/db/videos-repo.js";
import { loadPlanSetup } from "../edit-plan/plan-setup.js";
import { loadSavedPlan } from "../edit-plan/saved-plans.js";
import { assembleCartoonFilm } from "./cartoon/assemble.js";
import { cartoonJob, startCartoonBuild } from "./cartoon/job.js";
import { cartoonScenes } from "./cartoon/film.js";
import { DEFAULT_FRAME_RATIO } from "../../../shared/frame-ratio.js";
import { cartoonReady, clipFile as cartoonClipFile } from "./cartoon/kit.js";
import { filmScenes } from "./paper/assemble.js";
import { clipFile, paperScenes, stillFile } from "./paper/film.js";
import { paperJob, startPaperBuild } from "./paper/job.js";
import { paperReady, sceneDir } from "./paper/kit.js";
import { stylePreviewsDir } from "./paths.js";

const router = Router();

/** GET /api/code-video/status — whether this machine can film a code video (Chrome and the skill papercraft). */
router.get("/status", requireAuth, (_req, res) => {
  res.json({ ready: paperReady() });
});

/** Previews of the styles that come with the code (the painter's are set up under `data/`). */
const BUNDLED_PREVIEWS = fileURLToPath(new URL("./paper/preview/", import.meta.url));

/**
 * The video of `videoId` (access already checked) when it is a code video drawn in pop-up paper; else answers 400 and
 * returns null — a video in another style keeps its own film, never filmed over.
 */
function codeVideoOf(req: Request, res: Response, videoId: unknown): string | null {
  if (typeof videoId !== "string" || !videoId) {
    res.status(400).json({ error: "Thiếu video." });
    return null;
  }
  const video = getVideo(req.user!.id, req.user!.role === "admin", videoId);
  if (video?.videoFormat !== "code" || !isPaperStyle(video.codeStyle)) {
    res.status(400).json({ error: "Video này không chọn phong cách Giấy pop-up." });
    return null;
  }
  return videoId;
}

async function stateOf(req: Request, videoId: string): Promise<PaperFilmState> {
  const { version } = loadPlanSetup(req.user!, videoId);
  const ratio = getVideo(req.user!.id, req.user!.role === "admin", videoId)?.frameRatio ?? DEFAULT_FRAME_RATIO;
  return { ratio, scenes: await paperScenes(videoId, version.scenes), job: paperJob(videoId), filmScenes: await filmScenes(videoId) };
}

/** GET /api/code-video/paper?videoId= — each scene's storyboard and film, and the running job. */
router.get("/paper", requireAuth, requireVideoAccess, async (req, res) => {
  const videoId = codeVideoOf(req, res, req.query.videoId);
  if (!videoId) return;
  try {
    res.json(await stateOf(req, videoId));
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

/** POST /api/code-video/paper/build — films the asked scenes in the background, then puts the film together. */
router.post("/paper/build", requireAuth, requireVideoAccess, async (req, res) => {
  const body = req.body as Partial<PaperBuildRequest>;
  const videoId = codeVideoOf(req, res, body.videoId);
  if (!videoId) return;
  const scenes = Array.isArray(body.scenes) ? body.scenes.filter((n) => Number.isInteger(n)) : [];
  const note = typeof body.note === "string" ? body.note.trim() : "";
  try {
    loadPlanSetup(req.user!, videoId);
    startPaperBuild(req.user!, videoId, { scenes, redo: body.redo === true, ...(note ? { note } : {}) });
    res.json(await stateOf(req, videoId));
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

/** GET /api/code-video/paper/media?videoId=&scene=&file= — a filmed scene's clip (`clip`) or a shot's still (its number). */
router.get("/paper/media", requireAuth, requireVideoAccess, (req, res) => {
  const videoId = codeVideoOf(req, res, req.query.videoId);
  if (!videoId) return;
  const scene = Number(req.query.scene);
  const file = String(req.query.file);
  if (!Number.isInteger(scene) || scene < 0 || !/^(clip|sheet|\d{1,3})$/.test(file)) {
    res.status(404).end();
    return;
  }
  const path = file === "clip" ? clipFile(videoId, scene) : file === "sheet" ? join(sceneDir(videoId, scene), "sheet.jpg") : stillFile(videoId, scene, Number(file));
  res.sendFile(path, { dotfiles: "allow" }, (err) => {
    if (err && !res.headersSent) res.status(404).end();
  });
});

/** The video of `videoId` (access already checked) when it is a code video drawn in "Hoạt hình"; else 400 and null. */
function cartoonVideoOf(req: Request, res: Response, videoId: unknown): string | null {
  if (typeof videoId !== "string" || !videoId) {
    res.status(400).json({ error: "Thiếu video." });
    return null;
  }
  const video = getVideo(req.user!.id, req.user!.role === "admin", videoId);
  if (video?.videoFormat !== "code" || !isCartoonStyle(video.codeStyle)) {
    res.status(400).json({ error: "Video này không chọn phong cách Hoạt hình." });
    return null;
  }
  return videoId;
}

function cartoonState(req: Request, videoId: string): Promise<CartoonFilmState> {
  const { version } = loadPlanSetup(req.user!, videoId);
  const ratio = getVideo(req.user!.id, req.user!.role === "admin", videoId)?.frameRatio ?? DEFAULT_FRAME_RATIO;
  return cartoonScenes(videoId, version.scenes, ratio).then((scenes) => ({ scenes, ratio, job: cartoonJob(videoId), ready: cartoonReady() }));
}

/** GET /api/code-video/cartoon?videoId= — each scene's drawing and the running job. */
router.get("/cartoon", requireAuth, requireVideoAccess, async (req, res) => {
  const videoId = cartoonVideoOf(req, res, req.query.videoId);
  if (!videoId) return;
  try {
    res.json(await cartoonState(req, videoId));
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

/** POST /api/code-video/cartoon/build — draws the asked scenes in the background (words → program → check → look → clip). */
router.post("/cartoon/build", requireAuth, requireVideoAccess, async (req, res) => {
  const body = req.body as Partial<CartoonBuildRequest>;
  const videoId = cartoonVideoOf(req, res, body.videoId);
  if (!videoId) return;
  const scenes = Array.isArray(body.scenes) ? body.scenes.filter((n) => Number.isInteger(n)) : [];
  const note = typeof body.note === "string" ? body.note.trim() : "";
  try {
    const planOnly = body.planOnly === true;
    if (!planOnly && !cartoonReady()) throw new Error("Máy này chưa vẽ được phim hoạt hình: thiếu bộ vẽ hoặc Python.");
    // A video that already has drawings made another way (its saved plan lists `art-…` media) is never drawn over.
    const saved = await loadSavedPlan(videoId);
    if (saved && /"id":"art-\d+-\d+-/.test(JSON.stringify(saved.plan.timeline))) throw new Error("Video này đã có hình vẽ làm theo cách khác: không vẽ chồng lên.");
    loadPlanSetup(req.user!, videoId);
    startCartoonBuild(req.user!, videoId, { scenes, redo: body.redo === true, ...(note ? { note } : {}), ...(planOnly ? { planOnly } : {}) });
    res.json(await cartoonState(req, videoId));
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

/** POST /api/code-video/cartoon/assemble — puts the drawn scenes into the film "Dựng" opens (voice, the sound step's effects, subtitles). */
router.post("/cartoon/assemble", requireAuth, requireVideoAccess, async (req, res) => {
  const videoId = cartoonVideoOf(req, res, (req.body as { videoId?: unknown }).videoId);
  if (!videoId) return;
  try {
    res.json(await assembleCartoonFilm(req.user!, videoId));
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

/** GET /api/code-video/cartoon/media?videoId=&scene= — a drawn scene's clip (picture only). */
router.get("/cartoon/media", requireAuth, requireVideoAccess, async (req, res) => {
  const videoId = cartoonVideoOf(req, res, req.query.videoId);
  if (!videoId) return;
  const scene = Number(req.query.scene);
  if (!Number.isInteger(scene) || scene < 0) {
    res.status(404).end();
    return;
  }
  try {
    res.sendFile(cartoonClipFile(videoId, scene), { dotfiles: "allow" }, (err) => {
      if (err && !res.headersSent) res.status(404).end();
    });
  } catch {
    res.status(404).end();
  }
});

/** GET /api/code-video/style-previews/:name — a drawing style's still (`.webp`) or clip (`.mp4`) for the style picker. */
router.get("/style-previews/:name", requireAuth, (req, res) => {
  const name = String(req.params.name);
  if (!/^[\w-]+\.(webp|mp4)$/.test(name)) {
    res.status(404).end();
    return;
  }
  const root = existsSync(join(BUNDLED_PREVIEWS, name)) ? BUNDLED_PREVIEWS : stylePreviewsDir();
  res.sendFile(name, { root, maxAge: "1d" }, (err) => {
    if (err && !res.headersSent) res.status(404).end();
  });
});

export default router;
