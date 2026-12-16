import { useCapcutSupport } from "@/hooks/use-capcut-support";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import {
  AlertIcon,
  CameraIcon,
  CheckIcon,
  ClockIcon,
  LayerIcon,
} from "@/icons";
import { apiClient } from "@/lib/api-client";
import { BarButton } from "@/pages/main/studio/steps/edit-plan/editor-ui";
import { formatClock } from "@/pages/main/studio/steps/script/format-clock";
import { cn } from "@/utils";
import {
  THREADS_CHARS_PER_SECOND,
  THREADS_VIDEO_LENGTHS,
  autoSelectCards,
  cardSeconds,
  type ThreadsCaptureStatus,
  type ThreadsVideo,
  previewTimeline,
  cardHeightShare,
  cardPosition,
  memeArea,
  memeSlot,
  memesOneAtATime,
  memesByAiOn,
  type ThreadsMemePick,
  type ThreadsSoundPick,
  type ThreadsVoiceStatus,
  type ThreadsVideoCard,
  type ThreadsVideoSettings,
  tailOf,
  THREADS_LAST_SOUND_MAX_SECONDS,
  memeGapOf,
  THREADS_TIMING,
  type ThreadsBuildStatus,
} from "@shared/threads-video";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { LibraryAsset } from "@shared/types";
import { CaptureView } from "./capture-view";
import { CardBin } from "./card-bin";
import { DownloadButton } from "../download-button";
import { CaptionDialog } from "./caption-dialog";
import { EditActs } from "./edit-acts";
import { BuildButton } from "./build-step";
import { CapcutButton } from "./capcut-button";
import { CardInspector } from "./card-inspector";
import { CardMeme, MemeDialog, SoundDialog } from "./card-meme";
import { VoiceDialog } from "./voice-dialog";
import { GlassSpeakerIcon } from "../player-icons";
import { EditTimeline } from "./edit-timeline";
import { SettingsStep } from "./settings-step";
import {
  FIT_HEX,
  HEAD,
  KIND_RANK,
  PANEL,
  WORKSPACE,
  byPriority,
  fitOf,
} from "./cards-shared";
import {
  PhonePreview,
  type PreviewBackground,
  type PreviewCue,
  type PreviewMeme,
} from "./phone-preview";
import {
  BackdropSettings,
  PHONE_SOUND_GROUP,
  usePreviewPlayer,
} from "./preview-controls";

const POLL_MS = 1000;

/** A change of the layout is saved this long after the last one (dragging a card changes it many times a second). */
const SAVE_DEBOUNCE_MS = 350;

const errorMessage = (err: unknown) =>
  err instanceof Error ? err.message : String(err);

/**
 * Step 1 of making a video: photograph the post and what goes with it on the phone-sized page (light mode), then pick
 * the cards that fill the length wanted. The length is chosen first and decides how many cards are photographed: the
 * post, its author's parts, then the most liked comments until they would fill it. The screen is laid out like an
 * editor — the cards on the left, the iPhone in the middle, the open card's details on the right, the timeline below.
 */
