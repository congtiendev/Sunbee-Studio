import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { GoogleImagePaste } from "@/components/shared/google-image-paste";
import { SkeletonMediaGrid } from "@/components/shared/skeleton-blocks";
import { Spinner } from "@/components/ui/spinner";
import { OverflowTabsList } from "@/components/ui/overflow-tabs";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { useTranslations } from "@/i18n";
import { CheckIcon, SearchIcon, SparkIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils";
import type {
  AssetCandidate,
  FrameRatio,
  LibraryAsset,
  RecurringCharacter,
  RecurringObject,
  RequiredAsset,
  ResearchMediaType,
  ResearchSourceInfo,
  ScriptScene,
} from "@shared/types";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import CandidatePreview from "./candidate-preview";
import { describeShotForAi, shotOf } from "@shared/shots";
import { sceneContextOf } from "./scene-context";

export interface ResearchTarget {
  scene: ScriptScene;
  assetIndex: number;
  asset: RequiredAsset;
}

/** "any": no type filter (library only). */
type TabMediaType = ResearchMediaType | "any";

interface TabState {
  query: string;
  mediaType: TabMediaType;
  loading: boolean;
  error: string | null;
  candidates: AssetCandidate[] | null;
  summary?: string;
  /** Library: nothing matched the description, so the newest items are shown. */
  showingRecent?: boolean;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** The research media type that fits a required asset, limited to what the source offers. */
function defaultMediaType(
  asset: RequiredAsset,
  source: ResearchSourceInfo,
): TabMediaType {
  // The library is small: show everything, the user narrows it down if needed.
  if (source.kind === "library") return "any";
  const wanted: ResearchMediaType =
    asset.type === "video"
      ? "video"
      : asset.type === "audio"
        ? "audio"
        : "image";
  return source.mediaTypes.includes(wanted) ? wanted : source.mediaTypes[0]!;
}

/**
 * Which tab opens first — the scene analysis already decided whether this
 * asset needs a fresh AI image, a real stock photo/video, or the user's own
 * upload (`asset.source`); default to that instead of always the same tab,
 * so the right call is visible instead of the user re-deciding it by hand.
 */
/** The Google Images tab: not a research source (no API) — the user searches Google and pastes the picture back. */
const GOOGLE_TAB = "google-images";

/** A picture just saved to the library, as the candidate the library tab would show for it. */
function libraryCandidateOf(asset: LibraryAsset): AssetCandidate {
  const url = `/api/files/${asset.fileId}`;
  return {
    sourceKey: "library",
    externalId: asset.id,
    mediaType: asset.mediaType,
    title: asset.name,
    previewUrl: asset.mediaType === "image" ? url : undefined,
    url,
    description: asset.description,
  };
}

function defaultSourceKey(
  asset: RequiredAsset,
  sources: ResearchSourceInfo[],
): string {
  const firstAvailable = (test: (s: ResearchSourceInfo) => boolean) =>
    sources.find((s) => s.available && test(s))?.key;

  const preferred =
    asset.source === "generate"
      ? firstAvailable((s) => s.kind === "ai" && Boolean(s.generates))
      : asset.source === "provided"
        ? firstAvailable((s) => s.kind === "library")
        : firstAvailable((s) => s.kind === "stock");

  return (
    preferred ??
    sources.find((s) => s.key === "claude-image-search" && s.available)?.key ??
    sources.find((s) => s.available)?.key ??
    sources[0]?.key ??
    ""
  );
}

interface ResearchSheetProps {
  target: ResearchTarget | null;
  sources: ResearchSourceInfo[];
  selected?: AssetCandidate;
  characterRoster: RecurringCharacter[];
  objectRoster: RecurringObject[];
  /** A type "image" skill's locked graphics methodology, applied to every AI image generation this session. */
  graphicsStyle?: string;
  /** That same skill's reference illustrations (data URLs) — style only, described into the prompt like graphicsStyle. */
  referenceImages?: string[];
  /** The video's frame — AI images are made in it. */
  frameRatio?: FrameRatio;
  onOpenChange: (open: boolean) => void;
  onSelect: (candidate: AssetCandidate) => Promise<void>;
}

export default function ResearchSheet({
  target,
  sources,
  selected,
  characterRoster,
  objectRoster,
  graphicsStyle,
  referenceImages,
  frameRatio,
  onOpenChange,
  onSelect,
}: ResearchSheetProps) {
  const t = useTranslations("videoStudio.assets");
  return (
    <Dialog open={target !== null} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] flex-col sm:max-w-4xl">
        <DialogHeader className="pe-10">
          <DialogTitle>{t("research.title")}</DialogTitle>
          {target && (
            <DialogDescription>
              {t("research.forScene", { index: target.scene.index })}:{" "}
              {target.asset.description}
            </DialogDescription>
          )}
        </DialogHeader>
        {target && (
          <ResearchBody
            key={`${target.scene.index}:${target.assetIndex}`}
            target={target}
            sources={sources}
            selected={selected}
            characterRoster={characterRoster}
            objectRoster={objectRoster}
            graphicsStyle={graphicsStyle}
            referenceImages={referenceImages}
            frameRatio={frameRatio}
            onSelect={onSelect}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ResearchBody({
  target,
  sources,
  selected,
  characterRoster,
  objectRoster,
  graphicsStyle,
  referenceImages,
  frameRatio,
  onSelect,
}: Omit<ResearchSheetProps, "onOpenChange" | "target"> & {
  target: ResearchTarget;
}) {
  const t = useTranslations("videoStudio.assets");
  const tCommon = useTranslations("common");
  const { asset, scene } = target;
  const tGoogle = useTranslations("googleImagePaste");
  // Real pictures are found on Google and pasted back (fast, free — the AI image search is slow and costly);
  // AI-generated ones keep their own tab.
  const googleTab = asset.type === "image";
  const [active, setActive] = useState<string>(() =>
    // ("provided": the user's own file — the library tab, as before.)
    googleTab && asset.source !== "generate" && asset.source !== "provided"
      ? GOOGLE_TAB
      : defaultSourceKey(asset, sources),
  );
  const [suggestions, setSuggestions] = useState<{
    queries: string[];
    aiUsed: boolean;
  } | null>(null);
  const [selecting, setSelecting] = useState<string | null>(null);
  const [previewCandidate, setPreviewCandidate] =
    useState<AssetCandidate | null>(null);
  const [tabs, setTabs] = useState<Record<string, TabState>>(() =>
    Object.fromEntries(
      sources.map((source) => [
        source.key,
        {
          // Stock sites want English keywords (filled in once suggested); the rest read the description.
          query: source.kind === "stock" ? "" : asset.description,
          mediaType: defaultMediaType(asset, source),
          loading: source.kind === "library" && source.available,
          error: null,
          candidates: null,
        },
      ]),
    ),
  );

  const patchTab = (key: string, patch: Partial<TabState>) =>
    setTabs((prev) => ({ ...prev, [key]: { ...prev[key]!, ...patch } }));

  useEffect(() => {
    let alive = true;
    apiClient.assets
      .suggestQueries({
        description: asset.description,
        sceneContext: sceneContextOf(scene, characterRoster, objectRoster),
        mediaType:
          asset.type === "video"
            ? "video"
            : asset.type === "audio"
              ? "audio"
              : "image",
      })
      .then((result) => {
        if (!alive) return;
        setSuggestions(result);
        setTabs((prev) =>
          Object.fromEntries(
            Object.entries(prev).map(([key, tab]) => [
              key,
              sources.find((s) => s.key === key)?.kind === "stock" && !tab.query
                ? { ...tab, query: result.queries[0] ?? asset.description }
                : tab,
            ]),
          ),
        );
      })
      .catch(() => {
        if (alive)
          setSuggestions({ queries: [asset.description], aiUsed: false });
      });

    // The library is local and free: search it straight away.
    const library = sources.find((s) => s.kind === "library" && s.available);
    if (library) {
      apiClient.assets
        .research({
          sourceKey: library.key,
          query: asset.description,
        })
        .then(async (result) => {
          if (result.candidates.length > 0)
            return { candidates: result.candidates, showingRecent: false };
          const recent = await apiClient.assets.research({
            sourceKey: library.key,
            query: "",
          });
          return {
            candidates: recent.candidates,
            showingRecent: recent.candidates.length > 0,
          };
        })
        .then(({ candidates, showingRecent }) => {
          if (alive)
            patchTab(library.key, {
              loading: false,
              candidates,
              showingRecent,
            });
        })
        .catch((err) => {
          if (alive)
            patchTab(library.key, { loading: false, error: errorMessage(err) });
        });
    }
    return () => {
      alive = false;
    };
  }, [asset, scene, sources, characterRoster, objectRoster]);

  const search = async (source: ResearchSourceInfo) => {
    const tab = tabs[source.key]!;
    if (!tab.query.trim()) return;
    patchTab(source.key, { loading: true, error: null, showingRecent: false });
    try {
      const result = await apiClient.assets.research({
        sourceKey: source.key,
        query: tab.query.trim(),
        mediaType: tab.mediaType === "any" ? undefined : tab.mediaType,
        description: asset.description,
        sceneContext: [
          sceneContextOf(scene, characterRoster, objectRoster),
          shotOf(scene, asset.shot) &&
            `Shot của ảnh này: ${describeShotForAi(shotOf(scene, asset.shot)!, scene.shots?.length)}`,
          asset.placement &&
            `Vị trí & góc của ảnh này trong cảnh: ${asset.placement}`,
        ]
          .filter(Boolean)
          .join(" | "),
        graphicsStyle,
        referenceImages,
        frameRatio,
      });
      patchTab(source.key, {
        loading: false,
        candidates: result.candidates,
        summary: result.summary,
      });
    } catch (err) {
      patchTab(source.key, { loading: false, error: errorMessage(err) });
    }
  };

  const choose = async (candidate: AssetCandidate) => {
    setSelecting(candidate.externalId);
    try {
      await onSelect(candidate);
    } finally {
      setSelecting(null);
    }
  };

  const isSelected = (candidate: AssetCandidate) =>
    selected?.sourceKey === candidate.sourceKey &&
    selected.externalId === candidate.externalId;

  return (
    <>
      <Tabs
        value={active}
        onValueChange={(value) => setActive(value as string)}
        className="-mx-6 flex min-h-0 flex-1 flex-col"
      >
        <div className="px-6">
          <OverflowTabsList
            variant="line"
            className="w-full justify-start"
            value={active}
            onValueChange={setActive}
            moreLabel={tCommon("moreTabs")}
            items={[
              ...(googleTab
                ? [
                    {
                      value: GOOGLE_TAB,
                      triggerClassName: "gap-1.5",
                      label: <>{tGoogle("tab")}</>,
                    },
                  ]
                : []),
              ...sources.map((source) => ({
                value: source.key,
                triggerClassName: "gap-1.5",
                label: (
                  <>
                    {t(`sources.${source.key}`, { defaultValue: source.label })}
                    {!source.available && (
                      <span className="size-1.5 rounded-full bg-gray-300 dark:bg-gray-600" />
                    )}
                  </>
                ),
              })),
            ]}
          />
        </div>

        {googleTab && (
          <TabsContent
            value={GOOGLE_TAB}
            className="custom-scrollbar flex-1 space-y-4 overflow-y-auto px-6 pt-5 pb-6"
          >
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {tGoogle("hint")}
            </p>
            <GoogleImagePaste
              description={asset.description}
              sceneContext={sceneContextOf(
                scene,
                characterRoster,
                objectRoster,
              )}
              active={active === GOOGLE_TAB}
              onSaved={(saved) => choose(libraryCandidateOf(saved))}
            />
          </TabsContent>
        )}

        {sources.map((source) => {
          const tab = tabs[source.key]!;
          const mediaOptions: TabMediaType[] = [
            ...(source.kind === "library" ? (["any"] as const) : []),
            ...source.mediaTypes.filter((type) => type !== "link"),
          ];
          // "ai" covers the web-link researcher, AI image generators, and AI
          // image search — only the first returns a list of links instead of
          // picturable media; of the other two, only generators create new media.
          const isLinkSource = source.mediaTypes.includes("link");
          const isGenerateSource =
            source.kind === "ai" && !isLinkSource && Boolean(source.generates);
          const isSearchImageSource =
            source.kind === "ai" && !isLinkSource && !source.generates;
          return (
            <TabsContent
              key={source.key}
              value={source.key}
              className="custom-scrollbar flex-1 space-y-5 overflow-y-auto px-6 pt-5 pb-6"
            >
              {!source.available ? (
                <Alert variant="warning">
                  <AlertDescription>
                    {t(
                      source.requiresKey
                        ? "research.needsKey"
                        : "research.needsAiKey",
                      { source: source.label },
                    )}{" "}
                    <Link to="/settings" className="font-medium underline">
                      {t("research.openSettings")}
                    </Link>
                  </AlertDescription>
                </Alert>
              ) : (
                <>
                  <div className="space-y-3">
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      {t(
                        isGenerateSource
                          ? "research.hints.generate"
                          : isSearchImageSource
                            ? "research.hints.findImage"
                            : `research.hints.${source.kind}`,
                      )}
                    </p>
                    <form
                      className="flex flex-wrap gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void search(source);
                      }}
                    >
                      <div className="relative min-w-48 flex-1">
                        <SearchIcon className="pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-gray-400 dark:text-gray-500" />
                        <Input
                          value={tab.query}
                          onChange={(e) =>
                            patchTab(source.key, { query: e.target.value })
                          }
                          placeholder={t("research.queryPlaceholder")}
                          aria-label={t("research.queryPlaceholder")}
                          className="rounded-full border-transparent bg-gray-100 ps-12 pe-4 shadow-none dark:border-transparent dark:bg-white/[0.06]"
                        />
                      </div>
                      {mediaOptions.length > 1 && (
                        <Select
                          value={tab.mediaType}
                          onValueChange={(value) =>
                            patchTab(source.key, {
                              mediaType: value as TabMediaType,
                            })
                          }
                        >
                          <SelectTrigger className="w-32 border-transparent bg-gray-100 shadow-none hover:border-transparent hover:bg-gray-200 data-[size=default]:rounded-full dark:border-transparent dark:bg-white/[0.06] dark:hover:border-transparent dark:hover:bg-white/[0.1]">
                            <SelectValue>
                              {() => t(`mediaTypes.${tab.mediaType}`)}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {mediaOptions.map((type) => (
                              <SelectItem key={type} value={type}>
                                {t(`mediaTypes.${type}`)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                      <Button
                        type="submit"
                        size="lg"
                        className="gap-1.5 rounded-full"
                        disabled={tab.loading || !tab.query.trim()}
                      >
                        {tab.loading ? (
                          <Spinner />
                        ) : (
                          <SearchIcon className="size-4" />
                        )}
                        {t(
                          isGenerateSource
                            ? "research.generateButton"
                            : isSearchImageSource
                              ? "research.findImageButton"
                              : source.kind === "ai"
                                ? "research.researchButton"
                                : "research.searchButton",
                        )}
                      </Button>
                    </form>

                    {source.kind === "stock" && suggestions && (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400">
                          {suggestions.aiUsed && (
                            <SparkIcon className="size-3.5" />
                          )}
                          {t(
                            suggestions.aiUsed
                              ? "research.suggestedAi"
                              : "research.suggestedPlain",
                          )}
                        </span>
                        {suggestions.queries.map((query) => {
                          const current = tab.query === query;
                          return (
                            <button
                              key={query}
                              type="button"
                              aria-pressed={current}
                              onClick={() => patchTab(source.key, { query })}
                              className={cn(
                                "flex h-8 cursor-pointer items-center rounded-full px-3 text-xs font-medium transition-colors",
                                current
                                  ? "bg-gray-900 text-white dark:bg-white dark:text-gray-900"
                                  : "bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-white/[0.06] dark:text-gray-300 dark:hover:bg-white/[0.1]",
                              )}
                            >
                              {query}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {tab.error && (
                    <Alert variant="destructive">
                      <AlertDescription>{tab.error}</AlertDescription>
                    </Alert>
                  )}

                  {tab.showingRecent && (
                    <p className="text-xs text-amber-600 dark:text-amber-400">
                      {t("research.showingRecent")}
                    </p>
                  )}

                  {tab.summary && (
                    <div className="rounded-2xl bg-gray-50 p-4 text-sm whitespace-pre-wrap text-gray-700 dark:bg-white/[0.04] dark:text-gray-300">
                      {tab.summary}
                    </div>
                  )}

                  {tab.candidates && tab.candidates.length > 0 && (
                    <div className="flex justify-end">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="gap-1.5 rounded-full"
                        disabled={selecting !== null}
                        onClick={() => void choose(tab.candidates![0]!)}
                      >
                        {selecting === tab.candidates[0]!.externalId ? (
                          <Spinner />
                        ) : (
                          <SparkIcon className="size-3.5" />
                        )}
                        {t("research.autoSelect")}
                      </Button>
                    </div>
                  )}

                  {tab.loading && !tab.candidates ? (
                    <SkeletonMediaGrid count={isLinkSource ? 3 : 6} />
                  ) : tab.candidates && tab.candidates.length === 0 ? (
                    <p className="py-10 text-center text-sm text-gray-500 dark:text-gray-400">
                      {t(
                        source.kind === "library"
                          ? "research.noLibraryResults"
                          : "research.noResults",
                      )}
                    </p>
                  ) : tab.candidates ? (
                    <div
                      className={
                        isLinkSource
                          ? "flex flex-col gap-0.5"
                          : "grid grid-cols-2 gap-x-3 gap-y-4 md:grid-cols-3"
                      }
                    >
                      {tab.candidates.map((candidate) => {
                        const chosen = isSelected(candidate);
                        const actions = (
                          <div
                            className={cn(
                              "flex items-center gap-2",
                              isLinkSource ? "shrink-0" : "mt-auto pt-1",
                            )}
                          >
                            {candidate.pageUrl && (
                              <a
                                href={candidate.pageUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="truncate text-xs text-brand-500 hover:underline dark:text-brand-400"
                              >
                                {t("research.openSource")}
                              </a>
                            )}
                            <Button
                              type="button"
                              size="xs"
                              variant={chosen ? "default" : "outline"}
                              className="ms-auto gap-1 rounded-full"
                              disabled={selecting !== null}
                              onClick={() => void choose(candidate)}
                            >
                              {selecting === candidate.externalId ? (
                                <Spinner />
                              ) : chosen ? (
                                <CheckIcon className="size-3.5" />
                              ) : null}
                              {t(
                                chosen
                                  ? "research.selected"
                                  : "research.select",
                              )}
                            </Button>
                          </div>
                        );
                        return (
                          <div
                            key={`${candidate.sourceKey}:${candidate.externalId}`}
                            className={cn(
                              "group flex min-w-0",
                              isLinkSource
                                ? "flex-row items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-gray-50 dark:hover:bg-white/[0.04]"
                                : "flex-col gap-2",
                              isLinkSource &&
                                chosen &&
                                "bg-gray-50 dark:bg-white/[0.05]",
                            )}
                          >
                            {isLinkSource ? (
                              <CandidatePreview
                                candidate={candidate}
                                compact
                                className={cn(
                                  "size-12 shrink-0 rounded-lg",
                                  chosen && "ring-3 ring-brand-500",
                                )}
                              />
                            ) : (
                              <button
                                type="button"
                                className={cn(
                                  "block w-full shrink-0 cursor-zoom-in overflow-hidden rounded-xl shadow-theme-xs transition-transform hover:-translate-y-0.5 focus-visible:ring-3 focus-visible:ring-brand-500/30 focus-visible:outline-hidden",
                                  chosen &&
                                    "ring-3 ring-brand-500 focus-visible:ring-brand-500",
                                )}
                                onClick={() => setPreviewCandidate(candidate)}
                              >
                                <CandidatePreview
                                  candidate={candidate}
                                  className="aspect-video w-full"
                                />
                              </button>
                            )}
                            <div
                              className={cn(
                                "flex min-w-0 flex-1 flex-col",
                                isLinkSource ? "gap-0.5" : "gap-1 px-0.5",
                              )}
                            >
                              <span
                                className={cn(
                                  "truncate text-sm font-medium text-gray-800 dark:text-white/90",
                                  chosen &&
                                    "text-brand-600 dark:text-brand-400",
                                )}
                                title={candidate.title}
                              >
                                {candidate.title}
                              </span>
                              {candidate.attribution && (
                                <span className="truncate text-xs text-gray-500 dark:text-gray-400">
                                  {candidate.attribution}
                                </span>
                              )}
                              {candidate.description && (
                                <span className="line-clamp-2 text-xs text-gray-500 dark:text-gray-400">
                                  {candidate.description}
                                </span>
                              )}
                              {!isLinkSource && actions}
                            </div>
                            {isLinkSource && actions}
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                  {source.kind === "stock" &&
                    tab.candidates &&
                    tab.candidates.length > 0 && (
                      <Badge variant="light" color="gray" size="sm">
                        {t("research.licenseNote", { source: source.label })}
                      </Badge>
                    )}
                </>
              )}
            </TabsContent>
          );
        })}
      </Tabs>

      <Dialog
        open={previewCandidate !== null}
        onOpenChange={(open) => !open && setPreviewCandidate(null)}
      >
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="line-clamp-2 pe-6">
              {previewCandidate?.title}
            </DialogTitle>
          </DialogHeader>
          {previewCandidate && (
            <img
              src={previewCandidate.previewUrl ?? previewCandidate.url}
              alt=""
              className="max-h-[70vh] w-full rounded-2xl bg-gray-50 object-contain dark:bg-white/[0.04]"
            />
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="rounded-full"
              onClick={() => setPreviewCandidate(null)}
            >
              {tCommon("close")}
            </Button>
            {previewCandidate && (
              <Button
                type="button"
                className="gap-1.5 rounded-full"
                disabled={selecting !== null}
                onClick={() => void choose(previewCandidate)}
              >
                {selecting === previewCandidate.externalId ? (
                  <Spinner />
                ) : isSelected(previewCandidate) ? (
                  <CheckIcon className="size-4" />
                ) : null}
                {t(
                  isSelected(previewCandidate)
                    ? "research.selected"
                    : "research.select",
                )}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
