import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import { Select as SelectPrimitive } from "@base-ui/react/select";
import {
  CheckIcon,
  ChevronDownIcon,
  InfoCircleIcon,
  MicrophoneIcon,
  PlayIcon,
  PlusIcon,
  TrashBinIcon,
  UndoIcon,
} from "@/icons";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils";
import type {
  CapcutTemplate,
  TemplateVoice,
  TemplateVoiceLine,
} from "@shared/capcut-templates";
import {
  DUCK_DB,
  DUCK_DB_MAX,
  DUCK_DB_MIN,
  duckDbOf,
  voiceBalance,
} from "@shared/capcut-templates";
import { VOICE_TONE_SPECS, VOICE_TONES } from "@shared/voice-tones";
import type { VoiceProfile } from "@shared/types";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { audioWithGain, setLevel } from "./audio-gain";
import { timecode } from "./clock";
import { isReading, readTake, takeUrl, useTakes } from "./work";

const MAX_LINE = 600;

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** A voice's round badge: its first letter on a colour of its own (the same voice, the same colour). */
function VoiceBadge({
  name,
  size = "md",
}: {
  name: string;
  size?: "sm" | "md";
}) {
  const hues = [
    "#1D5C58",
    "#5B3FA8",
    "#2B4A86",
    "#7A3E2B",
    "#2F6B3A",
    "#7A2E5A",
  ];
  const hue =
    hues[
      Array.from({ length: name.length }, (_, i) => name.charCodeAt(i)).reduce(
        (n, c) => n + c,
        0,
      ) % hues.length
    ];
  return (
    <span
      style={{ background: hue }}
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full font-semibold text-white/90",
        size === "md" ? "size-9 text-sm" : "size-7 text-xs",
      )}
    >
      {name.trim().charAt(0).toUpperCase() || (
        <MicrophoneIcon className="size-4" />
      )}
    </span>
  );
}

/**
 * The voice picker (4/12/2026, the user: redesign the system drop-down): the picked voice as a card (badge, name,
 * kind) opening a dark list of the library's voices, each with its badge and a check on the picked one.
 */
