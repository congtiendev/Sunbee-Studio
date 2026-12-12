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
import type {
  ThreadsMemePick,
  ThreadsSituationSound,
} from "@shared/threads-video";
import type { LibraryAsset } from "@shared/types";
import { useEffect, useRef, useState } from "react";
import { GlassPauseIcon, GlassPlayIcon } from "../player-icons";

/**
 * The meme of the open card: the one the AI put there for its feeling, or the user's own. It can be changed to any meme
 * of the library, taken off this card, or handed back to the AI.
 */
export function CardMeme({
  pick,
  choice,
  picking,
  onChoose,
  onAi,
}: {
  /** What plays on this card now (the AI's or the user's), if anything. */
  pick: ThreadsMemePick | undefined;
  /** The user's choice for this card: a file id, null for none, undefined when the AI decides. */
  choice: string | null | undefined;
  /** The AI is still picking. */
  picking: boolean;
  /** A file id, null for no meme, undefined to let the AI decide again. */
  onChoose: (fileId: string | null | undefined) => void;
  /** "AI chọn meme": the AI finds a meme and a sound for this card and puts them on it. */
  onAi?: () => Promise<void>;
}) {
  const t = useTranslations("threadsVideo.make.cards.meme");
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const askAi = async () => {
    if (!onAi || asking) return;
    setAsking(true);
    setAiError(null);
    try {
      await onAi();
    } catch (err) {
      setAiError(err instanceof Error ? err.message : String(err));
    } finally {
      setAsking(false);
    }
  };
  const who =
    choice === undefined ? t("byAi") : choice === null ? t("off") : t("byYou");
  // One row (7/12/2026, the user: "this many buttons is not good"): a click on it opens the picker (change, back to the
  // AI, take off); beside it only the two quick ones — the AI picks for this card, or the meme goes.
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-1 rounded-lg border border-[#2E2E2E] bg-[#1B1B1B] p-2 transition-colors hover:border-[#4A4A4A]">
        <button
          type="button"
          onClick={() => setOpen(true)}
          title={t("change")}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-start outline-none"
        >
          <span className="relative grid size-14 shrink-0 place-items-center overflow-hidden rounded-md bg-[#111]">
            {picking ? (
              <Spinner className="size-4" />
            ) : pick ? (
              <MemeThumb fileId={pick.fileId} video={pick.video} live />
            ) : (
              <span className="text-[18px] text-[#6E6E6E]">+</span>
            )}
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="truncate text-[13px] text-[#E5E5E5]">
              {picking ? t("picking") : (pick?.name ?? t("none"))}
            </span>
            <span className="text-[10.5px] text-[#8A8A8A]">{who}</span>
          </span>
        </button>
        {onAi && (
          <IconAction
            title={asking ? t("aiPicking") : t("aiPickHint")}
            disabled={asking}
            onClick={() => void askAi()}
            accent
          >
            {asking ? <Spinner className="size-3.5" /> : "✨"}
          </IconAction>
        )}
        {pick && choice !== null && (
          <IconAction title={t("removeHint")} onClick={() => onChoose(null)}>
            ✕
          </IconAction>
        )}
      </div>
      {aiError && (
        <p className="rounded-md bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-500 dark:text-red-400">
          {aiError}
        </p>
      )}
      {open && (
        <MemeDialog
          value={pick?.fileId}
          onClose={() => setOpen(false)}
          onPick={(fileId) => {
            onChoose(fileId);
            setOpen(false);
          }}
          onRemove={
            pick && choice !== null
              ? () => {
                  onChoose(null);
                  setOpen(false);
                }
              : undefined
          }
          onAuto={
            choice !== undefined
              ? () => {
                  onChoose(undefined);
                  setOpen(false);
                }
              : undefined
          }
          onAi={
            onAi &&
            (async () => {
              await onAi();
              setOpen(false);
            })
          }
        />
      )}
    </div>
  );
}

/** A square icon button beside the meme's row. */
function IconAction({
  title,
  onClick,
  disabled,
  accent = false,
  children,
}: {
  title: string;
  onClick: () => void;
  disabled?: boolean;
  /** The AI's action: blue. */
  accent?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "grid size-8 shrink-0 cursor-pointer place-items-center rounded-md text-[13px] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#4BA3FF] disabled:cursor-wait disabled:opacity-60",
        accent
          ? "bg-[#2D8CEB]/15 text-[#4BA3FF] hover:bg-[#2D8CEB]/30"
          : "text-[#8A8A8A] hover:bg-white/[0.08] hover:text-white",
      )}
    >
      {children}
    </button>
  );
}

/**
 * A meme's look. A clip plays only when `live` (the open card's one meme); in the picker's grid it is a still: a
 * <video> per tile held the browser's few connections to the server and the phone's backdrop played black (2/12/2026).
 */
