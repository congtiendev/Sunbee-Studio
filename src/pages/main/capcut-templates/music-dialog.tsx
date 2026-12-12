import { MusicLibrary } from "@/components/shared/music-library";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useTranslations } from "@/i18n";
import type { LibraryAsset } from "@shared/types";

/**
 * Background music for a template (4/12/2026, the user: "a thin timeline to replace the background music or insert a
 * voice"): the shared background-music library (`MusicLibrary`, the same as Threads → Video's) — the "Nhạc nền"
 * folder, a track from an audio file, or the music of a video link / uploaded video. Picking one puts it in place of
 * the template's own sound.
 */
export function MusicDialog({
  open,
  onOpenChange,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (asset: LibraryAsset) => void;
}) {
  const t = useTranslations("capcutTemplates.music");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl [&>*]:min-w-0">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
        </DialogHeader>
        {open ? (
          <MusicLibrary onPick={(asset) => asset && onPick(asset)} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
