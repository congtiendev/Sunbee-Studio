import { useTranslations } from "@/i18n";
import { cn } from "@/utils";
import type { PictureCheckLive, PictureCheckLivePicture } from "@shared/types";
import { useEffect, useMemo, useRef } from "react";
import { fly, isVisible } from "../script/fly-chip";
import { LiveCursors, crewSize, type LiveAgent } from "../script/live-cursors";

/** The check team, for the finale. */
const TEAM = [
  { name: "Inspector 1", member: 0 },
  { name: "Inspector 2", member: 1 },
  { name: "Inspector 3", member: 2 },
  { name: "Comparer", member: 3 },
  { name: "Keeper", member: 4 },
];
const RUNNING_BAR = "h-0.5 shrink-0 animate-shimmer bg-[linear-gradient(90deg,transparent,#4BA3FF,transparent)] bg-[length:45%_100%] bg-no-repeat";

/**
 * The picture check as it runs, in the workspace's dark look: every scene sent to the AI with its pictures, the
 * inspectors on the scenes being looked at (three at a time, as the server does), each picture's verdict stamped on it
 * as it comes and flown to the count, then each character's pictures side by side while their look is compared, then
 * the reference pictures picked. All from what the server reports (`GET /api/assets/picture-check/live`). When the
 * check is back, `ended` plays the finale and `onFinished` hands the results back.
 */
