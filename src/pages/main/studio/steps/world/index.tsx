import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import {
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CopyIcon,
  FlagIcon,
  TrashBinIcon,
} from "@/icons";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils/cn";
import type { StepComponentProps } from "../registry";
import { mediaUrl } from "../edit-plan/editor-audio";
import {
  charactersOf,
  KINDS,
  loadFlags,
  saveFlags,
  sceneGroups,
  type Drawing,
  type Flags,
  type Kind,
  type SceneGroup,
} from "./art";
import ArtTile from "./art-tile";
import { Segmented } from "./segmented";
import ArtViewer, { type ViewerItem } from "./art-viewer";
import { BACKDROP_CLASS, BACKDROPS, type Backdrop } from "./backdrop";

const VIEWS = ["scenes", "people", "flags"] as const;
type View = (typeof VIEWS)[number];

const NAMED = new Set(["host", "bo", "me", "con"]);

const GRID: Record<Kind, { columns: string; image: string }> = {
  bg: {
    columns: "grid-cols-[repeat(auto-fill,minmax(16rem,1fr))]",
    image: "aspect-video",
  },
  prop: {
    columns: "grid-cols-[repeat(auto-fill,minmax(8rem,1fr))]",
    image: "h-24",
  },
  person: {
    columns: "grid-cols-[repeat(auto-fill,minmax(9rem,1fr))]",
    image: "h-44",
  },
};

/** A stable ref: it runs when another scene becomes the current one, so the rail follows the arrows. */
const keepInView = (element: HTMLElement | null) =>
  element?.scrollIntoView({ block: "nearest", inline: "nearest" });

const HEADING = "text-sm font-semibold text-gray-900 dark:text-white/90";
const PANEL =
  "rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03]";
const HEAD =
  "flex h-10 shrink-0 items-center gap-2 border-b border-gray-200 px-3 text-[11px] font-semibold tracking-wide text-gray-500 uppercase dark:border-gray-800 dark:text-gray-400";
const TAG_HEAD =
  "rounded-md bg-gray-100 px-2 py-0.5 text-xs font-semibold text-gray-700 dark:bg-white/10 dark:text-gray-200";
const MUTED = "text-xs text-gray-500 dark:text-gray-400";

