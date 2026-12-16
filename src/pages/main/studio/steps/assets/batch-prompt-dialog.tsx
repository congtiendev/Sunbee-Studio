import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ImageEditorDialog } from "@/components/shared/image-editor-dialog";
import type { ImageToolsTarget } from "@shared/image-tools";
import type { AiEffort } from "@/components/shared/effort-field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { Progress } from "@/components/ui/progress-bar";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { useLocale, useTranslations } from "@/i18n";
import {
  BrushIcon,
  CheckIcon,
  LayerIcon,
  ChevronDownIcon,
  CopyIcon,
  DownloadIcon,
  FlagIcon,
  PencilIcon,
  SparkIcon,
} from "@/icons";
import { apiClient } from "@/lib/api-client";
import { CategoryChips } from "@/pages/main/library/sound-effects/category-chips";
import { RowActionButton } from "@/pages/main/library/sound-effects/sound-row";
import { cn } from "@/utils";
import type {
  AssetBox,
  AssetCandidate,
  AssetPromptRecord,
  RecurringCharacter,
  RequiredAsset,
  RecurringObject,
  ScriptScene,
  FrameRatio,
  ImageLayer,
  SceneResource,
  SceneShot,
  ScriptAnalysisRecord,
  SelectionBatch,
  StyleTemplate,
} from "@shared/types";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { carry, fly, isVisible, reducedMotion } from "../script/fly-chip";
import { LiveCursors, crewSize, type LiveAgent } from "../script/live-cursors";
import BatchImageImport from "./batch-image-import";
import { DarkAiSettings } from "./dark-ai-settings";
import { DarkPopover } from "./dark-popover";
import { PromptRunPanel, type RunLogEntry } from "./prompt-run-panel";
import RestorePicksDialog from "./restore-picks-dialog";
import {
  LessonProposalDialog,
  ReportPromptDialog,
  type LessonProposal,
} from "./prompt-lesson-dialogs";
import {
  buildPackZip,
  generatedInstructionsMarkdown,
  instructionsMarkdown,
  packAsText,
  packFileList,
  packFileName,
  packImageCount,
  pickSetReference,
  type PackInput,
} from "./chatgpt-pack";
import { roleGradient } from "../scene-cover";
import { blobToDataUrl, plainLook, sceneContextOf } from "./scene-context";
import { handOwnerInScene } from "@shared/hand-owner";
import {
  isSpriteSheetText,
  namedIn,
  staleLooks,
  styleAnchorOf,
} from "@shared/prompt-lock";
import {
  CHARACTER_STYLES,
  isFaceSheetText,
  type CharacterStyle,
} from "@shared/puppet";
import { keyOutBackground } from "./key-out-background";
import { trimToSubject } from "./trim-image";
import { describeShotForAi, shotOf } from "@shared/shots";
import {
  needsThumbnail,
  shotPictures,
  shotThumbnailId,
  thumbnailDescription,
} from "@shared/shot-thumbnail";
import type { EditReviewPictureNote } from "@shared/edit-plan";
import { RENDER_DIMENSIONS } from "@shared/frame-ratio";
import {
  isAmbient,
  isEditorText,
  isRealPhoto,
  needsImage,
} from "@shared/types";
import { firstSceneToDo } from "@shared/scene-progress";
import {
  ANALYZE_MODELS,
  defaultModelFor,
  type AnalyzeProvider,
} from "@shared/script-cost-estimate";

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

interface PromptGroup {
  key: string;
  description: string;
  category: "character" | "background";
  sceneContext: string;
  slots: { sceneIndex: number; assetIndex: number; assetId: string }[];
  /** Roster characters/objects this request's description names — their reference photos (if any) ground the generated prompt. */
  entries: (RecurringCharacter | RecurringObject)[];
  prompt?: string;
  /** When the prompt was written — newer than the image picked for it means that image is out of date. */
  promptUpdatedAt?: string;
  /** Whole frame or transparent cutout — the AI's call with the prompt, unless the user picked one. */
  layer?: ImageLayer;
  /** The user picked `layer` by hand; the next prompt is written for it. */
  layerChosen?: boolean;
  /** Where/at what angle it sits in its scene, from the analysis. */
  placement?: string;
  /** The shot it's for (in its first scene) and how many shots that scene has. */
  shot?: SceneShot;
  shotTotal?: number;
  /** The recurring sets it shows (`RequiredAsset.sets`), from every slot. */
  sets: string[];
  /**
   * The SCENE THUMBNAIL of a shot (`@shared/shot-thumbnail`): one whole picture of the shot drawn first, the shot's other
   * pictures drawn to match it. Its one slot is the thumbnail's id (`assetIndex` -1: not one of the scene's pictures).
   */
  thumbnail?: boolean;
}

interface SavedPrompt {
  prompt: string;
  layer?: ImageLayer;
  updatedAt?: string;
}

/** Deduped prompt groups: identical-wording required assets across scenes collapse into one. */
function groupRequiredAssets(
  scenes: ScriptScene[],
  characterRoster: RecurringCharacter[],
  objectRoster: RecurringObject[],
): PromptGroup[] {
  const byNormalized = new Map<string, PromptGroup>();
  let counter = 0;
  for (const scene of scenes) {
    // Screen order — by shot, then as listed — so codes follow the order the
    // images are made in (what "assign in order" on import relies on).
    const inShotOrder = scene.requiredAssets
      .map((asset, assetIndex) => ({ asset, assetIndex }))
      .sort(
        (a, b) =>
          (a.asset.shot ?? Infinity) - (b.asset.shot ?? Infinity) ||
          a.assetIndex - b.assetIndex,
      );
    // Each shot made of two or more pictures gets its scene thumbnail first, ahead of its pictures (its code comes
    // first too: "assign in order" on import follows the making order).
    const thumbnailDone = new Set<number>();
    const addThumbnail = (shotOrder: number | undefined) => {
      const shot = shotOf(scene, shotOrder);
      if (!shot || thumbnailDone.has(shot.order)) return;
      thumbnailDone.add(shot.order);
      if (!needsThumbnail(scene, shot)) return;
      const description = thumbnailDescription(scene, shot);
      const normalized = description.trim().toLowerCase();
      if (byNormalized.has(normalized)) return;
      const pictures = shotPictures(scene, shot);
      const named = new Set(
        pictures.flatMap((a) =>
          namedIn(a.description.toLowerCase(), [
            ...characterRoster.map((c) => c.name),
            ...objectRoster.map((o) => o.name),
          ]),
        ),
      );
      const entries = [
        ...characterRoster.filter((c) => named.has(c.name)),
        ...objectRoster.filter((o) => named.has(o.name)),
      ];
      counter += 1;
      byNormalized.set(normalized, {
        key: `p${counter}`,
        description,
        category: "background",
        sceneContext: sceneContextOf(scene, characterRoster, objectRoster),
        slots: [
          {
            sceneIndex: scene.index,
            assetIndex: -1,
            assetId: shotThumbnailId(scene, shot),
          },
        ],
        entries,
        layer: "scene",
        layerChosen: true,
        shot,
        shotTotal: scene.shots?.length,
        sets: [],
        thumbnail: true,
      });
    };
    inShotOrder.forEach(({ asset, assetIndex }) => {
      addThumbnail(asset.shot);
      // Prompts are for pictures to generate: not editor text (CapCut writes it), not real photos (researched).
      if (!needsImage(asset) || isRealPhoto(asset)) return;
      const normalized = asset.description.trim().toLowerCase();
      if (!normalized) return;
      const existing = byNormalized.get(normalized);
      if (existing) {
        existing.slots.push({
          sceneIndex: scene.index,
          assetIndex,
          assetId: asset.id,
        });
        for (const set of asset.sets ?? [])
          if (!existing.sets.includes(set)) existing.sets.push(set);
        return;
      }
      // One name at a time, longest first: "Bố của Linh" is the father, not also Linh.
      const named = new Set(
        namedIn(normalized, [
          ...characterRoster.map((c) => c.name),
          ...objectRoster.map((o) => o.name),
        ]),
      );
      // A hand that names no one is the hand of the one person of the scene it fits: their look (and reference picture)
      // goes into its prompt, so the cuff is drawn in their own sleeve (V4: five hands came back in a checked cuff).
      const owner =
        asset.layer === "scene"
          ? null
          : handOwnerInScene(
              asset.description,
              scene,
              characterRoster,
              asset.shot,
            );
      if (owner) named.add(owner);
      const entries = [
        ...characterRoster.filter((c) => named.has(c.name)),
        ...objectRoster.filter((o) => named.has(o.name)),
      ];
      counter += 1;
      byNormalized.set(normalized, {
        key: `p${counter}`,
        description: asset.description,
        category: entries.length > 0 ? "character" : "background",
        sceneContext: sceneContextOf(scene, characterRoster, objectRoster),
        slots: [{ sceneIndex: scene.index, assetIndex, assetId: asset.id }],
        entries,
        layer: asset.layer,
        layerChosen: Boolean(asset.layer),
        placement: asset.placement,
        shot: shotOf(scene, asset.shot),
        shotTotal: scene.shots?.length,
        sets: [...(asset.sets ?? [])],
      });
    });
  }
  return [...byNormalized.values()];
}

/**
 * Every picture of the video in the order it's made (scene, then shot), with the sets it shows — a set's reference
 * is its picture that shows the set (`isEstablishing`); the ones made after it are "the same set, only the camera
 * moved".
 */
function picturesInOrder(
  scenes: ScriptScene[],
): { asset: RequiredAsset; sceneIndex: number; shotSize?: string }[] {
  return [...scenes]
    .sort((a, b) => a.index - b.index)
    .flatMap((scene) =>
      scene.requiredAssets
        .map((asset, assetIndex) => ({ asset, assetIndex }))
        .sort(
          (a, b) =>
            (a.asset.shot ?? Infinity) - (b.asset.shot ?? Infinity) ||
            a.assetIndex - b.assetIndex,
        )
        .filter(
          ({ asset }) =>
            needsImage(asset) && !isRealPhoto(asset) && !isEditorText(asset),
        )
        .map(({ asset }) => ({
          asset,
          sceneIndex: scene.index,
          shotSize: shotOf(scene, asset.shot)?.shotSize,
        })),
    );
}

/** "ngang 57–93%, dọc 30–90%": where a composited layer sits, for the background's prompt. */
const areaOf = (box: AssetBox) =>
  `ngang ${Math.round(box.left * 100)}–${Math.round((box.left + box.width) * 100)}%, dọc ${Math.round(box.top * 100)}–${Math.round((box.top + box.height) * 100)}%`;

/** Same normalization as the dedupe above and the server's `assetPromptKey`. */
const promptKeyOf = (description: string) => description.trim().toLowerCase();

/** Fills in prompts saved earlier for this video and frame (matched by description). */
function withSavedPrompts(
  groups: PromptGroup[],
  saved: ReadonlyMap<string, SavedPrompt>,
): PromptGroup[] {
  return groups.map((group) => {
    if (group.prompt) return group;
    const found = saved.get(promptKeyOf(group.description));
    // A hand-picked layer the saved prompt wasn't written for needs a new one.
    if (!found || (group.layerChosen && found.layer !== group.layer))
      return group;
    return {
      ...group,
      prompt: found.prompt,
      promptUpdatedAt: found.updatedAt,
      layer: found.layer ?? group.layer,
    };
  });
}

function libraryCandidateOf(
  asset: Awaited<ReturnType<typeof apiClient.assets.library.upload>>,
): AssetCandidate {
  const fileUrl = apiClient.documents.fileUrl(asset.fileId);
  return {
    sourceKey: "library",
    externalId: asset.id,
    mediaType: asset.mediaType,
    title: asset.name,
    previewUrl: asset.mediaType === "image" ? fileUrl : undefined,
    url: fileUrl,
    description: [
      asset.description,
      asset.tags.length ? `#${asset.tags.join(" #")}` : "",
    ]
      .filter(Boolean)
      .join(" "),
  };
}

/** Scenes per ready-made batch offered for long scripts. */
const CHUNK_SIZE = 20;
/** Prompts written per request — small enough for the progress bar to move and "Stop" to answer quickly. */
const PROMPTS_PER_REQUEST = 3;
/**
 * Prompt requests in flight at once (12/12/2026: one after another, the AI queue only ever held one request, so
 * a single worker answered it while the others waited). Each request saves its own pictures' prompts, and none
 * of them reads another's, so they don't undo each other.
 */
const PROMPT_REQUESTS_PARALLEL = 3;
/** Scenes per client request when planning shots & layers — matches the server's own AI-call batching, for smooth progress. */

/** The time now (outside render: rounds of a run are stamped with it). */
const nowMs = () => Date.now();

/** The dark workspace's panels (as in steps 1–3). */
const WS_PANEL =
  "flex min-h-0 flex-col overflow-hidden rounded-lg border border-[#2E2E2E] bg-[#1B1B1B]";
const WS_HEAD =
  "flex h-10 shrink-0 items-center gap-2 border-b border-[#2E2E2E] px-3 text-[11px] font-semibold tracking-wide text-[#8A8A8A] uppercase";
const RUNNING_BAR =
  "h-0.5 shrink-0 animate-shimmer bg-[linear-gradient(90deg,transparent,#4BA3FF,transparent)] bg-[length:45%_100%] bg-no-repeat";

/** Numbered step of the workflow column, drawn as a timeline: ① range → ② prompts → ③ pack → ④ import. */
function WorkflowStep({
  number,
  title,
  done = false,
  active = false,
  collapsed = false,
  action,
  children,
}: {
  number: number;
  title: string;
  done?: boolean;
  /** The step to do now: its number lit. */
  active?: boolean;
  /** Another step runs: this one shows its title only. */
  collapsed?: boolean;
  /** Small control at the end of the step's title row. */
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      className={cn(
        "relative ps-9 transition-opacity duration-300 before:absolute before:start-[11px] before:top-7 before:bottom-1 before:w-px before:bg-[#2E2E2E] last:pb-1 last:before:hidden",
        collapsed ? "pb-4 opacity-45" : "pb-6",
      )}
    >
      <span
        className={cn(
          "absolute start-0 top-0 flex size-6 items-center justify-center rounded-full text-[11px] font-semibold ring-4 ring-[#1B1B1B] transition-colors",
          done
            ? "bg-[#3FB950] text-white"
            : active
              ? "bg-[#2D8CEB] text-white shadow-[0_0_14px_rgba(45,140,235,0.45)]"
              : "bg-[#2A2A2A] text-[#B5B5B5]",
        )}
      >
        {done ? <CheckIcon className="size-3.5" /> : number}
      </span>
      <div className="flex min-h-6 items-center gap-2">
        <h3
          className={cn(
            "text-[13px] font-semibold",
            done || active ? "text-[#F2F2F2]" : "text-[#B5B5B5]",
          )}
        >
          {title}
        </h3>
        {action && <div className="ms-auto">{action}</div>}
      </div>
      {!collapsed && <div className="mt-2.5 space-y-2.5">{children}</div>}
    </section>
  );
}

interface BatchPromptDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  videoId: string;
  scenes: ScriptScene[];
  characterRoster: RecurringCharacter[];
  objectRoster: RecurringObject[];
  /** The graphics skill chosen in the step's toolbar, packed as the style to follow. */
  graphicsSkill?: StyleTemplate;
  /** That skill's reference illustrations (data URLs). */
  referenceImages: string[];
  /** The video's frame: prompts compose for it, and only prompts written for it are reused. */
  frameRatio: FrameRatio;
  /** The video's actual saved picks — which codes already have a real image, not just ones imported this dialog session. */
  selections: SceneResource[];
  /** The analyzed version `scenes` come from — the one shots get planned into. */
  versionId: string;
  /**
   * The version already has its plan of pictures shared across scenes (`visualPlan`): shot planning need not wait for
   * a first call to make it, every chunk can start at once.
   */
  hasSharedPlan?: boolean;
  /** The video's character sheet images (≤ 20 characters each; null = not made yet), in order. */
  /** Opened from step 3's review: rewrite the prompts of the pictures it sent back and download their pack at once. */
  autoReviewPack?: boolean;
  /** That run has started (the caller clears its request). */
  onAutoReviewStarted?: () => void;
  /** Opened from the box of problems: plan these scenes again, write the prompts of their new pictures, save their pack. */
  autoScenes?: number[];
  /** With `autoScenes`: plan the scenes again first (default); false = only write the missing prompts and save the pack. */
  autoReplan?: boolean;
  /** That run has started (the caller clears its request). */
  onAutoScenesStarted?: () => void;
  /** After shots were planned: the version with them. */
  onScenesChanged: (version: ScriptAnalysisRecord) => void;
  onImported: () => void;
  /** A batch of pictures (a zip, a folder) was just imported: the step has the AI check them against their words. */
  onPicturesImported?: () => void;
  /** Shots and pictures were just planned: the step can now find the real photos among them. */
  onPlanned?: (version: ScriptAnalysisRecord) => void;
}

