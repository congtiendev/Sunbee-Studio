import { pickGenreSkill } from "@shared/skill-resolution";
import { SkeletonPanel } from "@/components/shared/skeleton-blocks";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Progress } from "@/components/ui/progress-bar";
import { Spinner } from "@/components/ui/spinner";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useTranslations } from "@/i18n";
import {
  BrushIcon,
  CameraIcon,
  ArrowLeftRightIcon,
  ChevronDownIcon,
  InfoIcon,
  ListIcon,
  MusicIcon,
  PlayIcon,
  SearchIcon,
  StarFilledIcon,
  TextIcon,
  TrashBinIcon,
  type IconProps,
} from "@/icons";
import { apiClient } from "@/lib/api-client";
import { pathParams } from "@/lib/paths";
import { useSearchParams } from "react-router";
import { cn } from "@/utils";
import type {
  AssetCandidate,
  ResearchSourceInfo,
  SceneResource,
  SceneShot,
  ScriptAnalysisRecord,
  ScriptScene,
  StyleTemplate,
} from "@shared/types";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
} from "react";
import {
  DEFAULT_FRAME_RATIO,
  FRAME_RATIOS,
  isFrameRatio,
} from "@shared/frame-ratio";
import {
  DEFAULT_REAL_BACKGROUND_PERCENT,
  descriptionKey,
  realBackgroundGroups,
} from "@shared/real-backgrounds";
import {
  canSwapSource,
  sourceOf,
  type AssetSource,
} from "@shared/asset-source";
import { DEFAULT_REAL_ITEM_PERCENT, realItemGroups } from "@shared/real-items";
import {
  isEditorText,
  isRealBackground,
  isRealPhoto,
  isRealPhotoItem,
  needsImage,
  solidBackdropColor,
  type FrameRatio,
  type RequiredAsset,
} from "@shared/types";
import type { StepComponentProps } from "../registry";
import { useStepSave } from "../step-save";
import BatchPromptDialog from "./batch-prompt-dialog";
import PictureCheckDialog from "./picture-check-dialog";
import RestorePicksDialog from "./restore-picks-dialog";
import CandidatePreview from "./candidate-preview";
import GraphicsSkillSelect, {
  NO_GRAPHICS_SKILL,
} from "./graphics-skill-select";
import RealBackgroundsDialog, {
  type RealPhotoRow,
} from "./real-backgrounds-dialog";
import ResearchSheet, { type ResearchTarget } from "./research-sheet";
import { CategoryChips } from "@/pages/main/library/sound-effects/category-chips";
import { RowActionButton } from "@/pages/main/library/sound-effects/sound-row";
import { roleGradient } from "../scene-cover";
import { blobToDataUrl, sceneContextOf } from "./scene-context";

/** Cover art of an asset not picked yet (like the sound library's category art): by what it is. */
const ASSET_COVERS: Record<
  string,
  { gradient: string; Icon: ComponentType<IconProps> }
> = {
  image: { gradient: "from-sky-400 to-indigo-500", Icon: CameraIcon },
  video: { gradient: "from-violet-400 to-fuchsia-500", Icon: PlayIcon },
  audio: { gradient: "from-brand-400 to-brand-600", Icon: MusicIcon },
  graphic: { gradient: "from-amber-300 to-orange-400", Icon: BrushIcon },
  text: { gradient: "from-emerald-400 to-teal-500", Icon: TextIcon },
};

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** A scene's assets under the shot each is for (scenes without shots: one group). */
function assetGroupsOf(scene: ScriptScene) {
  const items = scene.requiredAssets.map((asset, assetIndex) => ({
    asset,
    assetIndex,
  }));
  const shots = scene.shots ?? [];
  if (shots.length === 0)
    return [{ key: "all", shot: undefined as SceneShot | undefined, items }];
  const byShot = shots
    .map((shot) => ({
      key: `shot-${shot.order}`,
      shot: shot as SceneShot | undefined,
      items: items.filter((item) => item.asset.shot === shot.order),
    }))
    .filter((group) => group.items.length > 0);
  const rest = items.filter(
    (item) => !shots.some((shot) => shot.order === item.asset.shot),
  );
  return rest.length
    ? [...byShot, { key: "rest", shot: undefined, items: rest }]
    : byShot;
}

