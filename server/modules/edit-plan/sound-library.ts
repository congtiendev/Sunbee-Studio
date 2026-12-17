import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dataDir } from "../../env.js";
import {
  findSystemSound,
  getSystemSoundLibrary,
  systemSoundPath,
} from "../assets/sound-effects/system-catalog.js";

/**
 * Sunbee's system sounds understood before they're used: what each one MEANS
 * (its function and feeling — a notification, a dry UI tap, a paper card, a
 * meme gag after a punchline…), and how it actually sounds, measured from the
 * file (when it really starts, how long it rings, bright or dark, rising or
 * falling). Sounds are picked by meaning, never by category name alone: the
 * same bright chime on a notification, a chart, an awkward moment and the end
 * card is what made an edit sound cheap.
 */

/**
 * What a sound is for — function, material and feeling in one word. `comedy`
 * meanings are meme accents: only on a comedic beat (a punchline, an awkward
 * look, a fail), placed just after the line lands, never over the words.
 */
export const SOUND_MEANINGS = {
  notify: { vi: "điện thoại nhận thông báo (ping mềm, ngắn)", comedy: false },
  vibrate: {
    vi: "điện thoại đang RUNG rè rè (trên mặt bàn, mặt tủ, trong túi) — khi lời/hình nói máy rung, không thay bằng ping",
    comedy: false,
  },
  rustle: {
    vi: "tay quờ, lục tìm, kéo chăn: vải/đồ vật sột soạt",
    comedy: false,
  },
  rooster: { vi: "gà gáy — trời vừa sáng (chỉ cảnh sáng sớm)", comedy: false },
  footsteps: {
    vi: "bước chân của nhân vật ĐANG ĐI trong hình — đúng mặt đất và đúng giày (cao gót chỉ khi thấy cao gót); đứng, ngồi: không",
    comedy: false,
  },
  motorbike: {
    vi: "xe máy TRONG HÌNH: lướt ngang khung, đề máy chạy đi, giảm ga dừng — không mô tô đua; xe xa ngoài hình là âm nền, không đặt",
    comedy: false,
  },
  bicycle: { vi: "xe đạp TRONG HÌNH: đạp, xích lạch cạch, bánh lăn", comedy: false },
  door: { vi: "cửa thật đang mở/đóng trong hình: cửa sắt kéo, cửa cuốn, cửa gỗ", comedy: false },
  breath: { vi: "nhân vật thở ra, thở dài, hít vào khi hình/lời cho thấy (mệt, nhẹ nhõm) — đúng tuổi, giới", comedy: false },
  nature: { vi: "thiên nhiên đang thấy trong hình: chim vỗ cánh bay, lá khô xào xạc, ve sầu trưa hè", comedy: false },
  horn: {
    vi: "còi xe máy bíp ngắn khi có lý do trong hình/lời (kẹt xe, bị chắn, giật mình), ≤ 1 lần mỗi cảnh, không đè lời",
    comedy: false,
  },
  tap: { vi: "chạm/mở màn hình, nút UI (click khô)", comedy: false },
  tick: {
    vi: "xác nhận trung tính, hiện thông tin, đánh dấu (tick nhỏ)",
    comedy: false,
  },
  typing: { vi: "gõ phím/gõ điện thoại", comedy: false },
  pencil: {
    vi: "vẽ mũi tên, đường nối, khoanh, gạch chân (bút chì)",
    comedy: false,
  },
  shutter: { vi: "chụp ảnh", comedy: false },
  paper: {
    vi: "card/tài liệu/trang giấy mở ra, lật, trượt vào",
    comedy: false,
  },
  tear: { vi: "xé giấy", comedy: false },
  whoosh: { vi: "vật bay/di chuyển nhanh, đẩy máy (gió ngắn)", comedy: false },
  chapter: {
    vi: "chuyển chương lớn (whoosh chuyển cảnh 100–180 ms)",
    comedy: false,
  },
  pop: {
    vi: "icon nhỏ, emoji, bong bóng chat xuất hiện (pop nhỏ mềm)",
    comedy: false,
  },
  drop: {
    vi: "thông tin tiêu cực, giảm, rời nhóm (blip đi xuống)",
    comedy: false,
  },
  thump: {
    vi: "cảnh báo, sự thật nặng nề (tiếng thịch trầm, nhỏ)",
    comedy: false,
  },
  impact: { vi: "va chạm thật (đập bàn, ngã) — lớn, hiếm", comedy: false },
  money: { vi: "tiền mặt, đếm tiền (chỉ khi thấy tiền thật)", comedy: false },
  lock: { vi: "khoá, cơ khí (click cơ)", comedy: false },
  glass: { vi: "bình thủy tinh, giọt nước, bọt", comedy: false },
  idea: { vi: "lóe ý tưởng, bóng đèn (lấp lánh ngắn)", comedy: false },
  warm: {
    vi: "ấm áp, đáng yêu, kết thúc êm, end card (sting ấm)",
    comedy: false,
  },
  awkward: { vi: "MEME — ngượng, im lặng khó xử, cười gượng", comedy: true },
  confused: { vi: 'MEME — bối rối, dấu hỏi "???"', comedy: true },
  fail: { vi: "MEME — thất vọng, thất bại, tụt dốc (kèn buồn)", comedy: true },
  bonk: { vi: "MEME — cú cốc đầu/tát/bật lò xo hài", comedy: true },
  gag: { vi: "MEME — câu đùa vừa rơi, khoảnh khắc ngớ ngẩn", comedy: true },
  shock: {
    vi: "MEME — sốc, bật mí kịch tính (NANI, dun dun dun) — rất hiếm",
    comedy: true,
  },
  alert: { vi: 'MEME — phát hiện điều đáng ngờ "!"', comedy: true },
  nervous: { vi: "MEME — toát mồ hôi, lo lắng", comedy: true },
  silly: { vi: 'MEME — ý tưởng điên rồ, "cúc cu"', comedy: true },
  amazed: { vi: "MEME — trầm trồ, wow", comedy: true },
  gone: { vi: "MEME — biến mất, bỏ chạy", comedy: true },
  angry: { vi: "MEME — tức nổi gân", comedy: true },
  riser: {
    vi: "báo trước cú lộ: to dần, cao dần, KẾT THÚC đúng lúc điều quan trọng hiện ra (số liệu sốc, đáp án, sự thật lớn) — chỉ dùng làm leadIn",
    comedy: false,
  },
  braam: {
    vi: "trầm cực mạnh kiểu trailer: sự thật cực nghiêm trọng, quy mô lớn mở ra — tối đa 1 lần/video",
    comedy: false,
  },
  glitch: {
    vi: "nhiễu/lỗi kỹ thuật: máy lỗi, bị hack, mã độc, màn hình chập chờn, ký ức nhiễu",
    comedy: false,
  },
  drone: {
    vi: "NỀN căng dưới cả cảnh: trầm dày kéo dài — cảnh hồi hộp, đáng sợ, nghiêm trọng (không cho cảnh vui)",
    comedy: false,
  },
  clock: {
    vi: "NỀN áp lực thời gian dưới cả cảnh: tích tắc theo nhịp, to dần — deadline, đếm ngược, hết giờ",
    comedy: false,
  },
} as const;
export type SoundMeaning = keyof typeof SOUND_MEANINGS;

