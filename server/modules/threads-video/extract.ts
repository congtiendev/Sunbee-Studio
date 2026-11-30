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
  const NOISE = /^([·•]\\s*)?(translate|dịch|show translation|xem bản dịch|ai info|nội dung do ai tạo|author|tác giả|edited|đã chỉnh sửa|more|thêm)$|^[·•]$/i;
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
  // The text a button shows. A live count (a fresh post getting hearts as it is read) rolls from one number to the next:
  // both stand in the button while it rolls, one of them clipped out of sight, and innerText reads them as one number
  // ("436" and "437" became 436437, a post of 488 hearts filed as 436K). Only the text drawn inside the button counts.
  const shownText = (button) => {
    const box = button.getBoundingClientRect();
    if (box.height <= 0) return (button.innerText || "").trim();
    const parts = [];
    const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
    let node;
    // Character by character: a rolling digit is a column of digits in one text, only one of them inside the button
    // (30/11/2026: a post of 681 hearts read as 129090 — the text as a whole passed, its hidden digits too).
    while ((node = walker.nextNode())) {
      const text = node.textContent || "";
      for (let i = 0; i < text.length; i++) {
        if (!text[i].trim()) continue;
        const range = document.createRange();
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const r = range.getBoundingClientRect();
        const middle = r.top + r.height / 2;
        if (r.width > 0 && middle >= box.top && middle <= box.bottom) parts.push({ left: r.left, text: text[i] });
      }
    }
    if (parts.length === 0) return (button.innerText || "").trim();
    return parts.sort((a, b) => a.left - b.left).map((p) => p.text).join("");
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
      counts[role] = parseCount(shownText(button));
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
    // The author's profile picture comes before the time link ("<name>'s profile picture"); the small round pictures
    // after it (who liked) are profile pictures too, and none of them is a picture of the post.
    const isProfile = (img) => /profile picture/i.test(img.alt || "");
    const avatar = [...block.querySelectorAll("img")].find((img) => isProfile(img) && (stamp.compareDocumentPosition(img) & Node.DOCUMENT_POSITION_PRECEDING) && img.src);
    // What the post carries after the time link: pictures, and videos as their still frame (a video that gives no still
    // is drawn once onto a canvas), with the file's own address when it is a plain link (a stream has none).
    const media = [];
    // A picture drawn right beside a video (within a few levels) is that video's cover, not a picture of its own.
    const covers = new Map();
    for (const img of block.querySelectorAll("img")) {
      if (isProfile(img) || !img.src) continue;
      let up = img.parentElement;
      for (let i = 0; i < 3 && up && up !== block; i++, up = up.parentElement) {
        const v = up.querySelector("video");
        if (v) { covers.set(img, v); break; }
      }
    }
    const coverOf = new Map([...covers].map(([img, v]) => [v, img.src]));
    for (const el of block.querySelectorAll("img, video")) {
      if (stamp.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING) continue;
      if (el.tagName === "IMG") {
        if (isProfile(el) || !el.src || covers.has(el)) continue;
        if ((el.naturalWidth || el.width || 0) < 150 || el.getBoundingClientRect().width < 80) continue;
        media.push({ kind: "image", url: el.src, src: "" });
      } else {
        let url = el.getAttribute("poster") || coverOf.get(el) || "";
        if (!url && el.readyState >= 2 && el.videoWidth) {
          try {
            const k = Math.min(1, 480 / el.videoWidth);
            const canvas = document.createElement("canvas");
            canvas.width = Math.round(el.videoWidth * k);
            canvas.height = Math.round(el.videoHeight * k);
            canvas.getContext("2d").drawImage(el, 0, 0, canvas.width, canvas.height);
            url = canvas.toDataURL("image/jpeg", 0.72);
          } catch (e) { url = ""; }
        }
        const file = el.currentSrc || el.src || "";
        const link = /^https?:/i.test(file) ? file : "";
        if (url || link) media.push({ kind: "video", url, src: link });
      }
    }
    const seenMedia = new Set();
    const uniqueMedia = media.filter((m) => !seenMedia.has(m.src || m.url) && seenMedia.add(m.src || m.url)).slice(0, 6);
    const images = uniqueMedia.map((m) => m.url).filter(Boolean).slice(0, 4);
    // A thread: the thin line that runs down from the picture of the author says the next post answers this one.
    const box = block.getBoundingClientRect();
    const threadLine = [...block.querySelectorAll("div, span")].some((e) => {
      const r = e.getBoundingClientRect();
      if (r.width <= 0 || r.width > 3 || r.height < 12) return false;
      if (r.left - box.left > 40 || r.top - box.top < 36) return false;
      return getComputedStyle(e).backgroundColor !== "rgba(0, 0, 0, 0)";
    });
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
        avatarUrl: avatar ? avatar.src : "",
        media: uniqueMedia,
        threadLine,
        linkedToNext: false,
        // How far right the post starts (its author's name): an answer sits indented under the comment it answers.
        indent: Math.round(
          (([...block.querySelectorAll('a[href="/@' + username + '"]')].find((a) => (a.textContent || "").trim()) ||
            block.querySelector("img") ||
            stamp).getBoundingClientRect().left),
        ),
        topicTag: ((block.querySelector('a[href*="serp_type=tags"]') || {}).innerText || "").trim(),
      },
    });
  }
  // A post quoted inside another is part of that post (its words are already in the text), not a post of its own. But a
  // "post" whose block holds several other posts is no post at all: a card with no buttons of its own (a suggestion at the
  // end of the page) climbs to the whole column, and would swallow the post and every comment under it. A real quoting
  // post holds one quoted post, never two.
  const inside = (b) => out.filter((a) => a !== b && a.block !== b.block && b.block.contains(a.block)).length;
  const wholeColumn = new Set(out.filter((b) => inside(b) >= 2));
  const real = out.filter((b) => !wholeColumn.has(b));
  const posts = real.filter((a) => !real.some((b) => b !== a && b.block !== a.block && b.block.contains(a.block)));
  // A line down from a picture also leads to "Show replies" (answers not drawn), so it only links to the next post when that
  // one starts right under this one: a post of its own sits under the "Show replies" row and a rule between them.
  posts.forEach((a, i) => {
    const next = posts[i + 1];
    if (!a.post.threadLine || !next) return;
    a.post.linkedToNext = next.block.getBoundingClientRect().top - a.block.getBoundingClientRect().bottom <= 24;
  });
  return posts.map((a) => a.post);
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
  /** The author's profile picture ("" when the page showed none). */
  avatarUrl: string;
  /** Pictures and videos after the time link (a video as its still frame, and its file when the page links one). */
  media: { kind: "image" | "video"; url: string; src: string }[];
  /** A line runs down from the author's picture (to the next post, or to answers the page does not draw). */
  threadLine: boolean;
  /** The next post on the page answers this one: the line leads to it and it starts right under this one. */
  linkedToNext: boolean;
  /** Where the post's name starts, in pixels from the left: answers are indented under what they answer. */
  indent?: number;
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
