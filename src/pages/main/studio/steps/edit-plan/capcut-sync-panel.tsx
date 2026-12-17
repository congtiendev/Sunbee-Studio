import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import {
  CameraIcon,
  HourglassIcon,
  MusicIcon,
  SoundIcon,
  TextIcon,
  TrashBinIcon,
  type IconProps,
} from "@/icons";
import { apiClient } from "@/lib/api-client";
import { RowActionButton } from "@/pages/main/library/sound-effects/sound-row";
import { cn } from "@/utils";
import type {
  CapcutDraftInfo,
  PullResponse,
  StoredEditOp,
} from "@shared/edit-overrides";
import type { EditPlanResponse } from "@shared/edit-plan";
import { useEffect, useState, type ComponentType } from "react";

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Cover art for a saved edit's row, by what it changes (like a sound's category on the Sound page). */
function opCover(op: StoredEditOp): {
  gradient: string;
  Icon: ComponentType<IconProps>;
} {
  switch (op.kind) {
    case "sfx.add":
    case "sfx.remove":
    case "sfx.move":
    case "sfx.volume":
      return { gradient: "from-sky-400 to-indigo-500", Icon: SoundIcon };
    case "music.set":
    case "music.cue":
    case "music.add":
      return { gradient: "from-brand-400 to-brand-600", Icon: MusicIcon };
    case "visual.trim":
    case "visual.remove":
    case "overlay.add":
    case "overlay.set":
      return { gradient: "from-amber-300 to-orange-400", Icon: CameraIcon };
    case "text.edit":
    case "text.style":
      return { gradient: "from-pink-400 to-rose-500", Icon: TextIcon };
    case "gap.set":
      return { gradient: "from-slate-400 to-slate-600", Icon: HourglassIcon };
    case "shot.drop":
    case "layer.box":
    case "layer.flip":
    case "layer.drop":
      return { gradient: "from-emerald-400 to-teal-500", Icon: CameraIcon };
  }
}

/** A saved edit in one line (its kind and what it targets). */
function describe(op: StoredEditOp): string {
  const file = (path: string) => path.split(/[\\/]/).pop() ?? path;
  switch (op.kind) {
    case "sfx.add":
      return `+ ${op.sound.name} @ ${op.anchor.cueId}`;
    case "sfx.remove":
      return `− ${file(op.target.path)} @ ${op.target.anchor.cueId}`;
    case "sfx.move":
      return `↔ ${file(op.target.path)} → ${op.anchor.cueId}`;
    case "sfx.volume":
      return `🔊 ${file(op.target.path)} ${Math.round(op.volume * 100)}%`;
    case "music.set":
      return op.off ? "♪ off" : `♪ ×${(op.volume ?? 1).toFixed(2)}`;
    case "music.cue":
      return op.off ? `♪ off @ ${op.anchor.cueId}` : `♪ ${op.sound?.name ?? ""} ×${(op.volume ?? 1).toFixed(2)} @ ${op.anchor.cueId}`.trim();
    case "music.add":
      return `♪+ ${op.sound.name} ${op.from.cueId} → ${op.to.cueId}`;
    case "visual.trim":
      return `✂ ${op.clipId} (${op.startDeltaMs >= 0 ? "+" : ""}${op.startDeltaMs} / ${op.durationDeltaMs >= 0 ? "+" : ""}${op.durationDeltaMs} ms)`;
    case "visual.remove":
      return `− ${op.clipId}`;
    case "text.style":
      return `Aa ${[op.font?.name, op.size === undefined ? "" : `×${op.size.toFixed(3)}`].filter(Boolean).join(" ")}`;
    case "text.edit":
      return `T ${op.clipId}${op.text ? `: ${op.text.slice(0, 40)}` : ""}`;
    case "gap.set":
      return `… ${op.afterVoiceClip} → ${op.ms} ms`;
    case "shot.drop":
      return `− cảnh ${op.sceneIndex} shot ${op.shotOrder}`;
    case "layer.drop":
      return `− chi tiết ở cảnh ${op.sceneIndex}`;
    case "layer.box":
      return `▭ cảnh ${op.sceneIndex} shot ${op.shotOrder}: ${Math.round(op.box.left * 100)},${Math.round(op.box.top * 100)} ${Math.round(op.box.width * 100)}×${Math.round(op.box.height * 100)}%`;
    case "layer.flip":
      return `⇋ cảnh ${op.sceneIndex} shot ${op.shotOrder}: ${op.flip ? "lật ngang" : "bỏ lật"}`;
    case "overlay.add":
      return `🖼+ ${op.image.name} ${(op.look.startMs / 1000).toFixed(1)}–${((op.look.startMs + op.look.durationMs) / 1000).toFixed(1)} s`;
    case "overlay.set":
      return op.remove ? `🖼− ${op.clipId}` : `🖼 ${op.clipId} ${((op.look?.startMs ?? 0) / 1000).toFixed(1)} s`;
  }
}