/** Sounds that BUILD into a moment: placed so they end on it (a riser starting at the reveal is too late). */
export const LEAD_IN_MEANINGS = new Set<SoundMeaning>(["riser"]);
/** Beds under a whole scene (or a stretch of it), not accents: faded in and out, quieter, ticking louder as time runs out. */
export const BED_MEANINGS = new Set<SoundMeaning>(["drone", "clock"]);
/** Heard once a video at most — it's boring the second time ("nghe lâu lâu nó bị nhàm"). */
export const ONCE_PER_VIDEO = new Set<SoundMeaning>(["braam"]);
/** Meanings a file longer than an accent (> MAX_ACCENT_SEC) can have. */
const LONG_MEANINGS = new Set<SoundMeaning>([
  "footsteps",
  "motorbike",
  "bicycle",
  "nature",
  "riser",
  "braam",
  "drone",
  "clock",
]);

/** Which sounds mean what, read off their names (and, where a name misleads, how they sound). */
const NAMED: [SoundMeaning, RegExp, ((f: SoundFeatures) => boolean)?][] = [
  ["notify", /^ping$|notif|message|\bting\b/i],
  ["vibrate", /vibrat|điện thoại rung|rung rè/i],
  ["rustle", /rustl|sột soạt/i],
  ["rooster", /rooster|gà gáy sáng|cock ?crow/i, (f) => f.activeMs <= 4000],
  [
    "tap",
    /mouse click(?! double)|apple mouse|\bclick\b(?!.*transition)/i,
    (f) => f.activeMs <= 300,
  ],
  // (A whole word: "stick swing" and "tickle" are no ticks.)
  ["tick", /\btick\b|dial click|correct answer/i, (f) => f.activeMs <= 500],
  ["typing", /keyboard|typing|spacebar|typewriter/i],
  ["pencil", /pencil|highlighter|marker|scribble/i],
  ["shutter", /shutter/i],
  // ("Page flip 04" in this library is really a tick: page sounds are bright and airy.)
  ["paper", /page flip|page turn|waving paper/i, (f) => f.centroidHz >= 1800],
  ["tear", /\brip|tear/i],
  [
    "whoosh",
    /^woosh$|whoosh(?! transition)|swoosh|swing/i,
    (f) => f.activeMs <= 450,
  ],
  [
    "chapter",
    /whoosh transition|transition|torch swoosh|riser reverse$/i,
    (f) => f.activeMs <= 800,
  ],
  ["pop", /^pop|bubble|plop/i, (f) => f.activeMs <= 300],
  ["drop", /battery low|comical disappointment|descend/i],
  ["thump", /hollow hit|bamboo hit|thump|anvil/i],
  ["impact", /\bhit\b|boom|slap|anvil|bone crack/i],
  ["money", /cash|money|cha-?ching/i],
  ["lock", /relay|dial click|\block\b/i],
  ["glass", /water drop|dream bubble/i],
  ["idea", /twinkle|gleam|discovery/i],
  [
    "warm",
    /cute appearance|blushing|twinkle|love moment|discovery/i,
    (f) => f.activeMs <= 1600,
  ],
  ["awkward", /awkward|cricket|wait silent/i],
  ["confused", /question/i],
  ["fail", /fail|disappointment|depression|wimpy|trombone|\bsad\b/i],
  ["bonk", /bonk|slap|boing|sprung|spring pluck/i],
  [
    "gag",
    /stupid (?:gag|joke|moment)|\bgag\b|xylophone|cartoony point|tickle|duck quack|slopp|squish|twitch|evo/i,
  ],
  ["shock", /nani|dun dun|shock|\bdoom\b|critical point/i],
  ["alert", /alert/i],
  ["nervous", /sweat/i],
  ["silly", /cuckoo/i],
  ["amazed", /\bwow\b|discovery/i],
  ["gone", /gone|running|^run$/i],
  ["angry", /vein/i],
  // A riser builds (rising or swelling into a stop); a braaam is its own thing, not a riser.
  [
    "riser",
    /^(?!.*bra{2,}m).*(?:riser|swell|build ?up|reverse)/i,
    (f) => f.activeMs >= 800,
  ],
  ["braam", /bra{2,}m/i],
  ["glitch", /glitch|static noise|\berror\b/i, (f) => f.activeMs <= 3000],
  [
    "drone",
    /suspen|sespencess|investigation|\bdrone\b|horror background|dark ambien/i,
    (f) => f.activeMs >= 4000,
  ],
  ["clock", /clock tick|ticking/i, (f) => f.activeMs >= 1000],
];

