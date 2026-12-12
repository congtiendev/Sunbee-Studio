import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import {
  CameraIcon,
  FolderIcon,
  InstagramIcon,
  LayerIcon,
  UploadIcon,
} from "@/icons";
import { cn } from "@/utils";
import { useRef, useState, type ReactNode } from "react";
import {
  FreePhotos,
  FreeVideos,
  InstagramPictures,
  LibraryPictures,
} from "./pick-picture-dialog";
import { uploadSlotPicture } from "./slot-picture";

type Source = "library" | "photos" | "videos" | "instagram";

/**
 * The editor's left panel (4/12/2026, the user: "the left sidebar holds the media library, drag into the iPhone or the
 * right sidebar"): the library (no studio projects' pictures), the free background photos and videos, and an upload.
 * Every tile drags onto a slot or the phone (`media-drag.ts`); a click puts it in the first empty slot.
 */
export function MediaPanel({
  onPick,
}: {
  /** A library file to put in a slot (a click on a tile, or an upload). */
  onPick: (fileId: string) => void;
}) {
  const t = useTranslations("capcutTemplates");
  const [source, setSource] = useState<Source>("library");
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      onPick((await uploadSlotPicture(file)).fileId);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const tabs: { key: Source; label: string; icon: ReactNode }[] = [
    {
      key: "library",
      label: t("media.library"),
      icon: <FolderIcon className="size-5" />,
    },
    {
      key: "photos",
      label: t("media.photos"),
      icon: <CameraIcon className="size-5" />,
    },
    {
      key: "videos",
      label: t("media.videos"),
      icon: <LayerIcon className="size-5" />,
    },
    {
      key: "instagram",
      label: t("media.instagram"),
      icon: <InstagramIcon className="size-5" />,
    },
  ];

  return (
    <aside className="flex min-h-0 shrink-0 border-b border-[#262626] bg-[#161616] lg:w-[22rem] lg:border-e lg:border-b-0 2xl:w-[24rem]">
      {/* Icon rail */}
      <nav className="flex w-16 shrink-0 flex-col items-stretch gap-1 border-e border-[#262626] bg-[#121212] py-2">
        {tabs.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setSource(item.key)}
            className={cn(
              "relative mx-1.5 flex cursor-pointer flex-col items-center gap-1 rounded-lg py-2 text-[10px] font-medium transition-colors",
              source === item.key
                ? "bg-white/[0.08] text-white"
                : "text-[#8A8A8A] hover:bg-white/[0.04] hover:text-[#D4D4D4]",
            )}
          >
            {source === item.key ? (
              <span className="absolute inset-y-2 -start-1.5 w-0.5 rounded-full bg-[#2D8CEB]" />
            ) : null}
            {item.icon}
            {item.label}
          </button>
        ))}
        <input
          ref={fileInput}
          type="file"
          accept="image/*,video/*"
          className="hidden"
          onChange={(e) => void upload(e.target.files?.[0])}
        />
        <button
          type="button"
          disabled={uploading}
          onClick={() => fileInput.current?.click()}
          className="mx-1.5 mt-auto flex cursor-pointer flex-col items-center gap-1 rounded-lg py-2 text-[10px] font-medium text-[#8A8A8A] transition-colors hover:bg-white/[0.04] hover:text-white disabled:opacity-40"
        >
          {uploading ? (
            <Spinner className="size-5" />
          ) : (
            <UploadIcon className="size-5" />
          )}
          {t("media.upload")}
        </button>
      </nav>

      {/* The chosen source */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-10 shrink-0 items-center border-b border-[#262626] px-3 text-[11px] font-semibold tracking-wide text-[#8A8A8A] uppercase">
          {tabs.find((x) => x.key === source)?.label}
        </div>
        <p className="shrink-0 px-3 pt-2 text-[11px] leading-snug text-[#6A6A6A]">
          {t("media.hint")}
        </p>
        {error ? (
          <p className="shrink-0 px-3 pt-1 text-xs text-red-400">{error}</p>
        ) : null}
        <div className="flex min-h-0 flex-1 flex-col gap-2 p-3">
          {source === "library" ? (
            <LibraryPictures compact onPick={(a) => onPick(a.fileId)} />
          ) : null}
          {source === "photos" ? (
            <FreePhotos compact onPick={(a) => onPick(a.fileId)} />
          ) : null}
          {source === "videos" ? (
            <FreeVideos compact onPick={(a) => onPick(a.fileId)} />
          ) : null}
          {source === "instagram" ? (
            <InstagramPictures compact onPick={(a) => onPick(a.fileId)} />
          ) : null}
        </div>
      </div>
    </aside>
  );
}
