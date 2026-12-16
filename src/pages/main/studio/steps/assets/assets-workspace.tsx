import { useTranslations } from "@/i18n";
import { ArrowLeftRightIcon, BrushIcon, CameraIcon, MusicIcon, PlayIcon, SearchIcon, StarFilledIcon, TextIcon, TrashBinIcon, type IconProps } from "@/icons";
import { cn } from "@/utils";
import { canSwapSource, sourceOf, type AssetSource } from "@shared/asset-source";
import { FRAME_RATIOS } from "@shared/frame-ratio";
import { isSpriteSheetText } from "@shared/prompt-lock";
import {
  isEditorText,
  isRealPhoto,
  solidBackdropColor,
  type FrameRatio,
  type RequiredAsset,
  type SceneResource,
  type SceneShot,
  type ScriptScene,
  type StyleTemplate,
} from "@shared/types";
import { useEffect, useMemo, useState, type ComponentType, type ReactNode } from "react";
import { roleGradient } from "../scene-cover";
import CandidatePreview from "./candidate-preview";
import { DarkMenuItem, DarkPopover } from "./dark-popover";
import { NO_GRAPHICS_SKILL } from "./graphics-skill-select";

/** What a slot not picked yet shows: by what it is. */
const COVERS: Record<string, { tint: string; Icon: ComponentType<IconProps> }> = {
  image: { tint: "text-sky-300", Icon: CameraIcon },
  video: { tint: "text-violet-300", Icon: PlayIcon },
  audio: { tint: "text-emerald-300", Icon: MusicIcon },
  graphic: { tint: "text-amber-300", Icon: BrushIcon },
  text: { tint: "text-teal-300", Icon: TextIcon },
};

/** A scene's assets under the shot each is for (scenes without shots: one group). */
function groupsOf(scene: ScriptScene) {
  const items = scene.requiredAssets.map((asset, assetIndex) => ({ asset, assetIndex }));
  const shots = scene.shots ?? [];
  if (shots.length === 0) return [{ key: "all", shot: undefined as SceneShot | undefined, items }];
  const byShot = shots
    .map((shot) => ({ key: `shot-${shot.order}`, shot: shot as SceneShot | undefined, items: items.filter((i) => i.asset.shot === shot.order) }))
    .filter((g) => g.items.length > 0);
  const rest = items.filter((i) => !shots.some((s) => s.order === i.asset.shot));
  return rest.length ? [...byShot, { key: "rest", shot: undefined, items: rest }] : byShot;
}

/** Editor text and plain-colour backdrops: the edit makes them, nothing to pick. */
const madeInEdit = (asset: RequiredAsset) => isEditorText(asset) || Boolean(solidBackdropColor(asset));

/** A picked picture the builder may play frame by frame: a sheet by its words, or any cut-out (it may come back a sheet). */
const playable = (asset: RequiredAsset, pick: SceneResource | undefined) =>
  pick?.candidate.mediaType === "image" && (isSpriteSheetText(asset.description) || asset.layer === "cutout");

const PANEL = "rounded-lg border border-[#2E2E2E] bg-[#1B1B1B]";
const HEAD = "flex h-9 shrink-0 items-center gap-2 border-b border-[#2E2E2E] px-3 text-[11px] font-semibold tracking-wide text-[#8A8A8A] uppercase";

export interface AssetsWorkspaceProps {
  videoName?: string;
  scenes: ScriptScene[];
  bySlot: Map<string, SceneResource>;
  filled: number;
  total: number;
  filledOf: (scene: ScriptScene) => number;
  frameRatio: FrameRatio;
  onFrameRatio: (ratio: FrameRatio) => void;
  skills: StyleTemplate[];
  skillId: string;
  onSkill: (id: string) => void;
  /** The tools of the step (prompts, backups, the AI's picture check). */
  onBatchPrompt: () => void;
  onRestore: () => void;
  onCheck: () => void;
  /** Adds looping sprites for the things that move in each background ("Cho nền chuyển động"). */
  onAmbience: () => void;
  ambienceBusy: boolean;
  check: { running: boolean; wrong: number } | null;
  /** The real-photo switches, shares and lists (drawn by the step), and how many photos are still missing. */
  realPanel: ReactNode;
  realBusy: boolean;
  realMissing: number;
  notes: string[];
  error: string | null;
  legend: string;
  onResearch: (scene: ScriptScene, assetIndex: number, asset: RequiredAsset) => void;
  onSwap: (asset: RequiredAsset, to: AssetSource, picked: boolean) => void;
  swapping: string | null;
  onClear: (assetId: string) => void;
  clearing: string | null;
  /** Plays a picked sprite sheet the way the builder will. */
  onSpritePreview: (asset: RequiredAsset) => void;
}

