import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useTranslations } from "@/i18n";
import { apiClient } from "@/lib/api-client";
import type { PictureCheckLive, PictureCheckResponse } from "@shared/types";
import { cn } from "@/utils";
import { useEffect, useState } from "react";
import { reducedMotion } from "../script/fly-chip";
import { PictureCheckLiveBoard } from "./picture-check-live";
import { usePictureCheckLive } from "./use-picture-check-live";

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * The AI's check of the picked pictures against their words (user 24/11/2026: "cảnh 1-5 rất phi logic mà bạn vẫn cho qua
 * sau 17 lần test" — the father changed shirt and glasses between shots and nothing looked): each picture beside its
 * description, the character roster and the scene's story, and every picture of one character side by side. Opening
 * shows what earlier checks found; "Kiểm" looks at the pictures picked or changed since. What is wrong can be sent to
 * the prompt dialog, which writes those prompts again with the problem in them.
 */
export default function PictureCheckDialog({
  open,
  onOpenChange,
  videoId,
  picksVersion,
  running = false,
  onRewrite,
  onRosterChanged,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  videoId: string;
  /** Changes when the picks change: what is shown is read again. */
  picksVersion: unknown;
  /** A check the step started by itself (after an import) is under way: it shows live here too. */
  running?: boolean;
  /** Write the prompts of the pictures found wrong again (with the problems) and download the pack. */
  onRewrite: () => void;
  /** The roster changed here (a look put in, a reference picture locked): reload the version. */
  onRosterChanged?: () => void;
}) {
  const t = useTranslations("videoStudio.assets.pictureCheck");
  const [result, setResult] = useState<PictureCheckResponse | null>(null);
  /** A check this dialog asked for is under way. */
  const [busy, setBusy] = useState(false);
  /** The roster is being changed from here ("Sửa bảng theo ảnh"). */
  const [saving, setSaving] = useState<string | null>(null);
  /** Looks put into the roster from here, this session. */
  const [applied, setApplied] = useState<ReadonlySet<string>>(() => new Set());
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  // While a check runs (this dialog's or the step's own), the work shows live; when it is back, the team's finale,
  // then the results.
  const checking = busy || running;
  const polled = usePictureCheckLive(videoId, open && checking);
  const [lastLive, setLastLive] = useState<PictureCheckLive | null>(null);
  if (polled && polled !== lastLive) setLastLive(polled);
  const [wasChecking, setWasChecking] = useState(false);
  const [finale, setFinale] = useState(false);
  if (checking !== wasChecking) {
    setWasChecking(checking);
    if (checking) {
      setLastLive(null);
      setFinale(false);
    } else if (lastLive && !error && open && !reducedMotion()) setFinale(true);
  }
  const showLive = checking || finale;

  useEffect(() => {
    if (!open) return;
    let active = true;
    apiClient.assets
      .pictureCheck(videoId)
      .then((res) => active && setResult(res))
      .catch((err: unknown) => active && setError(errorMessage(err)));
    return () => {
      active = false;
    };
  }, [open, videoId, picksVersion]);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      setResult(await apiClient.assets.runPictureCheck({ videoId }));
      // A check may lock reference pictures into the roster.
      onRosterChanged?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  /** The roster takes the look the pictures draw (prompts from now on carry it). */
  const applyLook = async (name: string) => {
    setSaving(name);
    setError(null);
    try {
      setResult(await apiClient.assets.pictureCheckRoster({ videoId, name }));
      setApplied((prev) => new Set(prev).add(name));
      onRosterChanged?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(null);
    }
  };

  const items = result?.items ?? [];
  const looks = result?.looks ?? [];
  const rosterNotes = looks.filter((l) => l.rosterNote);
  const references = looks.filter((l) => l.referenceUrl);
  const stats = [
    {
      key: "wrong",
      value: items.length,
      color: "#E5484D",
      label: t("ws.wrong"),
    },
    {
      key: "ok",
      value: result?.okCount ?? 0,
      color: "#3FB950",
      label: t("ws.ok"),
    },
    {
      key: "unchecked",
      value: result?.unchecked ?? 0,
      color: "#F5B83D",
      label: t("ws.unchecked"),
    },
  ];
  return (
    <>
      <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
        {/* The workspace's dark look whatever the app's theme (the `dark` class turns on every `dark:` style inside). */}
        <DialogContent className="dark flex h-[88vh] flex-col gap-0 overflow-hidden border-[#2A2A2A]! bg-[#121212]! p-0 text-[#D4D4D4] sm:max-w-[min(1180px,94vw)]">
          {/* Top bar: what it is, the check */}
          <div className="flex shrink-0 items-center gap-3 border-b border-[#2A2A2A] py-3 ps-4 pe-14">
            <span
              className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-linear-to-br from-[#7C5CD6] to-[#5A3FB0] text-white shadow-[0_4px_14px_rgba(124,92,214,0.35)]"
              aria-hidden
            >
              <svg
                viewBox="0 0 16 16"
                className="size-4.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="2" y="2.5" width="9" height="8" rx="1.5" />
                <path d="m4.5 8 1.6-2 1.4 1.5 1.2-1" />
                <circle cx="11.5" cy="11.5" r="2.3" />
                <path d="m13.2 13.2 1.3 1.3" />
              </svg>
            </span>
            <DialogHeader className="min-w-0 flex-1 gap-0.5 text-start">
              <DialogTitle className="text-[15px] font-semibold text-[#F2F2F2]">
                {t("title")}
              </DialogTitle>
              <DialogDescription
                className="line-clamp-1 text-xs text-[#8A8A8A]"
                title={t("description")}
              >
                {t("description")}
              </DialogDescription>
            </DialogHeader>
            <button
              type="button"
              disabled={checking || finale}
              onClick={() => void run()}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md bg-[#7C5CD6] px-4 text-xs font-semibold text-white shadow-[0_4px_14px_rgba(124,92,214,0.3)] transition-colors hover:bg-[#8D6FE0] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {checking ? (
                <span className="size-3 animate-spin rounded-full border-[1.5px] border-white border-t-transparent" />
              ) : null}
              {checking ? t("running") : t("run")}
            </button>
          </div>

          {/* The counts */}
          <div className={cn("grid shrink-0 grid-cols-[repeat(3,minmax(0,1fr))_auto] gap-2 border-b border-[#2A2A2A] p-2 transition-opacity duration-300", showLive && "opacity-40")}>
            {stats.map((stat) => (
              <div
                key={stat.key}
                className="relative overflow-hidden rounded-lg border border-[#2A2A2A] bg-[#1B1B1B] px-4 py-2.5"
              >
                <span
                  className="absolute inset-y-0 start-0 w-1"
                  style={{ background: stat.color }}
                />
                <p
                  key={`${stat.key}-${stat.value}`}
                  className="animate-in text-xl font-bold tabular-nums duration-300 zoom-in-90"
                  style={{ color: stat.value ? stat.color : "#5A5A5A" }}
                >
                  {result ? stat.value : "–"}
                </p>
                <p className="text-[11px] text-[#8A8A8A]">{stat.label}</p>
              </div>
            ))}
            <div className="flex min-w-36 flex-col justify-center rounded-lg border border-[#2A2A2A] bg-[#1B1B1B] px-4 py-2.5 text-[11px] text-[#8A8A8A]">
              {result?.calls !== undefined ? (
                <span>{t("calls", { count: result.calls })}</span>
              ) : (
                <span>{t("ws.fromSaved")}</span>
              )}
              {result && result.unchecked > 0 && !checking && (
                <span className="text-[#F5C76A]">{t("ws.runToCheck")}</span>
              )}
            </div>
          </div>

          {error && (
            <p className="shrink-0 border-b border-[#2A2A2A] px-4 py-2 text-xs text-[#FF8A8E]">
              {error}
            </p>
          )}

          <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_300px] gap-2 p-2">
            {/* Main: the check at work — or what it found */}
            {showLive ? (
              <PictureCheckLiveBoard
                live={polled ?? lastLive}
                ended={finale}
                onFinished={() => setFinale(false)}
                className="h-full min-h-0 rounded-lg"
              />
            ) : (
              <section className="flex min-h-0 flex-col overflow-hidden rounded-lg border border-[#2E2E2E] bg-[#1B1B1B]">
                <p className="flex h-10 shrink-0 items-center gap-2 border-b border-[#2E2E2E] px-3 text-[11px] font-semibold tracking-wide text-[#8A8A8A] uppercase">
                  {t("ws.wrongTitle")}
                  {items.length > 0 && (
                    <span className="rounded-full bg-[#E5484D]/20 px-1.5 text-[10px] text-[#FF8A8E] tabular-nums">
                      {items.length}
                    </span>
                  )}
                </p>
                <div className="custom-scrollbar min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
                  {result === null && !error ? (
                    <div className="flex h-full items-center justify-center">
                      <span className="size-5 animate-spin rounded-full border-2 border-white/15 border-t-[#B48CFF]" />
                    </div>
                  ) : items.length === 0 ? (
                    <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
                      <span
                        className={cn(
                          "flex size-14 animate-in items-center justify-center rounded-full text-2xl duration-500 zoom-in-75",
                          result && result.okCount > 0
                            ? "bg-[#3FB950]/15 text-[#6FD37E]"
                            : "bg-[#2A2A2A] text-[#8A8A8A]",
                        )}
                      >
                        {result && result.okCount > 0 ? "✓" : "?"}
                      </span>
                      <p className="max-w-sm text-sm text-[#B5B5B5]">
                        {result && result.okCount > 0 ? t("allOk") : t("empty")}
                      </p>
                    </div>
                  ) : (
                    items.map((item, i) => (
                      <article
                        key={item.assetId}
                        style={{
                          animationDelay: `${Math.min(i, 12) * 50}ms`,
                          animationFillMode: "both",
                        }}
                        className="flex animate-in gap-3 rounded-md border border-s-[3px] border-[#2E2E2E] border-s-[#E5484D] bg-[#202020] p-3 duration-300 fade-in-0 slide-in-from-bottom-2"
                      >
                        <button
                          type="button"
                          onClick={() => setPreview(item.imageUrl)}
                          className="group relative block h-28 w-44 shrink-0 cursor-zoom-in overflow-hidden rounded-md bg-[repeating-conic-gradient(#2A2A2A_0_25%,#1E1E1E_0_50%)] bg-[length:12px_12px] ring-1 ring-[#333]"
                        >
                          <img
                            src={item.imageUrl}
                            alt={t("imageAlt")}
                            loading="lazy"
                            className="size-full object-contain transition-transform duration-300 group-hover:scale-105"
                          />
                          <span className="absolute start-1.5 top-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-white tabular-nums">
                            {t("where", {
                              scene: item.sceneIndex,
                              shot: item.shotOrder ?? 1,
                            })}
                          </span>
                          {item.thumbnail && (
                            <span className="absolute end-1.5 bottom-1.5 rounded bg-[#7C5CD6]/85 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                              {t("ws.thumbnailBadge")}
                            </span>
                          )}
                        </button>
                        <div className="min-w-0 flex-1 space-y-2 text-xs">
                          <ul className="space-y-1">
                            {item.problems.map((p) => (
                              <li key={p} className="flex gap-2 text-[#FFB3B5]">
                                <span className="mt-1 size-1.5 shrink-0 rounded-full bg-[#E5484D]" />
                                <span>{p}</span>
                              </li>
                            ))}
                          </ul>
                          <div className="grid gap-2 md:grid-cols-2">
                            {item.seen && (
                              <div className="rounded border border-[#2A2A2A] bg-[#1B1B1B] px-2.5 py-2">
                                <p className="mb-0.5 text-[10px] font-semibold tracking-wide text-[#8A8A8A] uppercase">
                                  {t("seen")}
                                </p>
                                <p className="line-clamp-4 text-[#C8C8C8]">
                                  {item.seen}
                                </p>
                              </div>
                            )}
                            <div className="rounded border border-[#2A2A2A] bg-[#1B1B1B] px-2.5 py-2">
                              <p className="mb-0.5 text-[10px] font-semibold tracking-wide text-[#8A8A8A] uppercase">
                                {t("wanted")}
                              </p>
                              <p className="line-clamp-4 text-[#9A9A9A]">
                                {item.description}
                              </p>
                            </div>
                          </div>
                          {item.minor && item.minor.length > 0 && (
                            <p className="text-[11px] text-[#6E6E6E]">
                              <span className="font-medium">{t("minor")}</span>{" "}
                              {item.minor.join(" · ")}
                            </p>
                          )}
                        </div>
                      </article>
                    ))
                  )}
                </div>
              </section>
            )}

            {/* Side: the roster against the pictures, the locked reference pictures */}
            <aside className="flex min-h-0 flex-col gap-2 overflow-y-auto">
              {rosterNotes.length > 0 && (
                <section className="shrink-0 overflow-hidden rounded-lg border border-[#2E2E2E] bg-[#1B1B1B]">
                  <p className="flex h-10 items-center border-b border-[#2E2E2E] px-3 text-[11px] font-semibold tracking-wide text-[#F5C76A] uppercase">
                    {t("rosterTitle")}
                  </p>
                  <div className="space-y-2 p-2.5">
                    <p className="text-[11px] leading-relaxed text-[#8A8A8A]">
                      {t("rosterHint")}
                    </p>
                    {rosterNotes.map((l) => {
                      const done = applied.has(l.name);
                      return (
                        <div
                          key={l.name}
                          className={cn(
                            "space-y-1.5 rounded-md border p-2.5 text-xs transition-colors duration-500",
                            done
                              ? "border-[#3FB950]/40 bg-[#3FB950]/[0.06]"
                              : "border-[#F5B83D]/30 bg-[#F5B83D]/[0.05]",
                          )}
                        >
                          <p className="font-semibold text-[#E5E5E5]">
                            {l.name}
                          </p>
                          <p className="text-[#C8C8C8]">{l.rosterNote}</p>
                          <p className="text-[11px] text-[#8A8A8A]">
                            {t("mostDraw")} {l.reference}
                          </p>
                          {done ? (
                            <p className="flex animate-in items-center gap-1 text-[11px] font-semibold text-[#6FD37E] duration-300 zoom-in-90">
                              ✓ {t("ws.applied")}
                            </p>
                          ) : (
                            l.character &&
                            l.rosterLook && (
                              <button
                                type="button"
                                disabled={saving !== null || checking}
                                title={l.rosterLook}
                                onClick={() => void applyLook(l.name)}
                                className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md bg-[#2A2A2A] px-2.5 text-[11px] font-semibold text-[#E5E5E5] hover:bg-[#353535] disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                {saving === l.name && (
                                  <span className="size-3 animate-spin rounded-full border-[1.5px] border-[#F5B83D] border-t-transparent" />
                                )}
                                {t("applyLook")}
                              </button>
                            )
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}
              <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-[#2E2E2E] bg-[#1B1B1B]">
                <p className="flex h-10 shrink-0 items-center border-b border-[#2E2E2E] px-3 text-[11px] font-semibold tracking-wide text-[#8A8A8A] uppercase">
                  {t("referencesTitle")}
                </p>
                <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto p-2.5">
                  {references.length === 0 ? (
                    <p className="text-[11px] leading-relaxed text-[#6E6E6E]">
                      {t("ws.noReferences")}
                    </p>
                  ) : (
                    <>
                      <p className="mb-2 text-[11px] leading-relaxed text-[#8A8A8A]">
                        {t("referencesHint")}
                      </p>
                      <div className="grid grid-cols-3 gap-2">
                        {references.map((l, i) => (
                          <button
                            key={l.name}
                            type="button"
                            onClick={() => setPreview(l.referenceUrl!)}
                            style={{
                              animationDelay: `${i * 40}ms`,
                              animationFillMode: "both",
                            }}
                            className="group flex animate-in cursor-zoom-in flex-col items-center gap-1 duration-300 fade-in-0 zoom-in-95"
                          >
                            <span className="block aspect-square w-full overflow-hidden rounded-md bg-[#232323] ring-1 ring-[#333] transition-shadow group-hover:ring-[#7C5CD6]">
                              <img
                                src={l.referenceUrl}
                                alt={l.name}
                                loading="lazy"
                                className="size-full object-contain"
                              />
                            </span>
                            <span className="w-full truncate text-center text-[10.5px] text-[#B5B5B5]">
                              {l.name}
                            </span>
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </section>
            </aside>
          </div>

          {/* Bottom: the pictures found wrong go to the prompt writer */}
          <div className="flex shrink-0 flex-wrap items-center gap-3 border-t border-[#2A2A2A] px-4 py-2.5">
            <p className="me-auto min-w-0 flex-1 text-xs text-[#8A8A8A]">
              {items.length > 0 && !showLive ? t("rewriteHint") : ""}
            </p>
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              disabled={busy}
              className="inline-flex h-8 cursor-pointer items-center rounded-md bg-[#2A2A2A] px-3 text-xs font-semibold text-[#E5E5E5] hover:bg-[#353535] disabled:opacity-40"
            >
              {t("ws.close")}
            </button>
            {items.length > 0 && (
              <button
                type="button"
                disabled={checking || finale}
                onClick={onRewrite}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md bg-[#2D8CEB] px-3 text-xs font-semibold text-white hover:bg-[#3D9BF5] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {t("rewrite", { count: items.length })}
              </button>
            )}
          </div>
        </DialogContent>
      </Dialog>
      <Dialog
        open={preview !== null}
        onOpenChange={(next) => !next && setPreview(null)}
      >
        <DialogContent className="dark border-[#2A2A2A]! bg-[#121212]! text-[#D4D4D4] sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle className="text-[#F2F2F2]">
              {t("imageAlt")}
            </DialogTitle>
          </DialogHeader>
          {preview && (
            <img
              src={preview}
              alt={t("imageAlt")}
              className="max-h-[80vh] w-full rounded-md bg-[repeating-conic-gradient(#2A2A2A_0_25%,#1E1E1E_0_50%)] bg-[length:16px_16px] object-contain"
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
