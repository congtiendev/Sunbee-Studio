import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useTranslations } from "@/i18n";
import { cn } from "@/utils";
import { livingCandidate, type RequiredAsset, type SceneResource, type ScriptScene } from "@shared/types";
import { useMemo } from "react";
import { LiveCursors, crewSize, type LiveAgent } from "../script/live-cursors";

/** The lookers, for the finale. */
const TEAM = [
  { name: "Looker 1", member: 0 },
  { name: "Looker 2", member: 1 },
  { name: "Looker 3", member: 2 },
];
const RUNNING_BAR = "h-0.5 shrink-0 animate-shimmer bg-[linear-gradient(90deg,transparent,#4BA3FF,transparent)] bg-[length:45%_100%] bg-no-repeat";

/** One background as the server groups them: the same words are one picture, however many shots use it. */
interface Backdrop {
  key: string;
  ids: string[];
  description: string;
  scenes: number[];
  url?: string;
  ambients: RequiredAsset[];
}

function backdropsOf(scenes: ScriptScene[], bySlot: Map<string, SceneResource>): Backdrop[] {
  const byWords = new Map<string, Backdrop>();
  for (const scene of scenes) {
    if ((scene.shots?.length ?? 0) === 0) continue;
    for (const asset of scene.requiredAssets.filter(livingCandidate)) {
      const key = asset.description.trim();
      const entry = byWords.get(key) ?? { key, ids: [], description: key, scenes: [], ambients: [] };
      entry.ids.push(asset.id);
      if (!entry.scenes.includes(scene.index)) entry.scenes.push(scene.index);
      entry.url ??= bySlot.get(asset.id)?.candidate.url;
      byWords.set(key, entry);
    }
  }
  const all = [...byWords.values()];
  const owner = new Map(all.flatMap((b) => b.ids.map((id) => [id, b] as const)));
  for (const scene of scenes)
    for (const asset of scene.requiredAssets) {
      const bg = asset.ambientOf ? owner.get(asset.ambientOf) : undefined;
      if (bg && !bg.ambients.some((a) => a.description === asset.description)) bg.ambients.push(asset);
    }
  return all;
}

/** What an ambient sprite is, from its words ("…vật chuyển động của nền: <what>; <motion>. Vẽ RIÊNG…"). */
function thingOf(asset: RequiredAsset): string {
  const m = /nền:\s*([^.]*?)\.\s*Vẽ/u.exec(asset.description);
  return (m?.[1] ?? asset.description).trim();
}

/**
 * "Cho nền chuyển động" as it runs: every drawn background of the planned shots as a card, the lookers walking over
 * the ones the AI is looking at (all without moving things yet — the server looks at them in parallel), then each
 * thing found boxed on its background where the sprite will be laid, and the team's finale.
 */
