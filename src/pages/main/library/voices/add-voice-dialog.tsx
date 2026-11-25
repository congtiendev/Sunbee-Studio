import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FileInput } from "@/components/ui/file-input";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import { apiClient } from "@/lib/api-client";
import type { VoiceProfile } from "@shared/types";
import { useState } from "react";

interface AddVoiceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (profile: VoiceProfile) => void;
}

/** Makes a voice from the user's own recording (the local engine clones it). */
export function AddVoiceDialog({ open, onOpenChange, ...props }: AddVoiceDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {/* Mounted only while open, so every opening starts clean. */}
        {open && <AddVoiceForm onClose={() => onOpenChange(false)} {...props} />}
      </DialogContent>
    </Dialog>
  );
}

function AddVoiceForm({ onCreated, onClose }: Omit<AddVoiceDialogProps, "open" | "onOpenChange"> & { onClose: () => void }) {
  const t = useTranslations("voiceLibrary.add");
  const tCommon = useTranslations("common");
  const [name, setName] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!file) return;
    setSaving(true);
    setError(null);
    try {
      onCreated(await apiClient.voiceover.create(name.trim() || file.name.replace(/\.[^.]+$/, ""), file));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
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
        <DialogTitle>{t("title")}</DialogTitle>
      </DialogHeader>

      <div className="grid gap-1.5">
        <label htmlFor="add-voice-file" className="text-sm font-medium text-gray-700 dark:text-gray-300">
          {t("file")}
        </label>
        <FileInput
          id="add-voice-file"
          accept="audio/*,.wav,.mp3,.m4a,.ogg,.flac,.aac"
          disabled={saving}
          onChange={(event) => {
            const picked = event.target.files?.[0] ?? null;
            setFile(picked);
            // A name from the file, until the person types their own.
            if (picked && !name.trim()) setName(picked.name.replace(/\.[^.]+$/, ""));
          }}
        />
        <p className="text-xs text-gray-400 dark:text-gray-500">{t("hint")}</p>
      </div>

      <div className="grid gap-1.5">
        <label htmlFor="add-voice-name" className="text-sm font-medium text-gray-700 dark:text-gray-300">
          {t("name")}
        </label>
        <Input id="add-voice-name" value={name} onChange={(event) => setName(event.target.value)} placeholder={t("namePlaceholder")} disabled={saving} />
      </div>

      {error && <p className="text-sm text-red-500 dark:text-red-400">{error}</p>}

      <DialogFooter>
        <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
          {tCommon("cancel")}
        </Button>
        <Button type="submit" disabled={saving || !file}>
          {saving && <Spinner />}
          {t("submit")}
        </Button>
      </DialogFooter>
    </form>
  );
}
