import type {
  AssetBox,
  RequiredAsset,
  SceneShot,
  ScriptScene,
} from "../../../../shared/types.js";
import {
  IDENTITY_TRANSFORM,
  type CapcutRef,
  type ClipTransform,
  type TextClip,
  type TimelineCanvas,
} from "../../../../shared/timeline.js";
import type { EditPlanDiagnostic } from "../../../../shared/edit-plan.js";
import type { ElementTag, ShotTag } from "../element-tags.js";
import {
  animateLayer,
  halfExtents,
  screenArea,
  type CameraKnot,
  type LayerIntro,
} from "../layout.js";
import { isHeadingText } from "../text-motion.js";
import {
  ARC_TILT,
  BACKDROP_AREA,
  DIM_MS,
  DIM_OPACITY,
  EXPRESSIVE,
  EXPRESSIVE_BALANCE_HH,
  EXPRESSIVE_HH,
  FLANK_HH,
  FLANK_HW,
  GRID_GAP,
  GRID_HH,
  GRID_HW,
  HERO_HH,
  HERO_HW,
  ITEM_GAP,
  MAX_MOVABLE_SPEAKER_HW,
  OTHERS_WORDS,
  RELATIONAL_PLACEMENT,
  SHORT_TITLE_WORDS,
  SIDE_X,
  SPRITE_PREFIX,
  TEXT_SYMBOL,
  TITLE_SAFE_TOP,
  drawnBoxOf,
  facingOf,
  straightSideOf,
  subjectWords,
  tailSide,
  SAFE_X,
  SUBTITLE_BAND_TOP,
  textWidth,
  type LaidLayer,
  type Media,
} from "../build-timeline.js";

/**
 * The content zone of a shot with its speaker on screen (plan "tối ưu quy trình", giai đoạn 3: the builder's stage I, moved
 * out of the shot loop unchanged): one tidy layout — the speaker on one side, the pictures in the free side as a hero, a
 * flank, a grid or an arc, headings above, stickers beside — instead of each thing where its own note put it. A shot
 * with no speaker only gets its free pictures kept apart. Runs after the house rules and the compose stage (E), before
 * the late passes (`resolve.ts`).
 */
export interface ContentZoneContext {
  aligned: Set<number>;
  badgeClips: Set<TextClip>;
  bases: ClipTransform[];
  besideStickers: Set<number>;
  canvas: TimelineCanvas;
  carried: boolean;
  crowd: Set<number>;
  cutouts: { asset: RequiredAsset; media: Media }[];
  diag: (
    d: Omit<EditPlanDiagnostic, "autoFixed"> & {
      autoFixed?: boolean | undefined;
    },
  ) => number;
  faceWidthOf: (font: CapcutRef | undefined) => number;
  fixedHere: (ruleId: string, message: string) => number;
  flag: (
    asset: RequiredAsset,
    key:
      | "enters"
      | "emerges"
      | "relational"
      | "depth"
      | "bubble"
      | "jitter"
      | "spins",
    fallback: () => boolean,
  ) => boolean;
  flush: Map<number, 1 | -1>;
  freshTexts: Set<TextClip>;
  held: boolean[];
  iconLike: (r: { asset: RequiredAsset; media: Media }) => boolean;
  iconLine: Map<number, number>;
  isCharacter: (asset: RequiredAsset) => boolean;
  isPhoto: (asset: RequiredAsset) => boolean;
  knots: CameraKnot[];
  listLines: Set<number>;
  main: number;
  personKnots: (base: ClipTransform, media: Media, id: string) => CameraKnot[];
  pinned: boolean[];
  pinnedLayer: (
    sceneIndex: number,
    shotOrder: number,
    asset: RequiredAsset,
  ) => boolean;
  plated: Set<number>;
  scene: ScriptScene;
  screenBox: (asset: RequiredAsset) => AssetBox | undefined;
  shot: SceneShot;
  shotBoxes: Map<string, AssetBox>;
  shotLayers: Map<string, LaidLayer>;
  shotTexts: Map<
    string,
    {
      clip: TextClip;
      base: ClipTransform;
      from: number;
      to: number;
      intro?: LayerIntro | undefined;
    }
  >;
  stickers: {
    media: Media;
    label: string;
    placement?: string | undefined;
    key: string;
  }[];
  tagOf: (asset: RequiredAsset) => ElementTag | undefined;
  tagging: {
    elements: Map<string, ElementTag>;
    shots: Map<string, ShotTag>;
    note: string;
    partial: boolean;
  };
  textWords: Map<TextClip, number[]>;
  texts: TextClip[];
}