export function PictureCheckLiveBoard({
  live,
  ended,
  onFinished,
  className,
}: {
  live: PictureCheckLive | null;
  ended: boolean;
  onFinished: () => void;
  className?: string;
}) {
  const t = useTranslations("videoStudio.assets.pictureCheck.live");
  const root = useRef<HTMLDivElement>(null);
  const scenes = useMemo(() => live?.scenes ?? [], [live]);
  const looks = useMemo(() => live?.looks ?? [], [live]);
  const working = !ended && Boolean(live?.active);
  const doneScenes = scenes.filter((s) => s.state === "done").length;
  const share = ended ? 1 : scenes.length ? (doneScenes / scenes.length) * (looks.length ? 0.8 : 0.9) + (live?.phase === "references" ? 0.1 : 0) : 0.05;

  // ---- chips: each scene's answer (and each look's) flies to the count it changes
  const seenScenes = useRef(new Set<number>());
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let k = 0;
    for (const scene of scenes) {
      if (scene.state !== "done" || seenScenes.current.has(scene.index)) continue;
      seenScenes.current.add(scene.index);
      const card = el.querySelector(`[data-check-scene="${scene.index}"]`);
      if (!card || !isVisible(card, el) || k >= 4) continue;
      const wrong = scene.pictures.filter((p) => p.ok === false).length;
      fly(
        el,
        card,
        el.querySelector(wrong ? "[data-live=count-wrong]" : "[data-live=count-ok]"),
        wrong ? t("wrongChip", { n: scene.index, count: wrong }) : `${t("scene", { n: scene.index })} ✓`,
        wrong ? "#C23B40" : "#2F8F45",
        k++ * 150,
      );
    }
  }, [scenes, t]);
  const seenLooks = useRef(0);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    looks.forEach((look, i) => {
      if (look.state !== "done" || i < seenLooks.current) return;
      seenLooks.current = i + 1;
      if (look.wrong > 0) fly(el, el.querySelector(`[data-check-look="${i}"]`), el.querySelector("[data-live=count-wrong]"), t("lookChip", { name: look.name, count: look.wrong }), "#B7791F");
    });
  }, [looks, t]);

  // Keeps the scene (or look) being worked on in view.
  const focus = looks.findIndex((l) => l.state === "working");
  const focusScene = scenes.find((s) => s.state === "working")?.index;
  useEffect(() => {
    const el = root.current;
    const target = focus >= 0 ? el?.querySelector(`[data-check-look="${focus}"]`) : focusScene !== undefined ? el?.querySelector(`[data-check-scene="${focusScene}"]`) : null;
    const scroller = el?.querySelector<HTMLElement>("[data-scroll]");
    if (!target || !scroller) return;
    const delta = target.getBoundingClientRect().top - scroller.getBoundingClientRect().top - scroller.clientHeight * 0.3;
    if (Math.abs(delta) > 8) scroller.scrollBy({ top: delta, behavior: "smooth" });
  }, [focus, focusScene]);

  // ---- the agents at work: only the jobs the server reports right now
  // What they glance at while they wait: the scenes and looks on screen, the two counts.
  const ROAM = ["[data-check-scene]", "[data-check-look]", "[data-live=count-ok]", "[data-live=count-wrong]"];
  const agents: LiveAgent[] = [];
  if (working && live) {
    scenes
      .filter((s) => s.state === "working")
      .slice(0, 3)
      .forEach((scene, k) =>
        agents.push({
          id: `scene${scene.index}`,
          name: `Inspector ${k + 1}`,
          member: k,
          targets: [`[data-check-scene="${scene.index}"] [data-live=thumb]`, `[data-check-scene="${scene.index}"]`],
          walk: true,
          roam: ROAM,
        }),
      );
    if (focus >= 0) agents.push({ id: "look", name: "Comparer", member: 3, targets: [`[data-check-look="${focus}"] [data-live=thumb]`], walk: true, roam: ROAM });
    if (live.phase === "references") agents.push({ id: "keep", name: "Keeper", member: 4, targets: ["[data-live=references]"], roam: ROAM });
  }

  const hint = ended ? t("finale") : t(live?.phase === "looks" ? "hintLooks" : live?.phase === "references" ? "hintReferences" : "hintScenes");

  return (
    <div ref={root} role="status" aria-live="polite" className={cn("dark relative flex h-[min(600px,62vh)] shrink-0 flex-col overflow-hidden rounded-xl border border-[#2E2E2E] bg-[#151515] text-[#D4D4D4]", className)}>
      {/* Where it stands: the counts the answers fly to, and the bar */}
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-b border-[#2A2A2A] px-4 py-2.5">
        <span className="text-sm font-semibold text-[#F2F2F2]">{t("title")}</span>
        <span className="min-w-0 flex-1 truncate text-xs text-[#8A8A8A]">{hint}</span>
        <span data-live="count-wrong" className="inline-flex items-center gap-1 rounded-full bg-[#E5484D]/15 px-2.5 py-0.5 text-xs font-semibold text-[#FF8A8E] tabular-nums">
          ✗ {live?.wrong ?? 0} {t("wrong")}
        </span>
        <span data-live="count-ok" className="inline-flex items-center gap-1 rounded-full bg-[#3FB950]/15 px-2.5 py-0.5 text-xs font-semibold text-[#6FD37E] tabular-nums">
          ✓ {live?.ok ?? 0} {t("ok")}
        </span>
      </div>
      <div className="h-1 shrink-0 bg-[#222]">
        <div className={cn("h-full transition-[width] duration-700 ease-out", ended ? "bg-[#3FB950]" : "bg-[#2D8CEB]")} style={{ width: `${Math.round(share * 100)}%` }} />
      </div>
      {working ? <div className={RUNNING_BAR} /> : <div className="h-0.5 shrink-0" />}

      <div data-scroll="" className="custom-scrollbar min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
        {/* 1. Each scene's pictures against their words */}
        <section className="space-y-2">
          <h3 className="text-[11px] font-semibold tracking-wide text-[#8A8A8A] uppercase">{t("scenes", { done: doneScenes, total: scenes.length })}</h3>
          {!live ? (
            <p className="flex items-center gap-2 text-xs text-[#8A8A8A]">
              <span className="size-3 animate-spin rounded-full border-2 border-white/15 border-t-[#4BA3FF]" />
              {t("gathering")}
            </p>
          ) : scenes.length === 0 ? (
            <p className="text-xs text-[#8A8A8A]">{t("nothingNew")}</p>
          ) : (
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-3">
              {scenes.map((scene, i) => (
                <article
                  key={scene.index}
                  data-check-scene={scene.index}
                  style={{ animationDelay: `${Math.min(i, 12) * 40}ms`, animationFillMode: "both" }}
                  className={cn(
                    "relative animate-in overflow-hidden rounded-md border bg-[#1E1E1E] p-2 transition-[border-color,box-shadow,opacity] duration-500 fade-in-0 slide-in-from-bottom-2",
                    scene.state === "working"
                      ? "border-[#2D8CEB]/60 shadow-[0_0_20px_rgba(45,140,235,0.15)]"
                      : scene.state === "done"
                        ? scene.pictures.some((p) => p.ok === false)
                          ? "border-[#E5484D]/40"
                          : "border-[#3FB950]/30"
                        : "border-[#2A2A2A] opacity-60",
                  )}
                >
                  {scene.state === "working" && <div className={cn(RUNNING_BAR, "absolute inset-x-0 top-0")} />}
                  <div className="mb-1.5 flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-[#E5E5E5]">{t("scene", { n: scene.index })}</span>
                    {scene.state === "working" && <span className="size-1.5 animate-pulse rounded-full bg-[#4BA3FF]" />}
                  </div>
                  <Thumbs pictures={scene.pictures} />
                </article>
              ))}
            </div>
          )}
        </section>

        {/* 2. Each character's pictures side by side */}
        {looks.length > 0 && (
          <section className="space-y-2">
            <h3 className="text-[11px] font-semibold tracking-wide text-[#8A8A8A] uppercase">{t("looks")}</h3>
            {looks.map((look, i) => (
              <article
                key={i}
                data-check-look={i}
                className={cn(
                  "animate-in rounded-md border bg-[#1E1E1E] p-2 duration-500 fade-in-0 slide-in-from-bottom-2",
                  look.state === "working" ? "border-[#2D8CEB]/60 shadow-[0_0_20px_rgba(45,140,235,0.15)]" : look.wrong ? "border-[#F5B83D]/40" : "border-[#3FB950]/30",
                )}
              >
                <div className="mb-1.5 flex items-center gap-2 text-xs">
                  <span className="font-semibold text-[#E5E5E5]">{look.name}</span>
                  <span className="text-[#6E6E6E] tabular-nums">· {look.pictures.length}</span>
                  {look.state === "done" && (
                    <span key="v" className={cn("ms-auto animate-in font-semibold duration-300 zoom-in-150", look.wrong ? "text-[#F5C76A]" : "text-[#6FD37E]")}>
                      {look.wrong ? `✗ ${look.wrong}` : "✓"}
                    </span>
                  )}
                </div>
                <Thumbs pictures={look.pictures} />
              </article>
            ))}
          </section>
        )}

        {/* 3. Reference pictures */}
        {(live?.phase === "references" || (ended && looks.length > 0)) && (
          <p data-live="references" className="flex animate-in items-center gap-2 text-xs text-[#B5B5B5] fade-in-0">
            {working ? <span className="size-3 animate-spin rounded-full border-2 border-white/15 border-t-[#4BA3FF]" /> : <span className="text-[#6FD37E]">✓</span>}
            {t("references")}
          </p>
        )}
      </div>

      <LiveCursors agents={agents} crew={crewSize(scenes.length, 4)} finale={ended ? { text: t("finale"), team: TEAM, onDone: onFinished } : null} />
    </div>
  );
}

/** A row of pictures, each stamped with its verdict once it has one. */
function Thumbs({ pictures }: { pictures: PictureCheckLivePicture[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {pictures.map((p) => (
        <span key={p.assetId} data-live="thumb" title={p.label} className="relative block h-12 w-16 shrink-0">
          <img
            src={p.imageUrl}
            alt=""
            loading="lazy"
            className={cn(
              "size-full rounded bg-[repeating-conic-gradient(#2A2A2A_0_25%,#1E1E1E_0_50%)] bg-[length:10px_10px] object-contain ring-1 transition-[box-shadow] duration-300",
              p.ok === false ? "ring-2 ring-[#E5484D]" : p.ok ? "ring-[#3FB950]/50" : "ring-[#333]",
            )}
          />
          {p.ok !== undefined && (
            <span
              className={cn(
                "absolute -end-1 -top-1 flex size-4 animate-in items-center justify-center rounded-full text-[9px] font-bold text-white ring-2 ring-[#1E1E1E] duration-300 zoom-in-0",
                p.ok ? "bg-[#2F8F45]" : "bg-[#C23B40]",
              )}
            >
              {p.ok ? "✓" : "✗"}
            </span>
          )}
        </span>
      ))}
    </div>
  );
}
