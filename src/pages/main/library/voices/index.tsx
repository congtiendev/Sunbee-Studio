import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { NameDialog } from "@/components/shared/name-dialog";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useTranslations } from "@/i18n";
import {
  CheckIcon,
  HeartIcon,
  MicrophoneIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  StarFilledIcon,
  StarIcon,
  TextIcon,
  TrashBinIcon,
  XIcon,
} from "@/icons";
import { apiClient } from "@/lib/api-client";
import { AddVoiceDialog } from "@/pages/main/library/voices/add-voice-dialog";
import { MoodVoicesDialog } from "@/pages/main/library/voices/mood-voices-dialog";
import { searchable } from "@/pages/main/library/sound-effects/category-style";
import { NowPlayingBar } from "@/pages/main/library/sound-effects/now-playing-bar";
import {
  PreviewPlayer,
  PreviewPlayerContext,
  type PreviewTrack,
} from "@/pages/main/library/sound-effects/preview-player";
import {
  RowActionButton,
  SoundRow,
} from "@/pages/main/library/sound-effects/sound-row";
import type { VoicePreset, VoiceProfile } from "@shared/types";
import { fitsComedy, voiceGroupOf } from "@shared/voice-groups";
import { useEffect, useRef, useState } from "react";

type TabKey = "mine" | "presets";

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Making a line can take a minute the very first time (the local engine sets itself up). */
const SLOW_HINT_DELAY_MS = 5_000;

/** Cover art per voice — like album art, the same colour every time for the same name. */
const COVERS = [
  "from-sky-400 to-indigo-500",
  "from-violet-400 to-fuchsia-500",
  "from-orange-400 to-red-500",
  "from-emerald-400 to-teal-500",
  "from-amber-300 to-orange-400",
  "from-pink-400 to-rose-500",
  "from-cyan-400 to-blue-600",
  "from-lime-400 to-green-600",
];
function coverOf(name: string) {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return { gradient: COVERS[hash % COVERS.length]!, Icon: MicrophoneIcon };
}

