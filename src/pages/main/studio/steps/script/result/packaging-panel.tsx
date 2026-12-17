import { Spinner } from "@/components/ui/spinner";
import { RunCursors, type RunJob } from "../../../run-cursors";
import { useLocale, useTranslations } from "@/i18n";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils";
import { PACKAGE_TITLE_AIM_CHARS, sharedWords, titleLength } from "@shared/packaging";
import type { PackageTitle, PackageThumbnail, VideoPackaging } from "@shared/types";
import { useEffect, useState } from "react";

const DARK_BUTTON =
  "flex h-7 cursor-pointer items-center gap-1.5 rounded-md bg-[#2A2A2A] px-2.5 text-xs font-semibold text-[#E5E5E5] transition-colors hover:bg-[#353535] disabled:cursor-not-allowed disabled:opacity-40";
const SMALL_BUTTON =
  "cursor-pointer rounded px-1.5 py-0.5 text-[11px] font-medium text-[#8AB8F0] transition-colors hover:bg-[#2D8CEB]/15 disabled:cursor-not-allowed disabled:opacity-40";

/** The job of writing the title and thumbnail ideas, for the agent cursors. */
const PACKAGING_JOBS: RunJob[] = [{ id: "packaging", name: "Copywriter", member: 1, targets: ["[data-run=packaging]"] }];

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * "Đóng gói" (step 1): ten titles from the whole script, the best three each with a thumbnail brief (≤ 3 words that never
 * repeat the title's), and whether the script's first sentence keeps the top title's promise. One per video; a run
 * replaces it. A title can be copied or made the video's name.
 */
export default function PackagingPanel({
  videoId,
  versionId,
  hasScript,
  dirty,
  provider,
  onVideoRenamed,
}: {
  videoId: string;
  versionId: string | null;
  hasScript: boolean;
  /** The text has edits not saved yet: the run waits for the save (it reads the saved version). */
  dirty: boolean;
  provider: "openai" | "claude";
  onVideoRenamed?: (name: string) => void;
}) {
  const t = useTranslations("videoStudio.script.packaging");
  const locale = useLocale();
  const [packaging, setPackaging] = useState<VideoPackaging | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiClient.script
      .packaging(videoId)
      .then((p) => active && setPackaging(p))
      .catch((err) => active && setError(errorMessage(err)))
      .finally(() => active && setLoaded(true));
    return () => {
      active = false;
    };
  }, [videoId]);

  const say = (text: string) => {
    setFlash(text);
    window.setTimeout(() => setFlash((now) => (now === text ? null : now)), 1800);
  };

  const run = async () => {
    if (!versionId) return;
    setRunning(true);
    setError(null);
    try {
      setPackaging(await apiClient.script.packageScript({ videoId, versionId, provider }));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setRunning(false);
    }
  };

  const copy = (text: string) => {
    void navigator.clipboard
      .writeText(text)
      .then(() => say(t("copied")))
      .catch(() => undefined);
  };

  const nameVideo = async (title: string) => {
    try {
      await apiClient.videos.rename(videoId, title);
      onVideoRenamed?.(title);
      say(t("renamed"));
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  if (!hasScript) return <p className="text-xs leading-relaxed text-[#8A8A8A]">{t("needsScript")}</p>;

  const picked = packaging?.picked ?? [];
  const others = packaging ? packaging.titles.map((title, index) => ({ title, index })).filter(({ index }) => !picked.includes(index)) : [];
  const top = packaging ? packaging.titles[picked[0] ?? -1] : undefined;

  const titleRow = (title: PackageTitle, index: number, rank?: number, thumbnail?: PackageThumbnail) => {
    const length = titleLength(title.title);
    const long = length > PACKAGE_TITLE_AIM_CHARS;
    const overlap = thumbnail ? sharedWords(thumbnail.words, title.title) : [];
    return (
      <div key={index} className={cn("space-y-2 rounded-md p-3", rank !== undefined ? "bg-[#1F1F1F] ring-1 ring-[#2E2E2E]" : "bg-[#181818]")}>
        <div className="flex items-start gap-2">
          {rank !== undefined && (
            <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-[#2D8CEB]/20 text-[10px] font-bold text-[#7DB9F5]">{rank}</span>
          )}
          <p className="min-w-0 flex-1 text-[13px] leading-snug font-semibold text-[#F2F2F2]">{title.title}</p>
          <span className="shrink-0 rounded-full bg-[#2E2E2E] px-1.5 text-[10px] text-[#B5B5B5] tabular-nums" title={t("scoreHint")}>
            {t("score", { score: title.score })}
          </span>
        </div>
        <p className={cn("text-[11px] tabular-nums", long ? "text-[#F5C76A]" : "text-[#8A8A8A]")}>
          {long ? t("charsLong", { count: length, aim: PACKAGE_TITLE_AIM_CHARS }) : t("chars", { count: length })}
        </p>
        <p className="text-xs leading-relaxed text-[#C8C8C8]">
          <span className="text-[#8A8A8A]">{t("promise")}: </span>
          {title.promise}
        </p>
        <p className="text-xs leading-relaxed text-[#9A9A9A]">{title.why}</p>
        {thumbnail && (
          <div className="space-y-1 rounded-md border border-[#2E2E2E] bg-[#151515] p-2.5">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-semibold tracking-wide text-[#8A8A8A] uppercase">{t("thumbnail")}</span>
              <span className="rounded bg-[#F5C76A]/15 px-1.5 py-0.5 text-[13px] font-extrabold text-[#F5C76A]">{thumbnail.words}</span>
              <button type="button" className={cn(SMALL_BUTTON, "ms-auto")} onClick={() => copy(thumbnail.words)}>
                {t("copy")}
              </button>
            </div>
            {overlap.length > 0 && <p className="text-[11px] text-[#FF8A8E]">{t("overlap", { words: overlap.join(", ") })}</p>}
            {(["expression", "framing", "background", "contrast"] as const).map((key) => (
              <p key={key} className="text-[11.5px] leading-relaxed text-[#C8C8C8]">
                <span className="text-[#8A8A8A]">{t(`brief.${key}`)}: </span>
                {thumbnail[key]}
              </p>
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-1">
          <button type="button" className={SMALL_BUTTON} onClick={() => copy(title.title)}>
            {t("copyTitle")}
          </button>
          <button type="button" className={SMALL_BUTTON} onClick={() => void nameVideo(title.title)}>
            {t("useAsName")}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="relative space-y-3">
      <div className="space-y-2 rounded-md bg-[#1F1F1F] p-3">
        <p className="text-xs leading-relaxed text-[#B5B5B5]">{t("hint")}</p>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" data-run="packaging" disabled={!versionId || dirty || running || !loaded} onClick={() => void run()} className={DARK_BUTTON}>
            {running && <Spinner />}
            {running ? t("running") : packaging ? t("again") : t("run")}
          </button>
          {dirty && <span className="text-[11px] text-[#8A8A8A]">{t("waitSave")}</span>}
          {flash && <span className="text-[11px] text-[#7DD3A0]">{flash}</span>}
        </div>
        {packaging && (
          <p className="text-[11px] text-[#8A8A8A]">
            {t("madeAt", { time: new Date(packaging.createdAt).toLocaleString(locale, { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" }) })}
            {versionId && packaging.versionId !== versionId && <span className="ms-1 text-[#F5C76A]">{t("otherVersion")}</span>}
          </p>
        )}
        {error && <p className="text-xs text-[#FF8A8E]">{error}</p>}
      </div>

      {packaging && (
        <>
          {/* Does the first spoken sentence keep the top title's promise? */}
          <div className={cn("space-y-1.5 rounded-md p-3", packaging.hookCheck.matchesTitle ? "bg-[#30A46C]/10" : "bg-[#F5B83D]/10")}>
            <p className={cn("text-xs font-semibold", packaging.hookCheck.matchesTitle ? "text-[#7DD3A0]" : "text-[#F5C76A]")}>
              {packaging.hookCheck.matchesTitle ? t("hookOk") : t("hookOff")}
            </p>
            {top && <p className="text-[11px] text-[#9A9A9A]">{t("hookFor", { title: top.title })}</p>}
            <p className="text-xs leading-relaxed text-[#D4D4D4] italic">“{packaging.hookCheck.firstLine}”</p>
            {packaging.hookCheck.note && <p className="text-xs leading-relaxed text-[#B5B5B5]">{packaging.hookCheck.note}</p>}
          </div>

          <div className="space-y-2">
            <p className="text-[11px] font-semibold tracking-wide text-[#8A8A8A] uppercase">{t("picked")}</p>
            {picked.map((index, rank) => {
              const title = packaging.titles[index];
              return title ? titleRow(title, index, rank + 1, packaging.thumbnails.find((th) => th.titleIndex === index)) : null;
            })}
          </div>

          {others.length > 0 && (
            <details className="group rounded-md bg-[#181818]">
              <summary className="cursor-pointer px-3 py-2 text-[11px] font-semibold tracking-wide text-[#8A8A8A] uppercase select-none hover:text-[#E5E5E5]">
                {t("others", { count: others.length })}
              </summary>
              <div className="space-y-2 px-2 pb-2">{others.map(({ title, index }) => titleRow(title, index))}</div>
            </details>
          )}
        </>
      )}
      <RunCursors running={running} jobs={PACKAGING_JOBS} />
    </div>
  );
}
