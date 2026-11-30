import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import { CheckIcon, MusicIcon, PlusIcon, TrashBinIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils";
import {
  BACKGROUND_GROUPS,
  backgroundGroupOf,
  backgroundGroupTag,
  type BackdropOffer,
  type BackgroundGroup,
} from "@shared/threads-video";
import type { LibraryAsset } from "@shared/types";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { GlassPauseIcon, GlassPlayIcon } from "../player-icons";

/** What the picker chooses: a looping clip behind the cards, or the music under the voice. */
export type PickerKind = "background" | "music";

/** The library folder and the tag an upload gets, per kind (see `server/modules/assets/folders.ts`). */
export const PICKER_FOLDER: Record<
  PickerKind,
  { folder: string; tag: string }
> = {
  background: { folder: "background", tag: "video-nen" },
  music: { folder: "music", tag: "nhac-nen" },
};

const errorMessage = (err: unknown) =>
  err instanceof Error ? err.message : String(err);

/**
 * Picks the backdrop clip or the music of a video from its own folder of the library ("Video nền", "Nhạc nền"), never
 * the whole library: clips as 9:16 tiles that play when the pointer is on them, tracks as rows to listen to. A new file
 * can be put straight into the folder from here, and is picked at once.
 */
export function LibraryPicker({
  kind,
  open,
  onOpenChange,
  items,
  value,
  onPick,
  onUploaded,
  onRemoved,
}: {
  kind: PickerKind;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The folder's items (null while they load). */
  items: LibraryAsset[] | null;
  /** The picked file id. */
  value: string | undefined;
  onPick: (fileId: string | undefined) => void;
  /** A file was put into the folder: the list gets it. */
  onUploaded: (asset: LibraryAsset) => void;
  /** An item was deleted from the library: the list drops it. */
  onRemoved: (asset: LibraryAsset) => void;
}) {
  const t = useTranslations("threadsVideo.make.cards.picker");
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The backdrops' group shown ("all" = every clip); a clip put in from here joins it.
  const [group, setGroup] = useState<BackgroundGroup | "all">("all");
  // The clips offered online (only their thumbnails are on this machine): downloaded into the folder when picked.
  const [offers, setOffers] = useState<BackdropOffer[] | null>(null);
  const [installing, setInstalling] = useState<string | null>(null);
  const [offersShown, setOffersShown] = useState(OFFERS_PAGE);
  useEffect(() => {
    if (!open || kind !== "background" || offers !== null) return;
    let active = true;
    apiClient.threadsVideo.backdrops.catalog().then(
      (list) => active && setOffers(list),
      () => active && setOffers([]),
    );
    return () => {
      active = false;
    };
  }, [open, kind, offers]);
  const groups = useMemo(() => {
    const count = new Map<BackgroundGroup, number>();
    for (const clip of items ?? []) {
      const g = backgroundGroupOf(clip.tags);
      count.set(g, (count.get(g) ?? 0) + 1);
    }
    for (const offer of offers ?? [])
      count.set(offer.group, (count.get(offer.group) ?? 0) + 1);
    return count;
  }, [items, offers]);
  const shown =
    kind === "background" && group !== "all"
      ? (items ?? []).filter((clip) => backgroundGroupOf(clip.tags) === group)
      : items;
  const offered = (offers ?? []).filter(
    (o) => group === "all" || o.group === group,
  );
  // Deleting: a library clip after "are you sure?" (its file goes too); a catalog clip at once (it is only a link).
  const [removing, setRemoving] = useState<LibraryAsset | null>(null);
  const dropOffer = (offer: BackdropOffer) => {
    setOffers((list) => (list ?? []).filter((o) => o.id !== offer.id));
    apiClient.threadsVideo.backdrops
      .remove(offer.id)
      .catch((err: unknown) => setError(errorMessage(err)));
  };
  const install = async (offer: BackdropOffer) => {
    if (installing) return;
    setInstalling(offer.id);
    setError(null);
    try {
      const asset = await apiClient.threadsVideo.backdrops.install(offer.id);
      setOffers((list) => (list ?? []).filter((o) => o.id !== offer.id));
      onUploaded(asset);
      pick(asset.fileId);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setInstalling(null);
    }
  };

  const upload = async (file: File) => {
    setUploading(true);
    setError(null);
    try {
      const tags = [PICKER_FOLDER[kind].tag];
      if (kind === "background" && group !== "all" && group !== "other")
        tags.push(backgroundGroupTag(group));
      const asset = await apiClient.assets.library.upload(file, {
        tags: tags.join(","),
      });
      onUploaded(asset);
      onPick(asset.fileId);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setUploading(false);
    }
  };
  const pick = (fileId: string | undefined) => {
    onPick(fileId);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85dvh] w-full flex-col gap-4 border border-[#2E2E2E] bg-[#161616] p-5 sm:max-w-2xl dark:bg-[#161616]">
        <div className="pe-8">
          <DialogTitle className="text-base font-semibold text-[#F2F2F2]">
            {t(`${kind}.title`)}
          </DialogTitle>
          <DialogDescription className="mt-1 text-xs text-[#8A8A8A]">
            {t(`${kind}.hint`)}
          </DialogDescription>
        </div>
        <input
          ref={input}
          type="file"
          hidden
          accept={kind === "background" ? "video/*" : "audio/*"}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void upload(file);
          }}
        />
        {kind === "background" && (
          <div className="flex flex-wrap gap-1.5">
            {(["all", ...BACKGROUND_GROUPS, "other"] as const).map((g) => {
              const count =
                g === "all"
                  ? (items?.length ?? 0) + (offers?.length ?? 0)
                  : (groups.get(g) ?? 0);
              if (g !== "all" && count === 0) return null; // Empty groups (the ones dropped 30/11) are not offered.
              return (
                <button
                  key={g}
                  type="button"
                  onClick={() => {
                    setGroup(g);
                    setOffersShown(OFFERS_PAGE);
                  }}
                  className={cn(
                    "cursor-pointer rounded-full border px-3 py-1 text-xs transition-colors",
                    group === g
                      ? "border-[#4BA3FF] bg-[#4BA3FF]/15 text-[#F2F2F2]"
                      : "border-[#2E2E2E] text-[#A8A8A8] hover:border-[#4A4A4A] hover:text-[#F2F2F2]",
                  )}
                >
                  {t(`background.groups.${g}`)}
                  <span className="ms-1 text-[#6E6E6E]">{count}</span>
                </button>
              );
            })}
          </div>
        )}
        {error && (
          <p className="rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-500 dark:text-red-400">
            {error}
          </p>
        )}
        <div className="-me-2 custom-scrollbar min-h-0 flex-1 overflow-y-auto pe-2">
          {items === null ? (
            <div className="grid place-items-center py-16">
              <Spinner />
            </div>
          ) : kind === "background" ? (
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
              <NoneTile
                picked={!value}
                label={t("none")}
                onClick={() => pick(undefined)}
              />
              {(shown ?? []).map((clip) => (
                <Removable
                  key={clip.id}
                  label={t("remove")}
                  onRemove={() => setRemoving(clip)}
                >
                  <ClipTile
                    clip={clip}
                    picked={value === clip.fileId}
                    onClick={() => pick(clip.fileId)}
                  />
                </Removable>
              ))}
              <AddTile
                busy={uploading}
                label={t("background.upload")}
                onClick={() => input.current?.click()}
                tall
              />
              {offered.length > 0 && (
                <p className="col-span-full mt-2 text-[11px] text-[#8A8A8A]">
                  {t("background.online", { count: offered.length })}
                </p>
              )}
              {offered.slice(0, offersShown).map((offer) => (
                <Removable
                  key={offer.id}
                  label={t("remove")}
                  onRemove={() => dropOffer(offer)}
                >
                  <OfferTile
                    offer={offer}
                    busy={installing === offer.id}
                    disabled={installing !== null}
                    onClick={() => void install(offer)}
                  />
                </Removable>
              ))}
              {offered.length > offersShown && (
                <button
                  type="button"
                  onClick={() => setOffersShown((n) => n + OFFERS_PAGE)}
                  className="col-span-full cursor-pointer rounded-xl border border-[#2E2E2E] py-2 text-xs text-[#B5B5B5] hover:border-[#4A4A4A] hover:text-white"
                >
                  {t("background.more", {
                    count: offered.length - offersShown,
                  })}
                </button>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              <TrackRow
                name={t("none")}
                picked={!value}
                onClick={() => pick(undefined)}
              />
              {items.map((track) => (
                <TrackRow
                  key={track.id}
                  name={track.name}
                  src={`/api/files/${track.fileId}`}
                  picked={value === track.fileId}
                  onClick={() => pick(track.fileId)}
                  listen={t("music.listen")}
                />
              ))}
              <AddTile
                busy={uploading}
                label={t("music.upload")}
                onClick={() => input.current?.click()}
              />
            </div>
          )}
          {items && items.length === 0 && (
            <p className="mt-3 text-center text-xs text-[#8A8A8A]">
              {t(`${kind}.empty`)}
            </p>
          )}
        </div>
      </DialogContent>
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(next) => !next && setRemoving(null)}
        title={t("removeTitle")}
        description={t("removeHint", { name: removing?.name ?? "" })}
        confirmLabel={t("remove")}
        onConfirm={async () => {
          if (!removing) return;
          await apiClient.assets.library.delete(removing.id);
          // The clip in use goes with it: the video falls back to no backdrop.
          if (value === removing.fileId) onPick(undefined);
          onRemoved(removing);
          setRemoving(null);
        }}
      />
    </Dialog>
  );
}

