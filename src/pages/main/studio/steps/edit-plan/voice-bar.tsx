import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useTranslations } from "@/i18n";
import { MicrophoneIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { useEffect, useState } from "react";
import VoicePanel from "./voice-panel";

/**
 * The narration voice, out in the open on step 3: whose voice reads the video now, and a button to change it (the
 * voice picker, listening and reading the scenes again open in a dialog, so nothing starts until it is asked for).
 */
export default function VoiceBar({
  videoId,
  sceneIndices,
  unvoicedScenes,
  sampleText,
  disabled,
  onGenerated,
  onBusyChange,
}: {
  videoId: string;
  /** The scenes the voice is read for. */
  sceneIndices: number[];
  unvoicedScenes: number[];
  sampleText: string;
  /** A build or an export is running. */
  disabled: boolean;
  /** The scenes were read again: build on the new voice. */
  onGenerated: () => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const t = useTranslations("videoStudio.editPlan.picks");
  const [open, setOpen] = useState(false);
  const [name, setName] = useState<string | null>(null);

  // The voice's name: read again whenever the dialog closes (it may have been changed there).
  useEffect(() => {
    if (open) return;
    let active = true;
    Promise.all([apiClient.videos.get(videoId), apiClient.voiceover.list()])
      .then(([video, profiles]) => {
        if (!active) return;
        setName(profiles.find((p) => p.id === video.voiceProfileId)?.name ?? null);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [videoId, open]);

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-gray-200 px-4 py-3 dark:border-gray-800">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-emerald-400 to-teal-500 text-white">
        <MicrophoneIcon className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-gray-800 dark:text-white/90">{t("voiceTitle")}</p>
        <p className="truncate text-xs text-gray-500 dark:text-gray-400">
          {name ?? t("voiceDefault")}
          {unvoicedScenes.length > 0 && <span className="ms-2 font-medium text-amber-700 dark:text-amber-300">{t("voiceUnvoiced", { count: unvoicedScenes.length })}</span>}
        </p>
      </div>
      <Button variant="outline" size="sm" className="rounded-full" disabled={disabled} onClick={() => setOpen(true)}>
        {t("voiceChange")}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t("voiceTitle")}</DialogTitle>
            <DialogDescription>{t("voiceHint")}</DialogDescription>
          </DialogHeader>
          <VoicePanel
            videoId={videoId}
            sceneIndices={sceneIndices}
            sampleText={sampleText}
            unvoicedScenes={unvoicedScenes}
            onBusyChange={onBusyChange}
            onGenerated={() => {
              setOpen(false);
              onGenerated();
            }}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
