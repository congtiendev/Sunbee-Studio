import { Button } from "@/components/ui/button";
import { useTranslations } from "@/i18n";
import { apiClient } from "@/lib/api-client";
import { timeOfAnchor } from "@shared/edit-anchors";
import type { StoredEditOp } from "@shared/edit-overrides";
import type { EditPlanResponse } from "@shared/edit-plan";
import { useEffect, useState } from "react";
import { clock } from "../edit-plan/listen";
import { spokenLines } from "../edit-plan/edit-staging";

const fileName = (path: string) => (path.split(/[\\/]/).pop() ?? path).replace(/\.[^.]+$/, "");

/** The film's saved hand edits, newest first; removing one puts that part back as the film was made. */
export default function SavedEdits({
  videoId,
  plan,
  version,
  disabled,
  onChanged,
  onError,
}: {
  videoId: string;
  plan: EditPlanResponse;
  /** Changes when the edits did: the list is read again. */
  version: number;
  disabled: boolean;
  onChanged: () => void;
  onError: (message: string) => void;
}) {
  const t = useTranslations("agentEditor.film");
  const [ops, setOps] = useState<StoredEditOp[]>([]);

  useEffect(() => {
    let active = true;
    apiClient.editPlan
      .overrides(videoId)
      .then((list) => active && setOps(list))
      .catch((err) => active && onError(err instanceof Error ? err.message : String(err)));
    return () => {
      active = false;
    };
  }, [videoId, version, onError]);

  if (!ops.length) return null;
  const lines = spokenLines(plan.timeline);
  const at = (anchor: { cueId: string; offsetMs: number }) => {
    const ms = timeOfAnchor(lines, anchor);
    return ms === null ? "" : clock(ms);
  };

  /** One edit in plain words: when, what, on which sound or line. */
  const describe = (op: StoredEditOp): [string, string] => {
    switch (op.kind) {
      case "sfx.add":
        return [at(op.anchor), t("ops.add", { name: op.sound.name })];
      case "sfx.remove":
        return [at(op.target.anchor), t("ops.remove", { name: fileName(op.target.path) })];
      case "sfx.move":
        return [at(op.anchor), t("ops.move", { name: fileName(op.target.path) })];
      case "sfx.volume":
        return [at(op.target.anchor), t("ops.volume", { name: fileName(op.target.path), percent: Math.round(op.volume * 100) })];
      case "text.edit":
        return ["", op.text ? t("ops.words", { words: op.text }) : t("ops.timing", { line: plan.timeline.subtitles.find((c) => c.id === op.clipId)?.text ?? op.clipId })];
      case "text.style":
        return ["", t("ops.style")];
      case "music.add":
      case "music.cue":
      case "music.set":
        return ["", t("ops.music")];
      default:
        return ["", op.kind];
    }
  };

  const remove = async (id: string) => {
    try {
      await apiClient.editPlan.deleteOverride(videoId, id);
      onChanged();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <details className="rounded-xl bg-gray-50 p-3 dark:bg-white/[0.04]">
      <summary className="cursor-pointer text-sm font-semibold text-gray-800 dark:text-white/90">{t("savedEdits", { count: ops.length })}</summary>
      <ul className="mt-2 max-h-72 custom-scrollbar space-y-1 overflow-y-auto">
        {[...ops].reverse().map((op) => {
          const [when, what] = describe(op);
          return (
            <li key={op.id} className="flex items-center gap-3 text-sm text-gray-700 dark:text-gray-300">
              <span className="w-10 shrink-0 text-gray-500 tabular-nums dark:text-gray-400">{when}</span>
              <span className="min-w-0 flex-1 truncate" title={what}>
                {what}
              </span>
              <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => void remove(op.id)}>
                {t("undoEdit")}
              </Button>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
