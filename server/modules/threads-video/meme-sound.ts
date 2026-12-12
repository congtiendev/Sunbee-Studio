import type { LibraryAsset } from "../../../shared/types.js";
import {
  SFX_PEAK_UNDER_VOICE_PEAK_DB,
  SFX_UNDER_VOICE_DB,
  sfxVolume,
  soundLevel,
} from "../edit-plan/audio-levels.js";
import {
  SOUND_MEANINGS,
  soundLibrary,
  type LibrarySound,
  type SoundMeaning,
} from "../edit-plan/sound-library.js";

/**
 * A meme with no sound of its own (a picture, a silent sticker) pops up on a sound effect of its feeling, the way the
 * sample video does: its feeling tags (from the library) name a meme meaning of Sunbee's system sounds — shock, confused,
 * fail, awkward, angry… — and one of those sounds is used, a different one each time where the library has several.
 */

/** Feeling tags of a meme → the meaning of its sound (first match). */
const TAG_MEANING: [RegExp, SoundMeaning][] = [
  [/^(soc|bat-ngo|giat-minh)$/, "shock"],
  [/^(tuc|noi-dien|buc|kho-chiu|cau|phat-dien|doa|het)$/, "angry"],
  [/^(so|lo-lang|hoang)$/, "nervous"],
  [/^(xau-ho|ngai|kho-xu|cuoi-guong|che-mat|len-nhin)$/, "awkward"],
  [
    /^(buon|tui-than|khoc|that-vong|hut-hang|guc-nga|bo-cuoc|chan|met|be-tac|cam-chiu)$/,
    "fail",
  ],
  [/^(ngo-ngac|thac-mac|khong-hieu|boi-roi|dung-hinh|can-loi)$/, "confused"],
  [/^(nghi-ngo|liec|phan-xet|khinh|coi-thuong|bat-qua-tang|chi-tay)$/, "alert"],
  [/^(danh|bi-danh|bat-nat|te|gat-di)$/, "bonk"],
  [/^(di-day|bo-di|chay-tron)$/, "gone"],
  [/^(ngau|tu-tin|hao-hung)$/, "amazed"],
];

/** The voice's peak the effect is levelled against (dBFS; the mix is evened out afterwards). */
const VOICE_PEAK_DB = -3;

export function meaningOfMeme(tags: readonly string[]): SoundMeaning {
  for (const [re, meaning] of TAG_MEANING)
    if (tags.some((t) => re.test(t))) return meaning;
  return "gag";
}

/** How far under the voice a card's pop sits, and an answer of a thread showing (dB, on top of `SFX_UNDER_VOICE_DB`). */
const CARD_POP_UNDER_DB = 3;
const PART_POP_UNDER_DB = 8;

/**
 * The sound of a card coming on (and, quieter, of a thread's next answer showing): one short soft pop for the whole
 * video, so it reads as the channel's own sound rather than a new effect each time. Null when the library has no pop.
 */
export async function cardPopSound(): Promise<{
  /** The system sound's id (the preview plays it by it). */
  id: string;
  path: string;
  volume: number;
  partVolume: number;
} | null> {
  const library = await soundLibrary().catch(() => [] as LibrarySound[]);
  const pops = library
    .filter((s) => s.meanings.includes("pop"))
    .sort((a, b) => a.activeMs - b.activeMs);
  const sound = pops[0];
  if (!sound) return null;
  const level = await soundLevel(sound.path, sound.startMs, sound.activeMs);
  const at = (underDb: number) =>
    level
      ? sfxVolume(
          level,
          VOICE_PEAK_DB,
          SFX_UNDER_VOICE_DB + underDb,
          SFX_PEAK_UNDER_VOICE_PEAK_DB + underDb,
        )
      : 0.3;
  return {
    id: sound.id,
    path: sound.path,
    volume: at(CARD_POP_UNDER_DB),
    partVolume: at(PART_POP_UNDER_DB),
  };
}