/** How a sound file actually sounds, measured in 20 ms frames. */
export interface SoundFeatures {
  /** Where it really starts (leading silence) and how long it rings above −30 dB of its peak. */
  startMs: number;
  activeMs: number;
  /** Its loudest 20 ms (RMS dBFS). */
  peakDb: number;
  /** Brightness (spectral centroid, Hz) and whether it rises or falls. */
  centroidHz: number;
  trend: "up" | "down" | "flat";
}

export interface LibrarySound extends SoundFeatures {
  id: string;
  name: string;
  path: string;
  /** The whole file. */
  durationMs: number;
  meanings: SoundMeaning[];
  /** When to use it, when the catalog says ("Dùng khi …"). */
  use?: string;
  /**
   * What it REALLY sounds like (CLAP labels, `scripts/label-sounds.ts`), best first: names lie ("page flip 04" is a
   * bell, "tay quơ sột soạt vải chăn" is paper tearing). Absent until the library has been labelled.
   */
  heard?: string[];
  /** How sure the listener is of `heard[0]` (0–1). */
  heardScore?: number;
  /**
   * A meme sound (a clip of the internet's memes: Vine boom, Bruh, Raaar… — from myinstants, or named "meme"), as
   * opposed to a plain effect (pop, whoosh, chime). A meme popping up in a Threads video sounds with one of these.
   */
  meme?: true;
}

