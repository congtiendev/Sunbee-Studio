import { pickGenreSkill } from "@shared/skill-resolution";
import { SkeletonPanel } from "@/components/shared/skeleton-blocks";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Switch } from "@/components/ui/switch";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import { CameraIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { pathParams } from "@/lib/paths";
import { useSearchParams } from "react-router";
import type {
  AssetCandidate,
  ResearchSourceInfo,
  SceneResource,
  ScriptAnalysisRecord,
  ScriptScene,
  StyleTemplate,
} from "@shared/types";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DEFAULT_FRAME_RATIO } from "@shared/frame-ratio";
import {
  DEFAULT_REAL_BACKGROUND_PERCENT,
  descriptionKey,
  realBackgroundGroups,
} from "@shared/real-backgrounds";
import { type AssetSource } from "@shared/asset-source";
import { DEFAULT_REAL_ITEM_PERCENT, realItemGroups } from "@shared/real-items";
import {
  isEditorText,
  isRealBackground,
  isRealPhoto,
  isRealPhotoItem,
  needsImage,
  type FrameRatio,
  type RequiredAsset,
} from "@shared/types";
import type { StepComponentProps } from "../registry";
import { useStepSave } from "../step-save";
import AmbienceDialog from "./ambience-dialog";
import BatchPromptDialog from "./batch-prompt-dialog";
import PictureCheckDialog from "./picture-check-dialog";
import RestorePicksDialog from "./restore-picks-dialog";
import SpritePreviewDialog from "./sprite-preview-dialog";
import { AssetsWorkspace } from "./assets-workspace";
import { NO_GRAPHICS_SKILL } from "./graphics-skill-select";
import RealBackgroundsDialog, {
  type RealPhotoRow,
} from "./real-backgrounds-dialog";
import ResearchSheet, { type ResearchTarget } from "./research-sheet";
import { blobToDataUrl, sceneContextOf } from "./scene-context";

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Step 2 — research and pick the media every scene needs. */
export default function AssetsStep({
  videoId,
  onComplete,
  onSaveChange,
}: StepComponentProps) {
  const t = useTranslations("videoStudio.assets");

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
  const [spriteAsset, setSpriteAsset] = useState<RequiredAsset | null>(null);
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
  /** "Cho nền chuyển động": running, and what it added. */
  const [ambienceBusy, setAmbienceBusy] = useState(false);
  const [ambienceOpen, setAmbienceOpen] = useState(false);
  const [ambienceEnded, setAmbienceEnded] = useState(false);
  const [ambienceAdded, setAmbienceAdded] = useState<number | null>(null);
  const [ambienceError, setAmbienceError] = useState<string | null>(null);
  const [itemsDialogOpen, setItemsDialogOpen] = useState(false);
  const [confirmItemsOff, setConfirmItemsOff] = useState(false);
  const [swapAsk, setSwapAsk] = useState<{
    asset: RequiredAsset;
    to: AssetSource;
  } | null>(null);
  const [swapping, setSwapping] = useState<string | null>(null);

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
  /** Gives every planned background its ambient sprites (the things that move in life), shots kept. */
  const planAmbience = async () => {
    if (!version || ambienceBusy) return;
    const indices = version.scenes.filter((s) => (s.shots?.length ?? 0) > 0).map((s) => s.index);
    if (indices.length === 0) return;
    setAmbienceBusy(true);
    setAmbienceAdded(null);
    setAmbienceEnded(false);
    setAmbienceError(null);
    try {
      const result = await apiClient.script.planAmbience({
        videoId,
        versionId: version.id,
        fromScene: Math.min(...indices),
        toScene: Math.max(...indices),
      });
      if (result.version) setVersion(result.version);
      setAmbienceAdded(result.added);
      setAmbienceEnded(true);
    } catch (err) {
      setAmbienceError(err instanceof Error ? err.message : String(err));
    } finally {
      setAmbienceBusy(false);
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
    Promise.all([
      apiClient.script.history(videoId),
      apiClient.videos.get(videoId),
    ])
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

  /** A share of pictures typed in the real-photo panel: applied on leaving the field or Enter. */
  const percentField = (
    label: string,
    draft: string,
    setDraft: (v: string) => void,
    saved: number,
    apply: (value: number) => void,
  ) => (
    <label className="flex items-center gap-2 text-[11px] text-[#B5B5B5]">
      {label}
      <input
        type="number"
        inputMode="numeric"
        min={0}
        max={100}
        step={5}
        disabled={applyingReal}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          const value = Math.min(100, Math.max(0, Math.round(Number(draft))));
          if (!Number.isFinite(value) || draft.trim() === "") {
            setDraft(String(saved));
            return;
          }
          setDraft(String(value));
          if (value !== saved) apply(value);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
        className="h-7 w-16 rounded-md border border-[#3A3A3A] bg-[#151515] px-2 text-center text-xs text-[#F2F2F2] outline-none focus:border-[#4BA3FF]"
        aria-label={label}
      />
      %
    </label>
  );
  const realRow = (
    on: boolean,
    label: string,
    hint: string,
    toggle: (next: boolean) => void,
    extra: ReactNode,
  ) => (
    <div className="space-y-2 rounded-md bg-[#1C1C1C] p-2.5">
      <div className="flex items-center gap-2">
        <Switch
          size="sm"
          checked={on}
          disabled={applyingReal}
          aria-label={label}
          onCheckedChange={toggle}
        />
        <span className="flex-1 text-xs font-semibold text-[#F2F2F2]">
          {label}
        </span>
      </div>
      <p className="text-[10.5px] leading-snug text-[#8A8A8A]">{hint}</p>
      {on && extra}
    </div>
  );
  const panelButton = (
    label: ReactNode,
    onClick: () => void,
    disabled = false,
    title?: string,
  ) => (
    <button
      type="button"
      disabled={disabled}
      title={title}
      onClick={onClick}
      className="flex h-7 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md bg-[#2A2A2A] px-2 text-[11px] font-semibold text-[#E5E5E5] hover:bg-[#353535] disabled:cursor-not-allowed disabled:opacity-40"
    >
      {label}
    </button>
  );
  const realPanel = (
    <div className="space-y-2">
      {realRow(
        realBackgrounds,
        t("realBackgrounds.switchLabel"),
        t("realBackgrounds.switchHint"),
        (next) =>
          next ? void applyRealBackgrounds(true) : setConfirmRealOff(true),
        <div className="space-y-2">
          {percentField(
            t("realBackgrounds.percentLabel"),
            realPercentDraft,
            setRealPercentDraft,
            realPercent,
            (v) => void applyRealBackgrounds(true, v),
          )}
          {panelButton(
            <>
              <CameraIcon className="size-3.5" />
              {t("realBackgrounds.openButton", {
                missing: realMissing,
                total: realGroups.length,
              })}
            </>,
            () => setRealDialogOpen(true),
          )}
        </div>,
      )}
      {realRow(
        realItems,
        t("realItems.switchLabel"),
        t("realItems.switchHint"),
        (next) => (next ? void applyRealItems(true) : setConfirmItemsOff(true)),
        <div className="space-y-2">
          {percentField(
            t("realItems.percentLabel"),
            realItemPercentDraft,
            setRealItemPercentDraft,
            realItemPercent,
            (v) => void applyRealItems(true, v),
          )}
          {panelButton(
            <>
              <CameraIcon className="size-3.5" />
              {t("realItems.openButton", {
                missing: itemsMissing,
                total: itemGroups.length,
              })}
            </>,
            () => setItemsDialogOpen(true),
          )}
        </div>,
      )}
      {realPhotosTodo > 0 &&
        (autoPhotos
          ? panelButton(
              <>
                <Spinner />
                {t("autoPhotos.running", {
                  done: autoPhotos.done,
                  total: autoPhotos.total,
                })}
              </>,
              () => (autoPhotosStop.current = true),
            )
          : panelButton(
              <>
                <CameraIcon className="size-3.5" />
                {t("autoPhotos.button", { count: realPhotosTodo })}
              </>,
              () => void insertRealPhotos(),
              !photoSource,
              photoSource ? undefined : t("autoPhotos.noSource"),
            ))}
    </div>
  );

  return (
    <div>
      <AssetsWorkspace
        scenes={version.scenes}
        bySlot={bySlot}
        filled={filledSlots}
        total={totalSlots}
        filledOf={filledCountOf}
        frameRatio={frameRatio}
        onFrameRatio={setFrameRatio}
        skills={imageSkills}
        skillId={graphicsSkillId}
        onSkill={setGraphicsSkillId}
        onBatchPrompt={() => setBatchPromptOpen(true)}
        onRestore={() => setRestoreOpen(true)}
        onCheck={() => setCheckOpen(true)}
        check={autoCheck}
        realPanel={realPanel}
        onAmbience={() => {
          setAmbienceOpen(true);
          if (ambienceAdded === null) void planAmbience();
        }}
        ambienceBusy={ambienceBusy}
        realBusy={applyingReal || autoPhotos !== null}
        realMissing={
          (realBackgrounds ? realMissing : 0) + (realItems ? itemsMissing : 0)
        }
        notes={[realNote, itemNote].filter((n): n is string => !!n)}
        error={error}
        legend={t("badgeLegendHint")}
        onResearch={(scene, assetIndex, asset) =>
          setTarget({ scene, assetIndex, asset })
        }
        onSwap={askSwap}
        swapping={swapping}
        onClear={(assetId) => void clear(assetId)}
        clearing={clearing}
        onSpritePreview={setSpriteAsset}
      />
      <AmbienceDialog
        open={ambienceOpen}
        onOpenChange={setAmbienceOpen}
        scenes={version.scenes}
        bySlot={bySlot}
        running={ambienceBusy}
        ended={ambienceEnded}
        onFinished={() => setAmbienceEnded(false)}
        added={ambienceAdded}
        error={ambienceError}
        onRun={() => void planAmbience()}
      />
      {/* Keyed by the pick: a new picture is cut again. */}
      <SpritePreviewDialog
        key={spriteAsset ? `${spriteAsset.id}|${bySlot.get(spriteAsset.id)?.candidate.url ?? ""}` : "none"}
        open={spriteAsset !== null}
        onOpenChange={(open) => !open && setSpriteAsset(null)}
        videoId={videoId}
        asset={spriteAsset}
        frameRatio={frameRatio}
      />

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
        hasSharedPlan={Boolean(version.visualPlan)}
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
        running={autoCheck?.running ?? false}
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
