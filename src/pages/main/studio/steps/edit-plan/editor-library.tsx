import { useTranslations } from "@/i18n";
import { categoryStyle } from "@/pages/main/library/sound-effects/category-style";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils";
import type { SystemSound } from "@shared/types";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  MusicGlyph,
  PauseGlyph,
  PlayGlyph,
  PlusGlyph,
  SearchGlyph,
  SoundGlyph,
} from "./editor-icons";
import { EdInput, IconButton } from "./editor-ui";
import { SOUND_DRAG_TYPE } from "@/components/shared/agent-editor/editor-stage";

const ROWS = 120;
/** The Sound library's filter pills, in the editor's dark. */
const PILL_ON = "bg-white text-gray-900";
const PILL_OFF = "bg-white/[0.06] text-gray-300 hover:bg-white/[0.1]";
const clock = (sec: number) =>
  `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;

/**
 * The media bin (left panel): Sunbee's sound library to browse, listen to and put on the timeline at the
 * playhead, and the music tracks to swap the bed for. Like a video editor's "Audio" tab.
 */
export default function EditorLibrary({
  sounds,
  musicId,
  onAddSound,
  onCarry,
  onUseMusic,
  lockTab,
  startCategory = "",
}: {
  sounds: SystemSound[];
  /** The music track staged to replace the bed (highlighted). */
  musicId?: string;
  onAddSound: (sound: SystemSound) => void;
  /** A sound taken up to be dropped on the timeline (true), and let go (false). */
  onCarry?: (carrying: boolean) => void;
  onUseMusic: (sound: SystemSound) => void;
  /** Show only this tab (the caller knows whether it wants a sound or a music track). */
  lockTab?: "sound" | "music";
  /** The category open at first (the caller knows what is looked for). */
  startCategory?: string;
}) {
  const t = useTranslations("videoStudio.editPlan.editor.library");
  const [pickedTab, setTab] = useState<"sound" | "music">("sound");
  const tab = lockTab ?? pickedTab;
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState(startCategory);
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playingId, setPlayingId] = useState("");

  useEffect(
    () => () => {
      audio.current?.pause();
    },
    [],
  );

  const categories = useMemo(
    () => [
      ...new Set(
        sounds.filter((s) => s.category !== "music").map((s) => s.category),
      ),
    ],
    [sounds],
  );
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sounds.filter(
      (s) =>
        (tab === "music"
          ? s.category === "music" && s.duration >= 30
          : s.category !== "music" && (!category || s.category === category)) &&
        (!q || s.name.toLowerCase().includes(q)),
    );
  }, [sounds, tab, category, query]);

  const listen = (id: string) => {
    audio.current?.pause();
    if (playingId === id) {
      setPlayingId("");
      return;
    }
    const el = new Audio(apiClient.assets.systemSounds.audioUrl(id));
    el.onended = () => setPlayingId("");
    el.onpause = () => {
      if (audio.current === el) setPlayingId("");
    };
    audio.current = el;
    setPlayingId(id);
    void el.play();
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-2.5 p-3">
      <div className={cn("flex gap-1.5", lockTab && "hidden")}>
        {(
          [
            ["sound", SoundGlyph, t("sounds")],
            ["music", MusicGlyph, t("music")],
          ] as const
        ).map(([key, Icon, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={tab === key}
            onClick={() => setTab(key)}
            className={cn(
              "flex h-8 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors",
              tab === key ? PILL_ON : PILL_OFF,
            )}
          >
            <Icon className="size-3.5" />
            {label}
          </button>
        ))}
      </div>
      <div className="relative">
        <SearchGlyph className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-gray-500" />
        <EdInput
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("search")}
          className="h-9 rounded-full border-transparent bg-white/[0.06] ps-9 focus-visible:border-cyan-400"
        />
      </div>
      {tab === "sound" && (
        <div className="flex flex-wrap gap-1">
          {["", ...categories].map((c) => (
            <button
              key={c || "all"}
              type="button"
              aria-pressed={category === c}
              onClick={() => setCategory(c)}
              className={cn(
                "h-6 cursor-pointer rounded-full px-2.5 text-[11px] font-medium transition-colors",
                category === c ? PILL_ON : PILL_OFF,
              )}
            >
              {c || t("all")}
            </button>
          ))}
        </div>
      )}
      <p className="px-1 text-xs text-gray-500">
        {tab === "sound" ? t("hintSound") : t("hintMusic")}
      </p>
      <ul className="-mx-1 min-h-0 flex-1 space-y-0.5 overflow-y-auto px-1">
        {list.slice(0, ROWS).map((s) => {
          const { gradient, Icon } = categoryStyle(s.category);
          const playing = playingId === s.id;
          return (
            <li
              key={s.id}
              // A sound can be taken by the pointer and dropped on the editor's timeline, where it should play.
              draggable={tab === "sound"}
              onDragStart={(e) => {
                e.dataTransfer.setData(SOUND_DRAG_TYPE, s.id);
                e.dataTransfer.effectAllowed = "copy";
                onCarry?.(true);
              }}
              onDragEnd={() => onCarry?.(false)}
              className={cn(
                "group flex items-center gap-2.5 rounded-xl px-1.5 py-1.5 transition-colors hover:bg-white/[0.06]",
                tab === "sound" && "cursor-grab active:cursor-grabbing",
                musicId === s.id && "bg-cyan-400/15 hover:bg-cyan-400/20",
              )}
            >
              <IconButton
                title={t("listen")}
                active={playing}
                onClick={() => listen(s.id)}
                className={cn(
                  "relative size-10 shrink-0 overflow-hidden rounded-lg bg-linear-to-br text-white shadow-theme-xs hover:text-white",
                  gradient,
                )}
              >
                {playing ? (
                  <PauseGlyph className="size-4" />
                ) : (
                  <>
                    <Icon className="size-4 transition-opacity group-hover:opacity-0" />
                    <PlayGlyph className="absolute size-4 opacity-0 transition-opacity group-hover:opacity-100" />
                  </>
                )}
              </IconButton>
              <div className="min-w-0 flex-1">
                <p
                  className={cn(
                    "truncate text-sm font-medium text-gray-100",
                    playing && "text-cyan-300",
                  )}
                  title={s.name}
                >
                  {s.name}
                </p>
                <p className="mt-0.5 truncate text-xs text-gray-500">
                  {tab === "sound" ? `${s.category} · ` : ""}
                  {clock(s.duration)}
                </p>
              </div>
              <IconButton
                title={tab === "sound" ? t("addAtPlayhead") : t("useMusic")}
                onClick={() => (tab === "sound" ? onAddSound(s) : onUseMusic(s))}
                className="shrink-0 rounded-full bg-white/[0.06] hover:bg-white/[0.12]"
              >
                <PlusGlyph className="size-4" />
              </IconButton>
            </li>
          );
        })}
        {list.length === 0 && (
          <li className="p-3 text-center text-xs text-gray-500">{t("none")}</li>
        )}
        {list.length > ROWS && (
          <li className="p-2 text-center text-xs text-gray-500">
            {t("narrow", { count: list.length - ROWS })}
          </li>
        )}
      </ul>
    </div>
  );
}