export async function layContentZone(ctx: ContentZoneContext): Promise<void> {
  const {
    aligned,
    badgeClips,
    bases,
    besideStickers,
    canvas,
    carried,
    crowd,
    cutouts,
    diag,
    faceWidthOf,
    fixedHere,
    flag,
    flush,
    freshTexts,
    held,
    iconLike,
    iconLine,
    isCharacter,
    isPhoto,
    knots,
    listLines,
    main,
    personKnots,
    pinned,
    pinnedLayer,
    plated,
    scene,
    screenBox,
    shot,
    shotBoxes,
    shotLayers,
    shotTexts,
    stickers,
    tagOf,
    tagging,
    textWords,
    texts,
  } = ctx;
  // ---- the content zone: one tidy layout instead of each thing where its own note put it ----
  // Left alone: anything placed against something particular, a list, what the last shot
  // showed, a piece lined up on its subject, and big pictures that are the shot's backdrop.
  if (main >= 0 && isCharacter(cutouts[main]!.asset) && !carried) {
    const id = (suffix: string) => `s${scene.index}-${shot.order}-${suffix}`;
    /** Placed next to another picture of this shot (named in its placement by two of its words). */
    const nextToSibling = (i: number) => {
      const placement = (cutouts[i]!.asset.placement ?? "").toLocaleLowerCase(
        "vi",
      );
      return cutouts.some(({ asset, media }, j) => {
        if (j === i || media.text || isCharacter(asset)) return false;
        const words = subjectWords(
          asset.description.replace(SPRITE_PREFIX, ""),
        ).slice(0, 4);
        return words
          .slice(0, -1)
          .some((word, k) => placement.includes(`${word} ${words[k + 1]}`));
      });
    };
    const fixed = (i: number) =>
      // Laid out by Claude by the house rules (a box): placed exactly there, not laid out again here.
      Boolean(
        shotBoxes.get(cutouts[i]!.asset.id) ?? screenBox(cutouts[i]!.asset),
      ) ||
      isCharacter(cutouts[i]!.asset) ||
      // Shown in the shot before: words stay put; a picture joins this shot's layout (sizes even).
      (held[i] &&
        (Boolean(cutouts[i]!.media.text) || !iconLike(cutouts[i]!))) ||
      // (Words set "under" or "beside" another picture follow the house layout — that picture moved too.)
      (pinned[i] && !cutouts[i]!.media.text) ||
      listLines.has(i) ||
      iconLine.has(i) ||
      aligned.has(i) ||
      // (Words that would once have had a paper plate follow the house text layout: no plates now.)
      (plated.has(i) && !cutouts[i]!.media.text) ||
      isPhoto(cutouts[i]!.asset) ||
      [...shotLayers.keys()].some((key) =>
        key.startsWith(`${id(`c${i + 1}`)}b`),
      ) ||
      // Set against something particular — unless that's another picture of the shot
      // ("cạnh địa cầu"): then the two are one group, laid out together.
      (flag(cutouts[i]!.asset, "relational", () =>
        RELATIONAL_PLACEMENT.test(cutouts[i]!.asset.placement ?? ""),
      ) &&
        !nextToSibling(i) &&
        tagOf(cutouts[i]!.asset)?.role !== "symbol" &&
        !(tagOf(cutouts[i]!.asset) && iconLike(cutouts[i]!))) ||
      screenArea(bases[i]!, cutouts[i]!.media, canvas) > BACKDROP_AREA;
    const pictures: {
      layer: LaidLayer;
      about: string;
      tag?: ElementTag;
    }[] = [];
    const titles: {
      text: NonNullable<ReturnType<typeof shotTexts.get>>;
    }[] = [];
    cutouts.forEach((_, i) => {
      if (fixed(i)) return;
      const layer = shotLayers.get(id(`c${i + 1}`));
      const text = shotTexts.get(`c${i + 1}`);
      if (layer)
        pictures.push({
          layer,
          about: cutouts[i]!.asset.description,
          tag: tagOf(cutouts[i]!.asset),
        });
      else if (text) titles.push({ text });
    });
    for (const [key, layer] of shotLayers) {
      const k = /-k(\d+)$/.exec(key);
      const sticker = k ? stickers[Number(k[1]) - 1] : undefined;
      if (k && !besideStickers.has(Number(k[1]) - 1))
        pictures.push({
          layer,
          about: sticker?.label ?? "",
          tag: sticker ? tagging.elements.get(sticker.key) : undefined,
        });
    }
    for (const [key, text] of shotTexts)
      if (key.startsWith("t")) titles.push({ text });
    // ---- the layout, by the house rules (learned from the user's own fixes in CapCut) ----
    //  · no picture: the presenter centred, presenting, the words popping up;
    //  · one hero picture: the presenter on one side (the side that has them facing into the
    //    frame; else the right), the picture big in the other part, centred in its free area —
    //    or, beside a centred presenter, balanced by their expressive graphics on the other side;
    //  · two: the presenter centred, the two flanking them, same height;
    //  · three or more: symmetric — split either side of a centred presenter, or a grid over the
    //    free part beside one in a corner (a close bust, or one facing/pointing hard one way);
    //  · expressive graphics (bubbles, ?/!, faces) round the head: one centred above it, two either
    //    side, more on an arc;
    //  · a symbol that goes with a line of words (⚠ by "LƯU Ý") sits right after the words;
    //  · words: titles top-centre (over the content part in a split layout); one main block at a
    //    time — a heading carried on from the shot before becomes a small tilted badge by the
    //    head, a carried sentence goes;
    //  · pictures fill their free area (no big empty spaces) and never overlap.
    // A presenter cut at a side edge stays on it; one held by something else in the shot stays put.
    const speakerMedia = cutouts[main]!.media;
    const drawnCut =
      speakerMedia.cut?.left || speakerMedia.cut?.right
        ? 0
        : await straightSideOf(speakerMedia);
    const cutSide = speakerMedia.cut?.left
      ? -1
      : speakerMedia.cut?.right
        ? 1
        : drawnCut;
    const isExpressive = (p: (typeof pictures)[number]) =>
      p.tag
        ? p.tag.role === "expressive"
        : EXPRESSIVE.test(p.about) && !OTHERS_WORDS.test(p.about);
    const isSymbol = (p: (typeof pictures)[number]) =>
      p.tag ? p.tag.role === "symbol" : TEXT_SYMBOL.test(p.about);
    const firstOn = (l: LaidLayer) => l.clips[0]?.from ?? 0;
    // Only one symbol goes with the words; several are a set of pictures (laid out as heroes).
    const symbols =
      pictures.filter(isSymbol).length === 1 ? pictures.filter(isSymbol) : [];
    const expressive = pictures
      .filter((p) => !symbols.includes(p) && isExpressive(p))
      .map((p) => p.layer);
    const heroes = pictures
      .filter((p) => !symbols.includes(p) && !isExpressive(p))
      .map((p) => p.layer)
      .sort((a, b) => firstOn(a) - firstOn(b));
    // One sign and one short heading with nothing else to show (⚠ with "LƯU Ý"): the sign is the
    // picture — big, on the free side — and the heading sits just over the presenter's head.
    const wordsOf = (text: string) =>
      text.replace(/\s+/g, " ").trim().split(" ").length;
    const headingOverHead =
      symbols.length === 1 &&
      heroes.length === 0 &&
      expressive.length === 0 &&
      titles.length === 1 &&
      wordsOf(titles[0]!.text.clip.text) <= SHORT_TITLE_WORDS;
    if (headingOverHead) {
      heroes.push(symbols.splice(0)[0]!.layer);
      fixedHere(
        "LAY_SIGN_HERO",
        "Ký hiệu đi một mình với tiêu đề ngắn: ký hiệu to ở phía trống, tiêu đề trên đầu người dẫn.",
      );
    }
    // A presenter filling one side (a close-up at an edge) with no picture beside them: their
    // thought/feeling graphics fill the free side instead of sitting small by the head.
    // (Otherwise — even beside a presenter at a side — they arc round the head.)
    if (
      heroes.length === 0 &&
      expressive.length > 0 &&
      tagOf(cutouts[main]!.asset)?.framing === "closeup"
    ) {
      heroes.push(...expressive.splice(0));
    }
    const otherFixed = cutouts.some(
      (c, i) =>
        i !== main && !c.media.text && !isCharacter(c.asset) && fixed(i),
    );
    /** Where each picture is really drawn inside its file: sizes and centres go by the drawing, not the file. */
    const drawnOf = new Map<
      LaidLayer,
      { left: number; right: number; top: number; bottom: number }
    >();
    for (const p of pictures)
      drawnOf.set(p.layer, await drawnBoxOf(p.layer.media));
    const tails = new Map<LaidLayer, -1 | 0 | 1>();
    for (const layer of expressive)
      tails.set(
        layer,
        await tailSide(
          layer.media.paths[0]!,
          layer.media.width,
          layer.media.height,
        ),
      );
    // Beside a centred presenter, the expressive side is the one their tail points from:
    // a tail pointing left sits right of the presenter (and the hero picture takes the left).
    const firstTail =
      expressive.map((l) => tails.get(l) ?? 0).find((t) => t !== 0) ?? 0;
    const expressiveSide: -1 | 1 = firstTail > 0 ? -1 : firstTail < 0 ? 1 : -1;
    const tagged = tagOf(cutouts[main]!.asset)?.facing;
    const facing = tagged
      ? tagged === "left"
        ? -1
        : tagged === "right"
          ? 1
          : 0
      : await facingOf(speakerMedia);
    const e0 = halfExtents(bases[main]!, speakerMedia, canvas);
    const closeBust = speakerMedia.cutBottom === true && e0.hw > 0.28;
    const awaySide = (facing === 0 ? 1 : -facing) as -1 | 1;
    const wanted: -1 | 0 | 1 =
      heroes.length === 0 || heroes.length === 2
        ? 0
        : heroes.length === 1
          ? expressive.length > 0 && facing === 0
            ? 0
            : awaySide
          : closeBust || facing !== 0
            ? awaySide
            : 0;
    // (A big close presenter moves only to the middle — beside things there's no room for them.)
    // Cut straight down one side (drawn in the picture): on that edge of the frame, the cut on it.
    const drawn = await drawnBoxOf(speakerMedia);
    const cutToEdge =
      drawnCut !== 0 &&
      !otherFixed &&
      !crowd.has(main) &&
      !pinnedLayer(scene.index, shot.order, cutouts[main]!.asset);
    if (
      cutToEdge ||
      (!pinned[main] &&
        cutSide === 0 &&
        !otherFixed &&
        !crowd.has(main) &&
        (wanted === 0 || e0.hw <= MAX_MOVABLE_SPEAKER_HW))
    ) {
      // Flush: the drawn cut (not the picture's transparent margin) on the frame's edge.
      const x = cutToEdge
        ? drawnCut > 0
          ? 1.005 - (2 * drawn.right - 1) * e0.hw
          : -1.005 - (2 * drawn.left - 1) * e0.hw
        : wanted === 0
          ? 0
          : wanted *
            (closeBust && heroes.length >= 3
              ? 0.97 - e0.hw
              : Math.min(SIDE_X, SAFE_X - e0.hw));
      if (Math.abs(x - bases[main]!.x) > 0.01) {
        const key = id(`c${main + 1}`);
        for (const [layerId, layer] of shotLayers) {
          if (layerId !== key && !layerId.startsWith(`${key}b`)) continue;
          const base = { ...layer.base, x };
          layer.base = base;
          const breathing = personKnots(base, layer.media, layerId);
          for (const { clip, from, to, first } of layer.clips) {
            const moved = animateLayer(
              breathing,
              base,
              from,
              to,
              first && !layer.capcutIntro ? layer.intro : undefined,
            );
            clip.transform = moved.transform;
            if (moved.keyframes) clip.keyframes = moved.keyframes;
            else delete clip.keyframes;
          }
        }
        bases[main] = { ...bases[main]!, x };
      }
      if (cutToEdge) flush.set(main, drawnCut > 0 ? 1 : -1);
      fixedHere(
        "LAY_PRESENTER",
        cutToEdge
          ? `Người dẫn bị cắt dọc: áp sát mép ${drawnCut > 0 ? "phải" : "trái"}.`
          : wanted === 0
            ? `Người dẫn ở giữa (${heroes.length} hình chính).`
            : `Người dẫn ${wanted > 0 ? "bên phải" : "bên trái"}${facing ? " (quay mặt/chỉ vào khung)" : ""}, ${heroes.length} hình chính bên kia.`,
      );
    }
    const sp = halfExtents(bases[main]!, speakerMedia, canvas);
    const sx = bases[main]!.x;
    const where = Math.abs(sx) < 0.12 ? 0 : Math.sign(sx);
    const leftZone = {
      from: -SAFE_X,
      to: Math.min(0, sx) - (where >= 0 ? sp.hw : 0) - ITEM_GAP,
    };
    const rightZone = {
      from: Math.max(0, sx) + (where <= 0 ? sp.hw : 0) + ITEM_GAP,
      to: SAFE_X,
    };
    if (where > 0) leftZone.to = sx - sp.hw - ITEM_GAP;
    if (where < 0) rightZone.from = sx + sp.hw + ITEM_GAP;
    /** Beside a presenter at one side: the rest of the frame. */
    const contentZone = where > 0 ? leftZone : where < 0 ? rightZone : null;

    const move = (layer: LaidLayer, base: ClipTransform) => {
      layer.base = base;
      for (const { clip, from, to, first } of layer.clips) {
        const moved = animateLayer(
          knots,
          base,
          from,
          to,
          first && !layer.capcutIntro ? layer.intro : undefined,
        );
        clip.transform = moved.transform;
        if (moved.keyframes) clip.keyframes = moved.keyframes;
        else delete clip.keyframes;
      }
    };
    type Words = NonNullable<ReturnType<typeof shotTexts.get>>;
    const moveText = (text: Words, base: ClipTransform) => {
      text.base = base;
      const moved = animateLayer(knots, base, text.from, text.to, text.intro);
      text.clip.transform = moved.transform;
      if (moved.keyframes) text.clip.keyframes = moved.keyframes;
      else delete text.clip.keyframes;
    };
    const textHw = (clip: TextClip, scale = 1) =>
      Math.min(
        clip.maxWidth,
        (Math.max(
          ...clip.text
            .split(/\r?\n/)
            .map((line) => textWidth(line) * faceWidthOf(clip.style.font)),
        ) *
          clip.style.size *
          canvas.height) /
          canvas.width,
      ) * scale;
    const textHh = (clip: TextClip, scale = 1) =>
      clip.text.split(/\r?\n/).length * clip.style.size * 1.1 * scale;

    // ---- words: one main block; titles top-centre ----
    const badges: Words[] = [];
    const freshWords =
      titles.length > 0 ||
      cutouts.some(
        ({ media }, i) => media.text && !held[i] && shotTexts.has(`c${i + 1}`),
      );
    if (freshWords) {
      cutouts.forEach(({ asset, media }, i) => {
        if (!media.text || !held[i]) return;
        const entry = shotTexts.get(`c${i + 1}`);
        if (!entry) return;
        // (A heading as the script wrote it — every word on screen is in capitals now.)
        if (isHeadingText(asset.text?.trim() || entry.clip.text)) {
          badges.push(entry);
          return;
        }
        const at = texts.indexOf(entry.clip);
        if (at >= 0) texts.splice(at, 1);
        shotTexts.delete(`c${i + 1}`);
        freshTexts.delete(entry.clip);
        textWords.delete(entry.clip);
        fixedHere(
          "TXT_ONE_BLOCK",
          `Bỏ chữ cũ còn sót khi có chữ mới: "${entry.clip.text.slice(0, 40)}"`,
        );
      });
    }
    const titleX =
      contentZone && heroes.length > 0
        ? (contentZone.from + contentZone.to) / 2
        : 0;
    let wordsBottom = TITLE_SAFE_TOP;
    titles.forEach(({ text }) => {
      const hw = textHw(text.clip);
      const hh = textHh(text.clip);
      const short =
        text.clip.text.replace(/s+/g, " ").trim().split(" ").length <=
        SHORT_TITLE_WORDS;
      const x = Math.max(-0.96 + hw, Math.min(0.96 - hw, short ? 0 : titleX));
      moveText(text, { ...text.base, x, y: wordsBottom + hh, rotation: 0 });
      wordsBottom += 2 * hh + 0.04;
    });
    // A symbol that goes with the words: right after the first title, text-sized; the pair centred.
    const unitOf = (layer: LaidLayer) =>
      halfExtents({ ...IDENTITY_TRANSFORM, scale: 1 }, layer.media, canvas);
    /**
     * A picture fitted in a cell by what's drawn (two icons in files with different transparent
     * margins come out the same size): its drawn half-size, and (ofx, ofy) where the drawing's
     * middle sits from the file's middle at scale 1 — a placed box is the drawing's.
     */
    const fitCell = (layer: LaidLayer, hwMax: number, hhMax: number) => {
      const unit = unitOf(layer);
      const d = drawnOf.get(layer) ?? {
        left: 0,
        right: 1,
        top: 0,
        bottom: 1,
      };
      const vw = Math.max(0.01, unit.hw * (d.right - d.left));
      const vh = Math.max(0.01, unit.hh * (d.bottom - d.top));
      const scale = Math.max(0.01, Math.min(hhMax / vh, hwMax / vw));
      return {
        scale,
        hw: vw * scale,
        hh: vh * scale,
        ofx: unit.hw * (d.left + d.right - 1),
        ofy: unit.hh * (d.top + d.bottom - 1),
      };
    };
    type Fit = ReturnType<typeof fitCell>;
    /** Several pictures made one size to the eye: the same drawn area (a wide handshake isn't bigger than a square pillow). */
    const evenOut = (fits: Fit[]): Fit[] => {
      const size = Math.min(...fits.map((fit) => Math.sqrt(fit.hw * fit.hh)));
      return fits.map((fit) => {
        const r = size / Math.sqrt(fit.hw * fit.hh);
        return {
          ...fit,
          scale: fit.scale * r,
          hw: fit.hw * r,
          hh: fit.hh * r,
        };
      });
    };
    /** A layer's base putting its drawing's middle at (x, y). */
    const drawnAt = (
      layer: LaidLayer,
      x: number,
      y: number,
      scale: number,
      rotation: number,
      ofx = 0,
      ofy = 0,
    ): ClipTransform => ({
      ...layer.base,
      x: x - ofx * scale,
      y: y - ofy * scale,
      scale,
      rotation,
    });
    const lead = titles[0]?.text;
    for (const symbol of symbols) {
      if (!lead) {
        expressive.push(symbol.layer);
        continue;
      }
      const hw = textHw(lead.clip);
      const fit = fitCell(symbol.layer, 0.12, lead.clip.style.size * 0.9);
      const shift = fit.hw + 0.0125;
      moveText(lead, { ...lead.base, x: lead.base.x - shift });
      move(
        symbol.layer,
        drawnAt(
          symbol.layer,
          lead.base.x + hw + 0.025 + fit.hw,
          lead.base.y,
          fit.scale,
          0,
          fit.ofx,
          fit.ofy,
        ),
      );
      fixedHere(
        "LAY_SYMBOL_INLINE",
        `Ký hiệu đi liền chữ: ${symbol.about.slice(0, 40)}`,
      );
    }
    // A heading carried on from the shot before: a small tilted badge just above the head.
    const headTop = bases[main]!.y - sp.hh + 2 * drawn.top * sp.hh;
    if (headingOverHead) {
      const words = titles[0]!.text;
      const hw = textHw(words.clip);
      const hh = textHh(words.clip);
      moveText(words, {
        ...words.base,
        x: Math.max(-0.94 + hw, Math.min(0.94 - hw, sx)),
        y: Math.max(TITLE_SAFE_TOP + hh, headTop - hh - 0.02),
        rotation: 0,
      });
      // The top is free again for the picture.
      wordsBottom = TITLE_SAFE_TOP;
    }
    const wordBoxes = () =>
      [...shotTexts.values()]
        .filter((t) => !badges.includes(t))
        .map((t) => ({
          x: t.base.x,
          y: t.base.y,
          hw: textHw(t.clip, t.base.scale || 1),
          hh: textHh(t.clip, t.base.scale || 1),
        }));
    badges.forEach((badge, k) => {
      // (0.75 drew a 0.2 × 0.06 label that could not be read at phone size — V4 s15/1, V30; a repeated heading is
      // still a heading: full size, a gentler tilt.)
      const scale = 1;
      const hw = textHw(badge.clip, scale);
      const hh = textHh(badge.clip, scale);
      const taken = wordBoxes();
      const clear = (x: number, y: number) =>
        taken.every(
          (o) =>
            Math.abs(x - o.x) >= hw + o.hw + 0.03 ||
            Math.abs(y - o.y) >= hh + o.hh + 0.03,
        );
      const inward = where > 0 ? -1 : 1;
      // Close over the head (a hair's gap), sliding aside before rising.
      const spots = [0, 0.12, 0.24, -0.12, 0.36].flatMap((dx) =>
        [0, 0.04, -0.06, -0.12].map((dy) => ({
          x: Math.max(-0.94 + hw, Math.min(0.94 - hw, sx + inward * dx)),
          y: Math.max(
            TITLE_SAFE_TOP + hh,
            headTop - hh - 0.012 - k * 2.2 * hh + dy,
          ),
        })),
      );
      const spot = spots.find((p) => clear(p.x, p.y)) ?? spots[0]!;
      moveText(badge, {
        ...badge.base,
        x: spot.x,
        y: spot.y,
        scale,
        rotation: k % 2 ? -8 : 8,
      });
      badgeClips.add(badge.clip);
      fixedHere(
        "TXT_HEADING_BADGE",
        `Tiêu đề lặp lại thành nhãn nghiêng cạnh đầu: "${badge.clip.text}"`,
      );
    });

    // ---- what's taken: the presenter, what's held in place, every line of words ----
    type Box = { x: number; y: number; hw: number; hh: number };
    const blocked: Box[] = [
      { x: sx, y: bases[main]!.y, hw: sp.hw * 0.85, hh: sp.hh },
    ];
    cutouts.forEach(({ media }, i) => {
      if (i === main || media.text || !fixed(i)) return;
      const e = halfExtents(bases[i]!, media, canvas);
      blocked.push({ x: bases[i]!.x, y: bases[i]!.y, hw: e.hw, hh: e.hh });
    });
    for (const text of shotTexts.values()) {
      const scale = text.base.scale || 1;
      blocked.push({
        x: text.base.x,
        y: text.base.y,
        hw: textHw(text.clip, scale),
        hh: textHh(text.clip, scale),
      });
    }
    for (const symbol of symbols)
      if (lead)
        blocked.push({
          x: symbol.layer.base.x,
          y: symbol.layer.base.y,
          ...unitOf(symbol.layer),
          hw: unitOf(symbol.layer).hw * symbol.layer.base.scale,
          hh: unitOf(symbol.layer).hh * symbol.layer.base.scale,
        });
    // Clear by at least 3% of the frame (never against a head, a hand or the words).
    const hits = (b: Box) =>
      blocked.some(
        (o) =>
          Math.abs(b.x - o.x) < b.hw + o.hw + ITEM_GAP &&
          Math.abs(b.y - o.y) < b.hh + o.hh + ITEM_GAP,
      );
    /** Places a group, sliding it within the safe area (then a little smaller) until it touches nothing. */
    const placeGroup = (
      boxes: (Box & {
        layer: LaidLayer;
        scale: number;
        rotation: number;
        ofx?: number;
        ofy?: number;
      })[],
      label: string,
    ): boolean => {
      if (boxes.length === 0) return true;
      const cx = boxes.reduce((sum, b) => sum + b.x, 0) / boxes.length;
      const cy = boxes.reduce((sum, b) => sum + b.y, 0) / boxes.length;
      for (const k of [1, 0.9, 0.8, 0.7, 0.6, 0.5]) {
        for (const dy of [0, 0.06, -0.06, 0.12, -0.12, 0.2]) {
          for (const dx of [0, 0.08, -0.08, 0.16, -0.16]) {
            const moved = boxes.map((b) => ({
              ...b,
              x: cx + (b.x - cx) * k + dx,
              y: cy + (b.y - cy) * k + dy,
              hw: b.hw * k,
              hh: b.hh * k,
              scale: b.scale * k,
            }));
            const inside = moved.every(
              (b) =>
                b.y - b.hh >= TITLE_SAFE_TOP &&
                b.y + b.hh <= SUBTITLE_BAND_TOP &&
                Math.abs(b.x) + b.hw <= 0.96,
            );
            if (inside && !moved.some(hits)) {
              for (const b of moved) {
                blocked.push(b);
                move(
                  b.layer,
                  drawnAt(b.layer, b.x, b.y, b.scale, b.rotation, b.ofx, b.ofy),
                );
              }
              if (k < 1 || dx !== 0 || dy !== 0) {
                diag({
                  ruleId: "LAY_GROUP_REFIT",
                  severity: "info",
                  sceneIndex: scene.index,
                  shotOrder: shot.order,
                  message: `${label}: dời${k < 1 ? `, thu còn ${Math.round(k * 100)}%` : ""} để không chồng lấn.`,
                  owner: "builder",
                  autoFixed: true,
                });
              }
              return true;
            }
          }
        }
      }
      for (const b of boxes) {
        blocked.push(b);
        move(
          b.layer,
          drawnAt(b.layer, b.x, b.y, b.scale, b.rotation, b.ofx, b.ofy),
        );
      }
      diag({
        ruleId: "GEO_CRITICAL_OCCLUDED",
        severity: "warning",
        sceneIndex: scene.index,
        shotOrder: shot.order,
        message: `${label}: không tìm được chỗ trống hoàn toàn — kiểm tra chồng lấn.`,
        owner: "builder",
      });
      return false;
    };

    // ---- hero pictures: big, filling their free area, symmetric ----
    const yTop = wordsBottom + 0.02;
    const yBot = SUBTITLE_BAND_TOP - 0.02;
    const yMid = (yTop + yBot) / 2;
    const band = Math.max(0.12, (yBot - yTop) / 2);
    const centre = (z: { from: number; to: number }) => (z.from + z.to) / 2;
    const widthOf = (z: { from: number; to: number }) =>
      Math.max(0.1, z.to - z.from);
    type Placed = Box & {
      layer: LaidLayer;
      scale: number;
      rotation: number;
      ofx?: number;
      ofy?: number;
    };
    const at = (layer: LaidLayer, x: number, y: number, fit: Fit): Placed => ({
      layer,
      x,
      y,
      ...fit,
      rotation: 0,
    });
    if (heroes.length === 1) {
      const zone =
        contentZone ??
        (expressive.length > 0 && expressiveSide > 0 ? leftZone : rightZone);
      const big = contentZone !== null;
      const fit = fitCell(
        heroes[0]!,
        Math.min(big ? HERO_HW : FLANK_HW, widthOf(zone) / 2 - 0.02),
        Math.min(big ? HERO_HH : FLANK_HH, band),
      );
      placeGroup([at(heroes[0]!, centre(zone), yMid, fit)], "Hình chính");
    } else if (heroes.length === 2) {
      const zones = contentZone
        ? [
            {
              from: contentZone.from,
              to: centre(contentZone) - ITEM_GAP / 2,
            },
            {
              from: centre(contentZone) + ITEM_GAP / 2,
              to: contentZone.to,
            },
          ]
        : [leftZone, rightZone];
      // Same height both sides.
      const fits = heroes.map((h, k) =>
        fitCell(
          h,
          Math.min(FLANK_HW, widthOf(zones[k]!) / 2 - 0.02),
          Math.min(FLANK_HH, band),
        ),
      );
      const even = evenOut(fits);
      placeGroup(
        heroes.map((h, k) => at(h, centre(zones[k]!), yMid, even[k]!)),
        "Hai hình đối xứng",
      );
    } else if (heroes.length >= 3) {
      let group: Placed[];
      if (contentZone) {
        const cols = heroes.length <= 4 ? 2 : 3;
        const rows = Math.ceil(heroes.length / cols);
        const cw = widthOf(contentZone) / cols;
        const ch = (yBot - yTop) / rows;
        // One size for all (the same height), a real gap between them, the grid as tight as its
        // pictures and centred in the free part; a short last row centred under the others.
        const fits = heroes.map((h) =>
          fitCell(
            h,
            Math.min(GRID_HW, cw / 2 - GRID_GAP / 2),
            Math.min(GRID_HH, ch / 2 - GRID_GAP / 2),
          ),
        );
        const even = evenOut(fits);
        const cellW = Math.max(...even.map((fit) => fit.hw)) * 2 + GRID_GAP;
        const cellH = Math.max(...even.map((fit) => fit.hh)) * 2 + GRID_GAP;
        group = heroes.map((h, n) => {
          const row = Math.floor(n / cols);
          const inRow = Math.min(cols, heroes.length - row * cols);
          return at(
            h,
            centre(contentZone) + ((n % cols) - (inRow - 1) / 2) * cellW,
            yMid + (row - (rows - 1) / 2) * cellH,
            even[n]!,
          );
        });
      } else {
        const leftCount = Math.ceil(heroes.length / 2);
        // One size to the eye for all of them, either side.
        const even = evenOut(
          heroes.map((h, n) => {
            const zone = n < leftCount ? leftZone : rightZone;
            const count = n < leftCount ? leftCount : heroes.length - leftCount;
            return fitCell(
              h,
              Math.min(GRID_HW, widthOf(zone) / 2 - GRID_GAP / 2),
              Math.min(GRID_HH, (yBot - yTop) / count / 2 - GRID_GAP / 2),
            );
          }),
        );
        const sameHh = Math.max(...even.map((fit) => fit.hh));
        group = heroes.map((h, n) => {
          const onLeft = n < leftCount;
          const count = onLeft ? leftCount : heroes.length - leftCount;
          const row = onLeft ? n : n - leftCount;
          const zone = onLeft ? leftZone : rightZone;
          const ch = (yBot - yTop) / count;
          const cellH = sameHh * 2 + GRID_GAP;
          return at(
            h,
            centre(zone),
            yMid + (row - (count - 1) / 2) * Math.min(ch, cellH),
            even[n]!,
          );
        });
      }
      placeGroup(group, "Nhóm hình đối xứng");
      // Said one after another: the one being said stands out, those before step back (dim).
      heroes.forEach((layer, n) => {
        const next = heroes[n + 1]?.clips[0]?.from;
        if (next === undefined) return;
        for (const c of layer.clips) {
          if (c.to <= next) continue;
          const rel = Math.max(0, next - c.from);
          const kept = (c.clip.keyframes ?? []).filter(
            (k) => k.opacity === undefined || k.atMs < rel,
          );
          const hasStart = kept.some((k) => k.opacity !== undefined);
          c.clip.keyframes = [
            ...kept,
            ...(hasStart
              ? []
              : [{ atMs: 0, opacity: c.clip.transform.opacity }]),
            ...(rel > 0 ? [{ atMs: rel, opacity: 1 }] : []),
            {
              atMs: Math.min(c.to - c.from, rel + DIM_MS),
              opacity: DIM_OPACITY,
            },
          ].sort((a, b) => a.atMs - b.atMs);
        }
      });
    }

    // ---- expressive graphics round the head ----
    if (expressive.length > 0) {
      const head = { x: sx, y: headTop + Math.min(0.18, sp.hh * 0.3) };
      // Beside a centred presenter with one hero picture: they balance it on the other side.
      const balancing = heroes.length === 1 && where === 0;
      // Beside a presenter at one side: round the head on its inner side — except a bubble whose
      // tail points out of the frame, which goes on the head's outer side so its tail points at it
      // (never mirrored: that would turn its ? or ! backwards).
      const slots = new Map<
        LaidLayer,
        { k: number; m: number; outer: boolean }
      >();
      {
        const outer = expressive.filter(
          (l) => where !== 0 && (tails.get(l) ?? 0) === -where,
        );
        const inner = expressive.filter((l) => !outer.includes(l));
        outer.forEach((l, k) =>
          slots.set(l, { k, m: outer.length, outer: true }),
        );
        inner.forEach((l, k) =>
          slots.set(l, { k, m: inner.length, outer: false }),
        );
      }
      const spots = (
        fit: { hw: number; hh: number },
        n: number,
        count: number,
        layer: LaidLayer,
      ): Box[] => {
        // One alone: right on top of the head, close.
        if (count === 1 && !balancing)
          return [
            {
              x: head.x,
              y: headTop - fit.hh - 0.01,
              hw: fit.hw,
              hh: fit.hh,
            },
          ];
        if (balancing) {
          const ch = (yBot - yTop) / count;
          return [
            {
              x: centre(expressiveSide > 0 ? rightZone : leftZone),
              y: count === 1 ? head.y : yTop + (n + 0.5) * ch,
              hw: fit.hw,
              hh: fit.hh,
            },
          ];
        }
        if (where !== 0) {
          // Towards the middle of the frame: above the head, then round its inner side.
          const slot = slots.get(layer)!;
          const deg = slot.outer
            ? 90 - where * (35 + 25 * slot.k)
            : 90 +
              where * (slot.m === 1 ? 25 : 10 + (75 * slot.k) / (slot.m - 1));
          const a = (deg * Math.PI) / 180;
          return [
            {
              x: head.x + (sp.hw * 0.45 + fit.hw) * Math.cos(a),
              y: head.y - (0.2 + fit.hh) * Math.sin(a),
              hw: fit.hw,
              hh: fit.hh,
            },
          ];
        }
        if (count === 2) {
          const d = n === 0 ? -1 : 1;
          return [
            {
              x: head.x + d * (sp.hw * 0.7 + fit.hw + 0.02),
              y: head.y - 0.06,
              hw: fit.hw,
              hh: fit.hh,
            },
          ];
        }
        const deg = 150 - (120 * n) / (count - 1);
        const a = (deg * Math.PI) / 180;
        return [
          {
            x: head.x + (sp.hw * 0.5 + fit.hw + 0.04) * Math.cos(a),
            y: head.y - (0.2 + fit.hh) * Math.sin(a),
            hw: fit.hw,
            hh: fit.hh,
          },
        ];
      };
      // What they keep off: the head itself (not the presenter's whole box) and everything else taken.
      const headH = Math.min(0.34, (bases[main]!.y + sp.hh - headTop) * 0.32);
      const headBox: Box = {
        x: sx,
        y: headTop + headH / 2,
        hw: Math.min(sp.hw * 0.5, 0.18),
        hh: headH / 2,
      };
      const around = [headBox, ...blocked.slice(1)];
      // (Right on the head is the point: no margin from it, a little from everything else.)
      const hitsAround = (b: Box) =>
        around.some((o) => {
          const gap = o === headBox ? 0 : 0.02;
          return (
            Math.abs(b.x - o.x) < b.hw + o.hw + gap &&
            Math.abs(b.y - o.y) < b.hh + o.hh + gap
          );
        });
      const clampBox = (b: Box): Box => ({
        ...b,
        x: Math.max(-0.94 + b.hw, Math.min(0.94 - b.hw, b.x)),
        y: Math.max(
          TITLE_SAFE_TOP + b.hh,
          Math.min(SUBTITLE_BAND_TOP - b.hh, b.y),
        ),
      });
      expressive.forEach((layer, n) => {
        const fit = balancing
          ? fitCell(
              layer,
              Math.min(
                0.26,
                widthOf(expressiveSide > 0 ? rightZone : leftZone) / 2 - 0.02,
              ),
              EXPRESSIVE_BALANCE_HH,
            )
          : fitCell(layer, 0.14, EXPRESSIVE_HH);
        let box = clampBox(spots(fit, n, expressive.length, layer)[0]!);
        // Its tail points at the head: a bubble on the wrong side of the head goes to the other side.
        const tail = tails.get(layer) ?? 0;
        if (
          tail !== 0 &&
          Math.abs(box.x - head.x) > 0.02 &&
          Math.sign(head.x - box.x) !== tail
        ) {
          const mirrored = clampBox({ ...box, x: 2 * head.x - box.x });
          if (!hitsAround(mirrored)) box = mirrored;
        }
        // Taken (a title above the head, a picture): round the head on an arc — on the side its tail
        // points at the head from (higher up rather than the wrong side) — then a little smaller, until
        // free. It's never dropped: what the presenter feels is the point.
        const tailOk = (b: Box) =>
          tail === 0 ||
          Math.abs(b.x - head.x) <= 0.02 ||
          Math.sign(head.x - b.x) === tail;
        let scale = fit.scale;
        if (hitsAround(box)) {
          let found = false;
          // Smaller where it is first (its bottom kept: one over the head stays right on it)…
          for (const k of [0.85, 0.7]) {
            const inPlace = clampBox({
              x: box.x,
              y: box.y + box.hh - fit.hh * k,
              hw: fit.hw * k,
              hh: fit.hh * k,
            });
            if (!hitsAround(inPlace)) {
              box = inPlace;
              scale = fit.scale * k;
              found = true;
              break;
            }
          }
          // …then round the head on an arc.
          if (!found)
            search: for (const k of [1, 0.8, 0.65]) {
              for (const grow of [0, 0.1, 0.2, 0.3]) {
                for (let step = 0; step < 18; step++) {
                  const deg =
                    90 + (step % 2 ? -1 : 1) * Math.ceil(step / 2) * 10;
                  const a = (deg * Math.PI) / 180;
                  const b = clampBox({
                    x:
                      head.x +
                      (sp.hw * 0.45 + fit.hw * k + 0.03 + grow) * Math.cos(a),
                    y: head.y - (0.2 + fit.hh * k + grow) * Math.sin(a),
                    hw: fit.hw * k,
                    hh: fit.hh * k,
                  });
                  if (!hitsAround(b) && tailOk(b)) {
                    box = b;
                    scale = fit.scale * k;
                    found = true;
                    break search;
                  }
                }
              }
            }
          if (!found) {
            box = { ...box, hw: fit.hw * 0.65, hh: fit.hh * 0.65 };
            scale = fit.scale * 0.65;
            diag({
              ruleId: "LAY_EXPRESSIVE_CROWDED",
              severity: "warning",
              sceneIndex: scene.index,
              shotOrder: shot.order,
              message:
                "Hình biểu cảm không còn chỗ trống quanh đầu — đặt sát đầu, thu nhỏ; kiểm tra chồng lấn.",
              owner: "builder",
            });
          }
        }
        blocked.push(box);
        around.push(box);
        move(
          layer,
          drawnAt(
            layer,
            box.x,
            box.y,
            scale,
            ARC_TILT[n % ARC_TILT.length]!,
            fit.ofx,
            fit.ofy,
          ),
        );
      });
    }
  } else if (!carried) {
    // No presenter: a symbol (a pictogram for the words) still sits right after its heading, text-sized.
    const heading = [...shotTexts.values()].find(({ clip }) =>
      isHeadingText(clip.text),
    );
    if (heading) {
      const words = heading.clip;
      const hw =
        Math.min(
          words.maxWidth,
          (Math.max(
            ...words.text
              .split(/\r?\n/)
              .map((line) => textWidth(line) * faceWidthOf(words.style.font)),
          ) *
            words.style.size *
            canvas.height) /
            canvas.width,
        ) * (heading.base.scale || 1);
      cutouts.forEach(({ asset, media }, i) => {
        if (
          media.text ||
          tagOf(asset)?.role !== "symbol" ||
          cutouts.filter((o) => tagOf(o.asset)?.role === "symbol").length !== 1
        )
          return;
        const layer = shotLayers.get(
          "s" + scene.index + "-" + shot.order + "-c" + (i + 1),
        );
        if (!layer) return;
        const unit = halfExtents(
          { ...IDENTITY_TRANSFORM, scale: 1 },
          layer.media,
          canvas,
        );
        const scale = Math.min(
          (words.style.size * 0.9) / unit.hh,
          0.12 / unit.hw,
        );
        const shift = unit.hw * scale + 0.0125;
        const textBase = { ...heading.base, x: heading.base.x - shift };
        heading.base = textBase;
        const movedText = animateLayer(
          knots,
          textBase,
          heading.from,
          heading.to,
          heading.intro,
        );
        words.transform = movedText.transform;
        if (movedText.keyframes) words.keyframes = movedText.keyframes;
        else delete words.keyframes;
        const base = {
          ...layer.base,
          x: textBase.x + hw + 0.025 + unit.hw * scale,
          y: textBase.y,
          scale,
          rotation: 0,
        };
        layer.base = base;
        for (const { clip, from, to, first } of layer.clips) {
          const moved = animateLayer(
            knots,
            base,
            from,
            to,
            first && !layer.capcutIntro ? layer.intro : undefined,
          );
          clip.transform = moved.transform;
          if (moved.keyframes) clip.keyframes = moved.keyframes;
          else delete clip.keyframes;
        }
        bases[i] = base;
        fixedHere(
          "LAY_SYMBOL_INLINE",
          "Ký hiệu đi liền chữ: " + asset.description.slice(0, 40),
        );
      });
    }
  }
}
