import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import { CameraIcon, DownloadIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { RENDER_DIMENSIONS } from "@shared/frame-ratio";
import type { FrameRatio, SceneResource } from "@shared/types";
import { useMemo, useState } from "react";
import BatchImageImport from "./batch-image-import";
import { keyOutBackground } from "./key-out-background";
import { trimToSubject } from "./trim-image";

/** What a background photo needs to cover a 1080p frame well (the same bar as the automatic search). */
const MIN_BACKGROUND_WIDTH = 1280;

/** A real photo to find or import, shared by every scene that shows it: a background (r1…) or an item (i1…). */
export interface RealPhotoRow {
  code: string;
  /** Shown as the title: the place, or the object. */
  label: string;
  /** Shown after it: the camera angle of a background. */
  detail?: string;
  description: string;
  slots: { sceneIndex: number; assetId: string }[];
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Whether a background photo covers the frame well: wide enough, and shaped like it (±30%). */
function coversFrame(size: { width: number; height: number }, frame: { width: number; height: number }): boolean {
  if (size.width < MIN_BACKGROUND_WIDTH) return false;
  return Math.abs(Math.log(size.width / size.height / (frame.width / frame.height))) <= Math.log(1.3);
}

/** Whether an item photo has a real see-through background (its four corners are transparent). */
async function hasClearCorners(file: File): Promise<boolean> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return true;
  const canvas = document.createElement("canvas");
  canvas.width = 16;
  canvas.height = 16;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return true;
  context.drawImage(bitmap, 0, 0, 16, 16);
  bitmap.close();
  const alphaAt = (x: number, y: number) => context.getImageData(x, y, 1, 1).data[3] ?? 255;
  return [alphaAt(0, 0), alphaAt(15, 0), alphaAt(0, 15), alphaAt(15, 15)].filter((a) => a < 16).length >= 3;
}

/** The list a person takes to a photo site: code, what, scenes, what to look for. */
function listText(
  rows: RealPhotoRow[],
  wanted: (what: string) => string,
  scenesLabel: (list: string) => string,
  heading: string,
): { markdown: string; csv: string } {
  const sceneList = (row: RealPhotoRow) => [...new Set(row.slots.map((s) => s.sceneIndex))].join(", ");
  const markdown = [
    `# ${heading}`,
    "",
    ...rows.map((row) => `- **${row.code}** — ${row.label}${row.detail ? ` (${row.detail})` : ""} — ${scenesLabel(sceneList(row))}\n  ${wanted(row.label)}`),
    "",
  ].join("\n");
  const quote = (text: string) => `"${text.replace(/"/g, '""')}"`;
  const csv = [
    "code,what,detail,scenes,wanted",
    ...rows.map((row) => [row.code, row.label, row.detail ?? "", sceneList(row), wanted(row.label)].map(quote).join(",")),
  ].join("\n");
  return { markdown, csv };
}

function saveText(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * The video's real photos of one kind — backgrounds ("nền ảnh thật", codes r1, r2…) or items ("item ảnh thật": objects with
 * the background removed, codes i1, i2…): each with its code, what to look for and whether a photo is picked; find them
 * automatically, take the list to a photo site, or import files named by code in bulk (items go through the same
 * trimming as images made in ChatGPT).
 */
export default function RealBackgroundsDialog({
  kind,
  open,
  onOpenChange,
  videoId,
  frameRatio,
  rows,
  picks,
  finding,
  canFind,
  onFind,
  onStop,
  onChanged,
}: {
  kind: "background" | "item";
  open: boolean;
  onOpenChange: (open: boolean) => void;
  videoId: string;
  frameRatio: FrameRatio;
  rows: RealPhotoRow[];
  picks: SceneResource[];
  /** Progress of the running automatic search (null when idle). */
  finding: { done: number; total: number } | null;
  canFind: boolean;
  onFind: () => void;
  onStop: () => void;
  /** After photos were imported: reload the step's picks. */
  onChanged: () => void;
}) {
  const t = useTranslations(kind === "item" ? "videoStudio.assets.realItems.dialog" : "videoStudio.assets.realBackgrounds.dialog");
  const isItem = kind === "item";
  const bySlot = useMemo(() => new Map(picks.map((p) => [p.assetId, p])), [picks]);
  const pickOf = (row: RealPhotoRow) => (row.slots.every((slot) => bySlot.has(slot.assetId)) ? bySlot.get(row.slots[0]!.assetId) : undefined);
  const missing = rows.filter((row) => !pickOf(row));
  const [error, setError] = useState<string | null>(null);
  const [badPhotos, setBadPhotos] = useState(0);
  const frame = RENDER_DIMENSIONS[frameRatio];

  /** Imports one photo: into the library, then picked for every scene that shows it. An item is trimmed like a ChatGPT cutout. */
  const assign = async (code: string, file: File) => {
    const row = rows.find((r) => r.code === code);
    if (!row) return;
    setError(null);
    try {
      let upload = file;
      if (isItem) {
        // The same steps as a cutout made in ChatGPT: a flat key colour becomes transparent, empty margins are cut.
        const keyed = await keyOutBackground(file);
        const source = keyed.file;
        const cut = await trimToSubject(source);
        upload = cut.file;
        if (!(await hasClearCorners(upload))) setBadPhotos((n) => n + 1);
      } else {
        const bitmap = await createImageBitmap(file).catch(() => null);
        if (bitmap) {
          if (!coversFrame({ width: bitmap.width, height: bitmap.height }, frame)) setBadPhotos((n) => n + 1);
          bitmap.close();
        }
      }
      const asset = await apiClient.assets.library.upload(upload, {
        name: `${row.code} ${row.label}`.slice(0, 80),
        tags: `${isItem ? "item-anh-that" : "nen-anh-that"},batch-import`,
      });
      const url = apiClient.documents.fileUrl(asset.fileId);
      const candidate = {
        sourceKey: "library",
        externalId: asset.id,
        mediaType: asset.mediaType,
        title: asset.name,
        previewUrl: url,
        url,
        description: asset.description,
      };
      for (const slot of row.slots) {
        await apiClient.assets.select({ videoId, assetId: slot.assetId, assetDescription: row.description, candidate });
      }
    } catch (err) {
      setError(errorMessage(err));
      throw err;
    }
  };

  const download = () => {
    const { markdown, csv } = listText(rows, (what) => t("wanted", { place: what }), (list) => t("scenes", { list }), t("title"));
    const base = isItem ? "danh-sach-item-anh-that" : "danh-sach-nen-anh-that";
    saveText(`${base}.md`, markdown, "text/markdown;charset=utf-8");
    saveText(`${base}.csv`, `﻿${csv}`, "text/csv;charset=utf-8");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] w-full max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>

        {rows.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-gray-300 px-6 py-10 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
            {t("empty")}
          </p>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              {finding ? (
                <Button type="button" variant="outline" className="gap-1.5 rounded-full" onClick={onStop}>
                  <Spinner />
                  {t("finding", { done: finding.done, total: finding.total })}
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  className="gap-1.5 rounded-full"
                  disabled={!canFind || missing.length === 0}
                  title={canFind ? undefined : t("noSource")}
                  onClick={onFind}
                >
                  <CameraIcon className="size-4" />
                  {t("find")}
                </Button>
              )}
              <Button type="button" variant="outline" className="gap-1.5 rounded-full" onClick={download}>
                <DownloadIcon className="size-4" />
                {t("download")}
              </Button>
            </div>

            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            {badPhotos > 0 && (
              <Alert>
                <AlertDescription>{t(isItem ? "opaqueWarning" : "shapeWarning", { count: badPhotos })}</AlertDescription>
              </Alert>
            )}

            <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-200 dark:divide-white/[0.05] dark:border-gray-800">
              {rows.map((row) => {
                const pick = pickOf(row);
                const scenes = [...new Set(row.slots.map((s) => s.sceneIndex))].join(", ");
                return (
                  <li key={row.code} className="flex items-center gap-3 px-3 py-2.5">
                    <Badge variant="light" color="primary" className="shrink-0 tabular-nums">
                      {row.code}
                    </Badge>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-gray-800 dark:text-white/90">
                        {row.label}
                        {row.detail ? <span className="font-normal text-gray-500 dark:text-gray-400"> · {row.detail}</span> : null}
                      </p>
                      <p className="truncate text-xs text-gray-500 dark:text-gray-400">{t("scenes", { list: scenes })}</p>
                    </div>
                    {pick ? (
                      <div className="flex shrink-0 items-center gap-2">
                        <img
                          src={pick.candidate.previewUrl ?? pick.candidate.url}
                          alt=""
                          className={`h-10 w-16 rounded-md border border-gray-200 dark:border-gray-700 ${isItem ? "bg-gray-100 object-contain dark:bg-gray-800" : "object-cover"}`}
                        />
                        <span className="text-xs font-medium text-green-600 dark:text-green-400">{t("picked")}</span>
                      </div>
                    ) : (
                      <span className="shrink-0 text-xs font-medium text-orange-600 dark:text-orange-400">{t("missing")}</span>
                    )}
                  </li>
                );
              })}
            </ul>

            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">{t("importTitle")}</h3>
              <BatchImageImport
                codePrefix={isItem ? "i" : "r"}
                targets={rows.map((row) => ({ key: row.code, label: `${row.code} · ${row.label}` }))}
                imported={new Set(rows.filter((row) => pickOf(row)).map((row) => row.code))}
                onAssign={assign}
                onDone={onChanged}
              />
            </section>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
