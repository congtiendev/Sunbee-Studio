import { useTranslations } from "@/i18n";
import { MusicIcon, UndoIcon } from "@/icons";
import { cn } from "@/utils";
import {
  type CapcutTemplate,
  MUSIC_SPEED_MAX,
  MUSIC_SPEED_MIN,
  type TemplateMusic,
} from "@shared/capcut-templates";
import { useState, type ReactNode } from "react";
import { timecode } from "./clock";
import { MusicDialog } from "./music-dialog";

/**
 * The background music in the audio tab (4/12/2026): the template's own sound or one picked from the library /
 * uploaded, its level and speed (9/12/2026: both written into the CapCut project and read back from it), and where it
 * sits (dragged and trimmed on the timeline). "Đổi nhạc" opens the library.
 */
export function MusicSection({
  template,
  music,
  selected,
  onMusic,
}: {
  template: CapcutTemplate;
  music: TemplateMusic | null;
  /** The music is the clip selected on the timeline. */
  selected: boolean;
  onMusic: (music: TemplateMusic | null) => void;
}) {
  const t = useTranslations("capcutTemplates.audio");
  const [picking, setPicking] = useState(false);
  const hasSound = Boolean(template.soundUrl);
  const percent = Math.round((music?.volume ?? 1) * 100);
  const speed = music?.speed ?? 1;
  // The template's own sound changed in level or speed becomes a `music` with `own` (laid as one track).
  const base: TemplateMusic | null =
    music ?? (hasSound ? { fileId: "", own: true, volume: 1 } : null);
  const setSpeed = (value: number) => {
    if (!base) return;
    const { speed: _old, ...rest } = base;
    onMusic(Math.abs(value - 1) < 0.001 ? rest : { ...rest, speed: value });
  };

  return (
    <section className="space-y-3">
      <Label>{t("musicHead")}</Label>
      <div
        className={cn(
          "space-y-3 rounded-lg border bg-[#1B1B1B] p-3 transition-colors",
          selected ? "border-[#A78BFA]" : "border-[#2A2A2A]",
        )}
      >
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-[#5B3FA8] text-[#DDD6FE]">
            <MusicIcon className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-white">
              {music && !music.own
                ? music.name || t("picked")
                : hasSound
                  ? t("templateOwn")
                  : t("none")}
            </p>
            <p className="font-mono truncate text-[10px] text-[#7A7A7A] tabular-nums">
              {music
                ? `${timecode(music.startMs ?? 0)}${
                    music.lengthMs
                      ? ` → ${timecode((music.startMs ?? 0) + music.lengthMs)}`
                      : ""
                  }`
                : t("templateHint")}
            </p>
          </div>
          {music ? (
            <button
              type="button"
              title={t("reset")}
              aria-label={t("reset")}
              onClick={() => onMusic(null)}
              className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-[#8A8A8A] transition-colors hover:bg-white/[0.06] hover:text-white"
            >
              <UndoIcon className="size-3.5" />
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setPicking(true)}
            className="h-7 shrink-0 cursor-pointer rounded-md bg-white/[0.06] px-2.5 text-[11px] font-medium text-white transition-colors hover:bg-white/[0.1]"
          >
            {music || hasSound ? t("change") : t("add")}
          </button>
        </div>
        {base ? (
          <div className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-2.5">
            <span className="text-[11px] text-[#9A9A9A]">{t("volume")}</span>
            <input
              type="range"
              min={0}
              max={200}
              step={5}
              value={percent}
              onChange={(e) =>
                onMusic({ ...base, volume: Number(e.target.value) / 100 })
              }
              aria-label={t("volume")}
              className="h-1 w-full cursor-pointer accent-[#A78BFA]"
            />
            <span className="font-mono w-12 rounded bg-[#141414] py-0.5 text-center text-[11px] text-white tabular-nums">
              {percent}%
            </span>
            <span className="text-[11px] text-[#9A9A9A]">{t("speed")}</span>
            <input
              type="range"
              min={MUSIC_SPEED_MIN}
              max={MUSIC_SPEED_MAX}
              step={0.05}
              value={Math.min(
                MUSIC_SPEED_MAX,
                Math.max(MUSIC_SPEED_MIN, speed),
              )}
              onChange={(e) => setSpeed(Number(e.target.value))}
              onDoubleClick={() => setSpeed(1)}
              aria-label={t("speed")}
              title={t("speedHint")}
              className="h-1 w-full cursor-pointer accent-[#A78BFA]"
            />
            <button
              type="button"
              title={t("speedReset")}
              onClick={() => setSpeed(1)}
              className={cn(
                "font-mono w-12 cursor-pointer rounded bg-[#141414] py-0.5 text-center text-[11px] tabular-nums transition-colors hover:bg-white/[0.08]",
                speed === 1 ? "text-white" : "text-[#C4B5FD]",
              )}
            >
              {Number(speed.toFixed(2))}×
            </button>
          </div>
        ) : null}
        {base ? (
          <p className="text-[10px] text-[#6A6A6A]">{t("syncHint")}</p>
        ) : null}
        {music ? (
          <p className="text-[10px] text-[#6A6A6A]">{t("dragHint")}</p>
        ) : null}
      </div>
      <MusicDialog
        open={picking}
        onOpenChange={setPicking}
        onPick={(asset) => {
          // A new file starts at 0 and plays whole (its old place belonged to the old file).
          onMusic({
            fileId: asset.fileId,
            volume: music?.volume ?? 1,
            name: asset.name,
            ...(music?.speed ? { speed: music.speed } : {}),
          });
          setPicking(false);
        }}
      />
    </section>
  );
}

export function Label({ children }: { children: ReactNode }) {
  return (
    <span className="text-[10px] font-semibold tracking-wider text-[#7A7A7A] uppercase">
      {children}
    </span>
  );
}