/** A tile with a small delete mark in its corner, shown while the pointer is on it. */
function Removable({
  label,
  onRemove,
  children,
}: {
  label: string;
  onRemove: () => void;
  children: ReactNode;
}) {
  return (
    <div className="group relative">
      {children}
      <button
        type="button"
        title={label}
        aria-label={label}
        onClick={onRemove}
        className="absolute end-2 bottom-9 z-20 grid size-6 cursor-pointer place-items-center rounded-full bg-black/70 text-white opacity-0 transition-opacity group-hover:opacity-100 hover:bg-red-500 focus-visible:opacity-100"
      >
        <TrashBinIcon className="size-3.5" />
      </button>
    </div>
  );
}

const TILE =
  "relative block w-full cursor-pointer overflow-hidden rounded-xl border outline-none transition-[border-color,transform] duration-150 focus-visible:ring-2 focus-visible:ring-[#4BA3FF]";
const tileBorder = (picked: boolean) =>
  picked
    ? "border-[#4BA3FF] shadow-[0_0_0_1px_#4BA3FF]"
    : "border-[#2E2E2E] hover:border-[#4A4A4A]";

function PickedMark() {
  return (
    <span className="absolute end-2 top-2 z-10 grid size-5 place-items-center rounded-full bg-[#4BA3FF] text-white shadow">
      <CheckIcon className="size-3" />
    </span>
  );
}