/** A picture of an import under way, as the queue shows it. */
interface ImportItem {
  key: string;
  url: string;
  state: "waiting" | "working" | "done" | "error";
}

/** The team over the prompt dialog, for the finale: the one who plans the shots, the ones who write the prompts. */
const PROMPT_TEAM = [
  { name: "Importer", member: 4 },
  { name: "Planner", member: 2 },
  { name: "Writer 1", member: 5 },
  { name: "Writer 2", member: 6 },
  { name: "Writer 3", member: 7 },
];

/** Scenes per shot-planning call (the server plans them as one focused batch). */
const PLAN_SHOTS_SCENES = 4;
/** Shot-planning calls running at once after the first one (the queue's workers answer them side by side). */
const PLAN_SHOTS_PARALLEL = 3;
/** Where this browser keeps the chosen way of animating characters (`@shared/puppet`). */
const CHARACTER_STYLE_KEY = "sunbee.characterStyle";

export default function BatchPromptDialog({
  open,
  onOpenChange,
  videoId,
  scenes,
  characterRoster,
  objectRoster,
  graphicsSkill,
  referenceImages,
  frameRatio,
  selections,
  versionId,
  hasSharedPlan = false,
  onScenesChanged,
  onImported,
  onPicturesImported,
  onPlanned,
  autoReviewPack = false,
  onAutoReviewStarted,
  autoScenes,
  autoReplan = true,
  onAutoScenesStarted,
}: BatchPromptDialogProps) {
  const t = useTranslations("videoStudio.assets.batchPrompt");
  const locale = useLocale();
  const tAssets = useTranslations("videoStudio.assets");
  const tScript = useTranslations("videoStudio.script");

  const sceneIndices = scenes.map((s) => s.index);
  const minScene = sceneIndices.length ? Math.min(...sceneIndices) : 1;
  const maxScene = sceneIndices.length ? Math.max(...sceneIndices) : 1;

  // Long scripts (hundreds of scenes) make too many prompts for one chat, so
  // the user works one scene range at a time. `range` is what the list below
  // was built from; the inputs stay free text until applied, so a field can
  // be cleared while typing.
  const [range, setRange] = useState({ from: minScene, to: maxScene });
  const [fromDraft, setFromDraft] = useState(String(minScene));
  const [toDraft, setToDraft] = useState(String(maxScene));
  const scenesIn = (r: { from: number; to: number }) =>
    scenes.filter((s) => s.index >= r.from && s.index <= r.to);
  const sceneCount = scenesIn(range).length;
  const draftChanged =
    fromDraft !== String(range.from) || toDraft !== String(range.to);
  const isWholeRange =
    !draftChanged && range.from === minScene && range.to === maxScene;

  // Ready-made batches for long scripts.
  const chunks: { from: number; to: number }[] = [];
  if (maxScene - minScene + 1 > CHUNK_SIZE) {
    for (let from = minScene; from <= maxScene; from += CHUNK_SIZE) {
      chunks.push({ from, to: Math.min(from + CHUNK_SIZE - 1, maxScene) });
    }
  }

  const [groups, setGroups] = useState<PromptGroup[]>(() =>
    groupRequiredAssets(scenes, characterRoster, objectRoster),
  );
  // Prompts are saved server-side as soon as they're written; these are the
  // ones already in the DB for this video, re-applied whenever the list is rebuilt.
  const [savedPrompts, setSavedPrompts] = useState<
    ReadonlyMap<string, SavedPrompt>
  >(() => new Map());
  /** The saved prompts have been read (or failed to): before that every prompt looks missing. */
  const [promptsLoaded, setPromptsLoaded] = useState(false);
  const applySavedPrompts = useCallback(
    (records: AssetPromptRecord[]) => {
      // Only prompts written for this frame (older ones, written for a square frame, have none).
      const saved = new Map(
        records
          .filter((r) => r.frameRatio === frameRatio)
          .map((r) => [
            promptKeyOf(r.description),
            { prompt: r.prompt, layer: r.layer, updatedAt: r.updatedAt },
          ]),
      );
      setSavedPrompts(saved);
      setGroups((prev) => withSavedPrompts(prev, saved));
    },
    [frameRatio],
  );
  const loadSavedPrompts = async () =>
    applySavedPrompts(await apiClient.assets.savedImagePrompts(videoId));
  useEffect(() => {
    let active = true;
    apiClient.assets
      .savedImagePrompts(videoId)
      .then((records) => {
        if (active) applySavedPrompts(records);
      })
      .catch(() => {
        // Without them the dialog still works; prompts can be written again.
      })
      .finally(() => {
        if (active) setPromptsLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [videoId, applySavedPrompts]);
  /** Real picks by asset id — the source of truth for what already has an image. */
  const pickedBySlot = useMemo(
    () => new Map(selections.map((s) => [s.assetId, s])),
    [selections],
  );
  /**
   * Code → preview URL of the image it actually has saved, derived from the
   * video's real picks (not a per-dialog-session guess) — so it's still
   * accurate after closing and reopening this dialog, or switching range
   * and back.
   */
  const imported = useMemo(() => {
    const map = new Map<string, string>();
    for (const group of groups) {
      const picks = group.slots.map((slot) => pickedBySlot.get(slot.assetId));
      if (picks.length > 0 && picks.every((pick) => pick)) {
        const candidate = picks[0]!.candidate;
        map.set(group.key, candidate.previewUrl ?? candidate.url);
      }
    }
    return map;
  }, [groups, pickedBySlot]);
  // Pictures the AI's look at the built video (step 3) sent back to be made
  // again, with what was wrong: their prompt is written again with it.
  const [reviewNotes, setReviewNotes] = useState<EditReviewPictureNote[]>([]);
  const [notesLoaded, setNotesLoaded] = useState(false);
  useEffect(() => {
    let active = true;
    apiClient.editPlan
      .reviewPictures(videoId)
      .then((notes) => {
        if (active) setReviewNotes(notes.filter((n) => n.redo && n.assetId));
      })
      .catch(() => {
        // Without them the dialog works as before.
      })
      .finally(() => {
        if (active) setNotesLoaded(true);
      });
    return () => {
      active = false;
    };
    // Picks change: a note whose picture was made again is gone (the server drops it).
  }, [videoId, selections]);
  // Each layer's "order sheet" (asset id → "Đo từ ảnh cảnh mẫu: …"): what its shot's picked scene thumbnail shows of
  // it, measured — the pack and the prompt writer order the picture to it. Read ones on opening; the rest are read (AI)
  // right before a pack or a round of prompts.
  const [orderSheets, setOrderSheets] = useState<Readonly<Record<string, string>>>({});
  useEffect(() => {
    if (!open) return;
    let active = true;
    apiClient.assets
      .thumbnailReadings(videoId)
      .then((res) => active && setOrderSheets(res.sheets))
      .catch(() => {
        // Without them the pack is as before.
      });
    return () => {
      active = false;
    };
  }, [open, videoId, selections]);
  /** Reads the picked thumbnails not read yet; what is known when that fails. */
  const readOrderSheets = async (): Promise<Readonly<Record<string, string>>> => {
    try {
      const { sheets } = await apiClient.assets.readThumbnails({ videoId });
      setOrderSheets(sheets);
      return sheets;
    } catch {
      return orderSheets;
    }
  };
  const orderSheetOf = (
    g: PromptGroup,
    sheets: Readonly<Record<string, string>> = orderSheets,
  ): string | undefined =>
    g.thumbnail
      ? undefined
      : g.slots.map((slot) => sheets[slot.assetId]).find(Boolean);
  /** Code → the review's notes about its picture, and when the newest was noted. */
  const fixNotesByKey = useMemo(() => {
    const map = new Map<string, { problems: string[]; notedAt: string }>();
    for (const group of groups) {
      const ids = new Set(group.slots.map((slot) => slot.assetId));
      const notes = reviewNotes.filter((n) => n.assetId && ids.has(n.assetId));
      if (notes.length === 0) continue;
      map.set(group.key, {
        problems: [...new Set(notes.map((n) => n.problem))],
        notedAt: notes
          .map((n) => n.notedAt)
          .sort()
          .at(-1)!,
      });
    }
    return map;
  }, [groups, reviewNotes]);
  /** Codes sent back by the review whose prompt was written before the note (not fixed yet). */
  const reviewToRewrite = useMemo(
    () =>
      groups
        .filter((g) => {
          const fix = fixNotesByKey.get(g.key);
          return fix && (!g.promptUpdatedAt || g.promptUpdatedAt < fix.notedAt);
        })
        .map((g) => g.key),
    [groups, fixNotesByKey],
  );
  /** A face sheet's code → the code of the body picture it is drawn from (puppet style). */
  const bodyKeys = useMemo(() => {
    const map = new Map<string, string>();
    for (const group of groups) {
      const slot = group.slots[0];
      const own =
        slot &&
        scenes.find((s) => s.index === slot.sceneIndex)?.requiredAssets[
          slot.assetIndex
        ];
      if (!own?.faceOf) continue;
      const body = groups.find((x) =>
        x.slots.some((s) => s.assetId === own.faceOf),
      );
      if (body) map.set(group.key, body.key);
    }
    return map;
  }, [groups, scenes]);
  // Images to make again although one is picked: its prompt or description
  // changed after it was picked, the review sent it back, or the user asked
  // for a new one here.
  const [redoMarks, setRedoMarks] = useState<ReadonlyMap<string, boolean>>(
    () => new Map(),
  );
  const redo = useMemo(() => {
    const keys = new Set<string>();
    for (const group of groups) {
      if (!imported.has(group.key)) continue;
      const mark = redoMarks.get(group.key);
      const stale = group.slots.some((slot) => {
        const pick = pickedBySlot.get(slot.assetId);
        if (!pick) return false;
        const changedText =
          pick.assetDescription.trim() !== group.description.trim();
        const newerPrompt = Boolean(
          group.promptUpdatedAt && group.promptUpdatedAt > pick.createdAt,
        );
        return changedText || newerPrompt;
      });
      if (mark ?? (stale || fixNotesByKey.has(group.key))) keys.add(group.key);
    }
    // A face sheet is drawn from its body picture: a body made again takes its sheet with it.
    for (const [face, body] of bodyKeys)
      if (imported.has(face) && keys.has(body) && (redoMarks.get(face) ?? true))
        keys.add(face);
    return keys;
  }, [groups, imported, pickedBySlot, redoMarks, fixNotesByKey, bodyKeys]);
  const toggleRedo = (key: string) =>
    setRedoMarks((prev) => new Map(prev).set(key, !redo.has(key)));
  /** Code → the untrimmed file, for items whose import was cropped — so "use the original" can undo it. */
  const [originals, setOriginals] = useState<ReadonlyMap<string, File>>(
    () => new Map(),
  );
  const [restoring, setRestoring] = useState<string | null>(null);
  /** The picture open in the image tools ("Sửa ảnh"). */
  const [toolsTarget, setToolsTarget] = useState<ImageToolsTarget | null>(null);
  const tImageTools = useTranslations("imageTools");
  const [confirmRewrite, setConfirmRewrite] = useState(false);
  const [confirmReplan, setConfirmReplan] = useState(false);

  // New scenes (another version picked): rebuild the list for the same range,
  // during render rather than in an effect.
  const [scenesShown, setScenesShown] = useState(scenes);
  if (scenesShown !== scenes) {
    setScenesShown(scenes);
    setGroups(
      withSavedPrompts(
        groupRequiredAssets(scenesIn(range), characterRoster, objectRoster),
        savedPrompts,
      ),
    );
    setOriginals(new Map());
  }

  const [tab, setTab] = useState<PromptGroup["category"]>("character");
  const [showInstructions, setShowInstructions] = useState(false);
  const [generating, setGenerating] = useState(false);
  // When the set was completed: the latest prompt written for the range.
  const lastPromptAt = groups.reduce<string | undefined>(
    (latest, g) =>
      g.promptUpdatedAt && (!latest || g.promptUpdatedAt > latest)
        ? g.promptUpdatedAt
        : latest,
    undefined,
  );
  // Shots are planned here (not in the scene breakdown): scenes of the range that have none yet.
  const unplanned = scenesIn(range).filter((s) => !s.shots?.length);
  // How characters are animated, chosen again for every planning of shots (and so for the prompts of their pictures).
  const [characterStyle, setCharacterStyle] = useState<CharacterStyle>(() =>
    localStorage.getItem(CHARACTER_STYLE_KEY) === "puppet"
      ? "puppet"
      : "frames",
  );
  const chooseStyle = (style: CharacterStyle) => {
    setCharacterStyle(style);
    localStorage.setItem(CHARACTER_STYLE_KEY, style);
  };
  /** Planned scenes of the range drawn the other way: only planning them again changes that. */
  const otherStyle = scenesIn(range).filter(
    (s) => s.shots?.length && (s.characterStyle ?? "frames") !== characterStyle,
  );
  const [planning, setPlanning] = useState<{
    done: number;
    total: number;
    from: number;
    to: number;
  } | null>(null);
  const [packing, setPacking] = useState(false);
  // What the AI works on right now, for the cursors over the dialog: the scenes of a shot-planning run, the pictures
  // whose prompts are being written; and the team's finale once a run has written its prompts.
  const [planIndices, setPlanIndices] = useState<number[] | null>(null);
  const [planDone, setPlanDone] = useState(0);
  const [writingKeys, setWritingKeys] = useState<string[]>([]);
  const [finale, setFinale] = useState<string | null>(null);
  // An import under way: the pictures to set, in order — each lifted off the queue by the Importer, carried to its box
  // (the list shows its tab and scrolls to it) and set down while the app trims, keys out and saves it.
  const [importQueue, setImportQueue] = useState<ImportItem[]>([]);
  const importRef = useRef<ImportItem[]>([]);
  const importActive = useRef(false);
  /** An import's pictures are checked once its finale is over. */
  const checkAfterFinale = useRef(false);
  // Closed before the finale ended: the check still runs.
  useEffect(() => {
    if (open || !checkAfterFinale.current) return;
    checkAfterFinale.current = false;
    onPicturesImported?.();
  }, [open, onPicturesImported]);
  const setQueue = (next: ImportItem[]) => {
    importRef.current = next;
    setImportQueue(next);
  };
  const markImport = (key: string, state: ImportItem["state"]) =>
    setQueue(
      importRef.current.map((item) =>
        item.key === key && item.state !== "done" ? { ...item, state } : item,
      ),
    );
  const startImport = (items: { key: string; file: File }[]) => {
    importRef.current.forEach((item) => URL.revokeObjectURL(item.url));
    importActive.current = items.length > 0;
    setFinale(null);
    setQueue(
      items.map(({ key, file }) => ({
        key,
        url: URL.createObjectURL(file),
        state: "waiting",
      })),
    );
  };
  const endImport = () => {
    importActive.current = false;
    const done = importRef.current.filter(
      (item) => item.state === "done",
    ).length;
    // The step checks the new pictures against their words once the whole import is in (not after its first picture:
    // the check's results would open over the import still running) — after the team's finale, which it would cover.
    if (done > 0 && !reducedMotion()) {
      checkAfterFinale.current = true;
      setFinale(t("live.importFinale", { count: done }));
    } else if (done > 0) onPicturesImported?.();
    const ended = importRef.current;
    window.setTimeout(() => {
      if (importRef.current !== ended) return;
      ended.forEach((item) => URL.revokeObjectURL(item.url));
      setQueue([]);
    }, 1400);
  };

  // The run's log for the workflow column: each round of planning or writing as it starts and ends.
  const [runLog, setRunLog] = useState<RunLogEntry[]>([]);
  const [runStart, setRunStart] = useState<number | null>(null);
  const [writeProgress, setWriteProgress] = useState({ done: 0, total: 0 });
  const logSeq = useRef(0);
  /** A shot-planning run hands over to its prompt writing: the same run, the same log. */
  const runGoesOn = useRef(false);
  const logStart = (text: string) => {
    const id = ++logSeq.current;
    setRunLog((log) => [...log, { id, text, state: "working", at: nowMs() }]);
    return id;
  };
  const logEnd = (id: number, state: "done" | "error", detail?: string) =>
    setRunLog((log) =>
      log.map((e) =>
        e.id === id
          ? { ...e, state, ...(detail ? { detail } : {}), doneAt: nowMs() }
          : e,
      ),
    );
  /** A shot-planning run ended before its last scene: where it stopped and how many are left. */
  const [planNote, setPlanNote] = useState<string | null>(null);
  /** "Stop" was pressed once while planning: the next press stops. */
  const [stopAsked, setStopAsked] = useState(false);
  /** The pack's instructions were put on the clipboard (after an automatic pack). */
  const [guideCopied, setGuideCopied] = useState(false);
  const [copyingAll, setCopyingAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  // Prompts are long English paragraphs — collapsed by default (one card per
  // group, hundreds of groups) so the list stays scannable.
  const [expandedPrompts, setExpandedPrompts] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  // Hand-fixing a prompt (one at a time); a fix may teach the prompt writer a lesson.
  const [editing, setEditing] = useState<{ key: string; draft: string } | null>(
    null,
  );
  const [savingEdit, setSavingEdit] = useState(false);
  const [learningKey, setLearningKey] = useState<string | null>(null);
  const [proposal, setProposal] = useState<LessonProposal | null>(null);
  // "This prompt / image is wrong" → a lesson for every future prompt.
  const [reportKey, setReportKey] = useState<string | null>(null);
  const togglePromptExpanded = (key: string) =>
    setExpandedPrompts((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  // AI provider/model/effort for "Phân shot" and "Tạo prompt" — always
  // user-picked, Claude by default (never a silent OpenAI fallback), limited
  // to whichever keys are actually set in Settings.
  const [aiProvider, setAiProviderRaw] = useState<AnalyzeProvider>("claude");
  const [aiModel, setAiModel] = useState(defaultModelFor("claude"));
  // "Tạo prompt" historically ran at low effort (a short rewrite, not worth
  // more); kept as the shared default so switching providers/effort here
  // never costs more by default than before, only when chosen.
  const [aiEffort, setAiEffort] = useState<AiEffort>("low");
  const [availableAiProviders, setAvailableAiProviders] = useState<
    Record<AnalyzeProvider, boolean>
  >({ openai: true, claude: true });
  const setAiProvider = (next: AnalyzeProvider) => {
    setAiProviderRaw(next);
    setAiModel(defaultModelFor(next));
  };

  // Hand-edited replacement for the generated instructions, shared by every
  // pack (an account setting, not tied to this video) — null until loaded or
  // never customized, in which case the generated text is used as-is.
  const [instructionsOverride, setInstructionsOverride] = useState<
    string | null
  >(null);
  const [instructionsDraft, setInstructionsDraft] = useState<string | null>(
    null,
  );
  const [savingInstructions, setSavingInstructions] = useState(false);
  useEffect(() => {
    let active = true;
    void apiClient.settings.get().then((settings) => {
      if (!active) return;
      if (settings.assetsPackInstructions) {
        setInstructionsOverride(settings.assetsPackInstructions);
      }
      setAvailableAiProviders({
        openai: Boolean(settings.openaiApiKey),
        claude: Boolean(settings.anthropicApiKey),
      });
      // Prefer Claude by default, but fall back to whichever key is actually
      // configured if only one of them is.
      if (!settings.anthropicApiKey && settings.openaiApiKey) {
        setAiProvider("openai");
      } else if (!settings.openaiApiKey && settings.anthropicApiKey) {
        setAiProvider("claude");
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const clampScene = (text: string, fallback: number) => {
    const n = Number.parseInt(text, 10);
    return Number.isFinite(n)
      ? Math.min(Math.max(n, minScene), maxScene)
      : fallback;
  };

  /** Rebuilds the list for a scene range (codes restart at p1, so prompts and imports reset). */
  const applyRange = (next?: { from: number; to: number }) => {
    // Not while prompts are written or shots planned: their results land on the codes of the range they started with.
    if (generating || planning !== null) return;
    const from = clampScene(fromDraft, minScene);
    const to = clampScene(toDraft, maxScene);
    const r = next ?? { from: Math.min(from, to), to: Math.max(from, to) };
    setFromDraft(String(r.from));
    setToDraft(String(r.to));
    setRange(r);
    setGroups(
      withSavedPrompts(
        groupRequiredAssets(scenesIn(r), characterRoster, objectRoster),
        savedPrompts,
      ),
    );
    setOriginals(new Map());
  };

  // The first time it opens, the range starts at the first scene still to make: approved scenes (step 3) and scenes
  // whose shots and pictures are all there are not picked again (`firstSceneToDo`). Not when opened to do a given
  // job (step 3's review pack, scenes to make again), nor once the user chose a range.
  const startChosen = useRef(false);
  const [startFrom, setStartFrom] = useState<number | null>(null);
  useEffect(() => {
    if (!open || startChosen.current || autoReviewPack || autoScenes?.length)
      return;
    startChosen.current = true;
    let active = true;
    apiClient.editPlan
      .approvedScenes(videoId)
      .catch(() => ({ approved: [] as number[] }))
      .then(({ approved }) => {
        if (!active) return;
        const first = firstSceneToDo(
          scenes,
          new Set(selections.map((s) => s.assetId)),
          new Set(approved),
        );
        if (first !== null && first > minScene) setStartFrom(first);
      });
    return () => {
      active = false;
    };
  }, [open]);
  useEffect(() => {
    if (startFrom === null) return;
    setStartFrom(null);
    if (!isWholeRange || generating || planning !== null) return;
    applyRange({
      from: startFrom,
      to: Math.min(maxScene, startFrom + CHUNK_SIZE - 1),
    });
  }, [startFrom]);

  const characterGroups = useMemo(
    () => groups.filter((g) => g.category === "character"),
    [groups],
  );
  const backgroundGroups = useMemo(
    () => groups.filter((g) => g.category === "background"),
    [groups],
  );
  const generatedCount = groups.filter((g) => g.prompt).length;
  const allPromptsReady = groups.length > 0 && generatedCount === groups.length;
  const importedCount = groups.filter((g) => imported.has(g.key)).length;
  // Fall back to the other tab when the chosen one has nothing in this range.
  const activeTab =
    tab === "character" && characterGroups.length === 0
      ? "background"
      : tab === "background" &&
          backgroundGroups.length === 0 &&
          characterGroups.length > 0
        ? "character"
        : tab;

  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(
        () => setCopiedKey((prev) => (prev === key ? null : prev)),
        2000,
      );
    } catch (err) {
      console.error("Failed to copy text: ", err);
    }
  };

  /**
   * "Copy all" for pasting into a chat: the text only (instructions + skill
   * methodology + prompt list). A clipboard write can hold only one item, so
   * it can't carry the reference images alongside it the way the zip does —
   * those still need the download-and-drag-in flow.
   */
  const copyAll = async () => {
    setCopyingAll(true);
    try {
      await copy("__all__", packAsText(packInput()));
    } finally {
      setCopyingAll(false);
    }
  };

  const saveInstructions = async (text: string) => {
    setSavingInstructions(true);
    try {
      await apiClient.settings.set({ assetsPackInstructions: text });
      setInstructionsOverride(text.trim() ? text : null);
      setInstructionsDraft(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSavingInstructions(false);
    }
  };

  /** The roster's look of every character/prop a picture names, as its prompt's head states them. */
  const lockedLooksOf = (g: PromptGroup) =>
    g.entries.map((entry) => ({
      name: entry.name,
      look: plainLook(entry.appearance),
    }));
  /**
   * A prompt to use as it is: written, and with the roster's looks as they are NOW — one written before a look was
   * corrected still describes the old clothes after its head is relocked, so it is written again (`staleLooks`).
   */
  const promptReady = (g: PromptGroup) =>
    Boolean(g.prompt) && staleLooks(g.prompt!, lockedLooksOf(g)).length === 0;

  const characterImageCache = useRef(new Map<string, string>());
  const characterImagesFor = async (
    entries: (RecurringCharacter | RecurringObject)[],
  ): Promise<{ name: string; image: string }[]> => {
    const withPhoto = entries.filter(
      (
        c,
      ): c is (RecurringCharacter | RecurringObject) & {
        appearanceImageFileId: string;
      } => Boolean(c.appearanceImageFileId),
    );
    const images = await Promise.all(
      withPhoto.map(async (c) => {
        const fileId = c.appearanceImageFileId;
        const cached = characterImageCache.current.get(fileId);
        if (cached) return cached;
        const dataUrl = await fetch(apiClient.documents.fileUrl(fileId))
          .then((res) => res.blob())
          .then(blobToDataUrl);
        characterImageCache.current.set(fileId, dataUrl);
        return dataUrl;
      }),
    );
    return withPhoto.map((c, i) => ({ name: c.name, image: images[i]! }));
  };

  /**
   * For a background: the cutouts and sprites laid onto it in the shot(s) it serves — the prompt writer is told
   * not to draw them in (a clean over-the-shoulder background once came with the hand and phone painted in).
   */
  const overlaysOf = (g: PromptGroup): string[] | undefined => {
    if (g.layer !== "scene") return undefined;
    const list = new Set<string>();
    for (const slot of g.slots) {
      const scene = scenes.find((s) => s.index === slot.sceneIndex);
      const shot = scene?.requiredAssets[slot.assetIndex]?.shot;
      if (!scene || shot === undefined) continue;
      for (const a of scene.requiredAssets) {
        if (
          a.shot === shot &&
          a.layer === "cutout" &&
          needsImage(a) &&
          !isEditorText(a) &&
          // A face sheet is not laid onto anything.
          !a.faceOf &&
          // An ambient sprite is laid over its own drawn thing (measured on the background), so the background draws it.
          !isAmbient(a)
        )
          // With where it sits, so the background describes that very area as an empty surface.
          list.add(
            `${a.description.slice(0, 160)}${a.box ? ` — vùng trên khung: ${areaOf(a.box)}` : ""}`,
          );
      }
    }
    return list.size ? [...list] : undefined;
  };

  /**
   * For a cutout/sprite: the background of its shot (the picture it is laid onto), the area of that frame it covers and
   * the code of that background in this list — so it is drawn to fit that background, not by itself.
   */
  const backdropOf = (
    g: PromptGroup,
  ): { backdrop?: string; area?: string; key?: string } => {
    if (g.layer !== "cutout") return {};
    const slot = g.slots[0];
    const scene = slot && scenes.find((s) => s.index === slot.sceneIndex);
    const own =
      scene && slot ? scene.requiredAssets[slot.assetIndex] : undefined;
    if (!scene || !own || own.shot === undefined || own.faceOf) return {};
    const bg =
      (own.ambientOf &&
        scene.requiredAssets.find((a) => a.id === own.ambientOf)) ||
      scene.requiredAssets.find(
        (a) => a.shot === own.shot && a.layer === "scene" && needsImage(a),
      );
    if (!bg) return {};
    const key = groups.find((x) =>
      x.slots.some((sl) => sl.assetId === bg.id),
    )?.key;
    return {
      backdrop: `${bg.description.slice(0, 700)}${bg.placement ? ` | Vị trí & góc: ${bg.placement}` : ""}`,
      ...(own.box ? { area: areaOf(own.box) } : {}),
      ...(key ? { key } : {}),
    };
  };

  /** A picture of a shot that has a scene thumbnail: the thumbnail's code (the picture is drawn to match it). */
  const thumbnailKeyOf = (g: PromptGroup): string | undefined => {
    if (g.thumbnail) return undefined;
    for (const slot of g.slots) {
      const scene = scenes.find((s) => s.index === slot.sceneIndex);
      const own = scene?.requiredAssets[slot.assetIndex];
      const shot = scene && shotOf(scene, own?.shot);
      if (!scene || !shot || own?.faceOf || !needsThumbnail(scene, shot)) continue;
      const id = shotThumbnailId(scene, shot);
      const key = groups.find(
        (x) => x.thumbnail && x.slots.some((sl) => sl.assetId === id),
      )?.key;
      if (key) return key;
    }
    return undefined;
  };

  /** Each set's reference picture (the one that shows the set) and where it comes in the making order. */
  const { setReference, orderOf } = useMemo(() => {
    const pictures = picturesInOrder(scenes);
    const order = new Map(pictures.map((p, i) => [p.asset.id, i]));
    const reference = new Map<string, RequiredAsset>();
    for (const set of new Set(pictures.flatMap((p) => p.asset.sets ?? []))) {
      const members = pictures.filter((p) => p.asset.sets?.includes(set));
      if (members.length === 0) continue;
      const best = pickSetReference(members, (p) => ({
        layer: p.asset.layer,
        shotSize: p.shotSize,
        description: p.asset.description,
        primary: p.asset.sets?.[0] === set,
      }));
      reference.set(set, best.asset);
    }
    return { setReference: reference, orderOf: order };
  }, [scenes]);
  /** The sets a picture shows that a picture made BEFORE it already drew: it's another angle of those. */
  const laterSetsOf = (g: PromptGroup): string[] =>
    g.sets.filter((set) => {
      const reference = setReference.get(set);
      if (!reference) return false;
      const mine = Math.min(
        ...g.slots.map((slot) => orderOf.get(slot.assetId) ?? Infinity),
      );
      return mine > (orderOf.get(reference.id) ?? Infinity);
    });

  // Set by "Stop": the batch finishes the request in flight, then stops.
  const stopRef = useRef(false);

  /**
   * Writes the missing prompts a few at a time, so the progress bar moves and
   * "Stop" works; each one is saved to the DB server-side as it's written.
   */
  /**
   * `rewrite`: every item in the range, not just the missing ones — e.g. after
   * the prompt-writing rules changed. Layers the AI picked are re-decided;
   * ones picked by hand are kept.
   */
  const generateAll = async ({
    rewrite = false,
    only,
    list = groups,
  }: {
    rewrite?: boolean;
    only?: string[];
    list?: PromptGroup[];
  } = {}): Promise<Map<string, { prompt: string; layer: ImageLayer }>> => {
    /** Everything written by this call (so a caller can use it before the state updates). */
    const writtenAll = new Map<string, { prompt: string; layer: ImageLayer }>();
    const pending = only
      ? list.filter((g) => only.includes(g.key))
      : rewrite
        ? list
        : list.filter((g) => !promptReady(g));
    if (pending.length === 0) return writtenAll;
    setGenerating(true);
    setFinale(null);
    setError(null);
    stopRef.current = false;
    let failed = false;
    if (!runGoesOn.current) {
      setRunLog([]);
      setRunStart(nowMs());
    }
    runGoesOn.current = false;
    setWriteProgress({ done: 0, total: pending.length });
    const batches: PromptGroup[][] = [];
    for (let i = 0; i < pending.length; i += PROMPTS_PER_REQUEST)
      batches.push(pending.slice(i, i + PROMPTS_PER_REQUEST));
    /** The pictures being written right now (the list shows them lit), across the requests in flight. */
    const writing = new Set<string>();
    // A layer of a shot whose thumbnail is picked is written to what the thumbnail shows of it. Read once, before
    // the requests start, so they don't each read the same unread thumbnail.
    let sheets: Readonly<Record<string, string>> = orderSheets;
    const writeBatch = async (batch: PromptGroup[]) => {
      let round = 0;
      try {
        // The writers go to these pictures (the list shows their tab).
        for (const g of batch) writing.add(g.key);
        setWritingKeys([...writing]);
        setTab(batch[0]!.category);
        round = logStart(
          t("live.logWriting", { keys: batch.map((g) => g.key).join(", ") }),
        );
        const items = await Promise.all(
          batch.map(async (g) => ({
            key: g.key,
            description: g.description,
            sceneContext: g.sceneContext,
            scenes: [...new Set(g.slots.map((s) => s.sceneIndex))],
            characterImages: await characterImagesFor(g.entries),
            layer: g.layerChosen ? g.layer : undefined,
            ...(g.thumbnail ? { thumbnail: true } : {}),
            placement: g.placement,
            shot: g.shot ? describeShotForAi(g.shot, g.shotTotal) : undefined,
            overlays: overlaysOf(g),
            ...(() => {
              const { backdrop, area } = backdropOf(g);
              return {
                ...(backdrop ? { backdrop } : {}),
                ...(area ? { area } : {}),
              };
            })(),
            sets: laterSetsOf(g),
            // The fixed look of each character/prop named here, verbatim: the server puts it at the head of the prompt.
            lockedCharacters: g.entries.map((entry) => ({
              name: entry.name,
              look: plainLook(entry.appearance),
            })),
            // What the review saw wrong in its last picture: the new prompt fixes it.
            ...(fixNotesByKey.has(g.key)
              ? { fixNotes: fixNotesByKey.get(g.key)!.problems }
              : {}),
            ...(orderSheetOf(g, sheets)
              ? { orderSheet: orderSheetOf(g, sheets) }
              : {}),
          })),
        );
        const { results } = await apiClient.assets.imagePrompts({
          provider: aiProvider,
          model: aiModel,
          effort: aiEffort,
          items,
          videoId,
          frameRatio,
          // The skill's own style paragraph: opens every prompt of the video the same way.
          styleAnchor: styleAnchorOf(graphicsSkill?.graphicsStyle),
        });
        const byKey = new Map(
          results.map((r) => [r.key, { prompt: r.prompt, layer: r.layer }]),
        );
        for (const [key, written] of byKey) writtenAll.set(key, written);
        logEnd(round, "done", t("live.logWritten", { count: byKey.size }));
        setWriteProgress((p) => ({ ...p, done: p.done + batch.length }));
        setGroups((prev) =>
          prev.map((g) => {
            const written = byKey.get(g.key);
            return written
              ? {
                  ...g,
                  prompt: written.prompt,
                  promptUpdatedAt: new Date().toISOString(),
                  layer: written.layer,
                }
              : g;
          }),
        );
        setSavedPrompts((prev) => {
          const next = new Map(prev);
          for (const g of batch) {
            const written = byKey.get(g.key);
            if (written) next.set(promptKeyOf(g.description), written);
          }
          return next;
        });
      } catch (err) {
        if (round) logEnd(round, "error");
        throw err;
      } finally {
        for (const g of batch) writing.delete(g.key);
        setWritingKeys([...writing]);
      }
    };
    /** One request failing stops the others from taking new batches; the ones in flight finish (they save as they go). */
    const run: { halted: boolean; hasError: boolean; error: unknown } = {
      halted: false,
      hasError: false,
      error: undefined,
    };
    let nextBatch = 0;
    const worker = async () => {
      while (!stopRef.current && !run.halted && nextBatch < batches.length) {
        const batch = batches[nextBatch++]!;
        try {
          await writeBatch(batch);
        } catch (err) {
          run.halted = true;
          if (!run.hasError) {
            run.hasError = true;
            run.error = err;
          }
        }
      }
    };
    try {
      if (pending.some((g) => !g.thumbnail && thumbnailKeyOf(g)))
        sheets = await readOrderSheets();
      await Promise.all(
        Array.from(
          { length: Math.min(PROMPT_REQUESTS_PARALLEL, batches.length) },
          worker,
        ),
      );
      if (run.hasError) throw run.error;
    } catch (err) {
      failed = true;
      setError(errorMessage(err));
      // A request cut short still saved what it wrote before failing — show those.
      await loadSavedPrompts().catch(() => {});
    } finally {
      setGenerating(false);
      setWritingKeys([]);
    }
    if (!failed && !stopRef.current && writtenAll.size > 0 && !reducedMotion())
      setFinale(t("live.finale"));
    return writtenAll;
  };

  /**
   * Plans the shots and pictures of the range's scenes that have none — a few scenes per call, so progress
   * shows and "Stop" works (each call saves into the version) — then writes the prompts of the whole range.
   */
  const planThenGenerate = async ({
    fresh = false,
  }: { fresh?: boolean } = {}) => {
    const indices = (fresh ? scenesIn(range) : unplanned).map((s) => s.index);
    if (indices.length === 0) return void generateAll();
    setError(null);
    setPlanNote(null);
    stopRef.current = false;
    setStopAsked(false);
    // Set inside the chunks' calls (a closure), so the type is widened by hand.
    let latest = null as ScriptAnalysisRecord | null;
    /** Scenes planned so far in this run. */
    let planned = 0;
    setPlanIndices(indices);
    setPlanDone(0);
    setFinale(null);
    setRunLog([]);
    setRunStart(nowMs());
    // Chunks of even size, at most PLAN_SHOTS_SCENES each (5 scenes: 3 + 2, not 4 + 1 — the last one alone made a
    // second wait as long as the first, 30/11/2026).
    const count = Math.ceil(indices.length / PLAN_SHOTS_SCENES);
    const size = Math.ceil(indices.length / Math.max(1, count));
    const chunks: number[][] = [];
    for (let i = 0; i < indices.length; i += size)
      chunks.push(indices.slice(i, i + size));
    // The plan of shared pictures is made first, on its own, when a run needs it (a fresh run, or none yet).
    const sharedFirst = fresh || !hasSharedPlan;
    /** Plans one chunk (the shared pictures are made by then). */
    const planChunk = async (chunk: number[]) => {
      setPlanning({
        done: planned,
        total: indices.length,
        from: chunk[0]!,
        to: chunk.at(-1)!,
      });
      const round = logStart(
        t("live.logPlanning", { from: chunk[0]!, to: chunk.at(-1)! }),
      );
      try {
        const res = await apiClient.script.planShots({
          videoId,
          versionId,
          fromScene: chunk[0]!,
          toScene: chunk.at(-1)!,
          ...(fresh ? { fresh: true } : {}),
          characterStyle,
        });
        // The call that ends last holds every chunk written so far (each one writes into the version as it is then).
        latest = res.version;
        planned += chunk.length;
        const mine = res.version.scenes.filter((x) => chunk.includes(x.index));
        logEnd(
          round,
          "done",
          t("live.logPlanned", {
            shots: mine.reduce((sum, x) => sum + (x.shots?.length ?? 0), 0),
            pictures: mine.reduce((sum, x) => sum + x.requiredAssets.length, 0),
          }),
        );
        setPlanDone(planned);
        onScenesChanged(res.version);
      } catch (err) {
        logEnd(round, "error");
        throw err;
      }
    };
    try {
      // The shared pictures first (the whole breakdown read once, then the setting details — 1/12/2026: made inside the
      // first chunk, they kept every other chunk waiting for that chunk's shots too), then every chunk
      // PLAN_SHOTS_PARALLEL at a time (30/11/2026: one chunk after another took an hour through the AI queue, where
      // several workers answer at once). Each call writes only its own scenes, so they don't undo each other.
      let next = 0;
      if (sharedFirst && chunks.length > 0 && !stopRef.current) {
        const round = logStart(t("live.logShared"));
        try {
          await apiClient.script.planShared({
            videoId,
            versionId,
            ...(fresh ? { rebuild: true } : {}),
          });
          logEnd(round, "done");
        } catch (err) {
          logEnd(round, "error");
          throw err;
        }
      }
      const worker = async () => {
        while (!stopRef.current && next < chunks.length) {
          const chunk = chunks[next++]!;
          await planChunk(chunk);
        }
      };
      await Promise.all(
        Array.from(
          { length: Math.min(PLAN_SHOTS_PARALLEL, chunks.length - next) },
          () =>
            worker().catch((err: unknown) => {
              // One chunk failed: the others stop taking new chunks, and the error shows.
              stopRef.current = true;
              throw err;
            }),
        ),
      );
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPlanning(null);
      setStopAsked(false);
    }
    // The last scenes planned fly to the count before the board goes.
    if (planned > 0 && !reducedMotion())
      await new Promise((resolve) => setTimeout(resolve, 900));
    setPlanIndices(null);
    // Ended before the last scene (stopped, or an error): say where, so a run cut short is never taken for a whole one.
    if (planned < indices.length)
      setPlanNote(
        t("planStoppedAt", {
          last: planned > 0 ? indices[planned - 1]! : indices[0]! - 1,
          left: indices.length - planned,
        }),
      );
    if (!latest || stopRef.current) return;
    runGoesOn.current = true;
    onImported();
    onPlanned?.(latest);
    // The prompts are written once the new scenes have been handed down (this call still sees the old ones: their
    // pictures' backgrounds, boxes and overlays would be another picture's).
    setRedoWrite({
      scenes: latest.scenes
        .filter((s) => s.index >= range.from && s.index <= range.to)
        .map((s) => s.index),
      latest: latest.scenes,
      pack: false,
      closeTab: false,
    });
  };

  /**
   * Saves a prompt fixed by hand, then asks the AI (in the background) whether
   * the fix holds a general rule for the prompt writer — proposed, not saved,
   * until the user agrees.
   */
  const saveEdit = async () => {
    if (!editing) return;
    const group = groups.find((g) => g.key === editing.key);
    const edited = editing.draft.trim();
    if (!group || !edited) return;
    const before = group.prompt ?? "";
    if (edited === before.trim()) {
      setEditing(null);
      return;
    }
    setSavingEdit(true);
    setError(null);
    try {
      await apiClient.assets.saveImagePrompt({
        videoId,
        description: group.description,
        prompt: edited,
        frameRatio,
        layer: group.layer,
      });
      const updatedAt = new Date().toISOString();
      setGroups((prev) =>
        prev.map((g) =>
          g.key === group.key
            ? { ...g, prompt: edited, promptUpdatedAt: updatedAt }
            : g,
        ),
      );
      setSavedPrompts((prev) =>
        new Map(prev).set(promptKeyOf(group.description), {
          prompt: edited,
          layer: group.layer,
          updatedAt,
        }),
      );
      setEditing(null);
    } catch (err) {
      setError(errorMessage(err));
      return;
    } finally {
      setSavingEdit(false);
    }
    if (!before.trim()) return;
    setLearningKey(group.key);
    try {
      const result = await apiClient.training.learnPromptLesson({
        provider: aiProvider,
        model: aiModel,
        effort: aiEffort,
        description: group.description,
        sceneContext: group.sceneContext,
        prompt: before,
        editedPrompt: edited,
        apply: false,
      });
      if (result.changed) {
        setProposal({
          result,
          source: {
            kind: "edit",
            description: group.description,
            prompt: before,
            editedPrompt: edited,
          },
        });
      }
    } catch {
      // Learning is a bonus: the fix itself is saved either way.
    } finally {
      setLearningKey(null);
    }
  };
  const reportGroup = reportKey
    ? groups.find((g) => g.key === reportKey)
    : undefined;

  /** Picks whole frame / cutout by hand; a prompt written for the other one is dropped to be rewritten. */
  const chooseLayer = (key: string, layer: ImageLayer) =>
    setGroups((prev) =>
      prev.map((g) =>
        g.key === key
          ? {
              ...g,
              layer,
              layerChosen: true,
              prompt: g.layer === layer ? g.prompt : undefined,
            }
          : g,
      ),
    );

  const sceneNumbers = (group: PromptGroup) => [
    ...new Set(group.slots.map((s) => s.sceneIndex)),
  ];
  const sceneLabel = (group: PromptGroup) =>
    group.slots
      .map((s) => tAssets("scene", { index: s.sceneIndex }))
      .join(", ");
  /** "Cảnh 1, 5, 9" — one word, then the numbers (same scene listed once). */
  const sceneList = (group: PromptGroup) =>
    t("scenesList", { list: sceneNumbers(group).join(", ") });

  // ---------- the pack for ChatGPT ----------

  // Code order (p1, p2… = scene order) everywhere ChatGPT or "assign in order"
  // is involved — the tabs only split the list for reading.
  const orderedGroups = groups;
  // The pack holds only the images still missing or to redo — ones already
  // made stay in use when the script, shots or prompts change; codes stay the
  // same (p7 is p7 whatever else is in the pack), so "assign in order" still
  // lines up (it fills the codes still missing or to redo).
  const packGroups = orderedGroups.filter(
    (group) => !imported.has(group.key) || redo.has(group.key),
  );
  const packReady = packGroups.length > 0 && packGroups.every(promptReady);
  const packInput = (
    characterImages: PackInput["characterImages"] = [],
    setImages: PackInput["setImages"] = [],
    list: PromptGroup[] = packGroups,
    thumbnailImages: PackInput["thumbnailImages"] = [],
    sheets: Readonly<Record<string, string>> = orderSheets,
    bodyImages: PackInput["bodyImages"] = [],
  ): PackInput => ({
    // Up to the video's last scene (a range typed as 1–100 holds the same scenes as 1–11, and the codes count the same).
    range: {
      from: Math.max(range.from, minScene),
      to: Math.min(range.to, maxScene),
    },
    frameRatio,
    groups: list.map((group) => ({
      key: group.key,
      description: group.description,
      sceneContext: group.sceneContext,
      scenes: sceneNumbers(group),
      prompt: group.prompt,
      characters: group.entries.map((entry) => entry.name),
      looks: group.entries.map((entry) => ({
        name: entry.name,
        look: plainLook(entry.appearance),
      })),
      layer: group.layer,
      placement: group.placement,
      shot: group.shot,
      shotTotal: group.shotTotal,
      sets: group.sets,
      backdropKey: backdropOf(group).key,
      ...(group.thumbnail ? { thumbnail: true } : {}),
      ...(thumbnailKeyOf(group) ? { thumbnailKey: thumbnailKeyOf(group) } : {}),
      ...(bodyKeys.has(group.key) ? { faceOfKey: bodyKeys.get(group.key) } : {}),
      ...(orderSheetOf(group, sheets)
        ? { orderSheet: orderSheetOf(group, sheets) }
        : {}),
    })),
    skill: graphicsSkill,
    styleImages: referenceImages,
    characterImages,
    setImages,
    instructionsOverride: instructionsOverride ?? undefined,
    styleAnchor: styleAnchorOf(graphicsSkill?.graphicsStyle),
    ...(thumbnailImages.length ? { thumbnailImages } : {}),
    ...(bodyImages.length ? { bodyImages } : {}),
  });

  /** Bodies made before this pack whose face sheet is in it: attached as `anh-than-<code>`. */
  const bodyPicks = (
    list: PromptGroup[] = packGroups,
  ): { key: string; url: string }[] => {
    const inPack = new Set(list.map((g) => g.key));
    const keys = [
      ...new Set(
        list
          .map((g) => bodyKeys.get(g.key))
          .filter((k): k is string => Boolean(k)),
      ),
    ].filter((key) => !inPack.has(key));
    return keys.flatMap((key) => {
      const url = imported.get(key);
      return url ? [{ key, url }] : [];
    });
  };
  const bodyImagesFor = async (
    list: PromptGroup[] = packGroups,
  ): Promise<NonNullable<PackInput["bodyImages"]>> =>
    Promise.all(
      bodyPicks(list).map(async ({ key, url }) => ({
        key,
        dataUrl: await fetch(url)
          .then((res) => res.blob())
          .then(blobToDataUrl),
      })),
    );

  /**
   * Scene thumbnails made before this pack whose shots' pictures are in it: attached as `anh-mau-<code>`, so those
   * pictures are drawn to match the very thumbnail (a pack of pictures to make again holds no thumbnail of its own).
   */
  const thumbnailPicks = (
    list: PromptGroup[] = packGroups,
  ): { key: string; url: string }[] => {
    const inPack = new Set(list.map((g) => g.key));
    const keys = [
      ...new Set(
        list.map(thumbnailKeyOf).filter((k): k is string => Boolean(k)),
      ),
    ].filter((key) => !inPack.has(key));
    return keys.flatMap((key) => {
      const url = imported.get(key);
      return url ? [{ key, url }] : [];
    });
  };
  const thumbnailImagesFor = async (
    list: PromptGroup[] = packGroups,
  ): Promise<NonNullable<PackInput["thumbnailImages"]>> =>
    Promise.all(
      thumbnailPicks(list).map(async ({ key, url }) => ({
        key,
        dataUrl: await fetch(url)
          .then((res) => res.blob())
          .then(blobToDataUrl),
      })),
    );

  /**
   * The sets this pack draws again whose reference was already made (an imported picture outside the pack,
   * a whole frame first): attached as `bo-*` so ChatGPT copies the very set instead of redesigning it.
   */
  const setReferencePicks = (
    list: PromptGroup[] = packGroups,
  ): { name: string; url: string }[] => {
    const inPack = new Set(
      list.flatMap((g) => g.slots.map((slot) => slot.assetId)),
    );
    const sets = [...new Set(list.flatMap((g) => g.sets))];
    const pictures = picturesInOrder(scenes);
    return sets.flatMap((set) => {
      const made = pictures.filter(
        ({ asset }) =>
          asset.sets?.includes(set) &&
          !inPack.has(asset.id) &&
          pickedBySlot.has(asset.id),
      );
      const best = made.find(({ asset }) => asset.layer === "scene") ?? made[0];
      const candidate = best && pickedBySlot.get(best.asset.id)?.candidate;
      return candidate
        ? [{ name: set, url: candidate.previewUrl ?? candidate.url }]
        : [];
    });
  };
  const setImagesFor = async (
    list: PromptGroup[] = packGroups,
  ): Promise<NonNullable<PackInput["setImages"]>> =>
    Promise.all(
      setReferencePicks(list).map(async ({ name, url }) => ({
        name,
        dataUrl: await fetch(url)
          .then((res) => res.blob())
          .then(blobToDataUrl),
      })),
    );

  // Every roster character/object named in the pack, once.
  const entriesOf = (list: PromptGroup[]) => [
    ...new Map(
      list.flatMap((g) => g.entries).map((entry) => [entry.name, entry]),
    ).values(),
  ];
  const rangeEntries = entriesOf(packGroups);
  // For listing the pack's files before the photos are fetched (names only).
  const characterPhotoPlaceholders = rangeEntries
    .filter((entry) => entry.appearanceImageFileId)
    .map((entry) => ({ name: entry.name, dataUrl: "data:image/png;base64," }));

  /** Downloads the ChatGPT pack: of the images missing or to redo, or only of `list`. */
  const downloadPack = async (
    list: PromptGroup[] = packGroups,
    {
      copyGuide = false,
      closeTabWhenDone = false,
    }: { copyGuide?: boolean; closeTabWhenDone?: boolean } = {},
  ) => {
    let copying: Promise<boolean> | null = null;
    setPacking(true);
    setError(null);
    setGuideCopied(false);
    try {
      const characterImages = (await characterImagesFor(entriesOf(list))).map(
        (c) => ({
          name: c.name,
          dataUrl: c.image,
        }),
      );
      const input = packInput(
        characterImages,
        await setImagesFor(list),
        list,
        await thumbnailImagesFor(list),
        // Every picture of a shot whose thumbnail is picked gets its order sheet (the thumbnails not read yet are read now).
        list.some((g) => !g.thumbnail && thumbnailKeyOf(g))
          ? await readOrderSheets()
          : orderSheets,
        await bodyImagesFor(list),
      );
      const url = URL.createObjectURL(await buildPackZip(input));
      const a = document.createElement("a");
      a.href = url;
      a.download = packFileName(input);
      a.click();
      URL.revokeObjectURL(url);
      if (copyGuide) copying = copyGuideText(instructionsMarkdown(input));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPacking(false);
    }
    // Made in a tab the box of problems opened: once the zip is saved and the guide copied, this tab closes and the
    // user is back where they were (a moment's wait lets the download start first).
    if (closeTabWhenDone && copying && (await copying) && window.opener)
      setTimeout(() => window.close(), 1500);
  };

  /**
   * Puts the pack's instructions (the same text as `huong-dan.md`) on the clipboard, ready to paste into ChatGPT. A
   * browser refuses while its tab isn't the one in front (the pack is made in a tab opened from the box of problems):
   * then it waits for the user to come back to this tab and tries again once.
   */
  const copyGuideText = (text: string): Promise<boolean> => {
    const write = async () => {
      await navigator.clipboard.writeText(text);
      setGuideCopied(true);
      return true;
    };
    return write().catch(
      () =>
        new Promise<boolean>((resolve) =>
          window.addEventListener(
            "focus",
            () =>
              void write()
                .then(resolve)
                .catch((err) => {
                  console.error("Failed to copy guide: ", err);
                  resolve(false);
                }),
            { once: true },
          ),
        ),
    );
  };

  /**
   * The pictures the review of the built video sent back: their prompts written again with what was wrong (those not
   * written for it yet), then a pack of just them downloaded — one click (or on its own when step 3 sent the user here).
   */
  const rewriteAndDownloadReview = async () => {
    const written = await generateAll({ only: reviewToRewrite });
    const list = groups
      .filter((g) => fixNotesByKey.has(g.key))
      .map((g) => {
        const fresh = written.get(g.key);
        return fresh ? { ...g, prompt: fresh.prompt, layer: fresh.layer } : g;
      });
    // A prompt still missing (stopped, failed): the error says why; no half pack.
    if (list.length > 0 && list.every(promptReady))
      await downloadPack(list, { copyGuide: true });
  };

  // Sent here by step 3's "rewrite & download": once the notes and saved prompts are read, the list covers every
  // picture sent back (whole video when one is outside the range), then the prompts are written and the pack saved.
  const autoReviewStarted = useRef(false);
  useEffect(() => {
    if (
      !open ||
      !autoReviewPack ||
      !notesLoaded ||
      !promptsLoaded ||
      autoReviewStarted.current
    )
      return;
    if (
      reviewNotes.some(
        (n) => n.sceneIndex < range.from || n.sceneIndex > range.to,
      )
    ) {
      applyRange({ from: minScene, to: maxScene });
      return;
    }
    autoReviewStarted.current = true;
    onAutoReviewStarted?.();
    if (fixNotesByKey.size > 0) void rewriteAndDownloadReview();
    // Runs when what it waits for arrives; the functions it calls are this render's.
  }, [
    open,
    autoReviewPack,
    notesLoaded,
    promptsLoaded,
    reviewNotes,
    range,
    fixNotesByKey,
  ]);

  // Sent here by the box of problems ("Làm lại ảnh cảnh 6"): the scenes are planned again from scratch (one call per
  // run of neighbouring scenes), then — once the new scenes have arrived, so every closure below sees them — the
  // prompts of their pictures that have none are written and the pack of the ones still to make is saved.
  const autoScenesStarted = useRef(false);
  const [redoWrite, setRedoWrite] = useState<{
    scenes: number[];
    latest: ScriptScene[];
    /** Save the pack of the pictures still to make, once the prompts are written. */
    pack: boolean;
    /** And close this tab when it is saved (a tab opened from the box of problems, when nothing failed). */
    closeTab: boolean;
  } | null>(null);
  const autoScenesKey = (autoScenes ?? []).join(",");
  useEffect(() => {
    // The request is cleared once started: a later one (the dialog stays mounted) starts afresh.
    if (!autoScenes?.length) {
      autoScenesStarted.current = false;
      return;
    }
    if (!open || !promptsLoaded || autoScenesStarted.current) return;
    autoScenesStarted.current = true;
    onAutoScenesStarted?.();
    const wanted = [...new Set(autoScenes)]
      .filter((n) => sceneIndices.includes(n))
      .sort((a, b) => a - b);
    if (wanted.length === 0) return;
    applyRange({ from: wanted[0]!, to: wanted.at(-1)! });
    // Pictures only missing (nothing to plan again): straight to writing the missing prompts and saving the pack.
    if (!autoReplan) {
      setRedoWrite({
        scenes: wanted,
        latest: scenes,
        pack: true,
        closeTab: true,
      });
      return;
    }
    void (async () => {
      setError(null);
      stopRef.current = false;
      const runs: number[][] = [];
      for (const n of wanted) {
        const last = runs.at(-1);
        if (last && n === last.at(-1)! + 1) last.push(n);
        else runs.push([n]);
      }
      let latest: ScriptAnalysisRecord | null = null;
      let done = 0;
      let failed = false;
      try {
        for (const run of runs) {
          for (
            let i = 0;
            i < run.length && !stopRef.current;
            i += PLAN_SHOTS_SCENES
          ) {
            const chunk = run.slice(i, i + PLAN_SHOTS_SCENES);
            setPlanning({
              done,
              total: wanted.length,
              from: chunk[0]!,
              to: chunk.at(-1)!,
            });
            const res = await apiClient.script.planShots({
              videoId,
              versionId,
              fromScene: chunk[0]!,
              toScene: chunk.at(-1)!,
              fresh: true,
              // Asked from the box of problems: Sonnet is enough to plan a scene again.
              lightModel: true,
            });
            latest = res.version;
            onScenesChanged(res.version);
            done += chunk.length;
          }
        }
      } catch (err) {
        failed = true;
        setError(errorMessage(err));
      } finally {
        setPlanning(null);
      }
      if (!latest || stopRef.current) return;
      onImported();
      onPlanned?.(latest);
      // A scene that failed to plan keeps its old pictures: the pack is still saved, but the tab stays open with the
      // error shown (V4 review 24/11/2026: an auto-closing tab hid a failed plan).
      setRedoWrite({
        scenes: wanted,
        latest: latest.scenes,
        pack: true,
        closeTab: !failed,
      });
    })();
    // Starts once, when what it waits for has arrived.
  }, [open, autoScenesKey, promptsLoaded]);
  useEffect(() => {
    if (!redoWrite || scenes !== redoWrite.latest) return;
    const { scenes: wanted, pack, closeTab } = redoWrite;
    setRedoWrite(null);
    const mine = groups.filter((g) =>
      g.slots.some((s) => wanted.includes(s.sceneIndex)),
    );
    void (async () => {
      const written = await generateAll({
        only: mine.filter((g) => !promptReady(g)).map((g) => g.key),
        list: groups,
      });
      if (!pack) return;
      const list = mine
        .filter((g) => !imported.has(g.key))
        .map((g) => {
          const fresh = written.get(g.key);
          return fresh ? { ...g, prompt: fresh.prompt, layer: fresh.layer } : g;
        });
      // A prompt still missing (stopped, failed): the error says why; no half pack.
      if (list.length > 0 && list.every(promptReady))
        await downloadPack(list, {
          copyGuide: true,
          closeTabWhenDone: closeTab,
        });
    })();
    // Runs when the planned scenes have been handed down; the functions it calls are this render's.
  }, [redoWrite, scenes, groups]);

  // ---------- bringing the images back ----------

  const [restoreOpen, setRestoreOpen] = useState(false);
  /** The imports that can still be rolled back (what each replaced is kept), newest first. */
  const [batches, setBatches] = useState<SelectionBatch[]>([]);
  const loadBatches = () =>
    apiClient.assets
      .selectionBatches(videoId)
      .then(setBatches)
      .catch(() => undefined);
  useEffect(() => {
    void loadBatches();
    // Once per video (the dialog is remounted per frame).
  }, [videoId]);
  const rollbackBatch = async (batchId: string) => {
    const res = await apiClient.assets.rollbackSelectionBatch(videoId, batchId);
    setBatches(res.batches);
    onImported();
  };
  /**
   * A pack names the scenes it was made for ("canh-6-10") and its codes (p1, p2…) count within them: matched against
   * THOSE scenes' pictures, whatever range the dialog is on — nothing to set first. The scene of each picture's
   * "canh-N" folder is checked against the code's, so a code that moved since the pack was made is never mis-set.
   */
  const packTargetsFor = (r: { from: number; to: number }) => {
    // As the dialog has its own: the layer the saved prompt was written for, and pictures waiting to be made again
    // (sent back by the review) are not "already there".
    const list = withSavedPrompts(
      groupRequiredAssets(scenesIn(r), characterRoster, objectRoster),
      savedPrompts,
    );
    if (list.length === 0) return null;
    const toRedo = new Set(
      groups
        .filter((g) => redo.has(g.key))
        .map((g) => promptKeyOf(g.description)),
    );
    const done = new Set(
      list
        .filter(
          (g) =>
            g.slots.length > 0 &&
            g.slots.every((s) => pickedBySlot.has(s.assetId)) &&
            !toRedo.has(promptKeyOf(g.description)),
        )
        .map((g) => g.key),
    );
    return {
      targets: list.map((g) => ({
        key: g.key,
        label: `${g.key} · ${sceneList(g)}`,
        layer: g.layer,
        description: g.description,
      })),
      imported: done as ReadonlySet<string>,
      onAssign: (key: string, file: File, batchId?: string) =>
        assignImage(key, file, { list, ...(batchId ? { batchId } : {}) }),
      sceneOf: (key: string) => {
        const g = list.find((x) => x.key === key);
        return g ? Math.min(...g.slots.map((s) => s.sceneIndex)) : undefined;
      },
    };
  };

  /** Sets a picture — during an import, carried into its box at the same time (the work does not wait for it). */
  const assignImage = async (
    key: string,
    file: File,
    options: Parameters<typeof assignImageNow>[2] = {},
  ) => {
    const item = importActive.current
      ? importRef.current.find((x) => x.key === key && x.state === "waiting")
      : undefined;
    if (!item) return assignImageNow(key, file, options);
    markImport(key, "working");
    const group = (options.list ?? groups).find((g) => g.key === key);
    if (group && !options.list) setTab(group.category);
    try {
      await Promise.all([
        assignImageNow(key, file, options),
        carryInto(key, item.url),
      ]);
      markImport(key, "done");
    } catch (err) {
      markImport(key, "error");
      throw err;
    }
  };

  /** The Importer's move: the list shows the box, then the picture flies from the queue into it. */
  const carryInto = async (key: string, url: string) => {
    if (reducedMotion()) return;
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
    const layer = flights.current;
    const root = layer?.parentElement;
    if (!layer || !root) return;
    const box = root.querySelector(`[data-cover="${key}"]`);
    const scroller = box?.closest("[data-scroll]");
    if (box && scroller) {
      const delta =
        box.getBoundingClientRect().top -
        scroller.getBoundingClientRect().top -
        scroller.clientHeight * 0.35;
      if (Math.abs(delta) > 8) {
        scroller.scrollBy({ top: delta, behavior: "smooth" });
        await new Promise((resolve) => setTimeout(resolve, 380));
      }
    }
    await carry(
      layer,
      root.querySelector(`[data-import-thumb="${key}"]`),
      box ?? root.querySelector("[data-live=import-tray]"),
      url,
      key,
    );
  };

  const assignImageNow = async (
    key: string,
    file: File,
    options: {
      trim?: boolean;
      /** An import's batch: what it replaces is kept so the batch can be rolled back. */
      batchId?: string;
      /** The groups the code belongs to (a pack made for other scenes than the dialog's); default: the dialog's. */
      list?: PromptGroup[];
    } = {},
  ) => {
    const group = (options.list ?? groups).find((g) => g.key === key);
    if (!group) return;
    // An object/character for compositing keeps no empty margin around it.
    // A sprite sheet (and a puppet's face sheet) keeps its canvas: trimming would shift its frame grid.
    const isSpriteSheet =
      isSpriteSheetText(group.description) ||
      isFaceSheetText(group.description);
    // A cutout still on ChatGPT's flat key colour (green/magenta) becomes a real transparent PNG first.
    const keyed =
      group.layer === "cutout" ? await keyOutBackground(file) : null;
    const source = keyed?.file ?? file;
    const cut =
      group.layer === "cutout" && !isSpriteSheet && options.trim !== false
        ? await trimToSubject(source)
        : null;
    const upload = cut?.file ?? source;
    const asset = await apiClient.assets.library.upload(upload, {
      name: group.description.slice(0, 80),
      tags: "batch-import",
    });
    const candidate = libraryCandidateOf(asset);
    for (const slot of group.slots) {
      await apiClient.assets.select({
        videoId,
        assetId: slot.assetId,
        assetDescription: group.description,
        candidate,
        ...(options.batchId ? { batchId: options.batchId } : {}),
      });
    }
    setOriginals((prev) => {
      const next = new Map(prev);
      if (cut?.trimmed) next.set(key, file);
      else next.delete(key);
      return next;
    });
  };

  /** Puts the untrimmed image back in place of a crop that cut too much. */
  const restoreOriginal = async (key: string) => {
    const original = originals.get(key);
    if (!original) return;
    setRestoring(key);
    setError(null);
    try {
      await assignImage(key, original, { trim: false });
      onImported();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setRestoring(null);
    }
  };

  /** Scene number → its story role, for colouring each request's cover like its (first) scene. */
  const roleByScene = new Map(scenes.map((s) => [s.index, s.narrativeRole]));

  const renderGroup = (group: PromptGroup) => {
    const importing = importQueue.find(
      (item) => item.key === group.key && item.state !== "waiting",
    );
    const image = importing ? importing.url : imported.get(group.key);
    const toRedo = redo.has(group.key);
    const status = t(
      image
        ? toRedo
          ? "statusRedo"
          : "statusImage"
        : group.prompt
          ? "statusReady"
          : "statusPending",
    );
    return (
      <div
        key={group.key}
        data-prompt-row={group.key}
        className={cn(
          "group flex items-start gap-4 rounded-lg border border-transparent px-3 py-3 transition-[background-color,border-color,box-shadow] duration-500 hover:border-[#2E2E2E] hover:bg-[#202020]",
          writingKeys.includes(group.key) &&
            "bg-brand-500/[0.06] shadow-[inset_0_0_0_1px_rgba(45,140,235,0.45),0_0_22px_rgba(45,140,235,0.12)] dark:bg-brand-500/[0.08]",
        )}
      >
        {/* Its cover: the image it already has, or its code on its scene's colour. */}
        <div className="flex w-14 shrink-0 flex-col items-center gap-1">
          <span
            className={cn(
              "relative block rounded-lg transition-shadow duration-500",
              importing?.state === "working" &&
                "shadow-[0_0_0_2px_#2D8CEB,0_0_18px_rgba(45,140,235,0.45)]",
              importing?.state === "done" && "shadow-[0_0_0_2px_#3FB950]",
            )}
            data-cover={group.key}
            {...(importing?.state === "working"
              ? { "data-import-current": "" }
              : {})}
          >
            {importing?.state === "working" && (
              <span className="absolute inset-0 z-10 flex items-center justify-center overflow-hidden rounded-lg bg-black/45">
                <span className="absolute inset-0 animate-shimmer bg-[linear-gradient(110deg,transparent_30%,rgba(75,163,255,0.35)_50%,transparent_70%)] bg-[length:250%_100%]" />
                <span className="size-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
              </span>
            )}
            {importing?.state === "done" && (
              <span className="absolute -start-1.5 -bottom-1.5 z-10 flex size-5 animate-in items-center justify-center rounded-full bg-[#3FB950] text-white ring-2 ring-[#1B1B1B] duration-300 zoom-in-0">
                <CheckIcon className="size-3" />
              </span>
            )}
            {image ? (
              <span className="relative block size-14 overflow-hidden rounded-lg shadow-theme-xs">
                {/* object-contain: a cropped cutout shows whole, so a bad crop is visible. */}
                <img
                  src={image}
                  alt=""
                  className="size-full rounded-lg bg-[repeating-conic-gradient(#e5e7eb_0_25%,transparent_0_50%)] bg-[length:12px_12px] object-contain dark:bg-[repeating-conic-gradient(#374151_0_25%,transparent_0_50%)]"
                />
                <span className="absolute start-1 top-1 rounded bg-black/60 px-1 text-[10px] leading-4 font-semibold text-white tabular-nums">
                  {group.key}
                </span>
              </span>
            ) : (
              <span
                className={cn(
                  "flex size-14 items-center justify-center rounded-lg bg-linear-to-br text-sm font-semibold text-white tabular-nums shadow-theme-xs",
                  roleGradient(
                    roleByScene.get(group.slots[0]?.sceneIndex ?? -1),
                  ),
                )}
              >
                {group.key}
              </span>
            )}
            {/* Its status as a corner badge: done = green tick, to redraw = amber brush. */}
            {(toRedo || image || group.prompt) && (
              <span
                role="img"
                aria-label={status}
                title={status}
                className={cn(
                  "absolute -end-1.5 -top-1.5 flex size-5 items-center justify-center rounded-full text-white ring-2 ring-white dark:ring-gray-900",
                  toRedo ? "bg-amber-500" : "bg-emerald-500",
                )}
              >
                {toRedo ? (
                  <BrushIcon className="size-3" />
                ) : (
                  <CheckIcon className="size-3" />
                )}
              </span>
            )}
          </span>
          {image && originals.has(group.key) && (
            <button
              type="button"
              disabled={restoring !== null}
              onClick={() => void restoreOriginal(group.key)}
              title={t("useOriginalHint")}
              className="cursor-pointer text-center text-[10px] leading-tight font-medium text-brand-500 hover:underline disabled:opacity-50 dark:text-brand-400"
            >
              {restoring === group.key ? t("restoring") : t("useOriginal")}
            </button>
          )}
          {/* Image tools ("bút xoá", remove background) on the picture it has, instead of making it again. */}
          {image && /^\/api\/files\/[^/?#]+/.test(image) && group.slots[0] && (
            <button
              type="button"
              onClick={() =>
                setToolsTarget({
                  fileId: /^\/api\/files\/([^/?#]+)/.exec(image)![1]!,
                  videoId,
                  assetId: group.slots[0]!.assetId,
                })
              }
              className="cursor-pointer text-center text-[10px] leading-tight font-medium text-brand-500 hover:underline dark:text-brand-400"
            >
              {tImageTools("openEditor")}
            </button>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1 pt-0.5">
              {group.thumbnail && (
                <span className="mb-1 inline-flex items-center rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-600 dark:bg-brand-500/15 dark:text-brand-300">
                  {t("thumbnailBadge")}
                </span>
              )}
              <p
                className={cn(
                  "max-w-5xl text-sm leading-relaxed font-medium text-gray-800 dark:text-white/90",
                  group.thumbnail && "whitespace-pre-line",
                )}
              >
                {group.description}
              </p>
              <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                <span title={sceneLabel(group)}>{sceneList(group)}</span>
                {group.shot && (
                  <>
                    {" · "}
                    {tAssets("shotHeader", {
                      order: group.shot.order,
                      total: group.shotTotal ?? 1,
                    })}
                    : {tScript(`shotSizes.${group.shot.shotSize}`)} ·{" "}
                    {tAssets(`shotAngles.${group.shot.angle}`)}
                  </>
                )}
              </p>
              {group.placement && (
                <p className="mt-0.5 text-xs text-gray-400 dark:text-gray-500">
                  {t("placementLabel")}: {group.placement}
                </p>
              )}
              {fixNotesByKey.has(group.key) && (
                <p className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-300">
                  {t("reviewFix", {
                    problems: fixNotesByKey
                      .get(group.key)!
                      .problems.join(" · "),
                  })}
                </p>
              )}
            </div>
            <RowActionButton
              label={t("copyItem")}
              active={copiedKey === group.key}
              onClick={() =>
                void copy(
                  group.key,
                  `${group.description}\n${group.prompt ?? ""}`,
                )
              }
            >
              {copiedKey === group.key ? (
                <CheckIcon className="size-4" />
              ) : (
                <CopyIcon className="size-4" />
              )}
            </RowActionButton>
          </div>

          {/* Whole frame vs transparent cutout (anything that moves on its own). */}
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {group.thumbnail && (
              <span className="text-xs text-gray-500 dark:text-gray-400">
                {t("thumbnailHint")}
              </span>
            )}
            {!group.thumbnail &&
              (["scene", "cutout"] as const).map((layer) => (
                <button
                  key={layer}
                  type="button"
                  disabled={generating}
                  title={t(`layerHint.${layer}`)}
                  aria-pressed={group.layer === layer}
                  onClick={() => chooseLayer(group.key, layer)}
                  className={cn(
                    "flex h-7 cursor-pointer items-center rounded-full px-3 text-xs font-medium whitespace-nowrap transition-colors disabled:cursor-default disabled:opacity-50",
                    group.layer === layer
                      ? "bg-gray-900 text-white dark:bg-white dark:text-gray-900"
                      : "bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-white/[0.06] dark:text-gray-300 dark:hover:bg-white/[0.1]",
                  )}
                >
                  {layer === "scene"
                    ? t("layer.scene", { ratio: frameRatio })
                    : t("layer.cutout")}
                </button>
              ))}
            {!group.layer && (
              <span className="text-xs text-gray-400 dark:text-gray-500">
                {t("layerAuto")}
              </span>
            )}
            {image && (
              <button
                type="button"
                className="ms-auto shrink-0 cursor-pointer text-xs font-medium text-gray-500 underline-offset-2 hover:text-brand-500 hover:underline dark:text-gray-400 dark:hover:text-brand-400"
                onClick={() => toggleRedo(group.key)}
              >
                {t(toRedo ? "keepImage" : "redoImage")}
              </button>
            )}
          </div>

          {/* Being written now: where the prompt will be, the writer's cursor on it. */}
          {writingKeys.includes(group.key) && (
            <div
              data-live="prompt-slot"
              className="relative mt-2 overflow-hidden rounded-2xl bg-gray-50 px-3.5 py-2.5 dark:bg-white/[0.04]"
            >
              <div className="absolute inset-x-0 top-0 h-0.5 animate-shimmer bg-[linear-gradient(90deg,transparent,#4BA3FF,transparent)] bg-[length:45%_100%] bg-no-repeat" />
              <p className="font-mono flex items-center gap-2 text-xs text-brand-600 dark:text-brand-300">
                <span className="inline-block h-[1.05em] w-[2px] animate-caret-blink bg-brand-500" />
                {t("live.writing")}
              </p>
            </div>
          )}
          {group.prompt && editing?.key === group.key ? (
            <div className="mt-2 space-y-2">
              <Textarea
                value={editing.draft}
                onChange={(e) =>
                  setEditing({ key: group.key, draft: e.target.value })
                }
                rows={6}
                disabled={savingEdit}
                className="font-mono rounded-2xl border-transparent bg-gray-50 text-xs shadow-none dark:border-transparent dark:bg-white/[0.04]"
                autoFocus
              />
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  className="gap-1.5 rounded-full"
                  disabled={savingEdit || !editing.draft.trim()}
                  onClick={() => void saveEdit()}
                >
                  {savingEdit && <Spinner />}
                  {t("lessons.saveEdit")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="rounded-full"
                  disabled={savingEdit}
                  onClick={() => setEditing(null)}
                >
                  {t("lessons.cancel")}
                </Button>
                <span className="text-xs text-gray-500 dark:text-gray-400">
                  {t("lessons.editHint")}
                </span>
              </div>
            </div>
          ) : (
            group.prompt && (
              <div
                key={group.promptUpdatedAt ?? "prompt"}
                className="mt-2 animate-in rounded-2xl bg-gray-50 px-3.5 py-2.5 transition-colors duration-500 fade-in-0 slide-in-from-top-1 group-hover:bg-white dark:bg-white/[0.04] dark:group-hover:bg-white/[0.04]"
              >
                <p
                  className={cn(
                    "font-mono text-xs text-gray-600 dark:text-gray-400",
                    !expandedPrompts.has(group.key) && "line-clamp-2",
                  )}
                >
                  {group.prompt}
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <button
                    type="button"
                    className="cursor-pointer text-xs font-medium text-brand-500 hover:underline dark:text-brand-400"
                    onClick={() => togglePromptExpanded(group.key)}
                  >
                    {t(
                      expandedPrompts.has(group.key)
                        ? "collapsePrompt"
                        : "expandPrompt",
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={generating || editing !== null}
                    className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-gray-500 hover:text-brand-500 hover:underline disabled:cursor-default disabled:opacity-50 dark:text-gray-400 dark:hover:text-brand-400"
                    onClick={() =>
                      setEditing({ key: group.key, draft: group.prompt ?? "" })
                    }
                  >
                    <PencilIcon className="size-3" />
                    {t("lessons.edit")}
                  </button>
                  <button
                    type="button"
                    disabled={generating}
                    className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-gray-500 hover:text-red-500 hover:underline disabled:cursor-default disabled:opacity-50 dark:text-gray-400 dark:hover:text-red-400"
                    onClick={() => setReportKey(group.key)}
                  >
                    <FlagIcon className="size-3" />
                    {t("lessons.report")}
                  </button>
                  {learningKey === group.key && (
                    <span className="inline-flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400">
                      <Spinner className="size-3" />
                      {t("lessons.learningFromEdit")}
                    </span>
                  )}
                </div>
              </div>
            )
          )}
        </div>
      </div>
    );
  };

  const renderList = (list: PromptGroup[]) =>
    list.length > 0 ? (
      <div className="flex flex-col gap-1.5">{list.map(renderGroup)}</div>
    ) : (
      <p className="py-10 text-center text-sm text-gray-500 dark:text-gray-400">
        {t("emptyTab")}
      </p>
    );

  /** The scenes of the range stand in for the list while shots are planned, or before any are. */
  const showBoard =
    planIndices !== null || (groups.length === 0 && unplanned.length > 0);

  // ---- The team at work over the dialog — only what really runs now: the Planner on the scenes being planned, a
  // Writer on each picture whose prompt is being written. Each scene planned and each prompt written flies to its count.
  const flights = useRef<HTMLDivElement>(null);
  const liveAgents: LiveAgent[] = [];
  // What a cursor glances at while it waits for the AI (see `LiveAgent.roam`): the scenes and pictures on screen, the
  // counters, the status line. Planning a range again keeps the prompt list on the right and only a stop button on the
  // left, so the Planner also stands on those when there is no scene card being planned.
  const glanceAt = [
    "[data-plan-scene]",
    "[data-prompt-row]",
    "[data-live=prompt-count]",
    "[data-live=status-line]",
  ];
  if (planning) {
    liveAgents.push({
      id: "plan",
      name: "Planner",
      member: 2,
      targets: [
        "[data-plan-scene][data-state=working]",
        "[data-live=plan-progress]",
        "[data-live=stop-run]",
        "[data-live=status-line]",
      ],
      walk: true,
      roam: glanceAt,
    });
    // It reads the whole breakdown once for the pictures shared between scenes, then plans a few scenes at a time.
    liveAgents.push({
      id: "plan-read",
      name: "Reader",
      member: 3,
      targets: ["[data-live=status-line]", "[data-live=prompt-count]"],
      roam: glanceAt,
    });
  }
  writingKeys.forEach((key, i) =>
    liveAgents.push({
      id: `write-${key}`,
      name: `Writer ${i + 1}`,
      member: 5 + i,
      targets: [
        `[data-prompt-row="${key}"] [data-live=prompt-slot]`,
        `[data-prompt-row="${key}"]`,
        "[data-live=stop-run]",
        "[data-live=status-line]",
      ],
      roam: glanceAt,
    }),
  );
  if (
    importQueue.some(
      (item) => item.state === "waiting" || item.state === "working",
    )
  )
    liveAgents.push({
      id: "import",
      name: "Importer",
      member: 4,
      targets: [
        "[data-live=carry]",
        "[data-import-current]",
        "[data-import-next]",
      ],
      holds: "[data-live=carry]",
    });
  // The queue keeps the next picture in view.
  const nextImport = importQueue.find((item) => item.state === "waiting")?.key;
  useEffect(() => {
    const tray = flights.current?.parentElement?.querySelector(
      "[data-live=import-tray]",
    );
    const thumb = nextImport
      ? tray?.querySelector(`[data-import-thumb="${nextImport}"]`)
      : null;
    if (!tray || !thumb) return;
    const delta =
      thumb.getBoundingClientRect().left -
      tray.getBoundingClientRect().left -
      24;
    if (Math.abs(delta) > 8) tray.scrollBy({ left: delta, behavior: "smooth" });
  }, [nextImport]);
  const seenPlanDone = useRef(0);
  useEffect(() => {
    const layer = flights.current;
    const before = seenPlanDone.current;
    seenPlanDone.current = planDone;
    const root = layer?.parentElement;
    if (!layer || !root || !planIndices || planDone <= before) return;
    planIndices
      .slice(before, planDone)
      .slice(0, 4)
      .forEach((n, k) => {
        const card = root.querySelector(`[data-plan-scene="${n}"]`);
        if (card && isVisible(card, root))
          fly(
            layer,
            card,
            root.querySelector("[data-live=plan-progress]") ??
              root.querySelector("[data-live=prompt-count]"),
            t("live.sceneChip", { n }),
            "#2D8CEB",
            k * 150,
          );
      });
  }, [planDone, planIndices, t]);
  const lastWriting = useRef<string[]>([]);
  useEffect(() => {
    const layer = flights.current;
    const prev = lastWriting.current;
    lastWriting.current = writingKeys;
    const root = layer?.parentElement;
    if (!layer || !root) return;
    prev
      .filter(
        (key) =>
          !writingKeys.includes(key) &&
          groups.some((g) => g.key === key && g.prompt),
      )
      .forEach((key, i) => {
        const row = root.querySelector(`[data-prompt-row="${key}"]`);
        if (row && isVisible(row, root))
          fly(
            layer,
            row,
            root.querySelector("[data-live=prompt-count]"),
            key,
            "#2D8CEB",
            i * 140,
          );
      });
    // The next pictures being written come into view.
    const next = writingKeys[0]
      ? root.querySelector(`[data-prompt-row="${writingKeys[0]}"]`)
      : null;
    const scroller = next?.closest("[data-scroll]");
    if (next && scroller) {
      const delta =
        next.getBoundingClientRect().top -
        scroller.getBoundingClientRect().top -
        scroller.clientHeight * 0.25;
      if (Math.abs(delta) > 8)
        scroller.scrollBy({ top: delta, behavior: "smooth" });
    }
  }, [writingKeys, groups]);
  const planFrom = planning?.from;
  useEffect(() => {
    const root = flights.current?.parentElement;
    const card = root?.querySelector("[data-plan-scene][data-state=working]");
    const scroller = card?.closest("[data-scroll]");
    if (!card || !scroller) return;
    const delta =
      card.getBoundingClientRect().top -
      scroller.getBoundingClientRect().top -
      8;
    if (Math.abs(delta) > 8)
      scroller.scrollBy({ top: delta, behavior: "smooth" });
  }, [planFrom]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* The workspace's dark look whatever the app's theme (the `dark` class turns on every `dark:` style inside). */}
      <DialogContent className="dark flex h-[92vh] flex-col gap-0 overflow-hidden border-[#2A2A2A]! bg-[#121212]! p-0 text-[#D4D4D4] sm:max-w-[min(1500px,96vw)]">
        {/* Top bar: what this is, the AI that plans and writes */}
        <div className="flex shrink-0 items-center gap-3 border-b border-[#2A2A2A] py-3 ps-4 pe-14">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-linear-to-br from-[#2D8CEB] to-[#1D63B0] text-white shadow-[0_4px_14px_rgba(45,140,235,0.35)]">
            <SparkIcon className="size-4.5" />
          </span>
          <DialogHeader className="min-w-0 flex-1 gap-0.5 text-start">
            <DialogTitle className="text-[15px] font-semibold text-[#F2F2F2]">
              {t("title")}
            </DialogTitle>
            <DialogDescription className="truncate text-xs text-[#8A8A8A]">
              {t("description")}
            </DialogDescription>
          </DialogHeader>
          <DarkPopover
            label={
              <span className="flex items-center gap-1.5">
                <span className="size-1.5 rounded-full bg-[#3FB950]" />
                {ANALYZE_MODELS[aiProvider].find((m) => m.id === aiModel)
                  ?.label ?? aiModel}
                <span className="font-normal text-[#8A8A8A]">
                  ·{" "}
                  {tScript(
                    aiEffort === "low"
                      ? "effortLow"
                      : aiEffort === "medium"
                        ? "effortMedium"
                        : "effortHigh",
                  )}
                </span>
              </span>
            }
            title={t("aiProviderLabel")}
            width={320}
          >
            {() => (
              <DarkAiSettings
                title={t("aiProviderLabel").replace(/:\s*$/, "")}
                provider={aiProvider}
                onProviderChange={setAiProvider}
                model={aiModel}
                onModelChange={setAiModel}
                availableProviders={availableAiProviders}
                effort={aiEffort}
                onEffortChange={setAiEffort}
              />
            )}
          </DarkPopover>
        </div>

        {(error || (guideCopied && !error)) && (
          <div className="shrink-0 space-y-1 border-b border-[#2A2A2A] px-4 py-2 text-xs">
            {error && <p className="text-[#FF8A8E]">{error}</p>}
            {guideCopied && !error && (
              <p className="text-[#7DB9F5]">{t("guideCopied")}</p>
            )}
          </div>
        )}

        {/* Pictures the review of the built video sent back: their prompts are written again with what was wrong. */}
        {fixNotesByKey.size > 0 && (
          <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-[#2A2A2A] bg-[#F5B83D]/10 px-4 py-2 text-xs text-[#F5C76A]">
            <span className="me-auto min-w-0">
              {reviewToRewrite.length > 0
                ? t("reviewBanner", {
                    count: fixNotesByKey.size,
                    toWrite: reviewToRewrite.length,
                  })
                : t("reviewBannerDone", { count: fixNotesByKey.size })}
            </span>
            <Button
              type="button"
              size="sm"
              className="h-7 rounded-md"
              disabled={generating || packing}
              onClick={() => void rewriteAndDownloadReview()}
            >
              {(generating || packing) && <Spinner className="size-4" />}
              {reviewToRewrite.length > 0
                ? t("reviewRewriteDownload", { count: reviewToRewrite.length })
                : t("reviewDownload", { count: fixNotesByKey.size })}
            </Button>
          </div>
        )}

        <div className="grid min-h-0 flex-1 grid-cols-[minmax(300px,360px)_minmax(0,1fr)] gap-2 p-2">
          {/* Workflow: ① range → ② prompts → ③ pack → ④ import. */}
          <aside className={WS_PANEL}>
            <div className={WS_HEAD}>{t("ws.workflow")}</div>
            <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto p-4 [&_[data-slot=button]]:rounded-md">
              <WorkflowStep
                number={1}
                title={t("stepRange")}
                collapsed={planIndices !== null || generating}
                action={
                  <button
                    type="button"
                    disabled={isWholeRange || generating || planning !== null}
                    onClick={() => applyRange({ from: minScene, to: maxScene })}
                    className="cursor-pointer text-xs font-medium text-brand-500 hover:underline disabled:pointer-events-none disabled:text-gray-400 dark:text-brand-400 dark:disabled:text-gray-500"
                  >
                    {t("rangeAll")}
                  </button>
                }
              >
                {/* One control for the range: "Cảnh [1] → [69]", Apply shows up once edited. */}
                <form
                  className="flex items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    applyRange();
                  }}
                >
                  <InputGroup className="h-10 flex-1">
                    <InputGroupAddon>
                      <InputGroupText className="text-xs">
                        {t("rangeScenes")}
                      </InputGroupText>
                    </InputGroupAddon>
                    <InputGroupInput
                      inputMode="numeric"
                      aria-label={t("rangeFromLabel")}
                      value={fromDraft}
                      onChange={(e) =>
                        setFromDraft(e.target.value.replace(/\D/g, ""))
                      }
                      className="px-1 text-center tabular-nums"
                    />
                    <span className="text-gray-400 rtl:rotate-180" aria-hidden>
                      →
                    </span>
                    <InputGroupInput
                      inputMode="numeric"
                      aria-label={t("rangeToLabel")}
                      value={toDraft}
                      onChange={(e) =>
                        setToDraft(e.target.value.replace(/\D/g, ""))
                      }
                      className="px-1 text-center tabular-nums"
                    />
                  </InputGroup>
                  {draftChanged && (
                    <Button
                      type="submit"
                      size="sm"
                      className="h-10 rounded-full"
                      disabled={generating || planning !== null}
                    >
                      {t("applyRange")}
                    </Button>
                  )}
                </form>

                {chunks.length > 0 && (
                  <div className="[&>div]:flex-wrap [&>div]:overflow-visible">
                    <CategoryChips
                      value={draftChanged ? "" : `${range.from}-${range.to}`}
                      onChange={(value) => {
                        const chunk = chunks.find(
                          (c) => `${c.from}-${c.to}` === value,
                        );
                        if (chunk) applyRange(chunk);
                      }}
                      items={chunks.map((chunk) => ({
                        value: `${chunk.from}-${chunk.to}`,
                        label: `${chunk.from}–${chunk.to}`,
                      }))}
                    />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-md border border-[#2A2A2A] bg-[#222] px-3 py-2">
                    <p className="text-lg font-semibold text-[#F2F2F2] tabular-nums">
                      {sceneCount}
                    </p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      {t("statScenes")}
                    </p>
                  </div>
                  <div className="rounded-md border border-[#2A2A2A] bg-[#222] px-3 py-2">
                    <p className="text-lg font-semibold text-[#F2F2F2] tabular-nums">
                      {groups.length}
                    </p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      {t("statItems")}
                    </p>
                  </div>
                </div>
              </WorkflowStep>

              {/* ② Prompts: the AI folds in scene context and the locked look
                of characters/objects, which the bare descriptions don't carry. */}
              <WorkflowStep
                number={2}
                title={t("stepPrompts")}
                done={allPromptsReady && !generating && planIndices === null}
                active={
                  (!allPromptsReady && sceneCount > 0) ||
                  generating ||
                  planIndices !== null
                }
                action={
                  <span
                    data-live="prompt-count"
                    className="inline-block text-xs text-gray-400 tabular-nums dark:text-gray-500"
                  >
                    {generatedCount}/{groups.length}
                  </span>
                }
              >
                {planIndices || generating || runLog.length > 0 ? (
                  <PromptRunPanel
                    running={planIndices !== null || generating}
                    title={
                      planning
                        ? t("live.runPlan", {
                            from: planning.from,
                            to: planning.to,
                          })
                        : generating
                          ? t("live.runWrite", { keys: writingKeys.join(", ") })
                          : planIndices
                            ? t("live.runPlanned")
                            : t("live.runDone")
                    }
                    subtitle={
                      planning
                        ? t("live.hintPlan")
                        : planIndices
                          ? t("live.nextWrite")
                          : generating
                            ? t("live.hintWrite", {
                                count:
                                  writingKeys.length || PROMPTS_PER_REQUEST,
                              })
                            : t("ws.status", {
                                scenes: sceneCount,
                                prompts: generatedCount,
                                images: importedCount,
                                total: groups.length,
                              })
                    }
                    done={planIndices ? planDone : writeProgress.done}
                    total={
                      planIndices ? planIndices.length : writeProgress.total
                    }
                    since={runStart}
                    log={runLog}
                  />
                ) : (
                  <Progress
                    value={
                      groups.length
                        ? Math.round((generatedCount / groups.length) * 100)
                        : 0
                    }
                  />
                )}
                {planNote && !planning && (
                  <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
                    {planNote}
                  </p>
                )}
                <div className="space-y-1">
                  <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
                    {t("characterStyle")}
                  </p>
                  <div
                    role="radiogroup"
                    aria-label={t("characterStyle")}
                    className="grid grid-cols-2 gap-1 rounded-2xl bg-gray-100 p-1 dark:bg-white/[0.06]"
                  >
                    {CHARACTER_STYLES.map((style) => (
                      <button
                        key={style}
                        type="button"
                        role="radio"
                        aria-checked={characterStyle === style}
                        disabled={Boolean(planning) || generating}
                        onClick={() => chooseStyle(style)}
                        className={cn(
                          "rounded-xl px-2 py-1.5 text-xs font-medium transition-colors disabled:opacity-60",
                          characterStyle === style
                            ? "bg-white text-gray-900 shadow-theme-xs dark:bg-gray-700 dark:text-white"
                            : "text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200",
                        )}
                      >
                        {t(style === "puppet" ? "stylePuppet" : "styleFrames")}
                      </button>
                    ))}
                  </div>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {t(
                      characterStyle === "puppet"
                        ? "stylePuppetHint"
                        : "styleFramesHint",
                    )}
                  </p>
                  {otherStyle.length > 0 && !planning && (
                    <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
                      {t("styleMismatch", { count: otherStyle.length })}
                    </p>
                  )}
                </div>
                {generating || planning ? (
                  <Button
                    type="button"
                    variant="outline"
                    data-live="stop-run"
                    className="h-auto min-h-9 w-full gap-1.5 rounded-full py-2 whitespace-normal"
                    onClick={() => {
                      // Shot planning takes minutes per call, and this button takes the place of the one just pressed:
                      // a second press meant as "start" must not stop it — the first press only asks.
                      if (planning && !stopAsked) {
                        setStopAsked(true);
                        return;
                      }
                      stopRef.current = true;
                    }}
                  >
                    <Spinner />
                    {planning && stopAsked
                      ? t("stopPlanningConfirm")
                      : t(planning ? "stopPlanning" : "stopGenerating")}
                  </Button>
                ) : unplanned.length > 0 ? (
                  <Button
                    type="button"
                    variant="default"
                    className="h-auto min-h-9 w-full gap-1.5 rounded-full py-2 whitespace-normal"
                    onClick={() => void planThenGenerate()}
                  >
                    <SparkIcon className="size-4" />
                    {t("planAndGenerate", { count: unplanned.length })}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant={allPromptsReady ? "outline" : "default"}
                    className="h-auto min-h-9 w-full gap-1.5 rounded-full py-2 whitespace-normal"
                    disabled={groups.length === 0 || allPromptsReady}
                    onClick={() => void generateAll()}
                  >
                    {allPromptsReady ? (
                      <CheckIcon className="size-4" />
                    ) : (
                      <SparkIcon className="size-4" />
                    )}
                    {allPromptsReady
                      ? lastPromptAt
                        ? t("promptsReadyAt", {
                            time: new Intl.DateTimeFormat(locale, {
                              hour: "2-digit",
                              minute: "2-digit",
                              day: "2-digit",
                              month: "2-digit",
                              year: "numeric",
                            }).format(new Date(lastPromptAt)),
                          })
                        : t("promptsReady")
                      : t("generateMissing", {
                          count: groups.length - generatedCount,
                        })}
                  </Button>
                )}
                {!generating &&
                  !planning &&
                  (generatedCount > 0 ||
                    (unplanned.length === 0 && sceneCount > 0)) && (
                    <div className="flex flex-col gap-2">
                      {generatedCount > 0 && (
                        <Button
                          type="button"
                          variant="outline"
                          className="h-auto w-full flex-col items-start gap-0.5 rounded-2xl px-3 py-2 text-start whitespace-normal"
                          onClick={() => setConfirmRewrite(true)}
                        >
                          <span className="flex items-center gap-1.5 text-sm font-medium">
                            <SparkIcon className="size-4 shrink-0" />
                            {t("rewriteAll", { count: groups.length })}
                          </span>
                          <span className="text-xs font-normal whitespace-normal text-gray-500 dark:text-gray-400">
                            {t("rewriteAllHint")}
                          </span>
                        </Button>
                      )}
                      {unplanned.length === 0 && sceneCount > 0 && (
                        <Button
                          type="button"
                          variant="outline"
                          className="h-auto w-full flex-col items-start gap-0.5 rounded-2xl px-3 py-2 text-start whitespace-normal"
                          onClick={() => setConfirmReplan(true)}
                        >
                          <span className="flex items-center gap-1.5 text-sm font-medium">
                            <LayerIcon className="size-4 shrink-0" />
                            {t("replanShots", {
                              from: range.from,
                              to: range.to,
                            })}
                          </span>
                          <span className="text-xs font-normal whitespace-normal text-gray-500 dark:text-gray-400">
                            {t("replanShotsHint")}
                          </span>
                        </Button>
                      )}
                    </div>
                  )}
                <ConfirmDialog
                  open={confirmReplan}
                  onOpenChange={setConfirmReplan}
                  title={t("replanShotsTitle")}
                  description={t("replanShotsDescription", {
                    from: range.from,
                    to: range.to,
                  })}
                  confirmLabel={t("replanShotsConfirm")}
                  onConfirm={async () => {
                    setConfirmReplan(false);
                    void planThenGenerate({ fresh: true });
                  }}
                />
                <ConfirmDialog
                  open={confirmRewrite}
                  onOpenChange={setConfirmRewrite}
                  title={t("rewriteAllTitle")}
                  description={t("rewriteAllDescription", {
                    count: groups.length,
                  })}
                  confirmLabel={t("rewriteAllConfirm")}
                  onConfirm={async () => {
                    setConfirmRewrite(false);
                    void generateAll({ rewrite: true });
                  }}
                />
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {t("generateHint")}
                </p>
              </WorkflowStep>

              <WorkflowStep
                number={3}
                title={t("stepPack")}
                active={allPromptsReady && importedCount < groups.length}
                collapsed={planIndices !== null || generating}
              >
                {/* What goes into the pack besides the prompts. */}
                {graphicsSkill ? (
                  <div className="flex items-center gap-3 rounded-2xl bg-gray-50 p-2 dark:bg-white/[0.04]">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-linear-to-br from-brand-400 to-brand-600 text-white shadow-theme-xs">
                      <BrushIcon className="size-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span
                        className="block truncate text-sm font-medium text-gray-800 dark:text-white/90"
                        title={graphicsSkill.name}
                      >
                        {t("packSkill", { name: graphicsSkill.name })}
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-gray-500 dark:text-gray-400">
                        {t("packSkillImages", {
                          count: referenceImages.length,
                        })}
                      </span>
                    </span>
                  </div>
                ) : (
                  <p className="rounded-2xl bg-amber-50 px-4 py-3 text-xs text-amber-700 dark:bg-amber-500/10 dark:text-amber-400">
                    {t("packNoSkill")}
                  </p>
                )}
                {graphicsSkill && referenceImages.length === 0 && (
                  <p className="text-xs text-amber-600 dark:text-amber-400">
                    {t("packSkillNoImages")}
                  </p>
                )}

                {/* Exactly what the zip will hold, so nothing is a surprise after unzipping. */}
                <div className="rounded-2xl bg-gray-50 px-4 py-3 dark:bg-white/[0.04]">
                  <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
                    {t("packFrame", {
                      ratio: frameRatio,
                      cutouts: groups.filter((g) => g.layer === "cutout")
                        .length,
                    })}
                  </p>
                  <p className="mt-2 text-xs font-medium text-gray-500 dark:text-gray-400">
                    {t("packContents")}
                  </p>
                  <ul className="mt-1 space-y-0.5">
                    {packFileList(
                      packInput(
                        characterPhotoPlaceholders,
                        setReferencePicks().map(({ name }) => ({
                          name,
                          dataUrl: "data:image/png;base64,",
                        })),
                        packGroups,
                        thumbnailPicks().map(({ key }) => ({
                          key,
                          dataUrl: "data:image/png;base64,",
                        })),
                        orderSheets,
                        bodyPicks().map(({ key }) => ({
                          key,
                          dataUrl: "data:image/png;base64,",
                        })),
                      ),
                    ).map((file) => (
                      <li
                        key={file}
                        className="font-mono truncate text-[11px] text-gray-700 dark:text-gray-300"
                      >
                        {file}
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Download waits for every prompt; the bare-description pack stays
                  reachable as a deliberate second choice (e.g. no AI key). */}
                <div className="grid grid-cols-[1fr_auto] gap-2">
                  <Button
                    type="button"
                    className="gap-1.5 rounded-full"
                    disabled={packing || generating || !packReady}
                    onClick={() => void downloadPack()}
                  >
                    {packing ? (
                      <Spinner />
                    ) : (
                      <DownloadIcon className="size-4" />
                    )}
                    {t("downloadPack")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-auto rounded-full"
                    title={t("copyAll")}
                    aria-label={t("copyAll")}
                    disabled={generating || copyingAll || !packReady}
                    onClick={() => void copyAll()}
                  >
                    {copyingAll ? (
                      <Spinner className="size-4" />
                    ) : copiedKey === "__all__" ? (
                      <CheckIcon className="size-4" />
                    ) : (
                      <CopyIcon className="size-4" />
                    )}
                  </Button>
                </div>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {t("packOnlyMissing", {
                    count: packImageCount({ groups: packInput().groups }),
                    kept: groups.length - packGroups.length,
                  })}
                </p>
                {!packReady && packGroups.length > 0 ? (
                  <div className="space-y-1">
                    <p className="text-xs text-amber-600 dark:text-amber-400">
                      {t("packNeedsPrompts", {
                        count: packGroups.filter((group) => !promptReady(group))
                          .length,
                      })}
                    </p>
                    <button
                      type="button"
                      disabled={packing || generating}
                      onClick={() => void downloadPack()}
                      className="cursor-pointer text-xs font-medium text-gray-500 underline-offset-2 hover:text-brand-500 hover:underline disabled:pointer-events-none disabled:opacity-50 dark:text-gray-400 dark:hover:text-brand-400"
                    >
                      {t("downloadWithoutPrompts")}
                    </button>
                  </div>
                ) : (
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {t("packHint")}
                  </p>
                )}

                <button
                  type="button"
                  className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-brand-500 hover:underline dark:text-brand-400"
                  onClick={() => setShowInstructions((v) => !v)}
                >
                  {t(
                    showInstructions ? "hideInstructions" : "showInstructions",
                  )}
                  <ChevronDownIcon
                    className={cn(
                      "size-3.5 transition-transform",
                      showInstructions && "rotate-180",
                    )}
                  />
                </button>
                {showInstructions &&
                  (() => {
                    const text =
                      instructionsDraft ?? instructionsMarkdown(packInput());
                    const dirty =
                      instructionsDraft !== null &&
                      instructionsDraft !==
                        (instructionsOverride ??
                          generatedInstructionsMarkdown(packInput()));
                    return (
                      <div className="space-y-2">
                        <Textarea
                          value={text}
                          onChange={(e) => setInstructionsDraft(e.target.value)}
                          rows={14}
                          className="font-sans max-h-72 rounded-2xl border-transparent bg-gray-50 text-xs whitespace-pre-wrap shadow-none dark:border-transparent dark:bg-white/[0.04]"
                        />
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="gap-1.5 rounded-full"
                            disabled={savingInstructions || !dirty}
                            onClick={() => void saveInstructions(text)}
                          >
                            {savingInstructions && <Spinner />}
                            {t("saveInstructions")}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="gap-1.5 rounded-full"
                            onClick={() => void copy("__instructions__", text)}
                          >
                            {copiedKey === "__instructions__" ? (
                              <CheckIcon className="size-3.5" />
                            ) : (
                              <CopyIcon className="size-3.5" />
                            )}
                            {t("copyItem")}
                          </Button>
                          {(instructionsOverride ||
                            instructionsDraft !== null) && (
                            <button
                              type="button"
                              className="cursor-pointer text-xs text-gray-500 underline-offset-2 hover:text-brand-500 hover:underline dark:text-gray-400 dark:hover:text-brand-400"
                              onClick={() => void saveInstructions("")}
                            >
                              {t("resetInstructions")}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })()}
              </WorkflowStep>

              <WorkflowStep
                number={4}
                title={t("importTitle")}
                collapsed={planIndices !== null || generating}
                done={groups.length > 0 && importedCount === groups.length}
                action={
                  <span className="text-xs text-gray-400 tabular-nums dark:text-gray-500">
                    {t("importedCount", {
                      done: importedCount,
                      total: groups.length,
                    })}
                  </span>
                }
              >
                <BatchImageImport
                  key={`${range.from}-${range.to}`}
                  range={range}
                  frameAspect={
                    RENDER_DIMENSIONS[frameRatio].width /
                    RENDER_DIMENSIONS[frameRatio].height
                  }
                  targets={orderedGroups.map((group) => ({
                    key: group.key,
                    label: `${group.key} · ${sceneList(group)}`,
                    layer: group.layer,
                    description: group.description,
                  }))}
                  imported={
                    new Set(
                      [...imported.keys()].filter((key) => !redo.has(key)),
                    )
                  }
                  onAssign={(key, file, batchId) =>
                    assignImage(key, file, batchId ? { batchId } : {})
                  }
                  forPack={packTargetsFor}
                  batches={batches}
                  onRollback={rollbackBatch}
                  onDone={() => {
                    onImported();
                    void loadBatches();
                  }}
                  onImportStart={startImport}
                  onImportEnd={endImport}
                  disabled={groups.length === 0}
                />
                <button
                  type="button"
                  className="cursor-pointer text-start text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
                  onClick={() => setRestoreOpen(true)}
                >
                  {t("restoreOpen")}
                </button>
              </WorkflowStep>
            </div>
          </aside>

          {/* The pictures to make — or, while shots are planned or none are yet, the scenes of the range. */}
          <section className={cn(WS_PANEL, "min-w-0")}>
            <div className="flex h-10 shrink-0 items-stretch gap-1 border-b border-[#2E2E2E] px-2">
              {showBoard ? (
                <span className="flex items-center px-1 text-[11px] font-semibold tracking-wide text-[#8A8A8A] uppercase">
                  {t("ws.scenesTitle", { from: range.from, to: range.to })}
                </span>
              ) : (
                <div
                  role="tablist"
                  aria-label={t("ws.requests")}
                  className="flex items-stretch gap-1"
                >
                  {(
                    [
                      [
                        "character",
                        t("characterGroup"),
                        characterGroups.length,
                      ],
                      [
                        "background",
                        t("backgroundGroup"),
                        backgroundGroups.length,
                      ],
                    ] as const
                  ).map(([key, label, count]) => (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={activeTab === key}
                      onClick={() => setTab(key)}
                      className={cn(
                        "flex cursor-pointer items-center gap-1.5 border-b-2 bg-transparent px-2.5 text-xs font-semibold transition-colors outline-none",
                        activeTab === key
                          ? "border-[#2D8CEB] text-[#F2F2F2]"
                          : "border-transparent text-[#8A8A8A] hover:text-[#E5E5E5]",
                      )}
                    >
                      {label}
                      <span className="rounded-full bg-[#2E2E2E] px-1.5 text-[10px] text-[#B5B5B5] tabular-nums">
                        {count}
                      </span>
                    </button>
                  ))}
                </div>
              )}
              <div className="ms-auto flex items-center gap-3 pe-1 text-[11px] text-[#8A8A8A] tabular-nums">
                {!showBoard && groups.length > 0 && (
                  <>
                    <span title={t("stepPrompts")}>
                      <span className="text-[#E5E5E5]">{generatedCount}</span>/
                      {groups.length} prompt
                    </span>
                    <span title={t("importTitle")}>
                      <span className="text-[#E5E5E5]">{importedCount}</span>/
                      {groups.length} {t("ws.images")}
                    </span>
                  </>
                )}
                {showBoard && planIndices && (
                  <span>
                    <span className="text-[#E5E5E5]">{planDone}</span>/
                    {planIndices.length} {t("live.planDone")}
                  </span>
                )}
              </div>
            </div>
            {planning || generating ? (
              <div className={RUNNING_BAR} />
            ) : (
              <div className="h-0.5 shrink-0" />
            )}
            {planIndices && (
              <div className="h-1 shrink-0 bg-[#222]">
                <div
                  className="h-full bg-[#2D8CEB] transition-[width] duration-700 ease-out"
                  style={{
                    width: `${Math.round((planDone / planIndices.length) * 100)}%`,
                  }}
                />
              </div>
            )}

            {importQueue.length > 0 && (
              <div className="shrink-0 animate-in border-b border-[#2E2E2E] bg-[#161616] px-3 py-2.5 duration-300 fade-in-0 slide-in-from-top-2">
                <div className="mb-2 flex items-center gap-3 text-[11px]">
                  <span className="font-semibold text-[#E5E5E5]">
                    {t("live.importTitle", {
                      done: importQueue.filter((item) => item.state === "done")
                        .length,
                      total: importQueue.length,
                    })}
                  </span>
                  <div className="h-1 flex-1 overflow-hidden rounded-full bg-[#2A2A2A]">
                    <div
                      className="h-full rounded-full bg-[#3FB950] transition-[width] duration-500 ease-out"
                      style={{
                        width: `${Math.round((importQueue.filter((item) => item.state === "done").length / importQueue.length) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
                <div
                  data-live="import-tray"
                  className="no-scrollbar flex gap-2 overflow-x-auto pb-0.5"
                >
                  {importQueue.map((item) => (
                    <div
                      key={item.key}
                      data-import-thumb={item.key}
                      data-state={item.state}
                      {...(item.key === nextImport
                        ? { "data-import-next": "" }
                        : {})}
                      className={cn(
                        "relative size-14 shrink-0 overflow-hidden rounded-lg border transition-all duration-300",
                        item.state === "waiting" && "border-[#333] bg-[#222]",
                        item.key === nextImport &&
                          "-translate-y-0.5 border-[#4BA3FF] shadow-[0_6px_16px_rgba(45,140,235,0.3)]",
                        item.state === "working" &&
                          "border-dashed border-[#4BA3FF]/60 bg-transparent",
                        item.state === "done" &&
                          "border-[#3FB950]/40 opacity-45",
                        item.state === "error" && "border-[#E5484D]",
                      )}
                    >
                      {item.state !== "working" && (
                        <img
                          src={item.url}
                          alt=""
                          className="size-full bg-[repeating-conic-gradient(#2A2A2A_0_25%,#1E1E1E_0_50%)] bg-[length:10px_10px] object-contain"
                        />
                      )}
                      <span className="absolute start-1 top-1 rounded bg-black/70 px-1 text-[9px] leading-3.5 font-semibold text-white">
                        {item.key}
                      </span>
                      {item.state === "done" && (
                        <span className="absolute inset-0 flex animate-in items-center justify-center duration-300 zoom-in-50">
                          <CheckIcon className="size-5 text-[#3FB950]" />
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
            {showBoard ? (
              <div
                data-scroll=""
                className="custom-scrollbar min-h-0 flex-1 overflow-y-auto p-3"
              >
                {!planIndices && unplanned.length > 0 && (
                  <div className="mb-3 flex flex-wrap items-center gap-3 rounded-lg border border-dashed border-[#2D8CEB]/40 bg-[#2D8CEB]/[0.06] px-4 py-3">
                    <LayerIcon className="size-5 shrink-0 text-[#4BA3FF]" />
                    <p className="min-w-0 flex-1 text-xs leading-relaxed text-[#B5B5B5]">
                      {t("ws.notPlanned", { count: unplanned.length })}
                    </p>
                    <button
                      type="button"
                      onClick={() => void planThenGenerate()}
                      className="flex h-8 cursor-pointer items-center gap-1.5 rounded-md bg-[#2D8CEB] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#3D9BF5]"
                    >
                      <SparkIcon className="size-3.5" />
                      {t("planAndGenerate", { count: unplanned.length })}
                    </button>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2 lg:grid-cols-3 2xl:grid-cols-4">
                  {(planIndices
                    ? planIndices
                        .map((n) => scenes.find((x) => x.index === n))
                        .filter((x): x is ScriptScene => Boolean(x))
                    : scenesIn(range)
                  ).map((scene, k) => {
                    const n = scene.index;
                    const state = planIndices
                      ? k < planDone
                        ? "done"
                        : planning && n >= planning.from && n <= planning.to
                          ? "working"
                          : "waiting"
                      : scene.shots?.length
                        ? "planned"
                        : "unplanned";
                    return (
                      <article
                        key={n}
                        data-plan-scene={n}
                        data-state={state}
                        style={{
                          animationDelay: `${Math.min(k, 16) * 25}ms`,
                          animationFillMode: "both",
                        }}
                        className={cn(
                          "relative animate-in overflow-hidden rounded-md border bg-[#222] px-3 py-2.5 text-xs transition-[border-color,box-shadow,opacity] duration-500 fade-in-0 slide-in-from-bottom-1",
                          state === "working"
                            ? "border-[#2D8CEB]/60 shadow-[0_0_20px_rgba(45,140,235,0.16)]"
                            : state === "done" || state === "planned"
                              ? "border-[#3FB950]/30"
                              : "border-[#2A2A2A]",
                          state === "waiting" && "opacity-60",
                        )}
                      >
                        {/* Being planned: a light runs round its edge. */}
                        {state === "working" && (
                          <>
                            <span
                              aria-hidden
                              className="pointer-events-none absolute -inset-[60%] animate-[spin_2.6s_linear_infinite] bg-[conic-gradient(from_0deg,transparent_0_65%,rgba(75,163,255,0.9)_82%,transparent_92%)]"
                            />
                            <span
                              aria-hidden
                              className="pointer-events-none absolute inset-px rounded-[5px] bg-[#1F2630]"
                            />
                          </>
                        )}
                        <div className="relative flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#E5E5E5]">
                            {t("live.sceneChip", { n })}
                          </span>
                          <span
                            key={state}
                            className={cn(
                              "flex animate-in items-center gap-1 text-[11px] duration-300 fade-in-0",
                              state === "done" || state === "planned"
                                ? "text-[#6FD37E]"
                                : state === "working"
                                  ? "text-[#4BA3FF]"
                                  : "text-[#6E6E6E]",
                            )}
                          >
                            {state === "working" && (
                              <span className="flex gap-0.5" aria-hidden>
                                {[0, 1, 2].map((i) => (
                                  <span
                                    key={i}
                                    className="size-1 animate-bounce rounded-full bg-[#4BA3FF]"
                                    style={{ animationDelay: `${i * 140}ms` }}
                                  />
                                ))}
                              </span>
                            )}
                            {(state === "done" || state === "planned") && (
                              <CheckIcon className="size-3" />
                            )}
                            {state === "planned"
                              ? t("ws.sceneShots", {
                                  count: scene.shots?.length ?? 0,
                                })
                              : state === "unplanned"
                                ? t("ws.sceneNoShots")
                                : t(
                                    state === "done"
                                      ? "live.planDone"
                                      : state === "working"
                                        ? "live.planWorking"
                                        : "live.planWaiting",
                                  )}
                          </span>
                        </div>
                        <p
                          className={cn(
                            "relative mt-1 line-clamp-3 leading-relaxed",
                            state === "working"
                              ? "text-[#C8D6E5]"
                              : "text-[#9A9A9A]",
                          )}
                        >
                          {scene.content}
                        </p>
                        {/* What planning gave it: its shots by size, and the pictures to draw. */}
                        {(state === "done" || state === "planned") &&
                          (scene.shots?.length ?? 0) > 0 && (
                            <div className="relative mt-2 flex flex-wrap items-center gap-1">
                              {scene.shots!.map((shot, i) => (
                                <span
                                  key={i}
                                  style={{
                                    animationDelay: `${i * 70}ms`,
                                    animationFillMode: "both",
                                  }}
                                  className="animate-in rounded bg-[#2D8CEB]/12 px-1.5 py-0.5 text-[10px] font-medium text-[#7DB9F5] duration-300 zoom-in-75"
                                >
                                  {tScript(`shotSizes.${shot.shotSize}`)}
                                </span>
                              ))}
                              <span className="ms-auto text-[10.5px] text-[#8A8A8A] tabular-nums">
                                {t("live.pictures", {
                                  count: scene.requiredAssets.length,
                                })}
                              </span>
                            </div>
                          )}
                      </article>
                    );
                  })}
                </div>
              </div>
            ) : groups.length === 0 ? (
              <p className="m-auto px-6 text-center text-sm text-[#8A8A8A]">
                {t("empty")}
              </p>
            ) : (
              <div
                key={activeTab}
                data-scroll=""
                className="custom-scrollbar min-h-0 flex-1 overflow-y-auto p-2"
              >
                {renderList(
                  activeTab === "character"
                    ? characterGroups
                    : backgroundGroups,
                )}
              </div>
            )}
          </section>
        </div>

        {/* Status line: what the AI does now, and where the range stands */}
        <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-t border-[#2A2A2A] px-4 py-2 text-xs">
          <p
            data-live="status-line"
            className="min-w-0 flex-1 truncate text-[#B5B5B5]"
          >
            {importQueue.some(
              (item) => item.state === "waiting" || item.state === "working",
            )
              ? t("live.importHint")
              : planning
                ? t("live.hintPlan")
                : generating
                  ? t("live.hintWrite", {
                      count: writingKeys.length || PROMPTS_PER_REQUEST,
                    })
                  : t("ws.status", {
                      scenes: sceneCount,
                      prompts: generatedCount,
                      images: importedCount,
                      total: groups.length,
                    })}
          </p>
          {(planning || generating) && (
            <p className="text-[#F5C76A]">{t("ws.keepOpen")}</p>
          )}
        </div>
        <ReportPromptDialog
          open={reportGroup !== undefined}
          onOpenChange={(next) => !next && setReportKey(null)}
          lessonCase={
            reportGroup?.prompt
              ? {
                  description: reportGroup.description,
                  sceneContext: reportGroup.sceneContext,
                  prompt: reportGroup.prompt,
                  imageUrl: imported.get(reportGroup.key),
                }
              : null
          }
          ai={{ provider: aiProvider, model: aiModel, effort: aiEffort }}
          onRewrite={() => {
            if (reportGroup) void generateAll({ only: [reportGroup.key] });
          }}
        />
        <LessonProposalDialog
          proposal={proposal}
          onClose={() => setProposal(null)}
        />
        <RestorePicksDialog
          open={restoreOpen}
          onOpenChange={setRestoreOpen}
          videoId={videoId}
          onRestored={() => {
            onImported();
            void loadBatches();
          }}
        />
        <ImageEditorDialog
          open={toolsTarget !== null}
          onOpenChange={(next) => !next && setToolsTarget(null)}
          target={toolsTarget}
          onSaved={() => onImported()}
        />
        <div
          ref={flights}
          aria-hidden
          className="pointer-events-none absolute inset-0 z-40 overflow-hidden rounded-[inherit]"
        />
        <LiveCursors
          agents={liveAgents}
          crew={crewSize(
            planning
              ? (planIndices?.length ?? planning.to - planning.from + 1)
              : generating
                ? Math.max(writingKeys.length, groups.length - generatedCount)
                : importQueue.length,
            3,
          )}
          finale={
            finale
              ? {
                  text: finale,
                  team: PROMPT_TEAM,
                  onDone: () => {
                    setFinale(null);
                    if (checkAfterFinale.current) {
                      checkAfterFinale.current = false;
                      onPicturesImported?.();
                    }
                  },
                }
              : null
          }
        />
      </DialogContent>
    </Dialog>
  );
}