/**
 * The sound the builder takes for a meaning when no one picked one: the first of that meaning no other meaning owns —
 * a plain effect before a meme for a plain meaning (audio-mix §7: a meme only on a comic beat), a meme only when the
 * library has nothing else of that meaning.
 */
export function soundForMeaning(library: readonly LibrarySound[], meaning: SoundMeaning, taken: ReadonlySet<string>): LibrarySound | undefined {
  const free = library.filter((sound) => sound.meanings.includes(meaning) && !taken.has(sound.id));
  return (SOUND_MEANINGS[meaning].comedy ? undefined : free.find((sound) => !sound.meme)) ?? free[0];
}

/** Whether a catalog sound is a meme sound (see `LibrarySound.meme`). */
function isMemeSound(sound: {
  name: string;
  tags: readonly string[];
}): boolean {
  return sound.tags.includes("myinstants") || /\bmeme\b/i.test(sound.name);
}


/** Labels a sound can be heard as, and the meanings each can honestly carry (`heard-labels.json`, shared with the labeller). */
const HEARD_LABELS = JSON.parse(readFileSync(fileURLToPath(new URL("./heard-labels.json", import.meta.url)), "utf8")) as { label: string; meanings: SoundMeaning[]; firm?: true }[];
/** A label this sure of itself is believed over the file's name… */
const HEARD_SURE = 0.55;
/** …and a label at least this likely is told to the AI. */
const HEARD_SHOWN = 0.25;

/** What the labeller heard in each sound (`data/cache/sound-heard.json`), by sound id; {} before it has run. */
function readHeard(): Record<string, { heard: { label: string; score: number }[] }> {
  try {
    return JSON.parse(readFileSync(join(dataDir(), "cache", "sound-heard.json"), "utf8")) as Record<string, { heard: { label: string; score: number }[] }>;
  } catch {
    return {};
  }
}

/**
 * The meanings a name gave a sound, less those its sound contradicts: when the labeller is sure it hears something
 * (a bell, a breath, paper tearing) whose meanings do not include this one, the name was wrong (only the labels marked `firm`). Meme (comic) meanings
 * are never judged — a meme is speech and noise by nature — nor are meanings written by hand in the catalog.
 */
export function heardMeanings(meanings: SoundMeaning[], heard: { label: string; score: number }[] | undefined): SoundMeaning[] {
  const top = heard?.[0];
  if (!top || top.score < HEARD_SURE) return meanings;
  if (top.score >= 0.8 && TONAL_LABELS.has(top.label)) return meanings.filter((m) => !MATERIAL_MEANINGS.has(m));
  const known = HEARD_LABELS.find((l) => l.label === top.label);
  // Only a label the listener tells apart reliably (a bell, a breath, tearing paper) can overrule a name: short sharp
  // sounds all read as "pop", "glitch" or "sting", which says nothing.
  if (!known?.firm) return meanings;
  return meanings.filter((m) => SOUND_MEANINGS[m].comedy || known.meanings.includes(m));
}

/** Labels of tonal sounds (a bell, a chime, a sting, music): never a page, a rustle or a step, whatever the file is called. */
const TONAL_LABELS = new Set(["a bell ding", "a magical sparkle chime", "a short musical sting", "music", "glass clinking"]);

const MATERIAL_MEANINGS = new Set<SoundMeaning>(["paper", "tear", "rustle", "pencil", "whoosh", "footsteps", "typing", "breath", "door", "lock"]);

/** A sound the listener is sure is tonal ("page flip 04" is a sting): it cannot stand for a material sound such as a page turn. */
export function heardTonal(sound: Pick<LibrarySound, "heard" | "heardScore">): boolean {
  return (sound.heardScore ?? 0) >= 0.8 && TONAL_LABELS.has(sound.heard?.[0] ?? "");
}

/** A meaning written on a sound in the catalog (tag `nghia:<meaning>`): set by hand, it beats the guess from the name. */
const TAG_MEANING = /^nghia:([a-z]+)$/;

/** Bump when what's measured changes. */
const FEATURES_VERSION = 1;
/** Longer than this is a bed, a long riser or a compilation, not an accent… */
const MAX_ACCENT_SEC = 8;
/** …and longer than this is not used at all (ambience lives in `ambience.ts`). */
const MAX_SOUND_SEC = 40;

