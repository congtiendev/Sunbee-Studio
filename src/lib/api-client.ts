import type {
  RetentionReport,
  RetentionReportsResponse,
  RetentionUploadRequest,
} from "@shared/retention";
import type {
  CapcutTemplate,
  CapcutTemplateBuildRequest,
  CapcutTemplateBuildResponse,
  CapcutTemplatePeek,
  AutoTemplateBuild,
  AutoTemplateRequest,
  AutoTemplateResponse,
  AutoTemplateStyle,
  CapcutPublishInfo,
  CapcutTemplatePull,
  InstagramPost,
  CapcutTemplateVersion,
  CapcutTemplateWork,
  CapcutTemplateLive,
} from "@shared/capcut-templates";
import type { PhotoOffer } from "@shared/photo-catalog";
import type { FilmCriterion } from "@shared/film-standard";
import type {
  ImageToolsApplyRequest,
  ImageToolsDuplicatesRequest,
  ImageToolsDuplicatesLive,
  ImageToolsDuplicatesResponse,
  ImageToolsFillRequest,
  ImageToolsMaskRequest,
  ImageToolsMaskResponse,
  ImageToolsBackgroundRequest,
  ImageToolsEraseRequest,
  ImageToolsInfo,
  ImageToolsProposeRequest,
  ImageToolsProposeResponse,
  ImageToolsRegionsRequest,
  ImageToolsRegionsResponse,
  ImageToolsResult,
  ImageToolsSaveRequest,
  ImageToolsSaveResponse,
  ImageToolsSurfaceEdit,
  ImageToolsTarget,
} from "@shared/image-tools";
import type {
  BackdropOffer,
  ThreadsAutoSettings,
  ThreadsConnection,
  ThreadsCounts,
  ThreadsImportRequest,
  ThreadsLoadStatus,
  ThreadsBuildStatus,
  ThreadsMomentPicks,
  ThreadsPostCaption,
  ThreadsVoiceStatus,
  ThreadsSituationSound,
  ThreadsBuiltVideo,
  ThreadsRefreshStatus,
  ThreadsPost,
  ThreadsPostPage,
  ThreadsPostSort,
  ThreadsCaptureStatus,
  ThreadsTopic,
  ThreadsTopicInput,
  ThreadsVideo,
  ThreadsVideoSelection,
  ThreadsVideoSettings,
} from "@shared/threads-video";
import type {
  AppSettings,
  AssetCandidate,
  AssetPromptBatchRequest,
  AssetPromptBatchResponse,
  AssetPromptSaveRequest,
  AssetPromptRecord,
  FrameRatio,
  AssetQuerySuggestRequest,
  AssetQuerySuggestResponse,
  AssetResearchRequest,
  AssetResearchResponse,
  AuthLoginRequest,
  AuthRegisterRequest,
  Category,
  DataExportBundle,
  DataImportResult,
  DocumentLink,
  DocumentLinksRequest,
  DocumentRecord,
  DocumentSummary,
  FetchTranscriptRequest,
  FetchTranscriptResult,
  LibraryAsset,
  LibraryMediaType,
  LogsResult,
  Project,
  PromptOverride,
  PromptScope,
  PromptTaskInfo,
  AssetSourceSwapRequest,
  AssetSourceSwapResponse,
  RealBackgroundFindRequest,
  RealBackgroundFindResponse,
  RealBackgroundsApplyRequest,
  RealBackgroundsApplyResponse,
  ResearchSourceInfo,
  SkillDetail,
  SkillTrainingRequest,
  SkillTrainingResult,
  SkillVersion,
  PromptLessonLearnRequest,
  PromptLessonLearnResponse,
  PromptLessonSaveRequest,
  PromptLessonVersion,
  TrainingImageSummary,
  TrainingSourceList,
  SkillImportResult,
  SkillInput,
  SkillUpdateRequest,
  ScriptAnalysisListItem,
  ScriptAnalysisRecord,
  ScriptAnalysisSummary,
  ScriptApproveRequest,
  ScriptNarrationRequest,
  VideoCreateRequest,
  CodeVideoEngineStatus,
  VideoUpdateRequest,
  ScriptAnalyzeRequest,
  ScriptAnalyzeResponse,
  ScriptFromDocumentRequest,
  ScriptAnalysisLive,
  ScriptFromIdeaRequest,
  ScriptLive,
  ScriptFromTemplateRequest,
  ScriptFromTemplateResponse,
  ScriptSaveTextRequest,
  ScriptCaptionRequest,
  ScriptPackageRequest,
  VideoCaption,
  VideoCaptionsResponse,
  VideoPackaging,
  SceneResource,
  PickBackupsResponse,
  PickRestoreItem,
  PickRestoreRequest,
  SceneResourceSelectRequest,
  PictureCheckRequest,
  PictureCheckLive,
  PictureCheckResponse,
  PictureCheckRosterRequest,
  ThumbnailReadingsRequest,
  ThumbnailReadingsResponse,
  SelectionBatch,
  SelectionBatchRollbackRequest,
  SoundEffectPack,
  SystemSound,
  SystemSoundLibrary,
  StyleTemplate,
  TrashItem,
  TrashItemType,
  TrashPurgeResult,
  User,
  Video,
  VideoSummary,
  NarrationRequest,
  NarrationResult,
  VoicePreset,
  VoiceProfile,
  VoiceoverLine,
  ScriptPlanSharedRequest,
  ScriptPlanAmbienceRequest,
  ScriptPlanAmbienceResponse,
  ScriptPlanShotsRequest,
  ScriptPlanShotsResponse,
} from "@shared/types";
import type { ProductPhotosState, VideoProductImage } from "@shared/product-images";
import type { PaperBuildRequest, PaperFilmState } from "@shared/paper-film";
import type { CartoonBuildRequest, CartoonFilmState } from "@shared/cartoon-film";
import type { VoiceMood } from "@shared/voice-delivery";
import type {
  CapcutDraftInfo,
  EditOpInput,
  PullResponse,
  StoredEditOp,
} from "@shared/edit-overrides";
import type { OverlayImage } from "@shared/film-overlays";
import type {
  CapcutExportRequest,
  CapcutExportResponse,
  CodeMp4ExportRequest,
  CodeMp4ExportResponse,
  EditPlanResponse,
  SavedEditPlanResponse,
  EditBuildProgress,
  BuildPreviewResponse,
  SpritePreviewResponse,
  SpritePreviewTalk,
  EditPlanBuildRequest,
  EditApproveRequest,
  EditReviewApplyRequest,
  EditReviewExportRequest,
  EditReviewExportResponse,
  EditReviewExportLive,
  EditReviewExportsResponse,
  EditReviewIssuesResolveRequest,
  EditExportFixRequest,
  EditExportFixResponse,
  EditPicturesToRedoResponse,
  EditReviewIssuesResponse,
  EditReviewApplyResponse,
  EditReviewPictureNote,
  EditReviewPicturesRequest,
  EditRecipeChoices,
  EditStyleLearnRequest,
  EditStyleLearnResponse,
} from "@shared/edit-plan";

/** The sprite preview's query: which picture, and whether it is cut as a person / the voice it plays against. */
function spritePreviewQuery(videoId: string, assetId: string, opts: { person?: boolean; talk?: SpritePreviewTalk }) {
  return new URLSearchParams({
    videoId,
    assetId,
    ...(opts.person === undefined ? {} : { person: opts.person ? "1" : "0" }),
    ...(opts.talk ? { talk: opts.talk } : {}),
  });
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    // The answer stays on the error (`errorData`), for the few callers that act on more than its message.
    throw Object.assign(
      new Error(
        (data && typeof data === "object" && "error" in data
          ? (data.error as string)
          : null) ?? `Request failed (${res.status})`,
      ),
      { data },
    );
  }
  return data as T;
}

/** The server's answer carried by an error from `request()` (null when there is none). */
export function errorData(err: unknown): Record<string, unknown> | null {
  const data = (err as { data?: unknown } | null)?.data;
  return data && typeof data === "object"
    ? (data as Record<string, unknown>)
    : null;
}

// Separate from `request()`: a multipart body must not be JSON-stringified,
// and the browser needs to set its own Content-Type (with the boundary).
async function requestUpload<T>(path: string, formData: FormData): Promise<T> {
  const res = await fetch(path, {
    method: "POST",
    credentials: "include",
    body: formData,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    throw new Error(
      (data && typeof data === "object" && "error" in data
        ? (data.error as string)
        : null) ?? `Request failed (${res.status})`,
    );
  }
  return data as T;
}

// A request whose success response is raw binary (audio), not JSON — error
// responses are still JSON, so those parse normally.
// Every caller reads a voice (seconds of work, kept by the server): asked again while the server restarts (8/12/2026:
// a dev reload answered "Request failed (502)" from the proxy for a line that read fine a moment later).
async function requestBlob(
  path: string,
  init: { method: "POST"; headers?: Record<string, string>; body: BodyInit },
): Promise<Blob> {
  const waits = [1500, 3000, 5000, 8000];
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(path, { credentials: "include", ...init }).catch(
      (err: unknown) => {
        if (attempt >= waits.length) throw err;
        return null;
      },
    );
    if (res?.ok) return res.blob();
    const data = res ? await res.json().catch(() => null) : null;
    const message =
      data && typeof data === "object" && "error" in data
        ? (data.error as string)
        : null;
    // No answer, or the proxy's own 502/503/504 (no error of ours in it): the server is starting — wait and ask again.
    const restarting =
      !res || (!message && [502, 503, 504].includes(res.status));
    if (restarting && attempt < waits.length) {
      await new Promise((done) => setTimeout(done, waits[attempt]));
      continue;
    }
    throw new Error(
      message ??
        (restarting
          ? "Máy chủ đang khởi động lại, thử lại sau ít giây."
          : `Request failed (${res!.status})`),
    );
  }
}

