import type { VideoGenre } from "./video-format.js";
/** Types of the Threads → TikTok module ("Threads → Video"): the saved topics, the viral posts found for them and the Threads sign-in. */

/** A subject the user follows: hashtags and keywords the app looks up on Threads for the viral posts about it. */
export interface ThreadsTopic {
  id: string;
  name: string;
  /** Hashtags (no "#"), each read from Threads' tag page. */
  tags: string[];
  /** Words or phrases, each read from Threads' search (the "top" posts for it). */
  keywords: string[];
  createdAt: string;
  /** When the last crawl of any of its sources finished. */
  lastCrawledAt?: string;
  postCount: number;
  /** Found by the app in what is trending on Threads, not typed by the user. */
  auto?: boolean;
  /** How hot it looked when it was found: the reactions on the posts that carried it. */
  trendScore?: number;
  /** When the app last saw it trending. */
  discoveredAt?: string;
}

export interface ThreadsTopicInput {
  name: string;
  tags: string[];
  keywords: string[];
}

/** One post as it was on Threads when the app read it. */
export interface ThreadsPost {
  id: string;
  /** The topic it was found for; empty for a post added from a link. */
  topicId?: string;
  /** The short code in the post's address (`threads.com/@user/post/<code>`). */
  code: string;
  url: string;
  username: string;
  text: string;
  /** When it was posted (ISO), when Threads says so. */
  postedAt?: string;
  likes: number;
  replies: number;
  reposts: number;
  shares: number;
  /** Where it was found: `tag:<tag>`, `search:<words>` or `link`. */
  source: string;
  /** Its place in the page it came from (1 = first, the "top" one). */
  rank: number;
  imageUrls: string[];
  crawledAt: string;
  /** The user saved it: kept for good and listed under "Đã lưu". */
  saved?: boolean;
  savedAt?: string;
  /** The topic tag Threads shows on the post (e.g. "Skin Care Threads"). */
  topicTag?: string;
  /** The author's profile picture (a copy kept on this computer once the post was read with it). */
  avatarUrl?: string;
  /** The post's pictures and videos in order (`imageUrls` holds the same pictures, a video as its still frame). */
  media?: ThreadsMedia[];
  /** Present once the comments were read. */
  commentsCrawledAt?: string;
  comments?: ThreadsComment[];
}

/** A picture or a video that a comment carries. */
export interface ThreadsMedia {
  kind: "image" | "video";
  /** The picture, or the still frame of a video. */
  url: string;
  /** The video file: a copy kept on this computer once the post was opened, else the page's own (signed, short-lived) link. */
  src?: string;
}

export interface ThreadsComment {
  username: string;
  /** The commenter's profile picture. */
  avatarUrl?: string;
  /** Pictures and videos in the comment. */
  media?: ThreadsMedia[];
  /**
   * The address of the comment this one answers, when the page draws it as the next step of a thread (the line that runs
   * down from the commenter's picture). Absent = a comment on the post itself.
   */
  replyTo?: string;
  text: string;
  likes: number;
  replies: number;
  postedAt?: string;
  url: string;
  /** The post's own author continuing the story (it reads like part 2, 3 … of the post). */
  isAuthor: boolean;
}

/** What a comment is worth when comments are ranked: its hearts and its answers. */
export const interactionOf = (
  c: Pick<ThreadsComment, "likes" | "replies">,
): number => c.likes + c.replies;

/**
 * The comments as threads, in the order the page lists them: a comment on the post, then the answers that follow it
 * as the page draws them (each one's `replyTo` is the one before it in its thread).
 */
export function groupThreads(comments: ThreadsComment[]): ThreadsComment[][] {
  const threads: ThreadsComment[][] = [];
  const where = new Map<string, ThreadsComment[]>();
  for (const c of comments) {
    const thread = c.replyTo ? where.get(c.replyTo) : undefined;
    if (thread) {
      thread.push(c);
      where.set(c.url, thread);
    } else {
      const fresh = [c];
      threads.push(fresh);
      where.set(c.url, fresh);
    }
  }
  return threads;
}

/**
 * How many hearts a comment needs to be worth loading under a post with `postLikes` hearts: half of the post's (1,000 →
 * 500, 2,000 → 1,000, 3,000 → 1,500 and so on up).
 */
export const minCommentLikes = (postLikes: number): number =>
  Math.round(postLikes / 2);

/**
 * The hearts a comment needs, strictest first, for when the lively comments do not fill the length of the video: half
 * the post's, then a quarter, an eighth… down to none. The video takes the first step that fills it, so the most liked
 * comments always come first and quieter ones only fill what is left.
 */
export function relaxedCommentLikes(
  postLikes: number,
  /** The video's length: a longer one asks fewer hearts (see `commentLikesFloor`). */
  lengthSeconds = 60,
): number[] {
  const floor = commentLikesFloor(postLikes, lengthSeconds);
  const out: number[] = [];
  for (let m = minCommentLikes(postLikes); m >= floor; m /= 2)
    out.push(Math.round(m));
  out.push(floor);
  // Still short of the length at the bar: lower on, step by step, down to none, until the video is full (the user's
  // rule, 29/11/2026: the most liked first, and never stop before the length is filled).
  for (let m = floor / 2; m >= 1; m /= 2) out.push(Math.round(m));
  out.push(0);
  return [...new Set(out)];
}

/**
 * The hearts a comment that opens a card (a parent comment) is asked for first (the user's rule, 29/11/2026); below
 * it only while the video is still short of its length (`relaxedCommentLikes`). A video of a minute or less: 500, or 1,000 for a
 * post of 50K hearts or more. A longer one needs more cards and asks less, by the square of how much longer it is: 90 s
 * asks 4/9 of it (222 / 444), 120 s a quarter (125 / 250). The post's author telling the story in parts is not held to
 * it.
 */
