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
  /** Present once the comments were read. */
  commentsCrawledAt?: string;
  comments?: ThreadsComment[];
}

export interface ThreadsComment {
  username: string;
  text: string;
  likes: number;
  replies: number;
  postedAt?: string;
  url: string;
  /** The post's own author continuing the story (it reads like part 2, 3 … of the post). */
  isAuthor: boolean;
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

export interface ThreadsCounts {
  total: number;
  saved: number;
  /** Posts that belong to no topic. */
  unsorted: number;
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