/** Step 2 — research and pick the media every scene needs. */
export default function AssetsStep({
  videoId,
  onComplete,
  onSaveChange,
}: StepComponentProps) {
  const t = useTranslations("videoStudio.assets");
  const tScript = useTranslations("videoStudio.script");

  const [version, setVersion] = useState<ScriptAnalysisRecord | null>(null);
  const [sources, setSources] = useState<ResearchSourceInfo[]>([]);
  const [selections, setSelections] = useState<SceneResource[]>([]);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [target, setTarget] = useState<ResearchTarget | null>(null);
  const [clearing, setClearing] = useState<string | null>(null);
  const [imageSkills, setImageSkills] = useState<StyleTemplate[]>([]);
  const [graphicsSkillId, setGraphicsSkillId] = useState(NO_GRAPHICS_SKILL);
  // Picks save themselves as they're made; the graphics skill choice is the
  // one thing here that waits for Save (kept in the account settings).
  const [savedGraphicsSkillId, setSavedGraphicsSkillId] =
    useState(NO_GRAPHICS_SKILL);
  // The video's frame shape, saved on the video itself (also with Save).
  const [frameRatio, setFrameRatio] = useState<FrameRatio>(DEFAULT_FRAME_RATIO);
  const [savedFrameRatio, setSavedFrameRatio] =
    useState<FrameRatio>(DEFAULT_FRAME_RATIO);
  const [savingSkill, setSavingSkill] = useState(false);
  const [skillSavedAt, setSkillSavedAt] = useState<Date | null>(null);
  const [referenceImages, setReferenceImages] = useState<string[]>([]);
  // Step 3's review sent pictures back with "rewrite & download": the prompt dialog opens and does it on its own.
  const [searchParams, setSearchParams] = useSearchParams();
  const reviewPackAsked = searchParams.get(pathParams.redoPrompts) === "1";
  const clearReviewPack = () =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete(pathParams.redoPrompts);
        return next;
      },
      { replace: true },
    );
  // The box of problems sent scenes back ("Làm lại ảnh cảnh 6"): the dialog plans them again, writes the prompts, saves the pack.
  const redoScenesAsked = (searchParams.get(pathParams.redoScenes) ?? "")
    .split(",")
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0);
  const clearRedoScenes = () =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete(pathParams.redoScenes);
        next.delete(pathParams.redoReplan);
        return next;
      },
      { replace: true },
    );
  /** The dialog that puts pictures back from a backup. */
  const [restoreOpen, setRestoreOpen] = useState(false);
  /** The AI's check of the picked pictures against their words. */
  const [checkOpen, setCheckOpen] = useState(false);
  /** From the check: write the prompts of the pictures found wrong again (the prompt dialog does it on its own). */
  const rewriteChecked = () => {
    setCheckOpen(false);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set(pathParams.redoPrompts, "1");
        return next;
      },
      { replace: true },
    );
    setBatchPromptOpen(true);
  };
  const [batchPromptOpen, setBatchPromptOpen] = useState(
    reviewPackAsked || redoScenesAsked.length > 0,
  );
  // Real photos found and inserted by the app (progress of the running pass, null when idle).
  const [autoPhotos, setAutoPhotos] = useState<{
    done: number;
    total: number;
    failed: number;
  } | null>(null);
  const autoPhotosStop = useRef(false);
  // The video's "nền ảnh thật" switch: applied at once (not with Save), since it changes the scenes' pictures.
  const [realBackgrounds, setRealBackgrounds] = useState(false);
  // The share of backgrounds aimed at (percent): the saved value, and what is being typed.
  const [realPercent, setRealPercent] = useState(
    DEFAULT_REAL_BACKGROUND_PERCENT,
  );
  const [realPercentDraft, setRealPercentDraft] = useState(
    String(DEFAULT_REAL_BACKGROUND_PERCENT),
  );
  const [applyingReal, setApplyingReal] = useState(false);
  const [realNote, setRealNote] = useState<string | null>(null);
  const [realDialogOpen, setRealDialogOpen] = useState(false);
  const [confirmRealOff, setConfirmRealOff] = useState(false);
  // The same for the small items ("item ảnh thật": objects with the background removed).
  const [realItems, setRealItems] = useState(false);
  const [realItemPercent, setRealItemPercent] = useState(
    DEFAULT_REAL_ITEM_PERCENT,
  );
  const [realItemPercentDraft, setRealItemPercentDraft] = useState(
    String(DEFAULT_REAL_ITEM_PERCENT),
  );
  const [itemNote, setItemNote] = useState<string | null>(null);
  const [itemsDialogOpen, setItemsDialogOpen] = useState(false);
  const [confirmItemsOff, setConfirmItemsOff] = useState(false);
  const [swapAsk, setSwapAsk] = useState<{
    asset: RequiredAsset;
    to: AssetSource;
  } | null>(null);
  const [swapping, setSwapping] = useState<string | null>(null);
  // Which scenes are expanded — a long script easily has hundreds of asset
  // rows, so scenes already fully picked start collapsed and only the ones
  // still needing work open by default.
  const [openScenes, setOpenScenes] = useState<ReadonlySet<number>>(
    () => new Set(),
  );
  const [onlyIncomplete, setOnlyIncomplete] = useState(false);
  const [scrollTarget, setScrollTarget] = useState<number | null>(null);
  const sceneRefs = useRef(new Map<number, HTMLElement>());

  useEffect(() => {
    let active = true;
    Promise.all([
      apiClient.script.history(videoId),
      apiClient.assets.sources(),
      apiClient.assets.selections(videoId),
      apiClient.templates.list(),
      apiClient.settings.get(),
      apiClient.videos.get(videoId),
    ])
      .then(([history, sourceList, picks, templates, settings, video]) => {
        if (!active) return;
        // The scenes come from the version the video works from (set when a
        // version is analyzed/approved); older videos without one fall back
        // to the newest analyzed version.
        setVersion(
          history.find(
            (v) => v.id === video.scriptVersionId && v.kind === "analyzed",
          ) ??
            history.find((v) => v.kind === "analyzed" && v.scenes.length > 0) ??
            null,
        );
        const order = { library: 0, stock: 1, ai: 2 } as const;
        setSources(
          [...sourceList].sort((a, b) => order[a.kind] - order[b.kind]),
        );
        setSelections(picks);
        const skills = templates.filter((t) => t.type === "image");
        setImageSkills(skills);
        // The video's own skill; a video that never picked one takes its genre's
        // image skill, else the user's last choice. A skill since deleted falls back to none.
        const wanted =
          video.graphicsSkillId ??
          pickGenreSkill(skills, "image", video.videoFormat, video.videoGenre)
            ?.id ??
          settings.assetsGraphicsSkillId;
        const savedSkill = skills.some((s) => s.id === wanted)
          ? wanted!
          : NO_GRAPHICS_SKILL;
        setGraphicsSkillId(savedSkill);
        setSavedGraphicsSkillId(savedSkill);
        setFrameRatio(video.frameRatio ?? DEFAULT_FRAME_RATIO);
        setSavedFrameRatio(video.frameRatio ?? DEFAULT_FRAME_RATIO);
        setRealBackgrounds(video.realBackgrounds === true);
        setRealPercent(
          video.realBackgroundPercent ?? DEFAULT_REAL_BACKGROUND_PERCENT,
        );
        setRealPercentDraft(
          String(
            video.realBackgroundPercent ?? DEFAULT_REAL_BACKGROUND_PERCENT,
          ),
        );
        setRealItems(video.realItems === true);
        setRealItemPercent(video.realItemPercent ?? DEFAULT_REAL_ITEM_PERCENT);
        setRealItemPercentDraft(
          String(video.realItemPercent ?? DEFAULT_REAL_ITEM_PERCENT),
        );
        setError(null);
      })
      .catch((err) => {
        if (active) setError(errorMessage(err));
      })
      .finally(() => {
        if (active) setLoadedFor(videoId);
      });
    return () => {
      active = false;
    };
  }, [videoId]);

  // Picks by asset id. The list may also hold picks of other versions' assets
  // (kept for when that version is selected again); they just never match.
  const bySlot = useMemo(
    () => new Map(selections.map((pick) => [pick.assetId, pick])),
    [selections],
  );
  // Stable reference across re-renders (not a fresh `?? []` every render) so
  // ResearchSheet's effects keyed on it don't re-fire unless it actually changed.
  const characterRoster = useMemo(
    () => version?.characterRoster ?? [],
    [version],
  );
  const objectRoster = useMemo(() => version?.objectRoster ?? [], [version]);
  const graphicsSkill = useMemo(
    () => imageSkills.find((skill) => skill.id === graphicsSkillId),
    [imageSkills, graphicsSkillId],
  );
  const graphicsStyle = graphicsSkill?.graphicsStyle;

  useStepSave(
    onSaveChange,
    {
      dirty:
        graphicsSkillId !== savedGraphicsSkillId ||
        frameRatio !== savedFrameRatio,
      saving: savingSkill,
      savedAt: skillSavedAt,
    },
    async () => {
      setSavingSkill(true);
      try {
        if (graphicsSkillId !== savedGraphicsSkillId) {
          const skillId =
            graphicsSkillId === NO_GRAPHICS_SKILL ? "" : graphicsSkillId;
          // Saved on the video; also remembered as the default for new videos.
          await apiClient.videos.update(videoId, { graphicsSkillId: skillId });
          await apiClient.settings.set({ assetsGraphicsSkillId: skillId });
          setSavedGraphicsSkillId(graphicsSkillId);
        }
        if (frameRatio !== savedFrameRatio) {
          await apiClient.videos.setFrameRatio(videoId, frameRatio);
          setSavedFrameRatio(frameRatio);
        }
        setSkillSavedAt(new Date());
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setSavingSkill(false);
      }
    },
  );

  // The skill's reference illustrations (style only) — fetched once per skill
  // selection and described into every generation alongside graphicsStyle.
  const referenceImageFileIds = graphicsSkill?.referenceImageFileIds ?? [];
  useEffect(() => {
    let active = true;
    if (referenceImageFileIds.length === 0) {
      setReferenceImages([]);
      return;
    }
    Promise.all(
      referenceImageFileIds.map((fileId) =>
        fetch(apiClient.documents.fileUrl(fileId))
          .then((res) => res.blob())
          .then(blobToDataUrl),
      ),
    )
      .then((dataUrls) => {
        if (active) setReferenceImages(dataUrls);
      })
      .catch(() => {
        if (active) setReferenceImages([]);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the ids, not the array identity
  }, [referenceImageFileIds.join(",")]);
  const totalSlots =
    version?.scenes.reduce(
      (sum, scene) => sum + scene.requiredAssets.length,
      0,
    ) ?? 0;
  // Editor text (written in CapCut) needs no pick: it counts as done.
  const filledSlots =
    version?.scenes.reduce(
      (sum, scene) =>
        sum +
        scene.requiredAssets.filter(
          (asset) =>
            isEditorText(asset) || !needsImage(asset) || bySlot.has(asset.id),
        ).length,
      0,
    ) ?? 0;
  const realPhotosTodo =
    version?.scenes.reduce(
      (sum, scene) =>
        sum +
        scene.requiredAssets.filter(
          (asset) => isRealPhoto(asset) && !bySlot.has(asset.id),
        ).length,
      0,
    ) ?? 0;
  // The real-photo backgrounds ("nền ảnh thật") of the scenes, coded r1, r2…, and how many still have no photo.
  const realGroups = useMemo(
    () => realBackgroundGroups(version?.scenes ?? []),
    [version],
  );
  const realMissing = realGroups.filter(
    (g) => !g.slots.every((slot) => bySlot.has(slot.assetId)),
  ).length;
  const itemGroups = useMemo(
    () => realItemGroups(version?.scenes ?? []),
    [version],
  );
  const itemsMissing = itemGroups.filter(
    (g) => !g.slots.every((slot) => bySlot.has(slot.assetId)),
  ).length;
  const backgroundRows = useMemo<RealPhotoRow[]>(
    () =>
      realGroups.map((g) => ({
        code: g.code,
        label: g.place,
        ...(g.angle ? { detail: g.angle } : {}),
        description: g.description,
        slots: g.slots,
      })),
    [realGroups],
  );
  const itemRows = useMemo<RealPhotoRow[]>(
    () =>
      itemGroups.map((g) => ({
        code: g.code,
        label: g.object,
        description: g.description,
        slots: g.slots,
      })),
    [itemGroups],
  );
  const filledCountOf = (scene: ScriptScene) =>
    scene.requiredAssets.filter(
      (asset) =>
        isEditorText(asset) || !needsImage(asset) || bySlot.has(asset.id),
    ).length;
  /** Every asset of the current version has a pick in `picks` (or is editor text). */
  const allPicked = (picks: SceneResource[]) => {
    const picked = new Set(picks.map((pick) => pick.assetId));
    return (
      !!version &&
      version.scenes.every((scene) =>
        scene.requiredAssets.every(
          (asset) =>
            isEditorText(asset) || !needsImage(asset) || picked.has(asset.id),
        ),
      )
    );
  };
  const sceneFilled = (scene: ScriptScene) =>
    filledCountOf(scene) === scene.requiredAssets.length;

  // Scenes start collapsed — early on almost none are filled yet, so
  // "open every unfinished one" would mean opening nearly all of them (slow
  // to render, nothing left to toggle). Jumping to a scene or "Mở tất cả"
  // opens what's actually needed.
  useEffect(() => {
    if (!version) return;
    setOpenScenes(new Set());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on first load of this version
  }, [version?.id]);

  useEffect(() => {
    if (scrollTarget === null) return;
    sceneRefs.current.get(scrollTarget)?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
    setScrollTarget(null);
  }, [scrollTarget, openScenes, onlyIncomplete]);

  const toggleScene = (index: number) =>
    setOpenScenes((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });

  const jumpToScene = (index: number) => {
    setOnlyIncomplete(false);
    setOpenScenes((prev) =>
      prev.has(index) ? prev : new Set(prev).add(index),
    );
    setScrollTarget(index);
  };

  const select = async (candidate: AssetCandidate) => {
    if (!target) return;
    try {
      const saved = await apiClient.assets.select({
        videoId,
        assetId: target.asset.id,
        assetDescription: target.asset.description,
        candidate,
      });
      if (!saved) return;
      const next = [
        ...selections.filter((pick) => pick.assetId !== saved.assetId),
        saved,
      ];
      setSelections(next);
      if (allPicked(next)) onComplete();
      setTarget(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  /** The source that FINDS existing images (web search first, then stock) — real photos are never drawn by AI. */
  const photoSource =
    sources.find(
      (s) =>
        s.available &&
        s.kind === "ai" &&
        !s.generates &&
        s.mediaTypes.includes("image"),
    ) ??
    sources.find(
      (s) =>
        s.available && s.kind === "stock" && s.mediaTypes.includes("image"),
    );

  /** Finds and inserts the best match for every real-photo asset of `from` that has no pick yet. */
  const insertRealPhotos = async (
    from: ScriptAnalysisRecord | null = version,
  ) => {
    if (!from || !photoSource || autoPhotos) return;
    const picked = new Set(selections.map((pick) => pick.assetId));
    const todo = from.scenes.flatMap((scene) =>
      scene.requiredAssets
        .filter((asset) => isRealPhoto(asset) && !picked.has(asset.id))
        .map((asset) => ({ scene, asset })),
    );
    if (todo.length === 0) return;
    autoPhotosStop.current = false;
    let failed = 0;
    let picks = selections;
    // Real backgrounds are found by the checked finder (wide enough, shaped like the frame); one background shown
    // in several scenes is found once. Why one failed is kept for the message.
    const foundBackgrounds = new Set<string>();
    let backgroundsFound = false;
    let failReason: string | undefined;
    setAutoPhotos({ done: 0, total: todo.length, failed: 0 });
    for (const [i, { scene, asset }] of todo.entries()) {
      if (autoPhotosStop.current) break;
      if (isRealBackground(asset) || isRealPhotoItem(asset)) {
        const key = descriptionKey(asset.description);
        if (!foundBackgrounds.has(key)) {
          foundBackgrounds.add(key);
          try {
            const result = isRealPhotoItem(asset)
              ? await apiClient.assets.findRealItem({
                  videoId,
                  assetId: asset.id,
                })
              : await apiClient.assets.findRealBackground({
                  videoId,
                  assetId: asset.id,
                });
            if (result.found) backgroundsFound = true;
            else {
              failed++;
              failReason = result.reason;
            }
          } catch (err) {
            failed++;
            failReason = errorMessage(err);
          }
        }
        setAutoPhotos({ done: i + 1, total: todo.length, failed });
        continue;
      }
      try {
        const sceneContext = sceneContextOf(
          scene,
          from.characterRoster ?? [],
          from.objectRoster ?? [],
        );
        const { queries } = await apiClient.assets.suggestQueries({
          description: asset.description,
          sceneContext,
          mediaType: "image",
        });
        const result = await apiClient.assets.research({
          sourceKey: photoSource.key,
          query: queries[0]?.trim() || asset.description,
          mediaType: "image",
          description: asset.description,
          sceneContext,
          frameRatio,
        });
        const candidate = result.candidates.find(
          (c) => c.mediaType === "image" && c.url,
        );
        const saved = candidate
          ? await apiClient.assets.select({
              videoId,
              assetId: asset.id,
              assetDescription: asset.description,
              candidate,
            })
          : null;
        if (saved) {
          picks = [
            ...picks.filter((pick) => pick.assetId !== saved.assetId),
            saved,
          ];
          setSelections(picks);
        } else failed++;
      } catch {
        failed++;
      }
      setAutoPhotos({ done: i + 1, total: todo.length, failed });
    }
    if (backgroundsFound) {
      try {
        picks = await apiClient.assets.selections(videoId);
        setSelections(picks);
      } catch {
        // the next reload shows them
      }
    }
    setAutoPhotos(null);
    if (failed > 0)
      setError(
        `${t("autoPhotos.failed", { count: failed })}${failReason ? ` (${failReason})` : ""}`,
      );
    if (allPicked(picks)) onComplete();
  };

  /**
   * Switches the video's "nền ảnh thật" on or off and applies it to the scenes planned so far (the server picks the
   * places, turns their wide/medium backgrounds into real photos, or draws them again and drops their photos).
   */
  const applyReal = async (
    patch: {
      realBackgrounds?: boolean;
      realBackgroundPercent?: number;
      realItems?: boolean;
      realItemPercent?: number;
    },
    which: "backgrounds" | "items",
  ) => {
    if (!version) return;
    setApplyingReal(true);
    setError(null);
    try {
      await apiClient.videos.update(videoId, patch);
      const result = await apiClient.script.applyRealBackgrounds({
        videoId,
        versionId: version.id,
      });
      setRealBackgrounds(result.enabled);
      setRealPercent(result.percent);
      setRealPercentDraft(String(result.percent));
      setRealItems(result.itemsEnabled);
      setRealItemPercent(result.itemPercent);
      setRealItemPercentDraft(String(result.itemPercent));
      setVersion(result.version);
      setSelections(await apiClient.assets.selections(videoId));
      if (which === "backgrounds") {
        setRealNote(
          !result.enabled
            ? t("realBackgrounds.removed", { count: result.clearedPicks })
            : result.totalPictures === 0 || result.places.length === 0
              ? t("realBackgrounds.needShots")
              : [
                  t("realBackgrounds.applied", {
                    pictures: result.realPictures,
                    total: result.totalPictures,
                    share: Math.round(
                      (100 * result.realPictures) /
                        Math.max(1, result.totalPictures),
                    ),
                    target: result.percent,
                    places: result.places.length,
                  }),
                  result.skippedWithPictures.length
                    ? t("realBackgrounds.skipped", {
                        places: result.skippedWithPictures.join(", "),
                      })
                    : "",
                ]
                  .filter(Boolean)
                  .join(" "),
        );
      } else {
        setItemNote(
          !result.itemsEnabled
            ? t("realItems.removed", { count: result.clearedPicks })
            : result.realItems === 0
              ? t("realItems.needItems")
              : [
                  t("realItems.applied", {
                    pictures: result.realItems,
                    total: result.totalItems,
                    share: Math.round(
                      (100 * result.realItems) / Math.max(1, result.totalItems),
                    ),
                    target: result.itemPercent,
                  }),
                  result.itemsSkippedWithPictures
                    ? t("realItems.skipped", {
                        count: result.itemsSkippedWithPictures,
                      })
                    : "",
                ]
                  .filter(Boolean)
                  .join(" "),
        );
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setApplyingReal(false);
    }
  };
  const applyRealBackgrounds = (next: boolean, percent?: number) =>
    applyReal(
      {
        realBackgrounds: next,
        ...(percent !== undefined ? { realBackgroundPercent: percent } : {}),
      },
      "backgrounds",
    );
  const applyRealItems = (next: boolean, percent?: number) =>
    applyReal(
      {
        realItems: next,
        ...(percent !== undefined ? { realItemPercent: percent } : {}),
      },
      "items",
    );

  const reloadSelections = () =>
    apiClient.assets
      .selections(videoId)
      .then((picks) => {
        setSelections(picks);
        if (allPicked(picks)) onComplete();
      })
      .catch((err) => setError(errorMessage(err)));

  /** The version again (the picture check may have locked reference pictures or a look into its roster). */
  const reloadVersion = () =>
    Promise.all([apiClient.script.history(videoId), apiClient.videos.get(videoId)])
      .then(([history, video]) =>
        setVersion(
          history.find(
            (v) => v.id === video.scriptVersionId && v.kind === "analyzed",
          ) ??
            history.find((v) => v.kind === "analyzed" && v.scenes.length > 0) ??
            null,
        ),
      )
      .catch((err) => setError(errorMessage(err)));

  // Right after a zip/folder is imported the AI checks the new pictures against their words, the roster and each
  // other (only new picks are looked at) — a wrong one shows now, not after a build (user 24/11/2026).
  const [autoCheck, setAutoCheck] = useState<{
    running: boolean;
    wrong: number;
  } | null>(null);
  const checkingRef = useRef(false);
  const checkAfterImport = async () => {
    if (checkingRef.current) return;
    checkingRef.current = true;
    setAutoCheck({ running: true, wrong: 0 });
    try {
      const res = await apiClient.assets.runPictureCheck({ videoId });
      setAutoCheck({ running: false, wrong: res.items.length });
      void reloadVersion();
      if (res.items.length > 0) setCheckOpen(true);
    } catch {
      // The button still runs it by hand.
      setAutoCheck(null);
    } finally {
      checkingRef.current = false;
    }
  };

  /** One picture (and every slot that shows the same one) made a real photo or an AI-made picture, pinned by hand. */
  const swapSource = async (asset: RequiredAsset, to: AssetSource) => {
    if (!version) return;
    setSwapping(asset.id);
    setError(null);
    try {
      const result = await apiClient.script.swapAssetSource({
        videoId,
        versionId: version.id,
        assetId: asset.id,
        to,
      });
      setVersion(result.version);
      setSelections(await apiClient.assets.selections(videoId));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSwapping(null);
    }
  };
  /** Asks first when a picture is already picked (the swap drops it). */
  const askSwap = (asset: RequiredAsset, to: AssetSource, picked: boolean) =>
    picked ? setSwapAsk({ asset, to }) : void swapSource(asset, to);

  const clear = async (assetId: string) => {
    setClearing(assetId);
    try {
      await apiClient.assets.select({
        videoId,
        assetId,
        assetDescription: "",
        candidate: null,
      });
      setSelections((prev) => prev.filter((pick) => pick.assetId !== assetId));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setClearing(null);
    }
  };

  if (loadedFor !== videoId) {
    return (
      <div className="space-y-5">
        <SkeletonPanel className="h-10" />
        <div className="space-y-4">
          {Array.from({ length: 4 }, (_, i) => (
            <SkeletonPanel key={i} className="h-32" />
          ))}
        </div>
      </div>
    );
  }

  if (!version) {
    return (
      <div className="rounded-2xl border border-dashed border-gray-300 px-6 py-12 text-center dark:border-gray-700">
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {t("noAnalysis")}
        </p>
      </div>
    );
  }

  const shownScenes = version.scenes.filter(
    (scene) => !onlyIncomplete || !sceneFilled(scene),
  );

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-2">
        <p className="min-w-0 flex-1 text-sm text-gray-500 dark:text-gray-400">
          {t("description")}
        </p>
        <Tooltip>
          <TooltipTrigger
            type="button"
            aria-label={t("badgeLegendLabel")}
            className="mt-0.5 text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300"
          >
            <InfoIcon className="size-4" />
          </TooltipTrigger>
          <TooltipContent className="max-w-80 whitespace-normal">
            {t("badgeLegendHint")}
          </TooltipContent>
        </Tooltip>
      </div>

      {/* What applies to every asset of this step: the drawing style, the frame, the batch prompts. */}
      <div className="flex flex-wrap items-end gap-3">
        <GraphicsSkillSelect
          skills={imageSkills}
          value={graphicsSkillId}
          onChange={setGraphicsSkillId}
          className="flex-1 basis-80"
        />
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-gray-700 dark:text-gray-400">
            {t("frameRatioLabel")}
          </span>
          <CategoryChips
            value={frameRatio}
            onChange={(next) => {
              if (isFrameRatio(next)) setFrameRatio(next);
            }}
            items={FRAME_RATIOS.map((ratio) => ({
              value: ratio,
              label: ratio,
            }))}
          />
        </div>
        <Button
          type="button"
          variant="outline"
          className="gap-1.5 rounded-full"
          onClick={() => setBatchPromptOpen(true)}
        >
          <ListIcon className="size-4" />
          {t("batchPrompt.openButton")}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="gap-1.5 rounded-full"
          onClick={() => setRestoreOpen(true)}
        >
          {t("restorePicks.openButton")}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="gap-1.5 rounded-full"
          onClick={() => setCheckOpen(true)}
          title={autoCheck?.running ? t("pictureCheck.autoChecking") : undefined}
        >
          {autoCheck?.running ? <Spinner /> : null}
          {t("pictureCheck.openButton")}
          {autoCheck && !autoCheck.running && autoCheck.wrong > 0 && (
            <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700 dark:bg-red-500/20 dark:text-red-300">
              {t("pictureCheck.wrongBadge", { count: autoCheck.wrong })}
            </span>
          )}
        </Button>
        <div className="flex items-center gap-2 self-end rounded-full border border-gray-200 px-3 py-1.5 dark:border-gray-800">
          {applyingReal ? <Spinner /> : null}
          <Switch
            size="sm"
            checked={realBackgrounds}
            disabled={applyingReal}
            aria-label={t("realBackgrounds.switchLabel")}
            onCheckedChange={(next) => {
              if (next) void applyRealBackgrounds(true);
              else setConfirmRealOff(true);
            }}
          />
          <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
            {t("realBackgrounds.switchLabel")}
          </span>
          <Tooltip>
            <TooltipTrigger
              type="button"
              aria-label={t("realBackgrounds.switchHint")}
              className="text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300"
            >
              <InfoIcon className="size-4" />
            </TooltipTrigger>
            <TooltipContent className="max-w-80 whitespace-normal">
              {t("realBackgrounds.switchHint")}
            </TooltipContent>
          </Tooltip>
        </div>
        {realBackgrounds && (
          <label className="flex items-center gap-2 self-end text-sm font-medium text-gray-700 dark:text-gray-300">
            {t("realBackgrounds.percentLabel")}
            <Input
              type="number"
              inputMode="numeric"
              min={0}
              max={100}
              step={5}
              disabled={applyingReal}
              value={realPercentDraft}
              onChange={(event) => setRealPercentDraft(event.target.value)}
              onBlur={() => {
                const value = Math.min(
                  100,
                  Math.max(0, Math.round(Number(realPercentDraft))),
                );
                if (!Number.isFinite(value) || realPercentDraft.trim() === "") {
                  setRealPercentDraft(String(realPercent));
                  return;
                }
                setRealPercentDraft(String(value));
                if (value !== realPercent)
                  void applyRealBackgrounds(true, value);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
              }}
              className="h-9 w-20 px-3 text-center"
              aria-label={t("realBackgrounds.percentLabel")}
            />
            %
          </label>
        )}
        {realBackgrounds && (
          <Button
            type="button"
            variant="outline"
            className="gap-1.5 rounded-full"
            onClick={() => setRealDialogOpen(true)}
          >
            <CameraIcon className="size-4" />
            {t("realBackgrounds.openButton", {
              missing: realMissing,
              total: realGroups.length,
            })}
          </Button>
        )}
        <div className="flex items-center gap-2 self-end rounded-full border border-gray-200 px-3 py-1.5 dark:border-gray-800">
          <Switch
            size="sm"
            checked={realItems}
            disabled={applyingReal}
            aria-label={t("realItems.switchLabel")}
            onCheckedChange={(next) => {
              if (next) void applyRealItems(true);
              else setConfirmItemsOff(true);
            }}
          />
          <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
            {t("realItems.switchLabel")}
          </span>
          <Tooltip>
            <TooltipTrigger
              type="button"
              aria-label={t("realItems.switchHint")}
              className="text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300"
            >
              <InfoIcon className="size-4" />
            </TooltipTrigger>
            <TooltipContent className="max-w-80 whitespace-normal">
              {t("realItems.switchHint")}
            </TooltipContent>
          </Tooltip>
        </div>
        {realItems && (
          <label className="flex items-center gap-2 self-end text-sm font-medium text-gray-700 dark:text-gray-300">
            {t("realItems.percentLabel")}
            <Input
              type="number"
              inputMode="numeric"
              min={0}
              max={100}
              step={5}
              disabled={applyingReal}
              value={realItemPercentDraft}
              onChange={(event) => setRealItemPercentDraft(event.target.value)}
              onBlur={() => {
                const value = Math.min(
                  100,
                  Math.max(0, Math.round(Number(realItemPercentDraft))),
                );
                if (
                  !Number.isFinite(value) ||
                  realItemPercentDraft.trim() === ""
                ) {
                  setRealItemPercentDraft(String(realItemPercent));
                  return;
                }
                setRealItemPercentDraft(String(value));
                if (value !== realItemPercent) void applyRealItems(true, value);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
              }}
              className="h-9 w-20 px-3 text-center"
              aria-label={t("realItems.percentLabel")}
            />
            %
          </label>
        )}
        {realItems && (
          <Button
            type="button"
            variant="outline"
            className="gap-1.5 rounded-full"
            onClick={() => setItemsDialogOpen(true)}
          >
            <CameraIcon className="size-4" />
            {t("realItems.openButton", {
              missing: itemsMissing,
              total: itemGroups.length,
            })}
          </Button>
        )}
        {realPhotosTodo > 0 &&
          (autoPhotos ? (
            <Button
              type="button"
              variant="outline"
              className="gap-1.5 rounded-full"
              onClick={() => (autoPhotosStop.current = true)}
            >
              <Spinner />
              {t("autoPhotos.running", {
                done: autoPhotos.done,
                total: autoPhotos.total,
              })}
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              className="gap-1.5 rounded-full"
              disabled={!photoSource}
              title={photoSource ? undefined : t("autoPhotos.noSource")}
              onClick={() => void insertRealPhotos()}
            >
              <CameraIcon className="size-4" />
              {t("autoPhotos.button", { count: realPhotosTodo })}
            </Button>
          ))}
      </div>

      {realNote && (
        <p className="text-sm text-gray-600 dark:text-gray-400">{realNote}</p>
      )}
      {itemNote && (
        <p className="text-sm text-gray-600 dark:text-gray-400">{itemNote}</p>
      )}

      {/* Progress, filters and a chip per scene to jump to it. */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">
            {t("progressLabel")}{" "}
            <span className="font-medium text-gray-500 tabular-nums dark:text-gray-400">
              {filledSlots}/{totalSlots}
            </span>
          </h3>
          <div className="flex gap-3 text-xs font-medium">
            <button
              type="button"
              className="cursor-pointer text-brand-500 hover:underline dark:text-brand-400"
              onClick={() =>
                setOpenScenes(new Set(shownScenes.map((sc) => sc.index)))
              }
            >
              {t("expandAll")}
            </button>
            <button
              type="button"
              className="cursor-pointer text-gray-500 hover:underline dark:text-gray-400"
              onClick={() => setOpenScenes(new Set())}
            >
              {t("collapseAll")}
            </button>
          </div>
        </div>
        <Progress
          value={totalSlots ? Math.round((filledSlots / totalSlots) * 100) : 0}
        />
        <CategoryChips
          value={onlyIncomplete ? "todo" : "all"}
          onChange={(value) => setOnlyIncomplete(value === "todo")}
          items={[
            {
              value: "all",
              label: t("allScenes"),
              count: version.scenes.length,
            },
            {
              value: "todo",
              label: t("onlyIncomplete"),
              count: version.scenes.filter((sc) => !sceneFilled(sc)).length,
            },
          ]}
        />
        <div className="-mx-1 no-scrollbar flex gap-1.5 overflow-x-auto px-1 pb-1">
          {shownScenes.map((scene) => {
            const filled = sceneFilled(scene);
            const hasAssets = scene.requiredAssets.length > 0;
            return (
              <button
                key={scene.index}
                type="button"
                onClick={() => jumpToScene(scene.index)}
                className={cn(
                  "flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-medium whitespace-nowrap tabular-nums transition-colors",
                  hasAssets && filled
                    ? "bg-brand-500/15 text-brand-700 hover:bg-brand-500/25 dark:text-brand-300"
                    : "bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-white/[0.06] dark:text-gray-300 dark:hover:bg-white/[0.1]",
                )}
              >
                {t("scene", { index: scene.index })}
                {hasAssets && (
                  <span className="opacity-70">
                    {filledCountOf(scene)}/{scene.requiredAssets.length}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="flex flex-col gap-1">
        {shownScenes.map((scene) => {
          const open = openScenes.has(scene.index);
          const filledCount = filledCountOf(scene);
          const done =
            scene.requiredAssets.length > 0 &&
            filledCount === scene.requiredAssets.length;
          return (
            <section
              key={scene.index}
              ref={(el) => {
                if (el) sceneRefs.current.set(scene.index, el);
                else sceneRefs.current.delete(scene.index);
              }}
              className={cn(
                "rounded-xl transition-colors",
                open
                  ? "bg-gray-50 dark:bg-white/[0.03]"
                  : "hover:bg-gray-50 dark:hover:bg-white/[0.03]",
              )}
            >
              <Collapsible
                open={open}
                onOpenChange={() => toggleScene(scene.index)}
              >
                {/* The scene as a row: its numbered cover, what it's about, how far along. */}
                <CollapsibleTrigger className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-2 py-2 text-start outline-hidden focus-visible:ring-3 focus-visible:ring-brand-500/30">
                  <span
                    className={cn(
                      "relative flex size-12 shrink-0 items-center justify-center rounded-lg bg-linear-to-br text-base font-semibold text-white tabular-nums shadow-theme-xs",
                      roleGradient(scene.narrativeRole),
                    )}
                  >
                    {scene.index}
                    {scene.heroMoment && (
                      <StarFilledIcon className="absolute -end-1 -top-1 size-4 text-yellow-400 drop-shadow" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-gray-800 dark:text-white/90">
                      {t("scene", { index: scene.index })} ·{" "}
                      {tScript(`narrativeRoles.${scene.narrativeRole}`)} ·{" "}
                      {scene.estimatedDurationSec}s
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-gray-500 dark:text-gray-400">
                      {scene.content}
                    </span>
                  </span>
                  {scene.requiredAssets.length > 0 && (
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-2.5 py-1 text-xs font-medium tabular-nums",
                        done
                          ? "bg-brand-500/15 text-brand-700 dark:text-brand-300"
                          : "bg-amber-500/15 text-amber-700 dark:text-amber-300",
                      )}
                    >
                      {filledCount}/{scene.requiredAssets.length}
                    </span>
                  )}
                  <ChevronDownIcon
                    className={cn(
                      "size-4 shrink-0 text-gray-400 transition-transform",
                      open && "rotate-180",
                    )}
                  />
                </CollapsibleTrigger>

                <CollapsibleContent>
                  {scene.requiredAssets.length === 0 ? (
                    <p className="px-4 pb-3 text-xs text-gray-400 dark:text-gray-500">
                      {t("noAssets")}
                    </p>
                  ) : (
                    <div className="space-y-3 px-2 pb-3">
                      {assetGroupsOf(scene).map((group) => (
                        <div key={group.key}>
                          {group.shot ? (
                            <p className="mx-2 mt-1 mb-1 text-xs text-gray-600 dark:text-gray-300">
                              <span className="font-semibold text-gray-800 dark:text-white/90">
                                {t("shotHeader", {
                                  order: group.shot.order,
                                  total: scene.shots?.length ?? 1,
                                })}
                              </span>
                              {" · "}
                              {tScript(
                                `shotSizes.${group.shot.shotSize}`,
                              )} · {t(`shotAngles.${group.shot.angle}`)} ·{" "}
                              {group.shot.durationSec}s — {group.shot.subject}
                              {group.shot.technique?.trim() && (
                                <span className="ms-1 font-medium text-brand-600 dark:text-brand-400">
                                  · {t("techniqueLabel")}:{" "}
                                  {group.shot.technique}
                                </span>
                              )}
                            </p>
                          ) : (
                            (scene.shots?.length ?? 0) > 0 && (
                              <p className="mx-2 mt-1 mb-1 text-xs font-medium text-gray-500 dark:text-gray-400">
                                {t("otherAssets")}
                              </p>
                            )
                          )}
                          <ul className="flex flex-col">
                            {group.items.map(({ asset, assetIndex }) => {
                              const pick = bySlot.get(asset.id);
                              const outdated =
                                pick &&
                                pick.assetDescription !== asset.description;
                              // Editor text and plain-colour backgrounds: the edit makes them, nothing to pick.
                              const text =
                                isEditorText(asset) ||
                                Boolean(solidBackdropColor(asset));
                              const cover =
                                ASSET_COVERS[text ? "text" : asset.type] ??
                                ASSET_COVERS.image!;
                              const CoverIcon = cover.Icon;
                              const open = () =>
                                setTarget({ scene, assetIndex, asset });
                              return (
                                <li
                                  key={asset.id}
                                  className="group flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-white dark:hover:bg-white/[0.04]"
                                >
                                  {/* Its cover: the picked picture, or what kind of thing is still needed. */}
                                  <button
                                    type="button"
                                    disabled={text}
                                    onClick={open}
                                    title={
                                      text
                                        ? undefined
                                        : t(pick ? "change" : "research.open")
                                    }
                                    className="relative size-14 shrink-0 cursor-pointer overflow-hidden rounded-lg shadow-theme-xs disabled:cursor-default"
                                  >
                                    {pick ? (
                                      <CandidatePreview
                                        candidate={pick.candidate}
                                        compact
                                        className="size-full"
                                      />
                                    ) : (
                                      <span
                                        className={cn(
                                          "flex size-full items-center justify-center bg-linear-to-br text-white",
                                          cover.gradient,
                                          !text && "opacity-80",
                                        )}
                                      >
                                        <CoverIcon className="size-5" />
                                      </span>
                                    )}
                                    {!text && (
                                      <span className="absolute inset-0 flex items-center justify-center bg-black/40 text-white opacity-0 transition-opacity group-hover:opacity-100">
                                        <SearchIcon className="size-5" />
                                      </span>
                                    )}
                                  </button>
                                  <div className="min-w-0 flex-1">
                                    {text && (
                                      <p className="text-sm font-semibold whitespace-pre-line text-gray-800 dark:text-white/90">
                                        {asset.text}
                                      </p>
                                    )}
                                    <p
                                      className={cn(
                                        "line-clamp-2 text-sm text-gray-800 dark:text-white/90",
                                        text &&
                                          "text-xs text-gray-500 dark:text-gray-400",
                                      )}
                                      title={asset.description}
                                    >
                                      {asset.description}
                                    </p>
                                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                      <Badge
                                        variant="light"
                                        color="gray"
                                        size="sm"
                                      >
                                        {tScript(`assetTypes.${asset.type}`)}
                                      </Badge>
                                      {text ? (
                                        <Badge
                                          variant="light"
                                          color="success"
                                          size="sm"
                                        >
                                          {t("editorText")}
                                        </Badge>
                                      ) : (
                                        <Badge
                                          variant="light"
                                          color={
                                            isRealPhoto(asset)
                                              ? "primary"
                                              : "info"
                                          }
                                          size="sm"
                                        >
                                          {isRealPhoto(asset)
                                            ? t("realPhoto")
                                            : t(`assetSources.${asset.source}`)}
                                        </Badge>
                                      )}
                                      {asset.layer && (
                                        <Badge
                                          variant="light"
                                          color={
                                            asset.layer === "cutout"
                                              ? "warning"
                                              : "gray"
                                          }
                                          size="sm"
                                        >
                                          {t(`layerBadge.${asset.layer}`)}
                                        </Badge>
                                      )}
                                      <span className="truncate text-xs text-gray-500 dark:text-gray-400">
                                        {text
                                          ? t("editorTextHint")
                                          : pick
                                            ? `${t(`sources.${pick.candidate.sourceKey}`, { defaultValue: pick.candidate.sourceKey })}${pick.candidate.attribution ? ` · ${pick.candidate.attribution}` : ""}`
                                            : t("notPicked")}
                                      </span>
                                      {asset.sourceLock && (
                                        <span
                                          className="text-xs text-gray-400 dark:text-gray-500"
                                          title={t("swap.pinned")}
                                        >
                                          ✋
                                        </span>
                                      )}
                                      {outdated && (
                                        <span className="text-xs text-amber-600 dark:text-amber-400">
                                          {t("outdated")}
                                        </span>
                                      )}
                                    </div>
                                    {asset.placement && (
                                      <p
                                        className="mt-0.5 truncate text-xs text-gray-400 dark:text-gray-500"
                                        title={asset.placement}
                                      >
                                        {t("placementLabel")}: {asset.placement}
                                      </p>
                                    )}
                                  </div>
                                  {!text && (
                                    <div className="flex shrink-0 items-center gap-1">
                                      {canSwapSource(asset) && (
                                        <RowActionButton
                                          label={t(
                                            sourceOf(asset) === "real"
                                              ? "swap.toDrawn"
                                              : "swap.toReal",
                                          )}
                                          disabled={swapping === asset.id}
                                          onClick={() =>
                                            askSwap(
                                              asset,
                                              sourceOf(asset) === "real"
                                                ? "drawn"
                                                : "real",
                                              Boolean(pick),
                                            )
                                          }
                                        >
                                          <ArrowLeftRightIcon className="size-5" />
                                        </RowActionButton>
                                      )}
                                      <RowActionButton
                                        label={t(
                                          pick ? "change" : "research.open",
                                        )}
                                        active={!pick}
                                        onClick={open}
                                      >
                                        <SearchIcon className="size-5" />
                                      </RowActionButton>
                                      {pick && (
                                        <RowActionButton
                                          label={t("remove")}
                                          disabled={clearing === asset.id}
                                          onClick={() => void clear(asset.id)}
                                        >
                                          <TrashBinIcon className="size-5" />
                                        </RowActionButton>
                                      )}
                                    </div>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      ))}
                    </div>
                  )}
                </CollapsibleContent>
              </Collapsible>
            </section>
          );
        })}
      </div>

      <ResearchSheet
        target={target}
        sources={sources}
        selected={target ? bySlot.get(target.asset.id)?.candidate : undefined}
        characterRoster={characterRoster}
        objectRoster={objectRoster}
        graphicsStyle={graphicsStyle}
        referenceImages={referenceImages}
        frameRatio={frameRatio}
        onOpenChange={(open) => !open && setTarget(null)}
        onSelect={select}
      />

      {/* Remounted per frame: prompts written for another frame don't apply. */}
      <BatchPromptDialog
        key={frameRatio}
        open={batchPromptOpen}
        onOpenChange={setBatchPromptOpen}
        videoId={videoId}
        scenes={version.scenes}
        characterRoster={characterRoster}
        objectRoster={objectRoster}
        graphicsSkill={graphicsSkill}
        referenceImages={referenceImages}
        frameRatio={frameRatio}
        selections={selections}
        versionId={version.id}
        onScenesChanged={setVersion}
        onImported={reloadSelections}
        onPicturesImported={() => void checkAfterImport()}
        onPlanned={(planned) => void insertRealPhotos(planned)}
        // Only once the skill's reference pictures are here: they go into the pack.
        autoReviewPack={
          reviewPackAsked &&
          (referenceImageFileIds.length === 0 || referenceImages.length > 0)
        }
        onAutoReviewStarted={clearReviewPack}
        autoScenes={
          redoScenesAsked.length > 0 &&
          (referenceImageFileIds.length === 0 || referenceImages.length > 0)
            ? redoScenesAsked
            : undefined
        }
        autoReplan={searchParams.get(pathParams.redoReplan) !== "0"}
        onAutoScenesStarted={clearRedoScenes}
      />
      <PictureCheckDialog
        open={checkOpen}
        onOpenChange={setCheckOpen}
        videoId={videoId}
        picksVersion={selections}
        onRewrite={rewriteChecked}
        onRosterChanged={() => void reloadVersion()}
      />
      <RestorePicksDialog
        open={restoreOpen}
        onOpenChange={setRestoreOpen}
        videoId={videoId}
        onRestored={() => void reloadSelections()}
      />
      <RealBackgroundsDialog
        kind="item"
        open={itemsDialogOpen}
        onOpenChange={setItemsDialogOpen}
        videoId={videoId}
        frameRatio={frameRatio}
        rows={itemRows}
        picks={selections}
        finding={
          autoPhotos ? { done: autoPhotos.done, total: autoPhotos.total } : null
        }
        canFind={!!photoSource}
        onFind={() => void insertRealPhotos()}
        onStop={() => (autoPhotosStop.current = true)}
        onChanged={() => void reloadSelections()}
      />
      <ConfirmDialog
        open={confirmItemsOff}
        onOpenChange={setConfirmItemsOff}
        title={t("realItems.confirmOffTitle")}
        description={t("realItems.confirmOffBody")}
        confirmLabel={t("realItems.confirmOffAction")}
        onConfirm={() => applyRealItems(false)}
      />
      <RealBackgroundsDialog
        kind="background"
        open={realDialogOpen}
        onOpenChange={setRealDialogOpen}
        videoId={videoId}
        frameRatio={frameRatio}
        rows={backgroundRows}
        picks={selections}
        finding={
          autoPhotos ? { done: autoPhotos.done, total: autoPhotos.total } : null
        }
        canFind={!!photoSource}
        onFind={() => void insertRealPhotos()}
        onStop={() => (autoPhotosStop.current = true)}
        onChanged={() => void reloadSelections()}
      />
      <ConfirmDialog
        open={swapAsk !== null}
        onOpenChange={(open) => !open && setSwapAsk(null)}
        title={t(
          swapAsk?.to === "real"
            ? "swap.confirmTitleReal"
            : "swap.confirmTitleDrawn",
        )}
        description={t(
          swapAsk?.to === "real"
            ? "swap.confirmBodyReal"
            : "swap.confirmBodyDrawn",
        )}
        confirmLabel={t("swap.confirmAction")}
        onConfirm={async () => {
          if (swapAsk) await swapSource(swapAsk.asset, swapAsk.to);
        }}
      />
      <ConfirmDialog
        open={confirmRealOff}
        onOpenChange={setConfirmRealOff}
        title={t("realBackgrounds.confirmOffTitle")}
        description={t("realBackgrounds.confirmOffBody")}
        confirmLabel={t("realBackgrounds.confirmOffAction")}
        onConfirm={() => applyRealBackgrounds(false)}
      />
    </div>
  );
}