export function commentLikesFloor(
  postLikes: number,
  lengthSeconds = 60,
): number {
  const base = postLikes >= 50_000 ? 1000 : 500;
  const looser = Math.min(1, (60 / Math.max(1, lengthSeconds)) ** 2);
  return Math.max(1, Math.round(base * looser));
}

/** An answer joins its parent's card only with at least this share of the parent's hearts (the user's rule, 29/11). */
export const ANSWER_SHARE_OF_PARENT = 0.5;

/** An answer counts a little less than the comment it answers: the parent comes first when they are close. */
const CHILD_WEIGHT = 0.85;

/**
 * The comments to read first. Threads are ranked by the most liked and answered comment in them, a parent winning over
 * an answer of the same worth (an answer counts 0.85); a thread whose parent is quiet but whose answer is lively still
 * comes in. A card opens on the parent unless an answer has more than twice its hearts (then on that answer), and an
 * answer joins it only with at least half the opening comment's hearts (`ANSWER_SHARE_OF_PARENT`), and the quieter answers between are skipped (the
 * user's rule, 29/11/2026).
 *
 * With `limit` the ranking stops once that many comments are taken (a thread is never cut in the middle of the part it
 * keeps). With `minLikes` a thread whose most hearted comment has fewer hearts is left out (when that leaves nothing,
 * the three best come back, so a post with quiet comments still shows some). Without them every thread comes back.
 */
export function rankThreads(
  comments: ThreadsComment[],
  { limit, minLikes }: { limit?: number; minLikes?: number } = {},
): ThreadsComment[][] {
  const ranked = groupThreads(comments).map((thread, order) => {
    const worth = thread.map(interactionOf);
    // The card opens on the first comment with at least half the hearts of the thread's best (its parent, unless the
    // parent is far quieter than an answer: then that answer opens it); then only the answers with at least half of
    // its hearts, wherever they are: the quieter ones between are skipped (left out of the card's picture).
    const bestHearts = Math.max(...thread.map((c) => c.likes));
    const headAt = thread.findIndex(
      (c) => c.likes >= bestHearts * ANSWER_SHARE_OF_PARENT,
    );
    const head = thread[headAt]!;
    const chain = [
      head,
      ...thread
        .slice(headAt + 1)
        .filter((c) => c.likes >= head.likes * ANSWER_SHARE_OF_PARENT),
    ];
    const bestAnswer = Math.max(0, ...worth.slice(1));
    return {
      order,
      score: Math.max(worth[0]!, bestAnswer * CHILD_WEIGHT),
      hearts: Math.max(...thread.map((c) => c.likes)),
      chain,
    };
  });
  ranked.sort((a, b) => b.score - a.score || a.order - b.order);
  const lively =
    minLikes === undefined
      ? ranked
      : ranked.filter((r) => r.hearts >= minLikes);
  const out: ThreadsComment[][] = [];
  let taken = 0;
  for (const { chain } of lively.length > 0 ? lively : ranked.slice(0, 3)) {
    if (limit !== undefined && out.length > 0 && taken + chain.length > limit)
      continue;
    out.push(chain);
    taken += chain.length;
  }
  return out;
}

/** One source of a topic to read: a hashtag or a search phrase. */
export type ThreadsSourceKind = "tag" | "keyword";

export interface ThreadsCrawlRequest {
  kind: ThreadsSourceKind;
  value: string;
}

export interface ThreadsCrawlResult {
  kind: ThreadsSourceKind;
  value: string;
  /** Posts read on the page. */
  fetched: number;
  /** Of those, how many are new to the list. */
  added: number;
  /** True when the page stopped giving posts because the visitor isn't signed in. */
  limitedBySignIn: boolean;
}

export interface ThreadsImportRequest {
  /** A post's address, `https://www.threads.com/@user/post/<code>`. */
  url: string;
  /** Also read its comments. Default true. */
  withComments?: boolean;
}

/** The Threads account the app is signed in as. */
export interface ThreadsAccount {
  username: string;
  displayName?: string;
  /** The profile picture as a data URL (small), so it shows without loading from Instagram's servers. */
  avatarDataUrl?: string;
  /** As Threads writes it, e.g. "5.7M". */
  followers?: string;
}

/** The state of the Chrome window the app drives to read Threads. */
export interface ThreadsConnection {
  /** A Chrome or Edge to drive was found on this computer. */
  browserFound: boolean;
  browserName?: string;
  /** The saved sign-in works (checked the last time it was looked at). */
  loggedIn: boolean;
  /** Who is signed in; absent when the page didn't show it (somebody is signed in all the same). */
  account?: ThreadsAccount;
  checkedAt?: string;
  /** The sign-in window is open now, waiting for the user. */
  loginWindowOpen: boolean;
  /** The browser is in use (a sign-in window or a crawl); one thing at a time. */
  busy: boolean;
  busyWith?: string;
}

/** Where a run that brings the posts without a video up to date is (a click on "Cập nhật bài cũ"). */
export interface ThreadsRefreshStatus {
  running: boolean;
  /** Posts read again so far / to read. */
  done: number;
  total: number;
  /** Posts that could not be read (gone, private, or the page did not draw). */
  failed: number;
  /** The post being read now. */
  step?: string;
  startedAt?: string;
  finishedAt?: string;
  error?: string;
}

/** Where a "load more posts" run is (a click on "Tải thêm", or the timer). */
export interface ThreadsLoadStatus {
  running: boolean;
  /** What it is doing now, in words. */
  step?: string;
  /** Sources read so far / to read (the pre-read of each trend's posts). */
  done: number;
  total: number;
  startedAt?: string;
  finishedAt?: string;
  /** The topic it loads for; absent = the home feed, sorted into topics by itself. */
  topicId?: string;
  /** The last run's outcome. */
  result?: ThreadsLoadResult;
  error?: string;
  /** Started by the timer, not by a click. */
  scheduled?: boolean;
}

