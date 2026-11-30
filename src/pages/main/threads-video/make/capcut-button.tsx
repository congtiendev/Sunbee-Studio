import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import { UploadIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { BarButton } from "@/pages/main/studio/steps/edit-plan/editor-ui";
import { useState } from "react";

const errorMessage = (err: unknown) =>
  err instanceof Error ? err.message : String(err);

/**
 * "Xuất sang CapCut" (30/11/2026): the video as a new CapCut project, built from the same plan as "Dựng video" (the
 * parts not read yet are read first), to finish by hand in CapCut. Says where the project went, or why it failed.
 */
export function CapcutButton({
  videoId,
  disabled,
  onNotice,
  onError,
}: {
  videoId: string;
  disabled?: boolean;
  /** The project was made: what to tell (null clears it). */
  onNotice: (message: string | null) => void;
  /** The export failed (null clears it). */
  onError: (message: string | null) => void;
}) {
  const t = useTranslations("threadsVideo.make.capcut");
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    onNotice(null);
    onError(null);
    try {
      const made = await apiClient.threadsVideo.videos.exportCapcut(videoId);
      onNotice(
        t("done", {
          name: made.folderName,
          seconds: Math.round(made.durationMs / 1000),
        }),
      );
    } catch (err) {
      onError(t("failed", { error: errorMessage(err) }));
    } finally {
      setBusy(false);
    }
  };
  return (
    <BarButton
      disabled={disabled || busy}
      title={t("hint")}
      onClick={() => void run()}
    >
      {busy ? (
        <Spinner className="size-3.5" />
      ) : (
        <UploadIcon className="size-3.5" />
      )}
      {busy ? t("running") : t("start")}
    </BarButton>
  );
}
