import { Checkbox } from "@/components/ui/checkbox";
import { useTranslations } from "@/i18n";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils";
import type {
  ImageToolsDuplicate,
  ImageToolsDuplicatesLive,
} from "@shared/image-tools";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fly, isVisible, reducedMotion } from "../script/fly-chip";
import { LiveCursors, crewSize, type LiveAgent } from "../script/live-cursors";
import { useLivePoll } from "../script/use-live-poll";

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

const keyOf = (d: ImageToolsDuplicate) =>
  `${d.sceneIndex}/${d.shotOrder}/${d.fileId}/${d.what}`;
const RUNNING_BAR =
  "h-0.5 shrink-0 animate-shimmer bg-[linear-gradient(90deg,transparent,#B48CFF,transparent)] bg-[length:45%_100%] bg-no-repeat";
const TEAM = [
  { name: "Scanner", member: 6 },
  { name: "Eraser", member: 2 },
];
export const DARK_BUTTON =
  "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md bg-[#2A2A2A] px-3 text-xs font-semibold text-[#E5E5E5] transition-colors hover:bg-[#353535] disabled:cursor-not-allowed disabled:opacity-40";
export const PRIMARY_BUTTON =
  "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md bg-[#2D8CEB] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#3D9BF5] disabled:cursor-not-allowed disabled:opacity-40";

/**
 * "AI soát phần tử trùng": the AI looks at each shot's background and the pictures laid over it for a thing shown
 * twice (two mics) and proposes which copy to erase; the user unticks what they don't want, then all are fixed in one
 * go — one picture at a time, every proposal for it at once (a background shared by several shots), the result
 * picked for every slot that showed it. Nothing changes before "Xoá".
 *
 * While it looks, the shots show as the server goes through them (`GET /api/image-tools/duplicates/live`): the Scanner
 * on the shot looked at now, what it found flown to the count; while it erases, the Eraser on the picture being fixed.
 */
