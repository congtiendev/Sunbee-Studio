import {
  DownloadIcon,
  LayerIcon,
  LayoutIcon,
  PlayIcon,
  TextIcon,
  type IconProps,
} from "@/icons";
import { type ComponentType } from "react";
import type { VideoStudioStepKey } from "../types";
import EditPlanStep from "./edit-plan/step";
import FilmStep from "./film";
import RenderStep from "./render";
import ScriptStep from "./script";
import { AssetsStepWithPhotos, WorldStepWithPhotos } from "./product-photos";
import { SCRIPT_SOURCES } from "./script/sources/registry";
import type { StepSaveHandle } from "./step-save";
import { ALL_STUDIO_STEP_KEYS, STUDIO_STEP_KEYS, type VideoFormat } from "@shared/video-format";

export interface StepComponentProps {
  videoId: string;
  /** The video's format: a step two formats share works differently in each. */
  videoFormat: VideoFormat;
  /** Mark the step done, which unlocks "Next" when the step requires completion. */
  onComplete: () => void;
  /** Report a long-running AI call in progress, so step switching is blocked until it finishes. */
  onBusyChange?: (busy: boolean) => void;
  /** Report unsaved work and how to save it (via `useStepSave`); steps that never call it show as saved. */
  onSaveChange?: (handle: StepSaveHandle | null) => void;
  /** The step renamed the video (e.g. "Dùng làm tên video" in step 1's packaging): the studio's header shows the new name. */
  onVideoRenamed?: (name: string) => void;
  /** The step says why "Next" must stay off for now (null = nothing holds it); cleared when the step closes. */
  onBlockNext?: (reason: string | null) => void;
  /** A code video's drawing style (null for other formats); changes when the header picks another. */
  codeStyle?: string | null;
}

/**
 * The Video Studio pipeline. Each step is a self-contained module folder
 * (`steps/<key>/`) with a matching server module (`server/modules/<key>/`);
 * adding a step means adding a folder and one entry here.
 * Labels come from `videoStudio.steps.<key>` and `videoStudio.steps.<key>Hint`.
 */
/**
 * A sub-section of a step in Settings → Prompts. AI tasks declare the group
 * they belong to (`group` on the server task); a group without tasks shows
 * its hint instead. Steps without groups get one tab per task.
 */
export interface PromptGroup {
  key: string;
  /** Full i18n key of the tab title — reuse the step's own UI label so both match. */
  labelKey: string;
  /** Full i18n key shown when the group runs no AI of its own. */
  emptyHintKey?: string;
}

export interface StepDefinition {
  key: VideoStudioStepKey;
  icon: ComponentType<IconProps>;
  Component: ComponentType<StepComponentProps>;
  /** When true, "Next" stays disabled until the step calls `onComplete`. */
  requiresCompletion: boolean;
  promptGroups?: PromptGroup[];
}

const STEP_DEFINITIONS: StepDefinition[] = [
  {
    key: "script",
    icon: TextIcon,
    Component: ScriptStep,
    requiresCompletion: true,
    // Same titles as the script source picker, then the analysis every source ends with.
    promptGroups: [
      ...SCRIPT_SOURCES.map((source) => ({
        key: source.key,
        labelKey: `videoStudio.script.${source.labelKey}`,
        emptyHintKey: `settings.prompts.groupHints.${source.key}`,
      })),
      { key: "analyze", labelKey: "videoStudio.script.analyzeButton" },
    ],
  },
  {
    key: "assets",
    icon: LayerIcon,
    Component: AssetsStepWithPhotos,
    requiresCompletion: false,
  },
  {
    key: "world",
    icon: LayerIcon,
    Component: WorldStepWithPhotos,
    requiresCompletion: false,
  },
  {
    key: "film",
    icon: PlayIcon,
    Component: FilmStep,
    requiresCompletion: false,
  },
  {
    key: "editPlan",
    icon: LayoutIcon,
    Component: EditPlanStep,
    requiresCompletion: false,
  },
  {
    key: "render",
    icon: DownloadIcon,
    Component: RenderStep,
    requiresCompletion: false,
  },
];

const BY_KEY = new Map(STEP_DEFINITIONS.map((step) => [step.key, step]));

/** A video's steps, in order: each format has its own pipeline (`STUDIO_STEP_KEYS`). */
export function stepsFor(format: VideoFormat): StepDefinition[] {
  return STUDIO_STEP_KEYS[format].map((key) => BY_KEY.get(key)!);
}

/** Every step of every format (Settings → Prompts lists them all). */
export const ALL_STUDIO_STEPS: StepDefinition[] = ALL_STUDIO_STEP_KEYS.map((key) => BY_KEY.get(key)!);