/** A clip as a 9:16 tile: its first second, playing (muted) while the pointer is on it. */
function ClipTile({
  clip,
  picked,
  onClick,
}: {
  clip: LibraryAsset;
  picked: boolean;
  onClick: () => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  return (
    <button
      type="button"
      onClick={onClick}
      onPointerEnter={() => void ref.current?.play().catch(() => undefined)}
      onPointerLeave={() => ref.current?.pause()}
      className={cn(TILE, tileBorder(picked), "aspect-[9/16] bg-black")}
    >
      <video
        ref={ref}
        src={`/api/files/${clip.fileId}#t=0.5`}
        muted
        loop
        playsInline
        preload="metadata"
        className="absolute inset-0 size-full object-cover"
      />
      {picked && <PickedMark />}
      <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/80 to-transparent px-2 pt-6 pb-1.5 text-start text-[11px] font-medium text-white">
        {clip.name}
      </span>
    </button>
  );
}

/** How many clips of the online catalog show at a time (the rest behind "more"). */
const OFFERS_PAGE = 24;

/**
 * A clip of the online catalog: its thumbnail (kept on this machine), the source's small copy playing while the pointer
 * is on it (not stored), a cloud mark; a click downloads it into the folder and picks it.
 */
function OfferTile({
  offer,
  busy,
  disabled,
  onClick,
}: {
  offer: BackdropOffer;
  busy: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  const t = useTranslations("threadsVideo.make.cards.picker");
  const [hover, setHover] = useState(false);
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
      title={offer.description ?? offer.title}
      className={cn(
        TILE,
        tileBorder(false),
        "aspect-[9/16] bg-black disabled:cursor-wait",
      )}
    >
      <img
        src={apiClient.threadsVideo.backdrops.thumbUrl(offer.id)}
        alt=""
        loading="lazy"
        className="absolute inset-0 size-full object-cover"
      />
      {hover && (
        <video
          src={offer.preview}
          autoPlay
          muted
          loop
          playsInline
          className="absolute inset-0 size-full object-cover"
        />
      )}
      <span className="absolute start-2 top-2 rounded-full bg-black/55 px-1.5 py-0.5 text-[9px] font-medium tracking-wide text-white/85">
        {t("background.download")}
      </span>
      {busy && (
        <span className="absolute inset-0 grid place-items-center bg-black/55">
          <Spinner className="size-5" />
        </span>
      )}
      <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/80 to-transparent px-2 pt-6 pb-1.5 text-start text-[11px] font-medium text-white">
        {offer.name ?? offer.title}
      </span>
    </button>
  );
}

function NoneTile({
  picked,
  label,
  onClick,
}: {
  picked: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        TILE,
        tileBorder(picked),
        "grid aspect-[9/16] place-items-center bg-[radial-gradient(120%_60%_at_20%_80%,#1f6f5c_0%,transparent_60%),radial-gradient(90%_55%_at_85%_20%,#3b3f9c_0%,transparent_60%),linear-gradient(180deg,#141c2e,#0c1a1d)]",
      )}
    >
      {picked && <PickedMark />}
      <span className="rounded-full bg-black/40 px-2.5 py-1 text-[11px] font-medium text-white/90">
        {label}
      </span>
    </button>
  );
}

