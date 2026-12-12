import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { NameDialog } from "@/components/shared/name-dialog";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import {
  ArrowLeftIcon,
  DownloadIcon,
  FloppyDiscIcon,
  LinkIcon,
  PencilIcon,
  PlusIcon,
  RegenerateIcon,
  ShareIcon,
  SparkIcon,
  TrashBinIcon,
  UploadIcon,
} from "@/icons";
import { cn } from "@/utils";
import type {
  CapcutTemplate,
  CapcutTemplateWork,
} from "@shared/capcut-templates";
import { useState, type ComponentProps } from "react";
import { CoverThumb } from "./cover-panel";
import { PublishDialog } from "./publish-dialog";
import { sameWork, savedWork } from "./work";

const seconds = (ms: number) => Math.round(ms / 1000);

/** A button of the editor's top bar: quiet (outline) or the main action. */
function TopButton({
  primary,
  className,
  ...props
}: { primary?: boolean } & ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md px-3 text-xs font-semibold whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-40",
        primary
          ? "bg-[#2D8CEB] text-white hover:bg-[#4BA3FF]"
          : "bg-white/[0.06] text-[#E5E5E5] hover:bg-white/[0.1] hover:text-white",
        className,
      )}
      {...props}
    />
  );
}

/**
 * The template editor's top bar: back to the templates, what the template is, whether the work is saved, and the
 * actions on it (save a version, make the CapCut project, export + compare, delete).
 */
