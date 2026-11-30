import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useTranslations } from "@/i18n";
import { MicrophoneIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { useEffect, useState } from "react";
import VoicePanel from "./voice-panel";

/**
 * The narration voice as a tab of the editor's bin, next to the library: it names whose voice reads the video now
 * (and flags scenes still without one), and a click opens the voice picker, listening and reading the scenes again in
 * a dialog, so nothing starts until it is asked for.
 */
export default function VoiceTab({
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
        setName(
          profiles.find((p) => p.id === video.voiceProfileId)?.name ?? null,
        );
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [videoId, open]);

  return (
    <>
      {/* Only the icon, so the other tabs keep their room; the voice's name is in its tooltip. */}
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        title={`${t("voiceTitle")}: ${name ?? t("voiceDefault")}${unvoicedScenes.length > 0 ? ` — ${t("voiceUnvoiced", { count: unvoicedScenes.length })}` : ""}`}
        aria-label={`${t("voiceTitle")}: ${name ?? t("voiceDefault")}`}
        className="relative flex h-full shrink-0 cursor-pointer items-center px-2.5 text-[#8A8A8A] hover:text-[#E5E5E5] disabled:cursor-not-allowed disabled:opacity-50"
      >
        <MicrophoneIcon className="size-3.5" />
        {unvoicedScenes.length > 0 && (
          <span className="absolute end-1.5 top-1.5 size-1.5 rounded-full bg-amber-400" />
        )}
      </button>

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
    </>
  );
}
