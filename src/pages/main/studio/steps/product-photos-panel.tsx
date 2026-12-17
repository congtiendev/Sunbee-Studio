import { useState, type DragEvent } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import { ImageIcon } from "@/icons";
import { cn } from "@/utils";
import { RunCursors, type RunJob } from "../run-cursors";
import {
  photosBySlot,
  productPhotoPrompt,
  productImagesProblem,
} from "@shared/product-images";
import { bulkPromptText } from "./product-photo-pack";
import {
  AddPhotoButton,
  ImportZipButton,
  PromptDialog,
  PromptPackButton,
  ReferenceStrip,
  SlotCard,
} from "./product-photos-parts";
import type { Photos } from "./use-product-photos";

const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes("Files");

/**
 * A sales video's product photos: title and progress, "Soạn prompt hàng loạt", the prompt zip, "Nhập zip ảnh", the reference
 * photos and the plan button — and, with `cards`, one card per scene that asks for a photo. Photos are added by "Thêm ảnh",
 * by dropping an image or a zip on the panel, or by a ChatGPT prompt. Shown by steps 2 of the image video and of the
 * code video ("Hoạt hình" keeps the cards in its own scene list, so it asks for none). Nothing for a video that needs no photos.
 */
/** What a busy photos panel is doing, for the agent cursors: reading the scenes to plan the photos, or working on the pictures. */
function photoJobs(busy: string | null): RunJob[] {
  const target = ["[data-run=photos]"];
  if (busy === "plan") return [{ id: "plan", name: "Planner", member: 5, targets: target }];
  if (busy === "reference") return [{ id: "upload", name: "Uploader", member: 0, targets: target }];
  return [{ id: "cut", name: "Cutter", member: 3, targets: target }];
}

