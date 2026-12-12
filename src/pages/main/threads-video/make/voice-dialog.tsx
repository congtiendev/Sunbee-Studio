import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import { CheckIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils";
import type { VoiceProfile } from "@shared/types";
import { voiceGroupOf } from "@shared/voice-groups";
import { useEffect, useRef, useState } from "react";
import { GlassPauseIcon, GlassPlayIcon } from "../player-icons";

/**
 * The voice of one part of a card, chosen by hand from the timeline (30/11/2026: "click a voice there and replace
 * it"): the user's voices, each heard reading this very part before it is picked; "Tự động" goes back to the voice
 * the video chooses on its own (its voice, or the commenter's own).
 */
export function VoiceDialog({
  words,
  value,
  chosen,
  onClose,
  onPick,
  onAuto,
}: {
  /** What the part reads (heard in each voice). */
  words: string;
  /** The voice that reads it now. */
  value: string | undefined;
  /** It was chosen by hand (so "Tự động" changes something). */
  chosen: boolean;
  onClose: () => void;
  onPick: (voiceId: string) => void;
  onAuto: () => void;
}) {
  const t = useTranslations("threadsVideo.make.cards.voicePick");
  const tGroups = useTranslations("voiceLibrary.groups");
  const [voices, setVoices] = useState<VoiceProfile[] | null>(null);
  const [listening, setListening] = useState<string | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const url = useRef<string | null>(null);
  useEffect(() => {
    let active = true;
    apiClient.voiceover.list().then(
      (list) => active && setVoices(list),
      () => active && setVoices([]),
    );
    return () => {
      active = false;
      audio.current?.pause();
      if (url.current) URL.revokeObjectURL(url.current);
    };
  }, []);

  const listen = async (id: string) => {
    audio.current?.pause();
    if (listening === id) {
      setListening(null);
      return;
    }
    setError(null);
    setLoading(id);
    try {
      // A short piece of the part, so each voice is heard soon.
      const blob = await apiClient.voiceover.preview(id, words.slice(0, 160));
      if (url.current) URL.revokeObjectURL(url.current);
      url.current = URL.createObjectURL(blob);
      const el = new Audio(url.current);
      audio.current = el;
      el.onended = () => setListening(null);
      el.onpause = () => {
        if (audio.current === el) setListening(null);
      };
      setListening(id);
      void el.play().catch(() => setListening(null));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(null);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[85dvh] w-full flex-col gap-3 border border-[#2E2E2E] bg-[#161616] p-5 sm:max-w-lg dark:bg-[#161616]">
        <div className="pe-8">
          <DialogTitle className="text-base font-semibold text-[#F2F2F2]">
            {t("title")}
          </DialogTitle>
          <DialogDescription className="mt-1 line-clamp-3 text-xs text-[#8A8A8A]">
            {t("hint", { words })}
          </DialogDescription>
        </div>
        {chosen && (
          <button
            type="button"
            onClick={onAuto}
            className="h-9 cursor-pointer self-start rounded-lg bg-white/[0.06] px-3 text-xs font-medium text-[#C8C8C8] transition-colors hover:bg-white/[0.12] hover:text-white"
          >
            {t("auto")}
          </button>
        )}
        {error && (
          <p className="rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-500 dark:text-red-400">
            {error}
          </p>
        )}
        <div className="-me-2 custom-scrollbar min-h-0 flex-1 overflow-y-auto pe-2">
          {voices === null ? (
            <div className="grid place-items-center py-16">
              <Spinner />
            </div>
          ) : (
            <div className="flex flex-col gap-1">
              {voices.map((v) => (
                <div
                  key={v.id}
                  className={cn(
                    "flex items-center gap-3 rounded-lg border px-2.5 py-2 transition-colors",
                    value === v.id
                      ? "border-[#4BA3FF] bg-[#4BA3FF]/10"
                      : "border-[#2E2E2E] hover:border-[#4A4A4A] hover:bg-white/[0.03]",
                  )}
                >
                  <button
                    type="button"
                    title={t("listen")}
                    aria-label={`${t("listen")}: ${v.name}`}
                    disabled={loading !== null}
                    onClick={() => void listen(v.id)}
                    className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:cursor-wait"
                  >
                    {loading === v.id ? (
                      <Spinner className="size-3.5" />
                    ) : listening === v.id ? (
                      <GlassPauseIcon className="size-3.5" />
                    ) : (
                      <GlassPlayIcon className="ms-px size-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onPick(v.id)}
                    className="min-w-0 flex-1 cursor-pointer truncate text-start text-[13px] text-[#E5E5E5] outline-none"
                  >
                    {v.name}
                    {voiceGroupOf(v) && (
                      <span className="ms-2 text-[11px] text-[#8A8A8A]">
                        {tGroups(voiceGroupOf(v)!)}
                      </span>
                    )}
                  </button>
                  {value === v.id && (
                    <span className="grid size-5 shrink-0 place-items-center rounded-full bg-[#4BA3FF] text-white">
                      <CheckIcon className="size-3" />
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
