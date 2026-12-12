import { useTranslations } from "@/i18n";
import { PlusIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils";
import type {
  CapcutTemplate,
  CapcutTemplateWork,
} from "@shared/capcut-templates";
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { pauseVideo, seekVideo, timecode, useVideoClock } from "./clock";
import { isReading, takeFailed, takeUrl, useAutoTakes, useTakes } from "./work";

/** About how fast a Vietnamese line is read (characters a second), for a line not read yet. */
const CHARS_PER_SECOND = 15;
/** A dragged voice clip snaps to a segment edge or the playhead this close (ms). */
const SNAP_MS = 150;
/** A clip is never trimmed shorter than this (ms). */
const MIN_CLIP_MS = 200;
/** The selection key of the background music (voice lines use their ids). */
const MUSIC = "music";
/** Row height (px): a thin timeline. */
const ROW = 30;

/** Seconds between the ruler's labels. */
function majorStep(seconds: number): number {
  for (const step of [1, 2, 5, 10, 15, 30, 60])
    if (seconds / step <= 12) return step;
  return 120;
}

// ---- waveforms of audio files (voice takes, library music), decoded once in the browser ----
const peaksCache = new Map<string, Promise<number[]>>();
function peaksOf(url: string): Promise<number[]> {
  let job = peaksCache.get(url);
  if (!job) {
    job = fetch(url)
      .then((r) => r.arrayBuffer())
      .then(async (bytes) => {
        const ctx = new AudioContext();
        try {
          const audio = await ctx.decodeAudioData(bytes);
          const data = audio.getChannelData(0);
          const count = 400;
          const per = Math.max(1, Math.floor(data.length / count));
          const peaks: number[] = [];
          let top = 0;
          for (let i = 0; i < data.length; i += per) {
            let max = 0;
            for (let j = i; j < Math.min(data.length, i + per); j++)
              max = Math.max(max, Math.abs(data[j]));
            peaks.push(max);
            top = Math.max(top, max);
          }
          return peaks.map((p) => p / (top || 1));
        } finally {
          void ctx.close();
        }
      })
      .catch(() => []);
    peaksCache.set(url, job);
  }
  return job;
}

/** The waveforms of these files, each decoded once. */
function usePeaksOf(urls: (string | null)[]): Record<string, number[]> {
  const [peaks, setPeaks] = useState<Record<string, number[]>>({});
  const key = urls.filter(Boolean).join("|");
  useEffect(() => {
    let active = true;
    for (const url of key.split("|").filter(Boolean))
      void peaksOf(url).then(
        (p) =>
          active && setPeaks((all) => (all[url] ? all : { ...all, [url]: p })),
      );
    return () => {
      active = false;
    };
  }, [key]);
  return peaks;
}

/** A waveform as mirrored bars filling its box: the part of the file from `from` to `to` (shares of its length). */
function Waveform({
  peaks,
  from = 0,
  to = 1,
}: {
  peaks: number[];
  from?: number;
  to?: number;
}) {
  const part = peaks.slice(
    Math.max(0, Math.floor(from * peaks.length)),
    Math.max(1, Math.ceil(Math.min(1, to) * peaks.length)),
  );
  if (!part.length) return null;
  const path = part
    .map((p, i) => {
      const h = Math.max(0.03, p) * 44;
      return `M${i + 0.5} ${50 - h}V${50 + h}`;
    })
    .join("");
  return (
    <svg
      viewBox={`0 0 ${part.length} 100`}
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 size-full opacity-80"
      aria-hidden
    >
      <path
        d={path}
        stroke="currentColor"
        strokeWidth={0.8}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/**
 * A clip's place: where it starts on the timeline, what is trimmed off the file's head, and how much of the file plays
 * (ms) — at `rate` (the music's speed; absent = 1) it lasts `lengthMs / rate` on the timeline.
 */
interface Span {
  startMs: number;
  inMs: number;
  lengthMs: number;
  rate?: number;
}

/** A clip being dragged: by its body (move) or an edge (trim its head / its tail). */
interface Drag {
  key: string;
  mode: "move" | "in" | "out";
  fromX: number;
  from: Span;
  /** The file's whole length (how far the tail can go). */
  fileMs: number;
  moved: boolean;
}

/**
 * A thin timeline under the monitor (4/12/2026). The user: "if it can't edit, just a thin timeline to replace the
 * background music or insert a voice"; "drop what can't be edited"; "click the music to select it, drag it, trim it;
 * the voice too; a click jumps to the Âm thanh tab to change them". The template's clips are CapCut's to edit, so it
 * holds only the background music and the voice lines: a click selects (and opens the audio tab), the body drags to
 * move, the edges trim, snapping to segment edges and the playhead. Click/drag on the ruler or empty row to seek.
 */
export function Timeline({
  template,
  work,
  video,
  selected,
  onSelect,
  onWork,
  onAddLine,
}: {
  template: CapcutTemplate;
  work: CapcutTemplateWork | null;
  video: RefObject<HTMLVideoElement | null>;
  /** The clip selected: "music" or a voice line's id. */
  selected: string | null;
  onSelect: (key: string) => void;
  onWork: (work: CapcutTemplateWork) => void;
  /** A new voice line at this time (the audio tab opens for its words). */
  onAddLine: (startMs: number) => void;
}) {
  const t = useTranslations("capcutTemplates.timeline");
  useTakes();
  const total = Math.max(1, template.durationMs);
  const { now } = useVideoClock(video);
  const [laneW, setLaneW] = useState(800);
  const [templatePeaks, setTemplatePeaks] = useState<number[]>([]);
  const lane = useRef<HTMLDivElement>(null);
  const hasSound = Boolean(template.soundUrl);

  useEffect(() => {
    if (!hasSound) return;
    let active = true;
    apiClient.capcutTemplates
      .waveform(template.id)
      .then((p) => active && setTemplatePeaks(p))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [template.id, hasSound]);

  useEffect(() => {
    const el = lane.current;
    if (!el) return;
    const watch = new ResizeObserver(() => setLaneW(el.clientWidth));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const music = work?.music ?? null;
  const musicUrl = music
    ? music.own
      ? template.soundUrl || null
      : `/api/files/${music.fileId}`
    : hasSound
      ? template.soundUrl
      : null;

  const voice = work?.voice ?? null;
  useAutoTakes(voice);
  const lines = voice?.lines ?? [];
  const urls = lines.map((l) =>
    voice && l.text.trim() ? takeUrl(voice.profileId, l.text, voice) : null,
  );
  const peaks = usePeaksOf([musicUrl, ...urls]);

  // Files' lengths (music, voice takes), read from their metadata.
  const [lengths, setLengths] = useState<Record<string, number>>({});
  const urlKey = [musicUrl, ...urls].join("|");
  useEffect(() => {
    for (const url of urlKey.split("|")) {
      if (!url) continue;
      const audio = new Audio(url);
      audio.preload = "metadata";
      audio.addEventListener("loadedmetadata", () =>
        setLengths((all) =>
          all[url] ? all : { ...all, [url]: audio.duration * 1000 },
        ),
      );
    }
  }, [urlKey]);

  const seek = (ms: number) => seekVideo(video, ms, total);
  const msAt = (clientX: number) => {
    const el = lane.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    return Math.min(
      total,
      Math.max(0, ((clientX - rect.left) / rect.width) * total),
    );
  };
  const scrub = {
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      seek(msAt(e.clientX));
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) seek(msAt(e.clientX));
    },
  };

  const main = template.segments.filter((s) => s.track === 0);
  const edges = [
    0,
    total,
    ...template.segments.flatMap((s) => [s.startMs, s.startMs + s.durationMs]),
  ];
  const snap = (ms: number) =>
    [...edges, now].find((edge) => Math.abs(edge - ms) <= SNAP_MS) ?? ms;
  const pxPerMs = laneW / total;

  // Where each clip is now.
  const musicFileMs = (musicUrl && lengths[musicUrl]) || total;
  // The template's own sound is a clip too: moving/trimming it makes it a `music` with `own`.
  const musicSpan: Span | null = music
    ? (() => {
        const startMs = music.startMs ?? 0;
        const inMs = music.inMs ?? 0;
        const rate = music.speed ?? 1;
        return {
          startMs,
          inMs,
          rate,
          lengthMs:
            music.lengthMs ??
            Math.max(0, Math.min(musicFileMs - inMs, (total - startMs) * rate)),
        };
      })()
    : hasSound
      ? { startMs: 0, inMs: 0, lengthMs: Math.min(musicFileMs, total) }
      : null;
  // A take's length as it plays: the take (already at the voice's speed), else a guess from its words.
  const speed = voice?.speed ?? 1;
  const lineFileMs = (i: number) =>
    (urls[i] && lengths[urls[i]]) ||
    (Math.max(1, lines[i].text.trim().length / CHARS_PER_SECOND) * 1000) /
      speed;
  const lineSpan = (i: number): Span => {
    const line = lines[i];
    const inMs = line.inMs ?? 0;
    return {
      startMs: line.startMs,
      inMs,
      lengthMs: line.lengthMs ?? Math.max(100, lineFileMs(i) - inMs),
    };
  };

  /** Puts a clip at its new place in the work. */
  const place = (key: string, span: Span, trimmed: boolean) => {
    if (!work) return;
    const startMs = Math.round(span.startMs);
    const inMs = Math.round(span.inMs);
    const lengthMs = Math.round(span.lengthMs);
    if (key === MUSIC) {
      const base = music ?? { fileId: "", own: true, volume: 1 };
      onWork({
        ...work,
        music: {
          ...base,
          startMs,
          inMs,
          ...(trimmed || base.lengthMs ? { lengthMs } : {}),
        },
      });
      return;
    }
    if (!voice) return;
    const segment = main.findIndex((s) => s.startMs === startMs);
    onWork({
      ...work,
      voice: {
        ...voice,
        lines: voice.lines.map((l) =>
          l.id === key
            ? {
                ...l,
                startMs,
                segment: segment >= 0 ? segment : undefined,
                inMs: inMs || undefined,
                lengthMs: trimmed || l.lengthMs ? lengthMs : undefined,
              }
            : l,
        ),
      },
    });
  };

  const drag = useRef<Drag | null>(null);
  const grab =
    (key: string, span: Span, fileMs: number, mode: Drag["mode"]) =>
    (e: PointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = {
        key,
        mode,
        fromX: e.clientX,
        from: span,
        fileMs,
        moved: false,
      };
    };
  const follow = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.fromX;
    if (!d.moved && Math.abs(dx) < 3) return;
    d.moved = true;
    const delta = dx / pxPerMs;
    const { startMs, inMs, lengthMs } = d.from;
    // Timeline ms × rate = ms of the file.
    const rate = d.from.rate ?? 1;
    if (d.mode === "move") {
      const at = snap(
        Math.min(total - MIN_CLIP_MS, Math.max(0, startMs + delta)),
      );
      place(d.key, { startMs: at, inMs, lengthMs }, false);
    } else if (d.mode === "in") {
      // The head: later start, more trimmed off the file, shorter.
      const at = snap(startMs + delta);
      const shift = Math.min(
        lengthMs / rate - MIN_CLIP_MS,
        Math.max(-inMs / rate, -startMs, at - startMs),
      );
      place(
        d.key,
        {
          startMs: startMs + shift,
          inMs: inMs + shift * rate,
          lengthMs: lengthMs - shift * rate,
        },
        true,
      );
    } else {
      const end = snap(startMs + lengthMs / rate + delta);
      place(
        d.key,
        {
          startMs,
          inMs,
          lengthMs: Math.min(
            d.fileMs - inMs,
            (total - startMs) * rate,
            Math.max(MIN_CLIP_MS, end - startMs) * rate,
          ),
        },
        true,
      );
    }
  };
  const drop = (key: string) => () => {
    const d = drag.current;
    drag.current = null;
    if (d && !d.moved) onSelect(key);
  };

  const pct = (ms: number) =>
    `${(Math.min(total, Math.max(0, ms)) / total) * 100}%`;
  const major = majorStep(total / 1000);

  /** A clip that drags (body) and trims (edges). */
  const clip = (
    key: string,
    span: Span,
    fileMs: number,
    tone: "music" | "voice",
    label: string,
    peaks: number[],
    dim: boolean,
  ) => (
    <div
      key={key}
      title={`${label}\n${t("clipHint")}`}
      onPointerDown={grab(key, span, fileMs, "move")}
      onPointerMove={follow}
      onPointerUp={drop(key)}
      className={cn(
        "group/clip absolute inset-y-[3px] cursor-grab overflow-hidden rounded-[3px] border active:cursor-grabbing",
        tone === "music"
          ? "border-[#A78BFA]/70 bg-[#5B3FA8] text-[#DDD6FE]"
          : "border-[#4FD1C5]/70 bg-[#1D5C58] text-[#7FE3D9]",
        dim && "border-dashed opacity-60",
        selected === key && "z-10 border-white ring-1 ring-white",
      )}
      style={{
        insetInlineStart: pct(span.startMs),
        width: pct(Math.max(span.lengthMs / (span.rate ?? 1), 1)),
      }}
    >
      <Waveform
        peaks={peaks}
        from={span.inMs / fileMs}
        to={(span.inMs + span.lengthMs) / fileMs}
      />
      <span className="pointer-events-none absolute start-2 top-1/2 max-w-[calc(100%-16px)] -translate-y-1/2 truncate rounded-sm bg-black/50 px-1 text-[10px] leading-4 font-medium whitespace-nowrap text-white">
        {label}
      </span>
      {(["in", "out"] as const).map((mode) => (
        <span
          key={mode}
          title={t(mode === "in" ? "trimIn" : "trimOut")}
          onPointerDown={grab(key, span, fileMs, mode)}
          onPointerMove={follow}
          onPointerUp={drop(key)}
          className={cn(
            "group/edge absolute inset-y-0 z-10 flex w-2.5 cursor-ew-resize items-center justify-center transition-colors",
            mode === "in" ? "start-0" : "end-0",
            selected === key
              ? "bg-white"
              : "bg-white/25 opacity-0 group-hover/clip:opacity-100 hover:bg-white",
          )}
        >
          <span
            className={cn(
              "h-2.5 w-0.5 rounded-full",
              selected === key ? "bg-black/60" : "bg-black/50",
            )}
          />
        </span>
      ))}
    </div>
  );

  return (
    <div
      onPointerDownCapture={(e) => {
        if (e.button === 0) pauseVideo(video);
      }}
      className="flex shrink-0 border-t border-[#262626] bg-[#1A1A1A] text-[#CFCFCF] select-none"
    >
      {/* Track headers */}
      <div className="w-44 shrink-0 border-e border-[#262626] bg-[#1E1E1E] text-[11px]">
        <div className="font-mono flex h-5 items-center border-b border-[#262626] px-2 text-[10px] text-[#F5C518] tabular-nums">
          {timecode(now)}
        </div>
        <Header tone="audio" name="♪" label={t("music")} />
        <Header tone="voice" name="A" label={t("voice")}>
          <HeaderButton label={t("addLine")} onClick={() => onAddLine(now)}>
            <PlusIcon className="size-3" />
          </HeaderButton>
        </Header>
      </div>

      {/* Ruler + rows */}
      <div ref={lane} className="relative min-w-0 flex-1">
        <div
          {...scrub}
          className="relative h-5 cursor-ew-resize border-b border-[#262626] bg-[#1E1E1E]"
        >
          {Array.from(
            { length: Math.floor(total / 1000 / major) + 1 },
            (_, i) => i * major,
          ).map((s) => (
            <span
              key={s}
              className="font-mono absolute bottom-0 h-2.5 border-s border-[#4A4A4A] ps-1 text-[9px] leading-[10px] text-[#7A7A7A] tabular-nums"
              style={{ insetInlineStart: pct(s * 1000) }}
            >
              {s}s
            </span>
          ))}
        </div>

        <div {...scrub}>
          {/* Background music: the picked one (drag/trim), else the template's own (select only) */}
          <Row>
            {musicSpan ? (
              clip(
                MUSIC,
                musicSpan,
                musicFileMs,
                "music",
                music && !music.own
                  ? music.name || t("musicPicked")
                  : t("musicTemplate"),
                (music && !music.own ? peaks[musicUrl ?? ""] : templatePeaks) ??
                  [],
                false,
              )
            ) : (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => onSelect(MUSIC)}
                title={t("musicAdd")}
                className={cn(
                  "absolute inset-y-[3px] start-0 end-px cursor-pointer overflow-hidden rounded-[3px] border text-start",
                  "border-dashed border-[#5A5A5A] text-[#7A7A7A] hover:border-[#A78BFA]",
                  selected === MUSIC && "border-white ring-1 ring-white",
                )}
              >
                <span className="absolute start-1 top-1/2 max-w-[calc(100%-8px)] -translate-y-1/2 truncate rounded-sm bg-black/55 px-1 text-[10px] leading-4 font-medium text-white">
                  {t("musicAdd")}
                </span>
              </button>
            )}
          </Row>

          {/* Voice lines */}
          <Row>
            {lines.map((line, i) =>
              clip(
                line.id,
                lineSpan(i),
                lineFileMs(i),
                "voice",
                !line.text.trim()
                  ? t("emptyLine")
                  : voice && !urls[i]
                    ? isReading(voice.profileId, line.text, voice)
                      ? t("readingLine", { text: line.text.trim() })
                      : takeFailed(voice.profileId, line.text, voice)
                        ? t("lineFailed", { text: line.text.trim() })
                        : t("waitingLine", { text: line.text.trim() })
                    : line.text.trim(),
                peaks[urls[i] ?? ""] ?? [],
                !urls[i],
              ),
            )}
            {lines.length === 0 ? (
              <span className="pointer-events-none absolute inset-0 flex items-center px-2 text-[10px] text-[#5A5A5A]">
                {t("noVoice")}
              </span>
            ) : null}
          </Row>
        </div>

        {/* Playhead */}
        <div
          className="pointer-events-none absolute top-0 bottom-0 z-30 w-px bg-[#F5C518]"
          style={{ insetInlineStart: pct(now) }}
        >
          <span className="absolute top-0 left-1/2 size-2.5 -translate-x-1/2 bg-[#F5C518] [clip-path:polygon(0_0,100%_0,100%_55%,50%_100%,0_55%)]" />
        </div>
      </div>
    </div>
  );
}

function Row({ children }: { children: ReactNode }) {
  return (
    <div
      className="relative border-b border-[#232323] bg-[#141414]"
      style={{ height: ROW }}
    >
      {children}
    </div>
  );
}

function Header({
  tone,
  name,
  label,
  children,
}: {
  tone: "audio" | "voice";
  name: string;
  label: string;
  children?: ReactNode;
}) {
  return (
    <div
      className="flex items-center gap-1.5 border-b border-[#232323] px-2"
      style={{ height: ROW }}
    >
      <span
        className={cn(
          "flex h-[18px] w-5 shrink-0 items-center justify-center rounded-[3px] text-[10px] font-bold text-white",
          tone === "audio" ? "bg-[#5B3FA8]" : "bg-[#1D5C58]",
        )}
      >
        {name}
      </span>
      <span className="min-w-0 flex-1 truncate text-[11px] text-[#B5B5B5]">
        {label}
      </span>
      {children}
    </div>
  );
}

function HeaderButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className="flex h-5 min-w-5 shrink-0 cursor-pointer items-center justify-center rounded px-1 text-[10px] font-medium text-[#B5B5B5] hover:bg-white/[0.08] hover:text-white"
    >
      {children}
    </button>
  );
}