/**
 * Two-way sync with CapCut: lists the CapCut projects Sunbee wrote for this video, reads what a person
 * changed in one (nothing is saved until they pick), and shows the hand edits kept for the video.
 */
export default function CapcutSyncPanel({
  videoId,
  edits,
  refreshKey,
  onSaved,
}: {
  videoId: string;
  /** What the current plan did with the saved edits. */
  edits: EditPlanResponse["edits"];
  /** Changes when a new CapCut project was exported (the list is read again). */
  refreshKey: string | null;
  /** The saved edits changed: the plan is rebuilt. */
  onSaved: () => void;
}) {
  const t = useTranslations("videoStudio.editPlan.sync");
  const [drafts, setDrafts] = useState<CapcutDraftInfo[]>([]);
  const [folder, setFolder] = useState("");
  const [saved, setSaved] = useState<StoredEditOp[]>([]);
  const [pulled, setPulled] = useState<PullResponse | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [pulling, setPulling] = useState(false);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Bumped when the saved edits change, to read the lists again. */
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiClient.editPlan.capcutDrafts(videoId),
      apiClient.editPlan.overrides(videoId),
    ])
      .then(([list, ops]) => {
        if (!active) return;
        setDrafts(list);
        setSaved(ops);
        setFolder((current) =>
          list.some((d) => d.folderName === current)
            ? current
            : (list[0]?.folderName ?? ""),
        );
      })
      .catch((err) => {
        if (active) setError(errorMessage(err));
      });
    return () => {
      active = false;
    };
  }, [videoId, refreshKey, reload]);

  const pull = async () => {
    setPulling(true);
    setError(null);
    setDone(false);
    setPulled(null);
    try {
      const result = await apiClient.editPlan.pullCapcut(videoId, folder);
      setPulled(result);
      setPicked(
        new Set(result.changes.filter((c) => c.supported).map((c) => c.id)),
      );
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPulling(false);
    }
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await apiClient.editPlan.applyPulled(videoId, folder, [...picked]);
      setPulled(null);
      setDone(true);
      setReload((n) => n + 1);
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    setError(null);
    try {
      await apiClient.editPlan.deleteOverride(videoId, id);
      setReload((n) => n + 1);
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const current = drafts.find((d) => d.folderName === folder);

  return (
    <div className="space-y-4 rounded-2xl bg-gray-50 p-4 dark:bg-white/[0.04]">
      <div>
        <h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">
          {t("title")}
        </h3>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          {t("description")}
        </p>
      </div>

      {drafts.length === 0 ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {t("noProjects")}
        </p>
      ) : (
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1 basis-64 space-y-1.5">
            <Label htmlFor="sync-project">{t("project")}</Label>
            <Select
              value={folder}
              onValueChange={(v) => setFolder(v as string)}
            >
              <SelectTrigger id="sync-project" className="w-full sm:w-96">
                <SelectValue>{() => folder}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {drafts.map((d) => (
                  <SelectItem key={d.folderName} value={d.folderName}>
                    {d.folderName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {current && (
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {current.savedAt
                  ? t("savedAt", {
                      time: new Date(current.savedAt).toLocaleString(),
                    })
                  : t("neverOpened")}
              </p>
            )}
          </div>
          <Button
            type="button"
            variant="outline"
            className="gap-1.5 rounded-full"
            disabled={pulling || !current?.savedAt}
            onClick={() => void pull()}
          >
            {pulling && <Spinner className="size-4" />}
            {pulling ? t("pulling") : t("pull")}
          </Button>
        </div>
      )}

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {pulled && pulled.changes.length === 0 && (
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {t("noChanges")}
        </p>
      )}
      {pulled && pulled.changes.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-semibold text-gray-800 dark:text-white/90">
            {t("found", { count: pulled.changes.length })}
          </p>
          <ul className="-mx-2 space-y-0.5">
            {pulled.changes.map((change) => (
              <li
                key={change.id}
                className="flex items-start gap-3 rounded-xl px-2 py-2 text-sm transition-colors hover:bg-white dark:hover:bg-white/[0.04]"
              >
                <Checkbox
                  id={`pull-${change.id}`}
                  disabled={!change.supported}
                  checked={picked.has(change.id)}
                  onCheckedChange={(checked) =>
                    setPicked((prev) => {
                      const next = new Set(prev);
                      if (checked) next.add(change.id);
                      else next.delete(change.id);
                      return next;
                    })
                  }
                />
                <Label
                  htmlFor={`pull-${change.id}`}
                  className={cn(
                    "font-normal",
                    !change.supported && "text-gray-400 dark:text-gray-500",
                  )}
                >
                  {change.label}
                  {!change.supported && ` (${t("notSupported")})`}
                </Label>
              </li>
            ))}
          </ul>
          <Button
            type="button"
            className="gap-1.5 rounded-full"
            disabled={saving || picked.size === 0}
            onClick={() => void save()}
          >
            {saving && <Spinner className="size-4" />}
            {saving ? t("saving") : t("save", { count: picked.size })}
          </Button>
        </div>
      )}
      {done && (
        <Alert>
          <AlertDescription>{t("saved")}</AlertDescription>
        </Alert>
      )}

      <div className="space-y-2">
        <h4 className="flex items-baseline gap-2 text-sm font-semibold text-gray-800 dark:text-white/90">
          {t("savedTitle")}
          {saved.length > 0 && (
            <span className="text-xs font-normal text-gray-400 dark:text-gray-500">
              {saved.length}
            </span>
          )}
        </h4>
        {saved.length === 0 ? (
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {t("savedEmpty")}
          </p>
        ) : (
          <ul className="-mx-2 space-y-0.5">
            {saved.map((op) => {
              const { gradient, Icon } = opCover(op);
              const line = describe(op);
              return (
                <li
                  key={op.id}
                  className="group flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-white dark:hover:bg-white/[0.04]"
                >
                  <span
                    className={cn(
                      "flex size-12 shrink-0 items-center justify-center rounded-lg bg-linear-to-br text-white shadow-theme-xs",
                      gradient,
                    )}
                  >
                    <Icon className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className="block truncate font-mono text-sm font-medium text-gray-800 dark:text-white/90"
                      title={line}
                    >
                      {line}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-gray-500 dark:text-gray-400">
                      {t(`source.${op.source}`)}
                    </span>
                  </span>
                  <RowActionButton
                    label={t("remove")}
                    onClick={() => void remove(op.id)}
                  >
                    <TrashBinIcon className="size-5" />
                  </RowActionButton>
                </li>
              );
            })}
          </ul>
        )}
        {edits && edits.applied > 0 && (
          <p className="text-xs text-green-600 dark:text-green-400">
            {t("applied", { count: edits.applied })}
          </p>
        )}
        {edits && edits.orphaned.length > 0 && (
          <p className="text-xs text-amber-600 dark:text-amber-400">
            {t("orphaned", { count: edits.orphaned.length })}
          </p>
        )}
        {edits && edits.unsupported.length > 0 && (
          <p className="text-xs text-amber-600 dark:text-amber-400">
            {t("unsupported", { count: edits.unsupported.length })}
          </p>
        )}
      </div>
    </div>
  );
}