export default function ProductPhotosPanel({
  photos,
  cards,
}: {
  photos: Photos;
  cards: boolean;
}) {
  const t = useTranslations("videoStudio.productImages");
  const { state } = photos;
  /** The place whose prompt is open. */
  const [promptFor, setPromptFor] = useState<number | null>(null);
  /** Whether the prompts of all the photos are open together. */
  const [bulkOpen, setBulkOpen] = useState(false);
  /** Whether files are being dragged over the panel. */
  const [dragging, setDragging] = useState(false);
  /** The user's choice to open or fold the panel; until then it is open. */
  const [openPref, setOpenPref] = useState<boolean | null>(null);

  if (!state?.required) return null;

  const { images, plan } = state;
  const problem = productImagesProblem(images, plan);
  const slots = plan ? photosBySlot(images, plan.photos.length) : [];
  const extras = plan ? images.filter((i) => !slots.includes(i)) : [];
  const missing = slots.filter((s) => s === null).length;
  const open = openPref ?? true;
  /** One card per scene that asks for a photo (in scene order), whether or not the photo is there yet. */
  const byScene = (plan?.photos ?? [])
    .flatMap((need, slot) => need.scenes.map((scene) => ({ scene, slot })))
    .sort((a, b) => a.scene - b.scene || a.slot - b.slot);
  const busy = photos.busy !== null;

  const onDropPanel = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const files = Array.from(e.dataTransfer?.files ?? []);
    if (files.length > 0 && !busy) void photos.importFiles(files);
  };
  const filled = plan ? plan.photos.length - missing : images.length;
  const references = state.references.length > 0;

  return (
    <>
      <section
        className={cn(
          "relative space-y-4 rounded-xl border-b border-gray-200 pb-5 transition-colors dark:border-gray-800",
          dragging &&
            "bg-brand-50/60 outline-2 -outline-offset-2 outline-brand-500 outline-dashed dark:bg-brand-500/10",
        )}
        onDragOver={(e) => {
          if (!hasFiles(e)) return;
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null))
            setDragging(false);
        }}
        onDrop={onDropPanel}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setOpenPref(!open)}
            aria-expanded={open}
            className="flex min-w-0 items-center gap-3 text-start"
          >
            <span data-run="photos" className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-500 dark:bg-brand-500/10">
              <ImageIcon className="size-5" />
            </span>
            <span className="min-w-0">
              <span className="block text-base font-semibold text-gray-900 dark:text-white/90">
                {t("title")}
              </span>
              <span className="block text-sm text-gray-500 dark:text-gray-400">
                {problem === null
                  ? t("allSet")
                  : plan
                    ? t("missing", { count: missing })
                    : t("required")}
              </span>
            </span>
          </button>
          <div className="flex flex-wrap items-center gap-3">
            {plan && (
              <div className="w-36 space-y-1">
                <p className="text-end text-sm font-semibold text-gray-900 dark:text-white/90">
                  {filled}/{plan.photos.length}
                </p>
                <div className="h-1.5 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-800">
                  <div
                    className={cn(
                      "h-full rounded-full transition-all",
                      missing > 0 ? "bg-amber-500" : "bg-emerald-500",
                    )}
                    style={{
                      width: `${(100 * filled) / Math.max(1, plan.photos.length)}%`,
                    }}
                  />
                </div>
              </div>
            )}
            {plan && (
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => setBulkOpen(true)}
              >
                {t("bulkPrompt")}
              </Button>
            )}
            <PromptPackButton photos={photos} />
            <ImportZipButton photos={photos} />
            {!plan && <AddPhotoButton photos={photos} primary />}
            <Button
              size="sm"
              variant="ghost"
              aria-label={open ? t("fold") : t("unfold")}
              onClick={() => setOpenPref(!open)}
            >
              {open ? t("fold") : t("unfold")}
            </Button>
          </div>
        </div>

        {open && (
          <>
            <p className="max-w-3xl text-sm text-gray-500 dark:text-gray-400">
              {t("hint")} {t("dropHint")}
            </p>

            <ReferenceStrip photos={photos} />

            {state.analyzed ? (
              <div className="flex flex-wrap items-center gap-3 rounded-xl bg-gray-50 px-4 py-3 dark:bg-white/5">
                {state.stale && (
                  <p className="text-sm text-amber-700 dark:text-amber-300">
                    {t("stale")}
                  </p>
                )}
                <Button
                  size="sm"
                  variant={plan ? "outline" : "default"}
                  disabled={busy}
                  onClick={() => void photos.plan()}
                >
                  {photos.busy === "plan" && <Spinner className="size-4" />}
                  {photos.busy === "plan"
                    ? t("planning")
                    : plan
                      ? t("replan")
                      : t("plan")}
                </Button>
              </div>
            ) : (
              <p className="rounded-xl bg-gray-50 px-4 py-3 text-sm text-gray-500 dark:bg-white/5 dark:text-gray-400">
                {t("needAnalysis")}
              </p>
            )}

            {cards &&
              (plan ? (
                <div className="space-y-5">
                  <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    {byScene.map(({ scene, slot }) => (
                      <SlotCard
                        key={`${scene}-${slot}`}
                        image={slots[slot] ?? null}
                        need={plan.photos[slot]!}
                        slot={slot}
                        scene={scene}
                        photos={photos}
                        onPrompt={() => setPromptFor(slot)}
                      />
                    ))}
                  </ul>
                  {extras.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-sm font-medium text-gray-700 dark:text-gray-300">
                        {t("extra")}
                      </p>
                      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                        {extras.map((image) => (
                          <SlotCard
                            key={image.id}
                            image={image}
                            photos={photos}
                          />
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              ) : (
                images.length > 0 && (
                  <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    {images.map((image) => (
                      <SlotCard key={image.id} image={image} photos={photos} />
                    ))}
                  </ul>
                )
              ))}

            {photos.note && !photos.error && (
              <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300">
                {photos.note}
              </p>
            )}
          </>
        )}

        {photos.error && (
          <Alert variant="destructive">
            <AlertDescription>{photos.error}</AlertDescription>
          </Alert>
        )}
        <RunCursors running={busy} jobs={photoJobs(photos.busy)} units={images.length + 3} />
      </section>

      <PromptDialog
        text={
          plan && promptFor !== null && plan.photos[promptFor]
            ? productPhotoPrompt(
                state.product,
                plan.photos[promptFor],
                references,
              )
            : null
        }
        hasReference={references}
        onClose={() => setPromptFor(null)}
      />
      <PromptDialog
        text={
          plan && bulkOpen
            ? bulkPromptText(state.product, plan.photos, references)
            : null
        }
        hasReference={references}
        title={t("bulkTitle")}
        hint={t("bulkHint")}
        rows={18}
        onClose={() => setBulkOpen(false)}
      />
    </>
  );
}
