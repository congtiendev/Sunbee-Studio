import { randomUUID } from "node:crypto";
import {
  THREADS_CARD_WIDTH_DEFAULT,
  THREADS_DEFAULT_SETTINGS,
  mediaOfCard,
  type ThreadsBuiltVideo,
  type ThreadsVideo,
  type ThreadsVideoCard,
  type ThreadsVideoMode,
  type ThreadsVideoResult,
  type ThreadsVideoSettings,
  type ThreadsVideoStatus,
} from "../../../shared/threads-video.js";
import { getDb } from "../../services/db/client.js";
import { getPost } from "./repo.js";

interface VideoRow {
  id: string;
  user_id: string;
  post_id: string;
  mode: ThreadsVideoMode;
  status: ThreadsVideoStatus;
  length_seconds: number;
  card_width: number;
  cards_json: string;
  settings_json: string | null;
  result_json: string | null;
  captured_at: string | null;
  error: string | null;
  created_at: string;
  updated_at: string;
}

const parseCards = (json: string): ThreadsVideoCard[] => {
  try {
    const value = JSON.parse(json) as unknown;
    return Array.isArray(value) ? (value as ThreadsVideoCard[]) : [];
  } catch {
    return [];
  }
};

const parseJson = <T>(json: string | null): T | null => {
  if (!json) return null;
  try {
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
};

const rowToVideo = (row: VideoRow): ThreadsVideo => ({
  id: row.id,
  postId: row.post_id,
  mode: row.mode,
  status: row.status,
  lengthSeconds: row.length_seconds,
  cardWidth: row.card_width,
  cards: parseCards(row.cards_json),
  settings: {
    ...THREADS_DEFAULT_SETTINGS,
    ...(parseJson<Partial<ThreadsVideoSettings>>(row.settings_json) ?? {}),
  },
  ...(parseJson<ThreadsVideoResult>(row.result_json)
    ? { result: parseJson<ThreadsVideoResult>(row.result_json)! }
    : {}),
  ...(row.captured_at ? { capturedAt: row.captured_at } : {}),
  ...(row.error ? { error: row.error } : {}),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export function getVideo(userId: string, id: string): ThreadsVideo | null {
  const row = getDb()
    .prepare("SELECT * FROM threads_videos WHERE user_id = ? AND id = ?")
    .get(userId, id) as VideoRow | undefined;
  return row ? withMedia(userId, rowToVideo(row)) : null;
}

/** Cards photographed before their pictures were counted get the count from the post (it decides how long they stay). */
function withMedia(userId: string, video: ThreadsVideo): ThreadsVideo {
  if (video.cards.every((c) => c.media !== undefined)) return video;
  const post = getPost(userId, video.postId);
  if (!post) return video;
  return {
    ...video,
    cards: video.cards.map((c) =>
      c.media === undefined ? { ...c, media: mediaOfCard(post, c) } : c,
    ),
  };
}

/** The video being made from this post (the latest one), or null. */
export function latestVideoOfPost(
  userId: string,
  postId: string,
): ThreadsVideo | null {
  const row = getDb()
    .prepare(
      "SELECT * FROM threads_videos WHERE user_id = ? AND post_id = ? ORDER BY created_at DESC LIMIT 1",
    )
    .get(userId, postId) as VideoRow | undefined;
  return row ? rowToVideo(row) : null;
}

export function createVideo(
  userId: string,
  postId: string,
  lengthSeconds: number,
): ThreadsVideo {
  const id = randomUUID();
  const now = new Date().toISOString();
  getDb()
    .prepare(
      `INSERT INTO threads_videos (id, user_id, post_id, mode, status, length_seconds, cards_json, card_width, created_at, updated_at)
       VALUES (?, ?, ?, 'screenshot', 'draft', ?, '[]', ?, ?, ?)`,
    )
    .run(
      id,
      userId,
      postId,
      lengthSeconds,
      THREADS_CARD_WIDTH_DEFAULT,
      now,
      now,
    );
  return getVideo(userId, id)!;
}

/** Changes the fields given (the others stay) and returns the video. */
export function updateVideo(
  userId: string,
  id: string,
  patch: {
    status?: ThreadsVideoStatus;
    lengthSeconds?: number;
    cardWidth?: number;
    cards?: ThreadsVideoCard[];
    settings?: ThreadsVideoSettings;
    /** An object sets the last built video, null forgets it. */
    result?: ThreadsVideoResult | null;
    capturedAt?: string;
    /** A string sets the error, null clears it. */
    error?: string | null;
  },
): ThreadsVideo | null {
  const sets: string[] = ["updated_at = @now"];
  const params: Record<string, string | number | null> = {
    now: new Date().toISOString(),
    id,
    userId,
  };
  if (patch.status !== undefined) {
    sets.push("status = @status");
    params.status = patch.status;
  }
  if (patch.lengthSeconds !== undefined) {
    sets.push("length_seconds = @length");
    params.length = patch.lengthSeconds;
  }
  if (patch.cardWidth !== undefined) {
    sets.push("card_width = @cardWidth");
    params.cardWidth = patch.cardWidth;
  }
  if (patch.cards !== undefined) {
    sets.push("cards_json = @cards");
    params.cards = JSON.stringify(patch.cards);
  }
  if (patch.settings !== undefined) {
    sets.push("settings_json = @settings");
    params.settings = JSON.stringify(patch.settings);
  }
  if (patch.result !== undefined) {
    sets.push("result_json = @result");
    params.result = patch.result ? JSON.stringify(patch.result) : null;
  }
  if (patch.capturedAt !== undefined) {
    sets.push("captured_at = @capturedAt");
    params.capturedAt = patch.capturedAt;
  }
  if (patch.error !== undefined) {
    sets.push("error = @error");
    params.error = patch.error;
  }
  const result = getDb()
    .prepare(
      `UPDATE threads_videos SET ${sets.join(", ")} WHERE user_id = @userId AND id = @id`,
    )
    .run(params);
  return result.changes > 0 ? getVideo(userId, id) : null;
}

/** Every video that was built, newest first, with the post it is about. */
export function listBuiltVideos(userId: string): ThreadsBuiltVideo[] {
  const rows = getDb()
    .prepare(
      `SELECT v.*, p.username AS p_username, p.text AS p_text, p.url AS p_url, p.avatar_url AS p_avatar
       FROM threads_videos v JOIN threads_posts p ON p.id = v.post_id AND p.user_id = v.user_id
       WHERE v.user_id = ? AND v.result_json IS NOT NULL
       ORDER BY v.updated_at DESC`,
    )
    .all(userId) as (VideoRow & {
    p_username: string;
    p_text: string;
    p_url: string;
    p_avatar: string | null;
  })[];
  return rows.flatMap((row) => {
    const result = parseJson<ThreadsVideoResult>(row.result_json);
    if (!result) return [];
    const cards = parseCards(row.cards_json).filter((c) => c.included);
    return [
      {
        videoId: row.id,
        postId: row.post_id,
        username: row.p_username,
        text: row.p_text,
        postUrl: row.p_url,
        ...(row.p_avatar ? { avatarUrl: row.p_avatar } : {}),
        ...(cards[0] ? { coverFileId: cards[0].fileId } : {}),
        cardCount: cards.length,
        result,
      },
    ];
  });
}

/** Deletes the video; returns the files of its cards (to delete too), or null when it isn't this user's. */
export function deleteVideo(userId: string, id: string): string[] | null {
  const video = getVideo(userId, id);
  if (!video) return null;
  getDb()
    .prepare("DELETE FROM threads_videos WHERE user_id = ? AND id = ?")
    .run(userId, id);
  return [
    ...video.cards.map((c) => c.fileId),
    ...(video.result ? [video.result.fileId] : []),
  ];
}

/** Deletes every video made from a post (the post is going away); returns their card files. */
export function deleteVideosOfPost(userId: string, postId: string): string[] {
  const rows = getDb()
    .prepare("SELECT * FROM threads_videos WHERE user_id = ? AND post_id = ?")
    .all(userId, postId) as VideoRow[];
  getDb()
    .prepare("DELETE FROM threads_videos WHERE user_id = ? AND post_id = ?")
    .run(userId, postId);
  return rows.flatMap((r) => [
    ...parseCards(r.cards_json).map((c) => c.fileId),
    ...(parseJson<ThreadsVideoResult>(r.result_json)
      ? [parseJson<ThreadsVideoResult>(r.result_json)!.fileId]
      : []),
  ]);
}

/** Videos whose work was going on when the server stopped (a run after capture, or the AI's style choice). */
export function videosToResume(): { userId: string; id: string }[] {
  return (
    getDb()
      .prepare(
        `SELECT user_id, id FROM threads_videos
         WHERE settings_json LIKE '%"afterCapture"%' OR settings_json LIKE '%"autoStyle":{"status":"running"%'`,
      )
      .all() as { user_id: string; id: string }[]
  ).map((r) => ({ userId: r.user_id, id: r.id }));
}
