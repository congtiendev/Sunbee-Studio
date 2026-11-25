import { Router } from "express";
import multer from "multer";
import { requireAuth } from "../../middleware/require-auth.js";
import type {
  NarrationRequest,
  VoicePreviewRequest,
} from "../../../shared/types.js";
import {
  installPreset,
  listPresets,
  presetExists,
  previewPreset,
} from "../../services/voice/presets.js";
import { createLocalVoiceEngine } from "../../services/voice/providers/local-engine.js";
import { deleteFile, getFileForUser, saveFile } from "../../services/storage/files.js";
import {
  createVoiceProfile,
  deleteVoiceProfile,
  favoriteKeyOf,
  getVoiceProfile,
  listVoiceProfilesWithFavorites,
  renameVoiceProfile,
  setVoiceFavorite,
} from "./repo.js";
import { canAccessVideo } from "../../services/db/videos-repo.js";
import { generateNarration, listVoiceoverLines } from "./narration.js";

/** Voice library: voices picked from the built-in catalog, for lồng tiếng. */
const router = Router();

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

router.get("/profiles", requireAuth, (req, res) => {
  res.json(listVoiceProfilesWithFavorites(req.user!.id));
});

/** A reference recording is a few seconds to a minute of speech: small files only. */
const MAX_SAMPLE_BYTES = 20 * 1024 * 1024;
const SAMPLE_EXTENSIONS = /\.(wav|mp3|m4a|ogg|flac|aac)$/i;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_SAMPLE_BYTES } });

/** The name a person typed, trimmed; throws a readable error when it's empty or too long. */
function cleanName(value: unknown): string {
  const name = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  if (!name) throw new Error("Tên giọng không được để trống.");
  if (name.length > 80) throw new Error("Tên giọng quá dài (tối đa 80 ký tự).");
  return name;
}

/** Multer decodes multipart file names as Latin-1; the browser sent UTF-8. */
function decodeFilename(name: string): string {
  return Buffer.from(name, "latin1").toString("utf8");
}

/** POST /profiles (multipart: name, file) — a voice cloned from the user's own recording. */
router.post(
  "/profiles",
  requireAuth,
  (req, res, next) => {
    upload.single("file")(req, res, (err: unknown) => {
      if (err) {
        res.status(400).json({
          error: err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE" ? `File quá lớn. Giới hạn ${MAX_SAMPLE_BYTES / 1024 / 1024}MB.` : errorMessage(err),
        });
        return;
      }
      next();
    });
  },
  async (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: "Chưa chọn file ghi âm mẫu." });
      return;
    }
    const filename = decodeFilename(req.file.originalname);
    if (!SAMPLE_EXTENSIONS.test(filename)) {
      res.status(400).json({ error: "Chỉ nhận file âm thanh: wav, mp3, m4a, ogg, flac, aac." });
      return;
    }
    try {
      const name = cleanName((req.body as { name?: unknown }).name ?? filename.replace(/\.[^.]+$/, ""));
      const stored = await saveFile(req.user!.id, "voice-sample", req.file.buffer, filename, req.file.mimetype);
      res.json(createVoiceProfile(req.user!.id, name, stored.id));
    } catch (err) {
      res.status(400).json({ error: errorMessage(err) });
    }
  },
);

