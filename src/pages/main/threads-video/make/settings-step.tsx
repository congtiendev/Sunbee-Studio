import { VideoGenreSelect } from "@/components/shared/video-kind";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { useTranslations } from "@/i18n";
import { CheckIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { paths } from "@/lib/paths";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/utils";
import type { LibraryAsset, VoicePreset, VoiceProfile } from "@shared/types";
import {
  cleanCardText,
  speakable,
  THREADS_EDIT_STYLES,
  memesByAiOn,
  type ThreadsVideo,
  type ThreadsVideoSettings,
} from "@shared/threads-video";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { EdInput } from "@/pages/main/studio/steps/edit-plan/editor-ui";
import { HEAD, PANEL } from "./cards-shared";
import { VoicePicker } from "./voice-picker";

const SAVE_DEBOUNCE_MS = 350;

const errorMessage = (err: unknown) =>
  err instanceof Error ? err.message : String(err);

/** A titled block of the settings, with a quiet line saying what it does. */
/**
 * The voices the commenters are drawn from: every voice but the video's own, each on or off (none ticked by hand = all
 * of them). The last one can't be turned off: switch the feature off instead.
 */
function CommenterVoices({
  main,
  voices,
  value,
  onChange,
}: {
  main?: VoiceProfile;
  voices: VoiceProfile[];
  value: string[] | undefined;
  onChange: (ids: string[]) => void;
}) {
  const t = useTranslations("threadsVideo.make.settings.commenterVoices");
  if (voices.length === 0)
    return <p className="text-[11px] text-[#8A8A8A]">{t("noOthers")}</p>;
  const known = new Set(voices.map((v) => v.id));
  const chosen = new Set(
    value?.filter((id) => known.has(id)).length
      ? value.filter((id) => known.has(id))
      : voices.map((v) => v.id),
  );
  const flip = (id: string) => {
    const next = new Set(chosen);
    if (next.has(id)) {
      if (next.size === 1) return;
      next.delete(id);
    } else next.add(id);
    onChange(voices.map((v) => v.id).filter((v) => next.has(v)));
  };
  return (
    <div className="flex flex-col gap-2">
      {/* The video's own voice, which reads the post and its author: not in the pool, shown so it is clear which it is */}
      {main && (
        <span className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#8A8A8A]">
          {t("main")}
          <span className="rounded-full border border-amber-400/60 bg-amber-400/15 px-2.5 py-1 font-medium text-amber-300">
            {main.name}
          </span>
        </span>
      )}
      <span className="text-[11px] text-[#8A8A8A]">
        {t("pool", { count: chosen.size, total: voices.length })}
      </span>
      <div className="flex flex-wrap gap-1.5">
        {voices.map((v) => {
          const on = chosen.has(v.id);
          return (
            <button
              key={v.id}
              type="button"
              aria-pressed={on}
              onClick={() => flip(v.id)}
              className={cn(
                "rounded-full border px-2.5 py-1 text-[11px] transition-colors",
                on
                  ? "border-[#2D8CEB] bg-[#2D8CEB]/15 text-[#4BA3FF]"
                  : "border-white/10 text-[#8A8A8A] hover:border-white/25 hover:text-[#D4D4D4]",
              )}
            >
              {v.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Section({
  title,
  hint,
  aside,
  children,
  styleField = false,
}: {
  title: string;
  hint?: string;
  aside?: ReactNode;
  children?: ReactNode;
  /** One of what the AI chooses for the video (genre, edit style, voice): its cursor works here while it chooses. */
  styleField?: boolean;
}) {
  return (
    <section
      className={PANEL}
      {...(styleField ? { "data-style-field": "" } : {})}
    >
      <div className={HEAD}>
        <span>{title}</span>
        {aside}
      </div>
      <div className="flex flex-col gap-3 p-3.5">
        {hint && (
          <p className="text-[11px] leading-snug text-[#8A8A8A]">{hint}</p>
        )}
        {children}
      </div>
    </section>
  );
}

/** A picture or clip of the library as a tile that can be picked. */
function MediaTile({
  asset,
  picked,
  onPick,
}: {
  asset: LibraryAsset;
  picked: boolean;
  onPick: () => void;
}) {
  const url = `/api/files/${asset.fileId}`;
  return (
    <button
      type="button"
      onClick={onPick}
      aria-pressed={picked}
      title={asset.name}
      className={cn(
        "group relative aspect-[9/14] cursor-pointer overflow-hidden rounded-lg bg-[#222] transition-shadow outline-none focus-visible:ring-2 focus-visible:ring-[#2D8CEB]",
        picked
          ? "ring-2 ring-[#2D8CEB]"
          : "ring-1 ring-[#2E2E2E] hover:ring-[#555]",
      )}
    >
      {asset.mediaType === "video" ? (
        // A still: a <video> per tile held the browser's few connections to the server (2/12/2026).
        <img
          src={`${url}/poster`}
          alt=""
          loading="lazy"
          className="size-full object-cover"
        />
      ) : (
        <img
          src={url}
          alt=""
          loading="lazy"
          className="size-full object-cover"
        />
      )}
      <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/80 to-transparent px-1.5 pt-4 pb-1 text-start text-[10px] text-white">
        {asset.name}
      </span>
      {picked && (
        <span className="absolute end-1.5 top-1.5 grid size-5 place-items-center rounded-full bg-[#2D8CEB] text-white">
          <CheckIcon className="size-3.5" />
        </span>
      )}
    </button>
  );
}

const Empty = ({ children }: { children: ReactNode }) => (
  <p className="rounded-md bg-[#222] px-3 py-2.5 text-xs text-[#8A8A8A]">
    {children}
  </p>
);

/**
 * Step 2 of making a video: what the video is made with — the voice that reads, the clip behind the cards (blurred),
 * the memes that pop up, a soft track under the voice, and the closing seconds. Every change is kept as it is made.
 */
export function SettingsStep({
  video,
  onChange,
  backdrop,
}: {
  video: ThreadsVideo;
  onChange: (video: ThreadsVideo) => void;
  /** The backdrop and music pickers, shown after the genre. */
  backdrop?: ReactNode;
}) {
  const t = useTranslations("threadsVideo.make.settings");
  const [voices, setVoices] = useState<VoiceProfile[] | null>(null);
  const [presets, setPresets] = useState<VoicePreset[]>([]);
  const [memesOpen, setMemesOpen] = useState(false);
  const [memeQuery, setMemeQuery] = useState("");
  const [pictures, setPictures] = useState<LibraryAsset[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const settings = video.settings;

  useEffect(() => {
    let active = true;
    Promise.all([
      apiClient.voiceover.list(),
      apiClient.assets.library.list({ type: "image" }),
      apiClient.assets.library.list({ type: "video" }),
      // The catalog's voices too, not only those added to the library (a missing catalog is no error).
      apiClient.voiceover.presets.list().catch(() => [] as VoicePreset[]),
    ]).then(
      ([v, p, clips, catalog]) => {
        if (!active) return;
        setVoices(v);
        setPresets(catalog);
        // Only the memes made to lay over a video (tag meme-ghep); with none tagged yet, every picture.
        const memes = [...p, ...clips].filter((x) =>
          x.tags.includes("meme-ghep"),
        );
        setPictures(memes.length > 0 ? memes : p);
      },
      (err) => active && setError(errorMessage(err)),
    );
    return () => {
      active = false;
    };
  }, []);

  // Changes are shown at once and saved a moment after the last one.
  const pending = useRef<Partial<ThreadsVideoSettings> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const videoRef = useRef(video);
  videoRef.current = video;
  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const patch = pending.current;
    pending.current = null;
    if (!patch) return;
    apiClient.threadsVideo.videos
      .saveSettings(videoRef.current.id, patch)
      .catch((err) => setError(errorMessage(err)));
  };
  useEffect(() => flush, []);
  const change = (patch: Partial<ThreadsVideoSettings>) => {
    onChange({ ...video, settings: { ...video.settings, ...patch } });
    // A cleared choice is sent as null-ish: the server drops a field that is empty.
    pending.current = { ...pending.current, ...patch };
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, SAVE_DEBOUNCE_MS);
  };

  const included = video.cards.filter((c) => c.included);
  /** What a voice reads when listened to: the first words of the video. */
  const sample =
    speakable(cleanCardText(included[0]?.text ?? "")).slice(0, 160) ||
    "Xin chào, đây là giọng đọc thử.";
  const toggleMeme = (fileId: string) =>
    change({
      memeFileIds: settings.memeFileIds.includes(fileId)
        ? settings.memeFileIds.filter((id) => id !== fileId)
        : [...settings.memeFileIds, fileId].slice(0, 60),
    });

  return (
    // One column, sized by the panel it sits in (the right side of the cards screen): grids follow its width.
    <div className="@container flex flex-col gap-2">
      {error && (
        <p className="rounded-md bg-[#3A1414] px-3 py-1.5 text-[11px] text-[#F26B6B]">
          {error}
        </p>
      )}
      {!settings.voiceProfileId && (
        <p className="rounded-md bg-[#3A2F14] px-3 py-2 text-[11px] text-[#F5B83D]">
          {t("summary.needVoice")}
        </p>
      )}
      {/* Genre */}
      <Section title={t("genre.title")} hint={t("genre.hint")} styleField>
        <div className="max-w-xs">
          <VideoGenreSelect
            value={settings.videoGenre}
            onChange={(videoGenre) => change({ videoGenre })}
          />
        </div>
        {/* What the post chose on its own (genre, voice, music): being read, why, or that it could not */}
        {settings.autoStyle && (
          <p
            className={cn(
              "mt-2 flex items-start gap-1.5 text-[11px] leading-relaxed",
              settings.autoStyle.status === "failed"
                ? "text-[#F5B83D]"
                : "text-[#8A8A8A]",
            )}
          >
            {settings.autoStyle.status === "running" && (
              <Spinner className="mt-0.5 size-3 shrink-0" />
            )}
            <span>
              {settings.autoStyle.status === "running"
                ? t("auto.running")
                : settings.autoStyle.status === "failed"
                  ? settings.autoStyle.reason
                  : t("auto.done", { reason: settings.autoStyle.reason ?? "" })}
            </span>
          </p>
        )}
      </Section>

      {/* Edit style: told as a story, or cut fast like a compilation (sample 2) */}
      <Section
        title={t("editStyle.title")}
        hint={t("editStyle.hint")}
        styleField
      >
        <div className="grid gap-2 @md:grid-cols-2">
          {THREADS_EDIT_STYLES.map((style) => (
            <button
              key={style}
              type="button"
              aria-pressed={settings.editStyle === style}
              // A "fast" compilation ends on its last card: the outro goes off (it can be turned on again below).
              onClick={() =>
                change(
                  style === "fast"
                    ? { editStyle: style, outro: false }
                    : { editStyle: style },
                )
              }
              className={cn(
                "rounded-lg border px-3 py-2 text-start transition-colors",
                settings.editStyle === style
                  ? "border-[#F5B83D] bg-[#3A2F14] text-white"
                  : "border-[#2A2A2A] bg-[#181818] text-[#CFCFCF] hover:border-[#444]",
              )}
            >
              <span className="block text-xs font-medium">
                {t(`editStyle.${style}`)}
              </span>
              <span className="mt-0.5 block text-[11px] leading-relaxed text-[#8A8A8A]">
                {t(`editStyle.${style}Hint`)}
              </span>
            </button>
          ))}
        </div>
      </Section>

      {/* The backdrop and the music */}
      {backdrop}

      {/* Voice */}
      <Section title={t("voice.title")} hint={t("voice.hint")} styleField>
        {voices === null ? null : voices.length === 0 &&
          presets.length === 0 ? (
          <Empty>
            {t("voice.none")}{" "}
            <Link
              to={paths.libraryVoices}
              className="text-[#4BA3FF] hover:underline"
            >
              {t("voice.open")}
            </Link>
          </Empty>
        ) : (
          <VoicePicker
            voices={voices}
            presets={presets}
            value={settings.voiceProfileId}
            sample={sample}
            onPick={(voiceProfileId) => change({ voiceProfileId })}
            onInstalled={(profile) => {
              setVoices((list) => [...(list ?? []), profile]);
              setPresets((list) =>
                list.map((p) =>
                  p.id === profile.presetVoiceId
                    ? { ...p, installed: true }
                    : p,
                ),
              );
            }}
          />
        )}
      </Section>

      {/* Memes on the whole video: a comedy's by default, any genre with the switch on */}
      <Section
        title={t("memes.wholeVideo")}
        hint={memesByAiOn(settings) ? t("memes.hint") : t("memes.offHint")}
        aside={
          <Switch
            size="sm"
            checked={memesByAiOn(settings)}
            onCheckedChange={(memesByAi) => change({ memesByAi })}
            aria-label={t("memes.wholeVideo")}
          />
        }
      >
        {memesByAiOn(settings) && (
          <>
            {pictures === null ? null : pictures.length === 0 ? (
              <Empty>
                {t("memes.none")}{" "}
                <Link
                  to={paths.libraryMedia}
                  className="text-[#4BA3FF] hover:underline"
                >
                  {t("memes.open")}
                </Link>
              </Empty>
            ) : (
              // The memes the AI may use: all of the Meme folder unless some are picked. The list opens on a click.
              <div className="flex items-center gap-2.5 rounded-lg border border-[#2E2E2E] bg-[#1B1B1B] p-2">
                <span className="flex -space-x-2">
                  {(settings.memeFileIds.length > 0
                    ? pictures.filter((x) =>
                        settings.memeFileIds.includes(x.fileId),
                      )
                    : pictures
                  )
                    .slice(0, 4)
                    .map((x) => (
                      <span
                        key={x.id}
                        className="size-8 overflow-hidden rounded-md border-2 border-[#1B1B1B] bg-[#111]"
                      >
                        {x.mediaType === "video" ? (
                          <img
                            src={`/api/files/${x.fileId}/poster`}
                            alt=""
                            className="size-full object-cover"
                          />
                        ) : (
                          <img
                            src={`/api/files/${x.fileId}`}
                            alt=""
                            className="size-full object-cover"
                          />
                        )}
                      </span>
                    ))}
                </span>
                <span className="min-w-0 flex-1 text-xs text-[#D4D4D4]">
                  {settings.memeFileIds.length > 0
                    ? t("memes.someOf", {
                        count: settings.memeFileIds.length,
                        total: pictures.length,
                      })
                    : t("memes.allOf", { total: pictures.length })}
                </span>
                <button
                  type="button"
                  onClick={() => setMemesOpen(true)}
                  className="shrink-0 cursor-pointer rounded-md bg-white/[0.06] px-2.5 py-1 text-[11px] font-medium text-[#C8C8C8] transition-colors hover:bg-white/[0.12] hover:text-white"
                >
                  {t("memes.choose")}
                </button>
              </div>
            )}
            {memesOpen && pictures && (
              <Dialog
                open
                onOpenChange={(open) => !open && setMemesOpen(false)}
              >
                <DialogContent className="flex max-h-[85dvh] w-full flex-col gap-3 border border-[#2E2E2E] bg-[#161616] p-5 sm:max-w-3xl dark:bg-[#161616]">
                  <div className="pe-8">
                    <DialogTitle className="text-base font-semibold text-[#F2F2F2]">
                      {t("memes.dialogTitle")}
                    </DialogTitle>
                    <DialogDescription className="mt-1 text-xs text-[#8A8A8A]">
                      {t("memes.dialogHint")}
                    </DialogDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      value={memeQuery}
                      onChange={(e) => setMemeQuery(e.target.value)}
                      placeholder={t("memes.search")}
                      className="h-9 min-w-0 flex-1 rounded-lg border border-[#2E2E2E] bg-[#1B1B1B] px-3 text-sm text-[#E5E5E5] outline-none placeholder:text-[#6E6E6E] focus:border-[#4BA3FF]"
                    />
                    {settings.memeFileIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => change({ memeFileIds: [] })}
                        className="h-9 shrink-0 cursor-pointer rounded-lg bg-white/[0.06] px-3 text-xs text-[#C8C8C8] hover:bg-white/[0.12] hover:text-white"
                      >
                        {t("memes.useAll")}
                      </button>
                    )}
                  </div>
                  <div className="-me-2 custom-scrollbar min-h-0 flex-1 overflow-y-auto pe-2">
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                      {pictures
                        .filter((x) => {
                          const q = memeQuery.trim().toLowerCase();
                          return (
                            !q ||
                            `${x.name} ${x.description} ${x.tags.join(" ")}`
                              .toLowerCase()
                              .includes(q)
                          );
                        })
                        .map((x) => (
                          <MediaTile
                            key={x.id}
                            asset={x}
                            picked={settings.memeFileIds.includes(x.fileId)}
                            onPick={() => toggleMeme(x.fileId)}
                          />
                        ))}
                    </div>
                  </div>
                </DialogContent>
              </Dialog>
            )}
          </>
        )}
      </Section>

      {/* A pop as each card comes on */}
      <Section
        title={t("cardSound.title")}
        hint={t("cardSound.hint")}
        aside={
          <Switch
            size="sm"
            checked={settings.cardSound}
            onCheckedChange={(cardSound) => change({ cardSound })}
            aria-label={t("cardSound.title")}
          />
        }
      />

      {/* The post's author credited in the bottom-right corner */}
      <Section
        title={t("authorBadge.title")}
        hint={t("authorBadge.hint")}
        aside={
          <Switch
            size="sm"
            checked={settings.authorBadge}
            onCheckedChange={(authorBadge) => change({ authorBadge })}
            aria-label={t("authorBadge.title")}
          />
        }
      />

      {/* Commenters in other voices than the author's */}
      <Section
        title={t("commenterVoices.title")}
        hint={t("commenterVoices.hint")}
        aside={
          <Switch
            size="sm"
            checked={settings.commenterVoices}
            onCheckedChange={(commenterVoices) => change({ commenterVoices })}
            aria-label={t("commenterVoices.title")}
          />
        }
      >
        {settings.commenterVoices && voices && (
          <CommenterVoices
            main={voices.find((v) => v.id === settings.voiceProfileId)}
            voices={voices.filter((v) => v.id !== settings.voiceProfileId)}
            value={settings.commenterVoiceIds}
            onChange={(commenterVoiceIds) => change({ commenterVoiceIds })}
          />
        )}
      </Section>

      {/* The closing seconds */}
      <Section
        title={t("outro.title")}
        hint={t("outro.hint")}
        aside={
          <Switch
            size="sm"
            checked={settings.outro}
            onCheckedChange={(outro) => change({ outro })}
            aria-label={t("outro.title")}
          />
        }
      >
        {settings.outro && (
          <label className="flex items-center gap-2 text-[11px] text-[#B5B5B5]">
            <span className="shrink-0">{t("outro.channel")}</span>
            <span className="text-[#8A8A8A]">@</span>
            <EdInput
              value={settings.channel}
              onChange={(e) =>
                change({ channel: e.target.value.replace(/^@/, "") })
              }
              placeholder={t("outro.placeholder")}
              className="max-w-xs"
            />
          </label>
        )}
      </Section>
    </div>
  );
}
