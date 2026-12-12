import { randomUUID } from "node:crypto";
import {
  THREADS_TIMING,
  autoSelectCards,
  previewTimeline,
  mediaOfCard,
  type ThreadsCardMask,
  type ThreadsCaptureSlot,
  type ThreadsCaptureStatus,
  type ThreadsVideo,
  type ThreadsVideoCard,
} from "../../../shared/threads-video.js";
import { registerBusyCounter } from "../../services/busy.js";
import { logger } from "../../services/logger.js";
import { deleteFile, saveFile } from "../../services/storage/files.js";
import { answerPicksFor } from "./answer-picks.js";
import { preparePictureKeys } from "./picture-keys.js";
import { captureShots } from "./capture.js";
import {
  candidateBudget,
  gatherCandidates,
  pageOrderCodes,
  playOrderCandidates,
} from "./cards.js";
import { getPost } from "./repo.js";
import { refreshPost } from "./refresh.js";
import { getVideo, updateVideo } from "./video-repo.js";

/**
 * Taking the screenshots of a video's cards, in the background. One run per video; progress lives in memory and the
 * page asks for it. A run reads the post's comments first when they were never read (the author's parts and the most
 * liked comments are what become cards), then photographs the post and the chosen comments on the phone-sized page.
 *
 * The status is what really happens, card by card: each picture is stored the moment it is taken and handed to the
 * page in its slot, so the page can show the pictures arriving instead of a bar.
 */
/** The cards taken must play at least this share of the video's length before the capture ends (a little over). */
const CAPTURE_ENOUGH = 1.15;
/** Capture passes at most (each reads more comments and takes the cards still missing). */
const CAPTURE_PASSES = 3;

const jobs = new Map<string, ThreadsCaptureStatus>();
registerBusyCounter(
  () => [...jobs.values()].filter((job) => job.running).length,
);

export function captureStatus(videoId: string): ThreadsCaptureStatus {
  const job = jobs.get(videoId);
  return job
    ? {
        ...job,
        ...(job.slots ? { slots: job.slots.map((s) => ({ ...s })) } : {}),
      }
    : { running: false, done: 0, total: 0 };
}

const errorMessage = (err: unknown) =>
  err instanceof Error ? err.message : String(err);

const SNIPPET_CHARS = 140;

/** Starts taking the cards' pictures; answers at once with where it is. Throws when one is already running. */
export function startCapture(
  userId: string,
  videoId: string,
  /** Only the cards not taken yet ("Chụp thêm bình luận"): the ones the video has keep their pictures and choices. */
  { more = false }: { more?: boolean } = {},
): ThreadsCaptureStatus {
  if (jobs.get(videoId)?.running)
    throw new Error("Đang chụp thẻ của video này rồi.");
  const video = getVideo(userId, videoId);
  if (!video) throw new Error("Không tìm thấy video.");
  const status: ThreadsCaptureStatus = {
    running: true,
    phase: "comments",
    step: "Đọc bình luận của bài",
    done: 0,
    total: 0,
    startedAt: new Date().toISOString(),
  };
  jobs.set(videoId, status);
  updateVideo(userId, videoId, { status: "capturing", error: null });
  void run(userId, videoId, status, more);
  return captureStatus(videoId);
}

