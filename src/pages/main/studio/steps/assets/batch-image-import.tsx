import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import { UploadIcon, XIcon } from "@/icons";
import { RowActionButton } from "@/pages/main/library/sound-effects/sound-row";
import { cn } from "@/utils";
import JSZip from "jszip";
import { importProblemOf, type ImportProblem } from "@shared/import-check";
import { packRangeOf } from "@shared/pack-range";
import type { SelectionBatch } from "@shared/types";
import { useEffect, useRef, useState } from "react";
import { gridCodesOf, splitIconGrid } from "./split-grid";

/** What a pack made for scenes other than the dialog's is matched against (the codes count within the pack's range). */
export interface PackTargets {
  targets: ImportTarget[];
  imported: ReadonlySet<string>;
  onAssign: (key: string, file: File, batchId?: string) => Promise<void>;
  /** The scene a code belongs to (the first scene that shows it): a picture in the pack's "canh-N" folder must match. */
  sceneOf: (key: string) => number | undefined;
}

export interface ImportTarget {
  /** The request's code (p1, p2…). */
  key: string;
  /** e.g. "p3 · Cảnh 4, 9". */
  label: string;
  /** What the picture is (whole frame or cutout) — a whole-frame background must be frame-shaped. */
  layer?: "scene" | "cutout";
  /** What the picture is of, shown beside the image before it is set. */
  description?: string;
}

/** A matched image waiting for the user's look before it is set. */
interface PlannedImport {
  key: string;
  image: { name: string; file: File };
  target: ImportTarget;
  /** The picture already has an image: this would replace it. */
  overwrites: boolean;
  /** What is wrong with the image for this picture (it cannot be set). */
  problem: ImportProblem | null;
  previewUrl: string;
}

/** The pixel size of an image file (null when the browser cannot read it). */
async function imageSizeOf(
  file: File,
): Promise<{ width: number; height: number } | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  } catch {
    return null;
  }
}

interface IncomingImage {
  id: string;
  name: string;
  file: File;
  previewUrl: string;
  /** When it was saved/zipped — the order ChatGPT made them in, for "assign in order". */
  order: number;
  /** The scene of the pack's "canh-N" folder the file was in, when it was in one. */
  scene?: number;
  /** The pack it came with (made for other scenes than the dialog's): it is set through that pack's codes. */
  via?: PackTargets;
  /** The import it came with: setting it later joins that import, so "Hoàn tác" undoes it too. */
  batchId?: string;
}

const IMAGE_FILE = /\.(png|jpe?g|webp|gif)$/i;
/** "p12.png", "p12 - cảnh 4.png", "P12_final.webp" → "p12" (for the prefix "p"; real backgrounds use "r"). */
const codePattern = (prefix: string) =>
  new RegExp(`^(${prefix}\\d+)(?!\\d)`, "i");

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Images from the dropped/picked files, zips unpacked, oldest first (and the range the pack names, if it does). */
async function collectImages(files: File[]): Promise<{
  images: Omit<IncomingImage, "id" | "previewUrl">[];
  packRange: { from: number; to: number } | null;
}> {
  const images: Omit<IncomingImage, "id" | "previewUrl">[] = [];
  let packRange: { from: number; to: number } | null = null;
  for (const file of files) {
    packRange ??= packRangeOf(file.name);
    if (/\.zip$/i.test(file.name) || file.type.includes("zip")) {
      const zip = await JSZip.loadAsync(file);
      for (const entry of Object.values(zip.files)) {
        packRange ??= packRangeOf(entry.name.split("/")[0] ?? "");
        const name = entry.name.split("/").pop() ?? entry.name;
        if (entry.dir || !IMAGE_FILE.test(name) || name.startsWith("."))
          continue;
        const blob = await entry.async("blob");
        const folder = entry.name
          .split("/")
          .slice(0, -1)
          .map((part) => /^canh-(\d+)$/i.exec(part)?.[1])
          .find(Boolean);
        images.push({
          name,
          file: new File([blob], name, { type: blob.type || "image/png" }),
          order: entry.date.getTime(),
          ...(folder ? { scene: Number(folder) } : {}),
        });
      }
    } else if (file.type.startsWith("image/") || IMAGE_FILE.test(file.name)) {
      images.push({ name: file.name, file, order: file.lastModified });
    }
  }
  // No range in the names but "canh-N" folders inside: the pack's range is read from them (each picture is still checked
  // against its folder's scene, so a wrong guess sets nothing on the wrong scene).
  const folders = images.flatMap((image) => (image.scene ? [image.scene] : []));
  if (!packRange && folders.length > 0)
    packRange = { from: Math.min(...folders), to: Math.max(...folders) };
  return {
    images: images.sort(
      (a, b) =>
        a.order - b.order ||
        a.name.localeCompare(b.name, undefined, { numeric: true }),
    ),
    packRange,
  };
}

