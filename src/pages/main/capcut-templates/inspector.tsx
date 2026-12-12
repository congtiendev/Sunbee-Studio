import { Spinner } from "@/components/ui/spinner";
import { TextsPanel } from "./texts-panel";
import { useTranslations } from "@/i18n";
import { NameDialog } from "@/components/shared/name-dialog";
import { PencilIcon, PlusIcon, TrashBinIcon } from "@/icons";
import { PanelTitle } from "@/pages/main/studio/steps/edit-plan/editor-ui";
import { cn } from "@/utils";
import type {
  CapcutTemplate,
  CapcutTemplateWork,
} from "@shared/capcut-templates";
import { useState, type DragEvent } from "react";
import { PickPictureDialog } from "./pick-picture-dialog";
import { SlotMedia } from "./slot-media";
import { carriesMedia, fileIdOfDrop } from "./media-drag";
import { VersionsPanel } from "./versions-panel";
import { timecode } from "./clock";
import { MusicSection } from "./music-section";
import { VoicePanel } from "./voice-panel";
import { CoverPanel } from "./cover-panel";

/** SSIM of an export identical to the template after CapCut's re-encode. */
const SSIM_SAME = 0.93;

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export type InspectorTab =
  "slots" | "texts" | "audio" | "cover" | "versions" | "source";

/**
 * The editor's right-hand panel, by tab: the pictures/videos of the slots, the voice, the saved versions, and where
 * the template's media come from (with the project made from it). The actions are in the top bar (`editor-bar.tsx`).
 */