export function EditorBar({
  template,
  work,
  title,
  busy,
  onBack,
  onSave,
  onBuild,
  onUpdate,
  onPull,
  sync,
  onCheck,
  onDelete,
  onRename,
  onNewTemplate,
}: {
  template: CapcutTemplate | null;
  /** The work as set now (slots padded to the template's count). */
  work: CapcutTemplateWork | null;
  /** Shown while a link is being read (no template yet). */
  title: string;
  busy: boolean;
  onBack: () => void;
  onSave: () => Promise<void>;
  /** A new CapCut project (asks its name). */
  onBuild: () => void;
  /** The template's CapCut project updated in place (two-way sync); `overwrite`: one made before syncing, whole. */
  onUpdate: (overwrite: boolean) => void;
  /** CapCut's edits taken into the page. */
  onPull: () => void;
  /** The project's sync state: can it be synced, edits waiting in CapCut, open there. */
  sync: { syncable: boolean; waiting: number; open: boolean } | null;
  onCheck: () => void;
  onDelete: () => Promise<void>;
  /** Renames the template and its CapCut project (one name); throws with the reason it couldn't. */
  onRename: (name: string) => Promise<void>;
  /** "Đăng thành mẫu mới": the saved version as a copy of this template with a CapCut project of its own. */
  onNewTemplate: () => void;
}) {
  const t = useTranslations("capcutTemplates");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const changed =
    template && work ? !sameWork(work, savedWork(template)) : false;

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await onSave();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <header className="flex h-14 shrink-0 items-center gap-3 border-b border-[#2E2E2E] bg-[#161616] px-3">
      <button
        type="button"
        onClick={onBack}
        disabled={busy}
        title={t("listTitle")}
        aria-label={t("listTitle")}
        className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[#B5B5B5] transition-colors hover:bg-white/[0.06] hover:text-white disabled:cursor-default disabled:opacity-40"
      >
        <ArrowLeftIcon className="size-4 rtl:-scale-x-100" />
      </button>
      <span className="h-6 w-px shrink-0 bg-[#2E2E2E]" />
      <span className="block h-9 w-[1.3rem] shrink-0 overflow-hidden rounded bg-[#0b0b0c]">
        {template && work ? (
          <CoverThumb template={template} work={work} />
        ) : null}
      </span>
      <div className="min-w-0 flex-1">
        {template ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => setRenaming(true)}
            title={t("rename.title")}
            className="group/name flex max-w-full min-w-0 cursor-pointer items-center gap-1.5 rounded text-start disabled:cursor-default"
          >
            <h1 className="truncate text-sm font-semibold text-white">
              {template.title}
            </h1>
            <PencilIcon className="size-3 shrink-0 text-[#8A8A8A] opacity-0 transition-opacity group-hover/name:opacity-100 group-focus-visible/name:opacity-100" />
          </button>
        ) : (
          <h1 className="truncate text-sm font-semibold text-white">{title}</h1>
        )}
        {template ? (
          <NameDialog
            open={renaming}
            onOpenChange={setRenaming}
            title={t("rename.title")}
            placeholder={t("rename.placeholder")}
            submitLabel={t("rename.submit")}
            initialValue={template.title}
            onSubmit={async (name) => {
              await onRename(name);
              setRenaming(false);
            }}
          />
        ) : null}
        {template ? (
          <p className="flex min-w-0 items-center gap-1.5 truncate text-[11px] text-[#8A8A8A]">
            <span className="shrink-0">
              {t("chipSeconds", { seconds: seconds(template.durationMs) })}
            </span>
            <span>·</span>
            <span className="shrink-0">
              {t("chipSlots", { count: template.slots })}
            </span>
            {template.made ? (
              <span className="ms-1 shrink-0 rounded bg-cyan-400/15 px-1.5 text-cyan-200">
                {t("made.badge", { style: template.made.styleLabel })}
              </span>
            ) : (
              <a
                href={template.link}
                target="_blank"
                rel="noreferrer"
                title={t("openLink")}
                className="ms-1 inline-flex shrink-0 items-center gap-1 text-[#4BA3FF] hover:text-white"
              >
                <LinkIcon className="size-3" />
                {t("openLink")}
              </a>
            )}
          </p>
        ) : null}
      </div>

      {template ? (
        <>
          <span
            className="hidden shrink-0 items-center gap-1.5 text-[11px] text-[#9A9A9A] md:flex"
            title={
              template.draft
                ? t("draftSavedAt", {
                    time: new Date(template.draft.savedAt).toLocaleString(),
                  })
                : undefined
            }
          >
            <span
              className={cn(
                "size-1.5 rounded-full",
                changed ? "bg-[#F5B83D]" : "bg-[#3FB950]",
              )}
            />
            {error ? (
              <span className="text-red-400">{error}</span>
            ) : changed ? (
              t("unsaved")
            ) : template.draft ? (
              t("draftSaved")
            ) : (
              t("nothingYet")
            )}
          </span>
          <div className="flex shrink-0 items-center gap-1.5">
            <TopButton
              disabled={busy || saving || !changed}
              onClick={() => void save()}
              title={t("saveDraft")}
            >
              {saving ? (
                <Spinner className="size-3.5" />
              ) : (
                <FloppyDiscIcon className="size-3.5" />
              )}
              {t("saveShort")}
            </TopButton>
            {template.project ? (
              <TopButton disabled={busy} onClick={onCheck} title={t("check")}>
                <ShareIcon className="size-3.5" />
                {t("checkShort")}
              </TopButton>
            ) : null}
            {template.project ? (
              <>
                <TopButton
                  disabled={busy}
                  onClick={() => setPublishing(true)}
                  title={t("publish.buttonTitle")}
                >
                  <UploadIcon className="size-3.5" />
                  {t("publish.button")}
                </TopButton>
                <PublishDialog
                  template={template}
                  work={work}
                  open={publishing}
                  onOpenChange={setPublishing}
                  onNewTemplate={onNewTemplate}
                />
              </>
            ) : null}
            {template.project ? (
              <>
                {sync?.syncable ? (
                  <TopButton
                    disabled={busy}
                    onClick={onPull}
                    title={
                      sync.waiting
                        ? t("sync.pullWaiting", { count: sync.waiting })
                        : t("sync.pullTitle")
                    }
                    className="relative"
                  >
                    <DownloadIcon className="size-3.5" />
                    {t("sync.pull")}
                    {sync.waiting ? (
                      <span className="absolute -end-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#F5B83D] px-1 text-[9px] font-bold text-black">
                        {sync.waiting}
                      </span>
                    ) : null}
                  </TopButton>
                ) : null}
                <TopButton
                  disabled={busy}
                  onClick={onBuild}
                  title={t("sync.newTitle")}
                  aria-label={t("sync.new")}
                  className="px-2"
                >
                  <PlusIcon className="size-3.5" />
                </TopButton>
                <TopButton
                  primary
                  disabled={busy}
                  onClick={() =>
                    sync?.syncable ? onUpdate(false) : setConfirmOverwrite(true)
                  }
                  title={
                    sync?.open
                      ? t("sync.updateOpen")
                      : sync?.syncable
                        ? t("sync.updateTitle")
                        : t("sync.overwriteTitle")
                  }
                >
                  <RegenerateIcon className="size-3.5" />
                  {t("sync.update")}
                </TopButton>
                <ConfirmDialog
                  open={confirmOverwrite}
                  onOpenChange={setConfirmOverwrite}
                  title={t("sync.overwriteConfirmTitle")}
                  description={t("sync.overwriteConfirm", {
                    name: template.project.folderName,
                  })}
                  confirmLabel={t("sync.overwrite")}
                  destructive
                  onConfirm={async () => onUpdate(true)}
                  // Or keep that project as it is and make a new one beside it (the "+" button's own action).
                  alternative={{ label: t("sync.new"), onClick: onBuild }}
                />
              </>
            ) : (
              <TopButton
                primary
                disabled={busy}
                onClick={onBuild}
                title={t("build")}
              >
                <SparkIcon className="size-3.5" />
                {t("buildShort")}
              </TopButton>
            )}
          </div>
          <span className="h-6 w-px shrink-0 bg-[#2E2E2E]" />
          <button
            type="button"
            title={t("delete")}
            aria-label={t("delete")}
            disabled={busy}
            onClick={() => setConfirmDelete(true)}
            className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[#8A8A8A] transition-colors hover:bg-red-500/10 hover:text-red-400 disabled:opacity-40"
          >
            <TrashBinIcon className="size-4" />
          </button>
          <ConfirmDialog
            open={confirmDelete}
            onOpenChange={setConfirmDelete}
            title={t("deleteTitle")}
            description={t("deleteDescription")}
            confirmLabel={t("delete")}
            destructive
            onConfirm={onDelete}
          />
        </>
      ) : null}
    </header>
  );
}