/**
 * Step ③ of the batch dialog: bring ChatGPT's images back. Files named after
 * their code are assigned straight away; the rest (ChatGPT's own download
 * names) wait here to be assigned by hand or in download order.
 */
export default function BatchImageImport({
  targets,
  imported,
  onAssign,
  onDone,
  disabled = false,
  codePrefix = "p",
  range,
  forPack,
  sceneOf,
  frameAspect,
  batches = [],
  onRollback,
  onImportStart,
  onImportEnd,
}: {
  /** The video frame's width / height: a whole-frame background must be shaped like it. */
  frameAspect?: number;
  /** The scenes the dialog is set to. */
  range?: { from: number; to: number };
  /**
   * A pack names the scenes it was made for ("canh-6-10"): its codes count within them, so when they are not the
   * dialog's they are matched against those scenes' pictures instead (no need to set the range first).
   */
  forPack?: (range: { from: number; to: number }) => PackTargets | null;
  /** The scene each of `targets` belongs to: a picture in a "canh-N" folder is only set on a code of scene N. */
  sceneOf?: (key: string) => number | undefined;
  /** Imports that can still be rolled back, newest first. */
  batches?: SelectionBatch[];
  onRollback?: (batchId: string) => Promise<void>;
  /** The letter files are named by: "p" for drawn images (p1…), "r" for real backgrounds (r1…). */
  codePrefix?: string;
  targets: ImportTarget[];
  /** Codes that already have an image. */
  imported: ReadonlySet<string>;
  onAssign: (key: string, file: File, batchId?: string) => Promise<void>;
  /** After a batch of assignments, e.g. to reload the step's picks once. */
  onDone: () => void;
  /** The pictures about to be set, in order (before the first): the dialog shows them as a queue. */
  onImportStart?: (items: { key: string; file: File }[]) => void;
  /** The last one was set (or the import stopped). */
  onImportEnd?: () => void;
  disabled?: boolean;
}) {
  const t = useTranslations("videoStudio.assets.batchPrompt");
  const [pending, setPending] = useState<IncomingImage[]>([]);
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [summary, setSummary] = useState<{
    assigned: number;
    skipped: number;
    unmatched: number;
    /** The scenes the pack named, when it was matched against those instead of the dialog's range. */
    packRange?: string;
  } | null>(null);
  /** The import asked to be rolled back (not yet confirmed). */
  const [rollbackOf, setRollbackOf] = useState<SelectionBatch | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // The mapping, shown before anything is set: each image next to the picture it would become, what is wrong flagged.
  // Ticked = will be set; an image that would replace one already there is not ticked unless the user does.
  const [review, setReview] = useState<PlannedImport[] | null>(null);
  const [ticked, setTicked] = useState<ReadonlySet<number>>(() => new Set());
  const reviewResolver = useRef<((chosen: number[]) => void) | null>(null);
  const reviewPlan = (planned: PlannedImport[]): Promise<number[]> =>
    new Promise((resolve) => {
      reviewResolver.current = resolve;
      setTicked(
        new Set(
          planned.flatMap((p, i) => (!p.problem && !p.overwrites ? [i] : [])),
        ),
      );
      setReview(planned);
    });
  const resolveReview = (chosen: number[]) => {
    reviewResolver.current?.(chosen);
    reviewResolver.current = null;
    setReview(null);
  };

  // Free the previews still waiting when the dialog goes away.
  const pendingRef = useRef(pending);
  useEffect(() => {
    pendingRef.current = pending;
  }, [pending]);
  useEffect(
    () => () =>
      pendingRef.current.forEach((img) => URL.revokeObjectURL(img.previewUrl)),
    [],
  );

  const missing = targets.filter((target) => !imported.has(target.key));

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
      onDone();
    }
  };

  const drop = (ids: string[]) =>
    setPending((prev) =>
      prev.filter((img) => {
        if (!ids.includes(img.id)) return true;
        URL.revokeObjectURL(img.previewUrl);
        return false;
      }),
    );

  const intake = (files: File[]) =>
    run(async () => {
      const { images, packRange } = await collectImages(files);
      // A pack made for other scenes than the dialog's is matched against ITS scenes (codes count within the range).
      const pack =
        codePrefix === "p" &&
        forPack &&
        packRange &&
        (!range || packRange.from !== range.from || packRange.to !== range.to)
          ? forPack(packRange)
          : null;
      const batchId = crypto.randomUUID();
      const usedTargets = pack?.targets ?? targets;
      const usedImported = pack?.imported ?? imported;
      const assign = pack?.onAssign ?? onAssign;
      const usedSceneOf = pack?.sceneOf ?? sceneOf;
      const leftOver = (
        image: Omit<IncomingImage, "id" | "previewUrl">,
      ): IncomingImage => ({
        ...image,
        id: crypto.randomUUID(),
        previewUrl: URL.createObjectURL(image.file),
        ...(pack ? { via: pack } : {}),
        batchId,
      });
      const known = new Set(usedTargets.map((target) => target.key));
      const matched: {
        image: Omit<IncomingImage, "id" | "previewUrl">;
        key: string;
      }[] = [];
      const unmatched: IncomingImage[] = [];
      for (const image of images) {
        // An icon grid ("p12-p13-p14.png") is cut into one image per code, in cell order.
        const gridCodes = codePrefix === "p" ? gridCodesOf(image.name) : null;
        if (gridCodes) {
          const cells = await splitIconGrid(image.file, gridCodes.length);
          cells.forEach((file, i) => {
            const cell = {
              name: `${gridCodes[i]}.png`,
              file,
              order: image.order,
            };
            if (known.has(gridCodes[i]!))
              matched.push({ image: cell, key: gridCodes[i]! });
            else unmatched.push(leftOver(cell));
          });
          continue;
        }
        const key = codePattern(codePrefix)
          .exec(image.name)?.[1]
          ?.toLowerCase();
        // A picture in the pack's "canh-N" folder must be for a code of scene N: otherwise it is left for the user.
        const wrongScene =
          key !== undefined &&
          usedSceneOf !== undefined &&
          image.scene !== undefined &&
          usedSceneOf(key) !== image.scene;
        if (key && known.has(key) && !wrongScene) matched.push({ image, key });
        else unmatched.push(leftOver(image));
      }
      // The mapping is shown before anything is set: each picture next to the picture it would become, what is wrong
      // flagged (a whole-frame background that is not frame-shaped, an image already there that would be replaced).
      const byKey = new Map(usedTargets.map((target) => [target.key, target]));
      const planned: PlannedImport[] = await Promise.all(
        matched.map(async ({ image, key }) => {
          const target = byKey.get(key)!;
          const size = await imageSizeOf(image.file);
          return {
            key,
            image,
            target,
            overwrites: usedImported.has(key),
            problem: size ? importProblemOf(target, size, frameAspect) : null,
            previewUrl: URL.createObjectURL(image.file),
          };
        }),
      );
      const chosen = planned.length > 0 ? await reviewPlan(planned) : [];
      planned.forEach((p) => URL.revokeObjectURL(p.previewUrl));

      let assigned = 0;
      let skipped = 0;
      onImportStart?.(matched.filter((_, i) => chosen.includes(i)).map(({ image, key }) => ({ key, file: image.file })));
      try {
        for (const [i, { image, key }] of matched.entries()) {
          if (!chosen.includes(i)) {
            skipped++;
            continue;
          }
          await assign(key, image.file, batchId);
          assigned++;
          onDone();
        }
      } finally {
        onImportEnd?.();
      }
      setPending((prev) =>
        [...prev, ...unmatched].sort((a, b) => a.order - b.order),
      );
      setSummary({
        assigned,
        skipped,
        unmatched: unmatched.length,
        ...(pack && packRange
          ? { packRange: `${packRange.from}–${packRange.to}` }
          : {}),
      });
    });

  const assignOne = (image: IncomingImage, key: string) =>
    run(async () => {
      onImportStart?.([{ key, file: image.file }]);
      try {
        await (image.via?.onAssign ?? onAssign)(
          key,
          image.file,
          image.batchId ?? crypto.randomUUID(),
        );
      } finally {
        onImportEnd?.();
      }
      drop([image.id]);
    });

  /** Pairs waiting images (oldest first) with the codes still missing an image (p1 first). */
  const assignInOrder = () =>
    run(async () => {
      // Only pictures of the dialog's own range pair with its missing codes in order; a picture from a pack made for
      // other scenes is set by hand through that pack's codes.
      const own = pending.filter((image) => !image.via);
      const pairs = own
        .slice(0, missing.length)
        .map((image, i) => [image, missing[i]!.key] as const);
      const batchId = crypto.randomUUID();
      const done: string[] = [];
      onImportStart?.(pairs.map(([image, key]) => ({ key, file: image.file })));
      try {
        for (const [image, key] of pairs) {
          await onAssign(key, image.file, batchId);
          done.push(image.id);
        }
      } finally {
        drop(done);
        onImportEnd?.();
      }
    });

  return (
    <div className="space-y-3">
      <input
        ref={inputRef}
        type="file"
        accept=".zip,image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          if (files.length) void intake(files);
        }}
      />
      <button
        type="button"
        disabled={disabled || busy}
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const files = [...e.dataTransfer.files];
          if (files.length && !disabled && !busy) void intake(files);
        }}
        className={cn(
          "flex w-full cursor-pointer flex-col items-center gap-1.5 rounded-2xl border border-dashed px-4 py-6 text-center transition-colors disabled:cursor-not-allowed disabled:opacity-60",
          dragging
            ? "border-brand-500 bg-brand-50 dark:border-brand-400 dark:bg-brand-500/10"
            : "border-gray-300 hover:border-brand-300 hover:bg-brand-50/40 dark:border-gray-700 dark:hover:border-brand-500/50 dark:hover:bg-brand-500/[0.05]",
        )}
      >
        {busy ? (
          <Spinner />
        ) : (
          <UploadIcon className="size-5 text-gray-400 dark:text-gray-500" />
        )}
        <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
          {t("importButton")}
        </span>
        <span className="text-xs text-gray-500 dark:text-gray-400">
          {t("importHint")}
        </span>
      </button>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {summary && (
        <p className="text-xs text-gray-500 dark:text-gray-400">
          {t("importDone", {
            assigned: summary.assigned,
            unmatched: summary.unmatched,
          })}
          {summary.skipped > 0 &&
            ` ${t("importSkipped", { count: summary.skipped })}`}
          {summary.packRange &&
            ` ${t("importUsedPackRange", { pack: summary.packRange })}`}
        </p>
      )}
      {onRollback && batches.length > 0 && (
        <section className="space-y-1.5 rounded-xl border border-gray-200 p-2.5 dark:border-gray-800">
          <h4 className="text-xs font-semibold text-gray-700 dark:text-gray-200">
            {t("rollbackTitle")}
          </h4>
          <ul className="space-y-1">
            {batches.slice(0, 3).map((batch) => (
              <li
                key={batch.batchId}
                className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300"
              >
                <span className="min-w-0 flex-1 truncate">
                  {t(`rollbackRow.${batch.kind ?? "import"}`, {
                    time: new Date(batch.at).toLocaleString(),
                    count: batch.count,
                  })}
                </span>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  className="rounded-full"
                  disabled={busy}
                  onClick={() => setRollbackOf(batch)}
                >
                  {t("rollbackButton")}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <ConfirmDialog
        open={rollbackOf !== null}
        onOpenChange={(next) => !next && setRollbackOf(null)}
        title={t("rollbackConfirmTitle")}
        description={t("rollbackConfirmDescription", {
          count: rollbackOf?.count ?? 0,
        })}
        confirmLabel={t("rollbackButton")}
        destructive={false}
        onConfirm={async () => {
          if (rollbackOf && onRollback) await onRollback(rollbackOf.batchId);
          setSummary(null);
        }}
      />

      {pending.length > 0 && (
        <section className="space-y-2">
          <div className="flex items-center gap-2">
            <h4 className="text-sm font-semibold text-gray-800 dark:text-white/90">
              {t("unmatchedTitle", { count: pending.length })}
            </h4>
            <Button
              type="button"
              size="xs"
              className="ms-auto rounded-full"
              disabled={busy || missing.length === 0}
              onClick={() => void assignInOrder()}
            >
              {t("assignInOrder")}
            </Button>
          </div>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {missing.length > 0
              ? t("assignInOrderHint", {
                  count: Math.min(pending.length, missing.length),
                  first: missing[0]!.key,
                })
              : t("nothingMissing")}
          </p>
          <ul className="-mx-2">
            {pending.map((image) => {
              const selected = choice[image.id] ?? "";
              const rowTargets = image.via?.targets ?? targets;
              const rowImported = image.via?.imported ?? imported;
              const rowLabel = new Map(
                rowTargets.map((target) => [target.key, target.label]),
              );
              return (
                <li
                  key={image.id}
                  className="group flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-gray-50 dark:hover:bg-white/[0.04]"
                >
                  <img
                    src={image.previewUrl}
                    alt=""
                    className="size-12 shrink-0 rounded-lg object-cover shadow-theme-xs"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p
                      className="truncate text-sm font-medium text-gray-800 dark:text-white/90"
                      title={image.name}
                    >
                      {image.name}
                    </p>
                    <div className="flex items-center gap-1.5">
                      <Select
                        value={selected}
                        onValueChange={(value) =>
                          setChoice((prev) => ({
                            ...prev,
                            [image.id]: value as string,
                          }))
                        }
                      >
                        <SelectTrigger className="h-8 min-w-0 flex-1 text-xs">
                          <SelectValue placeholder={t("pickCode")}>
                            {() =>
                              selected
                                ? (rowLabel.get(selected) ?? selected)
                                : t("pickCode")
                            }
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {/* Codes still without an image first. */}
                          {[
                            ...rowTargets.filter(
                              (target) => !rowImported.has(target.key),
                            ),
                            ...rowTargets.filter((target) =>
                              rowImported.has(target.key),
                            ),
                          ].map((target) => (
                            <SelectItem key={target.key} value={target.key}>
                              {target.label}
                              {rowImported.has(target.key) ? " ✓" : ""}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        className="rounded-full"
                        disabled={busy || !selected}
                        onClick={() => void assignOne(image, selected)}
                      >
                        {t("assign")}
                      </Button>
                    </div>
                  </div>
                  <RowActionButton
                    label={t("discard")}
                    disabled={busy}
                    onClick={() => drop([image.id])}
                  >
                    <XIcon className="size-4" />
                  </RowActionButton>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <Dialog
        open={review !== null}
        onOpenChange={(open) => {
          if (!open) resolveReview([]);
        }}
      >
        <DialogContent className="flex max-h-[92vh] flex-col sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{t("reviewTitle")}</DialogTitle>
            <DialogDescription>{t("reviewDescription")}</DialogDescription>
          </DialogHeader>
          <div className="custom-scrollbar min-h-0 flex-1 space-y-2 overflow-y-auto pe-1">
            {review?.map((item, i) => (
              <label
                key={`${item.key}-${i}`}
                className={cn(
                  "flex items-center gap-3 rounded-xl border p-2.5",
                  item.problem
                    ? "border-red-200 bg-red-50/60 dark:border-red-500/30 dark:bg-red-500/10"
                    : item.overwrites
                      ? "border-amber-200 bg-amber-50/50 dark:border-amber-500/30 dark:bg-amber-500/10"
                      : "border-gray-200 dark:border-gray-800",
                  item.problem ? "cursor-not-allowed" : "cursor-pointer",
                )}
              >
                <Checkbox
                  checked={ticked.has(i)}
                  disabled={item.problem !== null}
                  onCheckedChange={() =>
                    setTicked((prev) => {
                      const next = new Set(prev);
                      if (next.has(i)) next.delete(i);
                      else next.add(i);
                      return next;
                    })
                  }
                  aria-label={item.target.label}
                />
                <div className="h-16 w-28 shrink-0 overflow-hidden rounded-md border border-gray-200 bg-gray-100 dark:border-gray-700 dark:bg-white/10">
                  <img
                    src={item.previewUrl}
                    alt={item.image.name}
                    className="h-full w-full object-contain"
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-0.5 text-xs">
                  <p className="font-medium text-gray-800 dark:text-white/90">
                    {item.target.label}
                  </p>
                  {item.target.description && (
                    <p className="line-clamp-2 text-gray-600 dark:text-gray-300">
                      {item.target.description}
                    </p>
                  )}
                  <p className="truncate text-gray-400 dark:text-gray-500">
                    {item.image.name}
                  </p>
                  {item.problem && (
                    <p className="font-medium text-red-600 dark:text-red-400">
                      {t("reviewNotFrame")}
                    </p>
                  )}
                  {!item.problem && item.overwrites && (
                    <p className="font-medium text-amber-700 dark:text-amber-300">
                      {t("reviewOverwrite")}
                    </p>
                  )}
                </div>
              </label>
            ))}
          </div>
          <DialogFooter>
            <button
              type="button"
              className="me-auto cursor-pointer self-center text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
              onClick={() =>
                setTicked(
                  new Set(
                    (review ?? []).flatMap((p, i) => (p.problem ? [] : [i])),
                  ),
                )
              }
            >
              {t("reviewTickAll")}
            </button>
            <Button
              type="button"
              variant="outline"
              className="rounded-full"
              onClick={() => resolveReview([])}
            >
              {t("reviewCancel")}
            </Button>
            <Button
              type="button"
              className="rounded-full"
              disabled={ticked.size === 0}
              onClick={() => resolveReview([...ticked])}
            >
              {t("reviewImport", { count: ticked.size })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