/**
 * Step 2 as a workspace, in the same dark editor look as step 3: a top bar with the step's tools, the scenes on the
 * left (how far each is), the scene picked in the middle — its shots, each with its pictures as cards — and the
 * picture picked on the right, with what can be done to it. Only the view: the step does the work.
 */
export function AssetsWorkspace(p: AssetsWorkspaceProps) {
  const t = useTranslations("videoStudio.assets");
  const tScript = useTranslations("videoStudio.script");
  const [onlyMissing, setOnlyMissing] = useState(false);
  const done = (scene: ScriptScene) => scene.requiredAssets.length > 0 && p.filledOf(scene) === scene.requiredAssets.length;
  const firstTodo = p.scenes.find((s) => s.requiredAssets.length > 0 && !done(s)) ?? p.scenes[0];
  const [sceneIndex, setSceneIndex] = useState<number | undefined>(firstTodo?.index);
  const [slotId, setSlotId] = useState<string | null>(null);
  const scene = p.scenes.find((s) => s.index === sceneIndex) ?? firstTodo;
  const shown = p.scenes.filter((s) => !onlyMissing || !done(s));
  const groups = useMemo(() => (scene ? groupsOf(scene) : []), [scene]);
  const slot = scene?.requiredAssets.find((a) => a.id === slotId);
  const slotIndex = scene && slot ? scene.requiredAssets.indexOf(slot) : -1;
  const ratio = p.frameRatio.replace(":", " / ");
  const tall = p.frameRatio === "9:16";

  // ↑ ↓ change scene (not while typing).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable || target.closest("[role=dialog]"))) return;
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const at = shown.findIndex((s) => s.index === scene?.index);
      const next = shown[at + (e.key === "ArrowDown" ? 1 : -1)];
      if (!next) return;
      e.preventDefault();
      setSceneIndex(next.index);
      setSlotId(null);
      document.getElementById(`scene-row-${next.index}`)?.scrollIntoView({ block: "nearest" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shown, scene]);

  const thumbOf = (s: ScriptScene) => {
    const backdrop = s.requiredAssets.find((a) => a.layer !== "cutout" && p.bySlot.has(a.id));
    return backdrop ? p.bySlot.get(backdrop.id)!.candidate : undefined;
  };
  const skillName = p.skillId === NO_GRAPHICS_SKILL ? t("graphicsSkillNone") : (p.skills.find((s) => s.id === p.skillId)?.name ?? t("graphicsSkillNone"));
  const percent = p.total ? Math.round((100 * p.filled) / p.total) : 0;

  /** A picture: the picked one fitted (a cut-out whole, over a checkerboard), else what kind of thing is missing. */
  const picture = (asset: RequiredAsset, pick: SceneResource | undefined, big = false) => {
    const cover = COVERS[madeInEdit(asset) ? "text" : asset.type] ?? COVERS.image!;
    const Icon = cover.Icon;
    const cutout = asset.layer === "cutout";
    const checker = cutout ? "bg-[repeating-conic-gradient(#2A2A2A_0%_25%,#202020_0%_50%)] bg-[length:12px_12px]" : "bg-[#141414]";
    if (pick && pick.candidate.mediaType === "image")
      return (
        <div className={cn("relative size-full overflow-hidden", checker)}>
          <img src={pick.candidate.previewUrl ?? pick.candidate.url} alt={pick.candidate.title} loading="lazy" className={cn("size-full", cutout ? "object-contain p-1" : "object-cover")} />
        </div>
      );
    if (pick) return <CandidatePreview candidate={pick.candidate} compact={!big} className="size-full bg-[#141414]" />;
    return (
      <div className={cn("flex size-full flex-col items-center justify-center gap-1.5", checker)}>
        <Icon className={cn(big ? "size-8" : "size-5", cover.tint, "opacity-80")} />
        {!madeInEdit(asset) && <span className="text-[10px] font-medium text-[#8A8A8A]">{t("notPicked")}</span>}
      </div>
    );
  };

  const badge = (label: string, tone: "gray" | "blue" | "amber" | "green" | "violet") => (
    <span
      className={cn(
        "rounded px-1.5 py-px text-[10px] font-semibold",
        tone === "gray" && "bg-[#2E2E2E] text-[#B5B5B5]",
        tone === "blue" && "bg-[#2D8CEB]/20 text-[#7DB9F5]",
        tone === "amber" && "bg-[#F5B83D]/15 text-[#F5C76A]",
        tone === "green" && "bg-[#3FB950]/15 text-[#6FD37E]",
        tone === "violet" && "bg-[#8E7CDB]/20 text-[#B4A6F0]",
      )}
    >
      {label}
    </span>
  );
  const badgesOf = (asset: RequiredAsset) => (
    <>
      {badge(tScript(`assetTypes.${asset.type}`), "gray")}
      {madeInEdit(asset) ? badge(t("editorText"), "green") : badge(isRealPhoto(asset) ? t("realPhoto") : t(`assetSources.${asset.source}`), isRealPhoto(asset) ? "blue" : "violet")}
      {asset.layer && badge(t(`layerBadge.${asset.layer}`), asset.layer === "cutout" ? "amber" : "gray")}
    </>
  );

  const darkButton = (label: ReactNode, onClick: () => void, opts: { primary?: boolean; danger?: boolean; disabled?: boolean; title?: string } = {}) => (
    <button
      type="button"
      disabled={opts.disabled}
      title={opts.title}
      onClick={onClick}
      className={cn(
        "flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40",
        opts.primary ? "bg-[#2D8CEB] text-white hover:bg-[#3D9BF5]" : opts.danger ? "bg-[#3A2224] text-[#FFB4B4] hover:bg-[#4A2A2C]" : "bg-[#2A2A2A] text-[#E5E5E5] hover:bg-[#353535]",
      )}
    >
      {label}
    </button>
  );

  return (
    <div className="flex h-[calc(100vh-150px)] min-h-[640px] flex-col overflow-hidden rounded-2xl border border-gray-200 bg-[#121212] text-[#D4D4D4] dark:border-gray-800">
      {/* Top bar: how far, the style and frame, the tools */}
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-[#2A2A2A] px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="text-sm font-semibold text-[#F2F2F2]">{t("title")}</span>
          <span className="flex items-center gap-2 text-xs text-[#8A8A8A] tabular-nums">
            <span className="h-1.5 w-28 overflow-hidden rounded-full bg-[#2A2A2A]">
              <span className={cn("block h-full rounded-full", percent === 100 ? "bg-[#3FB950]" : "bg-[#2D8CEB]")} style={{ width: `${percent}%` }} />
            </span>
            {t("ws.progress", { done: p.filled, total: p.total })}
          </span>
        </div>
        <div className="ms-auto flex flex-wrap items-center gap-2">
          <DarkPopover label={<span className="max-w-40 truncate">{t("ws.style")}: {skillName}</span>} title={t("graphicsSkillHint")} width={280}>
            {(close) => (
              <div className="max-h-80 overflow-y-auto">
                <p className="px-2 pt-1 pb-1.5 text-[10px] font-semibold tracking-wide text-[#8A8A8A] uppercase">{t("graphicsSkillLabel")}</p>
                {[{ id: NO_GRAPHICS_SKILL, name: t("graphicsSkillNone") }, ...p.skills].map((s) => (
                  <DarkMenuItem
                    key={s.id}
                    checked={s.id === p.skillId}
                    onClick={() => {
                      p.onSkill(s.id);
                      close();
                    }}
                  >
                    {s.name}
                  </DarkMenuItem>
                ))}
              </div>
            )}
          </DarkPopover>
          <div role="radiogroup" aria-label={t("frameRatioLabel")} className="flex h-7 items-center rounded-md bg-[#2A2A2A] p-0.5" title={t("frameRatioLabel")}>
            {FRAME_RATIOS.map((r) => (
              <button
                key={r}
                type="button"
                role="radio"
                aria-checked={r === p.frameRatio}
                onClick={() => p.onFrameRatio(r)}
                className={cn("h-6 cursor-pointer rounded px-2 text-[11px] font-semibold tabular-nums transition-colors", r === p.frameRatio ? "bg-[#2D8CEB] text-white" : "text-[#B5B5B5] hover:text-white")}
              >
                {r}
              </button>
            ))}
          </div>
          <span className="mx-1 h-5 w-px bg-[#333]" />
          <DarkPopover label={t("ws.realPhotos")} badge={p.realMissing} busy={p.realBusy} width={340}>
            {() => p.realPanel}
          </DarkPopover>
          <DarkPopover label={t("ws.tools")} badge={p.check && !p.check.running ? p.check.wrong : 0} busy={p.check?.running} width={250}>
            {(close) => (
              <>
                <DarkMenuItem
                  onClick={() => {
                    close();
                    p.onCheck();
                  }}
                  count={p.check && !p.check.running ? p.check.wrong : 0}
                >
                  {t("pictureCheck.openButton")}
                </DarkMenuItem>
                <DarkMenuItem
                  onClick={() => {
                    close();
                    p.onRestore();
                  }}
                >
                  {t("restorePicks.openButton")}
                </DarkMenuItem>
                <DarkMenuItem
                  onClick={() => {
                    close();
                    p.onAmbience();
                  }}
                >
                  {t(p.ambienceBusy ? "ambience.running" : "ambience.button")}
                </DarkMenuItem>
              </>
            )}
          </DarkPopover>
          {darkButton(t("batchPrompt.openButton"), p.onBatchPrompt, { primary: true })}
          <span className="flex size-7 cursor-help items-center justify-center rounded-md text-xs text-[#8A8A8A] hover:bg-[#2A2A2A]" title={p.legend} aria-label={t("badgeLegendLabel")}>
            ?
          </span>
        </div>
      </div>

      {(p.error || p.notes.length > 0) && (
        <div className="shrink-0 space-y-1 border-b border-[#2A2A2A] px-4 py-2 text-xs">
          {p.error && <p className="text-[#FF8A8E]">{p.error}</p>}
          {p.notes.map((n) => (
            <p key={n} className="text-[#B5B5B5]">
              {n}
            </p>
          ))}
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-[250px_minmax(0,1fr)_300px] gap-2 p-2">
        {/* Scenes */}
        <section className={cn(PANEL, "flex min-h-0 flex-col")}>
          <div className={HEAD}>
            {t("ws.scenes")}
            <div className="ms-auto flex rounded-md bg-[#262626] p-0.5 normal-case">
              {[false, true].map((missing) => (
                <button
                  key={String(missing)}
                  type="button"
                  aria-pressed={onlyMissing === missing}
                  onClick={() => setOnlyMissing(missing)}
                  className={cn("cursor-pointer rounded px-1.5 py-0.5 text-[10px] font-semibold tracking-normal", onlyMissing === missing ? "bg-[#3A3A3A] text-white" : "text-[#8A8A8A] hover:text-white")}
                >
                  {missing ? t("ws.missing", { count: p.scenes.filter((s) => s.requiredAssets.length > 0 && !done(s)).length }) : t("ws.all", { count: p.scenes.length })}
                </button>
              ))}
            </div>
          </div>
          <ul className="custom-scrollbar min-h-0 flex-1 space-y-0.5 overflow-y-auto p-1.5">
            {shown.map((s) => {
              const filled = p.filledOf(s);
              const totalHere = s.requiredAssets.length;
              const on = s.index === scene?.index;
              const thumb = thumbOf(s);
              return (
                <li key={s.index} id={`scene-row-${s.index}`}>
                  <button
                    type="button"
                    onClick={() => {
                      setSceneIndex(s.index);
                      setSlotId(null);
                    }}
                    className={cn("flex w-full cursor-pointer items-center gap-2.5 rounded-md p-1.5 text-start transition-colors", on ? "bg-[#2D8CEB]/15 ring-1 ring-[#2D8CEB]/60" : "hover:bg-[#242424]")}
                  >
                    <span className={cn("relative h-10 w-14 shrink-0 overflow-hidden rounded bg-linear-to-br", roleGradient(s.narrativeRole))}>
                      {thumb && thumb.mediaType === "image" ? (
                        <img src={thumb.previewUrl ?? thumb.url} alt="" loading="lazy" className="size-full object-cover" />
                      ) : (
                        <span className="flex size-full items-center justify-center text-sm font-bold text-white tabular-nums">{s.index}</span>
                      )}
                      {thumb && <span className="absolute start-0.5 top-0.5 rounded-sm bg-black/70 px-1 text-[9px] font-bold text-white tabular-nums">{s.index}</span>}
                      {s.heroMoment && <StarFilledIcon className="absolute end-0.5 top-0.5 size-3 text-yellow-400 drop-shadow" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-semibold text-[#EDEDED]">{t("scene", { index: s.index })}</span>
                        <span className="truncate text-[10px] text-[#8A8A8A]">{tScript(`narrativeRoles.${s.narrativeRole}`)}</span>
                      </span>
                      <span className="mt-0.5 block truncate text-[10.5px] text-[#8A8A8A]">{s.content}</span>
                      {totalHere > 0 && (
                        <span className="mt-1 flex items-center gap-1.5">
                          <span className="h-1 flex-1 overflow-hidden rounded-full bg-[#2E2E2E]">
                            <span className={cn("block h-full", filled === totalHere ? "bg-[#3FB950]" : "bg-[#F5B83D]")} style={{ width: `${(100 * filled) / totalHere}%` }} />
                          </span>
                          <span className={cn("text-[10px] font-semibold tabular-nums", filled === totalHere ? "text-[#6FD37E]" : "text-[#F5C76A]")}>
                            {filled}/{totalHere}
                          </span>
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        {/* The scene: its shots, each with its pictures */}
        <section className={cn(PANEL, "flex min-h-0 flex-col")}>
          {scene ? (
            <>
              <div className="shrink-0 border-b border-[#2E2E2E] px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-[#F2F2F2]">{t("scene", { index: scene.index })}</span>
                  <span className="text-xs text-[#8A8A8A]">
                    {tScript(`narrativeRoles.${scene.narrativeRole}`)} · {scene.estimatedDurationSec}s
                  </span>
                  {scene.heroMoment && <StarFilledIcon className="size-3.5 text-yellow-400" />}
                  {scene.requiredAssets.length > 0 && (
                    <span className={cn("ms-auto rounded px-2 py-0.5 text-[11px] font-semibold tabular-nums", done(scene) ? "bg-[#3FB950]/15 text-[#6FD37E]" : "bg-[#F5B83D]/15 text-[#F5C76A]")}>
                      {p.filledOf(scene)}/{scene.requiredAssets.length}
                    </span>
                  )}
                </div>
                <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-[#B5B5B5]">{scene.content}</p>
              </div>
              <div className="custom-scrollbar min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
                {scene.requiredAssets.length === 0 && <p className="text-xs text-[#8A8A8A]">{t("noAssets")}</p>}
                {groups.map((g) => (
                  <div key={g.key}>
                    <div className="mb-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      {g.shot ? (
                        <>
                          <span className="rounded bg-[#2A2A2A] px-1.5 py-0.5 text-[10.5px] font-bold text-[#E5E5E5]">{t("shotHeader", { order: g.shot.order, total: scene.shots?.length ?? 1 })}</span>
                          <span className="text-[11px] text-[#B5B5B5]">
                            {tScript(`shotSizes.${g.shot.shotSize}`)} · {t(`shotAngles.${g.shot.angle}`)} · {g.shot.durationSec}s
                          </span>
                          <span className="min-w-0 truncate text-[11px] text-[#8A8A8A]">— {g.shot.subject}</span>
                          {g.shot.technique?.trim() && <span className="text-[11px] text-[#7DB9F5]">· {g.shot.technique}</span>}
                        </>
                      ) : (
                        (scene.shots?.length ?? 0) > 0 && <span className="text-[11px] font-semibold text-[#8A8A8A]">{t("otherAssets")}</span>
                      )}
                    </div>
                    <div className="grid gap-2.5" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${tall ? 108 : 168}px, 1fr))` }}>
                      {g.items.map(({ asset, assetIndex }) => {
                        const pick = p.bySlot.get(asset.id);
                        const on = asset.id === slotId;
                        const editOnly = madeInEdit(asset);
                        return (
                          <button
                            key={asset.id}
                            type="button"
                            onClick={() => setSlotId(asset.id)}
                            onDoubleClick={() => !editOnly && p.onResearch(scene, assetIndex, asset)}
                            className={cn(
                              "group overflow-hidden rounded-md border bg-[#202020] text-start transition-colors",
                              on ? "border-[#2D8CEB] ring-1 ring-[#2D8CEB]" : pick || editOnly ? "border-[#2E2E2E] hover:border-[#4A4A4A]" : "border-dashed border-[#4A4A4A] hover:border-[#6A6A6A]",
                            )}
                          >
                            <div className="relative" style={{ aspectRatio: ratio }}>
                              {picture(asset, pick)}
                              {!editOnly && (
                                <span
                                  role="button"
                                  tabIndex={-1}
                                  title={t(pick ? "change" : "research.open")}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    p.onResearch(scene, assetIndex, asset);
                                  }}
                                  className="absolute end-1.5 top-1.5 flex size-6 items-center justify-center rounded-full bg-black/70 text-white opacity-0 transition-opacity group-hover:opacity-100 hover:bg-[#2D8CEB]"
                                >
                                  <SearchIcon className="size-3.5" />
                                </span>
                              )}
                              {playable(asset, pick) && isSpriteSheetText(asset.description) && (
                                <span
                                  role="button"
                                  tabIndex={-1}
                                  title={t("spritePreview.open")}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    p.onSpritePreview(asset);
                                  }}
                                  className="absolute end-1.5 bottom-1.5 flex size-6 items-center justify-center rounded-full bg-black/70 text-white opacity-0 transition-opacity group-hover:opacity-100 hover:bg-[#2D8CEB]"
                                >
                                  <PlayIcon className="size-3.5" />
                                </span>
                              )}
                              {pick && pick.assetDescription !== asset.description && (
                                <span className="absolute start-1.5 top-1.5 rounded bg-[#F5B83D] px-1 text-[9px] font-bold text-black" title={t("outdated")}>
                                  !
                                </span>
                              )}
                            </div>
                            <div className="space-y-1 p-2">
                              {editOnly && asset.text && <p className="line-clamp-1 text-[11px] font-semibold text-[#F2F2F2]">{asset.text}</p>}
                              <p className="line-clamp-2 text-[11px] leading-snug text-[#C8C8C8]" title={asset.description}>
                                {asset.description}
                              </p>
                              <div className="flex flex-wrap gap-1">{badgesOf(asset)}</div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p className="p-4 text-xs text-[#8A8A8A]">{t("noAnalysis")}</p>
          )}
        </section>

        {/* The picture picked, or what the scene still needs */}
        <section className={cn(PANEL, "flex min-h-0 flex-col")}>
          <div className={HEAD}>{slot ? t("ws.picture") : t("ws.sceneNeeds")}</div>
          <div className="custom-scrollbar min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
            {scene && slot ? (
              (() => {
                const pick = p.bySlot.get(slot.id);
                const editOnly = madeInEdit(slot);
                return (
                  <>
                    <div className="overflow-hidden rounded-md border border-[#2E2E2E]" style={{ aspectRatio: ratio, maxHeight: tall ? 380 : undefined }}>
                      {picture(slot, pick, true)}
                    </div>
                    {editOnly && slot.text && <p className="text-sm font-semibold whitespace-pre-line text-[#F2F2F2]">{slot.text}</p>}
                    <p className="text-xs leading-relaxed text-[#D4D4D4]">{slot.description}</p>
                    <div className="flex flex-wrap gap-1">{badgesOf(slot)}</div>
                    <dl className="space-y-1 text-[11px]">
                      <div className="flex gap-2">
                        <dt className="w-16 shrink-0 text-[#8A8A8A]">{t("ws.source")}</dt>
                        <dd className="min-w-0 text-[#C8C8C8]">
                          {editOnly ? t("editorTextHint") : pick ? `${t(`sources.${pick.candidate.sourceKey}`, { defaultValue: pick.candidate.sourceKey })}${pick.candidate.attribution ? ` · ${pick.candidate.attribution}` : ""}` : t("notPicked")}
                          {slot.sourceLock && <span title={t("swap.pinned")}> ✋</span>}
                        </dd>
                      </div>
                      {slot.placement && (
                        <div className="flex gap-2">
                          <dt className="w-16 shrink-0 text-[#8A8A8A]">{t("placementLabel")}</dt>
                          <dd className="min-w-0 text-[#C8C8C8]">{slot.placement}</dd>
                        </div>
                      )}
                    </dl>
                    {pick && pick.assetDescription !== slot.description && <p className="rounded-md bg-[#F5B83D]/10 px-2 py-1.5 text-[11px] text-[#F5C76A]">{t("outdated")}</p>}
                    {!editOnly && (
                      <div className="grid gap-1.5 pt-1">
                        {darkButton(
                          <>
                            <SearchIcon className="size-3.5" />
                            {t(pick ? "change" : "research.open")}
                          </>,
                          () => p.onResearch(scene, slotIndex, slot),
                          { primary: true },
                        )}
                        {playable(slot, pick) &&
                          darkButton(
                            <>
                              <PlayIcon className="size-3.5" />
                              {t("spritePreview.open")}
                            </>,
                            () => p.onSpritePreview(slot),
                          )}
                        <div className="grid grid-cols-2 gap-1.5">
                          {canSwapSource(slot) &&
                            darkButton(
                              <>
                                <ArrowLeftRightIcon className="size-3.5" />
                                {t(sourceOf(slot) === "real" ? "swap.toDrawn" : "swap.toReal")}
                              </>,
                              () => p.onSwap(slot, sourceOf(slot) === "real" ? "drawn" : "real", Boolean(pick)),
                              { disabled: p.swapping === slot.id },
                            )}
                          {pick &&
                            darkButton(
                              <>
                                <TrashBinIcon className="size-3.5" />
                                {t("remove")}
                              </>,
                              () => p.onClear(slot.id),
                              { danger: true, disabled: p.clearing === slot.id },
                            )}
                        </div>
                      </div>
                    )}
                  </>
                );
              })()
            ) : scene ? (
              (() => {
                const missing = scene.requiredAssets.filter((a) => !madeInEdit(a) && !p.bySlot.has(a.id));
                return (
                  <>
                    <p className="text-[11px] leading-relaxed text-[#8A8A8A]">{t("ws.pickHint")}</p>
                    {missing.length === 0 ? (
                      scene.requiredAssets.length > 0 && <p className="rounded-md bg-[#3FB950]/10 px-2 py-1.5 text-xs text-[#6FD37E]">{t("ws.sceneDone")}</p>
                    ) : (
                      <ul className="space-y-1">
                        {missing.map((a) => (
                          <li key={a.id}>
                            <button type="button" onClick={() => setSlotId(a.id)} className="w-full cursor-pointer rounded-md bg-[#242424] px-2 py-1.5 text-start hover:bg-[#2E2E2E]">
                              <span className="line-clamp-2 text-[11px] text-[#D4D4D4]">{a.description}</span>
                              <span className="mt-1 flex flex-wrap gap-1">{badgesOf(a)}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                );
              })()
            ) : null}
          </div>
        </section>
      </div>
    </div>
  );
}
