import {
  THREADS_CHARS_PER_SECOND,
  cleanCardText,
  commentLikesFloor,
  minCommentLikes,
  rankThreads,
  relaxedCommentLikes,
  type ThreadsCardKind,
  type ThreadsComment,
  type ThreadsPost,
} from "../../../shared/threads-video.js";
import type { CaptureTarget } from "./capture.js";
import { samePicture } from "./picture-keys.js";

/** How many of the author's parts get a screenshot, and how many cards a run takes at most (each one is a picture). */
export const MAX_AUTHOR_CARDS = 12;
export const MAX_CARDS = 30;
/** A thread's card holds the comment and at most this many answers: past that the picture gets too tall to read. */
export const MAX_THREAD_POSTS = 3;
/** A run photographs this much more than the length asks for, so there is room to choose and to leave out. */
export const CAPTURE_MARGIN = 1.3;
/** A comment shorter than this ("Dạ", "Cảm ơn bạn") is not worth a card. */
export const MIN_COMMENT_CHARS = 15;

/** One card to photograph. */
export interface CardCandidate {
  code: string;
  kind: ThreadsCardKind;
  username: string;
  url: string;
  text: string;
  likes: number;
  /** The answers that share the card's picture, in order (a thread); absent for a single post. */
  replyCodes?: string[];
}

/** Whole words only ("ib" is not the end of "kib"). */
const words = (alternatives: string) =>
  new RegExp(`(?<![\\p{L}\\d])(?:${alternatives})(?![\\p{L}\\d])`, "iu");
/** A shop advertising under the post: "Shop có áo… tham khảo nhaaa", "ib mình", a link. */
const ADVERT = words(
  "shop|inbox|ib|zalo|tham khảo|order|sale|freeship|giá sỉ|đặt hàng|https?://\\S+",
);
/** Only tags of friends ("@ten @ten2"), nothing to read. */
const MENTIONS_ONLY = /^(?:\s*@\s?[\w.]+)+\s*$/u;

/** A comment that is no part of the talk: an advert, or friends tagged with nothing said. */
export const isJunkComment = (text: string): boolean =>
  MENTIONS_ONLY.test(text) || ADVERT.test(text);

/** The code at the end of a post's address, or null. */
export const codeOfUrl = (url: string): string | null =>
  url.match(/\/post\/([A-Za-z0-9_-]+)/)?.[1] ?? null;

/**
 * The cards worth photographing for a post whose comments were read, in the order they would play, as many as the
 * length asks for: the post, the author's own parts in the order the page lists them (a story told in parts), then
 * everybody else's comments as threads, the liveliest first (see `rankThreads`) — each added while what is gathered reads shorter than the length
 * wanted plus a margin (`CAPTURE_MARGIN`). A part of the story is one of the author's comments that follows the post
 * with no one else's in between: the author answering a reader further down is an ordinary comment. A comment too short
 * to read is left out.
 */
export function playOrderCandidates(
  post: ThreadsPost,
  lengthSeconds: number,
  picks?: AnswerPicks,
): CardCandidate[] {
  return gatherCandidates(post, lengthSeconds, picks).cards;
}

/**
 * The answers chosen for each thread's card (`threadsVideo.pickAnswers`): the head comment's code → its answers' codes.
 * A head not in it keeps the rule of hearts (`ANSWER_SHARE_OF_PARENT`).
 */
export type AnswerPicks = ReadonlyMap<string, readonly string[]>;

/** One comment as the AI is shown it when choosing answers. */
export interface AnswerChoiceItem {
  code: string;
  username: string;
  text: string;
  likes: number;
  picture: boolean;
}

/** How many threads (the liveliest) and how many answers of each the AI is shown to choose from. */
const CHOICE_THREADS = 25;
const CHOICE_ANSWERS = 12;

/** The threads with answers that could become cards, the liveliest first: their head and the answers after it. */
export function answerChoices(
  post: ThreadsPost,
): { head: AnswerChoiceItem; answers: AnswerChoiceItem[] }[] {
  const comments = readableComments(post);
  const byUrl = new Map(comments.map((x) => [x.c.url, x]));
  const item = (c: ThreadsComment): AnswerChoiceItem | null => {
    const x = byUrl.get(c.url);
    return x
      ? {
          code: x.code,
          username: c.username,
          text: x.text,
          likes: c.likes,
          picture: (c.media?.length ?? 0) > 0,
        }
      : null;
  };
  const out: { head: AnswerChoiceItem; answers: AnswerChoiceItem[] }[] = [];
  // The author's run right after the post is the story's parts (cards of their own), not threads.
  let runEnd = 0;
  while (runEnd < comments.length && comments[runEnd]!.c.isAuthor) runEnd++;
  rankThreads(
    comments.slice(runEnd).map((x) => x.c),
    {
      answersOf: (head, after) => {
        const h = item(head);
        const answers = after
          .slice(0, CHOICE_ANSWERS)
          .flatMap((c) => item(c) ?? []);
        if (h && answers.length > 0 && out.length < CHOICE_THREADS)
          out.push({ head: h, answers });
        return undefined;
      },
    },
  );
  return out;
}