function measure(path: string): Promise<SoundFeatures | null> {
  return new Promise((resolve) => {
    const child = spawn("ffmpeg", [
      "-hide_banner",
      "-nostats",
      "-i",
      path,
      "-af",
      "aresample=22050,pan=mono|c0=0.5*c0+0.5*c1,asetnsamples=441,astats=metadata=1:reset=1,aspectralstats=measure=centroid,ametadata=print",
      "-f",
      "null",
      "-",
    ]);
    let err = "";
    child.stderr.on("data", (chunk: Buffer) => (err += chunk.toString()));
    child.on("error", () => resolve(null));
    child.on("close", () => {
      const rms = [
        ...err.matchAll(/lavfi\.astats\.Overall\.RMS_level=(-?[\d.]+|-inf)/g),
      ].map((m) => (m[1] === "-inf" ? -120 : Number(m[1])));
      const centroid = [
        ...err.matchAll(/lavfi\.aspectralstats\.1\.centroid=([\d.]+)/g),
      ].map((m) => Number(m[1]));
      if (rms.length === 0) return resolve(null);
      const peak = Math.max(...rms);
      const first = rms.findIndex((v) => v > peak - 30);
      let last = rms.length - 1;
      while (last > first && rms[last]! <= peak - 30) last--;
      const loud = centroid
        .slice(first, last + 1)
        .filter((_, i) => rms[first + i]! > peak - 20);
      const q = Math.max(1, Math.floor(loud.length / 4));
      const avg = (a: number[]) =>
        a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
      const c0 = avg(loud.slice(0, q));
      const c1 = avg(loud.slice(-q));
      resolve({
        startMs: first * 20,
        activeMs: (last - first + 1) * 20,
        peakDb: Math.round(peak * 10) / 10,
        centroidHz: Math.round(avg(loud)),
        trend: c1 > c0 * 1.25 ? "up" : c1 < c0 / 1.25 ? "down" : "flat",
      });
    });
  });
}

let cached: Promise<LibrarySound[]> | null = null;

/**
 * The system library's accents (not music, not long beds), each with its
 * meanings and measured sound; near-identical files (one sound filed twice
 * under two names) appear once. Measurements are cached on disk.
 */
export function soundLibrary(): Promise<LibrarySound[]> {
  cached ??= (async () => {
    const file = join(dataDir(), "cache", "sound-features.json");
    let store: Record<string, SoundFeatures & { key: string }> = {};
    try {
      store = JSON.parse(await readFile(file, "utf8")) as typeof store;
    } catch {
      // first run
    }
    let changed = false;
    const heardStore = readHeard();
    const out: LibrarySound[] = [];
    for (const sound of getSystemSoundLibrary().sounds) {
      if (sound.category === "music" || sound.duration > MAX_SOUND_SEC)
        continue;
      const found = findSystemSound(sound.id);
      if (!found) continue;
      const path = systemSoundPath(found);
      const info = await stat(path).catch(() => null);
      if (!info) continue;
      const key = createHash("sha1")
        .update(`${FEATURES_VERSION}|${path}|${info.size}|${info.mtimeMs}`)
        .digest("hex")
        .slice(0, 16);
      let features: SoundFeatures | null =
        store[sound.id]?.key === key ? store[sound.id]! : null;
      if (!features) {
        features = await measure(path);
        if (!features) continue;
        store[sound.id] = { ...features, key };
        changed = true;
      }
      const tagged = sound.tags.flatMap((t) => {
        const m = TAG_MEANING.exec(t)?.[1];
        return m && m in SOUND_MEANINGS ? [m as SoundMeaning] : [];
      });
      const heard = heardStore[sound.id]?.heard;
      const named = tagged.length
        ? tagged
        : NAMED.filter(
            ([m, re, fits]) =>
              re.test(sound.name) &&
              (!fits || fits(features)) &&
              (sound.duration <= MAX_ACCENT_SEC || LONG_MEANINGS.has(m)),
          ).map(([m]) => m);
      const meanings = tagged.length ? named : heardMeanings(named, heard);
      const heardWords = (heard ?? []).filter((h) => h.score >= HEARD_SHOWN).map((h) => h.label);
      const heardScore = heard?.[0]?.score;
      out.push({
        id: sound.id,
        name: sound.name,
        path,
        durationMs: Math.round(sound.duration * 1000),
        meanings: [...new Set(meanings)],
        ...(isMemeSound(sound) ? { meme: true } : {}),
        ...(found.use ? { use: found.use } : {}),
        ...(heardWords.length ? { heard: heardWords, heardScore } : {}),
        ...features,
      });
    }
    if (changed) {
      await mkdir(join(dataDir(), "cache"), { recursive: true });
      await writeFile(file, JSON.stringify(store));
    }
    // One sound filed twice (same length, loudness and colour): keep the first.
    const seen = new Set<string>();
    return out.filter((s) => {
      const sig = `${Math.round(s.activeMs / 40)}|${Math.round(s.peakDb)}|${Math.round(s.centroidHz / 100)}|${s.trend}`;
      if (seen.has(sig)) return false;
      seen.add(sig);
      return true;
    });
  })().catch((err: unknown) => {
    cached = null;
    throw err;
  });
  return cached;
}

