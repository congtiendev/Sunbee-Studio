import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import { CheckIcon, PlusIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils";
import type { VoicePreset, VoiceProfile } from "@shared/types";
import { useEffect, useRef, useState } from "react";
import { GlassPauseIcon, GlassPlayIcon } from "../player-icons";

const errorMessage = (err: unknown) =>
  err instanceof Error ? err.message : String(err);

/** One voice of the list: one of the user's, or a catalog voice not added yet. */
type Entry =
  | {
      kind: "profile";
      id: string;
      name: string;
      note?: string;
      profile: VoiceProfile;
    }
  | {
      kind: "preset";
      id: string;
      name: string;
      note?: string;
      preset: VoicePreset;
    };

/**
 * Every voice the video can be read in: the user's own voices first (starred first), then the voices of the catalog not
 * added yet — picking one of those adds it to the library and uses it at once. Each can be listened to reading the
 * post's first words before it is picked.
 */
export function VoicePicker({
  voices,
  presets,
  value,
  sample,
  onPick,
  onInstalled,
}: {
  /** The user's voices. */
  voices: VoiceProfile[];
  /** The catalog (installed ones are skipped: they are among `voices`). */
  presets: VoicePreset[];
  /** The picked voice (a profile id). */
  value: string | undefined;
  /** What a voice reads when listened to. */
  sample: string;
  onPick: (profileId: string) => void;
  /** A catalog voice was added to the library. */
  onInstalled: (profile: VoiceProfile) => void;
}) {
  const t = useTranslations("threadsVideo.make.settings.voice");
  const [installing, setInstalling] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mine: Entry[] = [
    ...voices.filter((v) => v.favorite),
    ...voices.filter((v) => !v.favorite),
  ].map((profile) => ({
    kind: "profile",
    id: profile.id,
    name: profile.name,
    profile,
  }));
  const more: Entry[] = presets
    .filter((p) => !p.installed)
    .sort((a, b) => Number(b.language === "vi") - Number(a.language === "vi"))
    .map((preset) => ({
      kind: "preset",
      id: preset.id,
      name: preset.name,
      note:
        preset.language !== "vi"
          ? preset.language.toUpperCase()
          : preset.description,
      preset,
    }));

  const pick = async (entry: Entry) => {
    if (entry.kind === "profile") {
      onPick(entry.id);
      return;
    }
    setInstalling(entry.id);
    setError(null);
    try {
      const profile = await apiClient.voiceover.presets.install(entry.id);
      onInstalled(profile);
      onPick(profile.id);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setInstalling(null);
    }
  };

  // Columns follow the panel's width (a container query: it sits in a narrow side panel).
  const grid = "grid gap-1.5 @md:grid-cols-2 @3xl:grid-cols-3";
  return (
    <div className="flex flex-col gap-3">
      {error && (
        <p className="rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-500 dark:text-red-400">
          {error}
        </p>
      )}
      {mine.length > 0 && (
        <div className={grid}>
          {mine.map((entry) => (
            <VoiceTile
              key={entry.id}
              entry={entry}
              picked={value === entry.id}
              busy={false}
              sample={sample}
              onPick={() => void pick(entry)}
              listen={t("listen")}
            />
          ))}
        </div>
      )}
      {more.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <p className="text-[10px] font-semibold tracking-wide text-[#8A8A8A] uppercase">
            {t("more", { count: more.length })}
          </p>
          <div className={grid}>
            {more.map((entry) => (
              <VoiceTile
                key={entry.id}
                entry={entry}
                picked={false}
                busy={installing === entry.id}
                sample={sample}
                onPick={() => void pick(entry)}
                listen={t("listen")}
                addLabel={t("add")}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** A voice: listen with the round button, pick with the rest of the tile. */
function VoiceTile({
  entry,
  picked,
  busy,
  sample,
  onPick,
  listen,
  addLabel,
}: {
  entry: Entry;
  picked: boolean;
  busy: boolean;
  sample: string;
  onPick: () => void;
  listen: string;
  /** Shown on a catalog voice: picking it adds it first. */
  addLabel?: string;
}) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const url = useRef<string | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "playing">("idle");
  useEffect(
    () => () => {
      audio.current?.pause();
      if (url.current) URL.revokeObjectURL(url.current);
    },
    [],
  );

  const toggle = async () => {
    if (state === "playing") {
      audio.current?.pause();
      return;
    }
    if (!url.current) {
      setState("loading");
      try {
        const blob =
          entry.kind === "profile"
            ? await apiClient.voiceover.preview(entry.id, sample)
            : await apiClient.voiceover.presets.preview(entry.id, sample);
        url.current = URL.createObjectURL(blob);
      } catch {
        setState("idle");
        return;
      }
    }
    const el = new Audio(url.current);
    audio.current = el;
    el.onended = () => setState("idle");
    el.onpause = () => setState("idle");
    setState("playing");
    void el.play().catch(() => setState("idle"));
  };

  return (
    <div
      className={cn(
        "flex items-center gap-2 rounded-lg px-2 py-1.5 transition-colors",
        picked
          ? "bg-[#2D8CEB]/15 ring-1 ring-[#2D8CEB]"
          : "bg-[#222] hover:bg-[#2A2A2A]",
      )}
    >
      <button
        type="button"
        title={listen}
        aria-label={`${listen}: ${entry.name}`}
        onClick={() => void toggle()}
        className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
      >
        {state === "loading" ? (
          <Spinner className="size-3.5" />
        ) : state === "playing" ? (
          <GlassPauseIcon className="size-3" />
        ) : (
          <GlassPlayIcon className="ms-px size-3" />
        )}
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={onPick}
        aria-pressed={picked}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 py-0.5 text-start outline-none disabled:cursor-wait"
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span
            className={cn(
              "truncate text-[13px]",
              picked ? "text-white" : "text-[#D4D4D4]",
            )}
          >
            {entry.name}
          </span>
          {entry.note && (
            <span className="truncate text-[10.5px] text-[#8A8A8A]">
              {entry.note}
            </span>
          )}
        </span>
        {busy ? (
          <Spinner className="size-4 shrink-0" />
        ) : picked ? (
          <CheckIcon className="size-4 shrink-0 text-[#4BA3FF]" />
        ) : addLabel ? (
          <span className="flex shrink-0 items-center gap-0.5 rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[10.5px] text-[#B5B5B5]">
            <PlusIcon className="size-3" />
            {addLabel}
          </span>
        ) : null}
      </button>
    </div>
  );
}