/** The comments that could be a card's: with a code, words or a picture, no advert; their words cleaned. */
function readableComments(post: ThreadsPost) {
  return (post.comments ?? []).flatMap((c) => {
    const code = codeOfUrl(c.url);
    const text = cleanCardText(c.text);
    // A comment that is only a picture (a meme answering the post) is a card too: shown, not read.
    const picture = (c.media?.length ?? 0) > 0;
    return code &&
      code !== post.code &&
      (text || picture) &&
      !(text && isJunkComment(text))
      ? [{ c, code, text }]
      : [];
  });
}

/** What `playOrderCandidates` reads to (in characters) for a video of this length. */
export const candidateBudget = (lengthSeconds: number) =>
  lengthSeconds * THREADS_CHARS_PER_SECOND * CAPTURE_MARGIN;

/**
 * The candidates and how much they read (characters). When the lively comments fall short of the length, the hearts a
 * comment needs are lowered step by step (`relaxedCommentLikes`) until the cards fill it — or every comment kept is in.
 */
export function gatherCandidates(
  post: ThreadsPost,
  lengthSeconds: number,
  picks?: AnswerPicks,
): { cards: CardCandidate[]; gathered: number; full: boolean } {
  const budget = candidateBudget(lengthSeconds);
  const floor = commentLikesFloor(post.likes, lengthSeconds);
  let best = gatherAt(
    post,
    budget,
    Math.max(floor, minCommentLikes(post.likes)),
    floor,
    floor,
    picks,
  );
  for (const minLikes of relaxedCommentLikes(post.likes, lengthSeconds)) {
    if (best.gathered >= budget) break;
    // Below the bar only while the video would stay short (`relaxedCommentLikes` goes on down to none).
    best = gatherAt(
      post,
      budget,
      minLikes,
      Math.min(floor, minLikes),
      floor,
      picks,
    );
  }
  return { ...best, full: best.gathered >= budget };
}

/** The words of a comment, for comparing: lower case, letters and digits only. */
const wordsOf = (text: string): string[] =>
  cleanCardText(text)
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/**
 * Whether a comment says again what another already does: most of the shorter one's words (at least three) are in the
 * other, or they show the same picture.
 */
function repeats(
  a: Pick<ThreadsComment, "text" | "media">,
  b: Pick<ThreadsComment, "text" | "media">,
): boolean {
  if (samePicture(a.media, b.media)) return true;
  const [short, long] = [wordsOf(a.text), wordsOf(b.text)].sort(
    (x, y) => x.length - y.length,
  ) as [string[], string[]];
  if (short.length < 3) return false;
  const pool = new Set(long);
  return short.filter((w) => pool.has(w)).length / short.length >= REPEAT_SHARE;
}

/** The share of a comment's words found in another that makes it the same joke again. */
const REPEAT_SHARE = 0.75;

/** The share of the video's bar of hearts a comment that is only a picture (or a word or two) needs. */
const PICTURE_ONLY_SHARE = 0.5;

