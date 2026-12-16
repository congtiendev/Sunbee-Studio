import { useRef, useState, type DragEvent as ReactDragEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import {
  CameraIcon,
  CheckIcon,
  ChatIcon,
  ImageIcon,
  PlusIcon,
  TrashBinIcon,
  UploadIcon,
} from "@/icons";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils";
import {
  MAX_PRODUCT_IMAGES,
  MAX_PRODUCT_REFERENCES,
  type ProductPhotoNeed,
  type VideoProductImage,
} from "@shared/product-images";
import { downloadPromptPack } from "./product-photo-pack";
import { IMAGE_FILE, errorMessage, type Photos } from "./use-product-photos";

export const CHECKER =
  "bg-[linear-gradient(45deg,#e5e7eb_25%,transparent_25%),linear-gradient(-45deg,#e5e7eb_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#e5e7eb_75%),linear-gradient(-45deg,transparent_75%,#e5e7eb_75%)] bg-[length:14px_14px] bg-[position:0_0,0_7px,7px_-7px,-7px_0] dark:bg-[linear-gradient(45deg,#2a3441_25%,transparent_25%),linear-gradient(-45deg,#2a3441_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#2a3441_75%),linear-gradient(-45deg,transparent_75%,#2a3441_75%)]";

/**
 * One place for a product photo, as a card: the picture on a checkerboard (so a removed background shows), what the
 * photo is for and which scenes use it, and the actions that fit its state (add / write a ChatGPT prompt when empty;
 * cut the background / delete when filled). A photo no scene asked for has no `need`.
 */
export function SlotCard({
  image,
  need,
  slot,
  scene,
  photos,
  onPrompt,
  compact,
}: {
  /** A small tile (picture, name, icon buttons), like the tiles of the other world pictures. */
  compact?: boolean;
  image: VideoProductImage | null;
  need?: ProductPhotoNeed;
  slot?: number;
  /** The scene this card is laid out under: the photo shown for it (a photo shared by scenes shows under each). */
  scene?: number;
  photos: Photos;
  onPrompt?: () => void;
}) {
  const t = useTranslations("videoStudio.productImages");
  const working = image !== null && photos.busy === image.id;
  const [over, setOver] = useState(false);
  /** An image dropped on an empty place goes there; a zip or several files are laid by their names. */
  const onDrop = (e: ReactDragEvent) => {
    setOver(false);
    if (image || photos.busy !== null) return;
    e.preventDefault();
    e.stopPropagation();
    const files = Array.from(e.dataTransfer.files);
    const [only] = files;
    if (
      only &&
      files.length === 1 &&
      IMAGE_FILE.test(only.name) &&
      slot !== undefined
    )
      void photos.add([only], slot);
    else if (files.length > 0) void photos.importFiles(files);
  };
  if (compact) {
    return (
      <li
        onDragOver={(e) => {
          if (image || !e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          e.stopPropagation();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        className={cn(
          "flex min-w-0 flex-col overflow-hidden rounded-lg border",
          image
            ? "border-gray-200 dark:border-gray-800"
            : "border-dashed border-gray-300 dark:border-gray-700",
          over && "border-brand-500 ring-2 ring-brand-500/40",
        )}
      >
        <div
          className={cn(
            "relative flex aspect-4/3 items-center justify-center",
            image ? cn(CHECKER, "p-2") : "flex-col gap-2 text-gray-400",
          )}
        >
          {image ? (
            <img
              src={apiClient.videos.productImages.fileUrl(image.fileId)}
              alt={image.name}
              className="size-full object-contain"
            />
          ) : (
            <>
              <CameraIcon className="size-6" />
              <span className="text-xs">{t("empty")}</span>
            </>
          )}
          {working && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/40">
              <Spinner className="size-5 text-white" />
            </div>
          )}
        </div>
        <div className="space-y-1.5 p-2">
          <p
            className="line-clamp-3 text-xs leading-snug text-gray-700 dark:text-gray-300"
            title={need?.reason}
          >
            {need?.label ?? image?.name}
          </p>
          <div className="flex flex-wrap gap-1 text-[11px]">
            <span className="rounded bg-gray-100 px-1.5 py-0.5 text-gray-600 dark:bg-white/10 dark:text-gray-300">
              {t("tagPhoto")}
            </span>
            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
              {t("tagReal")}
            </span>
            {image?.cutout && (
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                {t("tagCutout")}
              </span>
            )}
            {need && need.scenes.length > 1 && scene !== undefined && (
              <span className="rounded bg-gray-100 px-1.5 py-0.5 text-gray-600 dark:bg-white/10 dark:text-gray-300">
                {t("sharedWith", {
                  scenes: need.scenes.filter((n) => n !== scene).join(", "),
                })}
              </span>
            )}
          </div>
          <div className="flex gap-1 pt-0.5">
            {image ? (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 flex-1 px-2 text-xs"
                  disabled={photos.busy !== null}
                  onClick={() =>
                    void (image.cutout
                      ? photos.restore(image)
                      : photos.cutOut(image))
                  }
                >
                  {image.cutout
                    ? t("restoreBackground")
                    : t("removeBackground")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 px-2"
                  aria-label={t("remove")}
                  title={t("remove")}
                  disabled={photos.busy !== null}
                  onClick={() => void photos.remove(image)}
                >
                  <TrashBinIcon className="size-3.5" />
                </Button>
              </>
            ) : (
              <>
                <AddPhotoButton photos={photos} slot={slot} primary fill />
                {onPrompt && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2"
                    aria-label={t("makePrompt")}
                    title={t("makePrompt")}
                    onClick={onPrompt}
                  >
                    <ChatIcon className="size-3.5" />
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
      </li>
    );
  }
  return (
    <li
      onDragOver={(e) => {
        if (image || !e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        e.stopPropagation();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
      className={cn(
        "flex flex-col overflow-hidden rounded-2xl border bg-white shadow-theme-xs dark:bg-white/[0.03]",
        image
          ? "border-gray-200 dark:border-gray-800"
          : "border-dashed border-amber-300 dark:border-amber-500/40",
        over &&
          "border-brand-500 ring-2 ring-brand-500/40 dark:border-brand-500",
      )}
    >
      <div
        className={cn(
          "relative border-b border-gray-100 dark:border-gray-800",
          image
            ? cn(CHECKER, "aspect-4/3")
            : "flex aspect-video flex-col items-center justify-center gap-2 bg-amber-50/60 text-amber-700 dark:bg-amber-500/5 dark:text-amber-300",
        )}
      >
        {image ? (
          <img
            src={apiClient.videos.productImages.fileUrl(image.fileId)}
            alt={image.name}
            className="size-full object-contain p-2"
          />
        ) : (
          <>
            <ImageIcon className="size-9 opacity-70" />
            <span className="text-xs font-medium">{t("empty")}</span>
          </>
        )}
        {working && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/40">
            <Spinner className="size-6 text-white" />
          </div>
        )}
        {need && (
          <span
            className={cn(
              "absolute start-2 top-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
              image ? "bg-emerald-600 text-white" : "bg-amber-500 text-white",
            )}
          >
            {image && <CheckIcon className="size-3" />}
            {image ? t("filled") : t("missingTag")}
          </span>
        )}
        {image?.cutout && (
          <span className="absolute end-2 top-2 rounded-full bg-black/65 px-2 py-0.5 text-[11px] font-medium text-white">
            {t("noBackground")}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-3 p-3.5">
        <div className="space-y-1.5">
          <p
            className="text-sm font-semibold text-gray-900 dark:text-white/90"
            title={need?.reason}
          >
            {scene !== undefined
              ? t("scene", { n: scene })
              : (need?.label ?? image?.name)}
          </p>
          {need && scene !== undefined && (
            <p className="text-xs text-gray-600 dark:text-gray-400">
              {need.label}
            </p>
          )}
          {need && (
            <p className="inline-flex rounded-md bg-gray-100 px-2 py-0.5 text-xs text-gray-600 dark:bg-white/5 dark:text-gray-400">
              {scene !== undefined
                ? need.scenes.length > 1
                  ? t("sharedWith", {
                      scenes: need.scenes.filter((n) => n !== scene).join(", "),
                    })
                  : t("onlyHere")
                : t("scenes", { scenes: need.scenes.join(", ") })}
            </p>
          )}
        </div>

        <div className="mt-auto flex flex-col gap-2">
          {image ? (
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                className="flex-1"
                disabled={photos.busy !== null}
                onClick={() =>
                  void (image.cutout
                    ? photos.restore(image)
                    : photos.cutOut(image))
                }
              >
                {working && <Spinner className="size-4" />}
                {image.cutout ? t("restoreBackground") : t("removeBackground")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                aria-label={t("remove")}
                title={t("remove")}
                disabled={photos.busy !== null}
                onClick={() => void photos.remove(image)}
              >
                <TrashBinIcon className="size-4" />
              </Button>
            </div>
          ) : (
            <>
              <AddPhotoButton photos={photos} slot={slot} primary fill />
              {onPrompt && (
                <Button size="sm" variant="ghost" onClick={onPrompt}>
                  <ChatIcon className="size-4" />
                  {t("makePrompt")}
                </Button>
              )}
            </>
          )}
        </div>
      </div>
    </li>
  );
}

/** The button that opens the file picker and hands back the images chosen. */
export function AddPhotoButton({
  photos,
  slot,
  primary,
  fill,
  disabled,
}: {
  photos: Photos;
  slot?: number;
  primary?: boolean;
  /** Takes the whole width of its parent. */
  fill?: boolean;
  disabled?: boolean;
}) {
  const t = useTranslations("videoStudio.productImages");
  const input = useRef<HTMLInputElement>(null);
  const adding = photos.busy === "add";
  const onPick = (list: FileList | null, room: number) => {
    const files = Array.from(list ?? []);
    if (input.current) input.current.value = "";
    const bad = files.find((f) => !f.type.startsWith("image/"));
    if (bad) {
      photos.fail(t("notImage", { name: bad.name }));
      return;
    }
    if (files.length > 0)
      void photos.add(files.slice(0, Math.max(0, room)), slot);
  };
  const room = MAX_PRODUCT_IMAGES - (photos.state?.images.length ?? 0);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple={slot === undefined}
        hidden
        onChange={(e) => onPick(e.target.files, slot === undefined ? room : 1)}
      />
      <Button
        size="sm"
        variant={primary ? "default" : "outline"}
        className={fill ? "w-full" : undefined}
        disabled={disabled || photos.busy !== null || room <= 0}
        onClick={() => input.current?.click()}
      >
        {adding ? (
          <Spinner className="size-4" />
        ) : (
          <PlusIcon className="size-4" />
        )}
        {adding ? t("adding") : t("add")}
      </Button>
    </>
  );
}

/** Picks a zip (or several images) and lays them into the places by file name. */
export function ImportZipButton({ photos }: { photos: Photos }) {
  const t = useTranslations("videoStudio.productImages");
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".zip,application/zip,image/*"
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (input.current) input.current.value = "";
          if (files.length > 0) void photos.importFiles(files);
        }}
      />
      <Button
        size="sm"
        variant="outline"
        title={t("importHint")}
        disabled={photos.busy !== null}
        onClick={() => input.current?.click()}
      >
        {photos.busy === "add" ? (
          <Spinner className="size-4" />
        ) : (
          <UploadIcon className="size-4" />
        )}
        {t("import")}
      </Button>
    </>
  );
}

/** The prompt for a photo the user doesn't have: copied into ChatGPT, whose picture is then added to the same place. */
export function PromptDialog({
  text,
  hasReference,
  onClose,
  title,
  hint,
  rows = 9,
}: {
  /** The prompt; null = closed. */
  text: string | null;
  hasReference: boolean;
  onClose: () => void;
  /** Replaces the one-prompt title and hint (the bulk dialog). */
  title?: string;
  hint?: string;
  rows?: number;
}) {
  const t = useTranslations("videoStudio.productImages");
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    if (text === null) return;
    await navigator.clipboard.writeText(text);
    setCopied(true);
  };
  return (
    <Dialog
      open={text !== null}
      onOpenChange={(open) => {
        if (!open) {
          setCopied(false);
          onClose();
        }
      }}
    >
      <DialogContent className={rows > 9 ? "sm:max-w-3xl" : "sm:max-w-xl"}>
        <DialogHeader>
          <DialogTitle>{title ?? t("promptTitle")}</DialogTitle>
          <DialogDescription>
            {hint ??
              (hasReference ? t("promptHintReference") : t("promptHint"))}
          </DialogDescription>
        </DialogHeader>
        <Textarea readOnly rows={rows} value={text ?? ""} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("close")}
          </Button>
          <Button onClick={() => void copy()}>
            {copied ? t("copied") : t("copy")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The user's own photos of the product (any background, a hand holding it is fine): a small strip with a thumbnail each and
 * a button to add more. They are attached to the ChatGPT prompts so the cutouts keep the same product; they fill no place
 * and never go into the video.
 */
export function ReferenceStrip({ photos }: { photos: Photos }) {
  const t = useTranslations("videoStudio.productImages");
  const input = useRef<HTMLInputElement>(null);
  const references = photos.state?.references ?? [];
  const adding = photos.busy === "reference";
  const room = MAX_PRODUCT_REFERENCES - references.length;
  return (
    <div className="space-y-2 rounded-xl bg-gray-50 px-4 py-3 dark:bg-white/5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-gray-800 dark:text-white/90">
            {t("refTitle")}{" "}
            <span className="text-gray-500 dark:text-gray-400">
              {references.length}/{MAX_PRODUCT_REFERENCES}
            </span>
          </p>
          <p className="max-w-3xl text-xs text-gray-500 dark:text-gray-400">
            {t("refHint", { max: MAX_PRODUCT_REFERENCES })}
          </p>
        </div>
        <input
          ref={input}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            if (input.current) input.current.value = "";
            const bad = files.find((f) => !f.type.startsWith("image/"));
            if (bad) {
              photos.fail(t("notImage", { name: bad.name }));
              return;
            }
            if (files.length > 0) void photos.addReference(files);
          }}
        />
        <Button
          size="sm"
          variant="outline"
          disabled={photos.busy !== null || room <= 0}
          onClick={() => input.current?.click()}
        >
          {adding ? (
            <Spinner className="size-4" />
          ) : (
            <UploadIcon className="size-4" />
          )}
          {adding ? t("refAdding") : t("refAdd")}
        </Button>
      </div>
      {references.length > 0 ? (
        <ul className="flex flex-wrap gap-3">
          {references.map((image) => (
            <li
              key={image.id}
              className="group relative size-20 overflow-hidden rounded-lg border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900"
            >
              <img
                src={apiClient.videos.productImages.fileUrl(image.fileId)}
                alt={image.name}
                className="size-full object-contain"
              />
              <button
                type="button"
                aria-label={t("remove")}
                title={t("remove")}
                disabled={photos.busy !== null}
                onClick={() => void photos.remove(image)}
                className="absolute end-1 top-1 hidden rounded-md bg-black/60 p-1 text-white group-hover:block disabled:opacity-50"
              >
                <TrashBinIcon className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-gray-400">{t("refNone")}</p>
      )}
    </div>
  );
}

/** Downloads the prompt zip: the guide, every prompt and the reference photos to drag into ChatGPT. */
export function PromptPackButton({ photos }: { photos: Photos }) {
  const t = useTranslations("videoStudio.productImages");
  const [packing, setPacking] = useState(false);
  const state = photos.state;
  const plan = state?.plan ?? null;
  return (
    <Button
      size="sm"
      variant="outline"
      title={plan ? t("packHint") : t("needPlanForPrompts")}
      disabled={!plan || !state || packing || photos.busy !== null}
      onClick={() => {
        if (!plan || !state) return;
        setPacking(true);
        downloadPromptPack(state.product, plan.photos, state.references)
          .catch((err: unknown) => photos.fail(errorMessage(err)))
          .finally(() => setPacking(false));
      }}
    >
      {packing ? (
        <Spinner className="size-4" />
      ) : (
        <ChatIcon className="size-4" />
      )}
      {packing ? t("packing") : t("packZip")}
    </Button>
  );
}
