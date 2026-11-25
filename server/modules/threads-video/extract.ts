/**
 * Reads the posts a Threads page shows. It is plain JavaScript in a string (run in the page with `page.evaluate`)
 * because the page has no access to this file's helpers, and a compiled function would drag its own helpers in.
 *
 * What it relies on, all seen on the real pages (tag page, search page, post page, signed in or not):
 *  - a post's time is a link to `/@user/post/<code>` with a `<time datetime>` inside;
 *  - the smallest block around that link which also holds the "Like" button is the post itself;
 *  - the four buttons (Like, Comment, Repost, Share) are `svg[title]` with the count next to the icon, and a count of
 *    zero shows no number, so the numbers are read per button, never by their order in the text;
 *  - the post's words are the text that comes after the time link, outside the buttons.
 */
export const EXTRACT_POSTS_SCRIPT = `(() => {
  const ROLE = {
    like: ["like", "thích"],
    reply: ["comment", "reply", "bình luận", "trả lời"],
    repost: ["repost", "đăng lại"],
    share: ["share", "chia sẻ"],
  };
  const NOISE = /^(translate|dịch|show translation|xem bản dịch|ai info|nội dung do ai tạo|author|tác giả|edited|đã chỉnh sửa|more|thêm)$/i;
  const parseCount = (raw) => {
    if (!raw) return 0;
    let s = String(raw).trim().replace(/\\s/g, "");
    const suffix = (s.match(/[KkMm]$/) || [""])[0].toUpperCase();
    s = s.replace(/[KkMm]$/, "");
    if (suffix) s = s.replace(/^(\\d+),(\\d)$/, "$1.$2").replace(/,/g, "");
    else s = s.replace(/[,.]/g, "");
    const n = Number(s);
    if (!Number.isFinite(n)) return 0;
    return Math.round(n * (suffix === "K" ? 1e3 : suffix === "M" ? 1e6 : 1));
  };
  const roleOfTitle = (title) => {
    const t = (title || "").trim().toLowerCase();
    return Object.keys(ROLE).find((k) => ROLE[k].includes(t)) || null;
  };
  const POST_HREF = /^\\/@([^/]+)\\/post\\/([A-Za-z0-9_-]+)$/;
  const stamps = [...document.querySelectorAll('a[href*="/post/"]')].filter(
    (a) => POST_HREF.test(a.getAttribute("href") || "") && a.querySelector("time"),
  );
  const seen = new Set();
  const out = [];
  for (const stamp of stamps) {
    const [, username, code] = (stamp.getAttribute("href") || "").match(POST_HREF);
    if (seen.has(code)) continue;
    seen.add(code);
    // The post: climb to the first block that holds the Like button.
    let block = stamp;
    while (block.parentElement && !block.querySelector("svg[title]")) block = block.parentElement;
    const hasLike = (el) => [...el.querySelectorAll("svg[title]")].some((s) => roleOfTitle(s.getAttribute("title")) === "like");
    while (block.parentElement && !hasLike(block)) block = block.parentElement;
    if (!hasLike(block)) continue;
    // Counts, per button. A post that quotes another holds the quoted post's buttons too, drawn before its own: the
    // last button of each kind is the post's own.
    const counts = { like: 0, reply: 0, repost: 0, share: 0 };
    for (const svg of block.querySelectorAll("svg[title]")) {
      const role = roleOfTitle(svg.getAttribute("title"));
      if (!role) continue;
      const button = svg.closest('[role="button"]') || svg.parentElement;
      counts[role] = parseCount((button.innerText || "").trim());
    }
    // The words: text after the time link, outside every button and icon and other time link, one line per block.
    const lines = [];
    let lastBlock = null;
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const text = (node.textContent || "").replace(/\\s+/g, " ").trim();
      if (!text) continue;
      if (stamp.contains(node)) continue;
      if (!(stamp.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
      const el = node.parentElement;
      if (!el || el.closest("svg") || el.closest('[role="button"]') || el.closest("time")) continue;
      const own = el.closest("div");
      if (lines.length > 0 && own === lastBlock) lines[lines.length - 1] += " " + text;
      else lines.push(text);
      lastBlock = own;
    }
    const cleaned = lines.map((l) => l.trim()).filter((l) => l && !NOISE.test(l));
    // Pictures of the post (not the avatar, which comes before the time link) and a video's still frame.
    const pictures = [...block.querySelectorAll("img")]
      .filter((img) => !(stamp.compareDocumentPosition(img) & Node.DOCUMENT_POSITION_PRECEDING))
      .filter((img) => (img.naturalWidth || img.width || 0) >= 150 && img.src)
      .map((img) => img.src);
    const stills = [...block.querySelectorAll("video[poster]")].map((v) => v.getAttribute("poster")).filter(Boolean);
    const images = [...new Set([...pictures, ...stills])].slice(0, 4);
    out.push({
      block,
      post: {
        code,
        username,
        url: "https://www.threads.com/@" + username + "/post/" + code,
        text: cleaned.join("\\n"),
        datetime: stamp.querySelector("time").getAttribute("datetime") || "",
        likes: counts.like,
        replies: counts.reply,
        reposts: counts.repost,
        shares: counts.share,
        imageUrls: images,
        topicTag: ((block.querySelector('a[href*="serp_type=tags"]') || {}).innerText || "").trim(),
      },
    });
  }
  // A post quoted inside another is part of that post (its words are already in the text), not a post of its own.
  return out.filter((a) => !out.some((b) => b !== a && b.block !== a.block && b.block.contains(a.block))).map((a) => a.post);
})()`;

/** What the page script returns for one post. */
export interface PagePost {
  code: string;
  username: string;
  url: string;
  text: string;
  datetime: string;
  likes: number;
  replies: number;
  reposts: number;
  shares: number;
  imageUrls: string[];
  /** The topic tag Threads shows on the post ("Skin Care Threads"), empty when it has none. */
  topicTag: string;
}

/** True when the page offers "Log in" (the visitor isn't signed in): a signed-in page has no link to /login. */
export const SIGN_IN_WALL_SCRIPT = `(() => !!document.querySelector('a[href*="/login"]'))()`;

/**
 * The "trending" topics on Threads' search page (shown to signed-in people only): links to a search that are not part
 * of a post. Returns their words, in page order, at most a dozen.
 */
export const TRENDING_SCRIPT = `(() => {
  const inPost = (el) => {
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      if ([...e.querySelectorAll("svg[title]")].some((s) => ["like", "thích"].includes((s.getAttribute("title") || "").toLowerCase()))) return true;
    }
    return false;
  };
  const out = [];
  for (const a of document.querySelectorAll('a[href*="/search?q="]')) {
    if (a.closest('a[href*="/post/"]') || inPost(a)) continue;
    const q = new URL(a.href, location.href).searchParams.get("q") || "";
    const text = q.trim();
    if (text.length < 2 || text.length > 60 || out.some((t) => t.toLowerCase() === text.toLowerCase())) continue;
    out.push(text);
    if (out.length >= 12) break;
  }
  return out;
})()`;