export function CardsStep({
  video,
  onChange,
  onBusyChange,
}: {
  video: ThreadsVideo;
  onChange: (video: ThreadsVideo) => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const t = useTranslations("threadsVideo.make.cards");
  const [flashVideo, setFlashVideo] = useState(false);
  /** A meme or a sound clicked on the timeline: its picker is open for that card. */
  const [picking, setPicking] = useState<{
    kind: "meme" | "sound" | "voice";
    cardId: string;
    /** For a voice: the part of the card. */
    part?: number;
  } | null>(null);
  const videoPanel = useRef<HTMLDivElement>(null);

  // The editor fills what is left of the window under it, so the page itself never scrolls (on a wide screen; a
  // narrow one stacks the panes and scrolls as usual). Measured again when the window changes size.
  const row = useRef<HTMLDivElement>(null);
  const [fill, setFill] = useState<number | null>(null);
  const editorShown = video.cards.length > 0 && video.status !== "capturing";
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    const measure = () => {
      if (window.innerWidth < 1024) return setFill(null);
      // The page's own margin under the content (every padding below the editor, up to the page).
      let below = 0;
      for (
        let node = el.parentElement;
        node && node !== document.body;
        node = node.parentElement
      )
        below += parseFloat(getComputedStyle(node).paddingBottom) || 0;
      setFill(
        Math.max(
          480,
          Math.floor(
            window.innerHeight -
              (el.getBoundingClientRect().top + window.scrollY) -
              below,
          ),
        ),
      );
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [editorShown, video.error]);
  const [buildError, setBuildError] = useState<string | null>(null);
  /** "Xuất sang CapCut" made a project: where it went. */
  const [capcutNote, setCapcutNote] = useState<string | null>(null);
  const capcut = useCapcutSupport() === true;
  const [capture, setCapture] = useState<ThreadsCaptureStatus | null>(null);
  /** The run is over and its finale is playing. */
  const [ended, setEnded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Cards whose picture is being taken again, one by one. */
  const [recapturing, setRecapturing] = useState<ReadonlySet<string>>(
    new Set(),
  );
  // The video as it is now, for answers that come back after the user changed something.
  const latest = useRef(video);
  latest.current = video;
  const recaptureCard = async (cardId: string) => {
    setRecapturing((now) => new Set(now).add(cardId));
    setError(null);
    try {
      const fresh = await apiClient.threadsVideo.videos.recaptureCard(
        video.id,
        cardId,
      );
      const card = fresh.cards.find((c) => c.id === cardId);
      if (card)
        onChange({
          ...latest.current,
          cards: latest.current.cards.map((c) => (c.id === cardId ? card : c)),
        });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setRecapturing((now) => {
        const next = new Set(now);
        next.delete(cardId);
        return next;
      });
    }
  };
  const [starting, setStarting] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [saving, setSaving] = useState<"idle" | "saving" | "saved" | "error">(
    "idle",
  );
  const saveSeq = useRef(0);
  /** The save waiting for its turn (see `SAVE_DEBOUNCE_MS`). */
  const pendingSave = useRef<{ timer: number; run: () => void } | null>(null);
  // Leaving the page sends what is waiting.
  useEffect(
    () => () => {
      const pending = pendingSave.current;
      if (!pending) return;
      window.clearTimeout(pending.timer);
      pending.run();
    },
    [],
  );
  /** The clips and tracks of the library the backdrop and the music are picked from. */
  const [clips, setClips] = useState<LibraryAsset[] | null>(null);
  const [tracks, setTracks] = useState<LibraryAsset[] | null>(null);
  useEffect(() => {
    let active = true;
    Promise.all([
      // Their own folders of the library ("Video nền", "Nhạc nền"), never the whole library.
      apiClient.assets.library.list({ folder: "background" }),
      apiClient.assets.library.list({ folder: "music" }),
    ]).then(
      ([c, a]) => {
        if (!active) return;
        setClips(c);
        setTracks(a);
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, []);
  const backdrop = clips?.find(
    (c) => c.fileId === video.settings.backgroundFileId,
  );
  const background: PreviewBackground | null = backdrop
    ? {
        url: `/api/files/${backdrop.fileId}`,
        name: backdrop.name,
        blur: video.settings.backdropBlur,
        plain: video.settings.editStyle === "fast",
      }
    : null;
  // The music picked, even when it is not (or no longer) in the "Nhạc nền" folder: it plays all the same.
  const music =
    tracks?.find((a) => a.fileId === video.settings.musicFileId) ??
    (video.settings.musicFileId
      ? { fileId: video.settings.musicFileId, name: t("editor.music") }
      : undefined);

  // The voice of the preview: the parts read by the video's voice (shared with the build), and reading the rest.
  const [voice, setVoice] = useState<ThreadsVoiceStatus | null>(null);
  const voiceKey = JSON.stringify([
    video.settings.voiceProfileId ?? "",
    video.cards.filter((c) => c.included).map((c) => c.text),
  ]);
  // Who reads whom (the commenters' own voices, and which): a change is read again with the next build or play.
  const readersKey = JSON.stringify([
    video.settings.voiceProfileId ?? "",
    video.settings.commenterVoices,
    video.settings.commenterVoiceIds ?? [],
    video.settings.voiceChoices ?? {},
  ]);
  const lastReaders = useRef(readersKey);
  useEffect(() => {
    let active = true;
    const look = () =>
      apiClient.threadsVideo.videos.voice(video.id).then(
        (next) => {
          if (!active) return;
          setVoice(next);
          if (next.running) window.setTimeout(look, 1500);
        },
        () => undefined,
      );
    const timer = window.setTimeout(look, 600);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [voiceKey, readersKey, video.id]);
  /** Reads the parts not read yet; `then` gets where the voice is once the reading ended (or failed: null). */
  const readVoice = (then?: (done: ThreadsVoiceStatus | null) => void) =>
    apiClient.threadsVideo.videos.readVoice(video.id).then(
      (next) => {
        setVoice(next);
        const poll = () =>
          apiClient.threadsVideo.videos.voice(video.id).then(
            (now) => {
              setVoice(now);
              if (now.running) window.setTimeout(poll, 1500);
              else then?.(now);
            },
            () => then?.(null),
          );
        if (next.running) window.setTimeout(poll, 1500);
        else then?.(next);
      },
      (err) => {
        setError(errorMessage(err));
        then?.(null);
      },
    );
  const voiceMissing = voice
    ? voice.parts.filter((p) => p.hash === null).length
    : 0;
  useEffect(() => {
    if (lastReaders.current === readersKey) return;
    lastReaders.current = readersKey;
    // A built video waits for "Lưu thay đổi" (2/12/2026, the user: "a voice turned off is read again when I press
    // save"): the build reads the parts the change left unread. One not built yet reads them now, for the preview.
    if (video.settings.voiceProfileId && !video.result) void readVoice();
  }, [readersKey]);

  // The video played in the phone: the cards laid out in time, over the backdrop, with the music.
  const playable = video.cards.filter((c) => c.included);
  // Laid out by the voice's real lengths where the parts were read (as the build does), else by their words.
  const timeline = useMemo(
    () =>
      previewTimeline(
        playable,
        (cardId, part) =>
          voice?.parts.find((p) => p.cardId === cardId && p.part === part)
            ?.seconds,
        video.settings.editStyle,
      ),
    [video.cards, voice, video.settings.editStyle],
  );
  const previewVoices = useMemo(
    () =>
      timeline.items.flatMap((item) =>
        item.partStarts.flatMap((at, part) => {
          const take = voice?.parts.find(
            (p) => p.cardId === item.id && p.part === part,
          );
          return take?.hash && take.seconds
            ? [
                {
                  at,
                  seconds: take.seconds,
                  url: apiClient.threadsVideo.videos.voiceTakeUrl(
                    video.id,
                    take.hash,
                  ),
                },
              ]
            : [];
        }),
      ),
    [timeline, voice, video.id],
  );
  // Play waits for the voice: parts not read yet are read first (local engine, nothing paid), then it plays. A second
  // click while it waits gives up waiting.
  const [voiceFirst, setVoiceFirst] = useState(false);
  const waitTurn = useRef(0);
  const startPlay = () => {
    if (voiceFirst) {
      waitTurn.current++;
      setVoiceFirst(false);
      return;
    }
    if (
      !video.settings.voiceProfileId ||
      (voiceMissing === 0 && !voice?.running)
    ) {
      player.play();
      return;
    }
    const turn = ++waitTurn.current;
    setVoiceFirst(true);
    void readVoice((done) => {
      if (turn !== waitTurn.current) return;
      setVoiceFirst(false);
      if (done && !done.error && done.parts.every((p) => p.hash !== null))
        player.play();
      else if (done?.error) setError(done.error);
    });
  };

  // A funny video's memes, picked by the feeling of each card (the same picks the build uses; the AI is asked again
  // only when the cards or the meme settings change, a moment after the last change).
  const comedy = memesByAiOn(video.settings);
  // A video with AI memes (a comedy, or the switch on) asks for its memes and sounds; any video asks when a card shows
  // pictures (their pause gets a sound).
  const memeKey =
    comedy || playable.some((c) => (c.media ?? 0) > 0)
      ? JSON.stringify([
          video.settings.videoGenre,
          comedy,
          video.settings.memeFileIds,
          video.settings.memeChoices ?? {},
          video.settings.soundChoices ?? {},
          playable.map((c) => [c.id, c.text]),
        ])
      : "";
  const [memePicks, setMemePicks] = useState<{
    key: string;
    picks: ThreadsMemePick[] | null;
    /** The sound effects of the cards' moments (the AI's). */
    sounds: ThreadsSoundPick[];
  }>({ key: "", picks: [], sounds: [] });
  useEffect(() => {
    if (!memeKey) return;
    let active = true;
    const timer = window.setTimeout(() => {
      setMemePicks({ key: memeKey, picks: null, sounds: [] });
      apiClient.threadsVideo.videos.memePicks(video.id).then(
        ({ picks, sounds }) =>
          active && setMemePicks({ key: memeKey, picks, sounds }),
        () => active && setMemePicks({ key: memeKey, picks: [], sounds: [] }),
      );
    }, 1200);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [memeKey, video.id]);
  const picksNow = memeKey && memePicks.key === memeKey ? memePicks.picks : [];
  const memesPicking = Boolean(memeKey) && picksNow === null;
  // The sound effects on their own (a card with no meme, or whose meme has its own sound): as the card's words end.
  const previewCues = useMemo<PreviewCue[]>(() => {
    if (!memeKey || memePicks.key !== memeKey) return [];
    return memePicks.sounds.flatMap((pick) => {
      const index = timeline.items.findIndex((it) => it.id === pick.cardId);
      const item = timeline.items[index];
      if (!item) return [];
      const at = Math.max(
        item.start,
        item.end -
          tailOf(
            playable.find((c) => c.id === pick.cardId) ?? {},
            video.settings.editStyle,
          ),
      );
      // Stopped as the next card comes in, as the build cuts it; the last card's plays out (`build-plan.ts`).
      const next = timeline.items[index + 1]?.start;
      const until =
        next ??
        Math.max(
          timeline.total,
          at +
            Math.min(pick.seconds ?? 0, THREADS_LAST_SOUND_MAX_SECONDS) -
            0.15,
        );
      return [
        {
          cardId: pick.cardId,
          at,
          url: apiClient.assets.systemSounds.audioUrl(pick.soundId),
          volume: Math.min(1, pick.volume),
          name: pick.name,
          seconds: Math.max(1, until + 0.15 - at),
        },
      ];
    });
  }, [memeKey, memePicks, timeline]);
  // The preview plays until the last card's sound has ended (the build lasts as long).
  const playLength = Math.max(
    timeline.total,
    ...previewCues.map((c) => c.at + (c.seconds ?? 0) + 0.05),
  );
  const player = usePreviewPlayer(playLength);
  const previewMemes = useMemo<PreviewMeme[]>(() => {
    const out: PreviewMeme[] = [];
    let last = -Infinity;
    const style = video.settings.editStyle;
    for (const [index, item] of timeline.items.entries()) {
      const pick = picksNow?.find((p) => p.cardId === item.id);
      if (!pick) continue;
      const card = playable.find((c) => c.id === item.id)!;
      const slot = memeSlot(
        item.start,
        item.end,
        pick.video ? (pick.clipSeconds ?? 0) : null,
        // "fast": right as the card's words end; the first card's while it is read (as the build).
        style === "fast"
          ? { wordsEnd: item.end - tailOf(card, style), first: index === 0 }
          : undefined,
      );
      // Two memes never run into each other (as in the build).
      if (!slot || (slot.start - last < memeGapOf(style) && !pick.chosen))
        continue;
      last = slot.start;
      // Off the card, as the build puts it.
      const share = cardHeightShare(card, video.cardWidth);
      const cardTop = video.settings.centerVertical
        ? Math.max(0, (1 - share) / 2)
        : cardPosition(card, style).y;
      out.push({
        cardId: pick.cardId,
        area: memeArea(cardTop, cardTop + share, style),
        url: `/api/files/${pick.fileId}`,
        name: pick.name,
        video: pick.video,
        sound: pick.soundId
          ? {
              url: apiClient.assets.systemSounds.audioUrl(pick.soundId),
              volume: Math.min(1, pick.soundVolume ?? 0.5),
            }
          : undefined,
        ...slot,
      });
    }
    // Each meme is gone before the next comes in (as the build does).
    return memesOneAtATime(out);
    // `playable` follows `video.cards`.
  }, [
    timeline,
    picksNow,
    video.cards,
    video.cardWidth,
    video.settings.centerVertical,
    video.settings.editStyle,
  ]);
  // The pop of a card coming on, the same sound and level the build mixes.
  const [pop, setPop] = useState<{
    url: string;
    volume: number;
    partVolume: number;
  } | null>(null);
  useEffect(() => {
    let active = true;
    apiClient.threadsVideo.cardSound().then(
      (sound) =>
        active &&
        sound.id !== null &&
        setPop({
          url: apiClient.assets.systemSounds.audioUrl(sound.id),
          volume: sound.volume,
          partVolume: sound.partVolume,
        }),
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, []);
  const audio = useRef<HTMLAudioElement>(null);
  /**
   * The voice and music levels of the preview, as the build mixes them (voice at its level, music at 0.35 of the voice's
   * at 100%): a browser can't play louder than 1, so a voice above 100% softens the music instead.
   */
  const previewGains = useMemo(() => {
    const voice = video.settings.voiceVolume / 100;
    const music = 0.35 * (video.settings.musicVolume / 100);
    const down = voice > 1 ? 1 / voice : 1;
    return { voice: Math.min(1, voice), music: Math.min(1, music * down) };
  }, [video.settings.voiceVolume, video.settings.musicVolume]);
  /** The preview's sound button: off silences the music, the pops, the sound effects and the memes' clips. */
  const [muted, setMuted] = useState(false);
  useEffect(() => {
    const el = audio.current;
    if (!el) return;
    el.muted = muted;
    if (player.playing) void el.play().catch(() => undefined);
    else el.pause();
  }, [player.playing, music?.fileId, muted]);
  useEffect(() => {
    if (audio.current) audio.current.volume = previewGains.music;
  }, [previewGains.music, music?.fileId]);
  /** The user's meme or sound for one card: a value, null for none, undefined to let the AI decide again. */
  const chooseFor = (
    field: "memeChoices" | "soundChoices",
    cardId: string,
    value: string | null | undefined,
  ) => {
    const choices = { ...(video.settings[field] ?? {}) };
    if (value === undefined) delete choices[cardId];
    else choices[cardId] = value;
    updateSettings({ [field]: choices });
  };
  /** Changes some settings of the video: shown at once, kept in the background. */
  // A built video whose settings changed (nothing the AI decides): the build button becomes "Lưu thay đổi", which
  // builds it again with them (1/12/2026, the user: "a quick change needs a save button that builds again").
  const [dirty, setDirty] = useState(false);
  const [quietBuild, setQuietBuild] = useState(false);
  /** The dialog of the caption to post the video with. */
  const [captionOpen, setCaptionOpen] = useState(false);
  /** "AI chọn meme" on one card: the AI's meme and sound are put on it as the user's choice. */
  /** "AI chọn lại meme cả video": every card's meme and sound picked again; the preview shows them at once. */
  const repickMemes = async () => {
    const key = memeKey;
    const { picks, sounds } = await apiClient.threadsVideo.videos.repickMemes(
      video.id,
    );
    setMemePicks({ key, picks, sounds });
    if (video.result) setDirty(true);
  };
  const [repicking, setRepicking] = useState(false);
  const [repickError, setRepickError] = useState<string | null>(null);
  const runRepick = async () => {
    if (repicking) return;
    setRepicking(true);
    setRepickError(null);
    try {
      await repickMemes();
    } catch (err) {
      setRepickError(errorMessage(err));
    } finally {
      setRepicking(false);
    }
  };
  const aiMemeFor = async (cardId: string) => {
    const fresh = await apiClient.threadsVideo.videos.aiMeme(video.id, cardId);
    onChange({ ...latest.current, settings: fresh.settings });
    if (video.result) setDirty(true);
  };
  const updateSettings = (patch: Partial<ThreadsVideoSettings>) => {
    onChange({ ...video, settings: { ...video.settings, ...patch } });
    if (video.result) setDirty(true);
    void apiClient.threadsVideo.videos
      .saveSettings(video.id, patch)
      .catch(() => undefined);
  };

  const capturing = video.status === "capturing";
  useEffect(
    () => onBusyChange?.(capturing || starting),
    [capturing, starting, onBusyChange],
  );

  // While the pictures are being taken, ask how it stands. A finished run plays its finale before the list shows.
  useEffect(() => {
    if (!capturing || ended) return;
    let active = true;
    const tick = async () => {
      try {
        const status = await apiClient.threadsVideo.videos.captureStatus(
          video.id,
        );
        if (!active) return;
        setCapture(status);
        if (status.running) return;
        if (status.error) {
          const fresh = await apiClient.threadsVideo.videos.get(video.id);
          if (active) onChange(fresh);
        } else setEnded(true);
      } catch {
        // The next tick tries again.
      }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), POLL_MS);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
    // `onChange` is the page's setter: the poll restarts only when the run starts, stops, or its finale begins.
  }, [capturing, ended, video.id]);

  const finish = async () => {
    try {
      onChange(await apiClient.threadsVideo.videos.get(video.id));
    } catch (err) {
      setError(errorMessage(err));
    }
    setEnded(false);
    setCapture(null);
    // The cards are in. Nothing builds on its own: the user sets the video up and presses "Dựng" (2/12/2026).
  };

  const styleRunning = video.settings.autoStyle?.status === "running";
  // Where the build is (`BuildButton` reports it): while it runs, the team's cursors act out its real step on the
  // editor and the user's hands are kept off it (2/12/2026). A first build lays the cards on the timeline one by one.
  const [build, setBuild] = useState<ThreadsBuildStatus | null>(null);
  const building = build?.running === true;
  const [laid, setLaid] = useState<number | null>(null);
  const firstBuild = !video.result;
  useEffect(() => setLaid(building && firstBuild ? 0 : null), [building]);
  // Work for the preview (the AI choosing the style, the voice read, the memes picked) runs without taking the
  // editor: the user sets the video up meanwhile; a note says what goes on.
  const previewNote =
    voice?.running || voiceFirst
      ? t("working.voice", { done: voice?.done ?? 0, total: voice?.total ?? 0 })
      : styleRunning
        ? t("working.style")
        : memesPicking
          ? t("working.memes")
          : null;
  /** The preview's work as a step the cursors act out (the same actors as a build's). */
  const previewActs: ThreadsBuildStatus | null = styleRunning
    ? { running: true, phase: "voice", stage: "style", done: 0, total: 0 }
    : voice?.running || voiceFirst
      ? {
          running: true,
          phase: "voice",
          stage: "voice",
          done: voice?.done ?? 0,
          total: voice?.total ?? 0,
        }
      : memesPicking
        ? { running: true, phase: "voice", stage: "sounds", done: 0, total: 0 }
        : null;
  const buildNote = !build?.running
    ? null
    : build.phase === "compose"
      ? t("working.compose", { n: Math.round((build.progress ?? 0) * 100) })
      : build.phase === "saving"
        ? t("working.saving")
        : build.stage === "voice"
          ? t("working.voice", { done: build.done, total: build.total })
          : build.stage === "words"
            ? t("working.words")
            : build.stage === "sounds"
              ? t("working.memes")
              : t("working.ready");

  const startCapture = async (options: { more?: boolean } = {}) => {
    setError(null);
    setStarting(true);
    try {
      const status = await apiClient.threadsVideo.videos.startCapture(
        video.id,
        options,
      );
      setCapture(status);
      setEnded(false);
      onChange({ ...video, status: "capturing", error: undefined });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setStarting(false);
    }
  };

  /** Keeps the list as it is saved: the cards in the video first, in play order, then the others. */
  const commit = (
    cards: ThreadsVideoCard[],
    lengthSeconds: number,
    cardWidth: number = video.cardWidth,
    /** Settings changed with the cards (shown at once; the caller saves them). */
    settingsPatch?: Partial<ThreadsVideoSettings>,
  ) => {
    const ordered = [
      ...cards.filter((c) => c.included),
      ...cards.filter((c) => !c.included),
    ];
    onChange({
      ...video,
      cards: ordered,
      lengthSeconds,
      cardWidth,
      ...(settingsPatch
        ? { settings: { ...video.settings, ...settingsPatch } }
        : {}),
    });
    const seq = ++saveSeq.current;
    setSaving("saving");
    const send = () =>
      apiClient.threadsVideo.videos
        .saveSelection(video.id, {
          lengthSeconds,
          cardWidth,
          order: ordered.map((c) => c.id),
          included: ordered.filter((c) => c.included).map((c) => c.id),
          positions: Object.fromEntries(
            ordered.flatMap((c) =>
              c.x !== undefined && c.y !== undefined
                ? [[c.id, { x: c.x, y: c.y }]]
                : [],
            ),
          ),
        })
        .then(
          () => seq === saveSeq.current && setSaving("saved"),
          () => seq === saveSeq.current && setSaving("error"),
        );
    if (pendingSave.current) window.clearTimeout(pendingSave.current.timer);
    pendingSave.current = {
      run: () => void send(),
      timer: window.setTimeout(() => {
        pendingSave.current = null;
        void send();
      }, SAVE_DEBOUNCE_MS),
    };
  };

  /** The cards that fill `seconds` switched on, in their natural order, the rest off. */
  const pickFor = (cards: ThreadsVideoCard[], seconds: number) => {
    // The comments the user took out stay out.
    const removed = new Set(video.settings.removedCodes ?? []);
    const ordered = byPriority(cards);
    const pickable = ordered.filter((c) => !removed.has(c.code));
    const chosen = new Set(
      autoSelectCards(pickable, seconds, {
        outro: video.settings.outro,
        style: video.settings.editStyle,
        // The voice's real lengths where the parts were read: it reads faster than the estimate from the words.
        secondsOf: (cardId, part) =>
          voice?.parts.find((p) => p.cardId === cardId && p.part === part)
            ?.seconds,
      }),
    );
    return ordered.map((c) => ({ ...c, included: chosen.has(c.id) }));
  };

  const setLength = (seconds: number) =>
    commit(pickFor(video.cards, seconds), seconds);

  const setIncluded = (id: string, included: boolean) => {
    // A comment taken out is remembered, so a recapture or "Chọn lại theo độ dài" never puts it back.
    const code = video.cards.find((c) => c.id === id)?.code;
    if (code) {
      const removed = new Set(video.settings.removedCodes ?? []);
      if (included) removed.delete(code);
      else removed.add(code);
      void apiClient.threadsVideo.videos
        .saveSettings(video.id, { removedCodes: [...removed] })
        .catch(() => undefined);
    }
    commit(
      video.cards.map((c) => (c.id === id ? { ...c, included } : c)),
      video.lengthSeconds,
      video.cardWidth,
      code
        ? {
            removedCodes: included
              ? (video.settings.removedCodes ?? []).filter((x) => x !== code)
              : [...new Set([...(video.settings.removedCodes ?? []), code])],
          }
        : undefined,
    );
  };

  /** Puts a card at a place of the picture. */
  const placeCard = (id: string, place: { x: number; y: number }) =>
    commit(
      video.cards.map((c) => (c.id === id ? { ...c, ...place } : c)),
      video.lengthSeconds,
    );

  /** Puts every card at one place. */
  const placeAll = (place: { x: number; y: number }) =>
    commit(
      video.cards.map((c) => ({ ...c, ...place })),
      video.lengthSeconds,
    );

  /** One width for every card. */
  const setCardWidth = (widthPercent: number) =>
    commit(video.cards, video.lengthSeconds, widthPercent);

  const move = (id: string, by: -1 | 1) => {
    const list = video.cards.filter((c) => c.included);
    const from = list.findIndex((c) => c.id === id);
    const to = from + by;
    if (from < 0 || to < 0 || to >= list.length) return;
    [list[from], list[to]] = [list[to]!, list[from]!];
    commit(
      [...list, ...video.cards.filter((c) => !c.included)],
      video.lengthSeconds,
    );
  };

  const hasCards = video.cards.length > 0;

  if (capturing || (!hasCards && starting)) {
    return (
      <CaptureView
        status={capture}
        ended={ended}
        onFinished={() => void finish()}
      />
    );
  }

  if (!hasCards) {
    return (
      <EmptyState
        error={error ?? video.error ?? null}
        starting={starting}
        lengthSeconds={video.lengthSeconds}
        onLength={setLength}
        onCapture={() => void startCapture()}
      />
    );
  }

  const included = video.cards.filter((c) => c.included);
  const others = video.cards
    .filter((c) => !c.included)
    .sort((a, b) => KIND_RANK[a.kind] - KIND_RANK[b.kind] || b.likes - a.likes);
  // The video's whole length as it plays (the voice's real lengths where read, the breaths between cards, the pauses
  // on pictures, the closing screen): the words alone left 20 s "empty" in a video that was 56 s long (29/11).
  const seconds =
    timeline.total + (video.settings.outro ? THREADS_TIMING.outro : 0);
  const fit = fitOf(seconds, video.lengthSeconds);
  const shown =
    video.cards.find((c) => c.id === openId) ??
    included[0] ??
    video.cards[0] ??
    null;
  const position = shown?.included
    ? included.findIndex((c) => c.id === shown.id) + 1
    : null;
  const step = (by: -1 | 1) => {
    const next = included[(position ?? 0) - 1 + by];
    if (next) setOpenId(next.id);
  };
  // Every card is in the video and there is still room: only a new capture (for this length) can bring more.
  const needMore = fit === "under" && others.length === 0;
  const notice = error ?? video.error ?? null;

  return (
    <div className="flex flex-col gap-3">
      {notice && (
        <p
          className={cn(
            "flex items-start gap-2 rounded-lg px-3 py-2 text-xs",
            error
              ? "bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-400"
              : "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400",
          )}
        >
          <AlertIcon className="mt-px size-4 shrink-0" />
          {notice}
        </p>
      )}

      {/* The editor, laid out like the studio's step 3 (a top bar, the cards' bin, the panel of the open card and the
          video, the timeline under them) and, outside it, the iPhone as tall as the whole row. */}
      <div
        ref={row}
        className="relative flex flex-col gap-3 lg:flex-row"
        style={{ height: fill ?? "max(44rem, calc(100dvh - 12rem))" }}
      >
        {building && build && (
          <>
            <EditActs
              state={{ build, laid, cards: playable.length }}
              onLaid={() => setLaid((n) => (n === null ? null : n + 1))}
            />
            {/* Hands off while the team builds: clicks, drags and keys on the editor wait until it is done */}
            <div
              aria-busy
              className="absolute inset-0 z-[9] cursor-progress"
              onPointerDown={(e) => e.preventDefault()}
            >
              <span className="absolute start-1/2 top-2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-[#2D8CEB]/15 px-3 py-1 text-[11px] text-[#4BA3FF] backdrop-blur rtl:translate-x-1/2">
                <Spinner className="size-3" />
                {buildNote}
              </span>
            </div>
          </>
        )}
        {/* The AI and the voice engine at work for the preview: the team's cursors act it out on the editor too (2/12/2026,
            the user: "not a bare spinner"), but the editor stays the user's — nothing is blocked. */}
        {!building && previewActs && (
          <EditActs
            state={{ build: previewActs, laid: null, cards: playable.length }}
            onLaid={() => undefined}
          />
        )}
        {!building && previewNote && (
          <span className="pointer-events-none absolute start-1/2 top-2 z-[9] flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-[#2D8CEB]/15 px-3 py-1 text-[11px] text-[#4BA3FF] backdrop-blur rtl:translate-x-1/2">
            <Spinner className="size-3" />
            {previewNote}
          </span>
        )}
        <div className={cn(WORKSPACE, "flex min-w-0 flex-1 flex-col")}>
          <div className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-2 border-b border-[#333] bg-[#1E1E1E] px-3 py-1.5">
            <LengthPicker
              value={video.lengthSeconds}
              onChange={setLength}
              compact
            />
            <div className="flex items-center gap-2.5">
              <span className="font-jetbrains-mono text-sm text-[#F2F2F2] tabular-nums">
                {formatClock(Math.round(seconds))}
                <span className="text-[#8A8A8A]">
                  {" "}
                  / {formatClock(video.lengthSeconds)}
                </span>
              </span>
              <span
                className="inline-flex items-center gap-1.5 text-[11px] font-medium"
                style={{ color: FIT_HEX[fit] }}
              >
                <span
                  className="size-1.5 rounded-full"
                  style={{ background: FIT_HEX[fit] }}
                />
                {t(`fit.${fit}`, {
                  n: Math.abs(Math.round(seconds - video.lengthSeconds)),
                })}
              </span>
            </div>
            <div className="ms-auto flex flex-wrap items-center gap-2">
              <SaveState state={saving} />
              <BarButton
                onClick={() =>
                  commit(
                    pickFor(video.cards, video.lengthSeconds),
                    video.lengthSeconds,
                  )
                }
              >
                <ClockIcon className="size-3.5" />
                {t("autoPick")}
              </BarButton>
              <BarButton
                primary={needMore}
                // Only the comments not taken yet are captured; the cards taken stay as they are (7/12/2026, the
                // user: "recapture only takes more, never the cards already taken" — one card is taken again from its
                // own "Chụp lại thẻ này"). Nothing is lost, so no question first.
                onClick={() => void startCapture({ more: true })}
              >
                <CameraIcon className="size-3.5" />
                {t("captureMore")}
              </BarButton>
              <BuildButton
                video={video}
                onChange={onChange}
                onError={setBuildError}
                watch={quietBuild}
                quiet={quietBuild}
                onStatus={setBuild}
                dirty={dirty}
                onStarted={() => {
                  if (dirty) setQuietBuild(true);
                  setDirty(false);
                }}
                onSettled={() => setQuietBuild(false)}
                // Without a voice the build cannot read: the Video tab is where it is picked.
                blocked={
                  !video.settings.voiceProfileId
                    ? t("tabs.needVoice")
                    : undefined
                }
                onBlocked={() => {
                  // The voice is picked in the Video column: it is shown and lit for a moment.
                  videoPanel.current?.scrollTo({ top: 0, behavior: "smooth" });
                  setFlashVideo(true);
                  window.setTimeout(() => setFlashVideo(false), 1600);
                }}
              />
              {memeKey && (
                <BarButton
                  disabled={repicking}
                  title={repickError ?? t("editor.repickMemes")}
                  onClick={() => void runRepick()}
                  className={cn(repickError && "text-red-400")}
                >
                  {repicking ? <Spinner className="size-3.5" /> : "✨"}{" "}
                  {repicking ? t("repickingMemes") : t("repickMemesShort")}
                </BarButton>
              )}
              <BarButton onClick={() => setCaptionOpen(true)}>
                ✍️ {t("caption")}
              </BarButton>
              {capcut && (
                <CapcutButton
                  videoId={video.id}
                  // Like the build, it reads with the video's voice.
                  disabled={!video.settings.voiceProfileId}
                  onNotice={setCapcutNote}
                  onError={setBuildError}
                />
              )}
            </div>
          </div>
          {capcutNote && (
            <p className="flex items-start gap-2 border-b border-[#2E2E2E] bg-[#123322] px-3 py-1.5 text-[11px] text-[#5FD38D]">
              <CheckIcon className="mt-px size-3.5 shrink-0" />
              {capcutNote}
            </p>
          )}
          {buildError && (
            <p className="flex items-start gap-2 border-b border-[#2E2E2E] bg-[#3A1414] px-3 py-1.5 text-[11px] text-[#F26B6B]">
              <AlertIcon className="mt-px size-3.5 shrink-0" />
              {buildError}
            </p>
          )}

          {needMore && (
            <p className="border-b border-[#2E2E2E] bg-[#3A2F14] px-3 py-1.5 text-[11px] text-[#F5B83D]">
              {t("needMore", { n: video.lengthSeconds })}
            </p>
          )}

          <div className="grid min-h-0 flex-1 gap-1 p-1 lg:grid-cols-3">
            {/* Bin: the cards */}
            <div className="min-w-0 lg:relative">
              <CardBin
                included={included}
                others={others}
                selectedId={shown?.id ?? null}
                onOpen={(id) => {
                  player.stop();
                  setOpenId(id);
                }}
                onToggle={setIncluded}
              />
            </div>

            {/* The open card */}
            <div className="min-w-0 lg:relative">
              <section className={cn(PANEL, "lg:absolute lg:inset-0")}>
                <div className={HEAD}>
                  <span>{t("tabs.card")}</span>
                </div>
                <CardInspector
                  card={shown}
                  cardWidth={video.cardWidth}
                  blurNames={video.settings.blurNames}
                  cardRadius={video.settings.cardRadius}
                  spoken={(() => {
                    if (!shown) return undefined;
                    const read = (voice?.parts ?? [])
                      .filter((p) => p.cardId === shown.id)
                      .map((p) => p.spoken)
                      .join(" ");
                    const plain = shown.text.replace(/\s+/g, " ").trim();
                    return read && read !== plain ? read : undefined;
                  })()}
                  memeSlot={
                    // Every genre: a comedy's memes come on their own, any video can have one put on a card.
                    shown && position !== null ? (
                      <CardMeme
                        onAi={() => aiMemeFor(shown.id)}
                        pick={picksNow?.find((p) => p.cardId === shown.id)}
                        choice={video.settings.memeChoices?.[shown.id]}
                        picking={memesPicking}
                        onChoose={(fileId) => {
                          const choices = {
                            ...(video.settings.memeChoices ?? {}),
                          };
                          if (fileId === undefined) delete choices[shown.id];
                          else choices[shown.id] = fileId;
                          updateSettings({ memeChoices: choices });
                        }}
                      />
                    ) : undefined
                  }
                  centerVertical={video.settings.centerVertical}
                  needsRecapture={included.some(
                    (c) => !c.masks || c.masks.length === 0,
                  )}
                  onBlur={(patch) => {
                    onChange({
                      ...video,
                      settings: { ...video.settings, ...patch },
                    });
                    void apiClient.threadsVideo.videos
                      .saveSettings(video.id, patch)
                      .catch(() => undefined);
                  }}
                  onWidth={setCardWidth}
                  onPlace={(place) => shown && placeCard(shown.id, place)}
                  onPlaceAll={placeAll}
                  position={position}
                  total={included.length}
                  onToggle={() =>
                    shown && setIncluded(shown.id, !shown.included)
                  }
                  onMove={(by) => shown && move(shown.id, by)}
                  onRecapture={
                    shown && video.status !== "capturing"
                      ? () => void recaptureCard(shown.id)
                      : undefined
                  }
                  recapturing={
                    shown !== null && recapturing.has(shown?.id ?? "")
                  }
                />
              </section>
            </div>

            {/* The whole video: genre, backdrop and music, voice, memes, sounds, closing */}
            <div className="min-w-0 lg:relative">
              <section
                className={cn(
                  PANEL,
                  "transition-shadow lg:absolute lg:inset-0",
                  flashVideo && "ring-2 ring-[#F5B83D]",
                )}
              >
                <div className={HEAD}>
                  <span>{t("tabs.video")}</span>
                  {!video.settings.voiceProfileId && (
                    <span className="size-1.5 rounded-full bg-[#F5B83D]" />
                  )}
                </div>
                <div
                  ref={videoPanel}
                  className="custom-scrollbar min-h-0 flex-1 overflow-y-auto p-2"
                >
                  <SettingsStep
                    video={video}
                    onChange={onChange}
                    backdrop={
                      <section className="flex flex-col gap-2 rounded-lg border border-[#2E2E2E] bg-[#171717] p-3">
                        <p className="text-[10px] font-semibold tracking-wide text-[#8A8A8A] uppercase">
                          {t("tabs.backdrop")}
                        </p>
                        <BackdropSettings
                          settings={video.settings}
                          clips={clips}
                          tracks={tracks}
                          onSettings={updateSettings}
                          onLibraryAdded={(asset) =>
                            asset.mediaType === "audio"
                              ? setTracks((list) => [asset, ...(list ?? [])])
                              : setClips((list) => [asset, ...(list ?? [])])
                          }
                          onLibraryRemoved={(asset) =>
                            asset.mediaType === "audio"
                              ? setTracks((list) =>
                                  (list ?? []).filter((a) => a.id !== asset.id),
                                )
                              : setClips((list) =>
                                  (list ?? []).filter((a) => a.id !== asset.id),
                                )
                          }
                        />
                      </section>
                    }
                  />
                </div>
              </section>
            </div>
          </div>

          {/* Timeline */}
          <div className="h-[13.5rem] shrink-0 border-t border-[#333]">
            <EditTimeline
              editStyle={video.settings.editStyle}
              items={timeline.items}
              cards={playable}
              memes={previewMemes}
              cues={previewCues}
              onMeme={(cardId) => {
                setOpenId(cardId);
                setPicking({ kind: "meme", cardId });
              }}
              onReorder={(id, targetId, after) => {
                // The card moves; its meme, sound and choices are kept by its id, so they go with it.
                const list = video.cards.filter((c) => c.included);
                const moving = list.find((c) => c.id === id);
                if (!moving) return;
                const rest = list.filter((c) => c.id !== id);
                const at = rest.findIndex((c) => c.id === targetId);
                if (at < 0) return;
                rest.splice(after ? at + 1 : at, 0, moving);
                commit(
                  [...rest, ...video.cards.filter((c) => !c.included)],
                  video.lengthSeconds,
                );
              }}
              onMoveMeme={(from, to) => {
                // The meme goes to the card it was dropped on, with its sound; the card it left has none.
                const pick = picksNow?.find((p) => p.cardId === from);
                if (!pick) return;
                updateSettings({
                  memeChoices: {
                    ...(video.settings.memeChoices ?? {}),
                    [to]: pick.fileId,
                    [from]: null,
                  },
                  ...(pick.soundId
                    ? {
                        soundChoices: {
                          ...(video.settings.soundChoices ?? {}),
                          [to]: pick.soundId,
                          [from]: null,
                        },
                      }
                    : {}),
                });
                setOpenId(to);
              }}
              onSound={(cardId) => {
                setOpenId(cardId);
                setPicking({ kind: "sound", cardId });
              }}
              onVoice={(cardId, part) => {
                setOpenId(cardId);
                setPicking({ kind: "voice", cardId, part });
              }}
              voiceName={(cardId, part) =>
                voice?.parts.find((p) => p.cardId === cardId && p.part === part)
                  ?.voice
              }
              pops={video.settings.cardSound}
              music={music?.name ?? null}
              total={timeline.total}
              // While the picture is put together, the playhead walks the video as far as it is rendered.
              time={
                build?.running && build.phase === "compose"
                  ? (build.progress ?? 0) * timeline.total
                  : player.time
              }
              assembly={
                building
                  ? {
                      cards: laid ?? Infinity,
                      voices:
                        build?.stage === "voice" && build.phase === "voice"
                          ? build.done
                          : build?.phase === "voice" && firstBuild
                            ? 0
                            : Infinity,
                    }
                  : null
              }
              playing={player.playing}
              selectedId={shown?.id ?? null}
              onSeek={(sec) => {
                // A click on the timeline stops the picture there (it does not start playing).
                player.pause();
                player.seek(sec);
              }}
              onSelect={(id) => {
                player.stop();
                setOpenId(id);
              }}
            />
          </div>
        </div>
        {/* The iPhone, outside the editor: as tall as the row, at a real iPhone's proportions */}
        <section
          data-live="phone"
          className="relative flex min-h-0 shrink-0 flex-col items-center"
        >
          {(memesPicking || previewMemes.length > 0) && (
            <span className="absolute end-2 top-2 z-10 flex items-center gap-1 rounded-full bg-[#4BA3FF]/10 px-2.5 py-1 text-[11px] text-[#4BA3FF]">
              {memesPicking && <Spinner className="size-3" />}
              {memesPicking
                ? t("memesPicking")
                : t("memesPicked", { count: previewMemes.length })}
            </span>
          )}
          <FitPhone>
            <PhonePreview
              card={shown}
              editStyle={video.settings.editStyle}
              cardWidth={video.cardWidth}
              blur={video.settings.blurNames}
              radius={video.settings.cardRadius}
              centerVertical={video.settings.centerVertical}
              onMove={placeCard}
              onResize={setCardWidth}
              position={position}
              total={included.length}
              seconds={shown ? cardSeconds(shown) : 0}
              background={background}
              play={
                player.time === null
                  ? null
                  : {
                      time: player.time,
                      playing: player.playing,
                      items: timeline.items,
                      cards: playable,
                      memes: previewMemes,
                      cues: previewCues,
                      pop: video.settings.cardSound ? pop : null,
                      muted,
                      voices: previewVoices,
                      voiceVolume: previewGains.voice,
                    }
              }
              onStep={step}
              hideCaption
              author={
                video.settings.authorBadge
                  ? video.cards.find((c) => c.kind === "post")?.username
                  : undefined
              }
            />
          </FitPhone>
          {/* Transport: the open card, back and forth */}
          <div className="mb-1 flex h-9 shrink-0 items-center justify-center gap-4 rounded-full border border-[#333] bg-[#1E1E1E] px-4 text-[11px] text-[#D4D4D4]">
            <button
              type="button"
              title={t("editor.previous")}
              aria-label={t("editor.previous")}
              disabled={position === null || position <= 1}
              onClick={() => step(-1)}
              className="cursor-pointer px-1.5 text-[#D4D4D4] hover:text-white disabled:cursor-default disabled:opacity-40"
            >
              ⏮
            </button>
            <button
              type="button"
              title={
                voiceFirst
                  ? t("editor.preparingVoice")
                  : player.playing
                    ? t("player.pause")
                    : t("player.play")
              }
              aria-label={
                voiceFirst
                  ? t("editor.preparingVoice")
                  : player.playing
                    ? t("player.pause")
                    : t("player.play")
              }
              onClick={player.playing ? player.pause : startPlay}
              className={cn(
                "grid h-6 w-8 cursor-pointer place-items-center rounded-[3px] text-white",
                player.playing || voiceFirst
                  ? "bg-[#2D8CEB]"
                  : "bg-[#2C2C2C] hover:bg-[#363636]",
              )}
            >
              {voiceFirst ? (
                <Spinner className="size-3" />
              ) : player.playing ? (
                "❚❚"
              ) : (
                "▶"
              )}
            </button>
            <button
              type="button"
              title={t("editor.next")}
              aria-label={t("editor.next")}
              disabled={position === null || position >= included.length}
              onClick={() => step(1)}
              className="cursor-pointer px-1.5 text-[#D4D4D4] hover:text-white disabled:cursor-default disabled:opacity-40"
            >
              ⏭
            </button>
            <button
              type="button"
              title={muted ? t("player.unmute") : t("player.mute")}
              aria-label={muted ? t("player.unmute") : t("player.mute")}
              aria-pressed={muted}
              onClick={() => setMuted((m) => !m)}
              className={cn(
                "grid size-7 cursor-pointer place-items-center rounded-full hover:text-white",
                muted ? "text-[#F26B6B]" : "text-[#D4D4D4]",
              )}
            >
              <GlassSpeakerIcon muted={muted} className="size-4" />
            </button>
            {/* The voice: read the parts not read yet (local engine, nothing paid) */}
            {voice?.running ? (
              <span className="flex items-center gap-1 text-[11px] text-[#4BA3FF]">
                <Spinner className="size-3" />
                {t("editor.reading", { done: voice.done, total: voice.total })}
              </span>
            ) : (
              voiceMissing > 0 &&
              video.settings.voiceProfileId && (
                <button
                  type="button"
                  onClick={() => void readVoice()}
                  title={t("editor.readVoiceHint", { n: voiceMissing })}
                  className="cursor-pointer rounded-full bg-white/[0.08] px-2.5 py-1 text-[11px] text-[#D4D4D4] hover:bg-white/[0.14] hover:text-white"
                >
                  🎙 {t("editor.readVoice")}
                </button>
              )
            )}
            {/* Out of the playback, back to laying out the open card */}
            {player.time !== null && (
              <button
                type="button"
                title={t("player.edit")}
                aria-label={t("player.edit")}
                onClick={player.stop}
                className="cursor-pointer px-1.5 text-[#D4D4D4] hover:text-white"
              >
                ⏹
              </button>
            )}
            <span className="font-jetbrains-mono text-[#8A8A8A] tabular-nums">
              {player.time !== null && (
                <span className="me-2 text-[#4BA3FF]">
                  {formatClock(Math.floor(player.time))}
                </span>
              )}
              {position !== null
                ? t("editor.cardOf", { n: position, total: included.length })
                : t("editor.notInVideo")}
            </span>
            {/* The last built video, saved as an MP4 */}
            {video.result && (
              <DownloadButton
                videoId={video.id}
                fileId={video.result.fileId}
                text={postTextOf(video)}
                className="grid size-7 cursor-pointer place-items-center rounded-full text-[#D4D4D4] hover:bg-white/[0.08] hover:text-white"
              />
            )}
          </div>
          {music && (
            <audio
              ref={audio}
              data-sound-group={PHONE_SOUND_GROUP}
              src={`/api/files/${music.fileId}`}
              loop
              preload="auto"
            />
          )}
        </section>
      </div>

      {captionOpen && (
        <CaptionDialog
          videoId={video.id}
          saved={video.settings.caption}
          onSaved={(caption) =>
            onChange({
              ...latest.current,
              settings: { ...latest.current.settings, caption },
            })
          }
          onClose={() => setCaptionOpen(false)}
        />
      )}

      {/* A meme or a sound of the timeline, changed or taken off its card (the user's choice wins over the AI's) */}
      {picking?.kind === "meme" && (
        <MemeDialog
          value={picksNow?.find((p) => p.cardId === picking.cardId)?.fileId}
          onClose={() => setPicking(null)}
          onPick={(fileId) => {
            chooseFor("memeChoices", picking.cardId, fileId);
            setPicking(null);
          }}
          onRemove={() => {
            chooseFor("memeChoices", picking.cardId, null);
            setPicking(null);
          }}
          onAuto={() => {
            chooseFor("memeChoices", picking.cardId, undefined);
            setPicking(null);
          }}
          onAi={async () => {
            await aiMemeFor(picking.cardId);
            setPicking(null);
          }}
        />
      )}
      {picking?.kind === "voice" && picking.part !== undefined && (
        <VoiceDialog
          words={
            voice?.parts.find(
              (p) => p.cardId === picking.cardId && p.part === picking.part,
            )?.spoken ?? ""
          }
          value={
            voice?.parts.find(
              (p) => p.cardId === picking.cardId && p.part === picking.part,
            )?.voiceId
          }
          chosen={Boolean(
            video.settings.voiceChoices?.[`${picking.cardId}:${picking.part}`],
          )}
          onClose={() => setPicking(null)}
          onPick={(voiceId) => {
            // The part reads with this voice from now on; it is read again with "Lưu thay đổi" (`readersKey`).
            updateSettings({
              voiceChoices: {
                ...(video.settings.voiceChoices ?? {}),
                [`${picking.cardId}:${picking.part}`]: voiceId,
              },
            });
            setPicking(null);
          }}
          onAuto={() => {
            const rest = { ...(video.settings.voiceChoices ?? {}) };
            delete rest[`${picking.cardId}:${picking.part}`];
            updateSettings({ voiceChoices: rest });
            setPicking(null);
          }}
        />
      )}
      {picking?.kind === "sound" && (
        <SoundDialog
          value={
            picksNow?.find((p) => p.cardId === picking.cardId)?.soundId ??
            memePicks.sounds.find((x) => x.cardId === picking.cardId)?.soundId
          }
          onClose={() => setPicking(null)}
          onPick={(soundId) => {
            chooseFor("soundChoices", picking.cardId, soundId);
            setPicking(null);
          }}
          onRemove={() => {
            chooseFor("soundChoices", picking.cardId, null);
            setPicking(null);
          }}
          onAuto={() => {
            chooseFor("soundChoices", picking.cardId, undefined);
            setPicking(null);
          }}
        />
      )}
    </div>
  );
}

/**
 * Sizes the iPhone to its column: as tall as the space allows, never squashed (the mockup keeps a real iPhone's
 * 389:800 shape and is 312 × 616 CSS pixels with its margins).
 */
function FitPhone({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () =>
      setZoom(Math.max(0.5, Math.min(2, (el.clientHeight - 8) / 616)));
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    fit();
    return () => watch.disconnect();
  }, []);
  return (
    <div
      ref={box}
      className="flex min-h-[24rem] flex-1 items-center justify-center overflow-hidden"
      style={{ width: Math.round(312 * zoom) }}
    >
      <div style={{ zoom }}>{children}</div>
    </div>
  );
}

/** The lengths a video can have, as a segmented control. */
function LengthPicker({
  value,
  onChange,
  compact = false,
}: {
  value: number;
  onChange: (seconds: number) => void;
  compact?: boolean;
}) {
  const t = useTranslations("threadsVideo.make.cards");
  return (
    <div className="flex items-center gap-3">
      <span className="text-[10px] font-semibold tracking-wide text-[#8A8A8A] uppercase">
        {t("length")}
      </span>
      <div
        role="radiogroup"
        aria-label={t("length")}
        className="inline-flex rounded-full bg-white/[0.07] p-0.5"
      >
        {THREADS_VIDEO_LENGTHS.map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            onClick={() => onChange(n)}
            className={cn(
              "cursor-pointer rounded-full font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-cyan-400",
              compact ? "h-7 px-3 text-xs" : "h-9 px-5 text-sm",
              value === n
                ? "bg-white text-gray-900"
                : "text-[#C8C8C8] hover:bg-white/10 hover:text-white",
            )}
          >
            {t("lengthOption", { n })}
          </button>
        ))}
      </div>
    </div>
  );
}

function SaveState({
  state,
}: {
  state: "idle" | "saving" | "saved" | "error";
}) {
  const t = useTranslations("threadsVideo.make.cards");
  if (state === "idle") return null;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-[11px]",
        state === "error" ? "text-[#F26B6B]" : "text-[#8A8A8A]",
      )}
      role="status"
    >
      {state === "saving" && <Spinner className="size-3" />}
      {state === "saved" && <CheckIcon className="size-3.5" />}
      {state === "error" && <AlertIcon className="size-3.5" />}
      {t(`save.${state}`)}
    </span>
  );
}

/** Before the first capture: the length comes first (it decides how many cards are photographed), then the button. */
function EmptyState({
  error,
  starting,
  lengthSeconds,
  onLength,
  onCapture,
}: {
  error: string | null;
  starting: boolean;
  lengthSeconds: number;
  onLength: (seconds: number) => void;
  onCapture: () => void;
}) {
  const t = useTranslations("threadsVideo.make.cards");
  const how = ["how1", "how2", "how3"] as const;
  return (
    <div
      className={cn(
        WORKSPACE,
        "flex flex-col items-center gap-6 px-4 py-14 text-center",
      )}
    >
      <span className="flex size-14 items-center justify-center rounded-xl bg-linear-to-br from-brand-400 to-brand-600 text-white shadow-theme-xs">
        <LayerIcon className="size-6" />
      </span>
      <div className="flex max-w-xl flex-col gap-2">
        <h3 className="text-lg font-semibold text-[#F2F2F2]">
          {t("emptyTitle")}
        </h3>
        <p className="text-sm text-[#8A8A8A]">{t("emptyBody")}</p>
      </div>

      <div className="flex flex-col items-center gap-2.5 rounded-xl border border-[#2E2E2E] bg-[#1B1B1B] px-6 py-4">
        <LengthPicker value={lengthSeconds} onChange={onLength} />
        <p className="max-w-md text-xs text-[#8A8A8A]">
          {t("emptyBudget", {
            seconds: lengthSeconds,
            chars: (lengthSeconds * THREADS_CHARS_PER_SECOND).toLocaleString(),
          })}
        </p>
      </div>

      <ol className="grid w-full max-w-2xl gap-2 text-start sm:grid-cols-3">
        {how.map((key, i) => (
          <li
            key={key}
            className="flex gap-3 rounded-lg border border-[#2E2E2E] bg-[#1B1B1B] p-3 text-xs text-[#C8C8C8]"
          >
            <span className="grid size-5 shrink-0 place-items-center rounded-full bg-[#2D8CEB]/20 text-[11px] font-semibold text-[#4BA3FF]">
              {i + 1}
            </span>
            {t(key)}
          </li>
        ))}
      </ol>
      {error && (
        <p className="max-w-xl rounded-md bg-[#3A1F1F] p-3 text-xs text-[#F26B6B]">
          {error}
        </p>
      )}
      <BarButton
        primary
        onClick={onCapture}
        disabled={starting}
        className="h-10 px-6 text-sm"
      >
        {starting ? <Spinner /> : <CameraIcon className="size-4" />}
        {error ? t("retry") : t("capture")}
      </BarButton>
    </div>
  );
}

/** The words of the video's post (its download is named after them). */
function postTextOf(video: ThreadsVideo): string {
  return (
    (video.cards.find((c) => c.kind === "post") ?? video.cards[0])?.text ?? ""
  );
}
