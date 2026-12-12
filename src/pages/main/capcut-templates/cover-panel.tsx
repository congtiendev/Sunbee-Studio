import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { useTranslations } from "@/i18n";
import { PlusIcon, TrashBinIcon, XIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { PanelTitle } from "@/pages/main/studio/steps/edit-plan/editor-ui";
import { cn } from "@/utils";
import {
  COVER_DIM_MAX,
  COVER_MAX_LINES,
  COVER_SPACING_MAX,
  COVER_SPACING_MIN,
  COVER_STROKE_MAX,
  COVER_STROKE_MIN,
  coverDimOf,
  type CoverLayoutLine,
  type CapcutCoverImage,
  type CapcutTemplate,
  type CapcutTemplateWork,
  type TemplateCover,
} from "@shared/capcut-templates";
import {
  COVER_FONTS,
  COVER_STYLES,
  coverLineWords,
  coverStyleOf,
  layCoverWords,
  coverBoxWidth,
  anchorShift,
  coverStyleLines,
  coverFontById,
  coverFontFor,
  coverFontLabel,
  type CoverFont,
  COVER_STYLE_GROUPS,
  coverStyleGroup,
  type CoverStyle,
  type CoverStyleGroup,
  type CoverStyleLine,
  COVER_BOX_MAX,
  COVER_MIN_WIDTH,
} from "@shared/cover-styles";
import { useEffect, useRef, useState } from "react";
import { PickPictureDialog } from "./pick-picture-dialog";

/** Fonts asked for already (by CapCut resource id): true when CapCut PC has it, false when not. */
const fonts = new Map<string, Promise<boolean>>();
function loadFont(id: string): Promise<boolean> {
  let job = fonts.get(id);
  if (!job) {
    const face = new FontFace(
      `capcut-${id}`,
      `url(/api/capcut-templates/fonts/${encodeURIComponent(id)})`,
    );
    job = face
      .load()
      .then((loaded) => {
        document.fonts.add(loaded);
        return true;
      })
      .catch(() => false);
    fonts.set(id, job);
  }
  return job;
}

/** A line as the preview draws it (a template layer, or a cover style's line with its words fitted). */
interface DrawnLine {
  /** The words as laid: broken into the rows that fit the box. */
  text: string;
  /** The words as typed (what editing starts from). */
  words: string;
  x: number;
  y: number;
  /** Font size as a share of the frame's width. */
  size: number;
  /** The box's width, a share of the frame's width (the words break into rows inside it). */
  width: number;
  color: string;
  italic: boolean;
  fontId: string;
  shadow: boolean;
  glow?: string;
  stroke?: { color: string; width: number };
  rotation: number;
  /** Letter spacing in ems. */
  spacing?: number;
  /** How several rows line up; absent = centred. */
  align?: "left" | "right";
}

let measurer: CanvasRenderingContext2D | null = null;
/** How wide some words are in a CapCut font, in ems (0 until the font is loaded: then the line keeps its size). */
function emsOf(fontId: string, text: string): number {
  if (!document.fonts.check(`100px "capcut-${fontId}"`, text)) return 0;
  measurer ??= document.createElement("canvas").getContext("2d");
  if (!measurer) return 0;
  measurer.font = `100px "capcut-${fontId}"`;
  // A line break starts a new row: the widest row is what must fit.
  const ctx = measurer;
  return Math.max(
    ...text.split("\n").map((row) => ctx.measureText(row).width / 100),
  );
}

/** Loads these CapCut fonts (by resource id); the caller is drawn again once they are in. */
function useCoverFonts(ids: string[]): void {
  // A font without Vietnamese marks brings its stand-in (words with marks are drawn in it).
  const key = [
    ...new Set(ids.flatMap((id) => [id, coverFontById(id)?.standIn ?? ""])),
  ]
    .sort()
    .join("|");
  const [, setLoaded] = useState(0);
  useEffect(() => {
    let active = true;
    void Promise.all(key.split("|").filter(Boolean).map(loadFont)).then(
      () => active && setLoaded((n) => n + 1),
    );
    return () => {
      active = false;
    };
  }, [key]);
}

/** How far a drawn line's centre is from its x (an edge-anchored line: half its width). */
function shiftOf(line: DrawnLine): number {
  return anchorShift(
    line.align,
    line.size,
    emsOf(line.fontId, line.text),
    line.spacing,
    line.text,
  );
}

/** The font a line picked by hand writes these words in (its stand-in for words with marks), else the layer's own. */
function pickedFontId(
  id: string | undefined,
  text: string,
  own: string,
): string {
  const picked = coverFontById(id);
  return picked ? coverFontFor(picked, text).resourceId : (id ?? own);
}

/** Words laid in a box of `width` at `size` in this font (as the CapCut draft gets them): rows that fit, the size. */
function laidWords(
  text: string,
  size: number,
  width: number,
  spacing: number | undefined,
  fontId: string,
) {
  return layCoverWords(text, size, width, spacing, (row) => emsOf(fontId, row));
}

/** One style line as drawn with these words (broken into rows that fit its box). */
function styleLine(line: CoverStyleLine, typed: string | null): DrawnLine {
  const words = coverLineWords(line, typed);
  // A font without Vietnamese marks gives way to its stand-in for words with marks.
  const fontId = coverFontFor(line.font, words).resourceId;
  const width = coverBoxWidth(line.align, line.x, line.width);
  const laid = laidWords(words, line.size, width, line.spacing, fontId);
  return {
    text: laid.text,
    words,
    x: line.x,
    y: line.y,
    size: laid.size,
    width,
    color: line.color,
    italic: line.italic === true,
    fontId,
    shadow: line.shadow === true,
    glow: line.glow,
    stroke: line.stroke,
    rotation: line.rotation ?? 0,
    spacing: line.spacing,
    align: line.align,
  };
}

/** A cover style's lines as drawn, with these words (typed, else the template's, else the style's sample). */
function styleLines(
  style: CoverStyle,
  ratio: number,
  typed: (string | null)[] | undefined,
  own: string[],
): DrawnLine[] {
  return coverStyleLines(style, ratio).map((line, i) =>
    styleLine(line, typed?.[i] ?? (line.creator ? null : own[i]) ?? null),
  );
}

/** The cover as kept in the work: no empty words, nothing at all when it sets nothing. */
function coverOf(cover: TemplateCover): TemplateCover | null {
  const texts = [...(cover.texts ?? [])];
  while (texts.length && !texts[texts.length - 1]?.trim()) texts.pop();
  const fileId = cover.fileId || undefined;
  const style = cover.style || undefined;
  const dim = cover.dim === undefined ? undefined : coverDimOf(cover);
  const layout = cover.layout;
  if (!fileId && !texts.length && !style && dim === undefined && !layout)
    return null;
  return {
    ...(fileId ? { fileId } : {}),
    ...(style ? { style } : {}),
    ...(dim !== undefined ? { dim } : {}),
    ...(layout ? { layout } : {}),
    ...(texts.length
      ? { texts: texts.map((t) => (t?.trim() ? t : null)) }
      : {}),
  };
}

/**
 * The cover as the work lays it (no React: the stage, the small covers and the picture sent to CapCut all draw this):
 * the lines it can take its look from, the lines on it and how each is drawn, its picture and darkening. Words are
 * fitted with the fonts loaded so far.
 */
function coverLayout(template: CapcutTemplate, work: CapcutTemplateWork) {
  const info = template.cover;
  const cover = work.cover ?? {};
  const layers = info?.texts ?? [];
  const style = coverStyleOf(cover.style);
  const own = layers.map((l) => l.text);
  // The project's shape: the styles are fitted to it (drawn for 9:16).
  const ratio =
    template.width && template.height
      ? template.width / template.height
      : 9 / 16;
  /** The lines a cover can take its look from: the style's, or the template's own layers. */
  const bases = style
    ? coverStyleLines(style, ratio).map((line, i) => ({
        font: line.font.name,
        fontId: line.font.resourceId,
        sample: (line.creator ? null : own[i]) ?? line.sample,
        /** Its own font size (a share of the frame's width): the line's scale is against this. */
        size: line.size,
        draw: (entry: CoverLayoutLine): DrawnLine =>
          styleLine(
            {
              ...line,
              font: coverFontById(entry.font) ?? line.font,
              color: entry.color ?? line.color,
              spacing: entry.spacing ?? line.spacing,
              stroke:
                entry.stroke === "none"
                  ? undefined
                  : entry.stroke || line.stroke
                    ? {
                        color: entry.stroke ?? line.stroke!.color,
                        width: entry.strokeWidth ?? line.stroke?.width ?? 0.1,
                      }
                    : undefined,
              glow:
                entry.glow === "none" ? undefined : (entry.glow ?? line.glow),
              x: entry.x ?? line.x,
              y: entry.y ?? line.y,
              size: line.size * (entry.scale ?? 1),
              width: entry.width,
            },
            entry.text?.trim()
              ? entry.text
              : line.creator
                ? null
                : (own[i] ?? null),
          ),
      }))
    : layers.map((layer) => ({
        font: layer.fontName,
        fontId: layer.fontId,
        sample: layer.text,
        size: layer.size,
        draw: (entry: CoverLayoutLine): DrawnLine => {
          const words = entry.text?.trim() ? entry.text : layer.text;
          const fontId = pickedFontId(entry.font, words, layer.fontId);
          const x = entry.x ?? layer.x;
          const width = coverBoxWidth(undefined, x, entry.width);
          const spacing = entry.spacing ?? layer.spacing;
          // Rows that fit the box, as the CapCut draft gets them.
          const laid = laidWords(
            words,
            layer.size * (entry.scale ?? 1),
            width,
            spacing,
            fontId,
          );
          return {
            ...layer,
            fontId,
            color: entry.color ?? layer.color,
            spacing,
            // The template's own glow is not read: a picked one shows, "none" also drops its shadow.
            glow: entry.glow && entry.glow !== "none" ? entry.glow : undefined,
            shadow: entry.glow === "none" ? false : layer.shadow,
            text: laid.text,
            words,
            x,
            y: entry.y ?? layer.y,
            size: laid.size,
            width,
            stroke:
              entry.stroke === "none"
                ? undefined
                : entry.stroke || layer.outline || entry.strokeWidth
                  ? {
                      color: entry.stroke ?? "#000000",
                      width: entry.strokeWidth ?? 0.06,
                    }
                  : undefined,
          };
        },
      }));
  /** The cover's lines: as laid by hand, else one per base line with its typed words. */
  const entries: CoverLayoutLine[] = (
    cover.layout ??
    bases.map((_, i) => ({
      from: i,
      ...(cover.texts?.[i] ? { text: cover.texts[i]! } : {}),
    }))
  ).filter((e) => bases[e.from]);
  /** The lines as drawn; a line being dragged where the pointer is. */
  const drawLines = (
    drag: ({ i: number } & Partial<CoverLayoutLine>) | null = null,
  ): DrawnLine[] =>
    entries.map((entry, i) =>
      bases[entry.from]!.draw(
        drag?.i === i ? { ...entry, ...drag, from: entry.from } : entry,
      ),
    );
  const drawn = drawLines();
  /** The words typed per base line (for the style cards and a style change): each base line's first laid line. */
  const typedByBase = bases.map(
    (_, b) => entries.find((e) => e.from === b)?.text ?? null,
  );
  const slots = work.photoFileIds
    .map((fileId, slot) => ({ fileId, slot }))
    .filter((s) => s.fileId);
  // What the cover shows: the picked picture, else the first slot's, else the template's own.
  const pictureId = cover.fileId || slots[0]?.fileId || "";
  const picture = pictureId
    ? `/api/files/${pictureId}`
    : info?.pictureUrl || "";
  const dim = coverDimOf(cover);
  return {
    info,
    cover,
    layers,
    style,
    own,
    ratio,
    bases,
    entries,
    drawLines,
    drawn,
    typedByBase,
    slots,
    pictureId,
    picture,
    dim,
  };
}

/** Every CapCut font a laid cover draws with (its stand-ins too): loaded before it is measured or drawn. */
function coverFontIds(lay: ReturnType<typeof coverLayout>): string[] {
  return [
    ...new Set(
      [
        ...lay.layers.map((l) => l.fontId),
        ...(lay.style?.lines.map((l) => l.font.resourceId) ?? []),
        ...(lay.cover.layout ?? []).flatMap((l) => (l.font ? [l.font] : [])),
        ...lay.drawn.map((l) => l.fontId),
      ].flatMap((id) => [id, coverFontById(id)?.standIn ?? ""]),
    ),
  ].filter(Boolean);
}

/**
 * Everything the cover's stage and tools share (4/12/2026, the user: "the cover in the big preview, the sidebar is the
 * tools"): the laid cover (`coverLayout`), the fonts it needs, and every edit.
 */
function useCoverModel(
  template: CapcutTemplate,
  work: CapcutTemplateWork,
  onWork: (work: CapcutTemplateWork) => void,
  selected: number | null,
  setPick: (line: number | null) => void,
) {
  const t = useTranslations("capcutTemplates.cover");
  const lay = coverLayout(template, work);
  const { cover, layers, style, own, bases, entries, drawn, typedByBase } = lay;
  const [missing, setMissing] = useState<string[]>([]);

  // The template's fonts from CapCut PC's own copies (a missing one: CapCut downloads it, or shows its default), and
  // the styles' fonts (CapCut library fonts that write Vietnamese, kept by Sunbee); drawn again once they are in.
  const fontKey = layers.map((l) => l.fontId).join("|");
  const [, setLoaded] = useState(0);
  useEffect(() => {
    let active = true;
    const ids = [...new Set(fontKey.split("|").filter(Boolean))];
    void Promise.all(
      ids.map(async (id) => [id, await loadFont(id)] as const),
    ).then((list) => {
      if (!active) return;
      setMissing(list.filter(([, ok]) => !ok).map(([id]) => id));
      setLoaded((n) => n + 1);
    });
    return () => {
      active = false;
    };
  }, [fontKey]);
  // The picked style's fonts and those the user picked per line (the others load where they are shown).
  useCoverFonts([
    ...(style?.lines.map((l) => l.font.resourceId) ?? []),
    ...(cover.layout ?? []).flatMap((l) => (l.font ? [l.font] : [])),
  ]);
  const pick = selected !== null && selected < entries.length ? selected : null;

  const set = (next: TemplateCover) =>
    onWork({ ...work, cover: coverOf(next) });
  const setLayout = (layout: CoverLayoutLine[]) =>
    set({ ...cover, layout, texts: undefined });
  const setText = (index: number, value: string) => {
    if (!cover.layout) {
      const texts = [...(cover.texts ?? [])];
      while (texts.length <= index) texts.push(null);
      texts[index] = value === own[index] ? null : value;
      set({ ...cover, texts });
      return;
    }
    setLayout(
      entries.map((e, i) =>
        i === index ? { ...e, text: value || undefined } : e,
      ),
    );
  };
  const change = (index: number, patch: Partial<CoverLayoutLine>) =>
    setLayout(entries.map((e, i) => (i === index ? { ...e, ...patch } : e)));
  const addLine = () => {
    // A cover with no words of its own and no style yet (a template without a cover): the first ready-made style is
    // the mould to start from (8/12/2026, the user: "no cover? add one from Sunbee").
    if (!bases.length) {
      const first = COVER_STYLES[0];
      if (first) set({ ...cover, style: first.id, texts: undefined });
      return;
    }
    if (entries.length >= COVER_MAX_LINES) return;
    const from = entries[pick ?? entries.length - 1]?.from ?? 0;
    const last = drawn[drawn.length - 1];
    setLayout([
      ...entries,
      {
        from,
        text: t("newLine"),
        x: 0.5,
        y: Math.min(0.92, (last?.y ?? 0.45) + 0.08),
      },
    ]);
    setPick(entries.length);
  };
  const removeLine = (index: number) => {
    setLayout(entries.filter((_, i) => i !== index));
    setPick(null);
  };
  /** Back to the style's (or template's) own lines and places, the words typed kept. */
  const resetLayout = () =>
    set({ ...cover, layout: undefined, texts: typedByBase });

  return {
    ...lay,
    missing,
    pick,
    set,
    setText,
    change,
    addLine,
    removeLine,
    resetLayout,
  };
}

/**
 * The cover on the program monitor, filling the Viewer's own frame (one preview: the "Ảnh bìa" tab shows the cover
 * there instead of the video): drag a line to move it (snapped to the middle), click one to pick it for the tools in
 * the sidebar, click elsewhere to let go, double-click to type its words.
 */
export function CoverScreen({
  template,
  work,
  onWork,
  pick: selected,
  onPick,
}: {
  template: CapcutTemplate;
  work: CapcutTemplateWork;
  onWork: (work: CapcutTemplateWork) => void;
  pick: number | null;
  onPick: (line: number | null) => void;
}) {
  const t = useTranslations("capcutTemplates.cover");
  const m = useCoverModel(template, work, onWork, selected, onPick);
  const [drag, setDrag] = useState<{ i: number; x: number; y: number } | null>(
    null,
  );
  // A box being made wider / narrower by one of its side handles: where its anchor and width are now.
  const [stretch, setStretch] = useState<{
    i: number;
    x: number;
    width: number;
  } | null>(null);
  const drawn = m.drawLines(drag ?? stretch);

  // Dragging a line: its centre follows the pointer, kept in the frame, snapped to the middle.
  const frame = useRef<HTMLDivElement>(null);
  const grab = useRef<{ dx: number; dy: number } | null>(null);
  const onWordsDown = (i: number, e: React.PointerEvent<HTMLElement>) => {
    e.stopPropagation();
    e.preventDefault();
    onPick(i);
    const box = frame.current?.getBoundingClientRect();
    if (!box) return;
    const line = drawn[i]!;
    grab.current = {
      dx: (e.clientX - box.left) / box.width - line.x,
      dy: (e.clientY - box.top) / box.height - line.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onWordsMove = (i: number, e: React.PointerEvent<HTMLElement>) => {
    const box = frame.current?.getBoundingClientRect();
    if (!grab.current || !box) return;
    let x = (e.clientX - box.left) / box.width - grab.current.dx;
    const y = (e.clientY - box.top) / box.height - grab.current.dy;
    // The words' centre snaps to the middle (an edge-anchored line's x is its edge).
    const shift = shiftOf(drawn[i]!);
    if (Math.abs(x + shift - 0.5) < 0.02) x = 0.5 - shift;
    setDrag({
      i,
      x: Math.min(1, Math.max(0, x)),
      y: Math.min(1, Math.max(0, y)),
    });
  };
  const onWordsUp = (i: number) => {
    grab.current = null;
    if (drag?.i === i)
      m.change(i, {
        x: Math.round(drag.x * 1000) / 1000,
        y: Math.round(drag.y * 1000) / 1000,
      });
    setDrag(null);
  };

  // Stretching a box by a side handle: a centred line grows on both sides, one lined up left / right keeps the
  // other edge; the words break into rows again as it changes.
  const edges = useRef<{
    side: "start" | "end";
    left: number;
    right: number;
  } | null>(null);
  const onStretchDown = (
    i: number,
    side: "start" | "end",
    e: React.PointerEvent<HTMLElement>,
  ) => {
    e.stopPropagation();
    e.preventDefault();
    onPick(i);
    const line = drawn[i]!;
    const left =
      line.align === "left"
        ? line.x
        : line.align === "right"
          ? line.x - line.width
          : line.x - line.width / 2;
    edges.current = { side, left, right: left + line.width };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onStretchMove = (i: number, e: React.PointerEvent<HTMLElement>) => {
    const box = frame.current?.getBoundingClientRect();
    const from = edges.current;
    if (!from || !box) return;
    const at = Math.min(
      1.2,
      Math.max(-0.2, (e.clientX - box.left) / box.width),
    );
    const line = drawn[i]!;
    let { left, right } = from;
    if (!line.align) {
      const centre = (left + right) / 2;
      const half = Math.min(
        COVER_BOX_MAX / 2,
        Math.max(COVER_MIN_WIDTH / 2, Math.abs(at - centre)),
      );
      left = centre - half;
      right = centre + half;
    } else if (from.side === "start")
      left = Math.max(
        right - COVER_BOX_MAX,
        Math.min(at, right - COVER_MIN_WIDTH),
      );
    else
      right = Math.min(
        left + COVER_BOX_MAX,
        Math.max(at, left + COVER_MIN_WIDTH),
      );
    setStretch({
      i,
      x:
        line.align === "left"
          ? left
          : line.align === "right"
            ? right
            : (left + right) / 2,
      width: right - left,
    });
  };
  const onStretchUp = (i: number) => {
    edges.current = null;
    if (stretch?.i === i)
      m.change(i, {
        x: Math.round(stretch.x * 1000) / 1000,
        width: Math.round(stretch.width * 1000) / 1000,
      });
    setStretch(null);
  };

  return (
    <div
      ref={frame}
      onPointerDown={(e) => {
        e.stopPropagation();
        onPick(null);
      }}
      className="@container absolute inset-0 z-40 touch-none overflow-hidden bg-[#0A0A0A] select-none"
    >
      {!m.info ? (
        <p className="absolute inset-x-4 top-1/2 -translate-y-1/2 text-center text-xs text-[#8A8A8A]">
          {t("none")}
        </p>
      ) : m.picture ? (
        <CoverPicture key={m.picture} src={m.picture} />
      ) : (
        <span className="absolute inset-0 flex items-center justify-center text-xs text-[#5A5A5A]">
          {t("noPicture")}
        </span>
      )}
      {m.info && m.picture && m.dim > 0 ? (
        <span
          className="pointer-events-none absolute inset-0 bg-black"
          style={{ opacity: m.dim }}
        />
      ) : null}
      {drag && Math.abs(drag.x + shiftOf(drawn[drag.i]!) - 0.5) < 0.001 ? (
        <span className="pointer-events-none absolute inset-y-0 start-1/2 w-px bg-[#2D8CEB]/80" />
      ) : null}
      {m.info
        ? drawn.map((line, i) => (
            <CoverWords
              key={i}
              line={line}
              selected={m.pick === i}
              onPointerDown={(e) => onWordsDown(i, e)}
              onPointerMove={(e) => onWordsMove(i, e)}
              onPointerUp={() => onWordsUp(i)}
              onStretchDown={(side, e) => onStretchDown(i, side, e)}
              onStretchMove={(e) => onStretchMove(i, e)}
              onStretchUp={() => onStretchUp(i)}
              onEdit={(text) => m.setText(i, text)}
            />
          ))
        : null}
    </div>
  );
}

/**
 * The project's cover (4/12/2026, the user: "put the cover straight into CapCut"): its picture and the words of the
 * template's text layers, shown as CapCut places them (font, size, shadow, place from the template). "Cập nhật CapCut"
 * / "Tạo dự án" lay it in the project's own cover (CapCut → "Ảnh bìa"), where the words stay editable. The cover itself
 * is on the program monitor (`CoverScreen` in the Viewer); here are its tools.
 */
export function CoverPanel({
  template,
  work,
  onWork,
  pick: selected,
  onPick,
}: {
  template: CapcutTemplate;
  work: CapcutTemplateWork;
  onWork: (work: CapcutTemplateWork) => void;
  pick: number | null;
  onPick: (line: number | null) => void;
}) {
  const t = useTranslations("capcutTemplates.cover");
  const [picking, setPicking] = useState(false);
  const m = useCoverModel(template, work, onWork, selected, onPick);
  const {
    info,
    cover,
    layers,
    missing,
    style,
    own,
    bases,
    entries,
    pick,
    drawn,
    typedByBase,
    set,
    setText,
    change,
    addLine,
    removeLine,
    resetLayout,
    slots,
    pictureId,
    picture,
    dim,
    ratio,
  } = m;

  // Styles the user removed ("Xoá"), kept in their settings; the style in use always shows.
  const [hidden, setHidden] = useState<string[]>([]);
  useEffect(() => {
    let active = true;
    apiClient.settings
      .get()
      .then((s) => active && setHidden(s.coverStylesHidden ?? []))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  const saveHidden = (next: string[]) => {
    setHidden(next);
    void apiClient.settings.set({ coverStylesHidden: next }).catch(() => {});
  };
  const shown = COVER_STYLES.filter(
    (item) => !hidden.includes(item.id) || item.id === style?.id,
  );
  const removed = COVER_STYLES.length - shown.length;
  // Styles by design family (Sunbee's own, then the looks learned from CapCut's covers); the picked style's first.
  const [group, setGroup] = useState<CoverStyleGroup>(() =>
    style ? coverStyleGroup(style) : "sunbee",
  );
  const inGroup = shown.filter((item) => coverStyleGroup(item) === group);
  useCoverFonts(
    inGroup.flatMap((item) => item.lines.map((l) => l.font.resourceId)),
  );
  const nameOf = (item: CoverStyle) => item.label ?? t(`styleNames.${item.id}`);

  if (!info)
    return (
      <p className="text-xs leading-relaxed text-[#9A9A9A]">{t("none")}</p>
    );

  const line = pick !== null ? entries[pick] : undefined;
  const look = pick !== null ? drawn[pick] : undefined;
  const styleName = style ? nameOf(style) : t("styleOwn");
  /** The picture tiles: pick one, the slots' pictures, the one picked from the library. */
  const pickedOutside =
    cover.fileId && !slots.some((s) => s.fileId === cover.fileId)
      ? cover.fileId
      : null;

  return (
    <div>
      {/* Head */}
      <div className="space-y-1 pb-4">
        <div className="flex items-center justify-between gap-2">
          <PanelTitle>{t("title")}</PanelTitle>
          <span className="truncate rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] text-[#C8C8C8]">
            {styleName}
          </span>
        </div>
        <p className="text-[11px] leading-snug text-[#8A8A8A]">{t("hint")}</p>
      </div>

      {/* The lines on the cover, as CapCut's layers: each in its own font; a click picks it */}
      <Section
        title={t("words")}
        aside={
          <SmallAction
            disabled={bases.length > 0 && entries.length >= COVER_MAX_LINES}
            onClick={addLine}
          >
            <PlusIcon className="size-3" />
            {t("addLine")}
          </SmallAction>
        }
      >
        {entries.length ? (
          <div className="space-y-0.5">
            {entries.map((entry, i) => {
              const base = bases[entry.from]!;
              const drawnLine = drawn[i]!;
              const on = pick === i;
              const font = coverFontById(entry.font);
              return (
                <div
                  key={i}
                  role="button"
                  tabIndex={0}
                  onClick={() => onPick(i)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onPick(i);
                    }
                  }}
                  className={cn(
                    "group/line flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 transition-colors outline-none focus-visible:ring-1 focus-visible:ring-[#2D8CEB]",
                    on
                      ? "bg-[#2D8CEB]/[0.14] ring-1 ring-[#2D8CEB]/60"
                      : "hover:bg-white/[0.04]",
                  )}
                >
                  <span
                    className={cn(
                      "font-serif grid size-7 shrink-0 place-items-center rounded-md text-[13px] font-semibold",
                      on
                        ? "bg-[#2D8CEB] text-white"
                        : "bg-white/[0.06] text-[#C8C8C8]",
                    )}
                  >
                    T
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className="block truncate text-[13px] leading-tight text-white"
                      style={{
                        fontFamily: drawnLine.fontId
                          ? `"capcut-${drawnLine.fontId}", sans-serif`
                          : undefined,
                        fontStyle: drawnLine.italic ? "italic" : undefined,
                      }}
                    >
                      {drawnLine.text || base.sample}
                    </span>
                    <span className="block truncate text-[10px] text-[#6A6A6A]">
                      {font ? coverFontLabel(font) : base.font}
                    </span>
                  </span>
                  <span
                    className="size-3 shrink-0 rounded-full border border-white/20"
                    style={{ background: drawnLine.color }}
                  />
                  <button
                    type="button"
                    title={t("removeLine")}
                    aria-label={t("removeLine")}
                    onClick={(e) => {
                      e.stopPropagation();
                      removeLine(i);
                    }}
                    className="grid size-6 shrink-0 cursor-pointer place-items-center rounded text-[#6A6A6A] opacity-0 transition group-hover/line:opacity-100 hover:bg-red-500/15 hover:text-red-400 focus-visible:opacity-100"
                  >
                    <TrashBinIcon className="size-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="rounded-lg border border-dashed border-[#2E2E2E] px-3 py-4 text-center text-[11px] text-[#6A6A6A]">
            {bases.length ? t("noLines") : t("noWords")}
          </p>
        )}
        {cover.layout || cover.texts?.some(Boolean) ? (
          <div className="flex flex-wrap gap-3 px-1">
            {cover.layout ? (
              <LinkAction onClick={resetLayout}>{t("resetLayout")}</LinkAction>
            ) : null}
            <LinkAction
              onClick={() => set({ ...cover, texts: [], layout: undefined })}
            >
              {t("wordsDefault")}
            </LinkAction>
          </div>
        ) : null}
      </Section>

      {/* The picked line's look */}
      <Section
        title={pick !== null ? t("formatLine", { n: pick + 1 }) : t("format")}
        aside={
          pick !== null ? (
            <SmallAction danger onClick={() => removeLine(pick)}>
              <TrashBinIcon className="size-3" />
              {t("removeShort")}
            </SmallAction>
          ) : null
        }
      >
        {pick !== null && line && look ? (
          <div className="space-y-2.5">
            <textarea
              value={line.text ?? bases[line.from]!.sample}
              onChange={(e) => setText(pick, e.target.value)}
              placeholder={bases[line.from]!.sample}
              rows={2}
              maxLength={200}
              aria-label={t("layer", { n: pick + 1 })}
              className="block custom-scrollbar w-full resize-none rounded-lg border border-[#2E2E2E] bg-[#1B1B1B] px-3 py-2 text-[13px] leading-snug text-white outline-none placeholder:text-[#5A5A5A] focus:border-[#2D8CEB]"
            />
            <Prop label={t("fontLabel")}>
              <FontPicker
                value={coverFontById(line.font)}
                own={bases[line.from]!.font}
                ownMissing={
                  !style && missing.includes(bases[line.from]!.fontId)
                }
                sample={look.text}
                onPick={(font) => change(pick, { font: font?.resourceId })}
                boxed
              />
            </Prop>
            <Prop label={t("sizeLabel")}>
              {(() => {
                // Px of the project's canvas (CapCut's own unit there); the line keeps it as a scale of its own size.
                const canvas = template.width || 1080;
                const own = bases[line.from]!.size * canvas;
                return (
                  <PxSize
                    label={t("sizeLabel")}
                    min={6}
                    max={Math.round(canvas * 0.5)}
                    value={Math.round(own * (line.scale ?? 1))}
                    onChange={(px) =>
                      change(pick, {
                        scale: Math.round((px / own) * 10000) / 10000,
                      })
                    }
                    resetTitle={t("sizeOwn")}
                    onReset={
                      line.scale !== undefined
                        ? () => change(pick, { scale: undefined })
                        : undefined
                    }
                  />
                );
              })()}
            </Prop>
            <Prop label={t("colorsLabel")}>
              <div className="grid grid-cols-3 gap-1.5">
                <ColorPicker
                  title={t("color")}
                  short={t("colorShort")}
                  value={line.color ?? null}
                  shown={look.color}
                  onPick={(color) =>
                    change(pick, { color: color ?? undefined })
                  }
                />
                <ColorPicker
                  title={t("strokeColor")}
                  short={t("strokeShort")}
                  ring
                  value={line.stroke ?? null}
                  shown={look.stroke?.color ?? "none"}
                  noneLabel={t("strokeNone")}
                  onPick={(color) =>
                    change(pick, { stroke: color ?? undefined })
                  }
                />
                <ColorPicker
                  title={t("glowColor")}
                  short={t("glowShort")}
                  glow
                  value={line.glow ?? null}
                  shown={look.glow ?? "none"}
                  noneLabel={t("glowNone")}
                  onPick={(color) => change(pick, { glow: color ?? undefined })}
                />
              </div>
            </Prop>
            <Prop label={t("spacingLabel")}>
              <Slider
                label={t("spacingLabel")}
                min={COVER_SPACING_MIN * 100}
                max={COVER_SPACING_MAX * 100}
                step={1}
                value={Math.round((look.spacing ?? 0) * 100)}
                onChange={(v) => change(pick, { spacing: v / 100 })}
                shown={`${Math.round((look.spacing ?? 0) * 100)}`}
                resetTitle={t("spacingOwn")}
                onReset={
                  line.spacing !== undefined
                    ? () => change(pick, { spacing: undefined })
                    : undefined
                }
              />
            </Prop>
            {look.stroke ? (
              <Prop label={t("strokeWidth")}>
                <Slider
                  label={t("strokeWidth")}
                  min={COVER_STROKE_MIN * 100}
                  max={COVER_STROKE_MAX * 100}
                  step={1}
                  value={Math.round(look.stroke.width * 100)}
                  onChange={(v) => change(pick, { strokeWidth: v / 100 })}
                  shown={`${Math.round(look.stroke.width * 100)}%`}
                  resetTitle={t("strokeWidthOwn")}
                  onReset={
                    line.strokeWidth !== undefined
                      ? () => change(pick, { strokeWidth: undefined })
                      : undefined
                  }
                />
              </Prop>
            ) : null}
            <Prop label={t("placeLabel")}>
              <div className="flex items-center gap-1.5">
                <SmallAction
                  onClick={() => change(pick, { x: 0.5 - shiftOf(look) })}
                  boxed
                >
                  {t("center")}
                </SmallAction>
                <span className="font-mono ms-auto text-[10px] text-[#6A6A6A] tabular-nums">
                  {Math.round(look.x * 100)}% · {Math.round(look.y * 100)}%
                </span>
              </div>
            </Prop>
          </div>
        ) : (
          <p className="rounded-lg border border-dashed border-[#2E2E2E] px-3 py-4 text-center text-[11px] leading-relaxed text-[#6A6A6A]">
            {t("formatEmpty")}
          </p>
        )}
      </Section>

      {/* The picture and the dark layer over it — above the long list of styles, where it is seen */}
      <Section title={t("picture")}>
        <div className="grid grid-cols-4 gap-2">
          <button
            type="button"
            onClick={() => setPicking(true)}
            className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-[#3A3A3A] text-[10px] text-[#9A9A9A] transition-colors hover:border-[#2D8CEB] hover:text-white"
            style={{ aspectRatio: ratio }}
          >
            <PlusIcon className="size-4" />
            {t("pickShort")}
          </button>
          {pickedOutside ? (
            <PictureTile
              src={`/api/files/${pickedOutside}`}
              label={t("pictureMine")}
              picked
              ratio={ratio}
              onClick={() => {}}
            />
          ) : null}
          {slots.map(({ fileId, slot }) => (
            <PictureTile
              key={slot}
              src={`/api/files/${fileId}`}
              label={t("slot", { n: slot + 1 })}
              picked={pictureId === fileId}
              ratio={ratio}
              onClick={() =>
                set({ ...cover, fileId: slot === 0 ? undefined : fileId })
              }
            />
          ))}
          {!slots.length && info.pictureUrl ? (
            <PictureTile
              src={info.pictureUrl}
              label={t("pictureTemplate")}
              picked={!cover.fileId}
              ratio={ratio}
              onClick={() => set({ ...cover, fileId: undefined })}
            />
          ) : null}
        </div>
        <p className="text-[11px] leading-snug text-[#6A6A6A]">
          {cover.fileId
            ? t("picturePicked")
            : slots.length
              ? t("pictureSlot")
              : t("pictureOwn")}
        </p>
        <div className="space-y-2 rounded-lg border border-[#2E2E2E] bg-[#1B1B1B] p-2.5">
          <label className="flex cursor-pointer items-center justify-between gap-3">
            <span className="min-w-0">
              <span className="block text-xs text-[#E5E5E5]">{t("dim")}</span>
              <span className="block text-[11px] leading-snug text-[#6A6A6A]">
                {t("dimHint")}
              </span>
            </span>
            <Switch
              size="sm"
              checked={dim > 0}
              onCheckedChange={(on) =>
                set({ ...cover, dim: on ? undefined : 0 })
              }
            />
          </label>
          {dim > 0 ? (
            <Slider
              label={t("dimLevel")}
              min={5}
              max={COVER_DIM_MAX * 100}
              step={5}
              value={Math.round(dim * 100)}
              onChange={(v) => set({ ...cover, dim: v / 100 })}
              shown={`${Math.round(dim * 100)}%`}
              resetTitle={t("dimDefault")}
              onReset={
                cover.dim !== undefined
                  ? () => set({ ...cover, dim: undefined })
                  : undefined
              }
            />
          ) : null}
        </div>
      </Section>

      {/* Ready-made text styles: CapCut fonts that write Vietnamese, colours, outlines, places */}
      <Section
        title={t("styles")}
        aside={
          removed > 0 ? (
            <LinkAction onClick={() => saveHidden([])}>
              {t("stylesRestore", { count: removed })}
            </LinkAction>
          ) : null
        }
      >
        <div className="mb-2 flex flex-wrap gap-1">
          {COVER_STYLE_GROUPS.map((g) => {
            const count = shown.filter(
              (item) => coverStyleGroup(item) === g,
            ).length;
            return (
              <button
                key={g}
                type="button"
                onClick={() => setGroup(g)}
                className={cn(
                  "cursor-pointer rounded-full px-2 py-0.5 text-[10px] transition-colors",
                  group === g
                    ? "bg-[#2D8CEB] text-white"
                    : "bg-white/[0.06] text-[#B8B8B8] hover:bg-white/[0.1] hover:text-white",
                )}
              >
                {t(`styleGroups.${g}`)}
                <span className="ms-1 tabular-nums opacity-60">{count}</span>
              </button>
            );
          })}
        </div>
        <div className="-me-1 grid custom-scrollbar max-h-[24rem] grid-cols-3 gap-2 overflow-y-auto pe-1">
          <StyleCard
            label={t("styleOwn")}
            picked={!style}
            ratio={ratio}
            picture={picture}
            lines={layers.map((layer) => ({
              ...layer,
              ...laidWords(
                layer.text,
                layer.size,
                coverBoxWidth(undefined, layer.x),
                layer.spacing,
                layer.fontId,
              ),
              words: layer.text,
              width: coverBoxWidth(undefined, layer.x),
              stroke: layer.outline
                ? { color: "#000000", width: 0.06 }
                : undefined,
            }))}
            onClick={() =>
              set({
                ...cover,
                style: undefined,
                layout: undefined,
                texts: typedByBase,
              })
            }
          />
          {inGroup.map((item) => (
            <StyleCard
              key={item.id}
              label={nameOf(item)}
              picked={style?.id === item.id}
              ratio={ratio}
              picture={picture}
              lines={styleLines(item, ratio, typedByBase, own)}
              onClick={() =>
                set({
                  ...cover,
                  style: item.id,
                  layout: undefined,
                  texts: typedByBase,
                })
              }
              removeLabel={t("styleRemove")}
              onRemove={() => {
                if (style?.id === item.id)
                  set({ ...cover, style: undefined, layout: undefined });
                saveHidden([...hidden.filter((id) => id !== item.id), item.id]);
              }}
            />
          ))}
        </div>
        <p className="text-[11px] leading-snug text-[#6A6A6A]">
          {group === "sunbee" ? t("stylesNote") : t("stylesLearnedNote")}
        </p>
      </Section>

      <p className="pt-4 text-[11px] leading-snug text-[#6A6A6A]">
        {missing.length && !style ? `${t("fontsNote")} ` : ""}
        {t("note")}
      </p>

      <PickPictureDialog
        open={picking}
        onOpenChange={setPicking}
        onPick={(asset) => {
          set({ ...cover, fileId: asset.fileId });
          setPicking(false);
        }}
      />
    </div>
  );
}

/** A part of the cover's tools: a small heading (and an action beside it) over its controls. */
function Section({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3 border-t border-[#262626] py-4">
      <header className="flex min-h-6 items-center justify-between gap-2">
        <h3 className="truncate text-[11px] font-semibold tracking-wide text-[#8A8A8A] uppercase">
          {title}
        </h3>
        {aside}
      </header>
      {children}
    </section>
  );
}

/** One property of the picked line: its name, then its control. */
function Prop({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-[5rem_minmax(0,1fr)] items-center gap-3">
      <span className="truncate text-[11px] text-[#9A9A9A]">{label}</span>
      {children}
    </div>
  );
}

/** A slider with its value; the value is a button back to the default when there is one. */
function Slider({
  label,
  min,
  max,
  step,
  value,
  onChange,
  shown,
  resetTitle,
  onReset,
}: {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
  shown: string;
  resetTitle: string;
  onReset?: () => void;
}) {
  return (
    <div className="flex items-center gap-3">
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label={label}
        className="h-1 min-w-0 flex-1 cursor-pointer accent-[#2D8CEB]"
      />
      <button
        type="button"
        title={resetTitle}
        disabled={!onReset}
        onClick={onReset}
        className="font-mono w-12 shrink-0 cursor-pointer rounded bg-[#141414] py-0.5 text-center text-[11px] text-white tabular-nums transition-colors enabled:hover:bg-[#2D8CEB]/20 disabled:cursor-default"
      >
        {shown}
      </button>
    </div>
  );
}

/**
 * A font size in px of the project's canvas (4/12/2026, the user: "the font size bar in px, not %"): a slider and the
 * number, which can be typed.
 */
function PxSize({
  label,
  min,
  max,
  value,
  onChange,
  resetTitle,
  onReset,
}: {
  label: string;
  min: number;
  max: number;
  value: number;
  onChange: (px: number) => void;
  resetTitle: string;
  onReset?: () => void;
}) {
  // What is being typed (a number out of range is not taken until it is in).
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <div className="flex items-center gap-2">
      <input
        type="range"
        min={min}
        max={max}
        step={1}
        value={Math.min(max, Math.max(min, value))}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label={label}
        className="h-1 min-w-0 flex-1 cursor-pointer accent-[#2D8CEB]"
      />
      <label className="flex h-6 shrink-0 items-center rounded bg-[#141414] pe-1.5 text-[11px] text-white focus-within:ring-1 focus-within:ring-[#2D8CEB]">
        <input
          type="number"
          min={min}
          max={max}
          value={typed ?? String(value)}
          onChange={(e) => {
            setTyped(e.target.value);
            const px = Number(e.target.value);
            if (Number.isFinite(px) && px >= min && px <= max) onChange(px);
          }}
          onBlur={() => setTyped(null)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          aria-label={label}
          className="font-mono w-10 [appearance:textfield] bg-transparent ps-1.5 text-end tabular-nums outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        <span className="ps-0.5 text-[#8A8A8A]">px</span>
      </label>
      <button
        type="button"
        title={resetTitle}
        aria-label={resetTitle}
        disabled={!onReset}
        onClick={onReset}
        className="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded text-[12px] text-[#8A8A8A] transition-colors enabled:hover:bg-[#2D8CEB]/20 enabled:hover:text-white disabled:cursor-default disabled:opacity-30"
      >
        ↺
      </button>
    </div>
  );
}

/** A small button beside a heading (or in a row). */
function SmallAction({
  onClick,
  disabled,
  danger,
  boxed,
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  boxed?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md px-2 text-[11px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40",
        boxed ? "h-8 border border-[#2E2E2E] bg-[#1B1B1B]" : "h-6",
        danger
          ? "text-[#9A9A9A] hover:bg-red-500/15 hover:text-red-400"
          : "text-[#2D8CEB] hover:bg-[#2D8CEB]/10",
        boxed &&
          !danger &&
          "text-[#C8C8C8] hover:border-[#3A3A3A] hover:text-white",
      )}
    >
      {children}
    </button>
  );
}

/** A text link of the cover's tools. */
function LinkAction({
  onClick,
  children,
}: {
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="cursor-pointer text-[11px] text-[#8A8A8A] transition-colors hover:text-white"
    >
      {children}
    </button>
  );
}

/** A picture the cover can take, as a small tile. */
function PictureTile({
  src,
  label,
  picked,
  ratio,
  onClick,
}: {
  src: string;
  label: string;
  picked: boolean;
  ratio: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      className={cn(
        "relative cursor-pointer overflow-hidden rounded-lg border-2 bg-[#0E0E0E] transition-colors",
        picked
          ? "border-[#2D8CEB]"
          : "border-transparent hover:border-[#4A4A4A]",
      )}
      style={{ aspectRatio: ratio }}
    >
      <CoverPicture src={src} />
      <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/80 to-transparent px-1.5 pt-3 pb-1 text-[10px] text-white">
        {label}
      </span>
    </button>
  );
}

/**
 * The template's picture as the user made its cover (4/12/2026, the user: "the template's picture outside should change
 * too"): the cover drawn small — its picture, darkening and words, laid as on the stage — at the project's shape,
 * centred in the box it fills. A template whose cover was never set (or has none) shows CapCut's own picture.
 */
export function CoverThumb({
  template,
  work,
  className,
}: {
  template: CapcutTemplate;
  work: CapcutTemplateWork;
  className?: string;
}) {
  if (!template.cover || !work.cover)
    return template.coverUrl ? (
      <img
        src={template.coverUrl}
        alt=""
        loading="lazy"
        className={cn("size-full object-cover", className)}
      />
    ) : null;
  return <MadeCover template={template} work={work} className={className} />;
}

const noWork = () => undefined;

/** Longest side of the cover picture sent to CapCut (CapCut's own renders are 720 × 1280). */
const COVER_IMAGE_LONG = 1280;

/** The cover's picture (an image, else a video's frame at 0.5 s, as the project gets), or null when it can't be read. */
async function coverSource(src: string): Promise<CanvasImageSource | null> {
  const image = new Image();
  image.src = src;
  const ok = await image.decode().then(
    () => true,
    () => false,
  );
  if (ok) return image;
  const video = document.createElement("video");
  video.muted = true;
  video.preload = "auto";
  video.src = src;
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve(null), 10_000);
    video.onloadedmetadata = () => {
      video.currentTime = Math.min(0.5, video.duration || 0);
    };
    video.onseeked = () => {
      window.clearTimeout(timer);
      resolve(video);
    };
    video.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
  });
}

/** One laid line painted as `CoverWords` shows it: box centred on its point (or anchored on an edge), 1em rows. */
function paintLine(
  ctx: CanvasRenderingContext2D,
  line: DrawnLine,
  width: number,
  height: number,
) {
  const px = line.size * width;
  const rows = line.text.split("\n");
  const boxW = line.width * width;
  const boxH = rows.length * px;
  ctx.save();
  ctx.font = `${line.italic ? "italic " : ""}${px}px ${line.fontId ? `"capcut-${line.fontId}", ` : ""}sans-serif`;
  ctx.letterSpacing = line.spacing ? `${line.spacing * px}px` : "0px";
  const edge =
    line.align === "left" ? boxW / 2 : line.align === "right" ? -boxW / 2 : 0;
  ctx.translate(line.x * width + edge, line.y * height);
  ctx.rotate((line.rotation * Math.PI) / 180);
  ctx.textAlign = line.align ?? "center";
  ctx.textBaseline = "alphabetic";
  const x =
    line.align === "left" ? -boxW / 2 : line.align === "right" ? boxW / 2 : 0;
  // A row's words sit in its 1em box as CSS puts them: the font's ascent + descent centred in it.
  const metrics = ctx.measureText("Hg");
  const ascent = metrics.fontBoundingBoxAscent;
  const descent = metrics.fontBoundingBoxDescent;
  const shadows = [
    ...(line.shadow ? [{ blur: 0.12 * px, color: "rgba(0,0,0,0.75)" }] : []),
    ...(line.glow
      ? [
          { blur: 0.12 * px, color: line.glow },
          { blur: 0.3 * px, color: line.glow },
        ]
      : []),
  ];
  ctx.fillStyle = line.color;
  ctx.lineJoin = "round";
  if (line.stroke) {
    ctx.strokeStyle = line.stroke.color;
    ctx.lineWidth = line.stroke.width * 2 * px;
  }
  rows.forEach((row, i) => {
    const y = -boxH / 2 + i * px + (px - (ascent + descent)) / 2 + ascent;
    for (const shadow of shadows) {
      ctx.shadowColor = shadow.color;
      ctx.shadowBlur = shadow.blur;
      if (line.stroke) ctx.strokeText(row, x, y);
      ctx.fillText(row, x, y);
    }
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    // The outline under the letters (`paint-order: stroke fill`).
    if (line.stroke) ctx.strokeText(row, x, y);
    ctx.fillText(row, x, y);
  });
  ctx.restore();
}

/**
 * The cover as the page shows it, drawn to a JPEG for CapCut (4/12/2026, the user: "updated CapCut but the cover
 * didn't change"): CapCut shows the project by a picture it makes only when the cover is edited in CapCut. Null when
 * the template has no cover of its own to lay.
 */
// oxlint-disable-next-line only-export-components -- the page sends CapCut the cover this file draws
export async function renderCover(
  template: CapcutTemplate,
  work: CapcutTemplateWork,
  /** The picture's long side (px): CapCut's copy is 1280, a download 1920. */
  long = COVER_IMAGE_LONG,
): Promise<CapcutCoverImage | null> {
  if (!template.cover) return null;
  await Promise.all(coverFontIds(coverLayout(template, work)).map(loadFont));
  // Laid again with every font in: the words are fitted by their real widths.
  const lay = coverLayout(template, work);
  const width = Math.round(lay.ratio >= 1 ? long : long * lay.ratio);
  const height = Math.round(lay.ratio >= 1 ? long / lay.ratio : long);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, width, height);
  const source = lay.picture ? await coverSource(lay.picture) : null;
  if (source) {
    const w =
      source instanceof HTMLVideoElement
        ? source.videoWidth
        : (source as HTMLImageElement).naturalWidth;
    const h =
      source instanceof HTMLVideoElement
        ? source.videoHeight
        : (source as HTMLImageElement).naturalHeight;
    if (w && h) {
      // Filling the frame, centred (`object-cover`).
      const k = Math.max(width / w, height / h);
      ctx.drawImage(
        source,
        (width - w * k) / 2,
        (height - h * k) / 2,
        w * k,
        h * k,
      );
    }
    if (lay.dim > 0) {
      ctx.fillStyle = `rgba(0,0,0,${lay.dim})`;
      ctx.fillRect(0, 0, width, height);
    }
  }
  for (const line of lay.drawn) paintLine(ctx, line, width, height);
  return { data: canvas.toDataURL("image/jpeg", 0.9), width, height };
}

function MadeCover({
  template,
  work,
  className,
}: {
  template: CapcutTemplate;
  work: CapcutTemplateWork;
  className?: string;
}) {
  const m = useCoverModel(template, work, noWork, null, noWork);
  return (
    <span
      className={cn(
        "relative block size-full overflow-hidden bg-black",
        className,
      )}
    >
      <span
        className="@container absolute start-0 top-1/2 block w-full -translate-y-1/2 overflow-hidden"
        style={{ aspectRatio: m.ratio }}
      >
        {m.picture ? <CoverPicture src={m.picture} /> : null}
        {m.picture && m.dim > 0 ? (
          <span
            className="absolute inset-0 bg-black"
            style={{ opacity: m.dim }}
          />
        ) : null}
        {m.drawn.map((line, i) => (
          <CoverWords key={i} line={line} />
        ))}
      </span>
    </span>
  );
}

/** The cover's picture filling the frame (a video shows its frame at 0.5 s, as the project gets). */
function CoverPicture({ src }: { src: string }) {
  const [video, setVideo] = useState(false);
  return video ? (
    <video
      src={`${src}#t=0.5`}
      muted
      preload="metadata"
      className="absolute inset-0 size-full object-cover"
    />
  ) : (
    <img
      src={src}
      alt=""
      onError={() => setVideo(true)}
      className="absolute inset-0 size-full object-cover"
    />
  );
}

/**
 * One line placed as CapCut does: its box (the line's width, the words broken into rows inside it) centred on its
 * point — or starting / ending there when lined up left / right — its size a share of the frame's width. Picked, its
 * box shows a handle on each side to make it wider or narrower.
 */
function CoverWords({
  line,
  selected,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onStretchDown,
  onStretchMove,
  onStretchUp,
  onEdit,
}: {
  line: DrawnLine;
  selected?: boolean;
  onPointerDown?: (e: React.PointerEvent<HTMLElement>) => void;
  onPointerMove?: (e: React.PointerEvent<HTMLElement>) => void;
  onPointerUp?: () => void;
  onStretchDown?: (
    side: "start" | "end",
    e: React.PointerEvent<HTMLElement>,
  ) => void;
  onStretchMove?: (e: React.PointerEvent<HTMLElement>) => void;
  onStretchUp?: () => void;
  /** Double-click: the words typed right on the cover (Enter keeps them, Esc leaves them). */
  onEdit?: (text: string) => void;
}) {
  // The words as they were when editing started (null = not editing).
  const [editing, setEditing] = useState<string | null>(null);
  const box = useRef<HTMLSpanElement>(null);
  // The words being typed live in their own element whose text React never renders (it is written once here), so
  // typing — or Esc — never touches nodes React owns (that broke unmounting the cover).
  useEffect(() => {
    const el = box.current;
    if (editing === null || !el) return;
    el.innerText = editing;
    el.focus();
    const range = document.createRange();
    range.selectNodeContents(el);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  }, [editing]);
  const finish = (keep: boolean) => {
    const text = box.current?.innerText.replace(/\n+/g, " ").trim() ?? "";
    setEditing(null);
    if (keep && text && text !== line.words) onEdit?.(text);
  };
  const shadows = [
    line.shadow ? "0 0 0.12em rgba(0,0,0,0.75)" : "",
    line.glow ? `0 0 0.12em ${line.glow}, 0 0 0.3em ${line.glow}` : "",
  ].filter(Boolean);
  const look: React.CSSProperties = {
    left: `${line.x * 100}%`,
    top: `${line.y * 100}%`,
    width: `${line.width * 100}cqw`,
    // A line anchored on its left / right edge starts / ends at x (as CapCut lays it).
    transform: `translate(${line.align === "left" ? "0" : line.align === "right" ? "-100%" : "-50%"}, -50%) rotate(${line.rotation}deg)`,
    fontSize: `${line.size * 100}cqw`,
    fontFamily: line.fontId
      ? `"capcut-${line.fontId}", sans-serif`
      : "sans-serif",
    fontStyle: line.italic ? "italic" : "normal",
    color: line.color,
    textShadow: shadows.length ? shadows.join(", ") : undefined,
    WebkitTextStroke: line.stroke
      ? `${line.stroke.width * 2}em ${line.stroke.color}`
      : undefined,
    paintOrder: "stroke fill",
    letterSpacing: line.spacing ? `${line.spacing}em` : undefined,
    textAlign: line.align ?? "center",
  };
  if (editing !== null)
    return (
      <span
        key="editing"
        ref={box}
        contentEditable
        spellCheck={false}
        onPointerDown={(e) => e.stopPropagation()}
        onBlur={() => finish(true)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            finish(true);
          } else if (e.key === "Escape") finish(false);
          e.stopPropagation();
        }}
        className="absolute cursor-text leading-none whitespace-pre-wrap outline outline-2 outline-offset-[0.12em] outline-[#2D8CEB]"
        style={look}
      />
    );
  return (
    <span
      key="shown"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={onEdit ? () => setEditing(line.words) : undefined}
      className={cn(
        "absolute leading-none whitespace-pre outline-offset-[0.12em]",
        onPointerDown
          ? "cursor-move hover:outline hover:outline-1 hover:outline-[#2D8CEB]/60"
          : "pointer-events-none",
        selected && "outline outline-[1.5px] outline-[#2D8CEB]",
      )}
      style={look}
    >
      {line.text}
      {selected && onStretchDown
        ? (["start", "end"] as const).map((side) => (
            <span
              key={side}
              role="presentation"
              onPointerDown={(e) => onStretchDown(side, e)}
              onPointerMove={onStretchMove}
              onPointerUp={onStretchUp}
              onPointerCancel={onStretchUp}
              className={cn(
                "absolute top-1/2 flex h-full max-h-7 min-h-4 w-3 -translate-y-1/2 cursor-ew-resize items-center justify-center",
                side === "start" ? "-start-1.5" : "-end-1.5",
              )}
            >
              <span className="h-full w-1.5 rounded-full border border-[#2D8CEB] bg-white shadow" />
            </span>
          ))
        : null}
    </span>
  );
}

/** A small cover with a style's lines on the cover's picture; a click lays the style, × removes it from the list. */
function StyleCard({
  label,
  picked,
  ratio,
  picture,
  lines,
  onClick,
  removeLabel,
  onRemove,
}: {
  label: string;
  picked: boolean;
  ratio: number;
  picture: string;
  lines: DrawnLine[];
  onClick: () => void;
  removeLabel?: string;
  onRemove?: () => void;
}) {
  return (
    <div className="group/style relative">
      <button
        type="button"
        onClick={onClick}
        title={label}
        className="flex w-full cursor-pointer flex-col gap-1 text-start"
      >
        <span
          className={cn(
            "@container relative block w-full overflow-hidden rounded-md border-2 bg-[#0E0E0E] transition-colors",
            picked
              ? "border-[#2D8CEB]"
              : "border-transparent group-hover/style:border-[#4A4A4A]",
          )}
          style={{ aspectRatio: ratio }}
        >
          {picture ? (
            <img
              src={picture}
              alt=""
              loading="lazy"
              className="absolute inset-0 size-full object-cover opacity-70"
            />
          ) : null}
          {lines.map((line, i) => (
            <CoverWords key={i} line={line} />
          ))}
        </span>
        <span
          className={cn(
            "truncate text-[10px]",
            picked ? "text-white" : "text-[#8A8A8A]",
          )}
        >
          {label}
        </span>
      </button>
      {onRemove ? (
        <button
          type="button"
          onClick={onRemove}
          title={removeLabel}
          aria-label={removeLabel}
          className="absolute end-1 top-1 grid size-5 cursor-pointer place-items-center rounded-full bg-black/75 text-white opacity-0 transition-opacity group-hover/style:opacity-100 hover:bg-red-500 focus-visible:opacity-100"
        >
          <XIcon className="size-3" />
        </button>
      ) : null}
    </div>
  );
}

/**
 * A line's font: the line's own, or one of the CapCut library fonts that write Vietnamese (`COVER_FONTS`), each shown in
 * its own face with the line's words.
 */
function FontPicker({
  value,
  own,
  ownMissing,
  sample,
  onPick,
  boxed,
}: {
  value: CoverFont | null;
  own: string;
  ownMissing: boolean;
  sample: string;
  onPick: (font: CoverFont | null) => void;
  boxed?: boolean;
}) {
  const t = useTranslations("capcutTemplates.cover");
  const [open, setOpen] = useState(false);
  useCoverFonts(
    open ? Object.values(COVER_FONTS).map((f) => f.resourceId) : [],
  );
  const words = sample.trim().slice(0, 28) || "Chữ Việt";
  const choose = (font: CoverFont | null) => {
    onPick(font);
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        title={t("font")}
        className={cn(
          "min-w-0 cursor-pointer truncate transition-colors",
          boxed
            ? "flex h-8 w-full items-center justify-between gap-2 rounded-md border border-[#2E2E2E] bg-[#1B1B1B] px-2.5 text-start text-[12px] text-white hover:border-[#3A3A3A]"
            : "font-mono flex-1 rounded px-1 text-end text-[10px] text-[#8A8A8A] hover:bg-white/[0.06] hover:text-white",
        )}
      >
        <span
          className="min-w-0 truncate"
          style={
            boxed && value
              ? { fontFamily: `"capcut-${value.resourceId}", sans-serif` }
              : undefined
          }
        >
          {value ? coverFontLabel(value) : own}
          {!value && ownMissing ? ` · ${t("fontMissing")}` : ""}
        </span>
        <span aria-hidden className="shrink-0 text-[10px] opacity-60">
          ▾
        </span>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="custom-scrollbar max-h-80 w-64 overflow-y-auto border border-[#2E2E2E] bg-[#1B1B1B] p-1 text-white"
      >
        <button
          type="button"
          onClick={() => choose(null)}
          className={cn(
            "flex w-full cursor-pointer flex-col items-start rounded-md px-2 py-1.5 text-start transition-colors hover:bg-white/[0.08]",
            !value && "bg-[#2D8CEB]/15",
          )}
        >
          <span className="text-[10px] text-[#8A8A8A]">{t("fontOwn")}</span>
          <span className="truncate text-[13px]">{own}</span>
        </button>
        {Object.values(COVER_FONTS).map((font: CoverFont) => {
          // A font without Vietnamese marks: shown with its own name when the words have marks it can't write.
          const standIn = coverFontById(font.standIn);
          const writes = coverFontFor(font, words) === font;
          return (
            <button
              key={font.resourceId}
              type="button"
              onClick={() => choose(font)}
              className={cn(
                "flex w-full cursor-pointer flex-col items-start rounded-md px-2 py-1.5 text-start transition-colors hover:bg-white/[0.08]",
                value?.resourceId === font.resourceId && "bg-[#2D8CEB]/15",
              )}
            >
              <span className="text-[10px] text-[#8A8A8A]">
                {coverFontLabel(font)}
                {standIn
                  ? ` · ${t("fontStandIn", { font: coverFontLabel(standIn) })}`
                  : ""}
              </span>
              <span
                className="w-full truncate text-[17px] leading-tight"
                style={{
                  fontFamily: `"capcut-${font.resourceId}", sans-serif`,
                }}
              >
                {writes ? words : coverFontLabel(font)}
              </span>
            </button>
          );
        })}
      </PopoverContent>
    </Popover>
  );
}

/** Colours offered first for cover words (white, warm, cold, pastel, black). */
const COVER_COLORS = [
  "#ffffff",
  "#f5e6c8",
  "#ffe14d",
  "#f6d58e",
  "#ff8a00",
  "#ff2d2d",
  "#fe2c55",
  "#ff8fb1",
  "#ff4dd2",
  "#b8a6ff",
  "#2d8ceb",
  "#25f4ee",
  "#2bff88",
  "#a0e7ff",
  "#cfcfcf",
  "#000000",
];

/** A line's colour (of its words, outline or glow): its own, one of {@link COVER_COLORS}, any colour, or none. */
function ColorPicker({
  title,
  short,
  value,
  shown,
  noneLabel,
  ring,
  glow,
  onPick,
}: {
  title: string;
  short: string;
  /** The colour picked for the line ("none" = off), null = the line's own. */
  value: string | null;
  /** What the line shows now ("none" = nothing). */
  shown: string;
  /** Offers "none" (no outline / no glow). */
  noneLabel?: string;
  /** Drawn as an outline ring / a glowing dot. */
  ring?: boolean;
  glow?: boolean;
  onPick: (color: string | null) => void;
}) {
  const t = useTranslations("capcutTemplates.cover");
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        title={title}
        aria-label={title}
        className="flex h-8 w-full cursor-pointer items-center gap-2 rounded-md border border-[#2E2E2E] bg-[#1B1B1B] px-2 text-[11px] text-[#C8C8C8] transition-colors hover:border-[#3A3A3A] hover:text-white"
      >
        <span
          className={cn(
            "size-3.5 rounded-full",
            shown === "none"
              ? "border border-dashed border-white/40"
              : ring
                ? "border-[3px]"
                : "border border-white/40",
          )}
          style={
            shown === "none"
              ? undefined
              : ring
                ? { borderColor: shown }
                : glow
                  ? { background: shown, boxShadow: `0 0 6px ${shown}` }
                  : { background: shown }
          }
        />
        <span className="min-w-0 truncate">{short}</span>
      </PopoverTrigger>
      <PopoverContent
        align="center"
        className="w-56 space-y-2 border border-[#2E2E2E] bg-[#1B1B1B] p-2 text-white"
      >
        <div className="grid grid-cols-8 gap-1.5">
          {COVER_COLORS.map((color) => (
            <button
              key={color}
              type="button"
              title={color}
              aria-label={color}
              onClick={() => {
                onPick(color);
                setOpen(false);
              }}
              className={cn(
                "size-5 cursor-pointer rounded-full border transition-transform hover:scale-110",
                value === color
                  ? "border-[#2D8CEB] ring-2 ring-[#2D8CEB]"
                  : "border-white/30",
              )}
              style={{ background: color }}
            />
          ))}
        </div>
        <div className="flex items-center justify-between gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-[#C8C8C8] hover:text-white">
            <input
              type="color"
              value={/^#[0-9a-f]{6}$/i.test(shown) ? shown : "#ffffff"}
              aria-label={t("colorOther")}
              onChange={(e) => onPick(e.target.value)}
              className="size-6 cursor-pointer rounded border-0 bg-transparent p-0"
            />
            {t("colorOther")}
          </label>
          <span className="flex items-center gap-2">
            {noneLabel && value !== "none" ? (
              <button
                type="button"
                onClick={() => {
                  onPick("none");
                  setOpen(false);
                }}
                className="cursor-pointer text-[11px] text-[#8A8A8A] hover:text-white"
              >
                {noneLabel}
              </button>
            ) : null}
            {value ? (
              <button
                type="button"
                onClick={() => {
                  onPick(null);
                  setOpen(false);
                }}
                className="cursor-pointer text-[11px] text-[#8A8A8A] hover:text-white"
              >
                {t("colorOwn")}
              </button>
            ) : null}
          </span>
        </div>
      </PopoverContent>
    </Popover>
  );
}