/**
 * What an element sounds like when it comes on, from what it is (first
 * match). Most elements (characters, text) match nothing and stay silent;
 * a small icon with no meaning of its own gets a soft pop.
 */
export const APPEAR_MEANING: [RegExp, SoundMeaning][] = [
  [/điện thoại[^.,;]{0,12}rung|rung bần bật|rung rè/i, "vibrate"],
  [/gà (?:trống )?gáy/i, "rooster"],
  [/sột soạt|quờ quạng/i, "rustle"],
  [
    /thông báo|notification|tin nhắn mới|màn hình (?:điện thoại )?sáng/i,
    "notify",
  ],
  [/rời nhóm|đã rời|bị (?:kick|xoá khỏi)|tụt|giảm mạnh|lao dốc/i, "drop"],
  [
    /hacker|tin tặc|bị hack|mã độc|virus máy tính|lỗi hệ thống|màn hình (?:bị )?(?:lỗi|nhiễu|giật)|nhiễu sóng|chập chờn/i,
    "glitch",
  ],
  [/đếm ngược|hạn chót|deadline|hết giờ|đồng hồ cát|đồng hồ đếm/i, "clock"],
  [
    /khoanh (?:tròn|đỏ)|vòng tròn đỏ|gạch chân|mũi tên|đường nối|đánh dấu bằng bút|nét vẽ/i,
    "pencil",
  ],
  [/gõ phím|bàn phím|đánh máy|đang gõ|ô tìm kiếm/i, "typing"],
  [
    /đã xem|lượt xem|lịch sử giao dịch|chuyển khoản|dấu tích|tích xanh|checklist|danh sách tích/i,
    "tick",
  ],
  [
    /hồ sơ|tài liệu|tờ giấy|danh sách|báo cáo|tờ lịch|tấm thẻ|\bcard\b|lưu ý|trang giấy|biểu đồ|đồ thị/i,
    "paper",
  ],
  [
    /màn hình|giao diện|nút bấm|trang web|ứng dụng|\bapp\b|máy tính bảng|tablet|laptop|con trỏ/i,
    "tap",
  ],
  [/bóng đèn|ý tưởng|lóe sáng/i, "idea"],
  [/dấu (?:chấm )?hỏi|\?\?\?|bối rối/i, "confused"],
  [/mồ hôi|lo lắng/i, "nervous"],
  [/trái tim|tim đỏ|hoa hồng|bó hoa|nhẫn|đáng yêu/i, "warm"],
  [/tiền mặt|đồng xu|ví tiền|xấp tiền|cọc tiền/i, "money"],
  [/ổ khoá|két sắt/i, "lock"],
  [/chụp ảnh|máy ảnh/i, "shutter"],
  [/bình thí nghiệm|sủi bọt|giọt nước/i, "glass"],
  [/dấu chấm than|biển cảnh báo|cảnh báo/i, "thump"],
  [/quả địa cầu|trái đất|lốc xoáy|cơn gió|bay vụt/i, "whoosh"],
  [
    /emoji|biểu tượng cảm xúc|bong bóng (?:chat|bình luận|lời thoại)|mặt cười/i,
    "pop",
  ],
  [/quát|hét|đập bàn|ngã|nổ tung|sụp|đấm|tát/i, "impact"],
];

/** A reaction/punchline's comic accent from what the shot shows (when no AI picks one). */
export const REACTION_MEANING: [RegExp, SoundMeaning][] = [
  [/cười gượng|ngượng|im lặng|khó xử|đơ/i, "awkward"],
  [/sốc|sững|tái mặt|há hốc|choáng/i, "shock"],
  [/thất vọng|chán|thở dài|buồn/i, "fail"],
  [/bối rối|khó hiểu|ngớ/i, "confused"],
  [/mồ hôi|lo lắng|hoảng/i, "nervous"],
  [/tức|giận|bực/i, "angry"],
  [/câu chốt|chốt câu|nhún vai|nhìn thẳng|mặt/i, "gag"],
];