export interface ThreadsLoadResult {
  /** Trends read from the "trending" list of Threads' search page (signed-in only). */
  fromSearchPage: number;
  /** New posts kept by this run. */
  postsAdded: number;
  /** Topics the run made new (found in the posts' own topic tags or in the trending list). */
  topicsAdded: number;
  /** Posts that carried no topic tag and stay under "Chưa phân loại". */
  unsorted: number;
}

/** The automatic refresh: find the trends and read their posts again every so many hours. */
export interface ThreadsAutoSettings {
  enabled: boolean;
  intervalHours: number;
  /** How many trending topics a run reads (each one is a page of Threads opened). */
  maxTopics: number;
  lastRunAt?: string;
}

/** Posts by `crawledAt` newest first, or by what readers did (likes + replies + reposts). */
export type ThreadsPostSort = "engagement" | "recent";

/** How many posts a post-list click adds, and the numbers the page shows in its list of topics. */
export const THREADS_LOAD_STEP = 20;

/** A post with fewer hearts than this is not viral: loading more posts skips it. (A post added from a link is kept whatever its hearts.) */
export const THREADS_MIN_LIKES = 1000;

/**
 * Counts that can't be right: hearts hundreds of times the comments, reposts and shares together (30/11/2026: a post
 * of 681 hearts read as 129,090 while a digit rolled; real posts with that many hearts have hundreds of comments). A
 * post like that is read again from its own page before it is kept.
 */
export const doubtfulCounts = (c: {
  likes: number;
  replies: number;
  reposts: number;
  shares: number;
}): boolean =>
  c.likes >= THREADS_MIN_LIKES &&
  c.likes > 300 * (c.replies + c.reposts + c.shares + 1);

export interface ThreadsCounts {
  total: number;
  saved: number;
  /** Posts that belong to no topic. */
  unsorted: number;
  /** Videos that were built. */
  built: number;
}

/** Posts a page of the list holds. */
export const THREADS_PAGE_SIZE = 12;

/** One page of the posts list: the posts of that page, and how many there are in all. */
export interface ThreadsPostPage {
  items: ThreadsPost[];
  total: number;
  /** The page returned (a page past the end comes back as the last one). */
  page: number;
  pageSize: number;
}

// ---------- Making a video from a post ----------

/**
 * Characters a voice reads in a second (the sample video read 17; "Adam bựa" measured 16.5 on a 15-card build,
 * 28/11/2026). A length in seconds buys this many.
 */
export const THREADS_CHARS_PER_SECOND = 16.5;

/** Lengths the card step offers, in seconds. */
export const THREADS_VIDEO_LENGTHS = [30, 60, 90, 120] as const;

/**
 * How much over the length's character budget the picked cards may run before the next card is left out (a few
 * words over is fine; a whole card over is not).
 */
export const THREADS_BUDGET_SLACK = 1.04;

/**
 * `screenshot`: the cards are real screenshots of the post on Threads' mobile site, light mode (the default, read as
 * written). `redrawn`: cards drawn by the app in Threads' look so the AI may rewrite the words (not built yet).
 */
export type ThreadsVideoMode = "screenshot" | "redrawn";

/** The post itself, the post's author continuing it ("(1)", "(2)" …), or somebody else's comment. */
export type ThreadsCardKind = "post" | "author" | "comment";

/** One card: a screenshot of a post or comment as the mobile site draws it, and the words in it. */
export interface ThreadsVideoCard {
  id: string;
  kind: ThreadsCardKind;
  /** The code in its address, which finds it again on the page. */
  code: string;
  username: string;
  url: string;
  /** The words on the card (as read from the page, so what is read aloud is what is shown). */
  text: string;
  likes: number;
  /** The screenshot (a stored file, `/api/files/<fileId>`), its pixel size, and whether it was taken. */
  fileId: string;
  width: number;
  height: number;
  /**
   * Pixels of the picture, from its top, that are the post itself: the row of Like / Reply / Repost / Share under it (and
   * the "Top / View activity" bar) is cut away in the video, though the card list shows the whole picture. Absent = all of it.
   */
  bodyHeight?: number;
  /**
   * The answers that share this card's picture (a thread: the comment, then what was answered under it, one tall card),
   * as the codes in their addresses. Their words are part of `text`, after the comment's own, one paragraph each.
   */
  replyCodes?: string[];
  /**
   * Pixels of the picture, from its top, where each answer starts (one per `replyCodes`). The card is NOT cut in two: the
   * video shows it down to the end of the comment while that is read, and uncovers the next answer when the voice gets to
   * it, so the card grows as it is read.
   */
  partTops?: number[];
  /**
   * Where the poster's name is in the picture of the card (one of each per post of the card), in
   * pixels from its top-left corner: what "Làm mờ tên" blurs. Absent on a card photographed before this was kept.
   */
  masks?: ThreadsCardMask[];
  /**
   * How many pictures and videos the card shows (the post's own, a comment's and its answers'): a card with any stays a
   * moment longer once read (`THREADS_TIMING.mediaHold`). Filled in from the post when a card has none kept.
   */
  media?: number;
  /** In the video. Cards are listed in the order they play. */
  included: boolean;
  /**
   * Where the card sits in the 9:16 picture, as shares of it (0–1): `x` is the middle of the card, `y` its top edge.
   * Absent = the default place (`THREADS_CARD_DEFAULT_X` / `_Y`). The width is the video's (`ThreadsVideo.cardWidth`)
   * and the height follows from the picture, so every card is as wide as the others and as tall as its own words.
   */
  x?: number;
  y?: number;
}

/** A place of a card's picture that holds who wrote it. */
export interface ThreadsCardMask {
  kind: "name";
  x: number;
  y: number;
  width: number;
  height: number;
}

/** `capturing`: the screenshots are being taken. `ready`: there are cards to pick from. */
export type ThreadsVideoStatus = "draft" | "capturing" | "ready" | "failed";

