import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useTranslations } from "@/i18n";
import {
  CheckCircleIcon,
  DownloadIcon,
  InstagramIcon,
  PlayIcon,
  TrashBinIcon,
  UploadIcon,
} from "@/icons";
import { apiClient, errorData } from "@/lib/api-client";
import { cn } from "@/utils";
import {
  PHOTO_GROUPS,
  type PhotoGroup,
  type PhotoOffer,
} from "@shared/photo-catalog";
import type { InstagramPost } from "@shared/capcut-templates";
import type { BackdropOffer } from "@shared/threads-video";
import type { LibraryAsset } from "@shared/types";
import { dragMedia } from "./media-drag";
import { uploadSlotPicture } from "./slot-picture";
import { useEffect, useRef, useState } from "react";

interface PickPictureDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (asset: LibraryAsset) => void;
}

type Source = "library" | "photos" | "videos" | "instagram";

/** How many offers are drawn at once (the rest after "Xem thêm"). */
const PAGE = 60;

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * A picture for a template slot: from the library (newest first, searchable) or from the free background photos offered
 * online ("Ảnh nền", as Threads' backdrop videos) — picking one of those downloads it into the library's "Ảnh nền"
 * folder first.
 */
export function PickPictureDialog({
  open,
  onOpenChange,
  onPick,
}: PickPictureDialogProps) {
  const t = useTranslations("capcutTemplates");
  const [source, setSource] = useState<Source>("library");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  // A picture from this computer: kept in the library like any other, then picked for the slot.
  const upload = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    setUploadError(null);
    try {
      onPick(await uploadSlotPicture(file));
    } catch (err) {
      setUploadError(errorMessage(err));
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl [&>*]:min-w-0">
        <DialogHeader>
          <DialogTitle>{t("pickTitle")}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Tabs
            className="max-w-full min-w-0"
            value={source}
            onValueChange={(value) => setSource(value as Source)}
          >
            <TabsList className="no-scrollbar max-w-full overflow-x-auto">
              <TabsTrigger value="library">{t("pickLibrary")}</TabsTrigger>
              <TabsTrigger value="photos">{t("pickPhotos")}</TabsTrigger>
              <TabsTrigger value="videos">{t("pickVideos")}</TabsTrigger>
              <TabsTrigger value="instagram">{t("instagram.tab")}</TabsTrigger>
            </TabsList>
          </Tabs>
          <input
            ref={fileInput}
            type="file"
            accept="image/*,video/*"
            className="hidden"
            onChange={(e) => void upload(e.target.files?.[0])}
          />
          <Button
            size="sm"
            variant="outline"
            disabled={uploading}
            onClick={() => fileInput.current?.click()}
          >
            {uploading ? (
              <Spinner className="size-3.5" />
            ) : (
              <UploadIcon className="size-4" />
            )}
            {t("uploadPicture")}
          </Button>
        </div>
        {uploadError ? (
          <p className="text-sm text-red-500 dark:text-red-400">
            {uploadError}
          </p>
        ) : null}
        {open && source === "library" ? (
          <LibraryPictures onPick={onPick} />
        ) : null}
        {open && source === "photos" ? <FreePhotos onPick={onPick} /> : null}
        {open && source === "videos" ? <FreeVideos onPick={onPick} /> : null}
        {open && source === "instagram" ? (
          <InstagramPictures onPick={onPick} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/** Scroll box + grid of a media list: in the dialog, or filling the editor's media panel (`compact`). */
const listBox = (compact: boolean) =>
  compact
    ? "custom-scrollbar min-h-0 flex-1 space-y-3 overflow-y-auto"
    : "custom-scrollbar max-h-[60vh] space-y-3 overflow-y-auto";
const gridOf = (compact: boolean) =>
  compact
    ? "grid grid-cols-[repeat(auto-fill,minmax(4.75rem,1fr))] gap-2"
    : "grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-2";

export function LibraryPictures({
  onPick,
  compact = false,
}: {
  onPick: (asset: LibraryAsset) => void;
  compact?: boolean;
}) {
  const t = useTranslations("capcutTemplates");
  const [items, setItems] = useState<LibraryAsset[] | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      apiClient.assets.library
        .list({ noStudio: true, ...(query.trim() ? { q: query.trim() } : {}) })
        .then(
          (list) =>
            active && setItems(list.filter((a) => a.mediaType !== "audio")),
        )
        .catch((err) => active && setError(errorMessage(err)));
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  return (
    <>
      <Input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t("search")}
        aria-label={t("search")}
        className="h-9"
      />
      {error ? (
        <p className="text-sm text-red-500 dark:text-red-400">{error}</p>
      ) : null}
      {items === null ? (
        <Spinner className="size-5" />
      ) : items.length === 0 ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {t("noPictures")}
        </p>
      ) : (
        <div className={listBox(compact)}>
          <ul className={gridOf(compact)}>
            {items.slice(0, 120).map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  {...dragMedia({ kind: "library", fileId: item.fileId })}
                  onClick={() => onPick(item)}
                  className="w-full cursor-pointer overflow-hidden rounded-lg border border-gray-200 text-start transition-colors hover:border-brand-400 dark:border-gray-800 dark:hover:border-brand-500"
                >
                  {item.mediaType === "video" ? (
                    <video
                      src={`/api/files/${item.fileId}#t=0.5`}
                      muted
                      preload="metadata"
                      className="aspect-square w-full bg-gray-100 object-contain dark:bg-gray-900"
                    />
                  ) : (
                    <img
                      src={`/api/files/${item.fileId}`}
                      alt={item.name}
                      loading="lazy"
                      className="aspect-square w-full bg-gray-100 object-contain dark:bg-gray-900"
                    />
                  )}
                  <span className="block truncate px-1.5 py-1 text-xs text-gray-700 dark:text-gray-300">
                    {item.name}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

/** The catalog's free upright photos by group; a click downloads one into the library and picks it. */
export function FreePhotos({
  onPick,
  compact = false,
}: {
  onPick: (asset: LibraryAsset) => void;
  compact?: boolean;
}) {
  const DRAG_KIND = "photo" as const;
  const t = useTranslations("capcutTemplates");
  const [offers, setOffers] = useState<PhotoOffer[] | null>(null);
  const [group, setGroup] = useState<PhotoGroup | "all">("all");
  const [shown, setShown] = useState(PAGE);
  const [installing, setInstalling] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiClient.capcutTemplates
      .photos()
      .then((list) => active && setOffers(list))
      .catch((err) => active && setError(errorMessage(err)));
    return () => {
      active = false;
    };
  }, []);

  const list = (offers ?? []).filter(
    (o) => group === "all" || o.group === group,
  );
  const counts = new Map<string, number>();
  for (const o of offers ?? [])
    counts.set(o.group, (counts.get(o.group) ?? 0) + 1);

  const pick = async (offer: PhotoOffer) => {
    if (installing) return;
    setInstalling(offer.id);
    setError(null);
    try {
      onPick(await apiClient.capcutTemplates.installPhoto(offer.id));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setInstalling(null);
    }
  };

  const block = async (offer: PhotoOffer) => {
    try {
      await apiClient.capcutTemplates.blockPhoto(offer.id);
      setOffers((all) => (all ?? []).filter((o) => o.id !== offer.id));
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <>
      <div className="flex flex-wrap gap-1.5">
        {(["all", ...PHOTO_GROUPS] as const)
          .filter((g) => g === "all" || counts.has(g))
          .map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => {
                setGroup(g);
                setShown(PAGE);
              }}
              className={cn(
                "cursor-pointer rounded-lg px-2.5 py-1 text-xs font-medium transition-colors",
                group === g
                  ? "bg-brand-500 text-white"
                  : "bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-white/[0.06] dark:text-gray-300 dark:hover:bg-white/[0.1]",
              )}
            >
              {t(`photoGroups.${g}`)}
              {g !== "all" ? (
                <span className="ms-1 opacity-60">{counts.get(g)}</span>
              ) : null}
            </button>
          ))}
      </div>
      {error ? (
        <p className="text-sm text-red-500 dark:text-red-400">{error}</p>
      ) : null}
      {offers === null && !error ? (
        <Spinner className="size-5" />
      ) : list.length === 0 ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {t("noPhotos")}
        </p>
      ) : (
        <div className={listBox(compact)}>
          <ul className={gridOf(compact)}>
            {list.slice(0, shown).map((offer) => (
              <li key={offer.id} className="group/photo relative">
                <button
                  type="button"
                  title={offer.title}
                  disabled={installing !== null}
                  {...dragMedia({ kind: DRAG_KIND, id: offer.id })}
                  onClick={() => void pick(offer)}
                  className="relative block aspect-[9/16] w-full cursor-pointer overflow-hidden rounded-lg border border-gray-200 bg-gray-100 transition-colors hover:border-brand-400 disabled:cursor-wait dark:border-gray-800 dark:bg-gray-900 dark:hover:border-brand-500"
                >
                  <img
                    src={apiClient.capcutTemplates.photoThumbUrl(offer.id)}
                    alt={offer.title}
                    loading="lazy"
                    className="size-full object-cover"
                  />
                  {installing === offer.id ? (
                    <span className="absolute inset-0 flex items-center justify-center bg-black/50">
                      <Spinner className="size-5 text-white" />
                    </span>
                  ) : null}
                </button>
                <button
                  type="button"
                  title={t("photoBlock")}
                  aria-label={t("photoBlock")}
                  onClick={() => void block(offer)}
                  className="absolute end-1 top-1 flex size-6 cursor-pointer items-center justify-center rounded-md bg-black/60 text-white opacity-0 transition-opacity group-hover/photo:opacity-100 hover:bg-red-500/80 focus-visible:opacity-100"
                >
                  <TrashBinIcon className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
          {list.length > shown ? (
            <button
              type="button"
              onClick={() => setShown((n) => n + PAGE)}
              className="w-full cursor-pointer rounded-lg py-2 text-xs font-medium text-brand-500 hover:bg-gray-100 dark:text-brand-400 dark:hover:bg-white/[0.06]"
            >
              {t("showMore", { count: list.length - shown })}
            </button>
          ) : null}
          <p className="text-[11px] text-gray-500 dark:text-gray-400">
            {t("photosNote")}
          </p>
        </div>
      )}
    </>
  );
}

/** Threads' free background clips ("Video nền"); a click downloads one into the library and picks it. */
export function FreeVideos({
  onPick,
  compact = false,
}: {
  onPick: (asset: LibraryAsset) => void;
  compact?: boolean;
}) {
  const DRAG_KIND = "video" as const;
  const t = useTranslations("capcutTemplates");
  const [offers, setOffers] = useState<BackdropOffer[] | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [installing, setInstalling] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiClient.threadsVideo.backdrops
      .catalog()
      .then((list) => active && setOffers(list))
      .catch((err) => active && setError(errorMessage(err)));
    return () => {
      active = false;
    };
  }, []);

  const pick = async (offer: BackdropOffer) => {
    if (installing) return;
    setInstalling(offer.id);
    setError(null);
    try {
      onPick(await apiClient.threadsVideo.backdrops.install(offer.id));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setInstalling(null);
    }
  };

  const block = async (offer: BackdropOffer) => {
    try {
      await apiClient.threadsVideo.backdrops.remove(offer.id);
      setOffers((all) => (all ?? []).filter((o) => o.id !== offer.id));
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const list = offers ?? [];
  return (
    <>
      {error ? (
        <p className="text-sm text-red-500 dark:text-red-400">{error}</p>
      ) : null}
      {offers === null && !error ? (
        <Spinner className="size-5" />
      ) : list.length === 0 ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {t("noVideos")}
        </p>
      ) : (
        <div className={listBox(compact)}>
          <ul className={gridOf(compact)}>
            {list.slice(0, shown).map((offer) => (
              <li key={offer.id} className="group/photo relative">
                <button
                  type="button"
                  title={offer.title}
                  disabled={installing !== null}
                  {...dragMedia({ kind: DRAG_KIND, id: offer.id })}
                  onClick={() => void pick(offer)}
                  className="relative block aspect-[9/16] w-full cursor-pointer overflow-hidden rounded-lg border border-gray-200 bg-gray-100 transition-colors hover:border-brand-400 disabled:cursor-wait dark:border-gray-800 dark:bg-gray-900 dark:hover:border-brand-500"
                >
                  <img
                    src={apiClient.threadsVideo.backdrops.thumbUrl(offer.id)}
                    alt={offer.title}
                    loading="lazy"
                    className="size-full object-cover"
                  />
                  {installing === offer.id ? (
                    <span className="absolute inset-0 flex items-center justify-center bg-black/50">
                      <Spinner className="size-5 text-white" />
                    </span>
                  ) : null}
                </button>
                <button
                  type="button"
                  title={t("photoBlock")}
                  aria-label={t("photoBlock")}
                  onClick={() => void block(offer)}
                  className="absolute end-1 top-1 flex size-6 cursor-pointer items-center justify-center rounded-md bg-black/60 text-white opacity-0 transition-opacity group-hover/photo:opacity-100 hover:bg-red-500/80 focus-visible:opacity-100"
                >
                  <TrashBinIcon className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
          {list.length > shown ? (
            <button
              type="button"
              onClick={() => setShown((n) => n + PAGE)}
              className="w-full cursor-pointer rounded-lg py-2 text-xs font-medium text-brand-500 hover:bg-gray-100 dark:text-brand-400 dark:hover:bg-white/[0.06]"
            >
              {t("showMore", { count: list.length - shown })}
            </button>
          ) : null}
          <p className="text-[11px] text-gray-500 dark:text-gray-400">
            {t("videosNote")}
          </p>
        </div>
      )}
    </>
  );
}

/** The last post read, kept while the page is open (switching tabs or reopening the picker shows it again). */
let lastPost: { link: string; post: InstagramPost } | null = null;

/**
 * "Ảnh từ Instagram" (4/12/2026, the user: "load a post's pictures from IG and tick the ones to download"): paste a
 * post's link → its pictures as previews → tick some → only those are downloaded, into the library's "Instagram"
 * folder. A downloaded one is put in the slot by a click (or dragged, in the editor's panel).
 */
export function InstagramPictures({
  onPick,
  onDownloaded,
  compact = false,
}: {
  onPick: (asset: LibraryAsset) => void;
  /** The ticked pictures were downloaded into the library. */
  onDownloaded?: (assets: LibraryAsset[]) => void;
  compact?: boolean;
}) {
  const t = useTranslations("capcutTemplates.instagram");
  const [link, setLink] = useState(lastPost?.link ?? "");
  const [post, setPost] = useState<InstagramPost | null>(
    lastPost?.post ?? null,
  );
  const [ticked, setTicked] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState<"read" | "download" | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Instagram shows the post to signed-in people only; `open` while the app's sign-in window is up. */
  const [login, setLogin] = useState<"needed" | "open" | null>(null);

  const keep = (next: InstagramPost) => {
    setPost(next);
    lastPost = { link: link.trim(), post: next };
  };

  const read = async () => {
    if (!link.trim() || busy) return;
    setBusy("read");
    setError(null);
    setLogin(null);
    try {
      keep(await apiClient.capcutTemplates.readInstagram(link.trim()));
      setTicked(new Set());
    } catch (err) {
      setError(errorMessage(err));
      if (errorData(err)?.needsLogin) setLogin("needed");
    } finally {
      setBusy(null);
    }
  };

  const signIn = async () => {
    setError(null);
    try {
      await apiClient.capcutTemplates.instagramLogin();
      setLogin("open");
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  // The sign-in window closes itself once signed in (or the user closes it): then the post is read again.
  const readAgain = useRef(read);
  useEffect(() => {
    readAgain.current = read;
  });
  useEffect(() => {
    if (login !== "open") return;
    const timer = setInterval(() => {
      apiClient.capcutTemplates
        .instagramLoginOpen()
        .then(({ open }) => {
          if (open) return;
          setLogin(null);
          void readAgain.current();
        })
        .catch(() => undefined);
    }, 2000);
    return () => clearInterval(timer);
  }, [login]);

  const open = (post?.items ?? []).filter((it) => !it.asset);
  const allTicked = open.length > 0 && open.every((it) => ticked.has(it.index));

  const toggle = (index: number) =>
    setTicked((all) => {
      const next = new Set(all);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });

  const download = async () => {
    if (!post || !ticked.size || busy) return;
    setBusy("download");
    setError(null);
    try {
      const indexes = [...ticked].sort((a, b) => a - b);
      const assets = await apiClient.capcutTemplates.downloadInstagram(
        post.url,
        indexes,
      );
      const byIndex = new Map(indexes.map((index, i) => [index, assets[i]]));
      keep({
        ...post,
        items: post.items.map((it) =>
          byIndex.get(it.index) ? { ...it, asset: byIndex.get(it.index) } : it,
        ),
      });
      setTicked(new Set());
      onDownloaded?.(assets);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void read();
        }}
      >
        <Input
          value={link}
          onChange={(e) => setLink(e.target.value)}
          placeholder={t("placeholder")}
          aria-label={t("placeholder")}
          className="h-9 min-w-0 flex-1"
        />
        <Button
          type="submit"
          size="sm"
          className="h-9 shrink-0"
          disabled={!link.trim() || busy !== null}
        >
          {busy === "read" ? <Spinner className="size-3.5" /> : null}
          {t("read")}
        </Button>
      </form>
      {error ? (
        <p className="text-sm text-red-500 dark:text-red-400">{error}</p>
      ) : null}
      {login ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 p-2.5 dark:border-gray-800 dark:bg-white/[0.03]">
          <InstagramIcon className="size-4 shrink-0 text-gray-500 dark:text-gray-400" />
          <p className="min-w-0 flex-1 text-xs text-gray-600 dark:text-gray-300">
            {login === "open" ? t("loginOpen") : t("loginNeeded")}
          </p>
          {login === "open" ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                void apiClient.capcutTemplates
                  .cancelInstagramLogin()
                  .then(() => setLogin("needed"))
                  .catch(() => undefined)
              }
            >
              <Spinner className="size-3.5" />
              {t("loginCancel")}
            </Button>
          ) : (
            <Button size="sm" onClick={() => void signIn()}>
              {t("login")}
            </Button>
          )}
        </div>
      ) : null}
      {busy === "read" ? (
        <p className="text-xs text-gray-500 dark:text-gray-400">
          {t("reading")}
        </p>
      ) : null}
      {post ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 truncate text-xs text-gray-500 dark:text-gray-400">
              {t("found", {
                count: post.items.length,
                author: post.author ? `@${post.author}` : post.code,
              })}
            </p>
            <div className="flex items-center gap-2">
              {open.length ? (
                <button
                  type="button"
                  onClick={() =>
                    setTicked(
                      allTicked
                        ? new Set()
                        : new Set(open.map((it) => it.index)),
                    )
                  }
                  className="cursor-pointer rounded-lg px-2 py-1 text-xs font-medium text-brand-500 hover:bg-gray-100 dark:text-brand-400 dark:hover:bg-white/[0.06]"
                >
                  {allTicked ? t("untickAll") : t("tickAll")}
                </button>
              ) : null}
              <Button
                size="sm"
                disabled={!ticked.size || busy !== null}
                onClick={() => void download()}
              >
                {busy === "download" ? (
                  <Spinner className="size-3.5" />
                ) : (
                  <DownloadIcon className="size-4" />
                )}
                {t("download", { count: ticked.size })}
              </Button>
            </div>
          </div>
          <div className={listBox(compact)}>
            <ul className={gridOf(compact)}>
              {post.items.map((item) => {
                const asset = item.asset;
                const on = ticked.has(item.index);
                return (
                  <li key={item.index} className="relative">
                    <button
                      type="button"
                      title={asset ? t("pickHint") : t("tickHint")}
                      disabled={busy === "download"}
                      {...(asset
                        ? dragMedia({ kind: "library", fileId: asset.fileId })
                        : {})}
                      onClick={() =>
                        asset ? onPick(asset) : toggle(item.index)
                      }
                      className={cn(
                        "relative block aspect-[4/5] w-full cursor-pointer overflow-hidden rounded-lg border-2 bg-gray-100 transition-colors disabled:cursor-wait dark:bg-gray-900",
                        on
                          ? "border-brand-500"
                          : asset
                            ? "border-green-500/70 hover:border-green-500"
                            : "border-transparent hover:border-brand-300 dark:hover:border-brand-600",
                      )}
                    >
                      <img
                        src={apiClient.capcutTemplates.instagramThumbUrl(
                          post.code,
                          item.index,
                        )}
                        alt={t("itemAlt", { n: item.index + 1 })}
                        loading="lazy"
                        className={cn(
                          "size-full object-cover transition-opacity",
                          on && "opacity-80",
                        )}
                      />
                      <span className="absolute start-1 bottom-1 rounded bg-black/60 px-1 text-[10px] font-medium text-white">
                        {item.index + 1}
                        {item.width ? ` · ${item.width}×${item.height}` : ""}
                      </span>
                      {item.kind === "video" ? (
                        <span className="absolute end-1 bottom-1 flex size-5 items-center justify-center rounded bg-black/60 text-white">
                          <PlayIcon className="size-3" />
                        </span>
                      ) : null}
                      {asset ? (
                        <span className="absolute inset-x-0 top-0 flex items-center gap-1 bg-green-600/85 px-1.5 py-0.5 text-[10px] font-medium text-white">
                          <CheckCircleIcon className="size-3" />
                          {t("downloaded")}
                        </span>
                      ) : null}
                    </button>
                    {!asset ? (
                      <Checkbox
                        checked={on}
                        disabled={busy === "download"}
                        onCheckedChange={() => toggle(item.index)}
                        aria-label={t("itemAlt", { n: item.index + 1 })}
                        className="absolute start-1.5 top-1.5 size-5 bg-white/90 dark:bg-gray-900/90"
                      />
                    ) : null}
                  </li>
                );
              })}
            </ul>
            <p className="text-[11px] text-gray-500 dark:text-gray-400">
              {t("note")}
            </p>
          </div>
        </>
      ) : busy !== "read" ? (
        <p className="text-xs text-gray-500 dark:text-gray-400">{t("intro")}</p>
      ) : null}
    </>
  );
}
