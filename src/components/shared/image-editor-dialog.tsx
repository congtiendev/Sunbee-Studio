import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useTranslations } from "@/i18n";
import type { ImageToolsSaveResponse, ImageToolsTarget } from "@shared/image-tools";
import { ImageEditor } from "./image-editor";

/** The image tools' editor in a dialog, opened from the studio on a picked picture. */
export function ImageEditorDialog({
  open,
  onOpenChange,
  target,
  suggestion,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The picture (null keeps the dialog closed). */
  target: ImageToolsTarget | null;
  suggestion?: string;
  onSaved?: (result: ImageToolsSaveResponse) => void;
}) {
  const t = useTranslations("imageTools");
  return (
    <Dialog open={open && target !== null} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[94vh] flex-col overflow-y-auto sm:max-w-6xl">
        <DialogHeader>
          <DialogTitle>{t("dialogTitle")}</DialogTitle>
          <DialogDescription>{t("dialogDescription")}</DialogDescription>
        </DialogHeader>
        {target ? (
          <ImageEditor
            key={`${target.fileId}|${target.assetId ?? ""}`}
            target={target}
            suggestion={suggestion}
            onSaved={onSaved}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