/** The picture of every Threads video: 9:16 at 1080×1920, 30 frames a second. */
export const THREADS_VIDEO_WIDTH = 1080;
export const THREADS_VIDEO_HEIGHT = 1920;
export const THREADS_VIDEO_FPS = 30;

/** The settings the post chooses on its own when a video is made (until the user sets them by hand). */
export type ThreadsStyleField = "videoGenre" | "voiceProfileId" | "musicFileId";
export const THREADS_STYLE_FIELDS: readonly ThreadsStyleField[] = [
  "videoGenre",
  "voiceProfileId",
  "musicFileId",
];

/** Where the automatic choice of a video's genre, voice and music is. */
export interface ThreadsAutoStyle {
  status: "running" | "done" | "failed";
  /** Why it chose so (the AI's sentence), or why it could not. */
  reason?: string;
}

/** What the user chooses in the "Cài đặt" step. */
export interface ThreadsVideoSettings {
  /** What kind of video it is, as in the studio: only a funny one (comedy) gets memes. */
  videoGenre: VideoGenre;
  /** The voice that reads every card (a voice profile of the user). */
  voiceProfileId?: string;
  /** The clip that plays behind the cards, a video of the media library (looped, blurred). Absent = a plain dark backdrop. */
  backgroundFileId?: string;
  /**
   * How blurred the backdrop is (the blur's radius in pixels of the 1080-wide picture, 0 = off, at most
   * `THREADS_MAX_BACKDROP_BLUR`). Off by default; it replaced `backgroundBlur` (default 30, up to 80: far too strong),
   * so videos made before start unblurred.
   */
  backdropBlur: number;
  /** Pictures of the media library that pop up on a card now and then (the memes); none = no memes. */
  memeFileIds: string[];
  /** A meme pops up about every this many seconds. */
  memeEverySeconds: number;
  /**
   * The user's own meme for a card (by card id), over the AI's pick: a file id of the library, or null for none on that
   * card. A card not listed keeps the AI's pick.
   */
  memeChoices?: Record<string, string | null>;
  /**
   * The user's own sound effect for a card's moment (by card id), over the AI's: a system sound id, or null for none on
   * that card. A card not listed keeps the AI's (or, for a silent meme, the sound of its feeling).
   */
  soundChoices?: Record<string, string | null>;
  /** A track of the media library played softly under the voice. */
  musicFileId?: string;
  /** How loud the voice is, in percent of its usual level (100 = as read, 0–`THREADS_MAX_VOICE_VOLUME`). */
  voiceVolume: number;
  /**
   * How loud the music is, in percent of its usual level under the voice (100 = the soft bed of the sample,
   * 0–`THREADS_MAX_MUSIC_VOLUME`).
   */
  musicVolume: number;
  /** Blur the name of whoever wrote each post of a card (a soft Gaussian blur, like a platform hiding a username). */
  blurNames: boolean;
  /** Every card sits in the vertical middle of the picture, whatever its height (its own place is then only the width-wise one). */
  centerVertical: boolean;
  /** How round the corners of every card are, in pixels of the 1080-wide picture (0 = square). */
  cardRadius: number;
  /** A short pop as each card comes on (and a softer one as a thread's next answer shows). */
  cardSound: boolean;
  /**
   * Commenters read in other voices: the post and its author keep the video's voice, every other person gets one of the
   * user's other voices (the same person always the same one), as if many people were telling it.
   */
  commenterVoices: boolean;
  /** The voices the commenters' are drawn from (voice profile ids); absent = every voice but the video's own. */
  commenterVoiceIds?: string[];
  /**
   * A small "@name" badge in the bottom-right corner crediting the post's author, the whole video long (until the
   * closing screen). Shown even when "Làm mờ tên" blurs the names on the cards: it is a deliberate credit.
   */
  authorBadge: boolean;
  /**
   * The genre, voice and music chosen from the post when the video was made (`auto-style.ts`): `running` while the AI
   * reads it, then what it chose and why. Absent on videos made before.
   */
  autoStyle?: ThreadsAutoStyle;
  /**
   * The run after a capture (voice, sounds, build: `after-capture.ts`) is under way. Kept on the video so a run cut
   * by a restart of the server is started again when the video is next read, and the page shows the truth.
   */
  afterCapture?: "running";
  /**
   * Voices chosen by hand for single parts on the timeline (key `<cardId>:<part>`, value a voice profile id), over the
   * automatic choice (the video's voice, or a commenter's own).
   */
  voiceChoices?: Record<string, string>;
  /** The settings the user set by hand: the automatic choice never changes them. */
  userSet?: ThreadsStyleField[];
  /** Closing seconds: a black screen that names the channel. */
  outro: boolean;
  /** The channel named on it, without "@". */
  channel: string;
}

/** The strongest backdrop blur offered (see `ThreadsVideoSettings.backdropBlur`). */
export const THREADS_MAX_BACKDROP_BLUR = 20;
/** The loudest voice and music offered, in percent of their usual levels (see `ThreadsVideoSettings`). */
export const THREADS_MAX_VOICE_VOLUME = 200;
export const THREADS_MAX_MUSIC_VOLUME = 300;

export const THREADS_DEFAULT_SETTINGS: ThreadsVideoSettings = {
  videoGenre: "comedy",
  backdropBlur: 0,
  voiceVolume: 100,
  musicVolume: 100,
  memeFileIds: [],
  memeEverySeconds: 15,
  blurNames: false,
  cardRadius: 28,
  centerVertical: false,
  cardSound: true,
  commenterVoices: true,
  authorBadge: true,
  outro: false,
  channel: "",
};

/** A finished video. */
export interface ThreadsVideoResult {
  fileId: string;
  durationSeconds: number;
  builtAt: string;
  /** The card pictures it was built from changed since (it should be built again). */
  stale?: boolean;
}

