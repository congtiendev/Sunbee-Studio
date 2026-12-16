import { Router } from "express";
import type {
  CapcutTemplateAddRequest,
  CapcutTemplateBuildRequest,
} from "../../../shared/capcut-templates.js";
import { requireCapcut } from "../../services/capcut/support.js";
import { cleanCoverImage } from "../../../shared/capcut-templates.js";
import { requireAuth } from "../../middleware/require-auth.js";
import {
  cancelLogin,
  connectionOf,
  startLogin,
  ThreadsBusyError,
} from "../threads-video/browser.js";
import {
  downloadInstagramItems,
  InstagramError,
  instagramThumbPath,
  readInstagramPost,
} from "./instagram.js";
import {
  blockPhoto,
  installPhoto,
  PhotoCatalogError,
  photoOffers,
  photoThumbPath,
} from "./photo-catalog.js";
import { liveOf } from "./progress.js";
import {
  openPublishForm,
  PublishError,
  suggestPublishInfo,
} from "./publish.js";
import { TemplateLinkError } from "./resolve.js";
import { frameOf, waveformOf } from "./timeline-media.js";
import { cleanCover } from "./cover.js";
import { cleanMusic, cleanVoice, templateTake } from "./voice.js";
import { coverFontFile } from "./draft-writer.js";
import {
  AutoTemplateError,
  buildVideo,
  deleteBuild,
  ensureMadeTemplates,
  exportBuild,
  listBuilds,
  listStyles,
  makeAutoTemplates,
  openBuild,
  styleCover,
} from "./auto/service.js";
import type { AutoTemplateRequest } from "../../../shared/capcut-templates.js";
import {
  addTemplate,
  coverPictureFile,
  buildProject,
  pullFromCapcut,
  updateProject,
  deleteTemplate,
  exportAndCheck,
  getTemplate,
  listTemplates,
  recheckCache,
  listVersions,
  renderProject,
  saveDraft,
  duplicateTemplate,
  renameTemplate,
  peekTemplate,
  templateDir,
  templateFile,
  templateFiles,
} from "./service.js";

