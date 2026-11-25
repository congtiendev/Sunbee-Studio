import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FileInput } from "@/components/ui/file-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import { apiClient } from "@/lib/api-client";
import { categoryLabel } from "@/pages/main/library/sound-effects/category-style";
import type { SystemSoundCategory } from "@shared/types";
import { useState } from "react";

interface UploadSoundsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categories: SystemSoundCategory[];
  /** The category the list is showing, if any: where the files go unless changed. */
  initialCategory?: string;
  /** Called once the files are on the server (also when only some of them made it). */
  onUploaded: () => void;
}

/** Adds audio files (mp3, wav…) to the shared sound library, into one category. */
export function UploadSoundsDialog({ open, onOpenChange, ...props }: UploadSoundsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {/* Mounted only while open, so every opening starts clean. */}
        {open && <UploadForm onClose={() => onOpenChange(false)} {...props} />}
      </DialogContent>
    </Dialog>
  );
}

function UploadForm({
  categories,
  initialCategory,
  onUploaded,
  onClose,
}: Omit<UploadSoundsDialogProps, "open" | "onOpenChange"> & { onClose: () => void }) {
  const t = useTranslations("soundEffects");
  const tCommon = useTranslations("common");
  const [files, setFiles] = useState<File[]>([]);
  const [category, setCategory] = useState(
    categories.some((c) => c.id === initialCategory) ? initialCategory! : (categories[0]?.id ?? ""),
  );
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (files.length === 0 || !category) return;
    setUploading(true);
    setError(null);
    const failed: string[] = [];
    let done = 0;
    for (const file of files) {
      try {
        await apiClient.assets.systemSounds.upload(file, category);
        done++;
      } catch (err) {
        failed.push(`${file.name}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    if (done > 0) onUploaded();
    if (failed.length === 0) {
      onClose();
      return;
    }
    // Keep the dialog open on what didn't make it, so it can be fixed or tried again.
    setFiles((prev) => prev.filter((file) => failed.some((line) => line.startsWith(`${file.name}: `))));
    setError(failed.join("\n"));
    setUploading(false);
  };

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <DialogHeader>
        <DialogTitle>{t("upload.title")}</DialogTitle>
      </DialogHeader>

      <label className="grid gap-1.5 text-sm font-medium text-gray-700 dark:text-gray-300">
        {t("upload.category")}
        <Select value={category} onValueChange={(value) => setCategory(value as string)}>
          <SelectTrigger className="w-full">
            <SelectValue>
              {() => {
                const picked = categories.find((c) => c.id === category);
                return picked ? categoryLabel(t, picked.id, picked.title) : "";
              }}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {categories.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {categoryLabel(t, c.id, c.title)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </label>

      <div className="grid gap-1.5">
        <label htmlFor="upload-sound-files" className="text-sm font-medium text-gray-700 dark:text-gray-300">
          {t("upload.files")}
        </label>
        <FileInput
          id="upload-sound-files"
          multiple
          accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac"
          disabled={uploading}
          onChange={(event) => setFiles([...(event.target.files ?? [])])}
        />
        <p className="text-xs text-gray-400 dark:text-gray-500">{t("upload.hint")}</p>
      </div>

      {error && <p className="text-sm whitespace-pre-line text-red-500 dark:text-red-400">{error}</p>}

      <DialogFooter>
        <Button type="button" variant="outline" disabled={uploading} onClick={onClose}>
          {tCommon("cancel")}
        </Button>
        <Button type="submit" disabled={uploading || files.length === 0}>
          {uploading && <Spinner />}
          {t("upload.submit", { count: files.length })}
        </Button>
      </DialogFooter>
    </form>
  );
}