/** Looking over what was drawn: a scene beside its film, one character across scenes, and the ones marked to fix. */
export default function WorldStep({ videoId }: StepComponentProps) {
  const t = useTranslations("videoStudio.artViewer");
  const [groups, setGroups] = useState<SceneGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [view, setView] = useState<View>("scenes");
  const [kind, setKind] = useState<Kind | "all">("all");
  const [backdrop, setBackdrop] = useState<Backdrop>("checker");
  const [sceneAt, setSceneAt] = useState(0);
  const [person, setPerson] = useState("");
  const [flags, setFlags] = useState<Flags>(() => loadFlags(videoId));
  const [open, setOpen] = useState<{
    items: ViewerItem[];
    index: number;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [onlyFlagged, setOnlyFlagged] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiClient.editPlan.savedTimeline(videoId),
      apiClient.videos.get(videoId),
      apiClient.script.history(videoId),
    ])
      .then(([saved, video, versions]) => {
        if (!active || !saved.plan) return;
        const scenes =
          versions.find((v) => v.id === video.scriptVersionId)?.scenes ?? [];
        setGroups(
          sceneGroups(
            saved.plan.timeline,
            (n) => scenes.find((s) => s.index === n)?.narration ?? "",
          ),
        );
      })
      .catch(
        (err) =>
          active && setError(err instanceof Error ? err.message : String(err)),
      )
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [videoId]);

  const characters = useMemo(() => charactersOf(groups), [groups]);
  const drawings = useMemo(() => groups.flatMap((g) => g.drawings), [groups]);
  const marked = drawings.filter((d) => flags[d.media.id] !== undefined);
  const flaggedGroups = groups.filter((g) =>
    g.drawings.some((d) => flags[d.media.id] !== undefined),
  ).length;

  const setNote = (id: string, note: string | undefined) => {
    setFlags((current) => {
      const next = { ...current };
      if (note === undefined) delete next[id];
      else next[id] = note;
      saveFlags(videoId, next);
      return next;
    });
    setCopied(false);
  };

  const onIndex = useCallback((index: number | null) => {
    setOpen((current) =>
      current && index !== null ? { ...current, index } : null,
    );
  }, []);

  const sceneLabel = (from: number, to: number) =>
    from === to ? t("scene", { n: from }) : t("scenes", { from, to });
  const nameOf = (key: string) =>
    NAMED.has(key)
      ? t(`names.${key}`)
      : t("names.other", {
          n: characters.find((c) => c.key === key)?.number ?? 0,
        });
  const labelOf = (d: Drawing) =>
    d.kind === "person" && d.key
      ? nameOf(d.key)
      : d.key || t(`kinds.${d.kind}`);
  const srcOf = (d: Drawing) => mediaUrl(videoId, d.media.path);
  const wordsOf = (from: number) =>
    groups.find((g) => g.from === from)?.narration ?? "";

  const show = (list: Drawing[], index: number) =>
    setOpen({
      index,
      items: list.map((d) => ({
        id: d.media.id,
        src: srcOf(d),
        title: `${sceneLabel(d.from, d.to)} · ${t(`kinds.${d.kind}`)} · ${labelOf(d)}`,
        words: wordsOf(d.from),
        markable: true,
      })),
    });

  // `within`: what the large view steps through — the whole scene, not just the grid that was clicked.
  const grid = (
    kindOfList: Kind,
    list: Drawing[],
    caption: (d: Drawing) => string,
    within = list,
  ) => (
    <div className={cn("grid gap-2", GRID[kindOfList].columns)}>
      {list.map((d) => (
        <ArtTile
          key={d.media.id}
          src={srcOf(d)}
          label={caption(d)}
          tags={[
            t("tags.code"),
            t(d.kind === "bg" ? "tags.frame" : "tags.cutout"),
          ]}
          flagged={flags[d.media.id] !== undefined}
          backdrop={backdrop}
          imageClass={GRID[kindOfList].image}
          onOpen={() => show(within, within.indexOf(d))}
        />
      ))}
    </div>
  );

  const scene = groups[Math.min(sceneAt, groups.length - 1)];
  const shownKinds = KINDS.filter((k) => kind === "all" || kind === k);
  const sceneList = shownKinds.flatMap(
    (k) => scene?.drawings.filter((d) => d.kind === k) ?? [],
  );
  const chosen = characters.find((c) => c.key === person) ?? characters[0];

  const copyList = async () => {
    const lines = marked.map((d) => {
      const line = `${sceneLabel(d.from, d.to)} · ${t(`kinds.${d.kind}`)} · ${labelOf(d)} (${d.media.id})`;
      const note = flags[d.media.id]?.trim();
      return note ? `${line}: ${note}` : line;
    });
    await navigator.clipboard.writeText(lines.join("\n"));
    setCopied(true);
  };

  if (loading) return <Spinner className="mx-auto my-10 size-6" />;
  if (error)
    return (
      <Alert variant="destructive">
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    );
  if (!scene)
    return (
      <p className="text-sm text-gray-500 dark:text-gray-400">{t("empty")}</p>
    );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Segmented
          value={view}
          onChange={(v) => setView(v as View)}
          options={VIEWS.map((v) => ({
            value: v,
            label: t(`views.${v}`),
            badge: v === "flags" ? marked.length : 0,
          }))}
        />
        {view === "scenes" && (
          <Segmented
            value={kind}
            onChange={(v) => setKind(v as Kind | "all")}
            options={(["all", ...KINDS] as const).map((k) => ({
              value: k,
              label: t(`kinds.${k}`),
              badge: 0,
            }))}
          />
        )}
        <div className="ms-auto flex h-10 items-center gap-2 rounded-xl bg-gray-100 px-3 dark:bg-white/5">
          <span className={MUTED}>{t("backdrop")}</span>
          {BACKDROPS.map((b) => (
            <button
              key={b}
              type="button"
              onClick={() => setBackdrop(b)}
              title={t(`backdrops.${b}`)}
              aria-label={t(`backdrops.${b}`)}
              aria-pressed={backdrop === b}
              className={cn(
                "size-5 cursor-pointer rounded-full border border-gray-300 transition-shadow dark:border-gray-600",
                BACKDROP_CLASS[b],
                backdrop === b &&
                  "border-brand-500 ring-2 ring-brand-500/40 ring-offset-1 ring-offset-gray-100 dark:ring-offset-gray-900",
              )}
            />
          ))}
        </div>
      </div>

      {view === "scenes" && (
        <div className="grid gap-3 lg:grid-cols-[16rem_minmax(0,1fr)_18rem]">
          <section
            className={cn(PANEL, "flex min-h-0 flex-col lg:max-h-[75vh]")}
          >
            <div className={HEAD}>
              {t("rail")}
              <span className="ms-auto inline-flex gap-0.5 rounded-lg bg-gray-100 p-0.5 normal-case dark:bg-white/5">
                {[false, true].map((only) => (
                  <button
                    key={String(only)}
                    type="button"
                    onClick={() => setOnlyFlagged(only)}
                    aria-pressed={onlyFlagged === only}
                    className={cn(
                      "cursor-pointer rounded-md px-2 py-0.5 text-[11px] font-medium tracking-normal",
                      onlyFlagged === only
                        ? "bg-white text-gray-900 shadow-theme-xs dark:bg-gray-800 dark:text-white"
                        : "text-gray-500 dark:text-gray-400",
                    )}
                  >
                    {only
                      ? t("railFlagged", { count: flaggedGroups })
                      : t("railAll", { count: groups.length })}
                  </button>
                ))}
              </span>
            </div>
            <ul className="custom-scrollbar min-h-0 flex-1 space-y-1 overflow-y-auto p-1.5">
              {groups
                .filter(
                  (g) =>
                    !onlyFlagged ||
                    g.drawings.some((d) => flags[d.media.id] !== undefined),
                )
                .map((group) => {
                  const faults = group.drawings.filter(
                    (d) => flags[d.media.id] !== undefined,
                  ).length;
                  const total = group.drawings.length;
                  const percent = total
                    ? Math.round((100 * (total - faults)) / total)
                    : 0;
                  return (
                    <li key={group.from}>
                      <button
                        ref={group === scene ? keepInView : undefined}
                        type="button"
                        onClick={() => setSceneAt(groups.indexOf(group))}
                        aria-current={group === scene}
                        className={cn(
                          "flex w-full cursor-pointer items-center gap-2 rounded-lg border p-1.5 text-start transition-colors",
                          group === scene
                            ? "border-brand-500 bg-brand-50 dark:bg-brand-500/10"
                            : "border-transparent hover:bg-gray-50 dark:hover:bg-white/5",
                        )}
                      >
                        <span className="block h-11 w-16 shrink-0 overflow-hidden rounded-md">
                          {group.stills[0] ? (
                            <img
                              src={mediaUrl(videoId, group.stills[0].path)}
                              alt=""
                              loading="lazy"
                              className="size-full object-cover"
                            />
                          ) : (
                            <span className="flex size-full items-center justify-center bg-brand-500 text-lg font-semibold text-white">
                              {group.from}
                            </span>
                          )}
                        </span>
                        <span className="min-w-0 flex-1 space-y-0.5">
                          <span className="block text-sm font-semibold text-gray-900 dark:text-white/90">
                            {sceneLabel(group.from, group.to)}
                          </span>
                          <span className="line-clamp-1 block text-[11px] text-gray-500 dark:text-gray-400">
                            {group.narration}
                          </span>
                          <span className="flex items-center gap-2">
                            <span className="h-1 flex-1 overflow-hidden rounded-full bg-gray-200 dark:bg-white/10">
                              <span
                                className={cn(
                                  "block h-full rounded-full",
                                  faults > 0
                                    ? "bg-amber-500"
                                    : "bg-emerald-500",
                                )}
                                style={{ width: `${percent}%` }}
                              />
                            </span>
                            {faults > 0 ? (
                              <span className="flex items-center gap-0.5 text-[11px] text-red-500 dark:text-red-400">
                                <FlagIcon className="size-3" />
                                {faults}
                              </span>
                            ) : (
                              <span
                                className={cn(
                                  MUTED,
                                  "text-[11px] tabular-nums",
                                )}
                              >
                                {total}
                              </span>
                            )}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
            </ul>
          </section>

          <section className={cn(PANEL, "flex min-h-0 flex-col")}>
            <div className="flex items-start gap-3 border-b border-gray-200 p-3 dark:border-gray-800">
              <div className="min-w-0 flex-1 space-y-1">
                <h3 className={HEADING}>{sceneLabel(scene.from, scene.to)}</h3>
                <p className="text-sm text-gray-600 dark:text-gray-300">
                  {scene.narration}
                </p>
              </div>
              <span className="shrink-0 rounded-md bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700 tabular-nums dark:bg-amber-500/15 dark:text-amber-300">
                {scene.drawings.length}
              </span>
              <div className="flex shrink-0 gap-1">
                <Button
                  variant="outline"
                  size="icon-sm"
                  disabled={sceneAt <= 0}
                  onClick={() => setSceneAt(sceneAt - 1)}
                >
                  <ChevronLeftIcon className="size-4 rtl:rotate-180" />
                  <span className="sr-only">{t("previous")}</span>
                </Button>
                <Button
                  variant="outline"
                  size="icon-sm"
                  disabled={sceneAt >= groups.length - 1}
                  onClick={() => setSceneAt(sceneAt + 1)}
                >
                  <ChevronRightIcon className="size-4 rtl:rotate-180" />
                  <span className="sr-only">{t("next")}</span>
                </Button>
              </div>
            </div>

            <div className="custom-scrollbar min-h-0 flex-1 space-y-4 overflow-y-auto p-3 lg:max-h-[70vh]">
              {scene.stills.length > 0 && kind === "all" && (
                <section>
                  <p className="mb-1.5 flex items-center gap-2">
                    <span className={TAG_HEAD}>{t("inFilm")}</span>
                  </p>
                  <div className="flex custom-scrollbar gap-2 overflow-x-auto pb-1">
                    {scene.stills.map((still, i) => (
                      <button
                        key={still.id}
                        type="button"
                        className="w-44 shrink-0 cursor-pointer overflow-hidden rounded-lg border border-gray-200 hover:border-brand-500 dark:border-gray-800 dark:hover:border-brand-500"
                        onClick={() =>
                          setOpen({
                            index: i,
                            items: scene.stills.map((s, n) => ({
                              id: s.id,
                              src: mediaUrl(videoId, s.path),
                              title: `${sceneLabel(scene.from, scene.to)} · ${t("shot", { n: n + 1 })}`,
                              words: scene.narration,
                              markable: false,
                            })),
                          })
                        }
                      >
                        <img
                          src={mediaUrl(videoId, still.path)}
                          alt={t("shot", { n: i + 1 })}
                          loading="lazy"
                          className="aspect-video w-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {shownKinds.map((k) => {
                const list = sceneList.filter((d) => d.kind === k);
                if (list.length === 0) return null;
                return (
                  <section key={k}>
                    <p className="mb-1.5 flex items-center gap-2">
                      <span className={TAG_HEAD}>{t(`kinds.${k}`)}</span>
                      <span className={MUTED}>{list.length}</span>
                    </p>
                    {grid(k, list, labelOf, sceneList)}
                  </section>
                );
              })}
            </div>
          </section>

          <section
            className={cn(PANEL, "flex min-h-0 flex-col lg:max-h-[75vh]")}
          >
            <div className={HEAD}>{t("fixTitle")}</div>
            <div className="custom-scrollbar min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
              <p className={MUTED}>{t("fixHint")}</p>
              {marked.length === 0 ? (
                <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                  {t("noFlags")}
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {marked.map((d, i) => (
                    <li key={d.media.id}>
                      <button
                        type="button"
                        onClick={() => show(marked, i)}
                        className="flex w-full cursor-pointer flex-col gap-1 rounded-lg bg-gray-50 px-3 py-2 text-start hover:bg-gray-100 dark:bg-white/5 dark:hover:bg-white/10"
                      >
                        <span className="line-clamp-2 text-xs text-gray-800 dark:text-gray-200">
                          {labelOf(d)}
                          {flags[d.media.id] ? `: ${flags[d.media.id]}` : ""}
                        </span>
                        <span className="flex flex-wrap gap-1 text-[11px]">
                          <span className="rounded bg-gray-200 px-1.5 py-0.5 text-gray-600 dark:bg-white/10 dark:text-gray-300">
                            {sceneLabel(d.from, d.to)}
                          </span>
                          <span className="rounded bg-gray-200 px-1.5 py-0.5 text-gray-600 dark:bg-white/10 dark:text-gray-300">
                            {t(`kinds.${d.kind}`)}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {marked.length > 0 && (
                <Button size="sm" onClick={() => void copyList()}>
                  {copied ? (
                    <CheckIcon className="size-4" />
                  ) : (
                    <CopyIcon className="size-4" />
                  )}
                  {t(copied ? "copied" : "copy")}
                </Button>
              )}
            </div>
          </section>
        </div>
      )}

      {view === "people" && chosen && (
        <div className="space-y-4">
          <div className="flex custom-scrollbar gap-3 overflow-x-auto pb-2">
            {characters.map((c) => (
              <button
                key={c.key}
                type="button"
                onClick={() => setPerson(c.key)}
                aria-current={c === chosen}
                className="flex w-20 shrink-0 cursor-pointer flex-col items-center gap-1"
              >
                <span
                  className={cn(
                    "block size-16 overflow-hidden rounded-full border-2",
                    BACKDROP_CLASS[backdrop],
                    c === chosen
                      ? "border-brand-500"
                      : "border-gray-200 dark:border-gray-700",
                  )}
                >
                  <img
                    src={srcOf(c.drawings[0])}
                    alt=""
                    loading="lazy"
                    className="size-full object-cover object-top"
                  />
                </span>
                <span className="w-full truncate text-center text-xs text-gray-700 dark:text-gray-200">
                  {nameOf(c.key)}
                </span>
                <span className="text-[11px] text-gray-400 dark:text-gray-500">
                  {t("inScenes", { count: c.scenes })}
                </span>
              </button>
            ))}
          </div>
          <h3 className={HEADING}>
            {nameOf(chosen.key)}
            <span className={cn(MUTED, "ms-2 font-normal")}>
              {t("poses", { count: chosen.drawings.length })}
            </span>
          </h3>
          {grid("person", chosen.drawings, (d) => sceneLabel(d.from, d.to))}
        </div>
      )}

      {view === "flags" &&
        (marked.length === 0 ? (
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {t("noFlags")}
          </p>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" onClick={() => void copyList()}>
                {copied ? (
                  <CheckIcon className="size-4" />
                ) : (
                  <CopyIcon className="size-4" />
                )}
                {t(copied ? "copied" : "copy")}
              </Button>
              <span className={MUTED}>{t("copyHint")}</span>
            </div>
            <ul className="space-y-2">
              {marked.map((d, i) => (
                <li
                  key={d.media.id}
                  className="flex items-center gap-3 rounded-lg border border-gray-200 p-2 dark:border-gray-800"
                >
                  <button
                    type="button"
                    onClick={() => show(marked, i)}
                    className={cn(
                      "w-24 shrink-0 cursor-pointer rounded-md p-1",
                      BACKDROP_CLASS[backdrop],
                    )}
                  >
                    <img
                      src={srcOf(d)}
                      alt=""
                      loading="lazy"
                      className="h-16 w-full object-contain"
                    />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-gray-900 dark:text-white/90">
                      {sceneLabel(d.from, d.to)} · {t(`kinds.${d.kind}`)} ·{" "}
                      {labelOf(d)}
                    </p>
                    <p className={cn(MUTED, "mt-0.5")}>
                      {flags[d.media.id] || t("noNote")}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => setNote(d.media.id, undefined)}
                  >
                    <TrashBinIcon className="size-4" />
                    <span className="sr-only">{t("unmark")}</span>
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ))}

      <ArtViewer
        items={open?.items ?? []}
        index={open?.index ?? null}
        onIndex={onIndex}
        backdrop={backdrop}
        note={open ? flags[open.items[open.index].id] : undefined}
        onNote={setNote}
      />
    </div>
  );
}