export function TemplateInspector({
  template,
  work,
  onWork,
  busy,
  note,
  versionsKey,
  onRecheck,
  onRename,
  tab,
  onTab,
  selectedClip,
  onSelectClip,
  coverPick,
  onCoverPick,
}: {
  template: CapcutTemplate;
  /** The slots' picks and the voice as set now (the stage's preview shows the same). */
  work: CapcutTemplateWork;
  onWork: (work: CapcutTemplateWork) => void;
  busy: boolean;
  note: string | null;
  /** Changes after each save (the versions are listed again). */
  versionsKey: number;
  onRecheck: () => Promise<void>;
  /** Renames the CapCut project (its folder and name in CapCut too); throws with the reason it couldn't. */
  onRename: (name: string) => Promise<void>;
  /** The open tab (kept by the page: a line added on the timeline opens the voice tab). */
  tab: InspectorTab;
  onTab: (tab: InspectorTab) => void;
  /** The audio clip selected on the timeline ("music" or a voice line's id), shown in the audio tab. */
  selectedClip: string | null;
  /** Selects a slot's row ("slot:<index>"): Delete then clears its picture. */
  onSelectClip: (key: string) => void;
  /** The cover's line picked on the stage (the "Ảnh bìa" tab's tools act on it). */
  coverPick: number | null;
  onCoverPick: (line: number | null) => void;
}) {
  const t = useTranslations("capcutTemplates");
  const photos = work.photoFileIds.map((id) => id || null);
  /** The slot a picture dropped from this computer is being uploaded into, and the one a file is dragged over. */
  const [uploadingSlot, setUploadingSlot] = useState<number | null>(null);
  const [dropSlot, setDropSlot] = useState<number | null>(null);
  const setPhoto = (index: number, fileId: string | null) => {
    const next = [...work.photoFileIds];
    while (next.length <= index) next.push("");
    next[index] = fileId ?? "";
    onWork({ ...work, photoFileIds: next });
  };
  // Media dropped on a slot (a tile of the media panel, or a file from this computer): into the library, then the slot.
  const dropInto = async (index: number, data: DataTransfer) => {
    setDropSlot(null);
    setUploadingSlot(index);
    setError(null);
    try {
      const fileId = await fileIdOfDrop(data);
      if (fileId) setPhoto(index, fileId);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setUploadingSlot(null);
    }
  };
  const dropProps = (index: number) => ({
    onDragOver: (e: DragEvent) => {
      if (!carriesMedia(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      setDropSlot(index);
    },
    onDragLeave: () => setDropSlot((s) => (s === index ? null : s)),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      void dropInto(index, e.dataTransfer);
    },
  });
  const [picking, setPicking] = useState<number | null>(null);
  const [rechecking, setRechecking] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const slots = template.media.filter((m) => m.kind === "slot");
  const current: CapcutTemplateWork = {
    ...work,
    photoFileIds: slots.map((_, i) => photos[i] ?? ""),
  };
  const filled = current.photoFileIds.filter(Boolean).length;
  const lines = work.voice?.lines.filter((l) => l.text.trim()).length ?? 0;
  /** How long each slot shows (its segments added up). */
  const slotMs = (slot: number) =>
    template.segments
      .filter((s) => s.slot === slot)
      .reduce((sum, s) => sum + s.durationMs, 0);
  const clips = template.media.filter((m) => m.kind === "clip");
  const audio = template.media.filter((m) => m.kind === "audio");
  const cachedClips = clips.filter((m) => m.cached).length;
  const sound =
    audio.length === 0
      ? t("soundNone")
      : audio.every((m) => m.cached)
        ? t("soundCache")
        : template.previewUrl
          ? t("soundPreview")
          : t("soundNone");

  const recheck = async () => {
    setRechecking(true);
    setError(null);
    try {
      await onRecheck();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setRechecking(false);
    }
  };

  const tabs: { key: InspectorTab; label: string; count?: string }[] = [
    {
      key: "slots",
      label: t("tabs.slots"),
      count: `${filled}/${slots.length}`,
    },
    // The template's own words: only when it has some.
    ...(template.texts.length
      ? [
          {
            key: "texts" as const,
            label: t("tabs.texts"),
            // Entries edited or deleted (stacked layers count once).
            count: work.texts
              ? `${template.texts.filter((x) => x.id in work.texts!).length}`
              : "",
          },
        ]
      : []),
    {
      key: "cover",
      label: t("tabs.cover"),
      count: work.cover ? "✓" : "",
    },
    {
      key: "audio",
      label: t("tabs.audio"),
      count: lines || work.music ? `${lines + (work.music ? 1 : 0)}` : "",
    },
    { key: "versions", label: t("tabs.versions") },
    { key: "source", label: t("tabs.source") },
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <nav className="flex h-11 shrink-0 items-stretch border-b border-[#2E2E2E] bg-[#141414]">
        {tabs.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => onTab(item.key)}
            className={cn(
              "relative flex flex-1 basis-0 cursor-pointer items-center justify-center gap-1.5 text-xs font-medium whitespace-nowrap transition-colors",
              tab === item.key
                ? "bg-[#1A1A1A] text-white"
                : "text-[#8A8A8A] hover:bg-white/[0.02] hover:text-[#D4D4D4]",
            )}
          >
            {item.label}
            {item.count ? (
              <span
                className={cn(
                  "rounded-full px-1.5 text-[10px] leading-4 tabular-nums",
                  tab === item.key
                    ? "bg-[#2D8CEB]/20 text-[#7DBBFF]"
                    : "bg-white/[0.06] text-[#9A9A9A]",
                )}
              >
                {item.count}
              </span>
            ) : null}
            {tab === item.key ? (
              <span className="absolute inset-x-3 bottom-0 h-0.5 rounded-t-full bg-[#2D8CEB]" />
            ) : null}
          </button>
        ))}
      </nav>

      <div className="custom-scrollbar min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        {tab === "slots" ? (
          slots.length === 0 ? (
            <p className="text-xs text-[#9A9A9A]">{t("noSlots")}</p>
          ) : (
            <section className="space-y-3">
              {/* How many slots have a pick, and how */}
              <div className="space-y-2">
                <div className="flex items-baseline justify-between">
                  <PanelTitle>{t("slotsHead")}</PanelTitle>
                  <span className="font-mono text-[11px] text-[#9A9A9A] tabular-nums">
                    {t("slotsFilled", {
                      filled: slots.filter((_, i) => photos[i]).length,
                      total: slots.length,
                    })}
                  </span>
                </div>
                <div className="h-1 overflow-hidden rounded-full bg-[#262626]">
                  <div
                    className="h-full rounded-full bg-[#2D8CEB] transition-[width]"
                    style={{
                      width: `${(slots.filter((_, i) => photos[i]).length / slots.length) * 100}%`,
                    }}
                  />
                </div>
                <p className="text-[10px] leading-relaxed text-[#6A6A6A]">
                  {t("slotsHint")}
                </p>
              </div>
              <ul className="space-y-2">
                {slots.map((slot, i) => {
                  const photo = photos[i] ?? null;
                  // Left empty, the slot keeps the template's own picture when Sunbee has it (its package, CapCut's
                  // cache — a template made in Sunbee always), else a free photo.
                  const keepsOwn = template.media.some(
                    (m) => m.kind === "slot" && m.slot === i + 1 && m.cached,
                  );
                  const ranges = template.segments.filter(
                    (s) => s.slot === i + 1,
                  );
                  const first = ranges[0];
                  const last = ranges[ranges.length - 1];
                  const on = selectedClip === `slot:${i}`;
                  return (
                    <li
                      key={slot.path}
                      {...dropProps(i)}
                      onClick={() => onSelectClip(`slot:${i}`)}
                      className={cn(
                        "flex cursor-default gap-3 rounded-lg border bg-[#1B1B1B] p-2.5 transition-colors",
                        on
                          ? "border-[#2D8CEB] bg-[#2D8CEB]/[0.06]"
                          : "border-[#262626] hover:border-[#333]",
                        dropSlot === i && "border-[#2D8CEB] bg-[#2D8CEB]/10",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => setPicking(i)}
                        title={t("slotDropHint")}
                        className={cn(
                          "relative flex aspect-[9/16] w-16 shrink-0 cursor-pointer flex-col items-center justify-center gap-1 overflow-hidden rounded-md border transition-colors",
                          photo
                            ? "border-[#3A3A3A] hover:border-[#5A5A5A]"
                            : "border-dashed border-[#404040] bg-[#151515] text-[#6A6A6A] hover:border-[#2D8CEB] hover:text-[#4BA3FF]",
                          dropSlot === i && "border-[#2D8CEB]",
                        )}
                      >
                        {uploadingSlot === i ? (
                          <Spinner className="size-4" />
                        ) : photo ? (
                          <SlotMedia
                            fileId={photo}
                            alt={t("slot", { number: i + 1 })}
                          />
                        ) : (
                          <>
                            <PlusIcon className="size-4" />
                            <span className="text-[9px] font-medium">
                              {t("slotAdd")}
                            </span>
                          </>
                        )}
                      </button>
                      <div className="flex min-w-0 flex-1 flex-col gap-2 py-0.5">
                        <div className="flex items-center gap-2">
                          <span className="rounded bg-[#2B4A86] px-1.5 text-[10px] leading-4 font-bold text-white">
                            {t("slot", { number: i + 1 })}
                          </span>
                          <span
                            className={cn(
                              "flex min-w-0 items-center gap-1 truncate text-[11px]",
                              photo ? "text-[#6FD37E]" : "text-[#8A8A8A]",
                            )}
                          >
                            <span
                              className={cn(
                                "size-1.5 shrink-0 rounded-full",
                                photo ? "bg-[#6FD37E]" : "bg-[#5A5A5A]",
                              )}
                            />
                            {photo ? t("slotFilled") : t("slotEmptyShort")}
                          </span>
                          <span className="ms-auto flex shrink-0 items-center gap-1">
                            {photo ? (
                              <button
                                type="button"
                                title={t("clearPicture")}
                                aria-label={t("clearPicture")}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setPhoto(i, null);
                                }}
                                className="flex size-6 cursor-pointer items-center justify-center rounded-md text-[#8A8A8A] transition-colors hover:bg-red-500/10 hover:text-red-400"
                              >
                                <TrashBinIcon className="size-3.5" />
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPicking(i);
                              }}
                              className="h-6 cursor-pointer rounded-md bg-white/[0.06] px-2.5 text-[11px] font-medium text-white transition-colors hover:bg-white/[0.1]"
                            >
                              {photo ? t("replacePicture") : t("choosePicture")}
                            </button>
                          </span>
                        </div>
                        {/* Where the slot shows on the template's timeline */}
                        <div className="relative h-1.5 overflow-hidden rounded-full bg-[#262626]">
                          {ranges.map((r) => (
                            <span
                              key={r.startMs}
                              className={cn(
                                "absolute inset-y-0 rounded-full",
                                photo ? "bg-[#6FD37E]/80" : "bg-[#2D8CEB]/70",
                              )}
                              style={{
                                left: `${(r.startMs / template.durationMs) * 100}%`,
                                width: `${Math.max(1, (r.durationMs / template.durationMs) * 100)}%`,
                              }}
                            />
                          ))}
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[10px] text-[#7A7A7A]">
                          <span className="font-mono truncate tabular-nums">
                            {first && last
                              ? `${timecode(first.startMs)} → ${timecode(last.startMs + last.durationMs)}`
                              : "—"}
                          </span>
                          <span className="shrink-0">
                            {t("slotLength", {
                              seconds: (slotMs(i + 1) / 1000)
                                .toFixed(1)
                                .replace(".", ","),
                              count: ranges.length,
                            })}
                          </span>
                        </div>
                        {!photo ? (
                          <p className="text-[10px] text-[#5E5E5E]">
                            {t(keepsOwn ? "slotKeepNote" : "slotEmptyNote")}
                          </p>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          )
        ) : null}

        {tab === "texts" ? (
          <TextsPanel
            texts={template.texts}
            edits={work.texts}
            onEdits={(texts) => {
              const { texts: _old, ...rest } = work;
              onWork(texts ? { ...rest, texts } : rest);
            }}
          />
        ) : null}

        {tab === "audio" ? (
          <div className="space-y-6">
            <MusicSection
              template={template}
              music={work.music ?? null}
              selected={selectedClip === "music"}
              onMusic={(music) => onWork({ ...work, music })}
            />
            <VoicePanel
              template={template}
              voice={work.voice}
              selected={selectedClip}
              onVoice={(voice) => onWork({ ...work, voice })}
            />
          </div>
        ) : null}

        {tab === "cover" ? (
          <CoverPanel
            template={template}
            work={work}
            onWork={onWork}
            pick={coverPick}
            onPick={onCoverPick}
          />
        ) : null}

        {tab === "versions" ? (
          <VersionsPanel
            key={versionsKey}
            templateId={template.id}
            current={current}
            onRestore={(restored) => onWork(restored)}
          />
        ) : null}

        {tab === "source" ? (
          <>
            <section className="space-y-2">
              <PanelTitle>{t("mediaHead")}</PanelTitle>
              <div className="divide-y divide-[#2E2E2E] rounded-lg border border-[#2E2E2E] bg-[#1B1B1B]">
                <Row
                  label={t("tileClips")}
                  value={`${cachedClips}/${clips.length}`}
                  share={clips.length ? cachedClips / clips.length : 1}
                />
                <Row label={t("tileSound")} value={sound} />
                <div className="flex items-start gap-2 px-3 py-2 text-[11px] text-[#9A9A9A]">
                  <span
                    className={cn(
                      "mt-1 size-1.5 shrink-0 rounded-full",
                      template.cacheFolder ? "bg-[#3FB950]" : "bg-[#F5B83D]",
                    )}
                  />
                  <span className="min-w-0 flex-1">
                    {template.originals === "package"
                      ? t("cachePackageShort")
                      : template.originals === "capcut"
                        ? t("cacheFoundShort")
                        : t("cacheMissingShort")}
                  </span>
                  <button
                    type="button"
                    disabled={busy || rechecking}
                    onClick={() => void recheck()}
                    className="shrink-0 cursor-pointer font-medium text-[#4BA3FF] hover:underline disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {rechecking ? <Spinner className="size-3" /> : t("recheck")}
                  </button>
                </div>
              </div>
            </section>
            {template.project ? (
              <section className="space-y-2">
                <PanelTitle>{t("projectTitle")}</PanelTitle>
                <div className="space-y-2 rounded-lg border border-[#2E2E2E] bg-[#1B1B1B] p-3">
                  <div className="flex items-center gap-2">
                    <p
                      className="font-mono min-w-0 flex-1 truncate text-xs text-white"
                      title={template.project.folderName}
                    >
                      {template.project.folderName}
                    </p>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setRenaming(true)}
                      title={t("rename.title")}
                      aria-label={t("rename.title")}
                      className="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded text-[#9A9A9A] transition-colors hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <PencilIcon className="size-3.5" />
                    </button>
                  </div>
                  <NameDialog
                    open={renaming}
                    onOpenChange={setRenaming}
                    title={t("rename.title")}
                    placeholder={t("projectName.placeholder")}
                    submitLabel={t("rename.submit")}
                    initialValue={template.project.folderName}
                    onSubmit={async (name) => {
                      await onRename(name);
                      setRenaming(false);
                    }}
                  />
                  <p className="text-[11px] text-[#9A9A9A]">
                    {t("projectStandins", { count: template.project.standins })}
                  </p>
                  {template.check ? (
                    <Likeness ssim={template.check.ssimMedian} />
                  ) : null}
                </div>
              </section>
            ) : null}
          </>
        ) : null}

        {note ? <p className="text-xs text-[#B5B5B5]">{note}</p> : null}
        {error ? <p className="text-xs text-red-400">{error}</p> : null}
      </div>

      <PickPictureDialog
        open={picking !== null}
        onOpenChange={(open) => !open && setPicking(null)}
        onPick={(asset) => {
          const index = picking;
          if (index !== null) setPhoto(index, asset.fileId);
          setPicking(null);
        }}
      />
    </div>
  );
}

function Row({
  label,
  value,
  share,
}: {
  label: string;
  value: string;
  share?: number;
}) {
  return (
    <div className="space-y-1.5 px-3 py-2">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-[#9A9A9A]">{label}</span>
        <span className="font-semibold text-white">{value}</span>
      </div>
      {share !== undefined ? (
        <div className="h-1 overflow-hidden rounded-full bg-white/[0.06]">
          <div
            className={cn(
              "h-full rounded-full",
              share >= 1
                ? "bg-[#3FB950]"
                : share > 0
                  ? "bg-[#F5B83D]"
                  : "bg-[#3A3A3A]",
            )}
            style={{ width: `${Math.max(share, 0.04) * 100}%` }}
          />
        </div>
      ) : null}
    </div>
  );
}

/** How alike the export is to the preview: the number, a bar with the "identical" mark. */
function Likeness({ ssim }: { ssim: number | null }) {
  const t = useTranslations("capcutTemplates");
  if (ssim === null)
    return <p className="text-[11px] text-[#9A9A9A]">{t("checkNoScore")}</p>;
  const same = ssim >= SSIM_SAME - 0.01;
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between text-xs">
        <span className="text-[#9A9A9A]">{t("similarity")}</span>
        <span
          className={cn(
            "text-base font-semibold tabular-nums",
            same ? "text-[#6FD37E]" : "text-[#F5C76A]",
          )}
        >
          {ssim.toFixed(3)}
        </span>
      </div>
      <div className="relative h-1 overflow-hidden rounded-full bg-white/[0.06]">
        <div
          className={cn(
            "h-full rounded-full",
            same ? "bg-[#3FB950]" : "bg-[#F5B83D]",
          )}
          style={{ width: `${Math.min(1, ssim) * 100}%` }}
        />
        <span
          className="absolute inset-y-0 w-px bg-white/50"
          style={{ left: `${SSIM_SAME * 100}%` }}
        />
      </div>
      <p className="text-[11px] text-[#9A9A9A]">
        {same ? t("similarSame") : t("similarOffShort")}
      </p>
    </div>
  );
}