async function run(
  userId: string,
  videoId: string,
  status: ThreadsCaptureStatus,
  more = false,
  /** Which pass of the capture this is (a short one reads more comments and takes more cards, up to CAPTURE_PASSES). */
  pass = 1,
): Promise<void> {
  /** Pictures stored by this run, so a failed run can take them back. */
  const stored: string[] = [];
  const bodyHeights = new Map<string, number>();
  const shotOf = new Map<
    string,
    { replyCodes: string[]; partTops: number[]; masks: ThreadsCardMask[] }
  >();
  try {
    const video = getVideo(userId, videoId)!;
    let post = getPost(userId, video.postId);
    if (!post) throw new Error("Bài này không còn trong danh sách.");

    // Read the comments when they never were — or when an earlier read found none (a read can come back empty) — or
    // when those kept do not fill the length: the page is read again keeping quieter comments too, the liveliest first.
    // Each later pass keeps more of the quieter comments.
    const budget = candidateBudget(video.lengthSeconds) * pass;
    const cardsBefore = video.cards.length;
    if (!post.commentsCrawledAt || (post.comments?.length ?? 0) === 0) {
      post = (await refreshPost(userId, post.id, budget)) ?? post;
    } else if (
      !more ||
      pass > 1 ||
      !gatherCandidates(post, video.lengthSeconds).full
    ) {
      // "Chụp lại" always reads the comments again (their hearts now, and the threads as the page draws them, so the
      // answers worth joining make one card with their comment); "Chụp thêm" only when those kept fall short.
      status.step = more
        ? "Đọc thêm bình luận cho đủ độ dài video"
        : "Đọc lại bình luận mới nhất";
      try {
        post = (await refreshPost(userId, post.id, budget)) ?? post;
      } catch (err) {
        // The comments already kept still make a (shorter) video.
        logger.warn("threads capture: could not read more comments", {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    status.commentsRead = post.comments?.length ?? 0;
    status.wantedSeconds = video.lengthSeconds;

    // As many cards as the length asks for: the post, its author's parts, then the most liked comments (quieter ones
    // only when the lively ones fall short).
    // The comments' pictures fingerprinted first: the same picture posted again is one card, not three.
    await preparePictureKeys(userId, post);
    // Which answers join each thread's card: the AI's pick of the funny ones (the rule of hearts when it does not
    // answer in time).
    status.step = "Chọn câu trả lời buồn cười trong các chuỗi";
    const picks = await answerPicksFor(userId, post);
    const candidates = playOrderCandidates(post, video.lengthSeconds, picks);
    // "Chụp thêm": the cards the video has are kept as they are (picture, place, meme, sound, in the video or not);
    // only the others are taken.
    const had = new Map(
      (more ? video.cards : []).map((c) => [c.code, c] as const),
    );
    const slots: ThreadsCaptureSlot[] = candidates.map((c) => {
      const kept = had.get(c.code);
      return {
        code: c.code,
        kind: c.kind,
        username: c.username,
        likes: c.likes,
        snippet: c.text.slice(0, SNIPPET_CHARS),
        parts: 1 + (c.replyCodes?.length ?? 0),
        ...(kept
          ? {
              state: "done" as const,
              fileId: kept.fileId,
              width: kept.width,
              height: kept.height,
            }
          : { state: "waiting" as const }),
      };
    });
    status.done = slots.filter((s) => s.state === "done").length;
    const slotOf = (code: string) => slots.find((s) => s.code === code);
    status.slots = slots;
    status.total = slots.length;
    status.phase = "capture";
    status.step = "Chụp thẻ (bản điện thoại, giao diện sáng)";

    const wanted = candidates.filter((c) => !had.has(c.code));
    const shots = await captureShots(
      userId,
      post.url,
      pageOrderCodes(post, wanted),
      {
        onStart: (code) => {
          const slot = slotOf(code);
          if (slot) slot.state = "working";
        },
        onShot: async (shot) => {
          const slot = slotOf(shot.code);
          if (!slot) return;
          const file = await saveFile(
            userId,
            "threads-card",
            shot.png,
            `${shot.code}.png`,
            "image/png",
          );
          stored.push(file.id);
          slot.fileId = file.id;
          slot.width = shot.width;
          slot.height = shot.height;
          bodyHeights.set(shot.code, shot.bodyHeight);
          shotOf.set(shot.code, {
            masks: shot.masks,
            replyCodes: shot.replyCodes,
            partTops: shot.partTops,
          });
          slot.state = "done";
          status.done++;
        },
        onMissing: (code) => {
          const slot = slotOf(code);
          if (slot) slot.state = "missing";
          status.done++;
        },
      },
    );
    if (!shots.has(post.code) && !had.has(post.code))
      throw new Error(
        "Không chụp được bài gốc (đã xoá, riêng tư, hoặc Threads đòi đăng nhập).",
      );

    // The cards, in play order, each with the picture already stored for it.
    status.phase = "saving";
    status.step = "Lưu các thẻ";
    const cards: ThreadsVideoCard[] = [];
    for (const candidate of candidates) {
      const kept = had.get(candidate.code);
      if (kept) {
        cards.push(kept);
        continue;
      }
      const slot = slotOf(candidate.code);
      if (!slot?.fileId || !slot.width || !slot.height) continue;
      cards.push({
        id: randomUUID(),
        kind: candidate.kind,
        code: candidate.code,
        username: candidate.username,
        url: candidate.url,
        // A thread whose later answers were not on the page (behind "Show replies") is a picture of fewer parts: the
        // words read are those of the parts in the picture.
        text: partsTaken(candidate, shotOf.get(candidate.code)?.replyCodes),
        likes: candidate.likes,
        fileId: slot.fileId,
        width: slot.width,
        height: slot.height,
        bodyHeight: bodyHeights.get(candidate.code),
        masks: shotOf.get(candidate.code)?.masks ?? [],
        media: mediaOfCard(post, {
          kind: candidate.kind,
          code: candidate.code,
          replyCodes: shotOf.get(candidate.code)?.replyCodes,
        }),
        ...(shotOf.get(candidate.code)?.replyCodes.length
          ? {
              replyCodes: shotOf.get(candidate.code)!.replyCodes,
              partTops: shotOf.get(candidate.code)!.partTops,
            }
          : {}),
        included: false,
      });
    }
    // The comments the user took out of the video stay out, whatever is taken again.
    const removed = new Set(video.settings.removedCodes ?? []);
    const chosen = new Set(
      autoSelectCards(
        cards.filter((c) => !removed.has(c.code)),
        video.lengthSeconds,
        {
          outro: video.settings.outro,
          style: video.settings.editStyle,
        },
      ),
    );
    for (const card of cards)
      if (!had.has(card.code)) card.included = chosen.has(card.id);
    // "Chụp thêm": the cards of the video that are no candidates now stay too, as they were.
    const listed = new Set(cards.map((c) => c.code));
    for (const card of had.values())
      if (!listed.has(card.code)) cards.push(card);
    // The cards in the video first, in play order, then the others (as the editor keeps its list).
    cards.sort((a, b) => Number(b.included) - Number(a.included));

    // The pictures of an earlier run are replaced (those kept by "Chụp thêm" stay).
    const keptFiles = new Set(cards.map((c) => c.fileId));
    const old = (getVideo(userId, videoId)?.cards ?? []).filter(
      (c) => !keptFiles.has(c.fileId),
    );
    // What the user should know about the run (kept on the video, shown above the cards).
    const missing = slots.filter((s) => s.state === "missing").length;
    const warning =
      status.commentsRead === 0
        ? "Không đọc được bình luận nào của bài này (Threads có thể chưa tải bình luận hoặc đang đòi đăng nhập), nên chỉ có thẻ của bài gốc."
        : missing > 0
          ? `${missing} thẻ không thấy trên trang nên không chụp được.`
          : null;
    updateVideo(userId, videoId, {
      status: "ready",
      cards,
      capturedAt: new Date().toISOString(),
      error: warning,
    });
    for (const card of old) await deleteFile(userId, false, card.fileId);
    // The capture is a step of its own (the user's rule, 30/11/2026): it ends with cards enough for the length, or
    // more, or every card the post has. Short of that, more comments are read and more cards taken (the ones taken
    // stay), up to CAPTURE_PASSES; a pass that adds nothing ends it.
    const possible =
      previewTimeline(cards, undefined, video.settings.editStyle).total +
      (video.settings.outro ? THREADS_TIMING.outro : 0);
    if (
      possible < video.lengthSeconds * CAPTURE_ENOUGH &&
      pass < CAPTURE_PASSES &&
      (pass === 1 || cards.length > cardsBefore)
    ) {
      status.step = "Chưa đủ thời lượng, đọc thêm bình luận và chụp tiếp";
      await run(userId, videoId, status, true, pass + 1);
      return;
    }
    // The cards are in. Nothing follows on its own: the user sets the video up and presses "Dựng" (2/12/2026).
    status.phase = "done";
    status.step = "Xong";
    status.running = false;
  } catch (err) {
    logger.warn("threads capture failed", { error: errorMessage(err) });
    // What this run stored is not wanted any more: the video keeps the cards it had.
    for (const id of stored) await deleteFile(userId, false, id);
    const had = (getVideo(userId, videoId)?.cards.length ?? 0) > 0;
    updateVideo(userId, videoId, {
      status: had ? "ready" : "failed",
      error: errorMessage(err),
    });
    status.running = false;
    status.error = errorMessage(err);
  }
}

/** The words of a card down to the parts its picture holds (a thread cut short on the page keeps its first parts). */
function partsTaken(
  candidate: { text: string; replyCodes?: string[] },
  taken: readonly string[] | undefined,
): string {
  const wanted = candidate.replyCodes?.length ?? 0;
  const got = taken?.length ?? 0;
  if (got >= wanted) return candidate.text;
  const paragraphs = candidate.text.split(/\n\s*\n/).filter((p) => p.trim());
  return paragraphs.length === wanted + 1
    ? paragraphs.slice(0, got + 1).join("\n\n")
    : candidate.text;
}

/** Cards being taken again one by one (`videoId:cardId`). */
const cardRuns = new Set<string>();

/**
 * Takes the picture of one card again (a picture taken wrong: a cover not opened, a page drawn half), and puts it in
 * place of the old one. Everything else of the card (its place, its meme and sound, in the video or not) and every
 * other card stay as they are.
 */
export async function recaptureCard(
  userId: string,
  videoId: string,
  cardId: string,
): Promise<ThreadsVideo | null> {
  const video = getVideo(userId, videoId);
  const card = video?.cards.find((c) => c.id === cardId);
  if (!video || !card) return null;
  if (jobs.get(videoId)?.running)
    throw new Error("Đang chụp các thẻ của video này, đợi xong rồi thử lại.");
  const key = `${videoId}:${cardId}`;
  if (cardRuns.has(key)) throw new Error("Đang chụp lại thẻ này rồi.");
  const post = getPost(userId, video.postId);
  if (!post) throw new Error("Bài này không còn trong danh sách.");
  cardRuns.add(key);
  try {
    const shots = await captureShots(userId, post.url, [
      { code: card.code, replyCodes: card.replyCodes ?? [] },
    ]);
    const shot = shots.get(card.code);
    if (!shot)
      throw new Error(
        "Không thấy thẻ này trên trang Threads nữa (bình luận đã bị xoá hoặc ẩn). Ảnh cũ được giữ nguyên.",
      );
    const file = await saveFile(
      userId,
      "threads-card",
      shot.png,
      `${shot.code}.png`,
      "image/png",
    );
    // The video as it is now: the user may have changed other things while the picture was taken.
    const now = getVideo(userId, videoId);
    const current = now?.cards.find((c) => c.id === cardId);
    if (!now || !current) {
      await deleteFile(userId, false, file.id);
      return now;
    }
    const { replyCodes: _r, partTops: _p, ...rest } = current;
    const next: ThreadsVideoCard = {
      ...rest,
      text: partsTaken(current, shot.replyCodes),
      fileId: file.id,
      width: shot.width,
      height: shot.height,
      bodyHeight: shot.bodyHeight,
      masks: shot.masks,
      ...(shot.replyCodes.length > 0
        ? { replyCodes: shot.replyCodes, partTops: shot.partTops }
        : {}),
    };
    const saved = updateVideo(userId, videoId, {
      cards: now.cards.map((c) => (c.id === cardId ? next : c)),
    });
    await deleteFile(userId, false, current.fileId);
    return saved;
  } finally {
    cardRuns.delete(key);
  }
}
