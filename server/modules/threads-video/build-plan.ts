import {
  THREADS_MEME,
  THREADS_TIMING,
  memeArea,
  type MemeArea,
  memeSlot,
  THREADS_VIDEO_HEIGHT,
  THREADS_VIDEO_WIDTH,
  cardHeightShare,
  cardPosition,
  partsOfCard,
  speakable,
  tailOf,
  timingFor,
  THREADS_FAST,
  THREADS_LAST_SOUND_MAX_SECONDS,
  memeGapOf,
  memesOneAtATime,
  type ThreadsEditStyle,
  type ThreadsVideoCard,
  type ThreadsVideoSettings,
} from "../../../shared/threads-video.js";

/**
 * When everything of a Threads video happens, from how long each part of each card takes to read. The rules are the
 * sample video's (skill `threads-video-editing`): cards are cut one after the other with a short breath of bare
 * backdrop between, a thread's card grows as its answers are read, and a meme pops up now and then on a card.
 */

/** The rhythm (see `THREADS_TIMING`): bare backdrop before the first card and between cards, the tail, the part gap. */
export const LEAD_SECONDS = THREADS_TIMING.lead;
export const CARD_GAP_SECONDS = THREADS_TIMING.gap;
export const CARD_TAIL_SECONDS = THREADS_TIMING.tail;
export const PART_GAP_SECONDS = THREADS_TIMING.partGap;
export const SILENT_PART_SECONDS = THREADS_TIMING.silentPart;
/** The closing screen. */
export const OUTRO_SECONDS = THREADS_TIMING.outro;
/** A meme stays on screen this long, and its width is this share of the picture. */
export const MEME_SECONDS = THREADS_MEME.seconds;
export const MEME_WIDTH_SHARE = THREADS_MEME.widthShare;
/** Where the top of a meme sits, as a share of the picture's height. */
export const MEME_TOP_SHARE = THREADS_MEME.topShare;

export { partsOfCard, speakable };

export interface PlanPart {
  text: string;
  /** What the voice reads, empty when the words are only pictures. */
  speech: string;
  start: number;
  seconds: number;
  /** The voice's file (wav); null for a silent part. */
  audio: string | null;
}