export default function AmbienceDialog({
  open,
  onOpenChange,
  scenes,
  bySlot,
  running,
  ended,
  onFinished,
  added,
  error,
  onRun,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scenes: ScriptScene[];
  bySlot: Map<string, SceneResource>;
  running: boolean;
  /** The answer just came back: play the finale. */
  ended: boolean;
  onFinished: () => void;
  added: number | null;
  error: string | null;
  onRun: () => void;
}) {
  const t = useTranslations("videoStudio.assets.ambience");
  const backdrops = useMemo(() => backdropsOf(scenes, bySlot), [scenes, bySlot]);
  const found = backdrops.reduce((n, b) => n + b.ambients.length, 0);
  const waiting = backdrops.filter((b) => b.ambients.length === 0);

  const ROAM = ["[data-amb-bg]", "[data-live=count]"];
  const agents: LiveAgent[] = running
    ? TEAM.slice(0, Math.max(1, Math.min(TEAM.length, waiting.length))).map((m, k) => ({
        id: `look${k}`,
        name: m.name,
        member: m.member,
        targets: waiting.filter((_, i) => i % TEAM.length === k).map((b) => `[data-amb-bg="${CSS.escape(b.ids[0]!)}"] [data-live=thumb]`),
        walk: true,
        roam: ROAM,
      }))
    : [];

  return (
    <Dialog open={open} onOpenChange={(next) => !running && onOpenChange(next)}>
      <DialogContent className="dark flex h-[min(720px,88vh)] w-[min(1100px,94vw)] max-w-none flex-col gap-0 overflow-hidden border-[#2E2E2E] bg-[#151515] p-0 text-[#D4D4D4] sm:max-w-none">
        <DialogHeader className="shrink-0 border-b border-[#2A2A2A] px-4 py-3">
          <DialogTitle className="text-[#F2F2F2]">{t("button")}</DialogTitle>
          <DialogDescription className="text-xs text-[#8A8A8A]">{t("hint")}</DialogDescription>
        </DialogHeader>

        <div className="relative flex min-h-0 flex-1 flex-col">
          <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-[#2A2A2A] px-4 py-2">
            <span className="min-w-0 flex-1 truncate text-xs text-[#B5B5B5]">
              {running ? t("running") : added !== null ? t("done", { count: added }) : t("backgrounds", { count: backdrops.length })}
            </span>
            <span data-live="count" className="rounded-full bg-[#3FB950]/15 px-2.5 py-0.5 text-xs font-semibold text-[#6FD37E] tabular-nums">
              {t("found", { count: found })}
            </span>
            <Button size="sm" onClick={onRun} disabled={running || backdrops.length === 0}>
              {t(added === null ? "start" : "again")}
            </Button>
          </div>
          {running ? <div className={RUNNING_BAR} /> : <div className="h-0.5 shrink-0" />}
          {error && <p className="shrink-0 px-4 py-2 text-xs text-red-500 dark:text-red-400">{error}</p>}

          <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto p-3">
            {backdrops.length === 0 ? (
              <p className="text-xs text-[#8A8A8A]">{t("none")}</p>
            ) : (
              <div className="grid grid-cols-2 gap-2 lg:grid-cols-3">
                {backdrops.map((b, i) => {
                  const looking = running && b.ambients.length === 0;
                  return (
                    <article
                      key={b.key}
                      data-amb-bg={b.ids[0]}
                      style={{ animationDelay: `${Math.min(i, 12) * 40}ms`, animationFillMode: "both" }}
                      className={cn(
                        "relative animate-in overflow-hidden rounded-md border bg-[#1E1E1E] p-2 transition-[border-color,box-shadow] duration-500 fade-in-0 slide-in-from-bottom-2",
                        looking ? "border-[#2D8CEB]/60 shadow-[0_0_20px_rgba(45,140,235,0.15)]" : b.ambients.length ? "border-[#3FB950]/40" : "border-[#2A2A2A]",
                      )}
                    >
                      {looking && <div className={cn(RUNNING_BAR, "absolute inset-x-0 top-0")} />}
                      <div data-live="thumb" className="relative aspect-video overflow-hidden rounded bg-[#262626]">
                        {b.url ? (
                          <img src={b.url} alt="" loading="lazy" className="size-full object-cover" />
                        ) : (
                          <p className="line-clamp-6 p-2 text-[10px] leading-snug text-[#8A8A8A]">{b.description}</p>
                        )}
                        {b.ambients.map((a, k) =>
                          a.box ? (
                            <span
                              key={a.id}
                              title={thingOf(a)}
                              style={{ left: `${a.box.left * 100}%`, top: `${a.box.top * 100}%`, width: `${a.box.width * 100}%`, height: `${a.box.height * 100}%`, animationDelay: `${k * 200}ms` }}
                              className="absolute animate-in rounded-sm border-2 border-dashed border-[#6FD37E] bg-[#3FB950]/15 duration-500 zoom-in-75"
                            />
                          ) : null,
                        )}
                      </div>
                      <p className="mt-1.5 text-[11px] text-[#8A8A8A]">{t("scenes", { list: b.scenes.join(", ") })}</p>
                      {b.ambients.length > 0 ? (
                        <ul className="mt-1 space-y-0.5">
                          {b.ambients.map((a) => (
                            <li key={a.id} className="animate-in text-[11px] text-[#CFE9D3] duration-300 fade-in-0">
                              ✓ {thingOf(a)}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        !running && added !== null && <p className="mt-1 text-[11px] text-[#6E6E6E]">{t("still")}</p>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
          <LiveCursors agents={agents} crew={crewSize(waiting.length, 3)} finale={ended ? { text: t("finale"), team: TEAM, onDone: onFinished } : null} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
