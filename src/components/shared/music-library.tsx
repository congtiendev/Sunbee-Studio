import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Waveform } from "@/components/shared/waveform";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import {
  CheckIcon,
  LinkIcon,
  MusicIcon,
  PlayIcon,
  TrashBinIcon,
  UploadIcon,
} from "@/icons";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils";
import type { LibraryAsset } from "@shared/types";
import { useEffect, useMemo, useRef, useState } from "react";

const errorMessage = (err: unknown) =>
  err instanceof Error ? err.message : String(err);

/**
 * The background-music library (4/12/2026, the user: "Threads and the CapCut templates share one background-music
 * library, and a YouTube link or an uploaded video becomes background music — the music only, the video is not kept"):
 * the library's "Nhạc nền" folder, searchable, each track to listen to, pick or delete; a track added from an audio
 * file, a video link (YouTube…) or a video from this computer — the last two keep only their sound. A track added here
 * is picked at once.
 */
export function MusicLibrary({
  value,
  onPick,
  noneLabel,
  onAdded,
  onRemoved,
  className,
}: {
  /** The picked track's file id. */
  value?: string;
  /** A track picked (`null` = no music, offered when `noneLabel` is given). */
  onPick: (asset: LibraryAsset | null) => void;
  noneLabel?: string;
  /** A track was put into the folder from here. */
  onAdded?: (asset: LibraryAsset) => void;
  /** A track was deleted from the library. */
  onRemoved?: (asset: LibraryAsset) => void;
  /** The list's scroll box (its height). */
  className?: string;
}) {
  const t = useTranslations("musicLibrary");
  const [items, setItems] = useState<LibraryAsset[] | null>(null);
  const [query, setQuery] = useState("");
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState<"audio" | "link" | "video" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [removing, setRemoving] = useState<LibraryAsset | null>(null);
  const player = useRef<HTMLAudioElement | null>(null);
  const audioInput = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      apiClient.assets.library
        .list({ folder: "music", ...(query.trim() ? { q: query.trim() } : {}) })
        .then((list) => active && setItems(list))
        .catch((err) => active && setError(errorMessage(err)));
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  // Nothing keeps playing once the library is closed.
  useEffect(() => () => player.current?.pause(), []);

  /** How far the track playing has played (0–1), for its waveform. */
  const heard = useMemo(
    () => () => {
      const audio = player.current;
      return audio && audio.duration ? audio.currentTime / audio.duration : 0;
    },
    [],
  );
  /** A click on a waveform: the track from there (started first when it wasn't playing). */
  const seek = (asset: LibraryAsset, share: number) => {
    if (playing !== asset.id) listen(asset);
    const audio = player.current;
    if (!audio) return;
    const go = () => {
      if (audio.duration) audio.currentTime = share * audio.duration;
    };
    if (audio.duration) go();
    else audio.addEventListener("loadedmetadata", go, { once: true });
  };

  const listen = (asset: LibraryAsset) => {
    player.current?.pause();
    if (playing === asset.id) {
      setPlaying(null);
      return;
    }
    const audio = new Audio(`/api/files/${asset.fileId}`);
    audio.addEventListener("ended", () => setPlaying(null));
    // Paused by another sound starting (`lib/sound-focus.ts`); a track replaced here pauses too, but isn't the one held.
    audio.addEventListener("pause", () => {
      if (player.current === audio) setPlaying(null);
    });
    player.current = audio;
    setPlaying(asset.id);
    void audio.play().catch(() => setPlaying(null));
  };

  const pick = (asset: LibraryAsset | null) => {
    player.current?.pause();
    setPlaying(null);
    onPick(asset);
  };

  const add = async (
    kind: "audio" | "link" | "video",
    job: () => Promise<LibraryAsset>,
  ) => {
    if (busy) return;
    setBusy(kind);
    setError(null);
    try {
      const asset = await job();
      setItems((list) => [asset, ...(list ?? [])]);
      onAdded?.(asset);
      if (kind === "link") setLink("");
      pick(asset);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const fromAudio = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("audio/")) {
      setError(t("audioOnly"));
      return;
    }
    void add("audio", () =>
      apiClient.assets.library.upload(file, {
        name: file.name.replace(/\.[^.]+$/, ""),
        tags: "nhac-nen",
      }),
    );
  };
  const fromVideo = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("video/")) {
      setError(t("videoOnly"));
      return;
    }
    void add("video", () => apiClient.assets.music.fromVideo(file));
  };

  return (
    <div className="flex min-h-0 flex-col gap-3">
      {/* Music out of a video: a link or a file; only the sound is kept */}
      <div className="rounded-xl border border-gray-200 p-3 dark:border-gray-800">
        <p className="mb-2 text-xs font-medium text-gray-700 dark:text-gray-200">
          {t("extractTitle")}
        </p>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (link.trim())
              void add("link", () =>
                apiClient.assets.music.fromLink(link.trim()),
              );
          }}
        >
          <Input
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder={t("linkPlaceholder")}
            aria-label={t("linkPlaceholder")}
            className="h-9 min-w-0 flex-1"
          />
          <Button
            type="submit"
            size="sm"
            className="h-9 shrink-0"
            disabled={!link.trim() || busy !== null}
          >
            {busy === "link" ? (
              <Spinner className="size-3.5" />
            ) : (
              <LinkIcon className="size-4" />
            )}
            {t("extract")}
          </Button>
        </form>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input
            ref={videoInput}
            type="file"
            accept="video/*"
            className="hidden"
            onChange={(e) => {
              fromVideo(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <Button
            size="sm"
            variant="outline"
            disabled={busy !== null}
            onClick={() => videoInput.current?.click()}
          >
            {busy === "video" ? (
              <Spinner className="size-3.5" />
            ) : (
              <UploadIcon className="size-4" />
            )}
            {t("fromVideo")}
          </Button>
          <input
            ref={audioInput}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(e) => {
              fromAudio(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <Button
            size="sm"
            variant="outline"
            disabled={busy !== null}
            onClick={() => audioInput.current?.click()}
          >
            {busy === "audio" ? (
              <Spinner className="size-3.5" />
            ) : (
              <MusicIcon className="size-4" />
            )}
            {t("fromAudio")}
          </Button>
        </div>
        <p className="mt-2 text-[11px] leading-snug text-gray-500 dark:text-gray-400">
          {busy === "link" || busy === "video" ? t("extracting") : t("note")}
        </p>
      </div>

      <Input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t("search")}
        aria-label={t("search")}
        className="h-9"
      />
      {error ? (
        <p className="rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-500 dark:text-red-400">
          {error}
        </p>
      ) : null}
      {items === null ? (
        <div className="grid place-items-center py-10">
          <Spinner className="size-5" />
        </div>
      ) : (
        <ul
          className={cn(
            "custom-scrollbar min-h-0 divide-y divide-gray-100 overflow-y-auto rounded-xl border border-gray-200 dark:divide-gray-800 dark:border-gray-800",
            className ?? "max-h-[45vh]",
          )}
        >
          {noneLabel !== undefined ? (
            <li>
              <button
                type="button"
                onClick={() => pick(null)}
                className={cn(
                  "flex w-full cursor-pointer items-center gap-3 px-3 py-2.5 text-start text-sm transition-colors hover:bg-gray-50 dark:hover:bg-white/[0.04]",
                  !value
                    ? "text-brand-600 dark:text-brand-400"
                    : "text-gray-600 dark:text-gray-300",
                )}
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-gray-100 dark:bg-white/[0.06]">
                  {!value ? <CheckIcon className="size-3.5" /> : null}
                </span>
                {noneLabel}
              </button>
            </li>
          ) : null}
          {items.map((item) => {
            const picked = value === item.fileId;
            return (
              <li
                key={item.id}
                className={cn(
                  "group/track flex items-center gap-3 px-3 py-2",
                  picked && "bg-brand-500/[0.08]",
                )}
              >
                <button
                  type="button"
                  title={t("listen")}
                  aria-label={t("listen")}
                  onClick={() => listen(item)}
                  className={cn(
                    "flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors",
                    playing === item.id
                      ? "bg-brand-500 text-white"
                      : "bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-white/[0.06] dark:text-gray-200 dark:hover:bg-white/[0.1]",
                  )}
                >
                  {playing === item.id ? (
                    <span className="size-2.5 rounded-sm bg-current" />
                  ) : (
                    <PlayIcon className="size-3.5" />
                  )}
                </button>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-gray-800 dark:text-gray-100">
                    {item.name}
                  </span>
                  {item.tags.includes("tach-tu-video") ? (
                    <span className="block truncate text-[11px] text-gray-500 dark:text-gray-400">
                      {t("fromVideoTag")}
                    </span>
                  ) : null}
                  <Waveform
                    fileId={item.fileId}
                    className="mt-1 h-4"
                    progress={playing === item.id ? heard : undefined}
                    onSeek={(share) => seek(item, share)}
                  />
                </span>
                <button
                  type="button"
                  title={t("remove")}
                  aria-label={t("remove")}
                  onClick={() => setRemoving(item)}
                  className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-gray-400 opacity-0 transition-opacity group-hover/track:opacity-100 hover:bg-red-500/10 hover:text-red-500 focus-visible:opacity-100 dark:text-gray-500"
                >
                  <TrashBinIcon className="size-3.5" />
                </button>
                <Button
                  size="sm"
                  variant={picked ? "outline" : "default"}
                  onClick={() => pick(item)}
                >
                  {picked ? <CheckIcon className="size-3.5" /> : null}
                  {picked ? t("picked") : t("use")}
                </Button>
              </li>
            );
          })}
          {items.length === 0 ? (
            <li className="px-3 py-6 text-center text-xs text-gray-500 dark:text-gray-400">
              {query.trim() ? t("noMatch") : t("empty")}
            </li>
          ) : null}
        </ul>
      )}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(next) => !next && setRemoving(null)}
        title={t("removeTitle")}
        description={t("removeHint", { name: removing?.name ?? "" })}
        confirmLabel={t("remove")}
        onConfirm={async () => {
          if (!removing) return;
          await apiClient.assets.library.delete(removing.id);
          if (playing === removing.id) player.current?.pause();
          setItems((list) => (list ?? []).filter((a) => a.id !== removing.id));
          onRemoved?.(removing);
          setRemoving(null);
        }}
      />
    </div>
  );
}
