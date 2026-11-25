import {
  pickGenreSkill,
  resolveSkillId,
} from "../../../shared/skill-resolution.js";
import { VIDEO_GENRE_WORDS } from "../../../shared/video-format.js";
import { DEFAULT_FRAME_RATIO } from "../../../shared/frame-ratio.js";
import { realBackgroundShareOf } from "../../../shared/real-backgrounds.js";
import type {
  DocumentRecord,
  SkillType,
  StyleTemplate,
} from "../../../shared/types.js";
import type { ContextInput } from "../../services/ai/context.js";
import { listLinkedDocuments } from "../../services/db/documents-repo.js";
import {
  getTemplateById,
  listTemplates,
} from "../../services/db/style-templates-repo.js";
import { getVideo } from "../../services/db/videos-repo.js";
import { getSettings } from "../../settings-store.js";
import {
  getSkillExamples,
  projectIdForVideo,
  type Caller,
} from "../../services/skills/skills.js";

/**
 * The caller's own skill of `type` for the video's genre (and format), or null — see
 * `shared/skill-resolution.ts`. Only the caller's skills: an admin sees everyone's, but uses their own.
 */
export function genreSkillFor(
  caller: Caller,
  videoId: string | undefined,
  type: SkillType,
): StyleTemplate | null {
  if (!videoId) return null;
  const admin = caller.role === "admin";
  const video = getVideo(caller.id, admin, videoId);
  if (!video?.videoGenre) return null;
  const own = listTemplates(caller.id, admin).filter(
    (s) => !s.userId || s.userId === caller.id,
  );
  return pickGenreSkill(own, type, video.videoFormat, video.videoGenre);
}

/** The video's genre in words, for prompts ("hài hước"…); undefined without a video or a genre. */
export function videoGenreWordsFor(
  caller: Caller,
  videoId: string | undefined,
): string | undefined {
  if (!videoId) return undefined;
  const genre = getVideo(
    caller.id,
    caller.role === "admin",
    videoId,
  )?.videoGenre;
  return genre ? VIDEO_GENRE_WORDS[genre] : undefined;
}

/** The video's frame shape ("16:9"…; the default when it never picked one). */
export function videoFrameRatioFor(
  caller: Caller,
  videoId: string | undefined,
): string {
  const video = videoId
    ? getVideo(caller.id, caller.role === "admin", videoId)
    : null;
  return video?.frameRatio ?? DEFAULT_FRAME_RATIO;
}

/** The share of backgrounds (0–1) the video's "real-photo backgrounds" switch aims at. */
export function videoRealBackgroundShareFor(caller: Caller, videoId: string | undefined): number {
  const video = videoId ? getVideo(caller.id, caller.role === "admin", videoId) : null;
  return realBackgroundShareOf(video?.realBackgroundPercent);
}

/** The video's "item ảnh thật" switch: on or off, and the share (0–1) it aims at. */
export function videoRealItemsFor(caller: Caller, videoId: string | undefined): { enabled: boolean; share: number } {
  const video = videoId ? getVideo(caller.id, caller.role === "admin", videoId) : null;
  return { enabled: video?.realItems === true, share: realBackgroundShareOf(video?.realItemPercent) };
}

/** Whether the video has the "real-photo backgrounds" switch on. */
export function videoRealBackgroundsFor(caller: Caller, videoId: string | undefined): boolean {
  const video = videoId ? getVideo(caller.id, caller.role === "admin", videoId) : null;
  return video?.realBackgrounds === true;
}

/**
 * The video's image skill — the same one the Assets step shows and the edit step's fonts follow: the video's own
 * pick, else its genre's, else the user's last choice. Null when there is none (or it was deleted).
 */
export function graphicsSkillOf(
  caller: Caller,
  videoId: string | undefined,
): StyleTemplate | null {
  if (!videoId) return null;
  const admin = caller.role === "admin";
  const video = getVideo(caller.id, admin, videoId);
  if (!video) return null;
  const skillId =
    video.graphicsSkillId ??
    genreSkillFor(caller, videoId, "image")?.id ??
    getSettings(caller.id).assetsGraphicsSkillId;
  const skill = skillId ? getTemplateById(caller.id, admin, skillId) : null;
  return skill?.type === "image" ? skill : null;
}

/** Visual style shown to the scene breakdown at most this long (the image prompts get the whole skill). */
// The whole style text: its sprite-sheet and background rules sit at the end and decide how characters are planned.
const VISUAL_STYLE_CHARS = 8000;

/**
 * How the video's pictures look, for prompts: its image skill (the one the Assets step uses — the video's
 * own pick, else its genre's, else the user's last choice). Undefined when there is none.
 */
export function visualStyleFor(
  caller: Caller,
  videoId: string | undefined,
): string | undefined {
  const skill = graphicsSkillOf(caller, videoId);
  const style =
    skill?.type === "image" ? skill.graphicsStyle?.trim() : undefined;
  if (!style) return undefined;
  return style.length > VISUAL_STYLE_CHARS
    ? `${style.slice(0, VISUAL_STYLE_CHARS)}…`
    : style;
}

/**
 * Everything a script task should know besides the script itself: the
 * chosen skill (style + instructions), its approved examples, and the
 * reference documents attached to the skill and to the video's project.
 * `skillId` is the explicit pick (`""` = none); absent, the video's genre
 * skill of `genreType` is used, if there is one.
 */
export function loadScriptContext(
  caller: Caller,
  {
    skillId,
    videoId,
    genreType,
  }: { skillId?: string; videoId?: string; genreType?: SkillType },
): ContextInput {
  const resolved = resolveSkillId(
    skillId,
    skillId === undefined && genreType
      ? genreSkillFor(caller, videoId, genreType)
      : null,
  );
  const skill = resolved
    ? (getTemplateById(caller.id, caller.role === "admin", resolved) ??
      undefined)
    : undefined;

  const documents: DocumentRecord[] = [];
  const seen = new Set<string>();
  const addDocuments = (docs: DocumentRecord[]) => {
    for (const doc of docs) {
      if (!seen.has(doc.id)) {
        seen.add(doc.id);
        documents.push(doc);
      }
    }
  };
  if (skill) addDocuments(listLinkedDocuments("skill", skill.id));
  const projectId = videoId ? projectIdForVideo(videoId) : null;
  if (projectId) addDocuments(listLinkedDocuments("project", projectId));

  return {
    skill,
    examples: skill ? getSkillExamples(caller, skill.id) : [],
    documents,
  };
}