/** A finished video with the post it was made from, for the list of built videos. */
export interface ThreadsBuiltVideo {
  videoId: string;
  postId: string;
  username: string;
  /** How the post starts. */
  text: string;
  postUrl: string;
  /** The author's profile picture, when the post has one. */
  avatarUrl?: string;
  /** The picture of the first card in the video (a stored file), to show before it plays. */
  coverFileId?: string;
  cardCount: number;
  result: ThreadsVideoResult;
}

export type ThreadsBuildPhase = "voice" | "compose" | "saving" | "done";

/** Where a build is: the voice of each card first, then the picture and sound put together. */
/**
 * The voice of a video's parts for the preview (`GET /videos/:id/voice`): each part read by the video's voice, with its
 * take (a hash served by `GET /videos/:id/voice/:hash`) and length once it was read; and the reading under way.
 */
export interface ThreadsVoiceStatus {
  parts: {
    cardId: string;
    part: number;
    hash: string | null;
    /** What the voice reads for this part (abbreviations read by their meaning). */
    spoken: string;
    seconds: number | null;
    /** The voice profile that reads it, and its name. */
    voiceId?: string;
    voice?: string;
  }[];
  running: boolean;
  done: number;
  total: number;
  error?: string;
}

export interface ThreadsBuildStatus {
  running: boolean;
  phase?: ThreadsBuildPhase;
  step?: string;
  /** Voice parts read so far / to read (a thread card has a part for each of its posts). */
  done: number;
  total: number;
  /** How far the picture is put together, 0–1. */
  progress?: number;
  startedAt?: string;
  error?: string;
}

export interface ThreadsVideo {
  id: string;
  postId: string;
  mode: ThreadsVideoMode;
  status: ThreadsVideoStatus;
  /** The length the user wants, in seconds. */
  lengthSeconds: number;
  /** How wide every card is, in per cent of the picture's width (`THREADS_CARD_WIDTH_MIN`–`_MAX`). */
  cardWidth: number;
  cards: ThreadsVideoCard[];
  settings: ThreadsVideoSettings;
  /** The last finished video, once there is one. */
  result?: ThreadsVideoResult;
  capturedAt?: string;
  error?: string;
  createdAt: string;
  updatedAt: string;
}

/** What the card step saves: the length, and the cards in play order with which are in. */
export interface ThreadsVideoSelection {
  lengthSeconds: number;
  /** The width of every card, in per cent of the picture. */
  cardWidth?: number;
  /** Where cards sit (by id), as shares of the picture; a card not listed keeps its place. */
  positions?: Record<string, { x: number; y: number }>;
  /** Every card id, in the order they play. */
  order: string[];
  /** Ids of the cards that are in the video. */
  included: string[];
}

/** The stages of a run of screenshots, in order. */
export type ThreadsCapturePhase = "comments" | "capture" | "saving" | "done";

/** One card of a run: where it stands, and — once its picture is taken — the picture itself. */
export interface ThreadsCaptureSlot {
  code: string;
  kind: ThreadsCardKind;
  username: string;
  likes: number;
  /** How its words start (for the slot while it waits). */
  snippet: string;
  /** How many posts of a thread share the card (1 = a single post). */
  parts?: number;
  /** `working`: the browser is on it now. `missing`: it never showed up on the page. */
  state: "waiting" | "working" | "done" | "missing";
  /** The picture (a stored file) and its pixel size, once taken. */
  fileId?: string;
  width?: number;
  height?: number;
}

/** Where a run of taking screenshots is, as it really stands. */
export interface ThreadsCaptureStatus {
  running: boolean;
  phase?: ThreadsCapturePhase;
  /** What it is doing now, in words. */
  step?: string;
  done: number;
  total: number;
  error?: string;
  startedAt?: string;
  /** Comments read from the post (known once that stage is over). */
  commentsRead?: number;
  /** The length (seconds) the run photographs enough cards for. */
  wantedSeconds?: number;
  /** The cards of the run, in the order they play; empty until the comments were read. */
  slots?: ThreadsCaptureSlot[];
}

/** Characters the voice will read for a card (its words, trimmed). */
export const cardChars = (card: Pick<ThreadsVideoCard, "text">): number =>
  card.text.replace(/\s+/g, " ").trim().length;

/** Seconds a card's words take to read. */
export const cardSeconds = (card: Pick<ThreadsVideoCard, "text">): number =>
  cardChars(card) / THREADS_CHARS_PER_SECOND;

/** A card as `autoSelectCards` weighs it. */
type SelectableCard = Pick<
  ThreadsVideoCard,
  "id" | "text" | "replyCodes" | "media" | "kind" | "likes"
>;

/** The time step the selection counts in (seconds): fine enough to fill a video to the second. */
const SELECT_STEP_SECONDS = 0.1;
/** Lengths within this much of the shortest that reaches the video's length count as equal: the most liked wins. */
const SELECT_FILL_TOLERANCE_SECONDS = 1;

/**
 * Picks the cards for a video of `lengthSeconds` (the user's rules, 29/11/2026: "a proper algorithm", and the video
 * must last AT LEAST its length — longer is fine, shorter is not), in the order given (the post, its author's parts,
 * then the comments). The post and the author's story parts are always in. Of the comments, the set chosen is the one
 * that makes the video reach its length and pass it by the least — a 0/1 knapsack on time, so no card order ends the
 * choice too early — and, among the sets within a second of that, the one with the most worth (the square root of each
 * card's hearts: the most liked come first, yet one huge comment does not outweigh the rest). When even every comment
 * falls short, all are in. Each card counts as long as it plays: the voice's real length where read (`secondsOf`),
 * else its words, plus the breath after it, its tail and the pause on its pictures.
 */