function MemeThumb({
  fileId,
  video,
  live = false,
}: {
  fileId: string;
  video: boolean;
  live?: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  if (video && !live)
    return (
      <img
        src={`/api/files/${fileId}/poster`}
        alt=""
        loading="lazy"
        className="size-full object-contain"
      />
    );
  return video ? (
    <video
      ref={ref}
      src={`/api/files/${fileId}`}
      muted
      loop
      autoPlay
      playsInline
      className="size-full object-contain"
    />
  ) : (
    <img
      src={`/api/files/${fileId}`}
      alt=""
      className="size-full object-contain"
    />
  );
}

/** Every meme of the library made to lay over a video, to put one on the card. */
export function MemeDialog({
  value,
  onClose,
  onPick,
  onRemove,
  onAuto,
  onAi,
}: {
  value: string | undefined;
  onClose: () => void;
  onPick: (fileId: string) => void;
  /** Takes the meme off the card (shown when given). */
  onRemove?: () => void;
  /** Hands the card back to the AI (shown when given). */
  onAuto?: () => void;
  /** "AI chọn meme": the AI finds a meme and a sound for this card and puts them on it (shown when given). */
  onAi?: () => Promise<void>;
}) {
  const t = useTranslations("threadsVideo.make.cards.meme");
  const [memes, setMemes] = useState<LibraryAsset[] | null>(null);
  const [query, setQuery] = useState("");
  const [asking, setAsking] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const askAi = async () => {
    if (!onAi || asking) return;
    setAsking(true);
    setAiError(null);
    try {
      await onAi();
    } catch (err) {
      setAiError(err instanceof Error ? err.message : String(err));
    } finally {
      setAsking(false);
    }
  };
  useEffect(() => {
    let active = true;
    apiClient.assets.library.list({ folder: "meme" }).then(
      (list) =>
        active &&
        setMemes(
          list.filter(
            (a) => a.tags.includes("meme-ghep") && a.mediaType !== "audio",
          ),
        ),
      () => active && setMemes([]),
    );
    return () => {
      active = false;
    };
  }, []);
  const words = query.trim().toLowerCase();
  const shown = (memes ?? []).filter(
    (m) =>
      !words ||
      `${m.name} ${m.description} ${m.tags.join(" ")}`
        .toLowerCase()
        .includes(words),
  );
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[85dvh] w-full flex-col gap-3 border border-[#2E2E2E] bg-[#161616] p-5 sm:max-w-3xl dark:bg-[#161616]">
        <div className="pe-8">
          <DialogTitle className="text-base font-semibold text-[#F2F2F2]">
            {t("dialogTitle")}
          </DialogTitle>
          <DialogDescription className="mt-1 text-xs text-[#8A8A8A]">
            {t("dialogHint")}
          </DialogDescription>
        </div>
        <div className="flex items-center gap-2">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("search")}
            className="h-9 min-w-0 flex-1 rounded-lg border border-[#2E2E2E] bg-[#1B1B1B] px-3 text-sm text-[#E5E5E5] outline-none placeholder:text-[#6E6E6E] focus:border-[#4BA3FF]"
          />
          {onAi && (
            <button
              type="button"
              disabled={asking}
              title={t("aiPickHint")}
              onClick={() => void askAi()}
              className="flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-[#2D8CEB] px-3 text-xs font-medium text-white transition-colors hover:bg-[#4BA3FF] disabled:cursor-wait disabled:opacity-70"
            >
              {asking ? <Spinner className="size-3.5" /> : "✨"}
              {asking ? t("aiPicking") : t("aiPick")}
            </button>
          )}
          {onAuto && (
            <DialogAction onClick={onAuto} title={t("backToAiHint")}>
              {t("backToAi")}
            </DialogAction>
          )}
          {onRemove && (
            <DialogAction danger onClick={onRemove} title={t("removeHint")}>
              {t("remove")}
            </DialogAction>
          )}
        </div>
        {aiError && (
          <p className="rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-500 dark:text-red-400">
            {aiError}
          </p>
        )}
        <div className="-me-2 custom-scrollbar min-h-0 flex-1 overflow-y-auto pe-2">
          {memes === null ? (
            <div className="grid place-items-center py-16">
              <Spinner />
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {shown.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  title={m.description || m.name}
                  onClick={() => onPick(m.fileId)}
                  className={cn(
                    "group relative flex cursor-pointer flex-col overflow-hidden rounded-xl border bg-[#111] text-start transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#4BA3FF]",
                    value === m.fileId
                      ? "border-[#4BA3FF]"
                      : "border-[#2E2E2E] hover:border-[#4A4A4A]",
                  )}
                >
                  <span className="aspect-square p-2">
                    <MemeThumb
                      fileId={m.fileId}
                      video={m.mediaType === "video"}
                    />
                  </span>
                  <span className="truncate border-t border-[#2E2E2E] px-2 py-1.5 text-[11px] text-[#C8C8C8]">
                    {m.name}
                  </span>
                  {value === m.fileId && (
                    <span className="absolute end-1.5 top-1.5 grid size-5 place-items-center rounded-full bg-[#4BA3FF] text-white">
                      <CheckIcon className="size-3" />
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** A button in a picker's bar (take off, hand back to the AI). */
function DialogAction({
  danger = false,
  onClick,
  title,
  children,
}: {
  danger?: boolean;
  onClick: () => void;
  /** What the button does, shown on hover. */
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={cn(
        "h-9 shrink-0 cursor-pointer rounded-lg px-3 text-xs font-medium transition-colors",
        danger
          ? "bg-red-500/10 text-red-400 hover:bg-red-500/20"
          : "bg-white/[0.06] text-[#C8C8C8] hover:bg-white/[0.12] hover:text-white",
      )}
    >
      {children}
    </button>
  );
}

/**
 * The sound effect of a card's moment: every sound the AI chooses from, each to listen to and pick, with "no sound" and
 * "let the AI pick" for the card.
 */
export function SoundDialog({
  value,
  onClose,
  onPick,
  onRemove,
  onAuto,
}: {
  /** The sound the card has now (a system sound id). */
  value: string | undefined;
  onClose: () => void;
  onPick: (soundId: string) => void;
  onRemove?: () => void;
  onAuto?: () => void;
}) {
  const t = useTranslations("threadsVideo.make.cards.sound");
  const [sounds, setSounds] = useState<ThreadsSituationSound[] | null>(null);
  const [query, setQuery] = useState("");
  const [listening, setListening] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    let active = true;
    apiClient.threadsVideo.situationSounds().then(
      (list) => active && setSounds(list),
      () => active && setSounds([]),
    );
    return () => {
      active = false;
      audio.current?.pause();
    };
  }, []);
  const listen = (id: string) => {
    audio.current?.pause();
    if (listening === id) {
      setListening(null);
      return;
    }
    const el = new Audio(apiClient.assets.systemSounds.audioUrl(id));
    audio.current = el;
    el.onended = () => setListening(null);
    el.onpause = () => {
      if (audio.current === el) setListening(null);
    };
    setListening(id);
    void el.play().catch(() => setListening(null));
  };
  const words = query.trim().toLowerCase();
  const shown = (sounds ?? []).filter(
    (x) => !words || `${x.name} ${x.use}`.toLowerCase().includes(words),
  );
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[85dvh] w-full flex-col gap-3 border border-[#2E2E2E] bg-[#161616] p-5 sm:max-w-2xl dark:bg-[#161616]">
        <div className="pe-8">
          <DialogTitle className="text-base font-semibold text-[#F2F2F2]">
            {t("dialogTitle")}
          </DialogTitle>
          <DialogDescription className="mt-1 text-xs text-[#8A8A8A]">
            {t("dialogHint")}
          </DialogDescription>
        </div>
        <div className="flex items-center gap-2">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("search")}
            className="h-9 min-w-0 flex-1 rounded-lg border border-[#2E2E2E] bg-[#1B1B1B] px-3 text-sm text-[#E5E5E5] outline-none placeholder:text-[#6E6E6E] focus:border-[#4BA3FF]"
          />
          {onAuto && (
            <DialogAction onClick={onAuto}>{t("backToAi")}</DialogAction>
          )}
          {onRemove && (
            <DialogAction danger onClick={onRemove}>
              {t("remove")}
            </DialogAction>
          )}
        </div>
        <div className="-me-2 custom-scrollbar min-h-0 flex-1 overflow-y-auto pe-2">
          {sounds === null ? (
            <div className="grid place-items-center py-16">
              <Spinner />
            </div>
          ) : (
            <div className="flex flex-col gap-1">
              {shown.map((x) => (
                <div
                  key={x.id}
                  className={cn(
                    "flex items-center gap-3 rounded-lg border px-2.5 py-2 transition-colors",
                    value === x.id
                      ? "border-[#4BA3FF] bg-[#4BA3FF]/10"
                      : "border-[#2E2E2E] hover:border-[#4A4A4A] hover:bg-white/[0.03]",
                  )}
                >
                  <button
                    type="button"
                    title={t("listen")}
                    aria-label={`${t("listen")}: ${x.name}`}
                    onClick={() => listen(x.id)}
                    className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full bg-white/10 text-white hover:bg-white/20"
                  >
                    {listening === x.id ? (
                      <GlassPauseIcon className="size-3.5" />
                    ) : (
                      <GlassPlayIcon className="ms-px size-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onPick(x.id)}
                    className="flex min-w-0 flex-1 cursor-pointer flex-col text-start outline-none"
                  >
                    <span className="truncate text-[13px] text-[#E5E5E5]">
                      {x.name}
                    </span>
                    <span className="truncate text-[11px] text-[#8A8A8A]">
                      {x.use}
                    </span>
                  </button>
                  {value === x.id && (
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