/** The meanings a situation in a funny video can call for (the meme accents, and a few plain ones). */
const SITUATION_MEANINGS: SoundMeaning[] = [
  "shock",
  "confused",
  "awkward",
  "fail",
  "bonk",
  "gag",
  "alert",
  "nervous",
  "silly",
  "amazed",
  "gone",
  "angry",
  "drop",
  "idea",
  "warm",
];

/** A sound the AI may put on a moment: its system sound id, its name and what it is for. */
export interface SituationSound {
  id: string;
  name: string;
  meaning: SoundMeaning;
  /** What the meaning is for, in Vietnamese (`SOUND_MEANINGS`). */
  use: string;
  /** How long the whole sound is (seconds). */
  seconds: number;
  /** A meme sound (`LibrarySound.meme`): the only kind a card with a meme takes; a card with none takes a plain one. */
  meme?: true;
}

/** The library's sounds for situations, each once, by the first situation meaning it has. */
export async function situationSounds(): Promise<SituationSound[]> {
  const library = await soundLibrary().catch(() => [] as LibrarySound[]);
  const out: SituationSound[] = [];
  for (const sound of library) {
    const meaning = SITUATION_MEANINGS.find((m) => sound.meanings.includes(m));
    if (meaning)
      out.push({
        id: sound.id,
        name: sound.name,
        meaning,
        use: sound.use ?? SOUND_MEANINGS[meaning].vi,
        seconds: Math.round(sound.durationMs / 100) / 10,
        ...(sound.meme ? { meme: true as const } : {}),
      });
  }
  return out;
}

/** A system sound levelled under the voice, by its id (null when the library has no such sound). */
export async function levelledSound(
  id: string,
): Promise<{ path: string; volume: number } | null> {
  const library = await soundLibrary().catch(() => [] as LibrarySound[]);
  const sound = library.find((s) => s.id === id);
  if (!sound) return null;
  const level = await soundLevel(sound.path, sound.startMs, sound.activeMs);
  return {
    path: sound.path,
    volume: level
      ? sfxVolume(
          level,
          VOICE_PEAK_DB,
          SFX_UNDER_VOICE_DB,
          SFX_PEAK_UNDER_VOICE_PEAK_DB,
        )
      : 0.5,
  };
}

export interface MemeSound {
  id: string;
  path: string;
  volume: number;
}

/**
 * A sound effect for each meme given (same order: the order they play): a sound of the meme's meaning not
 * used yet when there is one, else a funny accent ("gag"), else a soft pop.
 */
export async function soundsForMemes(
  memes: readonly LibraryAsset[],
): Promise<(MemeSound | null)[]> {
  const out: (MemeSound | null)[] = [];
  if (memes.length === 0) return out;
  const library = await soundLibrary().catch(() => [] as LibrarySound[]);
  const used = new Set<string>();
  // A meme sounds with a meme sound (2/12/2026, the user); a plain effect only when the library has no meme sound of it.
  const of = (meaning: SoundMeaning) => {
    const all = library.filter((s) => s.meanings.includes(meaning));
    const memeOnes = all.filter((s) => s.meme);
    return memeOnes.length > 0 ? memeOnes : all;
  };
  for (const meme of memes) {
    const fits = [meaningOfMeme(meme.tags), "gag", "pop"] as const;
    let sound: LibrarySound | undefined;
    for (const meaning of fits) {
      const all = of(meaning);
      sound = all.find((s) => !used.has(s.id)) ?? all[0];
      if (sound) break;
    }
    if (!sound) {
      out.push(null);
      continue;
    }
    used.add(sound.id);
    const level = await soundLevel(sound.path, sound.startMs, sound.activeMs);
    out.push({
      id: sound.id,
      path: sound.path,
      volume: level
        ? sfxVolume(
            level,
            VOICE_PEAK_DB,
            SFX_UNDER_VOICE_DB,
            SFX_PEAK_UNDER_VOICE_PEAK_DB,
          )
        : 0.5,
    });
  }
  return out;
}