export function autoSelectCards(
  cards: readonly SelectableCard[],
  lengthSeconds: number,
  {
    outro = false,
    secondsOf,
  }: {
    outro?: boolean;
    /** A part's real length where its voice was read (as `previewTimeline`), so the video is measured as it plays. */
    secondsOf?: (cardId: string, part: number) => number | null | undefined;
  } = {},
): string[] {
  if (cards.length === 0) return [];
  const target = lengthSeconds - (outro ? THREADS_TIMING.outro : 0);
  // How long each card is on screen, the breath after it included; a video of cards is then the lead, those lengths
  // less the last breath, and the end (`previewTimeline`'s own sum).
  const lengthOf = (card: SelectableCard) => {
    const item = previewTimeline([card], secondsOf).items[0]!;
    return item.end - item.start + THREADS_TIMING.gap;
  };
  const one = previewTimeline([cards[0]!], secondsOf);
  const fixedTime =
    one.total - (one.items[0]!.end - one.items[0]!.start) - THREADS_TIMING.gap;
  const must = cards.filter(
    (c, i) => i === 0 || c.kind === "post" || c.kind === "author",
  );
  const optional = cards.filter((c) => !must.includes(c));
  const need = target - fixedTime - must.reduce((t, c) => t + lengthOf(c), 0);
  const chosen = new Set(must.map((c) => c.id));
  const inOrder = () => cards.filter((c) => chosen.has(c.id)).map((c) => c.id);
  if (need <= 0 || optional.length === 0) return inOrder();

  // 0/1 knapsack over time steps: best[t] = the most worth of a set of comments that takes exactly t steps, up to the
  // length plus the longest card (a set that first passes the length never needs more).
  const size = optional.map((c) =>
    Math.max(1, Math.round(lengthOf(c) / SELECT_STEP_SECONDS)),
  );
  const needSteps = Math.ceil(need / SELECT_STEP_SECONDS);
  const steps = needSteps + Math.max(...size);
  const worth = optional.map((c) => Math.sqrt(Math.max(0, c.likes)) + 1);
  const best = new Float64Array(steps + 1).fill(-1);
  best[0] = 0;
  const took: Uint8Array[] = optional.map(() => new Uint8Array(steps + 1));
  optional.forEach((_, i) => {
    for (let t = steps; t >= size[i]!; t--) {
      const from = best[t - size[i]!]!;
      if (from < 0) continue;
      const value = from + worth[i]!;
      if (value > best[t]!) {
        best[t] = value;
        took[i]![t] = 1;
      }
    }
  });
  // The shortest time that reaches the length, then the most worth among those within the tolerance above it.
  let shortest = -1;
  for (let t = needSteps; t <= steps; t++)
    if (best[t]! >= 0) {
      shortest = t;
      break;
    }
  if (shortest < 0) {
    for (const c of optional) chosen.add(c.id);
    return inOrder();
  }
  const tolerance = Math.round(
    SELECT_FILL_TOLERANCE_SECONDS / SELECT_STEP_SECONDS,
  );
  let at = shortest;
  for (let t = shortest; t <= Math.min(steps, shortest + tolerance); t++)
    if (best[t]! > best[at]!) at = t;
  // Back through the choices: the last card that improved a time is the one in the set.
  for (let i = optional.length - 1; i >= 0 && at > 0; i--) {
    if (!took[i]![at]) continue;
    chosen.add(optional[i]!.id);
    at -= size[i]!;
  }
  return inOrder();
}

/** How wide a card may be, in per cent of the 9:16 picture, and the default (one width for every card). */
export const THREADS_CARD_WIDTH_MIN = 30;
export const THREADS_CARD_WIDTH_MAX = 100;
export const THREADS_CARD_WIDTH_DEFAULT = 90;
/** Where a card sits when nobody moved it: centred, a little below the top. */
export const THREADS_CARD_DEFAULT_X = 0.5;
export const THREADS_CARD_DEFAULT_Y = 0.08;

/** The middle (`x`) and the top (`y`) of a card in the picture, as shares of it. */
export const cardPosition = (
  card: Pick<ThreadsVideoCard, "x" | "y">,
): { x: number; y: number } => ({
  x: card.x ?? THREADS_CARD_DEFAULT_X,
  y: card.y ?? THREADS_CARD_DEFAULT_Y,
});

/**
 * How tall a card is, as a share of the 9:16 picture's height, when it is `widthPercent` of its width: the picture of
 * the card keeps its shape, so a card with more words is taller.
 */
export const cardHeightShare = (
  card: Pick<ThreadsVideoCard, "width" | "height" | "bodyHeight">,
  widthPercent: number,
): number =>
  card.width > 0
    ? (widthPercent / 100) * (9 / 16) * (cardShownHeight(card) / card.width)
    : 0;

/** The pixel height of the card as the video shows it: the post, without the row of buttons under it. */
export const cardShownHeight = (
  card: Pick<ThreadsVideoCard, "height" | "bodyHeight">,
): number => Math.min(card.height, card.bodyHeight ?? card.height);

/**
 * The words of a card, as shown on it: the page's labels ("· Author") and the counter of a post's photos ("1", "/3")
 * that a read leaves among the words are dropped, and blank lines collapsed.
 */
export function cleanCardText(raw: string): string {
  return raw
    .split("\n")
    .map((line) => line.trim())
    .filter(
      (line) =>
        line &&
        !/^[·•]?\s*(author|tác giả)?$|^\d{1,2}$|^\/\s*\d{0,2}$/i.test(line),
    )
    .join("\n");
}

/**
 * The file name a built video downloads as: its post's first line as a slug ("Hãy kể về những quy tắc…" →
 * "hay-ke-ve-nhung-quy-tac….mp4"), no longer than 60 characters, cut at a dash; no words → "threads-<id>".
 */
export function videoDownloadName(postText: string, videoId: string): string {
  const firstLine = cleanCardText(postText).split("\n")[0] ?? "";
  let slug = firstLine
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (slug.length > 60)
    slug = slug.slice(0, 61).replace(/-[^-]*$/, "") || slug.slice(0, 60);
  return `${slug || `threads-${videoId.slice(0, 8)}`}.mp4`;
}