export const apiClient = {
  health: (): Promise<{ ok: boolean; capcut: boolean }> => request("/api/health"),
  auth: {
    register: (req: AuthRegisterRequest): Promise<User> =>
      request("/api/auth/register", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    login: (req: AuthLoginRequest): Promise<User> =>
      request("/api/auth/login", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    logout: (): Promise<void> =>
      request("/api/auth/logout", { method: "POST" }),
    getSession: (): Promise<User | null> => request("/api/auth/session"),
    listUsers: (): Promise<User[]> => request("/api/admin/users"),
  },
  admin: {
    logs: (
      params: { date?: string; level?: string } = {},
    ): Promise<LogsResult> => {
      const query = new URLSearchParams();
      if (params.date) query.set("date", params.date);
      if (params.level) query.set("level", params.level);
      const qs = query.toString();
      return request(`/api/admin/logs${qs ? `?${qs}` : ""}`);
    },
  },
  settings: {
    get: (): Promise<AppSettings> => request("/api/settings"),
    set: (patch: Partial<AppSettings>): Promise<AppSettings> =>
      request("/api/settings", {
        method: "POST",
        body: JSON.stringify(patch),
      }),
    enableMcp: (): Promise<AppSettings & { url: string }> =>
      request("/api/settings/mcp/enable", { method: "POST" }),
    /** AI requests waiting for Claude Desktop (AI source "desktop"). */
    aiQueue: (): Promise<{
      pending: number;
      claimed: number;
      doneToday: number;
      /** Seconds the oldest request no worker has taken has waited (0: none). */
      oldestWaitingSeconds: number;
    }> => request("/api/settings/ai-queue"),
    /** provider: "openai", "anthropic", or a research source key (cloudflare-image, ...). */
    testKey: (req: {
      provider: string;
      apiKey: string;
    }): Promise<{ ok: true } | { ok: false; error: string }> =>
      request("/api/settings/test-key", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    addAnthropicKey: (req: {
      name: string;
      apiKey: string;
    }): Promise<AppSettings> =>
      request("/api/settings/anthropic-keys", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    renameAnthropicKey: (id: string, name: string): Promise<AppSettings> =>
      request(`/api/settings/anthropic-keys/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ name }),
      }),
    removeAnthropicKey: (id: string): Promise<AppSettings> =>
      request(`/api/settings/anthropic-keys/${id}`, { method: "DELETE" }),
    activateAnthropicKey: (id: string): Promise<AppSettings> =>
      request(`/api/settings/anthropic-keys/${id}/activate`, {
        method: "POST",
      }),
    researchSources: (): Promise<ResearchSourceInfo[]> =>
      request("/api/settings/research-sources"),
  },
  prompts: {
    list: (): Promise<PromptTaskInfo[]> => request("/api/prompts"),
    save: (
      taskKey: string,
      slot: string,
      content: string,
      scope: PromptScope = "user",
    ): Promise<PromptOverride> =>
      request(
        `/api/prompts/${encodeURIComponent(taskKey)}/${encodeURIComponent(slot)}`,
        {
          method: "PUT",
          body: JSON.stringify({ content, scope }),
        },
      ),
    reset: (
      taskKey: string,
      slot: string,
      scope: PromptScope = "user",
    ): Promise<{ ok: true }> =>
      request(
        `/api/prompts/${encodeURIComponent(taskKey)}/${encodeURIComponent(slot)}?scope=${scope}`,
        { method: "DELETE" },
      ),
  },
  data: {
    export: (): Promise<DataExportBundle> => request("/api/data/export"),
    import: (bundle: DataExportBundle): Promise<DataImportResult> =>
      request("/api/data/import", {
        method: "POST",
        body: JSON.stringify(bundle),
      }),
    trash: (): Promise<TrashItem[]> => request("/api/data/trash"),
    restoreTrash: (type: TrashItemType, id: string): Promise<{ ok: true }> =>
      request(`/api/data/trash/${type}/${id}/restore`, { method: "POST" }),
    purgeTrash: (type: TrashItemType, id: string): Promise<TrashPurgeResult> =>
      request(`/api/data/trash/${type}/${id}`, { method: "DELETE" }),
  },
  templates: {
    list: (): Promise<StyleTemplate[]> => request("/api/templates"),
    save: (template: SkillInput): Promise<StyleTemplate> =>
      request("/api/templates", {
        method: "POST",
        body: JSON.stringify(template),
      }),
    get: (id: string): Promise<SkillDetail> => request(`/api/templates/${id}`),
    update: (id: string, patch: SkillUpdateRequest): Promise<SkillDetail> =>
      request(`/api/templates/${id}`, {
        method: "PUT",
        body: JSON.stringify(patch),
      }),
    /** A .sunbee-skill.json, an Agent Skill SKILL.md, or an Agent Skill .zip. */
    import: (file: File): Promise<SkillImportResult> => {
      const formData = new FormData();
      formData.set("file", file);
      return requestUpload("/api/templates/import", formData);
    },
    exportUrl: (id: string): string => `/api/templates/${id}/export`,
    delete: (id: string): Promise<void> =>
      request(`/api/templates/${id}`, { method: "DELETE" }),
    /** type "image" skills: up to 10 reference illustrations (style only). */
    addReferenceImage: (id: string, file: File): Promise<SkillDetail> => {
      const formData = new FormData();
      formData.set("file", file);
      return requestUpload(`/api/templates/${id}/reference-images`, formData);
    },
    removeReferenceImage: (id: string, fileId: string): Promise<SkillDetail> =>
      request(`/api/templates/${id}/reference-images/${fileId}`, {
        method: "DELETE",
      }),
  },
  script: {
    fetchTranscript: (
      req: FetchTranscriptRequest,
    ): Promise<FetchTranscriptResult> =>
      request("/api/script/fetch-transcript", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    transcribeUpload: (
      file: File,
      videoId?: string,
      provider?: "openai" | "claude",
      model?: string,
      language?: "vi" | "en",
      effort?: "low" | "medium" | "high",
    ): Promise<FetchTranscriptResult> => {
      const formData = new FormData();
      formData.set("video", file);
      if (videoId) formData.set("videoId", videoId);
      if (provider) formData.set("provider", provider);
      if (model) formData.set("model", model);
      if (language) formData.set("language", language);
      if (effort) formData.set("effort", effort);
      return requestUpload("/api/script/transcribe-upload", formData);
    },
    /** Source "document": AI writes a script from documents (saved as a draft version). */
    fromDocument: (
      req: ScriptFromDocumentRequest,
    ): Promise<FetchTranscriptResult> =>
      request("/api/script/from-document", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    /** Source "idea": AI writes a script straight from a short idea (saved as a draft version). */
    fromIdea: (req: ScriptFromIdeaRequest): Promise<FetchTranscriptResult> =>
      request("/api/script/from-idea", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    /** Source "template": new script + scenes modelled on an analyzed version. */
    fromTemplate: (
      req: ScriptFromTemplateRequest,
    ): Promise<ScriptFromTemplateResponse> =>
      request("/api/script/from-template", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    analyze: (
      req: ScriptAnalyzeRequest,
      signal?: AbortSignal,
    ): Promise<ScriptAnalyzeResponse> =>
      request("/api/script/analyze", {
        method: "POST",
        body: JSON.stringify(req),
        signal,
      }),
    /** The script the AI is writing for this video right now, as far as it has got (poll while it writes). */
    live: (videoId: string): Promise<ScriptLive> =>
      request(`/api/script/live?videoId=${encodeURIComponent(videoId)}`),
    /** The analysis of this video's script under way right now, scene by scene (poll while it runs). */
    analysisLive: (videoId: string): Promise<ScriptAnalysisLive> =>
      request(
        `/api/script/analysis-live?videoId=${encodeURIComponent(videoId)}`,
      ),
    /** Full versions of one video — the body (script text, frames, scenes) included. */
    history: (videoId: string): Promise<ScriptAnalysisRecord[]> =>
      request(`/api/script/history?videoId=${videoId}`),
    /** Every version across all videos, light rows only (dashboard/admin lists). */
    historyOverview: (): Promise<ScriptAnalysisListItem[]> =>
      request("/api/script/history"),
    deleteHistory: (id: string): Promise<void> =>
      request(`/api/script/history/${id}`, { method: "DELETE" }),
    /** Saves the (edited) scenes as a new approved version — the examples skills learn from. */
    approve: (req: ScriptApproveRequest): Promise<ScriptAnalysisRecord> =>
      request("/api/script/approve", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    /** Fills in each scene's narration of an analyzed version in place (same scenes, ids and picks). */
    narration: (req: ScriptNarrationRequest): Promise<ScriptAnalysisRecord> =>
      request("/api/script/narration", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    /** Plans the edit of the video's working analysis (places, beds, voice notes; transitions and sounds per shot). */
    /** Makes the pictures shared across the breakdown (+ setting details) once, so every range can be planned at once. */
    planShared: (req: ScriptPlanSharedRequest): Promise<{ ok: true }> =>
      request("/api/script/plan-shared", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    /** Plans the shots and pictures of a few scenes (then their edit plan); saved into the same version. */
    planShots: (
      req: ScriptPlanShotsRequest,
    ): Promise<ScriptPlanShotsResponse> =>
      request("/api/script/plan-shots", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    /** Ambient sprites (the things that move in life) for the backgrounds of a range of scenes; shots kept. */
    planAmbience: (
      req: ScriptPlanAmbienceRequest,
    ): Promise<ScriptPlanAmbienceResponse> =>
      request("/api/script/plan-ambience", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    /** Applies the video's "nền ảnh thật" switch (saved on the video) to the scenes planned so far. */
    applyRealBackgrounds: (
      req: RealBackgroundsApplyRequest,
    ): Promise<RealBackgroundsApplyResponse> =>
      request("/api/script/apply-real-backgrounds", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    /** One picture (and every slot showing the same one) made a real photo or an AI-made picture by hand, and pinned so. */
    swapAssetSource: (
      req: AssetSourceSwapRequest,
    ): Promise<AssetSourceSwapResponse> =>
      request("/api/script/swap-asset-source", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    planEdit: (
      videoId: string,
      versionId?: string,
    ): Promise<ScriptAnalysisRecord> =>
      request("/api/script/plan-edit", {
        method: "POST",
        body: JSON.stringify({ videoId, versionId }),
      }),
    analyzed: (approvedOnly = false): Promise<ScriptAnalysisSummary[]> =>
      request(`/api/script/analyzed${approvedOnly ? "?approved=1" : ""}`),
    /** Auto-save / manual save of hand-edited text, outside analyze/approve. */
    saveText: (req: ScriptSaveTextRequest): Promise<ScriptAnalysisRecord> =>
      request("/api/script/save-text", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    /** "Đóng gói": titles + thumbnail briefs from the version's whole script (replaces the video's last one). */
    packageScript: (req: ScriptPackageRequest): Promise<VideoPackaging> =>
      request("/api/script/package", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    /** The video's latest packaging (null: never made). */
    packaging: (videoId: string): Promise<VideoPackaging | null> =>
      request(`/api/script/package?videoId=${encodeURIComponent(videoId)}`),
    /** "Caption + hashtag" of the video, from its whole live script (replaces the last). */
    captionVideo: (req: ScriptCaptionRequest): Promise<VideoCaption> =>
      request("/api/script/caption", { method: "POST", body: JSON.stringify(req) }),
    /** The saved captions of these videos; the missing ones are written in the background (`pending`). */
    captions: (videoIds: string[]): Promise<VideoCaptionsResponse> =>
      request(`/api/script/captions?videoIds=${encodeURIComponent(videoIds.join(","))}`),
    /** The video's latest caption (null: never made). */
    caption: (videoId: string): Promise<VideoCaption | null> =>
      request(`/api/script/caption?videoId=${encodeURIComponent(videoId)}`),
    /** A character/object roster entry's reference photo; returns its file id to save into `characterRoster`/`objectRoster` via approve/saveText. */
    uploadRosterImage: (file: File): Promise<{ fileId: string }> => {
      const formData = new FormData();
      formData.set("file", file);
      return requestUpload("/api/script/reference-image", formData);
    },
  },
  documents: {
    list: (): Promise<DocumentSummary[]> => request("/api/documents"),
    /** PDF, DOCX, TXT, MD, CSV or JSON; text is extracted server-side. */
    upload: (file: File, title?: string): Promise<DocumentSummary> => {
      const formData = new FormData();
      formData.set("file", file);
      if (title) formData.set("title", title);
      return requestUpload("/api/documents", formData);
    },
    createText: (title: string, text: string): Promise<DocumentSummary> =>
      request("/api/documents/text", {
        method: "POST",
        body: JSON.stringify({ title, text }),
      }),
    get: (id: string): Promise<DocumentRecord> =>
      request(`/api/documents/${id}`),
    rename: (id: string, title: string): Promise<void> =>
      request(`/api/documents/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ title }),
      }),
    delete: (id: string): Promise<void> =>
      request(`/api/documents/${id}`, { method: "DELETE" }),
    /** Replace every skill/project one document is attached to. */
    setDocumentLinks: (
      id: string,
      links: DocumentLink[],
    ): Promise<DocumentLink[]> =>
      request(`/api/documents/${id}/links`, {
        method: "PUT",
        body: JSON.stringify({ links }),
      }),
    /** Documents attached to one skill or project. */
    linkedTo: (
      targetType: DocumentLinksRequest["targetType"],
      targetId: string,
    ): Promise<DocumentSummary[]> =>
      request(
        `/api/documents/links?targetType=${targetType}&targetId=${targetId}`,
      ),
    setLinkedTo: (req: DocumentLinksRequest): Promise<DocumentSummary[]> =>
      request("/api/documents/links", {
        method: "PUT",
        body: JSON.stringify(req),
      }),
    fileUrl: (fileId: string): string => `/api/files/${fileId}`,
    /** A sound file's waveform: `bars` peaks 0–1 (empty when it can't be read). */
    waveform: (fileId: string, bars = 96): Promise<number[]> =>
      request(`/api/files/${encodeURIComponent(fileId)}/waveform?bars=${bars}`),
  },
  editPlan: {
    /** A picture to lay over a film (Dựng → "Chèn ảnh"): stored in the user's files, given back with its size. */
    uploadOverlayImage: (videoId: string, file: File): Promise<OverlayImage> => {
      const formData = new FormData();
      formData.set("videoId", videoId);
      formData.set("file", file);
      return requestUpload("/api/edit-plan/overlay-image", formData);
    },
    /** The plan last built for the video (null: never), without building; and how far a build would reach now. */
    savedTimeline: (videoId: string): Promise<SavedEditPlanResponse> =>
      request(
        `/api/edit-plan/timeline/saved?${new URLSearchParams({ videoId }).toString()}`,
      ),
    /** The page's "Dựng": reads missing narration aloud (image videos), builds the whole video and saves it. */
    build: (
      videoId: string,
      options: Omit<EditPlanBuildRequest, "videoId"> = {},
    ): Promise<EditPlanResponse> =>
      request("/api/edit-plan/build", {
        method: "POST",
        body: JSON.stringify({
          videoId,
          ...options,
        } satisfies EditPlanBuildRequest),
      }),
    /** The user's answer to the AI's proposed fixes: the accepted ones are fixed and the video built again (null: none accepted). */
    applyReview: (
      videoId: string,
      accept: string[],
    ): Promise<EditReviewApplyResponse> =>
      request("/api/edit-plan/review/apply", {
        method: "POST",
        body: JSON.stringify({
          videoId,
          accept,
        } satisfies EditReviewApplyRequest),
      }),
    /** The videos exported from CapCut for this video, newest first. */
    reviewExports: (videoId: string): Promise<EditReviewExportsResponse> =>
      request(
        `/api/edit-plan/review/exports?${new URLSearchParams({ videoId }).toString()}`,
      ),
    /** The address of an exported video the editor can play (`modifiedAt` keeps a re-export from being cached). */
    exportVideoUrl: (
      videoId: string,
      name: string,
      modifiedAt?: string,
    ): string =>
      `/api/edit-plan/exports/video?${new URLSearchParams({ videoId, name, ...(modifiedAt ? { v: modifiedAt } : {}) }).toString()}`,
    /** The AI looks at one exported video (takes a minute or two); what it finds goes to the box of problems. */
    /** Deletes one CapCut export of this video (every copy); returns the list again. */
    deleteExport: (
      videoId: string,
      name: string,
    ): Promise<EditReviewExportsResponse> =>
      request(
        `/api/edit-plan/review/exports?${new URLSearchParams({ videoId, name }).toString()}`,
        { method: "DELETE" },
      ),
    /** The AI's look at an exported video under way (poll while it runs). */
    reviewExportLive: (videoId: string): Promise<EditReviewExportLive> =>
      request(
        `/api/edit-plan/review/exports/live?${new URLSearchParams({ videoId }).toString()}`,
      ),
    /** One frame sheet that look cut (4 frames). */
    reviewExportSheetUrl: (videoId: string, index: number, run: number) =>
      `/api/edit-plan/review/exports/sheet?${new URLSearchParams({ videoId, index: String(index), run: String(run) }).toString()}`,
    reviewExport: (
      videoId: string,
      name: string,
    ): Promise<EditReviewExportResponse> =>
      request("/api/edit-plan/review/exports", {
        method: "POST",
        body: JSON.stringify({
          videoId,
          name,
        } satisfies EditReviewExportRequest),
      }),
    /** The box of problems the AI's review could not put right (open ones; `all`: resolved too) and a report to paste. */
    reviewIssues: (
      videoId: string,
      all = false,
    ): Promise<EditReviewIssuesResponse> =>
      request(
        `/api/edit-plan/review/issues?${new URLSearchParams({ videoId, ...(all ? { all: "1" } : {}) }).toString()}`,
      ),
    /** The pictures that need making (again): none picked yet, sent back by the review, or a seated-sprite hint. */
    picturesToRedo: (
      videoId: string,
      all = false,
    ): Promise<EditPicturesToRedoResponse> =>
      request(
        `/api/edit-plan/review/pictures-to-redo?${new URLSearchParams({ videoId, ...(all ? { all: "1" } : {}) }).toString()}`,
      ),
    /** Lines of that list marked done or skipped (null: unmarked again). */
    markPicturesToRedo: (
      videoId: string,
      keys: string[],
      status: "done" | "skipped" | null,
    ): Promise<{ ok: true }> =>
      request("/api/edit-plan/review/pictures-to-redo/mark", {
        method: "POST",
        body: JSON.stringify({ videoId, keys, status }),
      }),
    /** Marks problems done (or opens them again); returns the box as it is then. */
    resolveReviewIssues: (
      videoId: string,
      ids: string[],
      resolved: boolean,
      all = false,
      skipped = false,
    ): Promise<EditReviewIssuesResponse> =>
      request(`/api/edit-plan/review/issues/resolve${all ? "?all=1" : ""}`, {
        method: "POST",
        body: JSON.stringify({
          videoId,
          ids,
          resolved,
          ...(skipped ? { skipped: true } : {}),
        } satisfies EditReviewIssuesResolveRequest),
      }),
    /** "AI tự sửa" the problems seen in an exported video; returns what became of each and the box as it is then. */
    fixExportIssues: (
      videoId: string,
      ids: string[],
      all = false,
    ): Promise<EditExportFixResponse> =>
      request(`/api/edit-plan/review/issues/auto-fix${all ? "?all=1" : ""}`, {
        method: "POST",
        body: JSON.stringify({ videoId, ids } satisfies EditExportFixRequest),
      }),
    /** The scenes approved and unchanged since. */
    approvedScenes: (videoId: string): Promise<{ approved: number[] }> =>
      request(
        `/api/edit-plan/approve?${new URLSearchParams({ videoId }).toString()}`,
      ),
    /** The scenes the user approved (the list replaces the old one): the AI's review leaves them alone. */
    approveScenes: (
      videoId: string,
      scenes: number[],
    ): Promise<{ approved: number[] }> =>
      request("/api/edit-plan/approve", {
        method: "POST",
        body: JSON.stringify({ videoId, scenes } satisfies EditApproveRequest),
      }),
    /** The video's build scores, newest first (golden shots matched, faults per step, rules fighting). */
    scores: (
      videoId: string,
    ): Promise<{
      scores: {
        builtAt: string;
        rulesVersion: number;
        golden?: { matching: number; total: number };
        openByStep: Record<"script" | "shots" | "picture" | "edit", number>;
        editErrors: number;
        ruleConflicts: number;
        undeclaredConflicts: number;
        autoFixes: number;
        /** Open builder faults per "chuẩn phim" criterion (absent in older scores). */
        film?: Record<FilmCriterion, number>;
        renderDrift?: {
          matching: number;
          total: number;
          median: number;
          worst: string[];
        };
      }[];
    }> =>
      request(
        `/api/edit-plan/scores?${new URLSearchParams({ videoId }).toString()}`,
      ),
    /** The video's golden shots ("khung hình chuẩn"): every build is compared with them. */
    goldenShots: (
      videoId: string,
    ): Promise<{
      shots: {
        shot: string;
        source: string;
        capturedAt: string;
        hasFrame: boolean;
      }[];
    }> =>
      request(
        `/api/edit-plan/golden?${new URLSearchParams({ videoId }).toString()}`,
      ),
    /** Keeps these shots ("12/1") of the saved build as golden. */
    keepGolden: (
      videoId: string,
      shots: string[],
      source?: string,
    ): Promise<{ kept: string[]; missing: string[] }> =>
      request("/api/edit-plan/golden", {
        method: "POST",
        body: JSON.stringify({ videoId, shots, ...(source ? { source } : {}) }),
      }),
    removeGolden: (
      videoId: string,
      shots: string[],
    ): Promise<{ removed: number }> =>
      request("/api/edit-plan/golden/remove", {
        method: "POST",
        body: JSON.stringify({ videoId, shots }),
      }),
    /** What the AI said only a new picture can fix. */
    reviewPictures: (videoId: string): Promise<EditReviewPictureNote[]> =>
      request(
        `/api/edit-plan/review/pictures?${new URLSearchParams({ videoId }).toString()}`,
      ),
    /** Sends picture notes to step 2 to be made again (or takes them back). */
    setReviewPictures: (
      videoId: string,
      ids: string[],
      redo: boolean,
    ): Promise<EditReviewPictureNote[]> =>
      request("/api/edit-plan/review/pictures", {
        method: "POST",
        body: JSON.stringify({
          videoId,
          ids,
          redo,
        } satisfies EditReviewPicturesRequest),
      }),
    /** Deletes picture notes the user says are wrong. */
    dismissReviewPictures: (
      videoId: string,
      ids: string[],
    ): Promise<EditReviewPictureNote[]> =>
      request("/api/edit-plan/review/pictures", {
        method: "DELETE",
        body: JSON.stringify({ videoId, ids }),
      }),
    /** Where the build running now is (percent and what it is doing). */
    /** Where the build is; `after`: the build events after this one (step 3's editor view replays them). */
    buildProgress: (videoId: string, after = 0): Promise<EditBuildProgress> =>
      request(
        `/api/edit-plan/build/progress?${new URLSearchParams({ videoId, after: String(after) }).toString()}`,
      ),
    /** The scenes a build covers, their pictures and words: what step 3's editor view shows while it runs. */
    buildPreview: (
      videoId: string,
      range?: { fromScene?: number; toScene?: number },
    ): Promise<BuildPreviewResponse> =>
      request(
        `/api/edit-plan/build-preview?${new URLSearchParams({
          videoId,
          ...(range?.fromScene ? { fromScene: String(range.fromScene) } : {}),
          ...(range?.toScene ? { toScene: String(range.toScene) } : {}),
        }).toString()}`,
      ),
    /** Step 2's sprite preview: a picked sheet cut by the builder and the order it plays its frames. */
    spritePreview: (videoId: string, assetId: string, opts: { person?: boolean; talk?: SpritePreviewTalk } = {}): Promise<SpritePreviewResponse> =>
      request(`/api/edit-plan/sprite-preview?${spritePreviewQuery(videoId, assetId, opts).toString()}`),
    /** URL of one cut frame of a sprite preview (same options as `spritePreview`). */
    spritePreviewFrameUrl: (videoId: string, assetId: string, index: number, opts: { person?: boolean } = {}): string =>
      `/api/edit-plan/sprite-preview/frame?${spritePreviewQuery(videoId, assetId, opts).toString()}&i=${index}`,
    /** Builds the video's timeline (optionally only scenes fromScene..toScene), with what's missing. */
    timeline: (
      videoId: string,
      range: { fromScene?: number; toScene?: number } = {},
    ): Promise<EditPlanResponse> => {
      const query = new URLSearchParams({ videoId });
      if (range.fromScene) query.set("fromScene", String(range.fromScene));
      if (range.toScene) query.set("toScene", String(range.toScene));
      return request(`/api/edit-plan/timeline?${query.toString()}`);
    },
    /** Writes it as a new CapCut project (shown after CapCut is quit and reopened). */
    exportCapcut: (req: CapcutExportRequest): Promise<CapcutExportResponse> =>
      request("/api/edit-plan/capcut", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    /** A code video's film as an editable plan, the saved hand edits on it (nothing is built or saved). */
    codeFilm: (videoId: string): Promise<EditPlanResponse> =>
      request(`/api/edit-plan/code-film?videoId=${encodeURIComponent(videoId)}`),
    /** The plan drawn into an MP4 by Sunbee's own renderer (no CapCut). */
    exportCodeMp4: (req: CodeMp4ExportRequest): Promise<CodeMp4ExportResponse> =>
      request("/api/edit-plan/code-mp4", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    /** The CapCut projects Sunbee wrote for this video, newest first. */
    capcutDrafts: (videoId: string): Promise<CapcutDraftInfo[]> =>
      request(
        `/api/edit-plan/capcut/drafts?videoId=${encodeURIComponent(videoId)}`,
      ),
    /** What a person changed in one of those projects since it was written (nothing is saved). */
    pullCapcut: (videoId: string, folderName: string): Promise<PullResponse> =>
      request("/api/edit-plan/capcut/pull", {
        method: "POST",
        body: JSON.stringify({ videoId, folderName }),
      }),
    /** Saves the picked changes of a pull as the video's hand edits (kept through every rebuild). */
    applyPulled: (
      videoId: string,
      folderName: string,
      changeIds: string[],
    ): Promise<StoredEditOp[]> =>
      request("/api/edit-plan/capcut/apply", {
        method: "POST",
        body: JSON.stringify({ videoId, folderName, changeIds }),
      }),
    /** The video's saved hand edits. */
    overrides: (videoId: string): Promise<StoredEditOp[]> =>
      request(
        `/api/edit-plan/overrides?videoId=${encodeURIComponent(videoId)}`,
      ),
    /** Saves hand edits made in the editor (sounds named by their system-library id). */
    addOverrides: (
      videoId: string,
      ops: EditOpInput[],
    ): Promise<StoredEditOp[]> =>
      request("/api/edit-plan/overrides", {
        method: "POST",
        body: JSON.stringify({ videoId, ops }),
      }),
    deleteOverride: (videoId: string, id: string): Promise<{ ok: true }> =>
      request(
        `/api/edit-plan/overrides/${encodeURIComponent(id)}?videoId=${encodeURIComponent(videoId)}`,
        { method: "DELETE" },
      ),
    /** CapCut built-ins and sound-effect categories a recipe can use. */
    recipeChoices: (): Promise<EditRecipeChoices> =>
      request("/api/edit-plan/recipe-choices"),
    /** An editing skill learned from a sample video link (download, measure, AI read — about a minute). */
    learnStyle: (req: EditStyleLearnRequest): Promise<EditStyleLearnResponse> =>
      request("/api/edit-plan/learn-style", {
        method: "POST",
        body: JSON.stringify(req),
      }),
  },
  assets: {
    /** Research sources (stock sites, library, AI web) with availability for this user. */
    sources: (): Promise<ResearchSourceInfo[]> =>
      request("/api/assets/sources"),
    suggestQueries: (
      req: AssetQuerySuggestRequest,
    ): Promise<AssetQuerySuggestResponse> =>
      request("/api/assets/suggest-queries", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    research: (req: AssetResearchRequest): Promise<AssetResearchResponse> =>
      request("/api/assets/research", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    /** Ready-to-paste prompts for many required assets at once — no image generated, no graphicsStyle/referenceImages. */
    imagePrompts: (
      req: AssetPromptBatchRequest,
    ): Promise<AssetPromptBatchResponse> =>
      request("/api/assets/image-prompts", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    /** Finds, checks and picks a real photo for one real background (every scene showing it). */
    findRealBackground: (
      req: RealBackgroundFindRequest,
    ): Promise<RealBackgroundFindResponse> =>
      request("/api/assets/real-background/find", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    /** Finds, checks and picks a transparent-background PNG of an object for one real item (every scene showing it). */
    findRealItem: (
      req: RealBackgroundFindRequest,
    ): Promise<RealBackgroundFindResponse> =>
      request("/api/assets/real-item/find", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    savedImagePrompts: (videoId: string): Promise<AssetPromptRecord[]> =>
      request(
        `/api/assets/image-prompts?videoId=${encodeURIComponent(videoId)}`,
      ),
    /** Saves a prompt fixed by hand. */
    saveImagePrompt: (req: AssetPromptSaveRequest): Promise<{ ok: true }> =>
      request("/api/assets/image-prompts", {
        method: "PUT",
        body: JSON.stringify(req),
      }),
    selections: (videoId: string): Promise<SceneResource[]> =>
      request(`/api/assets/selections?videoId=${videoId}`),
    /** Pick (or with candidate null, clear) the asset for one required asset of a scene. */
    select: (req: SceneResourceSelectRequest): Promise<SceneResource | null> =>
      request("/api/assets/selections", {
        method: "PUT",
        body: JSON.stringify(req),
      }),
    /** The imports of a video that can still be rolled back, newest first. */
    /** What earlier picture checks found in the pictures picked now (no AI call). */
    pictureCheck: (videoId: string): Promise<PictureCheckResponse> =>
      request(
        `/api/assets/picture-check?${new URLSearchParams({ videoId }).toString()}`,
      ),
    /** Puts the look a character's pictures draw into the roster; returns the stored check results again. */
    pictureCheckRoster: (
      body: PictureCheckRosterRequest,
    ): Promise<PictureCheckResponse> =>
      request("/api/assets/picture-check/roster", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    /** The AI compares the picked pictures with their words, the roster and each other (only new picks are looked at). */
    /** The picture check under way for this video, as it goes (poll while it runs). */
    pictureCheckLive: (videoId: string): Promise<PictureCheckLive> =>
      request(
        `/api/assets/picture-check/live?${new URLSearchParams({ videoId }).toString()}`,
      ),
    runPictureCheck: (
      body: PictureCheckRequest,
    ): Promise<PictureCheckResponse> =>
      request("/api/assets/picture-check", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    /** Each layer's "order sheet" from the scene thumbnails already read (no AI call). */
    thumbnailReadings: (videoId: string): Promise<ThumbnailReadingsResponse> =>
      request(
        `/api/assets/thumbnail-readings?${new URLSearchParams({ videoId }).toString()}`,
      ),
    /** Reads the picked scene thumbnails not read yet (AI), then answers every layer's order sheet. */
    readThumbnails: (
      body: ThumbnailReadingsRequest,
    ): Promise<ThumbnailReadingsResponse> =>
      request("/api/assets/thumbnail-readings", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    selectionBatches: (videoId: string): Promise<SelectionBatch[]> =>
      request(
        `/api/assets/selection-batches?${new URLSearchParams({ videoId }).toString()}`,
      ),
    /** The backups of the picked pictures (newest 3; the app deletes older ones it made) and the old full copies. */
    backups: (): Promise<PickBackupsResponse> => request("/api/assets/backups"),
    /** Makes a backup of every pick now. */
    createBackup: (): Promise<PickBackupsResponse> =>
      request("/api/assets/backups", {
        method: "POST",
        body: JSON.stringify({}),
      }),
    /** Deletes the old whole-database copies beyond the newest 3 backups. */
    cleanBackups: (): Promise<
      PickBackupsResponse & { deleted: number; freedBytes: number }
    > =>
      request("/api/assets/backups/cleanup", {
        method: "POST",
        body: JSON.stringify({}),
      }),
    /** The pictures a backup picked differently from now. */
    backupDiff: (
      videoId: string,
      name: string,
    ): Promise<{ items: PickRestoreItem[] }> =>
      request(
        `/api/assets/backups/diff?${new URLSearchParams({ videoId, name }).toString()}`,
      ),
    /** Puts the chosen pictures back as the backup had them. */
    restorePicks: (
      req: PickRestoreRequest,
    ): Promise<{ restored: number; batchId: string }> =>
      request("/api/assets/backups/restore", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    /** Puts every picture an import touched back as it was. */
    rollbackSelectionBatch: (
      videoId: string,
      batchId: string,
    ): Promise<{ restored: number; batches: SelectionBatch[] }> =>
      request("/api/assets/selection-batches/rollback", {
        method: "POST",
        body: JSON.stringify({
          videoId,
          batchId,
        } satisfies SelectionBatchRollbackRequest),
      }),
    /**
     * Background music taken from a video (shared by Threads → Video and the CapCut templates): only the sound is
     * kept, in the library's "Nhạc nền" folder; the video is never stored.
     */
    music: {
      fromLink: (url: string): Promise<LibraryAsset> =>
        request("/api/assets/music/from-link", {
          method: "POST",
          body: JSON.stringify({ url }),
        }),
      fromVideo: (file: File): Promise<LibraryAsset> => {
        const formData = new FormData();
        formData.set("file", file);
        return requestUpload("/api/assets/music/from-video", formData);
      },
    },
    library: {
      list: (
        params: {
          q?: string;
          type?: LibraryMediaType;
          category?: string;
          /** Only one folder of the library (see `folders`). */
          folder?: string;
          /** Leave out the studio projects' pictures. */
          noStudio?: boolean;
        } = {},
      ): Promise<LibraryAsset[]> => {
        const query = new URLSearchParams();
        if (params.q) query.set("q", params.q);
        if (params.folder) query.set("folder", params.folder);
        if (params.noStudio) query.set("noStudio", "1");
        if (params.type) query.set("type", params.type);
        if (params.category) query.set("category", params.category);
        const qs = query.toString();
        return request(`/api/assets/library${qs ? `?${qs}` : ""}`);
      },
      /** The library's folders: backdrops, background photos, music, memes, one per project, audio, the rest. */
      folders: (): Promise<
        {
          key: string;
          kind:
            | "background"
            | "photo"
            | "music"
            | "meme"
            | "project"
            | "audio"
            | "other";
          name?: string;
          count: number;
        }[]
      > => request("/api/assets/library/folders"),
      /** Brings a Telegram sticker pack into the library (the bot token is kept once it works). */
      importTelegram: (
        link: string,
        token?: string,
      ): Promise<{
        pack: string;
        title: string;
        added: number;
        kept: number;
        skipped: number;
        failed: number;
      }> =>
        request("/api/assets/library/telegram", {
          method: "POST",
          body: JSON.stringify({ link, token }),
        }),
      telegramStatus: (): Promise<{ hasToken: boolean }> =>
        request("/api/assets/library/telegram"),
      upload: (
        file: File,
        meta: { name?: string; tags?: string; description?: string } = {},
      ): Promise<LibraryAsset> => {
        const formData = new FormData();
        formData.set("file", file);
        if (meta.name) formData.set("name", meta.name);
        if (meta.tags) formData.set("tags", meta.tags);
        if (meta.description) formData.set("description", meta.description);
        return requestUpload("/api/assets/library", formData);
      },
      update: (
        id: string,
        patch: { name?: string; tags?: string[]; description?: string },
      ): Promise<LibraryAsset> =>
        request(`/api/assets/library/${id}`, {
          method: "PATCH",
          body: JSON.stringify(patch),
        }),
      delete: (id: string): Promise<void> =>
        request(`/api/assets/library/${id}`, { method: "DELETE" }),
      /** Saves a web image from its link (e.g. found on Google Images) as a library asset. */
      fromUrl: (
        url: string,
        meta: { name?: string; tags?: string[]; description?: string } = {},
      ): Promise<LibraryAsset> =>
        request("/api/assets/library/from-url", {
          method: "POST",
          body: JSON.stringify({ url, ...meta }),
        }),
      /** Keeps a research candidate (an AI-generated image, a stock pick, ...) as a library asset. */
      fromCandidate: (
        candidate: AssetCandidate,
        meta: { name?: string; tags?: string; description?: string } = {},
      ): Promise<LibraryAsset> =>
        request("/api/assets/library/from-candidate", {
          method: "POST",
          body: JSON.stringify({ candidate, ...meta }),
        }),
    },
    /** The system sound library: browse/preview every sound, save single sounds into the library. */
    systemSounds: {
      list: (): Promise<SystemSoundLibrary> =>
        request("/api/assets/system-sounds"),
      audioUrl: (id: string): string =>
        `/api/assets/system-sounds/audio?id=${encodeURIComponent(id)}`,
      save: (id: string): Promise<LibraryAsset> =>
        request("/api/assets/system-sounds/save", {
          method: "POST",
          body: JSON.stringify({ id }),
        }),
      /** Admin: change a sound's name (its id stays). */
      rename: (id: string, name: string): Promise<SystemSound> =>
        request("/api/assets/system-sounds", {
          method: "PATCH",
          body: JSON.stringify({ id, name }),
        }),
      /** Admin: remove a sound and its file from the shared library. */
      remove: (id: string): Promise<{ ok: true }> =>
        request(`/api/assets/system-sounds?id=${encodeURIComponent(id)}`, {
          method: "DELETE",
        }),
      /** Admin: add an audio file to a category. */
      upload: (
        file: File,
        category: string,
        name?: string,
      ): Promise<SystemSound> => {
        const formData = new FormData();
        formData.append("category", category);
        if (name) formData.append("name", name);
        formData.append("file", file);
        return requestUpload("/api/assets/system-sounds/upload", formData);
      },
    },
    /** Ready-made sound-effect packs the user can add to the library with one click. */
    soundPacks: {
      list: (): Promise<SoundEffectPack[]> =>
        request("/api/assets/sound-packs"),
      install: (id: string): Promise<LibraryAsset[]> =>
        request(`/api/assets/sound-packs/${encodeURIComponent(id)}/install`, {
          method: "POST",
        }),
    },
  },
  /** AI training: skills learned from videos and documents, one version per run. */
  /** Image tools ("Công cụ ảnh"): element eraser and background remover. */
  imageTools: {
    info: (target: ImageToolsTarget): Promise<ImageToolsInfo> => {
      const query = new URLSearchParams({ fileId: target.fileId });
      if (target.videoId) query.set("videoId", target.videoId);
      if (target.assetId) query.set("assetId", target.assetId);
      return request(`/api/image-tools/info?${query.toString()}`);
    },
    regions: (
      req: ImageToolsRegionsRequest,
    ): Promise<ImageToolsRegionsResponse> =>
      request("/api/image-tools/regions", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    propose: (
      req: ImageToolsProposeRequest,
    ): Promise<ImageToolsProposeResponse> =>
      request("/api/image-tools/propose", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    erase: (req: ImageToolsEraseRequest): Promise<ImageToolsResult> =>
      request("/api/image-tools/erase", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    background: (req: ImageToolsBackgroundRequest): Promise<ImageToolsResult> =>
      request("/api/image-tools/background", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    save: (req: ImageToolsSaveRequest): Promise<ImageToolsSaveResponse> =>
      request("/api/image-tools/save", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    mask: (req: ImageToolsMaskRequest): Promise<ImageToolsMaskResponse> =>
      request("/api/image-tools/mask", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    /** The AI compares a picture before and after an automatic fix: is the fault gone, and nothing else torn? */
    verify: (req: {
      videoId: string;
      assetId: string;
      beforeFileId: string;
      afterFileId: string;
      grid: { cols: number; rows: number };
      problem: string;
    }): Promise<{ fixed: boolean; note: string }> =>
      request("/api/image-tools/verify", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    /** The picked pictures that are AI edits which took out a desk strip or edge (they tear the person in front). */
    surfaceEdits: (
      videoId: string,
    ): Promise<{ items: ImageToolsSurfaceEdit[] }> =>
      request(
        `/api/image-tools/surface-edits?${new URLSearchParams({ videoId }).toString()}`,
      ),
    /** Puts back the picture an edit was made from, for every slot that shows the edit. */
    revert: (req: {
      videoId: string;
      assetId: string;
      /** Back past every edit in a row that took out a desk strip or edge. */
      surfaces?: boolean;
    }): Promise<{
      url: string;
      picked: number;
      note: string;
      stillEdited: boolean;
    }> =>
      request("/api/image-tools/revert", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    fill: (req: ImageToolsFillRequest): Promise<ImageToolsResult> =>
      request("/api/image-tools/fill", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    duplicates: (
      req: ImageToolsDuplicatesRequest,
    ): Promise<ImageToolsDuplicatesResponse> =>
      request("/api/image-tools/duplicates", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    /** The duplicates look under way for this video, shot by shot (poll while it runs). */
    duplicatesLive: (videoId: string): Promise<ImageToolsDuplicatesLive> =>
      request(
        `/api/image-tools/duplicates/live?${new URLSearchParams({ videoId }).toString()}`,
      ),
    apply: (req: ImageToolsApplyRequest): Promise<ImageToolsSaveResponse> =>
      request("/api/image-tools/apply", {
        method: "POST",
        body: JSON.stringify(req),
      }),
  },

  training: {
    sources: (): Promise<TrainingSourceList[]> =>
      request("/api/training/sources"),
    run: (req: SkillTrainingRequest): Promise<SkillTrainingResult> =>
      request("/api/training/run", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    versions: (skillId: string): Promise<SkillVersion[]> =>
      request(`/api/training/skills/${skillId}/versions`),
    restore: (
      skillId: string,
      versionId: string,
    ): Promise<SkillTrainingResult> =>
      request(`/api/training/skills/${skillId}/versions/${versionId}/restore`, {
        method: "POST",
      }),
    /** Lessons the image-prompt writer learned from its mistakes, newest version first. */
    promptLessons: (): Promise<PromptLessonVersion[]> =>
      request("/api/training/prompt-lessons"),
    /** Learn from a reported wrong prompt/image (saved) or a hand-fixed prompt (proposed when `apply` is false). */
    learnPromptLesson: (
      req: PromptLessonLearnRequest,
    ): Promise<PromptLessonLearnResponse> =>
      request("/api/training/prompt-lessons/learn", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    savePromptLessons: (
      req: PromptLessonSaveRequest,
    ): Promise<PromptLessonVersion> =>
      request("/api/training/prompt-lessons", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    restorePromptLessons: (versionId: string): Promise<PromptLessonVersion> =>
      request(
        `/api/training/prompt-lessons/${encodeURIComponent(versionId)}/restore`,
        {
          method: "POST",
        },
      ),
    /** Image-skill training material: a reusable library of example images. */
    uploadImage: (file: File): Promise<TrainingImageSummary> => {
      const formData = new FormData();
      formData.set("file", file);
      return requestUpload("/api/training/images", formData);
    },
  },
  /** "Threads → Video": the Threads sign-in, the topics followed and the viral posts read for them. */
  threadsVideo: {
    connection: {
      get: (): Promise<ThreadsConnection> =>
        request("/api/threads-video/connection"),
      login: (): Promise<ThreadsConnection> =>
        request("/api/threads-video/connection/login", { method: "POST" }),
      cancel: (): Promise<ThreadsConnection> =>
        request("/api/threads-video/connection/cancel", { method: "POST" }),
      check: (): Promise<ThreadsConnection> =>
        request("/api/threads-video/connection/check", { method: "POST" }),
      forget: (): Promise<ThreadsConnection> =>
        request("/api/threads-video/connection", { method: "DELETE" }),
    },
    topics: {
      list: (): Promise<ThreadsTopic[]> => request("/api/threads-video/topics"),
      create: (input: ThreadsTopicInput): Promise<ThreadsTopic> =>
        request("/api/threads-video/topics", {
          method: "POST",
          body: JSON.stringify(input),
        }),
      update: (id: string, input: ThreadsTopicInput): Promise<ThreadsTopic> =>
        request(`/api/threads-video/topics/${encodeURIComponent(id)}`, {
          method: "PUT",
          body: JSON.stringify(input),
        }),
      remove: (id: string): Promise<{ ok: true }> =>
        request(`/api/threads-video/topics/${encodeURIComponent(id)}`, {
          method: "DELETE",
        }),
    },
    /** How many posts in all, saved, and under no topic. */
    counts: (): Promise<ThreadsCounts> => request("/api/threads-video/counts"),
    /** Loads 20 more new posts in the background: of one topic, or from the home feed sorted into topics. */
    load: {
      start: (
        topicId?: string,
        minLikes?: number,
      ): Promise<ThreadsLoadStatus> =>
        request("/api/threads-video/load", {
          method: "POST",
          body: JSON.stringify({ topicId, minLikes }),
        }),
      status: (): Promise<ThreadsLoadStatus> =>
        request("/api/threads-video/load"),
    },
    /** Backdrop clips offered online: listed with a thumbnail kept here, downloaded into the library when picked. */
    backdrops: {
      catalog: (): Promise<BackdropOffer[]> =>
        request("/api/threads-video/backdrops/catalog"),
      thumbUrl: (id: string) =>
        `/api/threads-video/backdrops/catalog/${encodeURIComponent(id)}/thumb`,
      /** Takes a clip out of the catalog for good. */
      remove: (id: string): Promise<{ ok: true }> =>
        request(
          `/api/threads-video/backdrops/catalog/${encodeURIComponent(id)}`,
          { method: "DELETE" },
        ),
      install: (id: string): Promise<LibraryAsset> =>
        request(
          `/api/threads-video/backdrops/catalog/${encodeURIComponent(id)}/install`,
          { method: "POST" },
        ),
    },
    /** The sound effects a moment can get (what the AI chooses from), to pick one by hand. */
    situationSounds: (): Promise<ThreadsSituationSound[]> =>
      request("/api/threads-video/situation-sounds"),
    /** The pop of a card coming on (a system sound) and its volumes, as the build mixes it; `id` null when there is none. */
    cardSound: (): Promise<
      { id: string; volume: number; partVolume: number } | { id: null }
    > => request("/api/threads-video/card-sound"),
    /** The videos that were built, newest first. */
    built: {
      list: (): Promise<ThreadsBuiltVideo[]> =>
        request("/api/threads-video/built"),
      /** Throws a built video away; its cards and settings stay. */
      remove: (videoId: string): Promise<ThreadsVideo> =>
        request(
          `/api/threads-video/videos/${encodeURIComponent(videoId)}/result`,
          {
            method: "DELETE",
          },
        ),
    },
    /** Reads every post no video was made from again (words, numbers, pictures, comments), in the background. */
    refreshOld: {
      start: (): Promise<ThreadsRefreshStatus> =>
        request("/api/threads-video/refresh-old", { method: "POST" }),
      status: (): Promise<ThreadsRefreshStatus> =>
        request("/api/threads-video/refresh-old"),
    },
    /** The automatic refresh. */
    auto: {
      get: (): Promise<ThreadsAutoSettings> =>
        request("/api/threads-video/auto"),
      update: (
        patch: Partial<Pick<ThreadsAutoSettings, "enabled" | "intervalHours">>,
      ): Promise<ThreadsAutoSettings> =>
        request("/api/threads-video/auto", {
          method: "PUT",
          body: JSON.stringify(patch),
        }),
    },
    posts: {
      /** One page of posts. `topicId: ""` = the posts under no topic; omitted = all of them. */
      list: (
        options: {
          topicId?: string;
          savedOnly?: boolean;
          sort?: ThreadsPostSort;
          page?: number;
          pageSize?: number;
          minLikes?: number;
          /** Only posts that can become a video. */
          videoOnly?: boolean;
        } = {},
      ): Promise<ThreadsPostPage> => {
        const query = new URLSearchParams();
        if (options.minLikes) query.set("minLikes", String(options.minLikes));
        if (options.videoOnly) query.set("video", "1");
        if (options.topicId !== undefined)
          query.set("topicId", options.topicId);
        if (options.savedOnly) query.set("saved", "1");
        if (options.sort) query.set("sort", options.sort);
        if (options.page) query.set("page", String(options.page));
        if (options.pageSize) query.set("pageSize", String(options.pageSize));
        const qs = query.toString();
        return request(`/api/threads-video/posts${qs ? `?${qs}` : ""}`);
      },
      get: (id: string): Promise<ThreadsPost> =>
        request(`/api/threads-video/posts/${encodeURIComponent(id)}`),
      setSaved: (id: string, saved: boolean): Promise<ThreadsPost> =>
        request(`/api/threads-video/posts/${encodeURIComponent(id)}/saved`, {
          method: "POST",
          body: JSON.stringify({ saved }),
        }),
      comments: (id: string): Promise<ThreadsPost> =>
        request(`/api/threads-video/posts/${encodeURIComponent(id)}/comments`, {
          method: "POST",
        }),
      importLink: (input: ThreadsImportRequest): Promise<ThreadsPost> =>
        request("/api/threads-video/posts/import", {
          method: "POST",
          body: JSON.stringify(input),
        }),
      remove: (id: string): Promise<{ ok: true }> =>
        request(`/api/threads-video/posts/${encodeURIComponent(id)}`, {
          method: "DELETE",
        }),
    },
    /** The video being made from a kept post: its cards (screenshots), length and picks. */
    videos: {
      /** The video of this post, started if there is none yet. */
      open: (postId: string): Promise<ThreadsVideo> =>
        request("/api/threads-video/videos", {
          method: "POST",
          body: JSON.stringify({ postId }),
        }),
      get: (id: string): Promise<ThreadsVideo> =>
        request(`/api/threads-video/videos/${encodeURIComponent(id)}`),
      /** `more`: only the cards not taken yet; the video's cards stay as they are. */
      startCapture: (
        id: string,
        options: { more?: boolean } = {},
      ): Promise<ThreadsCaptureStatus> =>
        request(`/api/threads-video/videos/${encodeURIComponent(id)}/capture`, {
          method: "POST",
          body: JSON.stringify(options),
        }),
      /** Takes the picture of one card again; the other cards stay. */
      recaptureCard: (id: string, cardId: string): Promise<ThreadsVideo> =>
        request(
          `/api/threads-video/videos/${encodeURIComponent(id)}/cards/${encodeURIComponent(cardId)}/capture`,
          { method: "POST" },
        ),
      captureStatus: (id: string): Promise<ThreadsCaptureStatus> =>
        request(`/api/threads-video/videos/${encodeURIComponent(id)}/capture`),
      saveSelection: (
        id: string,
        selection: ThreadsVideoSelection,
      ): Promise<ThreadsVideo> =>
        request(
          `/api/threads-video/videos/${encodeURIComponent(id)}/selection`,
          {
            method: "PUT",
            body: JSON.stringify(selection),
          },
        ),
      /** What the "Cài đặt" step chose; only the fields given change. */
      saveSettings: (
        id: string,
        settings: Partial<ThreadsVideoSettings>,
      ): Promise<ThreadsVideo> =>
        request(
          `/api/threads-video/videos/${encodeURIComponent(id)}/settings`,
          {
            method: "PUT",
            // A cleared choice (undefined) goes as null, so the server drops it.
            body: JSON.stringify(settings, (_k, v) =>
              v === undefined ? null : v,
            ),
          },
        ),
      /** Reads the cards aloud and puts the video together, in the background. */
      startBuild: (id: string): Promise<ThreadsBuildStatus> =>
        request(`/api/threads-video/videos/${encodeURIComponent(id)}/build`, {
          method: "POST",
        }),
      buildStatus: (id: string): Promise<ThreadsBuildStatus> =>
        request(`/api/threads-video/videos/${encodeURIComponent(id)}/build`),
      /** Writes the video as a new CapCut project (the build's plan, pictures and sounds); reads missing parts first. */
      exportCapcut: (
        id: string,
      ): Promise<{
        folderName: string;
        folderPath: string;
        durationMs: number;
      }> =>
        request(`/api/threads-video/videos/${encodeURIComponent(id)}/capcut`, {
          method: "POST",
        }),
      /** The voice of every part for the preview (takes read so far), and the reading under way. */
      voice: (id: string): Promise<ThreadsVoiceStatus> =>
        request(`/api/threads-video/videos/${encodeURIComponent(id)}/voice`),
      /** Reads the parts not read yet with the video's voice (local engine, in the background). */
      readVoice: (id: string): Promise<ThreadsVoiceStatus> =>
        request(`/api/threads-video/videos/${encodeURIComponent(id)}/voice`, {
          method: "POST",
        }),
      voiceTakeUrl: (id: string, hash: string): string =>
        `/api/threads-video/videos/${encodeURIComponent(id)}/voice/${hash}`,
      memePicks: (id: string): Promise<ThreadsMomentPicks> =>
        request(
          `/api/threads-video/videos/${encodeURIComponent(id)}/meme-picks`,
        ),
      /** The AI picks the memes and sounds of every card again ("AI chọn lại meme cả video"). */
      repickMemes: (id: string): Promise<ThreadsMomentPicks> =>
        request(
          `/api/threads-video/videos/${encodeURIComponent(id)}/meme-picks/repick`,
          { method: "POST" },
        ),
      /** The AI writes (again) the caption to post the video with; it is kept on the video. */
      writeCaption: (id: string): Promise<ThreadsPostCaption> =>
        request(`/api/threads-video/videos/${encodeURIComponent(id)}/caption`, {
          method: "POST",
        }),
      aiMeme: (id: string, cardId: string): Promise<ThreadsVideo> =>
        request(
          `/api/threads-video/videos/${encodeURIComponent(id)}/cards/${encodeURIComponent(cardId)}/ai-meme`,
          { method: "POST" },
        ),
      remove: (id: string): Promise<{ ok: true }> =>
        request(`/api/threads-video/videos/${encodeURIComponent(id)}`, {
          method: "DELETE",
        }),
    },
  },
  /** Voice library: reusable voices cloned from one reference sample each. */
  voiceover: {
    list: (): Promise<VoiceProfile[]> => request("/api/voiceover/profiles"),
    /** A voice cloned from the user's own recording. */
    create: (name: string, file: File): Promise<VoiceProfile> => {
      const formData = new FormData();
      formData.append("name", name);
      formData.append("file", file);
      return requestUpload("/api/voiceover/profiles", formData);
    },
    rename: (id: string, name: string): Promise<VoiceProfile> =>
      request(`/api/voiceover/profiles/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ name }),
      }),
    /** Stars or unstars one of the user's voices. */
    favorite: (id: string, favorite: boolean): Promise<VoiceProfile> =>
      request(`/api/voiceover/profiles/${id}/favorite`, {
        method: "PUT",
        body: JSON.stringify({ favorite }),
      }),
    delete: (id: string): Promise<void> =>
      request(`/api/voiceover/profiles/${id}`, { method: "DELETE" }),
    /** Reads `text` aloud in this voice (as a line of `mood`, when given); the result is a playable WAV blob. */
    preview: (id: string, text: string, mood?: VoiceMood): Promise<Blob> =>
      requestBlob(`/api/voiceover/profiles/${id}/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mood ? { text, mood } : { text }),
      }),
    /** Which of the user's voices reads each mood for this voice (`null` = this voice itself). */
    setMoods: (
      id: string,
      moods: Partial<Record<VoiceMood, string | null>>,
    ): Promise<VoiceProfile> =>
      request(`/api/voiceover/profiles/${id}/moods`, {
        method: "PUT",
        body: JSON.stringify({ moods }),
      }),
    /** Ready-made voices the user can add to their library with one click. */
    presets: {
      list: (): Promise<VoicePreset[]> => request("/api/voiceover/presets"),
      /** Stars or unstars a catalog voice, installed or not. */
      favorite: (
        id: string,
        favorite: boolean,
      ): Promise<{ id: string; favorite: boolean }> =>
        request(`/api/voiceover/presets/${id}/favorite`, {
          method: "PUT",
          body: JSON.stringify({ favorite }),
        }),
      install: (id: string): Promise<VoiceProfile> =>
        request(`/api/voiceover/presets/${id}/install`, { method: "POST" }),
      /** Reads `text` aloud in a catalog voice, before installing it. */
      preview: (id: string, text: string): Promise<Blob> =>
        requestBlob(`/api/voiceover/presets/${id}/preview`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
        }),
    },
    /** A video's narration read aloud, one audio file per scene. */
    narration: {
      list: (videoId: string): Promise<VoiceoverLine[]> =>
        request(
          `/api/voiceover/videos/${encodeURIComponent(videoId)}/narration`,
        ),
      /** Reads the narration aloud (all scenes or a range); unchanged scenes keep their audio. */
      generate: (
        videoId: string,
        req: NarrationRequest,
      ): Promise<NarrationResult> =>
        request(
          `/api/voiceover/videos/${encodeURIComponent(videoId)}/narration`,
          {
            method: "POST",
            body: JSON.stringify(req),
          },
        ),
    },
  },
  /** Code videos (drawn in code): whether this machine has the engine, and the style picker's previews. */
  codeVideo: {
    status: (): Promise<CodeVideoEngineStatus> => request("/api/code-video/status"),
    /** The paper film: each scene's storyboard and clip, and the running job. */
    paper: (videoId: string): Promise<PaperFilmState> => request(`/api/code-video/paper?videoId=${encodeURIComponent(videoId)}`),
    paperBuild: (req: PaperBuildRequest): Promise<PaperFilmState> => request("/api/code-video/paper/build", { method: "POST", body: JSON.stringify(req) }),
    /** A scene's clip (`clip`), contact sheet (`sheet`) or a shot's still (its number); `version` changes when refilmed. */
    paperMediaUrl: (videoId: string, scene: number, file: string | number, version: string): string =>
      `/api/code-video/paper/media?videoId=${encodeURIComponent(videoId)}&scene=${scene}&file=${file}&v=${encodeURIComponent(version)}`,
    /** The cartoon film ("Hoạt hình"): each scene's drawing and clip, and the running job. */
    cartoon: (videoId: string): Promise<CartoonFilmState> => request(`/api/code-video/cartoon?videoId=${encodeURIComponent(videoId)}`),
    cartoonBuild: (req: CartoonBuildRequest): Promise<CartoonFilmState> => request("/api/code-video/cartoon/build", { method: "POST", body: JSON.stringify(req) }),
    /** A drawn scene's clip; `version` changes when it is drawn again. */
    cartoonMediaUrl: (videoId: string, scene: number, version: string): string =>
      `/api/code-video/cartoon/media?videoId=${encodeURIComponent(videoId)}&scene=${scene}&v=${encodeURIComponent(version)}`,
    /** A style's still (`<preview>.webp`) or drawing clip (`<preview>.mp4`). */
    previewUrl: (name: string): string => `/api/code-video/style-previews/${encodeURIComponent(name)}`,
  },
  /** "Giữ chân người xem": YouTube Studio retention CSVs read and diagnosed per video (step 3). */
  retention: {
    list: (videoId: string): Promise<RetentionReportsResponse> =>
      request(`/api/retention/reports?videoId=${encodeURIComponent(videoId)}`),
    get: (videoId: string, id: string): Promise<RetentionReport> =>
      request(
        `/api/retention/reports/${encodeURIComponent(id)}?videoId=${encodeURIComponent(videoId)}`,
      ),
    upload: (req: RetentionUploadRequest): Promise<RetentionReport> =>
      request("/api/retention/reports", {
        method: "POST",
        body: JSON.stringify(req),
      }),
    delete: (videoId: string, id: string): Promise<void> =>
      request(
        `/api/retention/reports/${encodeURIComponent(id)}?videoId=${encodeURIComponent(videoId)}`,
        { method: "DELETE" },
      ),
  },
  /** "Mẫu CapCut": templates rebuilt from their link as CapCut PC projects (library page). */
  capcutTemplates: {
    list: (): Promise<CapcutTemplate[]> =>
      request("/api/capcut-templates/templates"),
    /** "Tạo template": the learned styles, the templates made, making new ones (job "auto", live). */
    auto: {
      styles: (): Promise<AutoTemplateStyle[]> =>
        request("/api/capcut-templates/auto/styles"),
      styleCoverUrl: (key: string): string =>
        `/api/capcut-templates/auto/styles/${encodeURIComponent(key)}/cover`,
      list: (): Promise<AutoTemplateBuild[]> =>
        request("/api/capcut-templates/auto"),
      make: (req: AutoTemplateRequest): Promise<AutoTemplateResponse> =>
        request("/api/capcut-templates/auto", {
          method: "POST",
          body: JSON.stringify(req),
        }),
      videoUrl: (id: string): string =>
        `/api/capcut-templates/auto/${encodeURIComponent(id)}/video`,
      /** Opens the made template's project in CapCut's editor, in front, to be played there. */
      open: (id: string): Promise<{ note: string }> =>
        request(`/api/capcut-templates/auto/${encodeURIComponent(id)}/open`, {
          method: "POST",
        }),
      /** CapCut exports the made template in the background; the build, now with its video. */
      exportMp4: (id: string): Promise<AutoTemplateBuild> =>
        request(`/api/capcut-templates/auto/${encodeURIComponent(id)}/export`, {
          method: "POST",
        }),
      delete: (id: string): Promise<void> =>
        request(`/api/capcut-templates/auto/${encodeURIComponent(id)}`, {
          method: "DELETE",
        }),
    },
    /** The job under way (or just ended), step by step, or null. */
    live: (): Promise<CapcutTemplateLive | null> =>
      request("/api/capcut-templates/live"),
    add: (link: string, name?: string): Promise<CapcutTemplate> =>
      request("/api/capcut-templates/templates", {
        method: "POST",
        body: JSON.stringify({ link, name }),
      }),
    /** The template's title, read before it is added (to name it first). */
    peek: (link: string): Promise<CapcutTemplatePeek> =>
      request(`/api/capcut-templates/peek?link=${encodeURIComponent(link)}`),
    delete: (id: string): Promise<void> =>
      request(`/api/capcut-templates/templates/${encodeURIComponent(id)}`, {
        method: "DELETE",
      }),
    recheckCache: (id: string): Promise<CapcutTemplate> =>
      request(
        `/api/capcut-templates/templates/${encodeURIComponent(id)}/cache`,
        { method: "POST" },
      ),
    buildProject: (
      id: string,
      req: CapcutTemplateBuildRequest,
    ): Promise<CapcutTemplateBuildResponse> =>
      request(
        `/api/capcut-templates/templates/${encodeURIComponent(id)}/project`,
        {
          method: "POST",
          body: JSON.stringify(req),
        },
      ),
    /** Renames the template in Sunbee and its CapCut project (folder and name); `note` when CapCut kept the old one. */
    rename: (
      id: string,
      name: string,
    ): Promise<{ template: CapcutTemplate; note?: string }> =>
      request(
        `/api/capcut-templates/templates/${encodeURIComponent(id)}/rename`,
        { method: "POST", body: JSON.stringify({ name }) },
      ),
    /** A copy of the template from its last saved version, named `name` ("Đăng thành mẫu mới"). */
    duplicate: (id: string, name: string): Promise<CapcutTemplate> =>
      request(
        `/api/capcut-templates/templates/${encodeURIComponent(id)}/duplicate`,
        { method: "POST", body: JSON.stringify({ name }) },
      ),
    /** Saves the slots' picks + the voice ("Lưu bản nháp"); each save is kept as a version. */
    saveDraft: (
      id: string,
      work: CapcutTemplateWork,
    ): Promise<CapcutTemplate> =>
      request(
        `/api/capcut-templates/templates/${encodeURIComponent(id)}/draft`,
        {
          method: "PUT",
          body: JSON.stringify(work),
        },
      ),
    /** The template's sound as peaks (0–1), for the timeline. */
    waveform: (id: string): Promise<number[]> =>
      request(
        `/api/capcut-templates/templates/${encodeURIComponent(id)}/waveform`,
      ),
    /** A small frame of the template's preview at `ms` (the timeline's filmstrips). */
    frameUrl: (id: string, ms: number): string =>
      `/api/capcut-templates/templates/${encodeURIComponent(id)}/frame?ms=${Math.round(ms)}`,
    /** The saved drafts, newest first. */
    versions: (id: string): Promise<CapcutTemplateVersion[]> =>
      request(
        `/api/capcut-templates/templates/${encodeURIComponent(id)}/versions`,
      ),
    /** The CapCut export of the template's project ("Xuất & so"). */
    /** A voice line's take as the project gets it (speed, loudness evened). */
    voiceTake: (
      profileId: string,
      text: string,
      style: {
        speed?: number;
        tone?: string;
        pause?: number;
        reverb?: number;
        /** Read again: the kept take (and its raw read) dropped first ("Đọc lại"). */
        fresh?: boolean;
      },
    ): Promise<Blob> =>
      requestBlob("/api/capcut-templates/voice-take", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileId, text, ...style }),
      }),
    exportUrl: (id: string, checkedAt: string): string =>
      `/api/capcut-templates/templates/${encodeURIComponent(id)}/export?v=${encodeURIComponent(checkedAt)}`,
    /** Writes the project and has CapCut export it (every effect as CapCut draws it), to show on the page. */
    render: (
      id: string,
      work: CapcutTemplateWork & Pick<CapcutTemplateBuildRequest, "coverImage">,
    ): Promise<CapcutTemplateBuildResponse> =>
      request(
        `/api/capcut-templates/templates/${encodeURIComponent(id)}/render`,
        { method: "POST", body: JSON.stringify(work) },
      ),
    /** Updates the template's CapCut project in place: CapCut's edits taken in first (two-way sync). */
    updateProject: (
      id: string,
      work: CapcutTemplateWork & Pick<CapcutTemplateBuildRequest, "coverImage">,
      /** A project made before syncing: written again whole. */
      overwrite = false,
    ): Promise<CapcutTemplateBuildResponse> =>
      request(
        `/api/capcut-templates/templates/${encodeURIComponent(id)}/update`,
        { method: "POST", body: JSON.stringify({ ...work, overwrite }) },
      ),
    /** The AI's name and description to publish the template with (CapCut's limits). */
    publishInfo: (
      id: string,
      work: CapcutTemplateWork,
    ): Promise<CapcutPublishInfo> =>
      request(
        `/api/capcut-templates/templates/${encodeURIComponent(id)}/publish-info`,
        { method: "POST", body: JSON.stringify({ work }) },
      ),
    /** CapCut's "Đăng làm mẫu" opened on the project with the name and description typed in. */
    publish: (
      id: string,
      info: CapcutPublishInfo,
    ): Promise<{ filled: boolean; note: string }> =>
      request(
        `/api/capcut-templates/templates/${encodeURIComponent(id)}/publish`,
        { method: "POST", body: JSON.stringify(info) },
      ),
    /** What was changed in CapCut on Sunbee's parts, taken into the work (`apply`: replaced pictures kept). */
    pullFromCapcut: (
      id: string,
      work: CapcutTemplateWork,
      apply: boolean,
    ): Promise<CapcutTemplatePull> =>
      request(
        `/api/capcut-templates/templates/${encodeURIComponent(id)}/pull`,
        { method: "POST", body: JSON.stringify({ work, apply }) },
      ),
    exportAndCheck: (id: string): Promise<CapcutTemplateBuildResponse> =>
      request(
        `/api/capcut-templates/templates/${encodeURIComponent(id)}/check`,
        { method: "POST" },
      ),
    /** Free background photos offered online ("Ảnh nền"), not downloaded yet; thumbnails at `photoThumbUrl`. */
    photos: (): Promise<PhotoOffer[]> =>
      request("/api/capcut-templates/photos"),
    photoThumbUrl: (id: string): string =>
      `/api/capcut-templates/photos/${encodeURIComponent(id)}/thumb`,
    installPhoto: (id: string): Promise<LibraryAsset> =>
      request(
        `/api/capcut-templates/photos/${encodeURIComponent(id)}/install`,
        { method: "POST" },
      ),
    blockPhoto: (id: string): Promise<void> =>
      request(`/api/capcut-templates/photos/${encodeURIComponent(id)}`, {
        method: "DELETE",
      }),
    /** Reads an Instagram post from its link: its pictures with previews at `instagramThumbUrl`, none downloaded. */
    readInstagram: (url: string): Promise<InstagramPost> =>
      request("/api/capcut-templates/instagram/read", {
        method: "POST",
        body: JSON.stringify({ url }),
      }),
    /** Opens Instagram's sign-in in the app's browser window; `instagramLoginOpen` tells when it has closed. */
    instagramLogin: (): Promise<{ open: boolean }> =>
      request("/api/capcut-templates/instagram/login", { method: "POST" }),
    instagramLoginOpen: (): Promise<{ open: boolean }> =>
      request("/api/capcut-templates/instagram/login"),
    cancelInstagramLogin: (): Promise<{ open: boolean }> =>
      request("/api/capcut-templates/instagram/login", { method: "DELETE" }),
    instagramThumbUrl: (code: string, index: number): string =>
      `/api/capcut-templates/instagram/${encodeURIComponent(code)}/thumb/${index}`,
    /** Downloads the ticked pictures of a post into the library ("Instagram" folder), in the post's order. */
    downloadInstagram: (
      url: string,
      indexes: number[],
    ): Promise<LibraryAsset[]> =>
      request("/api/capcut-templates/instagram/download", {
        method: "POST",
        body: JSON.stringify({ url, indexes }),
      }),
  },
  projects: {
    list: (): Promise<Project[]> => request("/api/projects"),
    get: (id: string): Promise<Project> => request(`/api/projects/${id}`),
    create: (name: string): Promise<Project> =>
      request("/api/projects", {
        method: "POST",
        body: JSON.stringify({ name }),
      }),
    rename: (id: string, name: string): Promise<void> =>
      request(`/api/projects/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ name }),
      }),
    delete: (id: string): Promise<void> =>
      request(`/api/projects/${id}`, { method: "DELETE" }),
  },
  categories: {
    list: (projectId: string): Promise<Category[]> =>
      request(`/api/categories?projectId=${projectId}`),
    create: (projectId: string, name: string): Promise<Category> =>
      request("/api/categories", {
        method: "POST",
        body: JSON.stringify({ projectId, name }),
      }),
    rename: (id: string, name: string): Promise<void> =>
      request(`/api/categories/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ name }),
      }),
    delete: (id: string): Promise<void> =>
      request(`/api/categories/${id}`, { method: "DELETE" }),
  },
  videos: {
    list: (categoryId: string): Promise<VideoSummary[]> =>
      request(`/api/videos?categoryId=${categoryId}`),
    listByProject: (projectId: string): Promise<VideoSummary[]> =>
      request(`/api/videos?projectId=${projectId}`),
    recent: (limit?: number): Promise<VideoSummary[]> =>
      request(`/api/videos/recent${limit ? `?limit=${limit}` : ""}`),
    get: (id: string): Promise<VideoSummary> => request(`/api/videos/${id}`),
    /** A new video; its format is fixed from here on, its genre can change later. */
    create: (
      categoryId: string,
      name: string,
      kind: Pick<
        VideoCreateRequest,
        "videoFormat" | "codeStyle" | "videoGenre" | "settingDocumentId"
      > = {},
    ): Promise<Video> =>
      request("/api/videos", {
        method: "POST",
        body: JSON.stringify({
          categoryId,
          name,
          ...kind,
        } satisfies VideoCreateRequest),
      }),
    /** Any subset of the video's settings (`null` clears one); returns the updated video. */
    update: (id: string, patch: VideoUpdateRequest): Promise<VideoSummary> =>
      request(`/api/videos/${id}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      }),
    setFrameRatio: (id: string, frameRatio: FrameRatio): Promise<void> =>
      request(`/api/videos/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ frameRatio }),
      }),
    rename: (id: string, name: string): Promise<void> =>
      request(`/api/videos/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ name }),
      }),
    delete: (id: string): Promise<void> =>
      request(`/api/videos/${id}`, { method: "DELETE" }),
    /** A copy in the same category with the script, scenes and shots (not the pictures or builds); answers the new video. */
    duplicate: (id: string, name?: string): Promise<VideoSummary> =>
      request(`/api/videos/${id}/duplicate`, {
        method: "POST",
        body: JSON.stringify({ name }),
      }),
    /** A sales video's product photos (step 2): `required` = the genre needs at least one before step 2 makes anything. */
    productImages: {
      list: (videoId: string): Promise<ProductPhotosState> => request(`/api/videos/${videoId}/product-images`),
      /** Reads the analyzed script and decides how many photos its scenes ask for. */
      plan: (videoId: string): Promise<ProductPhotosState> =>
        request(`/api/videos/${videoId}/product-images/plan`, { method: "POST" }),
      /** `slot`: the place of the plan the photo is for. `reference`: the user's own photo of the product, attached to the ChatGPT prompts (fills no place). */
      add: (videoId: string, file: File, slot?: number, reference?: boolean): Promise<VideoProductImage> => {
        const formData = new FormData();
        formData.set("file", file);
        if (slot !== undefined) formData.set("slot", String(slot));
        if (reference) formData.set("reference", "1");
        return requestUpload(`/api/videos/${videoId}/product-images`, formData);
      },
      removeBackground: (videoId: string, imageId: string): Promise<VideoProductImage> =>
        request(`/api/videos/${videoId}/product-images/${imageId}/background`, { method: "POST" }),
      restoreBackground: (videoId: string, imageId: string): Promise<VideoProductImage> =>
        request(`/api/videos/${videoId}/product-images/${imageId}/restore`, { method: "POST" }),
      remove: (videoId: string, imageId: string): Promise<void> =>
        request(`/api/videos/${videoId}/product-images/${imageId}`, { method: "DELETE" }),
      fileUrl: (fileId: string): string => `/api/files/${fileId}`,
    },
  },
};