/** PATCH /profiles/:id { name } — renames a voice. */
router.patch("/profiles/:id", requireAuth, (req, res) => {
  try {
    const profile = renameVoiceProfile(req.user!.id, req.params.id as string, cleanName((req.body as { name?: unknown }).name));
    if (!profile) {
      res.status(404).json({ error: "Không tìm thấy giọng nói này." });
      return;
    }
    res.json(profile);
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

/** PUT /profiles/:id/favorite { favorite } — stars or unstars one of the user's voices. */
router.put("/profiles/:id/favorite", requireAuth, (req, res) => {
  const profile = getVoiceProfile(req.user!.id, req.params.id as string);
  if (!profile) {
    res.status(404).json({ error: "Không tìm thấy giọng nói này." });
    return;
  }
  const favorite = (req.body as { favorite?: unknown }).favorite === true;
  setVoiceFavorite(req.user!.id, favoriteKeyOf(profile), favorite);
  res.json({ ...profile, favorite });
});

/** PUT /presets/:id/favorite { favorite } — stars or unstars a catalog voice, installed or not. */
router.put("/presets/:id/favorite", requireAuth, async (req, res) => {
  const presetId = req.params.id as string;
  if (!(await presetExists(presetId))) {
    res.status(404).json({ error: "Không tìm thấy giọng này trong catalog." });
    return;
  }
  const favorite = (req.body as { favorite?: unknown }).favorite === true;
  setVoiceFavorite(req.user!.id, `preset:${presetId}`, favorite);
  res.json({ id: presetId, favorite });
});

router.delete("/profiles/:id", requireAuth, async (req, res) => {
  const fileId = deleteVoiceProfile(req.user!.id, req.params.id as string);
  if (fileId === undefined) {
    res.status(404).json({ error: "Không tìm thấy giọng nói này." });
    return;
  }
  if (fileId)
    await deleteFile(req.user!.id, req.user!.role === "admin", fileId);
  res.json({ ok: true });
});

router.post("/profiles/:id/preview", requireAuth, async (req, res) => {
  const profile = getVoiceProfile(req.user!.id, req.params.id as string);
  if (!profile) {
    res.status(404).json({ error: "Không tìm thấy giọng nói này." });
    return;
  }
  const { text } = req.body as VoicePreviewRequest;
  if (!text?.trim()) {
    res.status(400).json({ error: "Vui lòng nhập văn bản để đọc thử." });
    return;
  }
  try {
    // A catalog voice that ships as a reference sample (presets/manifest.json) reads from it.
    let sampleAudioPath: string | undefined;
    if (profile.sampleFileId) {
      const sample = getFileForUser(
        req.user!.id,
        req.user!.role === "admin",
        profile.sampleFileId,
      );
      if (!sample) throw new Error("Không tìm thấy file mẫu giọng nói.");
      sampleAudioPath = sample.absolutePath;
    }
    const wav = await createLocalVoiceEngine().synthesize({
      text: text.trim(),
      sampleAudioPath,
      presetVoiceId: profile.presetVoiceId,
    });
    res.setHeader("Content-Type", "audio/wav");
    res.send(wav);
  } catch (err) {
    res.status(502).json({ error: errorMessage(err) });
  }
});

router.get("/presets", requireAuth, async (req, res) => {
  try {
    res.json(await listPresets(req.user!.id));
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

router.post("/presets/:id/install", requireAuth, async (req, res) => {
  try {
    res.json(await installPreset(req.user!.id, req.params.id as string));
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

/** Reads `text` aloud in a catalog voice, before installing it. */
router.post("/presets/:id/preview", requireAuth, async (req, res) => {
  const { text } = req.body as VoicePreviewRequest;
  if (!text?.trim()) {
    res.status(400).json({ error: "Vui lòng nhập câu mẫu để đọc thử." });
    return;
  }
  try {
    const wav = await previewPreset(req.params.id as string, text.trim());
    if (!wav) {
      res
        .status(404)
        .json({ error: "Không tìm thấy giọng này trong catalog." });
      return;
    }
    res.setHeader("Content-Type", "audio/wav");
    res.send(wav);
  } catch (err) {
    res.status(502).json({ error: errorMessage(err) });
  }
});

// ---------- a video's narration, read aloud scene by scene ----------

router.get("/videos/:videoId/narration", requireAuth, (req, res) => {
  const videoId = req.params.videoId as string;
  if (!canAccessVideo(req.user!.id, req.user!.role === "admin", videoId)) {
    res.status(404).json({ error: "Không tìm thấy video." });
    return;
  }
  res.json([...listVoiceoverLines(videoId).values()]);
});

/** Generates (or keeps, when unchanged) each scene's narration audio in the chosen voice. */
router.post("/videos/:videoId/narration", requireAuth, async (req, res) => {
  try {
    res.json(
      await generateNarration(
        req.user!,
        req.params.videoId as string,
        req.body as NarrationRequest,
      ),
    );
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

export default router;
