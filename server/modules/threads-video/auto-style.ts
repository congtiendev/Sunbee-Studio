// The genre, voice and music of a Threads video, chosen from its post when the video is made (the user's rule,
// 29/11/2026: a post that isn't funny gets no memes, and the voice and music follow what the post is). The AI reads the
// post and a few liked comments (`threadsVideo.chooseStyle`); a comedy is always read by the genre's voice. Only the
// settings the user has not set by hand change (`settings.userSet`), and it runs once per video (`settings.autoStyle`).
import {
  THREADS_STYLE_FIELDS,
  cleanCardText,
  type ThreadsVideo,
} from "../../../shared/threads-video.js";
import { GENRE_DEFAULT_VOICE } from "../../../shared/video-format.js";
import {
  VOICE_GROUP_LABELS,
  voiceGroupOf,
} from "../../../shared/voice-groups.js";
import {
  firstAvailableProvider,
  runTask,
  taskContextFor,
} from "../../services/ai/task.js";
import { logger } from "../../services/logger.js";
import { installPreset } from "../../services/voice/presets.js";
import { VIENEU_PRESETS } from "../../services/voice/vieneu-presets.js";
import { searchLibrary } from "../assets/repo.js";
import { listVoiceProfiles } from "../voiceover/repo.js";
import { getPost, getTopic } from "./repo.js";
import { chooseStyleTask } from "./tasks/choose-style.js";
import { getVideo, updateVideo } from "./video-repo.js";

/** Comments shown to the AI with the post: the most liked few. */
const COMMENTS = 6;

const running = new Set<string>();

/** What the AI hears of a voice: how it sounds (its group, `voice-groups.ts`) and whether it is installed. */
function aboutVoice(
  voice: { name: string; presetId?: string; presetVoiceId?: string },
  installed: boolean,
): string | undefined {
  const group = voiceGroupOf(voice);
  const parts = [
    ...((voice.presetVoiceId ?? voice.presetId) === "Adam bựa"
      ? ["giọng hài, bựa"]
      : []),
    ...(group ? [VOICE_GROUP_LABELS[group]] : []),
    ...(installed ? ["đã cài"] : []),
  ];
  return parts.length > 0 ? parts.join("; ") : undefined;
}

/**
 * Starts choosing the video's genre, voice and music from its post, in the background (it waits for the AI, which may
 * be the Claude Desktop queue). Does nothing when it ran already or is running. Answers the video as it is now.
 */
export function startAutoStyle(
  userId: string,
  video: ThreadsVideo,
): ThreadsVideo {
  if (video.settings.autoStyle || running.has(video.id)) return video;
  running.add(video.id);
  const marked =
    updateVideo(userId, video.id, {
      settings: { ...video.settings, autoStyle: { status: "running" } },
    }) ?? video;
  void chooseStyle(userId, video.id)
    .catch((err) => {
      logger.warn("threads auto style failed", {
        error: err instanceof Error ? err.message : String(err),
      });
      const now = getVideo(userId, video.id);
      if (now)
        updateVideo(userId, video.id, {
          settings: {
            ...now.settings,
            autoStyle: {
              status: "failed",
              reason:
                "AI không chọn được thể loại, giọng và nhạc: chọn tay ở thẻ Video.",
            },
          },
        });
    })
    .finally(() => running.delete(video.id));
  return marked;
}

/** A video left `running` by a restart of the server is asked again. */
export function resumeAutoStyle(
  userId: string,
  video: ThreadsVideo,
): ThreadsVideo {
  if (video.settings.autoStyle?.status !== "running" || running.has(video.id))
    return video;
  const { autoStyle: _, ...rest } = video.settings;
  return startAutoStyle(userId, { ...video, settings: rest });
}

async function chooseStyle(userId: string, videoId: string): Promise<void> {
  const video = getVideo(userId, videoId);
  if (!video) return;
  const post = getPost(userId, video.postId);
  if (!post) throw new Error("post gone");
  const topic = post.topicId ? getTopic(userId, post.topicId)?.name : undefined;

  // The voices: the user's own, then the recommended built-in ones not installed yet.
  const profiles = listVoiceProfiles(userId);
  const installed = new Set(profiles.map((p) => p.presetId).filter(Boolean));
  const voices: {
    name: string;
    about?: string;
    profileId?: string;
    presetId?: string;
  }[] = [
    ...profiles.map((p) => ({
      name: p.name,
      profileId: p.id,
      about: aboutVoice(p, true),
    })),
    ...VIENEU_PRESETS.filter((p) => p.editorsPick && !installed.has(p.id)).map(
      (p) => ({
        name: p.name,
        presetId: p.id,
        about: aboutVoice({ name: p.name, presetId: p.id }, false),
      }),
    ),
  ];
  const tracks = searchLibrary(userId, false, {
    mediaType: "audio",
    limit: 500,
  }).filter((a) => a.tags.includes("nhac-nen"));

  const ctx = taskContextFor(userId);
  const provider = firstAvailableProvider(ctx);
  if (!provider && ctx.aiSource !== "desktop") throw new Error("no AI");
  const answer = await runTask(
    chooseStyleTask,
    {
      post: cleanCardText(post.text),
      ...(topic ? { topic } : {}),
      comments: [...(post.comments ?? [])]
        .filter((c) => !c.replyTo && c.text.trim())
        .sort((a, b) => b.likes - a.likes)
        .slice(0, COMMENTS)
        .map((c) => cleanCardText(c.text)),
      voices: voices.map((v, index) => ({
        index,
        name: v.name,
        ...(v.about ? { about: v.about } : {}),
      })),
      tracks: tracks.map((t, index) => ({
        index,
        name: t.name,
        ...(t.description ? { about: t.description } : {}),
      })),
      provider: provider ?? "claude",
    },
    ctx,
  );

  // A comedy is read by the genre's voice (the user's rule); otherwise the AI's pick.
  const genreVoice = GENRE_DEFAULT_VOICE[answer.videoGenre];
  const voice = genreVoice
    ? {
        presetId: genreVoice,
        profileId: profiles.find((p) => p.presetId === genreVoice)?.id,
      }
    : answer.voice !== undefined
      ? voices[answer.voice]
      : undefined;
  const voiceProfileId =
    voice?.profileId ??
    (voice?.presetId
      ? (await installPreset(userId, voice.presetId)).id
      : undefined);
  const musicFileId =
    answer.track !== undefined ? tracks[answer.track]?.fileId : undefined;

  // What the user set while the AI was reading stays.
  const now = getVideo(userId, videoId);
  if (!now) return;
  const mine = new Set(now.settings.userSet ?? []);
  const chosen = {
    videoGenre: answer.videoGenre,
    voiceProfileId,
    musicFileId,
    editStyle: answer.editStyle,
  };
  const settings = { ...now.settings };
  for (const field of THREADS_STYLE_FIELDS) {
    if (mine.has(field)) continue;
    const value = chosen[field];
    if (field === "videoGenre") settings.videoGenre = answer.videoGenre;
    else if (field === "editStyle") {
      if (answer.editStyle) settings.editStyle = answer.editStyle;
      // A "fast" compilation ends on its last card, with no outro (sample 2).
      // …unless the user set the outro by hand (1/12/2026).
      if (answer.editStyle === "fast" && !settings.outroByHand)
        settings.outro = false;
    } else if (value) settings[field] = value;
  }
  settings.autoStyle = {
    status: "done",
    ...(answer.reason ? { reason: answer.reason } : {}),
  };
  updateVideo(userId, videoId, { settings });
}