/** The address that downloads a built video under its name (the server answers it as an attachment). */
export function videoDownloadUrl(
  fileId: string,
  postText: string,
  videoId: string,
): string {
  return `/api/files/${fileId}?download=${encodeURIComponent(videoDownloadName(postText, videoId))}`;
}

/** The rhythm of a Threads video, in seconds: the build lays the cards out with it, and the preview plays the same. */
export const THREADS_TIMING = {
  /** Bare backdrop before the first card. */
  lead: 0.3,
  /** Bare backdrop between two cards (the breath). */
  gap: 0.35,
  /** A card stays this long after the voice finishes it. */
  tail: 0.3,
  /** …and this much longer when it shows pictures or a video, so they can be looked at (the user's rule, 29/11). */
  mediaHold: 1.2,
  /** A pause between the parts of one card (the comment and its answers). */
  partGap: 0.2,
  /** A silent part (words that are only emoji) is shown this long. */
  silentPart: 0.8,
  /** The closing screen with the channel's name, when the video has one. */
  outro: 3,
} as const;

/** How a meme pops up over a card: the build and the preview lay it out the same. */
export const THREADS_MEME = {
  /** A picture stays this long; a clip plays its own length within `clipMin`–`clipMax`. */
  seconds: 2,
  clipMin: 1.5,
  clipMax: 3.5,
  /** It comes in this far into its card (at most 45% of the card), only on a card that lasts at least `minCard`. */
  delay: 2.2,
  minCard: 3,
  /** Its width, and where its top sits, as shares of the picture. */
  widthShare: 0.6,
  /** On a card that fills the screen: this small (width, height) in the bottom right corner, this far from the side. */
  cornerWidth: 0.32,
  cornerHeight: 0.2,
  cornerMargin: 0.04,
  topShare: 0.53,
} as const;

/** When a meme on a card shows and for how long (null: the card is too short for one). */
export function memeSlot(
  cardStart: number,
  cardEnd: number,
  clipSeconds: number | null,
): { start: number; seconds: number } | null {
  const length = cardEnd - cardStart;
  if (length < THREADS_MEME.minCard) return null;
  const start = cardStart + Math.min(THREADS_MEME.delay, length * 0.45);
  const wanted =
    clipSeconds === null
      ? THREADS_MEME.seconds
      : Math.min(
          THREADS_MEME.clipMax,
          Math.max(THREADS_MEME.clipMin, clipSeconds || THREADS_MEME.seconds),
        );
  const seconds = Math.min(wanted, cardEnd - start);
  return seconds < 1 ? null : { start, seconds };
}

/** Where a meme goes, as shares of the picture: it is fitted inside this box (see `memeArea`). */
export interface MemeArea {
  left: number;
  top: number;
  width: number;
  height: number;
  /** It sits on the box's bottom edge (right above the card, or in the corner) rather than its top. */
  alignBottom: boolean;
  /** Small, in the bottom right corner (a card fills the screen). */
  corner: boolean;
}

/** How tall the room for a meme under its card is at most, as a share of the picture. */
const MEME_UNDER_CARD = 0.3;

/**
 * Where a meme goes so it never covers the words being read: under the card when there is room, else over it, else
 * (a card filling the screen) small in the bottom right corner, over the card's lower edge where its words have ended.
 */
export function memeArea(cardTop: number, cardBottom: number): MemeArea {
  const gap = 0.02;
  const edge = 0.03;
  const enough = 0.18;
  const wide = {
    left: (1 - THREADS_MEME.widthShare) / 2,
    width: THREADS_MEME.widthShare,
    corner: false,
  };
  const top = Math.max(THREADS_MEME.topShare, cardBottom + gap);
  // Right under the card, no lower than MEME_UNDER_CARD of the picture: a backdrop's own subject (a game's player, a
  // walker) moves in the lower middle, and a meme there sat on top of it (30/11/2026).
  if (1 - edge - top >= enough)
    return {
      ...wide,
      top,
      height: Math.min(1 - edge - top, MEME_UNDER_CARD),
      alignBottom: false,
    };
  const above = cardTop - gap - edge;
  if (above >= enough)
    return { ...wide, top: edge, height: above, alignBottom: true };
  return {
    left: 1 - THREADS_MEME.cornerMargin - THREADS_MEME.cornerWidth,
    top: 1 - edge - THREADS_MEME.cornerHeight,
    width: THREADS_MEME.cornerWidth,
    height: THREADS_MEME.cornerHeight,
    alignBottom: true,
    corner: true,
  };
}

/**
 * A sound effect the AI put on a card's moment (`GET /videos/:id/meme-picks`), played as the card's words end — a card
 * without a meme can have one too.
 */
export interface ThreadsSoundPick {
  cardId: string;
  /** A system sound (the preview plays it by id). */
  soundId: string;
  name: string;
  volume: number;
  /** Put there by the user (not the AI). */
  chosen?: boolean;
}

/** A sound effect the user or the AI can put on a moment (`GET /situation-sounds`). */
export interface ThreadsSituationSound {
  id: string;
  name: string;
  /** What it is for. */
  use: string;
}

/** What `GET /videos/:id/meme-picks` answers: the memes and the sound effects of the cards' moments. */
export interface ThreadsMomentPicks {
  picks: ThreadsMemePick[];
  sounds: ThreadsSoundPick[];
}

/** A meme picked for a card by its feeling (`GET /videos/:id/meme-picks`). */
export interface ThreadsMemePick {
  cardId: string;
  assetId: string;
  fileId: string;
  name: string;
  /** A clip (else a picture), and its own length in seconds. */
  video: boolean;
  clipSeconds?: number;
  /** A clip with its own sound; otherwise the sound effect of its feeling (a system sound) and its volume. */
  audio: boolean;
  soundId?: string;
  soundVolume?: number;
  /** Put there by the user (not the AI): it is shown whatever the spacing between memes. */
  chosen?: boolean;
}