/** One picture of a card on screen from `start` to `end`: the card's picture cut at `cropHeight` pixels. */
/** A place of a card's picture to blur, in pixels of the picture. */
export interface PlanBlur {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PlanStage {
  image: string;
  /** The part of the picture shown: from `cropTop` (0 when absent) down to `cropHeight`, in pixels of the picture. */
  cropTop?: number;
  cropHeight: number;
  /** Pixel width of the card's picture. */
  imageWidth: number;
  /** What is blurred in it, in pixels of the shown part (from `cropTop`): the posters' names that show in it. */
  blurs: PlanBlur[];
  start: number;
  end: number;
  /** "fast": a box of its own under the card's top, this many pixels of the video lower (0 when absent). */
  offsetY?: number;
}

export interface PlanCard {
  card: ThreadsVideoCard;
  start: number;
  end: number;
  parts: PlanPart[];
  stages: PlanStage[];
  /** Where it sits: its top-left corner and its width, in pixels of the video. */
  box: { x: number; y: number; width: number };
}

/** A meme the video can use: a picture, or a short clip (played once from its start, with its sound when it has one). */
export interface MemeSource {
  path: string;
  video: boolean;
  /** A clip's own length in seconds. */
  clipSeconds?: number;
  /** A clip that carries sound. */
  audio?: boolean;
  /** A WebM clip (a Telegram video sticker): its see-through part needs the VP9 decoder. */
  webm?: boolean;
  /** Put on its card by the user: shown whatever the spacing between memes. */
  chosen?: boolean;
  /** A meme with no sound of its own (a picture, a silent clip) gets this sound effect of its feeling, at this volume. */
  sound?: { path: string; volume: number };
}

export interface PlanMeme {
  image: string;
  /** A clip, not a picture. */
  video: boolean;
  audio: boolean;
  webm: boolean;
  /** Where it may go, in pixels of the video (`memeArea`): it is fitted inside — centred, or to the right in a corner. */
  area: MemeArea;
  /** The sound effect played as it pops up (only when it has no sound of its own). */
  sound?: { path: string; volume: number };
  start: number;
  seconds: number;
}

/** A card's sound plays at least this long, and on this far into the next card before it has faded out. */
const SOUND_MIN_SECONDS = 1;
const SOUND_OVERLAP_SECONDS = 0.15;
/** The longest the last card's sound plays on (a longer one is cut there). */
const LAST_SOUND_MAX_SECONDS = THREADS_LAST_SOUND_MAX_SECONDS;

export interface PlanSound {
  path: string;
  start: number;
  volume: number;
  /** Longest it plays (it fades out by then): a card's sound stops as the next card comes, never over it. */
  seconds?: number;
}

export interface BuildPlan {
  cards: PlanCard[];
  memes: PlanMeme[];
  /** Short effects at a moment (a card's pop as it comes on, a softer one as a thread's next answer shows). */
  sounds: PlanSound[];
  /** Where the cards end; the closing screen (when there is one) follows. */
  mainEnd: number;
  duration: number;
  /** The post's author credited in the bottom-right corner ("@name", until the closing screen); absent = no badge. */
  author?: string;
  /** How it is cut: "fast" has no card fades, no dim backdrop, a louder music bed (skill threads-video-editing §8). */
  style: ThreadsEditStyle;
}

export interface PlanInput {
  cards: readonly ThreadsVideoCard[];
  cardWidthPercent: number;
  settings: Pick<
    ThreadsVideoSettings,
    | "outro"
    | "memeEverySeconds"
    | "blurNames"
    | "cardRadius"
    | "centerVertical"
    | "editStyle"
  >;
  /** The path of each card's picture, by file id. */
  imageOf: (fileId: string) => string;
  /** For each card, each part: the voice's file and its length in seconds (null file = nothing to read). */
  voice: (
    card: ThreadsVideoCard,
    part: number,
  ) => { audio: string | null; seconds: number };
  memes: readonly MemeSource[];
  /** The meme of each card picked by feeling (by card id); when given, only those cards get one. */
  memeFor?: ReadonlyMap<string, MemeSource>;
  /** A sound effect on a card's moment, played as its words end (the punchline lands, then the sound). */
  cardSounds?: ReadonlyMap<
    string,
    { path: string; volume: number; /** Its own length. */ seconds?: number }
  >;
  /** The pop of a card coming on (`volume`) and of a thread's next answer showing (`partVolume`); none when absent. */
  cardSound?: { path: string; volume: number; partVolume: number };
  /** The post's author to credit in a corner badge (only when the video's "authorBadge" is on). */
  author?: string;
}

export function planBuild(input: PlanInput): BuildPlan {
  const style: ThreadsEditStyle = input.settings.editStyle ?? "story";
  const fast = style === "fast";
  const timing = timingFor(style);
  const out: PlanCard[] = [];
  let cursor = timing.lead;
  for (const card of input.cards) {
    const texts = partsOfCard(card);
    const start = cursor;
    let t = start;
    const parts: PlanPart[] = texts.map((text, k) => {
      const v = input.voice(card, k);
      const seconds = v.audio ? v.seconds : timing.silentPart;
      if (k > 0) t += timing.partGap;
      const part = {
        text,
        speech: speakable(text),
        start: t,
        seconds,
        audio: v.audio,
      };
      t += seconds;
      return part;
    });
    const end = t + tailOf(card, style);
    cursor = end + timing.gap;

    // The card is one picture that is not cut in two: while a part is read it shows down to where that part ends.
    const cuts =
      parts.length > 1 && (card.partTops?.length ?? 0) >= parts.length - 1
        ? card.partTops!
        : [];
    const finalHeight = card.bodyHeight
      ? Math.min(card.height, card.bodyHeight)
      : card.height;
    // What to hide at a height of the picture: the posters' names.
    const blursAt = (height: number): PlanBlur[] =>
      (card.masks ?? [])
        .filter(
          (m) =>
            input.settings.blurNames && m.kind === "name" && m.y < height - 4,
        )
        .map((m) => ({
          x: m.x,
          y: m.y,
          width: m.width,
          height: Math.min(m.height, height - m.y),
        }));
    const stages: PlanStage[] =
      cuts.length === 0
        ? [
            {
              image: input.imageOf(card.fileId),
              cropHeight: finalHeight,
              imageWidth: card.width,
              blurs: blursAt(finalHeight),
              start,
              end,
            },
          ]
        : parts.map((part, k) => ({
            image: input.imageOf(card.fileId),
            cropHeight:
              k < parts.length - 1 ? Math.round(cuts[k]!) : finalHeight,
            imageWidth: card.width,
            blurs: blursAt(
              k < parts.length - 1 ? Math.round(cuts[k]!) : finalHeight,
            ),
            start: k === 0 ? start : part.start,
            end: k < parts.length - 1 ? parts[k + 1]!.start : end,
          }));

    const width = Math.round(
      (input.cardWidthPercent / 100) * THREADS_VIDEO_WIDTH,
    );
    const place = cardPosition(card, style);
    let top = Math.round(
      (input.settings.centerVertical
        ? // The whole card (as it is when fully shown) in the middle, so it does not jump as an answer is uncovered.
          Math.max(0, (1 - cardHeightShare(card, input.cardWidthPercent)) / 2)
        : place.y) * THREADS_VIDEO_HEIGHT,
    );
    // "fast": each part of a thread is a box of its own (the comment, each answer), stacked under one another with a
    // little room, the next one coming in when the voice reaches it (sample 2 cut and joined the answers it kept).
    if (fast && cuts.length > 0) {
      const scale = width / card.width;
      const bounds = parts.map((_, k) => ({
        from: k === 0 ? 0 : Math.round(cuts[k - 1]!),
        to: k < parts.length - 1 ? Math.round(cuts[k]!) : finalHeight,
      }));
      let offset = 0;
      const offsets = bounds.map((b) => {
        const at = offset;
        offset += Math.round((b.to - b.from) * scale) + THREADS_FAST.stackGapPx;
        return at;
      });
      const stackHeight = offset - THREADS_FAST.stackGapPx;
      // Taller than the frame allows: the stack moves up (never above the top margin).
      const lowest = Math.round(
        THREADS_FAST.stackBottom * THREADS_VIDEO_HEIGHT,
      );
      if (top + stackHeight > lowest)
        top = Math.max(
          Math.round(0.03 * THREADS_VIDEO_HEIGHT),
          lowest - stackHeight,
        );
      stages.splice(
        0,
        stages.length,
        ...bounds.map((b, k) => ({
          image: input.imageOf(card.fileId),
          cropTop: b.from,
          cropHeight: b.to,
          imageWidth: card.width,
          blurs: blursAt(b.to)
            .filter((m) => m.y >= b.from - 4)
            .map((m) => ({ ...m, y: Math.max(0, m.y - b.from) })),
          start: k === 0 ? start : parts[k]!.start,
          end,
          offsetY: offsets[k]!,
        })),
      );
    }
    out.push({
      card,
      start,
      end,
      parts,
      stages,
      box: {
        x: Math.round(place.x * THREADS_VIDEO_WIDTH - width / 2),
        y: top,
        width,
      },
    });
  }
  let mainEnd = out.length ? out[out.length - 1]!.end + 0.3 : timing.lead;

  // Memes: about one every `memeEverySeconds`, on a card long enough to show one, a little after the card comes in.
  const memes: PlanMeme[] = [];
  if (input.memes.length > 0 || input.memeFor) {
    let last = -Infinity;
    for (const [i, c] of out.entries()) {
      const picked = input.memeFor?.get(c.card.id);
      const next = picked ?? input.memes[memes.length % input.memes.length];
      if (!next) continue;
      const slot = memeSlot(
        c.start,
        c.end,
        next.video ? (next.clipSeconds ?? 0) : null,
        // "fast": right as the punchline (the card's last words) ends; the first card's while it is read.
        fast
          ? { wordsEnd: c.end - tailOf(c.card, style), first: i === 0 }
          : undefined,
      );
      if (!slot) continue;
      const at = slot.start;
      // Picked by feeling: the card that calls for it gets it (two never run into each other). Otherwise one every N seconds.
      if (input.memeFor) {
        if (!picked || (at - last < memeGapOf(style) && !picked.chosen))
          continue;
      } else if (
        at - last < input.settings.memeEverySeconds &&
        memes.length > 0
      )
        continue;
      const source = next;
      const seconds = slot.seconds;
      // Off the card (as tall as it gets), so it never covers the words being read.
      const full = c.stages[c.stages.length - 1]!;
      const cardHeight =
        (full.offsetY ?? 0) +
        ((full.cropHeight - (full.cropTop ?? 0)) / full.imageWidth) *
          c.box.width;
      const area = memeArea(
        c.box.y / THREADS_VIDEO_HEIGHT,
        (c.box.y + cardHeight) / THREADS_VIDEO_HEIGHT,
        style,
      );
      memes.push({
        area: {
          left: Math.round(area.left * THREADS_VIDEO_WIDTH),
          top: Math.round(area.top * THREADS_VIDEO_HEIGHT),
          width: Math.round(area.width * THREADS_VIDEO_WIDTH),
          height: Math.round(area.height * THREADS_VIDEO_HEIGHT),
          alignBottom: area.alignBottom,
          corner: area.corner,
        },
        image: source.path,
        video: source.video,
        audio: source.video && source.audio === true,
        webm: source.webm === true,
        sound: source.video && source.audio === true ? undefined : source.sound,
        start: at,
        seconds,
      });
      last = at;
    }
  }
  // Memes come in while their card is read and stay past the punchline: each is gone before the next comes in.
  memes.splice(0, memes.length, ...memesOneAtATime(memes));
  // "fast": the last punchline's meme runs past the last card's words; the video lasts until it is gone.
  for (const m of memes) mainEnd = Math.max(mainEnd, m.start + m.seconds);
  // The card sounds: each until the next card comes in (a 5–10 s sound ran over two or three cards: 30/11/2026). The
  // last card's sound is heard out (2/12/2026: "the video was cut before the last sound ended"), at most
  // `LAST_SOUND_MAX_SECONDS`, and the video lasts until it is.
  const cardSounds = out.flatMap((c, i) => {
    const sound = input.cardSounds?.get(c.card.id);
    if (!sound) return [];
    const start = Math.max(c.start, c.end - tailOf(c.card, style));
    const next = out[i + 1]?.start;
    const seconds =
      next !== undefined
        ? Math.max(SOUND_MIN_SECONDS, next + SOUND_OVERLAP_SECONDS - start)
        : Math.max(
            SOUND_MIN_SECONDS,
            mainEnd - start,
            Math.min(sound.seconds ?? 0, LAST_SOUND_MAX_SECONDS),
          );
    if (next === undefined) mainEnd = Math.max(mainEnd, start + seconds + 0.2);
    const { seconds: _, ...rest } = sound;
    return [{ ...rest, start, seconds }];
  });
  return {
    cards: out,
    memes,
    // A card pops on as it comes in, a thread's next answer more softly as it shows.
    sounds: [
      ...(input.cardSound
        ? out.flatMap((c) =>
            c.stages.map((stage, k) => ({
              path: input.cardSound!.path,
              start: stage.start,
              volume:
                k === 0 ? input.cardSound!.volume : input.cardSound!.partVolume,
            })),
          )
        : []),
      ...cardSounds,
    ],
    mainEnd,
    duration: mainEnd + (input.settings.outro ? OUTRO_SECONDS : 0),
    ...(input.author ? { author: input.author } : {}),
    style,
  };
}
