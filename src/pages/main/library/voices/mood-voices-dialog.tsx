import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import { PlayIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import type { VoiceProfile } from "@shared/types";
import { VOICE_MOODS, type VoiceMood } from "@shared/voice-delivery";
import { useEffect, useRef, useState } from "react";

interface MoodVoicesDialogProps {
  /** The voice whose moods are set; null = closed. */
  profile: VoiceProfile | null;
  /** All the user's voices (the choices). */
  profiles: VoiceProfile[];
  /** The line to read when listening. */
  line: string;
  onOpenChange: (open: boolean) => void;
  onSaved: (profile: VoiceProfile) => void;
}

/** "This voice itself" in the select (a select item needs a value). */
const SELF = "__self";
const MOODS = VOICE_MOODS.filter((mood) => mood !== "neutral");

/**
 * Which voice reads each mood for one voice: a line planned "excited" is read by the voice cloned from an excited
 * recording (the engine takes its way of reading from the sample), and every mood can be heard before saving.
 */
export function MoodVoicesDialog({ profile, onOpenChange, ...props }: MoodVoicesDialogProps) {
  return (
    <Dialog open={profile !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {/* Mounted only while open, so every opening starts from the voice's saved choices. */}
        {profile && (
          <MoodVoicesForm
            key={profile.id}
            profile={profile}
            onClose={() => onOpenChange(false)}
            {...props}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function MoodVoicesForm({
  profile,
  profiles,
  line,
  onSaved,
  onClose,
}: Omit<MoodVoicesDialogProps, "profile" | "onOpenChange"> & {
  profile: VoiceProfile;
  onClose: () => void;
}) {
  const t = useTranslations("voiceLibrary.moods");
  const tCommon = useTranslations("common");
  const [picks, setPicks] = useState<Partial<Record<VoiceMood, string>>>(
    () => ({ ...profile.moodVoices }),
  );
  const [saving, setSaving] = useState(false);
  const [listening, setListening] = useState<VoiceMood | null>(null);
  const [error, setError] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const urls = useRef<string[]>([]);
  useEffect(
    () => () => {
      audio.current?.pause();
      urls.current.forEach((url) => URL.revokeObjectURL(url));
    },
    [],
  );

  const others = profiles.filter((p) => p.id !== profile.id);
  const nameOf = (id: string | undefined) =>
    (id && others.find((p) => p.id === id)?.name) || t("self");

  /** Reads the line as a line of this mood, with the voice picked for it (saved or not). */
  const listen = async (mood: VoiceMood) => {
    const text = line.trim() || t("sampleLine");
    setListening(mood);
    setError(null);
    try {
      const blob = await apiClient.voiceover.preview(picks[mood] ?? profile.id, text, mood);
      const url = URL.createObjectURL(blob);
      urls.current.push(url);
      audio.current?.pause();
      audio.current = new Audio(url);
      await audio.current.play();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setListening(null);
    }
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const moods = Object.fromEntries(MOODS.map((mood) => [mood, picks[mood] ?? null]));
      onSaved(await apiClient.voiceover.setMoods(profile.id, moods));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("title", { name: profile.name })}</DialogTitle>
        <DialogDescription>{t("description")}</DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-3">
        {MOODS.map((mood) => (
          <div key={mood} className="flex items-center gap-3">
            <span className="w-28 shrink-0 text-sm font-medium text-gray-700 dark:text-gray-300">
              {t(`names.${mood}`)}
            </span>
            <Select
              value={picks[mood] ?? SELF}
              onValueChange={(value) =>
                setPicks((prev) => ({
                  ...prev,
                  [mood]: value === SELF ? undefined : (value as string),
                }))
              }
            >
              <SelectTrigger className="min-w-0 flex-1">
                <SelectValue>{() => nameOf(picks[mood])}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SELF}>{t("self")}</SelectItem>
                {others.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="button"
              size="xs"
              variant="outline"
              aria-label={t("listen")}
              disabled={listening !== null}
              onClick={() => void listen(mood)}
            >
              {listening === mood ? <Spinner /> : <PlayIcon className="size-4" />}
            </Button>
          </div>
        ))}
        <p className="text-xs text-gray-500 dark:text-gray-400">{t("hint")}</p>
        {error && <p className="text-sm text-red-500 dark:text-red-400">{error}</p>}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          {tCommon("cancel")}
        </Button>
        <Button type="button" disabled={saving} onClick={() => void save()}>
          {saving && <Spinner />}
          {t("save")}
        </Button>
      </DialogFooter>
    </>
  );
}
