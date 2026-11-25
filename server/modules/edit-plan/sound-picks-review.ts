import { COMEDY_GAP_MS, RISER_MIN_GAP_MS } from "./audio-levels.js";
import { SOUND_MEANINGS, type SoundMeaning } from "./sound-library.js";

/**
 * The look-back after sounds are chosen for the moments of a video: the sound skill's checklist (`sound.md` §1 ②, §3, §5, §8)
 * applied to what the AI picked — silence is better than a wrong sound, so what breaks a rule is dropped here and the edit
 * never has to guess:
 *  1. A small event never gets a big, ringing sound (impact, braam) — "icon nhỏ không bao giờ big".
 *  2. A braam once a video: the earliest stays.
 *  3. A meme (comedy) sound no closer than 8 s to the one before (3.5 s in a comedy video, where memes come first).
 *  4. A riser leading into a moment no closer than 20 s to the one before.
 * The edit's own thinning (density per minute, spacing of small sounds) stays as the last word.
 */

export interface PickedMoment {
  id: string;
  atSec: number;
  size: "small" | "medium" | "big";
  soundId: string | null;
  meaning: SoundMeaning;
  leadInId: string | null;
}

/** Meanings that ring big: only an event of weight earns them. */
const BIG_RINGING: ReadonlySet<SoundMeaning> = new Set<SoundMeaning>(["impact", "braam"]);

export interface SoundReview {
  /** Moments whose sound (or whose riser) was dropped, with why. */
  dropped: { id: string; what: "sound" | "leadIn"; why: string }[];
}

/** The picks with the ones that break a rule taken out (the moment keeps its place, in silence). Pure. */
export function reviewSoundPicks(moments: PickedMoment[], memeGapMs: number = COMEDY_GAP_MS): { moments: PickedMoment[]; review: SoundReview } {
  const out = moments.map((m) => ({ ...m }));
  const dropped: SoundReview["dropped"] = [];
  const silence = (m: PickedMoment, why: string) => {
    dropped.push({ id: m.id, what: "sound", why });
    m.soundId = null;
  };
  const byTime = [...out].sort((a, b) => a.atSec - b.atSec);

  // 1. Size against weight.
  for (const m of byTime) if (m.soundId && m.size === "small" && BIG_RINGING.has(m.meaning)) silence(m, `sự việc nhỏ không dùng âm lớn (${m.meaning})`);

  // 2–3. The braam once, the memes spaced.
  let braam = false;
  let lastComedy = -Infinity;
  for (const m of byTime) {
    if (!m.soundId) continue;
    if (m.meaning === "braam") {
      if (braam) silence(m, "braam chỉ một lần mỗi video");
      else braam = true;
      continue;
    }
    if (SOUND_MEANINGS[m.meaning]?.comedy) {
      if ((m.atSec - lastComedy) * 1000 < memeGapMs) silence(m, `âm meme cách nhau dưới ${memeGapMs / 1000} s`);
      else lastComedy = m.atSec;
    }
  }

  // 4. The risers.
  let lastRiser = -Infinity;
  for (const m of byTime) {
    if (!m.leadInId) continue;
    if ((m.atSec - lastRiser) * 1000 < RISER_MIN_GAP_MS) {
      dropped.push({ id: m.id, what: "leadIn", why: `riser dẫn vào cách nhau dưới ${RISER_MIN_GAP_MS / 1000} s` });
      m.leadInId = null;
    } else lastRiser = m.atSec;
  }
  return { moments: out, review: { dropped } };
}