export function DuplicatesPanel({
  videoId,
  onFixed,
}: {
  videoId: string;
  /** After a fix: the box of problems reads its lists again. */
  onFixed: () => void;
}) {
  const t = useTranslations("videoStudio.editPlan.issues.duplicates");
  const [found, setFound] = useState<{
    duplicates: ImageToolsDuplicate[];
    checked: number;
  } | null>(null);
  const [off, setOff] = useState<ReadonlySet<string>>(() => new Set());
  const [looking, setLooking] = useState(false);
  /** The picture being fixed now (its file), and the ones done. */
  const [fixing, setFixing] = useState<{
    fileId: string;
    done: ReadonlySet<string>;
    failed: ReadonlySet<string>;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<{ ok: number; failed: string[] } | null>(
    null,
  );
  const [finale, setFinale] = useState<{
    text: string;
    kind: "scan" | "fix";
  } | null>(null);
  const stop = useRef(false);
  const root = useRef<HTMLDivElement>(null);

  const read = useCallback(
    () => apiClient.imageTools.duplicatesLive(videoId),
    [videoId],
  );
  const polled = useLivePoll(read, looking);
  const [lastLive, setLastLive] = useState<ImageToolsDuplicatesLive | null>(
    null,
  );
  if (polled && polled !== lastLive) setLastLive(polled);
  const live = polled ?? (looking || finale?.kind === "scan" ? lastLive : null);

  const look = async () => {
    setLooking(true);
    setLastLive(null);
    setError(null);
    setReport(null);
    setFound(null);
    try {
      const res = await apiClient.imageTools.duplicates({ videoId });
      setFound(res);
      setOff(new Set());
      if (!reducedMotion())
        setFinale({
          text: t("live.finale", { count: res.checked }),
          kind: "scan",
        });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLooking(false);
    }
  };

  // One picture at a time, with every ticked proposal for it.
  const picked = (found?.duplicates ?? []).filter((d) => !off.has(keyOf(d)));
  const byFile = new Map<string, ImageToolsDuplicate[]>();
  for (const d of picked)
    byFile.set(d.fileId, [...(byFile.get(d.fileId) ?? []), d]);

  const apply = async () => {
    stop.current = false;
    setError(null);
    const failed: string[] = [];
    let ok = 0;
    const groups = [...byFile.values()];
    const done = new Set<string>();
    const bad = new Set<string>();
    for (const group of groups) {
      if (stop.current) break;
      const first = group[0]!;
      setFixing({
        fileId: first.fileId,
        done: new Set(done),
        failed: new Set(bad),
      });
      try {
        await apiClient.imageTools.apply({
          videoId,
          assetId: first.assetId,
          fileId: first.fileId,
          grid: first.grid,
          marks: group.map((d) => d.mark),
          note: `bỏ phần tử trùng: ${[...new Set(group.map((d) => d.what))].join(", ")}`,
        });
        ok++;
        done.add(first.fileId);
      } catch (err) {
        bad.add(first.fileId);
        failed.push(
          `${first.sceneIndex}/${first.shotOrder}: ${errorMessage(err)}`,
        );
      }
      setFixing({ fileId: "", done: new Set(done), failed: new Set(bad) });
    }
    setFixing(null);
    setReport({ ok, failed });
    if (ok > 0 && !reducedMotion())
      setFinale({ text: t("live.fixedFinale", { count: ok }), kind: "fix" });
    setFound(null);
    onFixed();
  };

  // ---- chips: what a shot was found to show twice flies to the count
  const shots = useMemo(() => live?.shots ?? [], [live]);
  const seenDone = useRef(new Set<number>());
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let k = 0;
    shots.forEach((shot, i) => {
      if (shot.state !== "done" || seenDone.current.has(i)) return;
      seenDone.current.add(i);
      if (shot.found.length === 0 || k >= 3) return;
      const card = el.querySelector(`[data-dup-shot="${i}"]`);
      if (card && isVisible(card, el))
        fly(
          el,
          card,
          el.querySelector("[data-live=dup-count]"),
          `${shot.sceneIndex}/${shot.shotOrder} · ${shot.found.join(", ")}`,
          "#7C5CD6",
          k++ * 150,
        );
    });
  }, [shots]);
  useEffect(() => {
    if (looking) seenDone.current = new Set();
  }, [looking]);
  // The shot looked at now stays in view.
  const workingShot = shots.findIndex((s) => s.state === "working");
  useEffect(() => {
    const list = root.current?.querySelector("[data-dup-shots]");
    const card = list?.querySelector(`[data-dup-shot="${workingShot}"]`);
    if (!list || !card) return;
    const delta =
      card.getBoundingClientRect().left -
      list.getBoundingClientRect().left -
      list.clientWidth * 0.3;
    if (Math.abs(delta) > 8) list.scrollBy({ left: delta, behavior: "smooth" });
  }, [workingShot]);

  const doneShots = shots.filter((s) => s.state === "done").length;
  const foundCount = shots.reduce((sum, s) => sum + s.found.length, 0);
  const ROAM = ["[data-dup-shot]", "[data-live=dup-count]"];
  const agents: LiveAgent[] = [];
  if (looking && workingShot >= 0)
    agents.push({
      id: "scan",
      name: "Scanner",
      member: 6,
      targets: ["[data-live=dup-scan]", `[data-dup-shot="${workingShot}"]`],
      holds: "[data-live=dup-scan]",
      roam: ROAM,
    });
  // A second one goes over the shots already looked at and the count (for looks).
  if (looking && workingShot >= 0 && doneShots > 0)
    agents.push({
      id: "review",
      name: "Reader",
      member: 3,
      targets: ["[data-live=dup-count]"],
      roam: ROAM,
    });
  if (fixing?.fileId)
    agents.push({
      id: "erase",
      name: "Eraser",
      member: 2,
      targets: ["[data-live=dup-wipe]"],
      holds: "[data-live=dup-wipe]",
      roam: ROAM,
    });
  const showBoard = looking || finale?.kind === "scan";

  return (
    <section
      ref={root}
      className="relative overflow-hidden rounded-lg border border-[#2E2E2E] bg-[#1B1B1B]"
    >
      <div
        className="absolute inset-y-0 start-0 w-1 bg-[#7C5CD6]"
        aria-hidden
      />
      <div className="flex flex-wrap items-center gap-2 border-b border-[#2A2A2A] py-2.5 ps-4 pe-3">
        <span
          className="flex size-7 items-center justify-center rounded-md bg-[#7C5CD6]/20 text-[#B48CFF]"
          aria-hidden
        >
          <svg
            viewBox="0 0 16 16"
            className="size-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          >
            <rect x="2" y="3" width="7" height="7" rx="1.5" />
            <rect x="7" y="6" width="7" height="7" rx="1.5" />
          </svg>
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-[13px] font-semibold text-[#F2F2F2]">
            {t("title")}
          </h3>
          <p
            className="line-clamp-1 text-[11px] text-[#8A8A8A]"
            title={t("hint")}
          >
            {t("hint")}
          </p>
        </div>
        {looking || fixing ? (
          fixing ? (
            <button
              type="button"
              className={DARK_BUTTON}
              onClick={() => (stop.current = true)}
            >
              {t("stop")}
            </button>
          ) : (
            <span className="flex items-center gap-2 text-xs text-[#B5B5B5]">
              <span className="size-3 animate-spin rounded-full border-[1.5px] border-[#B48CFF] border-t-transparent" />
              {live
                ? t("live.scanning", { done: doneShots, total: shots.length })
                : t("looking")}
            </span>
          )
        ) : (
          <button
            type="button"
            className={DARK_BUTTON}
            onClick={() => void look()}
          >
            {found ? t("lookAgain") : t("look")}
          </button>
        )}
      </div>

      {/* The look as it goes: every shot sent, the one looked at now, what each showed twice */}
      {showBoard && live && (
        <div className="border-b border-[#2A2A2A] bg-[#151515]">
          {looking ? (
            <div className={RUNNING_BAR} />
          ) : (
            <div className="h-0.5" />
          )}
          <div className="flex items-center gap-3 px-4 pt-2 text-[11px] text-[#8A8A8A]">
            <span>
              {t("live.scanning", { done: doneShots, total: shots.length })}
            </span>
            <div className="h-1 flex-1 overflow-hidden rounded-full bg-[#2A2A2A]">
              <div
                className="h-full rounded-full bg-[#7C5CD6] transition-[width] duration-500"
                style={{
                  width: `${Math.round((doneShots / Math.max(1, shots.length)) * 100)}%`,
                }}
              />
            </div>
            <span
              data-live="dup-count"
              className="rounded-full bg-[#7C5CD6]/20 px-2 py-0.5 font-semibold text-[#C9B3FF] tabular-nums"
            >
              {t("live.found", { count: foundCount })}
            </span>
          </div>
          <div
            data-dup-shots=""
            className="no-scrollbar flex gap-2 overflow-x-auto px-4 py-3"
          >
            {shots.map((shot, i) => (
              <article
                key={i}
                data-dup-shot={i}
                className={cn(
                  "relative w-40 shrink-0 overflow-hidden rounded-md border bg-[#1E1E1E] transition-[border-color,box-shadow,opacity] duration-500",
                  shot.state === "working"
                    ? "border-[#B48CFF]/70 shadow-[0_0_20px_rgba(124,92,214,0.3)]"
                    : shot.state === "done"
                      ? shot.found.length
                        ? "border-[#F5B83D]/50"
                        : "border-[#3FB950]/30"
                      : "border-[#2A2A2A] opacity-55",
                )}
              >
                <div className="relative aspect-video bg-[repeating-conic-gradient(#232323_0_25%,#1B1B1B_0_50%)] bg-[length:10px_10px]">
                  <img
                    src={shot.backgroundUrl}
                    alt=""
                    loading="lazy"
                    className="absolute inset-0 size-full object-cover"
                  />
                  <div className="absolute end-1 bottom-1 flex gap-0.5">
                    {shot.layerUrls.slice(0, 3).map((url) => (
                      <img
                        key={url}
                        src={url}
                        alt=""
                        loading="lazy"
                        className="size-7 rounded-sm bg-black/50 object-contain ring-1 ring-white/20"
                      />
                    ))}
                  </div>
                  {shot.state === "working" && (
                    <>
                      <span className="absolute inset-0 bg-[#7C5CD6]/10" />
                      <span
                        data-live="dup-scan"
                        className="absolute inset-x-1 h-0.5 animate-scan-y bg-[#B48CFF] shadow-[0_0_12px_3px_rgba(180,140,255,0.55)]"
                      />
                    </>
                  )}
                </div>
                <div className="space-y-0.5 px-2 py-1.5 text-[10.5px]">
                  <span className="block truncate font-semibold text-[#E5E5E5] tabular-nums">
                    {t("where", {
                      scene: shot.sceneIndex,
                      shot: shot.shotOrder,
                    })}
                  </span>
                  <span className="block h-4 truncate">
                    {shot.state === "done" ? (
                      shot.found.length ? (
                        <span
                          key="f"
                          className="inline-block animate-in font-semibold text-[#F5C76A] duration-300 zoom-in-75"
                        >
                          ×2 {shot.found.join(", ")}
                        </span>
                      ) : (
                        <span
                          key="ok"
                          className="inline-block animate-in text-[#6FD37E] duration-300 zoom-in-75"
                        >
                          ✓ {shot.cached ? t("live.cached") : t("live.clean")}
                        </span>
                      )
                    ) : shot.state === "working" ? (
                      <span className="text-[#C9B3FF]">
                        {shot.cached ? t("live.cached") : "AI…"}
                      </span>
                    ) : null}
                  </span>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      <div className={cn("space-y-2 p-4 text-xs", !error && !report && !found && "hidden")}>
        {error ? <p className="text-[#FF8A8E]">{error}</p> : null}
        {report ? (
          <p className="text-[#6FD37E]">
            {t("done", { ok: report.ok })}
            {report.failed.map((f) => (
              <span key={f} className="block text-[#F5C76A]">
                {f}
              </span>
            ))}
          </p>
        ) : null}
        {found ? (
          found.duplicates.length === 0 ? (
            <p className="text-[#B5B5B5]">
              {t("none", { checked: found.checked })}
            </p>
          ) : (
            <>
              <ul className="space-y-1.5">
                {found.duplicates.map((d) => {
                  const key = keyOf(d);
                  const now = fixing?.fileId === d.fileId;
                  const fixed = fixing?.done.has(d.fileId);
                  const failed = fixing?.failed.has(d.fileId);
                  return (
                    <li
                      key={key}
                      className={cn(
                        "flex items-start gap-3 rounded-md border p-2 transition-[border-color,background-color] duration-300",
                        now
                          ? "border-[#E5484D]/50 bg-[#E5484D]/[0.06]"
                          : fixed
                            ? "border-[#3FB950]/40 bg-[#3FB950]/[0.05]"
                            : "border-[#2A2A2A] bg-[#202020]",
                      )}
                    >
                      <Checkbox
                        checked={!off.has(key)}
                        onCheckedChange={(next) =>
                          setOff((prev) => {
                            const s = new Set(prev);
                            if (next) s.delete(key);
                            else s.add(key);
                            return s;
                          })
                        }
                        aria-label={d.what}
                        disabled={looking || fixing !== null}
                        className="mt-0.5"
                      />
                      <span className="relative block h-14 w-24 shrink-0 overflow-hidden rounded bg-[repeating-conic-gradient(#2A2A2A_0_25%,#1E1E1E_0_50%)] bg-[length:10px_10px]">
                        <img
                          src={d.imageUrl}
                          alt=""
                          loading="lazy"
                          className="size-full object-contain"
                        />
                        {now && (
                          <>
                            <span className="absolute inset-0 animate-pulse bg-[#E5484D]/10" />
                            <span
                              data-live="dup-wipe"
                              className="absolute size-3.5 -translate-x-1/2 -translate-y-1/2 animate-wipe rounded-full bg-white/30 ring-2 ring-white/70"
                            />
                          </>
                        )}
                        {(fixed || failed) && (
                          <span
                            className={cn(
                              "absolute end-1 top-1 flex size-4 animate-in items-center justify-center rounded-full text-[9px] font-bold text-white duration-300 zoom-in-50",
                              fixed ? "bg-[#2F8F45]" : "bg-[#B7791F]",
                            )}
                          >
                            {fixed ? "✓" : "!"}
                          </span>
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-[#E5E5E5]">
                          <span className="tabular-nums">
                            {t("where", {
                              scene: d.sceneIndex,
                              shot: d.shotOrder,
                            })}
                          </span>{" "}
                          · {d.what}
                          <span
                            className={cn(
                              "ms-2 rounded px-1.5 py-0.5 text-[10px] font-medium",
                              d.remove === "background"
                                ? "bg-[#2D8CEB]/15 text-[#7DB9F5]"
                                : "bg-[#7C5CD6]/20 text-[#C9B3FF]",
                            )}
                          >
                            {d.remove === "background"
                              ? t("inBackground")
                              : t("inSprite")}
                          </span>
                        </p>
                        <p className="mt-0.5 text-[#9A9A9A]">{d.why}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="me-auto text-[#8A8A8A]">
                  {t("summary", {
                    parts: picked.length,
                    pictures: byFile.size,
                    checked: found.checked,
                  })}
                </span>
                <button
                  type="button"
                  className={PRIMARY_BUTTON}
                  disabled={looking || fixing !== null || picked.length === 0}
                  onClick={() => void apply()}
                >
                  {t("apply", { parts: picked.length })}
                </button>
              </div>
            </>
          )
        ) : null}
      </div>

      <LiveCursors
        agents={agents}
        crew={crewSize(shots.length, 4)}
        finale={
          finale
            ? { text: finale.text, team: TEAM, onDone: () => setFinale(null) }
            : null
        }
      />
    </section>
  );
}