function gatherAt(
  post: ThreadsPost,
  budget: number,
  minLikes: number,
  /** Hearts a parent comment needs at the least (`commentLikesFloor` for the video's length, or lower to fill it). */
  floor: number,
  /**
   * The video's own bar (`commentLikesFloor`), never lowered: a comment that is only a picture or a word or two is
   * taken only with half of it (`PICTURE_ONLY_SHARE`) — liked that much it says something ("CHO TÔI YÊU VỚI", 574 of a
   * 1,000 bar), less it is noise (an emoji face with 140) (the user's rules, 29/11/2026).
   */
  bar: number,
  picks?: AnswerPicks,
): { cards: CardCandidate[]; gathered: number } {
  const postText = cleanCardText(post.text);
  const out: CardCandidate[] = [
    {
      code: post.code,
      kind: "post",
      username: post.username,
      url: post.url,
      text: postText,
      likes: post.likes,
    },
  ];
  let gathered = postText.length;
  const comments = readableComments(post);
  const add = (x: (typeof comments)[number], kind: ThreadsCardKind) => {
    out.push({
      code: x.code,
      kind,
      username: x.c.username,
      url: x.c.url,
      text: x.text,
      likes: x.c.likes,
    });
    gathered += x.text.length;
  };
  // The story's parts: the run of the author's comments right after the post.
  let runEnd = 0;
  while (runEnd < comments.length && comments[runEnd]!.c.isAuthor) runEnd++;
  const parts = comments.slice(0, runEnd).slice(0, MAX_AUTHOR_CARDS);
  for (const part of parts) {
    if (gathered >= budget) break;
    add(part, "author");
  }
  // Everybody else's: the lively threads first, the parent before its answers; a thread whose parent is quiet but whose
  // answer is lively comes in whole from its start, so the cards read as a story (see `rankThreads`). A thread is ONE
  // tall card (the comment and its answers in a picture), the way the sample video shows it.
  const taken = new Set(out.map((c) => c.code));
  /** What the cards taken so far show: their words and pictures, the post's first. */
  const shown: Pick<ThreadsComment, "text" | "media">[] = [
    { text: post.text },
    ...out.slice(1).flatMap((c) => {
      const x = comments.find((y) => y.code === c.code);
      return x ? [x.c] : [];
    }),
  ];
  const byUrl = new Map(comments.map((x) => [x.c.url, x]));
  for (const chain of rankThreads(
    comments.map((x) => x.c),
    {
      minLikes,
      // The AI's pick of the funny answers, in page order (the capture skips those between).
      ...(picks
        ? {
            answersOf: (head: ThreadsComment, after: ThreadsComment[]) => {
              const codes = picks.get(codeOfUrl(head.url) ?? "");
              if (!codes) return undefined;
              const chosen = new Set(codes);
              return after
                .filter((c) => chosen.has(codeOfUrl(c.url) ?? ""))
                .slice(0, MAX_THREAD_POSTS);
            },
          }
        : {}),
    },
  )) {
    if (gathered >= budget || out.length >= MAX_CARDS) break;
    const items: (typeof comments)[number][] = [];
    for (const c of chain) {
      const x = byUrl.get(c.url);
      if (!x || taken.has(x.code)) break;
      // The quieter answers between two of the chain are skipped: the capture hides them from the picture.
      items.push(x);
      if (items.length >= MAX_THREAD_POSTS + 1) break;
    }
    // A lone short comment is not worth a card; inside a thread a short answer is part of the story.
    if (
      items.length === 0 ||
      (items.length === 1 &&
        items[0]!.text.length < MIN_COMMENT_CHARS &&
        (!items[0]!.c.media?.length ||
          items[0]!.c.likes < bar * PICTURE_ONLY_SHARE))
    )
      continue;
    // The parent comment opens the card: one under the floor is not worth a picture, however lively its answers
    // (`commentLikesFloor`).
    if (items[0]!.c.likes < floor) continue;
    // The same joke again: its words mostly in a card taken already, or the same picture (posted again by another
    // reader). The more liked one was taken first; this one is left out (29/11/2026: one meme three times).
    if (items.some((x) => shown.some((y) => repeats(x.c, y)))) continue;
    if (out.length >= MAX_CARDS) break;
    const [head, ...answers] = items as [
      (typeof items)[number],
      ...typeof items,
    ];
    out.push({
      code: head.code,
      kind: "comment",
      username: head.c.username,
      url: head.c.url,
      text: items.map((x) => x.text).join("\n\n"),
      likes: Math.max(...items.map((x) => x.c.likes)),
      ...(answers.length ? { replyCodes: answers.map((x) => x.code) } : {}),
    });
    gathered += items.reduce((sum, x) => sum + x.text.length, 0);
    for (const x of items) {
      taken.add(x.code);
      shown.push(x.c);
    }
  }
  return { cards: out, gathered };
}

/**
 * The same candidates in the order the page lists them (the post first, then what followed it): the page is scrolled
 * down once while the pictures are taken, so they must be asked for in this order.
 */
export function pageOrderCodes(
  post: ThreadsPost,
  candidates: readonly CardCandidate[],
): CaptureTarget[] {
  const rank = new Map<string, number>([[post.code, -1]]);
  (post.comments ?? []).forEach((c, i) => {
    const code = codeOfUrl(c.url);
    if (code && !rank.has(code)) rank.set(code, i);
  });
  return candidates
    .map((c) => ({ code: c.code, replyCodes: c.replyCodes ?? [] }))
    .sort((a, b) => (rank.get(a.code) ?? 1e9) - (rank.get(b.code) ?? 1e9));
}