function VoicePicker({
  profiles,
  value,
  onChange,
  label,
}: {
  profiles: VoiceProfile[];
  value: string;
  onChange: (id: string) => void;
  label: string;
}) {
  const t = useTranslations("capcutTemplates.voice");
  const picked = profiles.find((p) => p.id === value) ?? null;
  const kind = (p: VoiceProfile) =>
    p.presetVoiceId ? t("kindPreset") : t("kindCloned");
  return (
    <SelectPrimitive.Root
      value={value}
      onValueChange={(id) => {
        if (typeof id === "string" && id) onChange(id);
      }}
    >
      <SelectPrimitive.Trigger
        aria-label={label}
        className="group flex w-full cursor-pointer items-center gap-3 rounded-lg border border-[#2E2E2E] bg-[#1B1B1B] p-2.5 text-start transition-colors outline-none hover:border-[#3E3E3E] focus-visible:border-[#2D8CEB] data-popup-open:border-[#4FD1C5]"
      >
        <VoiceBadge name={picked?.name ?? "?"} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium text-white">
            {picked?.name ?? t("pickVoice")}
          </span>
          <span className="block truncate text-[10px] text-[#7A7A7A]">
            {picked ? kind(picked) : "\u00a0"}
          </span>
        </span>
        <ChevronDownIcon className="size-4 shrink-0 text-[#8A8A8A] transition-transform group-data-popup-open:rotate-180" />
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Positioner
          side="bottom"
          align="start"
          sideOffset={6}
          alignItemWithTrigger={false}
          className="isolate z-99999 outline-none"
        >
          <SelectPrimitive.Popup className="custom-scrollbar max-h-[min(22rem,var(--available-height))] w-(--anchor-width) overflow-y-auto rounded-lg border border-[#2E2E2E] bg-[#1B1B1B] p-1 shadow-[0_12px_32px_rgba(0,0,0,0.55)] outline-none">
            <SelectPrimitive.List className="flex flex-col gap-0.5 outline-none">
              {profiles.map((p) => (
                <SelectPrimitive.Item
                  key={p.id}
                  value={p.id}
                  className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-start outline-none select-none data-highlighted:bg-white/[0.06] data-selected:bg-[#4FD1C5]/10"
                >
                  <VoiceBadge name={p.name} size="sm" />
                  <span className="min-w-0 flex-1">
                    <SelectPrimitive.ItemText className="block truncate text-xs font-medium text-[#E5E5E5]">
                      {p.name}
                    </SelectPrimitive.ItemText>
                    <span className="block truncate text-[10px] text-[#6A6A6A]">
                      {kind(p)}
                    </span>
                  </span>
                  <SelectPrimitive.ItemIndicator className="text-[#4FD1C5]">
                    <CheckIcon className="size-3.5" />
                  </SelectPrimitive.ItemIndicator>
                </SelectPrimitive.Item>
              ))}
            </SelectPrimitive.List>
          </SelectPrimitive.Popup>
        </SelectPrimitive.Positioner>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}

/** A small label over a group of controls. */
function Label({ children }: { children: ReactNode }) {
  return (
    <span className="text-[10px] font-semibold tracking-wider text-[#7A7A7A] uppercase">
      {children}
    </span>
  );
}

/**
 * The voice laid over the template (4/12/2026, the user: "type the words to insert as a voice, set the voice's level,
 * pick the segment where it comes in"; redesigned the same day): one voice from the library and its level on top,
 * then one card per line — when it comes in (a segment of the main track, or a typed second), its words, listen and
 * remove. "Nghe" reads a line so the stage's preview plays it in place.
 */
export function VoicePanel({
  template,
  voice,
  selected,
  onVoice,
}: {
  template: CapcutTemplate;
  voice: TemplateVoice | null;
  /** The clip selected on the timeline: its line's card is marked and scrolled into view. */
  selected: string | null;
  onVoice: (voice: TemplateVoice | null) => void;
}) {
  const t = useTranslations("capcutTemplates.voice");
  useTakes();
  const [profiles, setProfiles] = useState<VoiceProfile[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const player = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    let active = true;
    apiClient.voiceover
      .list()
      .then(
        (list) =>
          active &&
          setProfiles(list.filter((p) => p.presetVoiceId || p.sampleFileId)),
      )
      .catch((err) => active && setError(errorMessage(err)));
    return () => {
      active = false;
    };
  }, []);

  // A voice saved without a voice picked (a line added on the timeline, or before the list came): the shown one is
  // written into the work — else the preview plays nothing, ducks nothing, and the project leaves the voice out.
  useEffect(() => {
    if (!voice || !profiles?.length) return;
    if (!profiles.some((p) => p.id === voice.profileId))
      onVoice({ ...voice, profileId: profiles[0].id });
  }, [voice, profiles, onVoice]);

  const main = template.segments.filter((s) => s.track === 0);
  const profileId = voice?.profileId || profiles?.[0]?.id || "";
  const current: TemplateVoice = voice ?? {
    profileId,
    volume: 1,
    lines: [],
  };
  const speed = current.speed ?? 1;
  const pause = current.pause ?? 1;
  const toneReverb = VOICE_TONE_SPECS[current.tone ?? "natural"].reverb;
  const reverb = current.reverb ?? toneReverb;
  const duckDb = duckDbOf(current.duckDb);
  const set = (next: Partial<TemplateVoice>) =>
    onVoice({ ...current, profileId, ...next });
  const setLine = (id: string, next: Partial<TemplateVoiceLine>) =>
    set({
      lines: current.lines.map((l) => (l.id === id ? { ...l, ...next } : l)),
    });

  const addLine = () => {
    const used = new Set(current.lines.map((l) => l.segment));
    const segment = main.findIndex((_, i) => !used.has(i));
    const at = segment >= 0 ? segment : 0;
    set({
      lines: [
        ...current.lines,
        {
          id: crypto.randomUUID(),
          text: "",
          startMs: main[at]?.startMs ?? 0,
          ...(main.length ? { segment: at } : {}),
        },
      ],
    });
  };

  /** Plays a line's take, read first if needed; `fresh` = read it anew (the kept read went wrong). */
  const listen = async (line: TemplateVoiceLine, fresh = false) => {
    if (!profileId || !line.text.trim()) return;
    setError(null);
    try {
      const url = await readTake(profileId, line.text, current, fresh);
      player.current?.pause();
      const audio = audioWithGain(url);
      setLevel(audio, voiceBalance(current.volume).voice);
      player.current = audio;
      await audio.play();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const readAll = () =>
    Promise.all(
      current.lines
        .filter((l) => l.text.trim())
        .map((l) => readTake(profileId, l.text, current)),
    ).catch((err) => setError(errorMessage(err)));

  const unread = current.lines.filter(
    (l) => l.text.trim() && profileId && !takeUrl(profileId, l.text, current),
  ).length;
  const percent = Math.round(current.volume * 100);
  /** A new speed: the lines' trims (times on the sped-up take) scale with it so the same words stay in. */
  const setSpeed = (next: number) => {
    const ratio = speed / next;
    const scale = (ms: number | undefined) =>
      ms === undefined ? undefined : Math.round(ms * ratio);
    set({
      speed: next === 1 ? undefined : next,
      lines: current.lines.map((l) => ({
        ...l,
        inMs: scale(l.inMs),
        lengthMs: scale(l.lengthMs),
      })),
    });
  };

  if (profiles === null && !error) return <Spinner className="size-4" />;
  if (profiles?.length === 0)
    return (
      <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-[#2E2E2E] px-4 py-8 text-center">
        <MicrophoneIcon className="size-6 text-[#5A5A5A]" />
        <p className="text-xs text-[#9A9A9A]">{t("noVoices")}</p>
      </div>
    );

  return (
    <div className="space-y-5">
      {/* The voice and its level */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <Label>{t("voice")}</Label>
          {voice ? (
            <button
              type="button"
              onClick={() => onVoice(null)}
              className="flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-[#8A8A8A] transition-colors hover:bg-red-500/10 hover:text-red-400"
            >
              <TrashBinIcon className="size-3" />
              {t("remove")}
            </button>
          ) : null}
        </div>
        <VoicePicker
          profiles={profiles ?? []}
          value={profileId}
          onChange={(id) => set({ profileId: id })}
          label={t("voice")}
        />
        <div className="space-y-1.5">
          <span className="text-[11px] text-[#9A9A9A]">{t("tone")}</span>
          <div className="grid grid-cols-3 gap-1.5">
            {VOICE_TONES.map((tone) => {
              const on = (current.tone ?? "natural") === tone;
              return (
                <button
                  key={tone}
                  type="button"
                  title={t(`tones.${tone}.hint`)}
                  aria-pressed={on}
                  onClick={() =>
                    set({ tone: tone === "natural" ? undefined : tone })
                  }
                  className={cn(
                    "h-8 cursor-pointer truncate rounded-md border px-2 text-[11px] font-medium transition-colors",
                    on
                      ? "border-[#4FD1C5] bg-[#4FD1C5]/10 text-white"
                      : "border-[#2E2E2E] bg-[#141414] text-[#B5B5B5] hover:border-[#3E3E3E] hover:text-white",
                  )}
                >
                  {t(`tones.${tone}.label`)}
                </button>
              );
            })}
          </div>
          <p className="text-[10px] leading-snug text-[#6A6A6A]">
            {t(`tones.${current.tone ?? "natural"}.hint`)}
          </p>
          {VOICE_TONE_SPECS[current.tone ?? "natural"].pauses ? (
            <div className="grid grid-cols-[auto_1fr_auto] items-center gap-3 pt-1">
              <span className="text-[11px] text-[#9A9A9A]">{t("pause")}</span>
              <input
                type="range"
                min={0}
                max={200}
                step={10}
                value={Math.round(pause * 100)}
                onChange={(e) => {
                  const next = Number(e.target.value) / 100;
                  set({ pause: next === 1 ? undefined : next });
                }}
                title={t("pauseHint")}
                aria-label={t("pause")}
                className="h-1 w-full cursor-pointer accent-[#4FD1C5]"
              />
              <button
                type="button"
                title={t("pauseReset")}
                disabled={pause === 1}
                onClick={() => set({ pause: undefined })}
                className="font-mono w-12 cursor-pointer rounded bg-[#141414] py-0.5 text-center text-[11px] text-white tabular-nums transition-colors enabled:hover:bg-[#2D8CEB]/20 disabled:cursor-default"
              >
                {pause === 0
                  ? t("pauseNone")
                  : t("pauseValue", {
                      seconds: (
                        (VOICE_TONE_SPECS[current.tone ?? "natural"].pauses!
                          .line *
                          pause) /
                        1000
                      )
                        .toFixed(1)
                        .replace(".", ","),
                    })}
              </button>
            </div>
          ) : null}
          <div className="grid grid-cols-[auto_1fr_auto] items-center gap-3">
            <span className="text-[11px] text-[#9A9A9A]">{t("reverb")}</span>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={Math.round(reverb * 100)}
              onChange={(e) => {
                const next = Number(e.target.value) / 100;
                set({ reverb: next === toneReverb ? undefined : next });
              }}
              title={t("reverbHint")}
              aria-label={t("reverb")}
              className="h-1 w-full cursor-pointer accent-[#4FD1C5]"
            />
            <button
              type="button"
              title={t("reverbReset")}
              disabled={current.reverb === undefined}
              onClick={() => set({ reverb: undefined })}
              className="font-mono w-12 cursor-pointer rounded bg-[#141414] py-0.5 text-center text-[11px] text-white tabular-nums transition-colors enabled:hover:bg-[#2D8CEB]/20 disabled:cursor-default"
            >
              {reverb === 0
                ? t("reverbNone")
                : t("volumeValue", { percent: Math.round(reverb * 100) })}
            </button>
          </div>
        </div>
        <div className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-2.5">
          <span className="text-[11px] text-[#9A9A9A]">{t("volume")}</span>
          <input
            type="range"
            min={0}
            max={200}
            step={5}
            value={percent}
            onChange={(e) => set({ volume: Number(e.target.value) / 100 })}
            aria-label={t("volume")}
            className="h-1 w-full cursor-pointer accent-[#4FD1C5]"
          />
          <span className="font-mono w-12 rounded bg-[#141414] py-0.5 text-center text-[11px] text-white tabular-nums">
            {t("volumeValue", { percent })}
          </span>
          {percent > 100 ? (
            <p className="col-span-3 -mt-1 text-[10px] text-[#6A6A6A]">
              {t("volumeBoost", {
                db: Math.round(20 * Math.log10(percent / 100)),
              })}
            </p>
          ) : null}
          <span className="text-[11px] text-[#9A9A9A]">{t("speed")}</span>
          <input
            type="range"
            min={50}
            max={200}
            step={5}
            value={Math.round(speed * 100)}
            onChange={(e) => setSpeed(Number(e.target.value) / 100)}
            aria-label={t("speed")}
            className="h-1 w-full cursor-pointer accent-[#4FD1C5]"
          />
          <button
            type="button"
            title={t("speedReset")}
            disabled={speed === 1}
            onClick={() => setSpeed(1)}
            className="font-mono w-12 cursor-pointer rounded bg-[#141414] py-0.5 text-center text-[11px] text-white tabular-nums transition-colors enabled:hover:bg-[#2D8CEB]/20 disabled:cursor-default"
          >
            {t("speedValue", { speed: speed.toFixed(2).replace(".", ",") })}
          </button>
        </div>
        <div className="space-y-2.5 rounded-md bg-white/[0.03] px-2.5 py-2">
          <label className="flex cursor-pointer items-center justify-between gap-3">
            <span className="min-w-0">
              <span className="block text-[11px] font-medium text-white">
                {t("duck")}
              </span>
              <span className="block text-[10px] text-[#7A7A7A]">
                {t("duckHint")}
              </span>
            </span>
            <input
              type="checkbox"
              checked={current.duck !== false}
              onChange={(e) =>
                set({ duck: e.target.checked ? undefined : false })
              }
              className="peer sr-only"
            />
            <span
              aria-hidden
              className="relative h-5 w-9 shrink-0 rounded-full bg-[#3A3A3A] transition-colors peer-checked:bg-[#4FD1C5] after:absolute after:start-0.5 after:top-0.5 after:size-4 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-4 rtl:peer-checked:after:-translate-x-4"
            />
          </label>
          {current.duck !== false ? (
            <div className="grid grid-cols-[auto_1fr_auto] items-center gap-3">
              <span className="text-[11px] text-[#9A9A9A]">
                {t("duckDepth")}
              </span>
              <input
                type="range"
                min={-DUCK_DB_MAX}
                max={-DUCK_DB_MIN}
                step={1}
                value={-duckDb}
                onChange={(e) =>
                  set({
                    duckDb:
                      -Number(e.target.value) === DUCK_DB
                        ? undefined
                        : -Number(e.target.value),
                  })
                }
                aria-label={t("duckDepth")}
                className="h-1 w-full cursor-pointer accent-[#A78BFA]"
              />
              <button
                type="button"
                title={t("duckReset")}
                disabled={duckDb === DUCK_DB}
                onClick={() => set({ duckDb: undefined })}
                className="font-mono w-12 cursor-pointer rounded bg-[#141414] py-0.5 text-center text-[11px] text-white tabular-nums transition-colors enabled:hover:bg-[#2D8CEB]/20 disabled:cursor-default"
              >
                {t("duckValue", { db: duckDb })}
              </button>
            </div>
          ) : null}
        </div>
      </section>

      {/* The lines */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <Label>{t("linesHead", { count: current.lines.length })}</Label>
          {unread > 0 ? (
            <button
              type="button"
              onClick={() => void readAll()}
              className="flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-[#4BA3FF] transition-colors hover:bg-[#2D8CEB]/10"
            >
              <PlayIcon className="size-3" />
              {t("readAll", { count: unread })}
            </button>
          ) : null}
        </div>

        {current.lines.length === 0 ? (
          <p className="rounded-lg border border-dashed border-[#2E2E2E] px-4 py-5 text-center text-[11px] text-[#7A7A7A]">
            {t("noLines")}
          </p>
        ) : null}

        {current.lines.map((line, i) => {
          const reading = isReading(profileId, line.text, current);
          const read = Boolean(
            line.text.trim() &&
            profileId &&
            takeUrl(profileId, line.text, current),
          );
          return (
            <article
              key={line.id}
              ref={
                selected === line.id
                  ? (el) => el?.scrollIntoView({ block: "nearest" })
                  : undefined
              }
              className={cn(
                "group/line overflow-hidden rounded-lg border bg-[#1B1B1B] transition-colors",
                selected === line.id
                  ? "border-[#4FD1C5]"
                  : "border-[#2A2A2A] focus-within:border-[#3A3A3A]",
              )}
            >
              <header className="flex items-center gap-2 border-b border-[#242424] px-2.5 py-2">
                <span
                  className={cn(
                    "flex size-5 shrink-0 items-center justify-center rounded text-[10px] font-bold tabular-nums",
                    read
                      ? "bg-[#1D5C58] text-[#7FE3D9]"
                      : "bg-white/[0.06] text-[#9A9A9A]",
                  )}
                  title={read ? t("readDone") : t("readNot")}
                >
                  {i + 1}
                </span>
                <span className="font-mono text-[11px] text-[#F5C518] tabular-nums">
                  {timecode(line.startMs)}
                </span>
                <span
                  className="min-w-0 flex-1 truncate text-[11px] text-[#6A6A6A]"
                  title={t("dragOnTimeline")}
                >
                  {t("dragOnTimeline")}
                </span>
                <button
                  type="button"
                  title={t("removeLine")}
                  aria-label={t("removeLine")}
                  onClick={() =>
                    set({
                      lines: current.lines.filter((l) => l.id !== line.id),
                    })
                  }
                  className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-[#6A6A6A] transition-colors hover:bg-red-500/10 hover:text-red-400"
                >
                  <TrashBinIcon className="size-3.5" />
                </button>
              </header>

              <textarea
                value={line.text}
                onChange={(e) => setLine(line.id, { text: e.target.value })}
                placeholder={t("textPlaceholder")}
                rows={3}
                maxLength={MAX_LINE}
                className="block custom-scrollbar w-full resize-none bg-transparent px-2.5 py-2 text-[13px] leading-relaxed text-white outline-none placeholder:text-[#5A5A5A]"
              />

              <footer className="flex items-center justify-between gap-2 px-2.5 pb-2">
                <span className="font-mono text-[10px] text-[#5A5A5A] tabular-nums">
                  {line.text.length}/{MAX_LINE}
                </span>
                {read ? (
                  <button
                    type="button"
                    disabled={reading}
                    title={t("readAgainHint")}
                    onClick={() => void listen(line, true)}
                    className="ms-auto flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2 text-[11px] text-[#9A9A9A] transition-colors hover:bg-white/[0.06] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <UndoIcon className="size-3" />
                    {t("readAgain")}
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={!line.text.trim() || !profileId || reading}
                  onClick={() => void listen(line)}
                  className="flex h-7 cursor-pointer items-center gap-1.5 rounded-md bg-white/[0.06] px-2.5 text-[11px] font-medium text-white transition-colors hover:bg-white/[0.1] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {reading ? (
                    <Spinner className="size-3" />
                  ) : (
                    <PlayIcon className="size-3" />
                  )}
                  {t("listen")}
                </button>
              </footer>
            </article>
          );
        })}

        <button
          type="button"
          onClick={addLine}
          className="flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#3A3A3A] text-xs font-medium text-[#B5B5B5] transition-colors hover:border-[#4FD1C5] hover:bg-[#4FD1C5]/[0.05] hover:text-white"
        >
          <PlusIcon className="size-3.5" />
          {t("addLine")}
        </button>
      </section>

      <p className="flex gap-2 rounded-lg bg-white/[0.03] px-3 py-2.5 text-[11px] leading-relaxed text-[#8A8A8A]">
        <InfoCircleIcon className="mt-0.5 size-3.5 shrink-0" />
        {t("note")}
      </p>
      {error ? <p className="text-xs text-red-400">{error}</p> : null}
    </div>
  );
}