function AddTile({
  busy,
  label,
  onClick,
  tall = false,
}: {
  busy: boolean;
  label: string;
  onClick: () => void;
  tall?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={busy}
      onClick={onClick}
      className={cn(
        TILE,
        "flex items-center justify-center gap-2 border-dashed border-[#3A3A3A] text-xs font-medium text-[#B5B5B5] hover:border-[#4BA3FF] hover:text-white disabled:cursor-wait",
        tall ? "aspect-[9/16] flex-col" : "py-3",
      )}
    >
      {busy ? <Spinner className="size-4" /> : <PlusIcon className="size-4" />}
      {label}
    </button>
  );
}

/** A track: listen to it with the round button, pick it with the row. */
function TrackRow({
  name,
  src,
  picked,
  onClick,
  listen,
}: {
  name: string;
  src?: string;
  picked: boolean;
  onClick: () => void;
  listen?: string;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  useEffect(() => () => audio.current?.pause(), []);
  return (
    <div
      className={cn(
        "flex items-center gap-3 rounded-xl border px-3 py-2.5 transition-colors",
        picked
          ? "border-[#4BA3FF] bg-[#4BA3FF]/10"
          : "border-[#2E2E2E] hover:border-[#4A4A4A] hover:bg-white/[0.03]",
      )}
    >
      {src ? (
        <button
          type="button"
          title={listen}
          aria-label={listen}
          onClick={() => {
            const el = audio.current;
            if (!el) return;
            if (el.paused) void el.play().catch(() => undefined);
            else el.pause();
          }}
          className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
        >
          {playing ? (
            <GlassPauseIcon className="size-3.5" />
          ) : (
            <GlassPlayIcon className="ms-px size-3.5" />
          )}
          <audio
            ref={audio}
            src={src}
            preload="none"
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onEnded={() => setPlaying(false)}
          />
        </button>
      ) : (
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white/5 text-[#8A8A8A]">
          <MusicIcon className="size-3.5" />
        </span>
      )}
      <button
        type="button"
        onClick={onClick}
        className="min-w-0 flex-1 cursor-pointer truncate text-start text-[13px] text-[#E5E5E5] outline-none"
      >
        {name}
      </button>
      {picked && (
        <span className="grid size-5 shrink-0 place-items-center rounded-full bg-[#4BA3FF] text-white">
          <CheckIcon className="size-3" />
        </span>
      )}
    </div>
  );
}