function RowsSkeleton() {
  return (
    <div className="flex flex-col gap-1">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-2 py-2">
          <Skeleton className="size-12 rounded-lg" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-1/2" />
            <Skeleton className="h-3 w-1/4" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Voice library laid out like the sound library: the line to read on top (a
 * pill, like a search box), a search, tabs for the user's voices and the
 * built-in ones, and rows where tapping a voice reads the line in it — made
 * once, then played from the shared player like any sound.
 */
export default function VoicesPage() {
  const t = useTranslations("voiceLibrary");
  const tNav = useTranslations("sidebar.items");

  const [player] = useState(() => new PreviewPlayer());
  useEffect(() => () => player.dispose(), [player]);

  const [profiles, setProfiles] = useState<VoiceProfile[]>([]);
  const [presets, setPresets] = useState<VoicePreset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabKey>("mine");
  const [text, setText] = useState(t("presets.sampleTextDefault"));
  const [query, setQuery] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<VoiceProfile | null>(null);
  const [renameTarget, setRenameTarget] = useState<VoiceProfile | null>(null);
  const [moodTarget, setMoodTarget] = useState<VoiceProfile | null>(null);
  const [adding, setAdding] = useState(false);
  const [installing, setInstalling] = useState<string | null>(null);
  // Ready-made voices the user hid, kept in their settings (they stay in the model; "Hiện lại" brings them back).
  const [hidden, setHidden] = useState<string[]>([]);
  const saveHidden = (next: string[]) => {
    setHidden(next);
    void apiClient.settings
      .set({ voicePresetsHidden: next })
      .catch((err) => setError(errorMessage(err)));
  };

  // Lines already read, by voice + text: tapping again replays instead of re-making.
  const [made, setMade] = useState<Map<string, string>>(() => new Map());
  const urls = useRef<string[]>([]);
  useEffect(
    () => () => urls.current.forEach((url) => URL.revokeObjectURL(url)),
    [],
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(() => setSlow(true), SLOW_HINT_DELAY_MS);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [busy]);

  useEffect(() => {
    Promise.all([
      apiClient.voiceover.list(),
      apiClient.voiceover.presets.list(),
      apiClient.settings.get().catch(() => null),
    ])
      .then(([mine, builtIn, settings]) => {
        setProfiles(mine);
        setPresets(builtIn);
        setHidden(settings?.voicePresetsHidden ?? []);
        if (mine.length === 0) setTab("presets");
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  const line = text.trim();
  const keyOf = (voice: string) => `${voice}|${line}`;
  const trackOf = (
    voice: string,
    title: string,
    subtitle: string,
  ): PreviewTrack => ({
    id: keyOf(voice),
    src: made.get(keyOf(voice)) ?? "",
    title,
    subtitle,
  });

  /** Reads the line in a voice (once), then plays/pauses it like any sound. */
  const listen = async (
    voice: string,
    track: PreviewTrack,
    make: () => Promise<Blob>,
  ) => {
    if (!line || busy) return;
    let src = made.get(track.id);
    if (!src) {
      setBusy(voice);
      setError(null);
      try {
        src = URL.createObjectURL(await make());
        urls.current.push(src);
        const key = track.id;
        const ready = src;
        setMade((prev) => new Map(prev).set(key, ready));
      } catch (err) {
        setError(errorMessage(err));
        return;
      } finally {
        setBusy(null);
      }
    }
    player.toggle({ ...track, src });
  };

  const install = async (preset: VoicePreset) => {
    setInstalling(preset.id);
    setError(null);
    try {
      const profile = await apiClient.voiceover.presets.install(preset.id);
      setPresets((prev) =>
        prev.map((p) => (p.id === preset.id ? { ...p, installed: true } : p)),
      );
      setProfiles((prev) => [profile, ...prev]);
      hearNew(profile);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setInstalling(null);
    }
  };

  const needle = searchable(query.trim());
  const matches = (hay: string) =>
    !needle ||
    needle.split(/\s+/).every((word) => searchable(hay).includes(word));
  // Starred voices first; the rest keep the order the server gave.
  const starredFirst = <T extends { favorite?: boolean }>(list: T[]) => [
    ...list.filter((item) => item.favorite),
    ...list.filter((item) => !item.favorite),
  ];
  const mine = starredFirst(profiles.filter((p) => matches(p.name)));
  const shownPresets = presets.filter((p) => !hidden.includes(p.id));
  const hiddenCount = presets.length - shownPresets.length;
  const builtIn = starredFirst(
    shownPresets.filter((p) => matches(`${p.name} ${p.description ?? ""}`)),
  );

  /** Stars/unstars a voice; the catalog entry and the profile installed from it share one star. */
  const toggleFavorite = async (
    target:
      | { kind: "profile"; profile: VoiceProfile }
      | { kind: "preset"; preset: VoicePreset },
  ) => {
    const presetId =
      target.kind === "preset" ? target.preset.id : target.profile.presetId;
    const next = !(target.kind === "preset"
      ? target.preset.favorite
      : target.profile.favorite);
    const apply = (value: boolean) => {
      if (presetId) {
        setPresets((prev) =>
          prev.map((p) => (p.id === presetId ? { ...p, favorite: value } : p)),
        );
      }
      setProfiles((prev) =>
        prev.map((p) =>
          (
            target.kind === "profile"
              ? p.id === target.profile.id
              : p.presetId === presetId
          )
            ? { ...p, favorite: value }
            : p,
        ),
      );
    };
    apply(next);
    setError(null);
    try {
      if (target.kind === "preset") {
        await apiClient.voiceover.presets.favorite(target.preset.id, next);
      } else {
        await apiClient.voiceover.favorite(target.profile.id, next);
      }
    } catch (err) {
      apply(!next);
      setError(errorMessage(err));
    }
  };

  const starButton = (favorite: boolean | undefined, onClick: () => void) => (
    <RowActionButton
      label={favorite ? t("favoriteRemove") : t("favoriteAdd")}
      active={favorite}
      onClick={onClick}
    >
      {favorite ? (
        <StarFilledIcon className="size-5" />
      ) : (
        <StarIcon className="size-5" />
      )}
    </RowActionButton>
  );
  /** How a built-in voice sounds (its group, measured) and whether a funny video may use it. */
  const groupLabel = (voice: {
    name: string;
    presetId?: string;
    presetVoiceId?: string;
  }) => {
    const group = voiceGroupOf(voice);
    if (!group) return undefined;
    return [
      t(`groups.${group}`),
      ...(fitsComedy(voice) ? [] : [t("groups.noComedy")]),
    ].join(" · ");
  };
  const mineSubtitle = (p: VoiceProfile) => {
    const moods = Object.keys(p.moodVoices ?? {}).length;
    return [
      groupLabel(p) ?? t("row.builtIn"),
      new Date(p.createdAt).toLocaleDateString(),
      ...(moods > 0 ? [t("moods.count", { count: moods })] : []),
    ].join(" · ");
  };

  /** A new voice reads the sample line straight away: hear what was just made. */
  const hearNew = (profile: VoiceProfile) => {
    const track = trackOf(
      `profile:${profile.id}`,
      profile.name,
      mineSubtitle(profile),
    );
    void listen(`profile:${profile.id}`, track, () =>
      apiClient.voiceover.preview(profile.id, line),
    );
  };

  const changeTab = (value: TabKey) => {
    player.stop();
    setTab(value);
  };

  return (
    <PreviewPlayerContext.Provider value={player}>
      <PageMeta title={tNav("voices")} description={t("pageDescription")} />
      <PageBreadcrumb pageTitle={t("pageTitle")} />

      <div className="w-full">
        <div className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-6 dark:border-gray-800 dark:bg-white/[0.03]">
          <p className="mb-4 max-w-2xl text-sm text-gray-500 dark:text-gray-400">
            {t("pageDescription")}
          </p>

          {/* The line every voice reads when tapped. */}
          <div className="relative mb-3 max-w-2xl">
            <TextIcon className="pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-gray-400 dark:text-gray-500" />
            <Input
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder={t("presets.sampleTextPlaceholder")}
              aria-label={t("presets.sampleTextLabel")}
              className="h-12 rounded-full border-transparent bg-gray-100 ps-12 pe-11 shadow-none dark:border-transparent dark:bg-white/[0.06]"
            />
            {text && (
              <button
                type="button"
                aria-label={t("clearText")}
                onClick={() => setText("")}
                className="absolute end-3 top-1/2 flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-gray-400 hover:bg-gray-200 hover:text-gray-700 dark:hover:bg-white/10 dark:hover:text-gray-200"
              >
                <XIcon className="size-4" />
              </button>
            )}
          </div>
          <p className="mb-4 text-xs text-gray-400 dark:text-gray-500">
            {t("tapHint")} {t("cuesHint")}
          </p>

          <div className="relative mb-4 max-w-sm">
            <SearchIcon className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-gray-400 dark:text-gray-500" />
            <Input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("searchPlaceholder")}
              aria-label={t("searchPlaceholder")}
              className="h-10 rounded-full border-transparent bg-gray-100 ps-10 shadow-none dark:border-transparent dark:bg-white/[0.06]"
            />
          </div>

          {busy && slow && (
            <p className="mb-3 text-xs text-gray-400 dark:text-gray-500">
              {t("preview.engineNotReady")}
            </p>
          )}
          {error && (
            <p className="mb-3 text-sm text-red-500 dark:text-red-400">
              {error}
            </p>
          )}

          <Tabs
            value={tab}
            onValueChange={(value) => changeTab(value as TabKey)}
            className="gap-4"
          >
            <TabsList variant="line" className="w-full justify-start">
              <TabsTrigger value="mine" className="gap-1.5">
                {t("tabs.mine")}
                {profiles.length > 0 && (
                  <Badge variant="light" color="gray" size="sm">
                    {profiles.length}
                  </Badge>
                )}
              </TabsTrigger>
              <TabsTrigger value="presets" className="gap-1.5">
                {t("presets.title")}
                {shownPresets.length > 0 && (
                  <Badge variant="light" color="gray" size="sm">
                    {shownPresets.length}
                  </Badge>
                )}
              </TabsTrigger>
            </TabsList>

            <TabsContent value="mine">
              <div className="mb-2 flex justify-end">
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => setAdding(true)}
                >
                  <PlusIcon className="size-4" />
                  {t("add.button")}
                </Button>
              </div>
              {loading ? (
                <RowsSkeleton />
              ) : profiles.length === 0 ? (
                <p className="py-10 text-center text-sm text-gray-500 dark:text-gray-400">
                  {t("empty")}
                </p>
              ) : mine.length === 0 ? (
                <p className="py-10 text-center text-sm text-gray-500 dark:text-gray-400">
                  {t("noMatch")}
                </p>
              ) : (
                <div className="flex flex-col gap-0.5">
                  {mine.map((profile) => {
                    const track = trackOf(
                      `profile:${profile.id}`,
                      profile.name,
                      mineSubtitle(profile),
                    );
                    return (
                      <SoundRow
                        key={profile.id}
                        track={track}
                        cover={coverOf(profile.name)}
                        busy={busy === `profile:${profile.id}`}
                        onActivate={() =>
                          void listen(`profile:${profile.id}`, track, () =>
                            apiClient.voiceover.preview(profile.id, line),
                          )
                        }
                        action={
                          <>
                            {starButton(
                              profile.favorite,
                              () =>
                                void toggleFavorite({
                                  kind: "profile",
                                  profile,
                                }),
                            )}
                            <RowActionButton
                              label={t("moods.button")}
                              active={Boolean(
                                profile.moodVoices &&
                                Object.keys(profile.moodVoices).length > 0,
                              )}
                              onClick={() => setMoodTarget(profile)}
                            >
                              <HeartIcon className="size-4" />
                            </RowActionButton>
                            <RowActionButton
                              label={t("renameButton")}
                              onClick={() => setRenameTarget(profile)}
                            >
                              <PencilIcon className="size-4" />
                            </RowActionButton>
                            <RowActionButton
                              label={t("deleteButton")}
                              onClick={() => setDeleteTarget(profile)}
                            >
                              <TrashBinIcon className="size-4" />
                            </RowActionButton>
                          </>
                        }
                      />
                    );
                  })}
                </div>
              )}
            </TabsContent>

            <TabsContent value="presets">
              {hiddenCount > 0 && (
                <div className="mb-2 flex items-center justify-end gap-2 text-xs text-gray-500 dark:text-gray-400">
                  {t("presets.hiddenCount", { count: hiddenCount })}
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() =>
                      saveHidden(
                        hidden.filter(
                          (id) => !presets.some((p) => p.id === id),
                        ),
                      )
                    }
                  >
                    {t("presets.showHidden")}
                  </Button>
                </div>
              )}
              {loading ? (
                <RowsSkeleton />
              ) : presets.length === 0 ? (
                <p className="py-10 text-center text-sm text-gray-500 dark:text-gray-400">
                  {t("presets.empty")}
                </p>
              ) : shownPresets.length === 0 ? (
                <p className="py-10 text-center text-sm text-gray-500 dark:text-gray-400">
                  {t("noMatch")}
                </p>
              ) : builtIn.length === 0 ? (
                <p className="py-10 text-center text-sm text-gray-500 dark:text-gray-400">
                  {t("noMatch")}
                </p>
              ) : (
                <div className="flex flex-col gap-0.5">
                  {builtIn.map((preset) => {
                    const track = trackOf(
                      `preset:${preset.id}`,
                      preset.name,
                      [
                        groupLabel({ name: preset.name, presetId: preset.id }),
                        preset.description ?? preset.license,
                      ]
                        .filter(Boolean)
                        .join(" · ") || t("row.builtIn"),
                    );
                    return (
                      <SoundRow
                        key={preset.id}
                        track={track}
                        cover={coverOf(preset.name)}
                        busy={busy === `preset:${preset.id}`}
                        onActivate={() =>
                          void listen(`preset:${preset.id}`, track, () =>
                            apiClient.voiceover.presets.preview(
                              preset.id,
                              line,
                            ),
                          )
                        }
                        action={
                          <>
                            {starButton(
                              preset.favorite,
                              () =>
                                void toggleFavorite({ kind: "preset", preset }),
                            )}
                            <RowActionButton
                              label={
                                preset.installed
                                  ? t("presets.installedBadge")
                                  : t("presets.installButton")
                              }
                              active={preset.installed}
                              disabled={
                                preset.installed || installing === preset.id
                              }
                              onClick={() => void install(preset)}
                            >
                              {installing === preset.id ? (
                                <Spinner />
                              ) : preset.installed ? (
                                <CheckIcon className="size-5" />
                              ) : (
                                <PlusIcon className="size-5" />
                              )}
                            </RowActionButton>
                            <RowActionButton
                              label={t("presets.hideButton")}
                              onClick={() => {
                                if (player.getCurrent()?.id === track.id)
                                  player.stop();
                                saveHidden([...hidden, preset.id]);
                              }}
                            >
                              <TrashBinIcon className="size-4" />
                            </RowActionButton>
                          </>
                        }
                      />
                    );
                  })}
                </div>
              )}
            </TabsContent>
          </Tabs>
        </div>
        <NowPlayingBar />
      </div>

      <AddVoiceDialog
        open={adding}
        onOpenChange={setAdding}
        onCreated={(profile) => {
          setProfiles((prev) => [profile, ...prev]);
          hearNew(profile);
        }}
      />

      <MoodVoicesDialog
        profile={moodTarget}
        profiles={profiles}
        line={line}
        onOpenChange={(open) => !open && setMoodTarget(null)}
        onSaved={(updated) =>
          setProfiles((prev) =>
            prev.map((p) =>
              p.id === updated.id ? { ...updated, favorite: p.favorite } : p,
            ),
          )
        }
      />

      <NameDialog
        open={renameTarget !== null}
        onOpenChange={(open) => !open && setRenameTarget(null)}
        title={t("renameTitle")}
        initialValue={renameTarget?.name}
        submitLabel={t("renameSubmit")}
        onSubmit={async (name) => {
          if (!renameTarget) return;
          const updated = await apiClient.voiceover.rename(
            renameTarget.id,
            name,
          );
          setProfiles((prev) =>
            prev.map((p) => (p.id === updated.id ? updated : p)),
          );
        }}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={t("deleteTitle")}
        description={t("deleteDescription", { name: deleteTarget?.name ?? "" })}
        confirmLabel={t("deleteButton")}
        onConfirm={async () => {
          if (!deleteTarget) return;
          await apiClient.voiceover.delete(deleteTarget.id);
          const left = profiles.filter((p) => p.id !== deleteTarget.id);
          setProfiles(left);
          // A ready-made voice whose added copy was deleted can be added again.
          const presetId = deleteTarget.presetId;
          if (presetId && !left.some((p) => p.presetId === presetId))
            setPresets((prev) =>
              prev.map((p) =>
                p.id === presetId ? { ...p, installed: false } : p,
              ),
            );
        }}
      />
    </PreviewPlayerContext.Provider>
  );
}