const router = Router();
// Off without CapCut, except the two the rest of the app borrows: Instagram pictures (media library) and the fonts a
// code video draws its words with.
router.use((req, res, next) => {
  if (/^\/(instagram|fonts)\//.test(req.path)) next();
  else void requireCapcut(req, res, next);
});

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

const NOT_FOUND = { error: "Không tìm thấy mẫu này." };
const param = (v: unknown) => (typeof v === "string" ? v : "");

/** GET /api/capcut-templates/live — the user's template job under way (or just ended), step by step; null when none. */
router.get("/live", requireAuth, (req, res) => {
  res.json(liveOf(req.user!.id));
});

/** GET /api/capcut-templates/templates — the user's templates, newest first. */
router.get("/templates", requireAuth, async (req, res) => {
  // Templates made by "Tạo template" before they were taken in as templates join the list (once each).
  await ensureMadeTemplates(req.user!).catch(() => undefined);
  res.json(listTemplates(req.user!));
});

/** POST /api/capcut-templates/templates { link } — reads the link and keeps the template (the same one twice = updated). */
router.post("/templates", requireAuth, async (req, res) => {
  const body = req.body as Partial<CapcutTemplateAddRequest>;
  const link = typeof body.link === "string" ? body.link.trim() : "";
  if (!link) {
    res.status(400).json({ error: "Dán link mẫu CapCut vào." });
    return;
  }
  try {
    res.json(
      await addTemplate(
        req.user!,
        link,
        typeof body.name === "string" ? body.name : "",
      ),
    );
  } catch (err) {
    res
      .status(err instanceof TemplateLinkError ? 422 : 502)
      .json({ error: errorMessage(err) });
  }
});

/** GET …/peek?link= — the template's title read before it is added (the name dialog fills it in). */
router.get("/peek", requireAuth, async (req, res) => {
  const link = typeof req.query.link === "string" ? req.query.link.trim() : "";
  if (!link) {
    res.status(400).json({ error: "Dán link mẫu CapCut vào." });
    return;
  }
  try {
    res.json(await peekTemplate(req.user!, link));
  } catch (err) {
    res
      .status(err instanceof TemplateLinkError ? 422 : 502)
      .json({ error: errorMessage(err) });
  }
});

router.get("/templates/:id", requireAuth, (req, res) => {
  const template = getTemplate(req.user!, param(req.params.id));
  if (!template) {
    res.status(404).json(NOT_FOUND);
    return;
  }
  res.json(template);
});

router.delete("/templates/:id", requireAuth, async (req, res) => {
  if (!(await deleteTemplate(req.user!, param(req.params.id)))) {
    res.status(404).json(NOT_FOUND);
    return;
  }
  res.json({ ok: true });
});

/** GET …/:id/cover, …/preview, …/export — the files kept with the template, and the CapCut export of its project. */
for (const kind of ["cover", "preview", "export", "sound"] as const) {
  router.get(`/templates/:id/${kind}`, requireAuth, (req, res) => {
    const file = templateFile(req.user!, param(req.params.id), kind);
    if (!file) {
      res.status(404).json(NOT_FOUND);
      return;
    }
    res.sendFile(file);
  });
}

/** GET …/:id/cover-picture — the template's own cover picture (from its package). */
router.get("/templates/:id/cover-picture", requireAuth, (req, res) => {
  const file = coverPictureFile(req.user!, param(req.params.id));
  if (!file) {
    res.status(404).json(NOT_FOUND);
    return;
  }
  res.setHeader("Cache-Control", "private, max-age=86400");
  res.sendFile(file);
});

/** GET /api/capcut-templates/fonts/:id — a font CapCut PC keeps (by its resource id), for the cover's preview. */
router.get("/fonts/:id", requireAuth, async (req, res) => {
  const file = await coverFontFile(param(req.params.id));
  if (!file) {
    res.status(404).end();
    return;
  }
  res.setHeader("Cache-Control", "private, max-age=604800");
  res.type(/\.otf$/i.test(file) ? "font/otf" : "font/ttf").sendFile(file);
});

/** POST …/:id/cache — downloads the template's package when missing, then looks for the originals again. */
router.post("/templates/:id/cache", requireAuth, async (req, res) => {
  const template = await recheckCache(req.user!, param(req.params.id));
  if (!template) {
    res.status(404).json(NOT_FOUND);
    return;
  }
  res.json(template);
});

/** POST …/:id/rename { name } — renames the template in Sunbee and its CapCut project (folder and name) → { template, note? }. */
router.post("/templates/:id/rename", requireAuth, async (req, res) => {
  const { name } = (req.body ?? {}) as { name?: unknown };
  try {
    const result = await renameTemplate(
      req.user!,
      param(req.params.id),
      typeof name === "string" ? name : "",
    );
    if (!result) {
      res.status(404).json(NOT_FOUND);
      return;
    }
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

/** POST …/:id/publish-info { work? } — the AI's name and description to publish the template with (CapCut's limits). */
router.post("/templates/:id/publish-info", requireAuth, async (req, res) => {
  const body = (req.body ?? {}) as {
    work?: Partial<CapcutTemplateBuildRequest>;
  };
  const work = body.work
    ? {
        photoFileIds: photoIdsOf(body.work.photoFileIds),
        voice: cleanVoice(body.work.voice),
        music: cleanMusic(body.work.music),
        cover: cleanCover(body.work.cover),
      }
    : null;
  try {
    const info = await suggestPublishInfo(
      req.user!,
      param(req.params.id),
      work,
    );
    if (!info) {
      res.status(404).json(NOT_FOUND);
      return;
    }
    res.json(info);
  } catch (err) {
    res
      .status(err instanceof PublishError ? 400 : 500)
      .json({ error: errorMessage(err) });
  }
});

/** POST …/:id/publish { name, description } — CapCut's "Đăng làm mẫu" opened on the project with both fields typed in. */
router.post("/templates/:id/publish", requireAuth, async (req, res) => {
  const body = (req.body ?? {}) as { name?: unknown; description?: unknown };
  try {
    const result = await openPublishForm(req.user!, param(req.params.id), {
      name: typeof body.name === "string" ? body.name : "",
      description: typeof body.description === "string" ? body.description : "",
    });
    if (!result) {
      res.status(404).json(NOT_FOUND);
      return;
    }
    res.json(result);
  } catch (err) {
    res
      .status(err instanceof PublishError ? 400 : 500)
      .json({ error: errorMessage(err) });
  }
});

/** POST …/:id/duplicate { name } — a copy of the template from its last saved version ("Đăng thành mẫu mới"). */
router.post("/templates/:id/duplicate", requireAuth, async (req, res) => {
  const { name } = (req.body ?? {}) as { name?: unknown };
  try {
    const template = await duplicateTemplate(
      req.user!,
      param(req.params.id),
      typeof name === "string" ? name : "",
    );
    if (!template) {
      res.status(404).json(NOT_FOUND);
      return;
    }
    res.json(template);
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

/** PUT …/:id/draft { photoFileIds, voice } — keeps the slots' picks and the voice ("Lưu bản nháp") as a new version. */
router.put("/templates/:id/draft", requireAuth, (req, res) => {
  const body = req.body as {
    photoFileIds?: unknown;
    voice?: unknown;
    music?: unknown;
    cover?: unknown;
  };
  const photoFileIds = Array.isArray(body.photoFileIds)
    ? body.photoFileIds.map((v) => (typeof v === "string" ? v : ""))
    : [];
  const template = saveDraft(req.user!, param(req.params.id), {
    photoFileIds,
    voice: cleanVoice(body.voice),
    music: cleanMusic(body.music),
    cover: cleanCover(body.cover),
  });
  if (!template) {
    res.status(404).json(NOT_FOUND);
    return;
  }
  res.json(template);
});

/** GET …/:id/waveform — the template's sound as peaks (0–1), for the timeline. */
/** One voice line's take as the project gets it (its speed, its loudness evened), for the page's preview. */
router.post("/voice-take", requireAuth, async (req, res) => {
  const { profileId, text, speed, tone, pause, reverb, fresh } = (req.body ??
    {}) as {
    profileId?: unknown;
    text?: unknown;
    speed?: unknown;
    tone?: unknown;
    pause?: unknown;
    reverb?: unknown;
    fresh?: unknown;
  };
  if (typeof profileId !== "string" || typeof text !== "string") {
    res.status(400).json({ error: "Thiếu giọng hoặc lời." });
    return;
  }
  try {
    res
      .type("audio/wav")
      .sendFile(
        await templateTake(
          req.user!,
          profileId,
          text,
          speed,
          tone,
          pause,
          reverb,
          fresh === true,
        ),
      );
  } catch (err) {
    res.status(502).json({ error: errorMessage(err) });
  }
});

router.get("/templates/:id/waveform", requireAuth, async (req, res) => {
  const id = param(req.params.id);
  if (!getTemplate(req.user!, id)) {
    res.status(404).json(NOT_FOUND);
    return;
  }
  res.json(await waveformOf(templateDir(id), templateFiles(id).sound));
});

/** GET …/:id/frame?ms= — a small frame of the preview, for the timeline's filmstrips. */
router.get("/templates/:id/frame", requireAuth, async (req, res) => {
  const id = param(req.params.id);
  if (!getTemplate(req.user!, id)) {
    res.status(404).json(NOT_FOUND);
    return;
  }
  const file = await frameOf(
    templateDir(id),
    templateFiles(id).preview,
    Number(req.query.ms) || 0,
  );
  if (!file) {
    res.status(404).json(NOT_FOUND);
    return;
  }
  res.setHeader("Cache-Control", "private, max-age=86400");
  res.sendFile(file);
});

/** GET …/:id/versions — the saved drafts, newest first. */
router.get("/templates/:id/versions", requireAuth, (req, res) => {
  const versions = listVersions(req.user!, param(req.params.id));
  if (!versions) {
    res.status(404).json(NOT_FOUND);
    return;
  }
  res.json(versions);
});

/** POST …/:id/project { photoFileIds?, voice?, open? } — writes a new CapCut project from the template. */
router.post("/templates/:id/project", requireAuth, async (req, res) => {
  const body = req.body as Partial<CapcutTemplateBuildRequest>;
  const photoFileIds = Array.isArray(body.photoFileIds)
    ? body.photoFileIds.map((v) => (typeof v === "string" ? v : ""))
    : [];
  try {
    const result = await buildProject(req.user!, param(req.params.id), {
      photoFileIds,
      voice: cleanVoice(body.voice),
      music: cleanMusic(body.music),
      cover: cleanCover(body.cover),
      coverImage: cleanCoverImage(body.coverImage),
      open: body.open !== false,
      ...(typeof body.name === "string" ? { name: body.name } : {}),
    });
    if (!result) {
      res.status(404).json(NOT_FOUND);
      return;
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

/** POST …/:id/update { photoFileIds?, voice?, music? } — updates the template's CapCut project in place (two-way sync). */
router.post("/templates/:id/update", requireAuth, async (req, res) => {
  const body = req.body as Partial<CapcutTemplateBuildRequest>;
  try {
    const result = await updateProject(req.user!, param(req.params.id), {
      photoFileIds: photoIdsOf(body.photoFileIds),
      voice: cleanVoice(body.voice),
      music: cleanMusic(body.music),
      cover: cleanCover(body.cover),
      coverImage: cleanCoverImage(body.coverImage),
      overwrite: (body as { overwrite?: unknown }).overwrite === true,
    });
    if (!result) {
      res.status(404).json(NOT_FOUND);
      return;
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

/** POST …/:id/pull { work, apply? } — what was changed in CapCut on Sunbee's parts, taken into the work. */
router.post("/templates/:id/pull", requireAuth, async (req, res) => {
  const body = (req.body ?? {}) as {
    work?: Partial<CapcutTemplateBuildRequest>;
    apply?: boolean;
  };
  try {
    const result = await pullFromCapcut(
      req.user!,
      param(req.params.id),
      {
        photoFileIds: photoIdsOf(body.work?.photoFileIds),
        voice: cleanVoice(body.work?.voice),
        music: cleanMusic(body.work?.music),
        cover: cleanCover(body.work?.cover),
      },
      body.apply === true,
    );
    if (!result) {
      res.status(404).json(NOT_FOUND);
      return;
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

const photoIdsOf = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.map((v) => (typeof v === "string" ? v : ""))
    : [];

/** POST …/:id/render { photoFileIds?, voice? } — writes the project and has CapCut export it, to show on the page. */
router.post("/templates/:id/render", requireAuth, async (req, res) => {
  const body = req.body as Partial<CapcutTemplateBuildRequest>;
  const photoFileIds = Array.isArray(body.photoFileIds)
    ? body.photoFileIds.map((v) => (typeof v === "string" ? v : ""))
    : [];
  try {
    const result = await renderProject(req.user!, param(req.params.id), {
      photoFileIds,
      voice: cleanVoice(body.voice),
      music: cleanMusic(body.music),
      cover: cleanCover(body.cover),
      coverImage: cleanCoverImage(body.coverImage),
    });
    if (!result) {
      res.status(404).json(NOT_FOUND);
      return;
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

/** POST …/:id/check — exports the project with CapCut (once) and compares it with the preview. */
router.post("/templates/:id/check", requireAuth, async (req, res) => {
  try {
    const result = await exportAndCheck(req.user!, param(req.params.id));
    if (!result) {
      res.status(404).json(NOT_FOUND);
      return;
    }
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

/** GET /api/capcut-templates/photos — the free background photos offered online that the user has not downloaded yet. */
router.get("/photos", requireAuth, (req, res) => {
  res.json(photoOffers(req.user!.id));
});

/** GET …/photos/:id/thumb — a catalog photo's thumbnail (kept on this machine). */
router.get("/photos/:id/thumb", requireAuth, (req, res) => {
  const path = photoThumbPath(param(req.params.id));
  if (!path) {
    res.status(404).end();
    return;
  }
  res.setHeader("Cache-Control", "private, max-age=86400");
  res.sendFile(path);
});

/** POST …/photos/:id/install — downloads a catalog photo into the library's "Ảnh nền" folder; answers its library item. */
router.post("/photos/:id/install", requireAuth, async (req, res) => {
  try {
    const asset = await installPhoto(req.user!.id, param(req.params.id));
    if (!asset) {
      res.status(404).json({ error: "Không tìm thấy ảnh nền này." });
      return;
    }
    res.json(asset);
  } catch (err) {
    res
      .status(err instanceof PhotoCatalogError ? 422 : 502)
      .json({ error: errorMessage(err) });
  }
});

/** DELETE …/photos/:id — takes a photo out of the catalog for good (not offered again, nor found by later scans). */
router.delete("/photos/:id", requireAuth, (req, res) => {
  if (!blockPhoto(param(req.params.id))) {
    res.status(404).json({ error: "Không tìm thấy ảnh nền này." });
    return;
  }
  res.json({ ok: true });
});

/** POST /api/capcut-templates/instagram/read { url } — a post's pictures (previews only, nothing downloaded). */
router.post("/instagram/read", requireAuth, async (req, res) => {
  const { url } = (req.body ?? {}) as { url?: unknown };
  try {
    res.json(await readInstagramPost(req.user!.id, param(url)));
  } catch (err) {
    res
      .status(
        err instanceof InstagramError
          ? 422
          : err instanceof ThreadsBusyError
            ? 409
            : 502,
      )
      .json({
        error: errorMessage(err),
        ...(err instanceof InstagramError && err.needsLogin
          ? { needsLogin: true }
          : {}),
      });
  }
});

/**
 * POST …/instagram/login — opens Instagram's sign-in in the app's browser window (the Threads one's profile); the
 * user types their password there, the window closes itself once signed in. GET answers whether it is still open.
 */
router.post("/instagram/login", requireAuth, async (req, res) => {
  try {
    await startLogin(req.user!.id, "instagram");
    res.json({ open: true });
  } catch (err) {
    res
      .status(err instanceof ThreadsBusyError ? 409 : 502)
      .json({ error: errorMessage(err) });
  }
});
router.get("/instagram/login", requireAuth, (req, res) => {
  res.json({ open: connectionOf(req.user!.id).loginWindowOpen });
});
router.delete("/instagram/login", requireAuth, async (req, res) => {
  await cancelLogin(req.user!.id);
  res.json({ open: false });
});

/** GET …/instagram/:code/thumb/:index — a read post's preview (kept on this machine). */
router.get("/instagram/:code/thumb/:index", requireAuth, (req, res) => {
  const path = instagramThumbPath(
    param(req.params.code),
    Number(param(req.params.index)),
  );
  if (!path) {
    res.status(404).end();
    return;
  }
  res.setHeader("Cache-Control", "private, max-age=86400");
  res.sendFile(path);
});

/** POST …/instagram/download { url, indexes } — downloads the ticked pictures into the library's "Instagram" folder. */
router.post("/instagram/download", requireAuth, async (req, res) => {
  const { url, indexes } = (req.body ?? {}) as {
    url?: unknown;
    indexes?: unknown;
  };
  try {
    res.json(
      await downloadInstagramItems(
        req.user!.id,
        param(url),
        Array.isArray(indexes) ? indexes.map(Number) : [],
      ),
    );
  } catch (err) {
    res
      .status(
        err instanceof InstagramError
          ? 422
          : err instanceof ThreadsBusyError
            ? 409
            : 502,
      )
      .json({ error: errorMessage(err) });
  }
});

// ---------- "Tạo template": 2 photos + a song → projects in learned styles ----------

/** GET …/auto/styles — the styles learned from templates' timelines. */
router.get("/auto/styles", requireAuth, (_req, res) => {
  res.json(listStyles());
});

/** GET …/auto/styles/:key/cover — a style's picture (its template's cover). */
router.get("/auto/styles/:key/cover", requireAuth, (req, res) => {
  const file = styleCover(param(req.params.key));
  if (!file) return void res.status(404).json({ error: "Không có ảnh." });
  res.sendFile(file);
});

/** GET …/auto — the templates made, newest first. */
router.get("/auto", requireAuth, (req, res) => {
  res.json(listBuilds(req.user!));
});

/** POST …/auto AutoTemplateRequest — beats, one CapCut project per style, written only (job "auto", live). */
router.post("/auto", requireAuth, async (req, res) => {
  try {
    res.json({
      builds: await makeAutoTemplates(
        req.user!,
        (req.body ?? {}) as AutoTemplateRequest,
      ),
    });
  } catch (err) {
    res
      .status(err instanceof AutoTemplateError ? 422 : 500)
      .json({ error: errorMessage(err) });
  }
});

/** POST …/auto/:id/open — "Xem trong CapCut": the project opened in CapCut's editor, in front, to be played. */
router.post("/auto/:id/open", requireAuth, async (req, res) => {
  try {
    res.json(await openBuild(req.user!, param(req.params.id)));
  } catch (err) {
    res
      .status(err instanceof AutoTemplateError ? 422 : 500)
      .json({ error: errorMessage(err) });
  }
});

/** POST …/auto/:id/export — "Xuất MP4": CapCut exports the project in the background; the build with its video. */
router.post("/auto/:id/export", requireAuth, async (req, res) => {
  try {
    res.json(await exportBuild(req.user!, param(req.params.id)));
  } catch (err) {
    res
      .status(err instanceof AutoTemplateError ? 422 : 500)
      .json({ error: errorMessage(err) });
  }
});

/** GET …/auto/:id/video — CapCut's export of a made template. */
router.get("/auto/:id/video", requireAuth, (req, res) => {
  const file = buildVideo(req.user!, param(req.params.id));
  if (!file) return void res.status(404).json({ error: "Chưa có video." });
  res.sendFile(file);
});

/** DELETE …/auto/:id — deletes a made template and its CapCut project (CapCut closed first when it runs). */
router.delete("/auto/:id", requireAuth, async (req, res) => {
  try {
    if (!(await deleteBuild(req.user!, param(req.params.id))))
      return void res.status(404).json(NOT_FOUND);
    res.json({ ok: true });
  } catch (err) {
    res
      .status(err instanceof AutoTemplateError ? 422 : 500)
      .json({ error: errorMessage(err) });
  }
});

export default router;
