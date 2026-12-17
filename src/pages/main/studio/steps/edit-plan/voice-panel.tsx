import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress-bar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { RunCursors, type RunJob } from "../../run-cursors";
import { useTranslations } from "@/i18n";
import { MicrophoneIcon, PlayIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils";
import type { VoicePreset, VoiceProfile, VoiceoverLine } from "@shared/types";
import {
  GENRE_DEFAULT_VOICE,
  type VideoFormat,
  type VideoGenre,
} from "@shared/video-format";
import { useEffect, useRef, useState } from "react";

/** One choice in the voice list: a voice already in the library, or a catalog voice installed on first use. */
type VoiceChoice = {
  value: string;
  name: string;
  profileId?: string;
  presetId?: string;
  suggested?: boolean;
};

const PROFILE = "profile:";
const PRESET = "preset:";
/** Scenes read aloud per request — small enough for the bar to move and "Stop" to answer quickly. */
const SCENES_PER_REQUEST = 3;
/** The job of reading the scenes aloud, for the agent cursors. */
const READ_JOBS: RunJob[] = [{ id: "voice", name: "Narrator", member: 0, targets: ["[data-run=voice]"] }];

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Cover gradients of the voice library: the same colour every time for the same voice name. */
const VOICE_COVERS = [
  "from-sky-400 to-indigo-500",
  "from-violet-400 to-fuchsia-500",
  "from-orange-400 to-red-500",
  "from-emerald-400 to-teal-500",
  "from-amber-300 to-orange-400",
  "from-pink-400 to-rose-500",
  "from-cyan-400 to-blue-600",
  "from-lime-400 to-green-600",
];
function coverOf(name: string): string {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return VOICE_COVERS[hash % VOICE_COVERS.length]!;
}

/** "1:23" from milliseconds. */
function clock(ms: number): string {
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/**
 * Step 3's narration: pick a voice, hear it, and read the video's narration
 * aloud scene by scene (the local voice engine). Scenes whose text and voice
 * didn't change keep their audio. When done the plan is rebuilt on the voice.
 */
export default function VoicePanel({
  videoId,
  sceneIndices,
  sampleText,
  onGenerated,
  onBusyChange,
  unvoicedScenes = [],
}: {
  videoId: string;
  /** The scenes to read (the plan's range). */
  sceneIndices: number[];
  /** A line to try the voice on. */
  sampleText: string;
  /** After a run: rebuild the plan on the new audio. */
  onGenerated: () => void;
  onBusyChange?: (busy: boolean) => void;
  /** Scenes of the range with narration but no voice yet: an image video reads them on its own when the step opens. */
  unvoicedScenes?: number[];
}) {
  const t = useTranslations("videoStudio.editPlan.voice");
  const [choices, setChoices] = useState<VoiceChoice[] | null>(null);
  const [choice, setChoice] = useState("");
  const [lines, setLines] = useState<VoiceoverLine[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [progress, setProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [summary, setSummary] = useState<{
    generated: number;
    kept: number;
    totalMs: number;
  } | null>(null);
  const stopRef = useRef(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  /** An image video reads its unvoiced scenes on its own when the step opens (once). */
  const [autoVoice, setAutoVoice] = useState(false);
  const autoStarted = useRef(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiClient.voiceover.list(),
      apiClient.voiceover.presets.list(),
      apiClient.voiceover.narration.list(videoId),
      apiClient.videos.get(videoId),
    ])
      .then(
        ([profiles, presets, voiced, video]: [
          VoiceProfile[],
          VoicePreset[],
          VoiceoverLine[],
          {
            voiceProfileId?: string | null;
            videoFormat?: VideoFormat;
            videoGenre?: VideoGenre | null;
          },
        ]) => {
          if (!active) return;
          const installed = new Set(
            profiles.map((p) => p.presetId).filter(Boolean),
          );
          const list: VoiceChoice[] = [
            ...profiles.map((p) => ({
              value: PROFILE + p.id,
              name: p.name,
              profileId: p.id,
            })),
            ...presets
              .filter((p) => !installed.has(p.id))
              .map((p) => ({
                value: PRESET + p.id,
                name: p.name,
                presetId: p.id,
                suggested: Boolean(p.description),
              })),
          ];
          setChoices(list);
          setLines(voiced);
          // The video's own voice; else its genre's default voice (comedy → Adam), installed or from the
          // catalog; else the first one.
          const current = video.voiceProfileId
            ? PROFILE + video.voiceProfileId
            : "";
          const genreVoice = video.videoGenre
            ? GENRE_DEFAULT_VOICE[video.videoGenre]
            : undefined;
          const genreChoice = genreVoice
            ? (list.find(
                (c) =>
                  c.profileId &&
                  profiles.find((p) => p.id === c.profileId)?.presetId ===
                    genreVoice,
              )?.value ?? PRESET + genreVoice)
            : "";
          setChoice(
            [current, genreChoice].find((v) =>
              list.some((c) => c.value === v),
            ) ??
              list[0]?.value ??
              "",
          );
          setAutoVoice((video.videoFormat ?? "image") === "image");
        },
      )
      .catch((err) => active && setError(errorMessage(err)));
    return () => {
      active = false;
      audioRef.current?.pause();
    };
  }, [videoId]);

  const selected = choices?.find((c) => c.value === choice);
  const busy = progress !== null;

  /** The voice as a library profile, installing a catalog voice the first time it's used. */
  const ensureProfile = async (): Promise<string> => {
    if (!selected) throw new Error(t("pickVoice"));
    if (selected.profileId) return selected.profileId;
    const profile = await apiClient.voiceover.presets.install(
      selected.presetId!,
    );
    const installedChoice = {
      value: PROFILE + profile.id,
      name: profile.name,
      profileId: profile.id,
    };
    setChoices((prev) => [
      installedChoice,
      ...(prev ?? []).filter((c) => c.value !== selected.value),
    ]);
    setChoice(installedChoice.value);
    return profile.id;
  };

  const preview = async () => {
    if (!selected) return;
    setPreviewing(true);
    setError(null);
    try {
      const text = sampleText.slice(0, 200) || t("sampleFallback");
      const blob = selected.profileId
        ? await apiClient.voiceover.preview(selected.profileId, text)
        : await apiClient.voiceover.presets.preview(selected.presetId!, text);
      audioRef.current?.pause();
      const audio = new Audio(URL.createObjectURL(blob));
      audioRef.current = audio;
      await audio.play();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPreviewing(false);
    }
  };

  const generate = async () => {
    if (sceneIndices.length === 0) return;
    setError(null);
    setSummary(null);
    stopRef.current = false;
    onBusyChange?.(true);
    setProgress({ done: 0, total: sceneIndices.length });
    const total = { generated: 0, kept: 0, totalMs: 0 };
    try {
      const voiceProfileId = await ensureProfile();
      for (
        let i = 0;
        i < sceneIndices.length && !stopRef.current;
        i += SCENES_PER_REQUEST
      ) {
        const batch = sceneIndices.slice(i, i + SCENES_PER_REQUEST);
        const result = await apiClient.voiceover.narration.generate(videoId, {
          voiceProfileId,
          fromScene: batch[0],
          toScene: batch[batch.length - 1],
        });
        total.generated += result.generated.length;
        total.kept += result.kept.length;
        total.totalMs += result.totalMs;
        setProgress({
          done: Math.min(i + batch.length, sceneIndices.length),
          total: sceneIndices.length,
        });
      }
      setSummary(total);
      setLines(await apiClient.voiceover.narration.list(videoId));
      onGenerated();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setProgress(null);
      onBusyChange?.(false);
    }
  };

  // RULE: an image video doesn't wait for a click — opening the step reads the scenes still without a voice
  // (the others keep their audio), then the plan is rebuilt on it.
  useEffect(() => {
    if (!autoVoice || autoStarted.current || !selected || busy) return;
    if (unvoicedScenes.length === 0) return;
    autoStarted.current = true;
    void generate();
  });

  const inRange = new Set(sceneIndices);
  const voicedHere = lines.filter((line) => inRange.has(line.sceneIndex));
  const voicedMs = voicedHere.reduce((sum, line) => sum + line.durationMs, 0);

  return (
    <section className="relative space-y-3 rounded-2xl bg-gray-50 p-4 dark:bg-white/[0.04]">
      <div>
        <h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">
          {t("title")}
        </h3>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          {t("description")}
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        {/* The chosen voice's cover, as in the voice library. */}
        <span
          data-run="voice"
          className={cn(
            "flex size-12 shrink-0 items-center justify-center rounded-lg bg-linear-to-br text-white shadow-theme-xs",
            selected ? coverOf(selected.name) : "from-gray-400 to-gray-600",
          )}
        >
          {previewing || busy ? (
            <Spinner className="size-5" />
          ) : (
            <MicrophoneIcon className="size-5" />
          )}
        </span>
        <div className="min-w-0 flex-1 basis-56 space-y-1.5">
          <Label htmlFor="voice-choice">{t("voiceLabel")}</Label>
          <Select
            value={choice}
            onValueChange={(v) => setChoice(v as string)}
            disabled={!choices || busy}
          >
            <SelectTrigger id="voice-choice" className="w-full">
              <SelectValue>
                {() => (selected ? selected.name : t("pickVoice"))}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {(choices ?? []).map((c) => (
                <SelectItem key={c.value} value={c.value}>
                  <span
                    aria-hidden
                    className={cn(
                      "size-5 shrink-0 rounded-md bg-linear-to-br",
                      coverOf(c.name),
                    )}
                  />
                  {c.name}
                  {c.profileId ? "" : c.suggested ? ` — ${t("suggested")}` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1.5 rounded-full"
          disabled={!selected || previewing || busy}
          onClick={() => void preview()}
        >
          {previewing ? (
            <Spinner className="size-4" />
          ) : (
            <PlayIcon className="size-4" />
          )}
          {t("preview")}
        </Button>
        {busy ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="rounded-full"
            onClick={() => (stopRef.current = true)}
          >
            {t("stop")}
          </Button>
        ) : (
          <Button
            type="button"
            size="sm"
            className="gap-1.5 rounded-full"
            disabled={!selected || sceneIndices.length === 0}
            onClick={() => void generate()}
          >
            <MicrophoneIcon className="size-4" />
            {voicedHere.length ? t("regenerate") : t("generate")}
          </Button>
        )}
      </div>

      {progress && (
        <div className="space-y-1">
          <Progress
            value={Math.round((progress.done / progress.total) * 100)}
          />
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {t("progress", { done: progress.done, total: progress.total })}
          </p>
        </div>
      )}

      <p className="text-xs text-gray-500 dark:text-gray-400">
        {voicedHere.length
          ? t("status", {
              voiced: voicedHere.length,
              total: sceneIndices.length,
              duration: clock(voicedMs),
            })
          : t("none")}
      </p>
      {summary && (
        <Alert>
          <AlertDescription>
            {t("done", {
              generated: summary.generated,
              kept: summary.kept,
              duration: clock(summary.totalMs),
            })}
          </AlertDescription>
        </Alert>
      )}
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <RunCursors running={busy} jobs={READ_JOBS} units={unvoicedScenes.length} />
    </section>
  );
}