/** The words of each part of a card (a thread's card is its comment, then each answer, one paragraph each). */
export function partsOfCard(
  card: Pick<ThreadsVideoCard, "text" | "replyCodes">,
): string[] {
  const parts = card.text
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const expected = 1 + (card.replyCodes?.length ?? 0);
  // The picture is cut at one place per answer: when the words do not split the same way, the card is read as one part.
  return parts.length === expected
    ? parts
    : [card.text.replace(/\s+/g, " ").trim()];
}

/** What the voice reads of some words: no emoji or other pictures, which an engine reads as noise or skips. */
export const speakable = (text: string): string =>
  text
    .replace(/[\p{Extended_Pictographic}\u200d\ufe0f]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

/** How long a card stays after its words: longer when it shows pictures or a video, so they can be looked at. */
export const tailOf = (card: Pick<ThreadsVideoCard, "media">): number =>
  THREADS_TIMING.tail + ((card.media ?? 0) > 0 ? THREADS_TIMING.mediaHold : 0);

/** How many pictures and videos a card shows: the post's for the post's card, else its comments' (with the answers). */
export function mediaOfCard(
  post: Pick<ThreadsPost, "imageUrls" | "media" | "comments">,
  card: Pick<ThreadsVideoCard, "kind" | "code" | "replyCodes">,
): number {
  if (card.kind === "post") return post.media?.length ?? post.imageUrls.length;
  const codes = new Set([card.code, ...(card.replyCodes ?? [])]);
  return (post.comments ?? [])
    .filter((c) =>
      codes.has(c.url.match(/\/post\/([A-Za-z0-9_-]+)/)?.[1] ?? ""),
    )
    .reduce((sum, c) => sum + (c.media?.length ?? 0), 0);
}

/** When a card is on screen and when each of its parts starts, in seconds from the start of the video. */
export interface CardTime {
  id: string;
  start: number;
  end: number;
  /** Where each part of the card starts (the first is `start`). */
  partStarts: number[];
}

/**
 * The cards of a video laid out in time from how long their words take to read (`THREADS_CHARS_PER_SECOND`): the
 * preview plays it before any voice is made, and the build does the same with the voice's real lengths.
 */
export function previewTimeline(
  cards: readonly Pick<
    ThreadsVideoCard,
    "id" | "text" | "replyCodes" | "media"
  >[],
  /** A part's real length when its voice was read (seconds), else it is estimated from its words. */
  secondsOf?: (cardId: string, part: number) => number | null | undefined,
): { items: CardTime[]; total: number } {
  const items: CardTime[] = [];
  let cursor = THREADS_TIMING.lead;
  for (const card of cards) {
    const start = cursor;
    let t = start;
    const partStarts = partsOfCard(card).map((text, k) => {
      const speech = speakable(text);
      const read = speech ? secondsOf?.(card.id, k) : null;
      const seconds = speech
        ? (read ?? Math.max(0.5, speech.length / THREADS_CHARS_PER_SECOND))
        : THREADS_TIMING.silentPart;
      if (k > 0) t += THREADS_TIMING.partGap;
      const at = t;
      t += seconds;
      return at;
    });
    const end = t + tailOf(card);
    items.push({ id: card.id, start, end, partStarts });
    cursor = end + THREADS_TIMING.gap;
  }
  const last = items[items.length - 1];
  return { items, total: last ? last.end + 0.3 : THREADS_TIMING.lead };
}

/**
 * The groups of the backdrop clips ("Video nền"), so the picker isn't one heap: a clip is in a group by its tag
 * `nen-<group>`; a clip with none is in "other".
 */
export const BACKGROUND_GROUPS = [
  "abstract",
  "nature",
  "city",
  "mood",
  "food",
  "pets",
  "travel",
  "crafts",
  "cleaning",
  "satisfying",
  "gaming",
  "daily",
] as const;
export type BackgroundGroup = (typeof BACKGROUND_GROUPS)[number] | "other";

/**
 * A backdrop clip offered online (`data/backdrop-catalog/catalog.json`): only its links and a thumbnail are kept on this
 * machine; the clip is downloaded into the library's "Video nền" folder when a video picks it.
 */
export interface BackdropCatalogEntry {
  id: string;
  source: "mixkit" | "coverr" | "wikimedia" | "pexels" | "pixabay";
  /** Its licence when it is not free of any condition (Wikimedia: GPL, CC BY-SA …), and who made it (to credit). */
  license?: string;
  author?: string;
  /** Its title at the source (English). */
  title: string;
  /** What it shows, in the source's words (English). */
  description?: string;
  /** Its name in the library once downloaded (Vietnamese); absent = the title. */
  name?: string;
  /** When it fits ("Dùng khi …"), written into the library item. */
  use?: string;
  group: (typeof BACKGROUND_GROUPS)[number];
  /** Its page at the source. */
  page: string;
  /** A small copy to play in the picker, straight from the source (not stored). */
  preview: string;
  /** The full clip, downloaded when picked. */
  download: string;
}

/** A clip of the catalog as the picker gets it (its thumbnail by the API: `/backdrops/catalog/<id>/thumb`). */
export type BackdropOffer = Pick<
  BackdropCatalogEntry,
  "id" | "title" | "name" | "group" | "description" | "preview"
>;

/** The tag a library item downloaded from the backdrop catalog carries (so the catalog no longer offers it). */
export const backdropCatalogTag = (id: string) => `catalog-${id}`;

export const backgroundGroupTag = (group: (typeof BACKGROUND_GROUPS)[number]) =>
  `nen-${group}`;

export function backgroundGroupOf(tags: readonly string[]): BackgroundGroup {
  return (
    BACKGROUND_GROUPS.find((g) => tags.includes(backgroundGroupTag(g))) ??
    "other"
  );
}
