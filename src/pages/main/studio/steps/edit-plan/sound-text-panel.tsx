import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { useTranslations } from "@/i18n";
import { ChevronLeftIcon, ChevronRightIcon, GearIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils";
import { anchorAt } from "@shared/edit-anchors";
import type { SoundAnchor } from "@shared/edit-overrides";
import type { EditPlanScene } from "@shared/edit-plan";
import type { MusicCue, Timeline } from "@shared/timeline";
import type { SystemSound } from "@shared/types";
import { useCallback, useEffect, useState } from "react";
import { cueKey, EMPTY_STAGED, stagedCount, toOps, type Staged } from "./edit-staging";
import { mediaUrl } from "./editor-audio";
import { PauseGlyph, PlayGlyph } from "./editor-icons";
import EditorLibrary from "./editor-library";
import SceneFrames from "./scene-frames";
import { BarButton, EdInput } from "./editor-ui";

const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));
const baseName = (path: string) => (path.split(/[\\/]/).pop() ?? path).replace(/\.[^.]+$/, "");
/** 83500 → "1:23". */
const clock = (ms: number) => {
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};
const oneLine = (text: string) => text.replace(/\s*\n\s*/g, " ");
/** How long a preview plays (a sound plays out; a music track is only tasted). */
const PREVIEW_MS = 7000;
/** The ring of a story that has something in it, as on a story tray. */
const RING = "bg-linear-to-tr from-amber-400 via-rose-500 to-fuchsia-600";

/** The sound being listened to (one at a time on the page; module state, not a ref, because it is only touched by handlers). */
let listening: { el: HTMLAudioElement; timer: number } | null = null;
function stopListening() {
  if (!listening) return;
  window.clearTimeout(listening.timer);
  listening.el.pause();
  listening = null;
}

/** The shortest a listening shows as playing: a half-second effect would otherwise flash by unseen. */
const MIN_SHOWN_MS = 1100;

/**
 * Starts listening to `el`: `onStop` runs when it ends, or `maxMs` after it really starts playing; `onFail` when it can't
 * be played. The clock starts with the sound, not with the click: a file that takes a moment to arrive must not be cut
 * before it plays.
 */
function startListening(el: HTMLAudioElement, maxMs: number, onStop: () => void, onFail: (reason: string) => void) {
  const mine = { el, timer: 0 };
  listening = mine;
  const startedAt = Date.now();
  // Ends now, but the button keeps showing "playing" for a moment so a very short sound is seen to have played.
  const finish = () => {
    const rest = Math.max(0, MIN_SHOWN_MS - (Date.now() - startedAt));
    if (rest === 0) onStop();
    else mine.timer = window.setTimeout(onStop, rest);
  };
  el.onended = finish;
  el.onerror = () => {
    onFail(el.error?.message || `code ${el.error?.code ?? "?"}`);
    onStop();
  };
  el.addEventListener(
    "playing",
    () => {
      if (listening === mine) mine.timer = window.setTimeout(finish, maxMs);
    },
    { once: true },
  );
}

/** What the library is open for. */
type Picker =
  | { kind: "add"; scene: EditPlanScene }
  | { kind: "replace"; clipId: string }
  | { kind: "cue"; anchor: SoundAnchor }
  | { kind: "bed" }
  | { kind: "newMusic"; scene: EditPlanScene };

/**
 * Step 3's own controls, kept small because the video is edited in CapCut — laid out like stories: a tray of the
 * scenes, and one scene at a time as a card (turn the page with the arrows) holding what the AI put in it: the
 * sounds (listen, swap, remove, level), the music that scores it (it plays only where the situation needs it: listen,
 * change the track, turn it off, level — or put music on a scene that has none), and the words on screen.
 * Changes are staged and saved as hand edits that survive every rebuild; then the plan is built again for CapCut.
 * Timing, cuts and positions are not here.
 */
export default function SoundTextPanel({
  videoId,
  timeline,
  scenes,
  loading,
  exporting,
  canExport,
  onSaved,
  onExport,
  onOpenSettings,
}: {
  videoId: string;
  timeline: Timeline;
  scenes: EditPlanScene[];
  loading: boolean;
  exporting: boolean;
  canExport: boolean;
  /** The edits are saved: build again on them. */
  onSaved: () => void;
  onExport: () => void;
  onOpenSettings: () => void;
}) {
  const t = useTranslations("videoStudio.editPlan.picks");
  const [staged, setStaged] = useState<Staged>(EMPTY_STAGED);
  const [sounds, setSounds] = useState<SystemSound[]>([]);
  const [picker, setPicker] = useState<Picker | null>(null);
  const [cueId, setCueId] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const count = stagedCount(staged);

  const cues = timeline.subtitles;
  const popups = timeline.texts ?? [];
  const media = new Map(timeline.media.map((m) => [m.id, m.path]));
  const effects = timeline.audio.filter((c) => c.role === "sfx").sort((a, b) => a.startMs - b.startMs);
  const stretches = timeline.musicCues ?? [];
  const bedOnly = !!timeline.musicBed && stretches.length === 0;
  const swapBed = sounds.find((s) => s.id === staged.music.systemId);

  // The stories: the whole-video music first when it is one track under everything, then the scenes.
  const list = [...(bedOnly ? [{ type: "bed" as const }] : []), ...scenes.map((scene) => ({ type: "scene" as const, scene }))];
  const [story, setStory] = useState(0);
  const at = Math.min(story, Math.max(0, list.length - 1));
  const current = list[at];

  useEffect(() => {
    let active = true;
    apiClient.assets.systemSounds
      .list()
      .then((library) => {
        if (active) setSounds(library.sounds);
      })
      .catch(() => {
        // Only adding sounds and swapping the music need the library.
      });
    return () => {
      active = false;
    };
  }, []);

  // ---- listening
  const [playing, setPlaying] = useState("");
  const stopPreview = useCallback(() => {
    stopListening();
    setPlaying("");
  }, []);
  /** Listens to a sound (toggle): `startMs` into the file, at most `maxMs`. It plays at a clear level, whatever the level the build gives it. */
  const preview = (key: string, url: string, startMs: number, maxMs: number, volume: number) => {
    const wasPlaying = playing === key;
    stopPreview();
    if (wasPlaying) return;
    setError(null);
    const el = new Audio(url);
    el.volume = Math.min(1, Math.max(volume, 0.7));
    el.addEventListener(
      "loadedmetadata",
      () => {
        if (startMs > 0) el.currentTime = startMs / 1000;
      },
      { once: true },
    );
    const fail = (reason: string) => setError(t("playFailed", { reason }));
    startListening(el, maxMs, stopPreview, fail);
    setPlaying(key);
    el.play().catch((err: unknown) => {
      fail(err instanceof Error ? err.message : String(err));
      stopPreview();
    });
  };
  // Leaving the page stops what is playing.
  useEffect(() => stopListening, []);

  /** Turns to another story (what was playing stops). */
  const lastStory = list.length - 1;
  const goTo = useCallback(
    (n: number) => {
      stopPreview();
      setStory(Math.max(0, Math.min(lastStory, n)));
    },
    [stopPreview, lastStory],
  );
  // Arrow keys turn the page, as on stories (not while typing).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      if (e.key === "ArrowRight") goTo(at + 1);
      else if (e.key === "ArrowLeft") goTo(at - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // goTo changes every render and only reads what `at` and the list already say.
  }, [at, goTo]);

  // ---- what belongs to a scene
  const inScene = (scene: EditPlanScene, ms: number) => ms >= scene.startMs && (ms < scene.startMs + scene.durationMs || scene === scenes.at(-1));
  const cuesOf = (scene: EditPlanScene) => cues.filter((c) => inScene(scene, c.startMs));
  const stretchesOf = (scene: EditPlanScene) => stretches.filter((c) => c.startMs < scene.startMs + scene.durationMs && c.endMs > scene.startMs);
  const sceneOfMs = (ms: number) => scenes.find((s) => inScene(s, ms));
  const sfxOf = (scene: EditPlanScene) => effects.filter((c) => inScene(scene, c.startMs));
  const popupsOf = (scene: EditPlanScene) => popups.filter((c) => inScene(scene, c.startMs));
  const addsOf = (scene: EditPlanScene) =>
    staged.adds.filter((a) => !a.replaces && sceneOfMs(cues.find((c) => c.id === a.cueId)?.startMs ?? -1)?.sceneIndex === scene.sceneIndex);
  /** Whether a scene has anything in it (it lights its ring), and whether a change is staged in it. */
  const hasContent = (scene: EditPlanScene) => sfxOf(scene).length + stretchesOf(scene).length + popupsOf(scene).length + cuesOf(scene).length > 0;
  const edited = (scene: EditPlanScene) =>
    sfxOf(scene).some((c) => staged.sfx[c.id]) ||
    addsOf(scene).length > 0 ||
    staged.musicAdds.some((m) => m.sceneIndex === scene.sceneIndex) ||
    stretchesOf(scene).some((c) => {
      const a = anchorAt(cues, c.startMs);
      return !!a && !!staged.musicCues[cueKey(a)];
    }) ||
    [...cuesOf(scene), ...popupsOf(scene)].some((c) => staged.text[c.id]?.text !== undefined);

  // ---- staging
  const setSfx = (clipId: string, patch: Staged["sfx"][string]) =>
    setStaged((s) => ({ ...s, sfx: { ...s.sfx, [clipId]: { ...s.sfx[clipId], ...patch } } }));
  const toggleRemove = (clipId: string) =>
    setStaged((s) => {
      const next = { ...s.sfx };
      if (next[clipId]?.remove) delete next[clipId];
      else next[clipId] = { remove: true };
      return { ...s, sfx: next };
    });
  const setWords = (id: string, text: string, original: string) =>
    setStaged((s) => {
      const next = { ...s.text };
      if (text === original) delete next[id];
      else next[id] = { ...(next[id] ?? { startDeltaMs: 0, durationDeltaMs: 0 }), text };
      return { ...s, text: next };
    });
  const replacementOf = (clipId: string) => staged.adds.find((a) => a.replaces === clipId);
  const undoReplace = (clipId: string) =>
    setStaged((s) => {
      const sfx = { ...s.sfx };
      delete sfx[clipId];
      return { ...s, sfx, adds: s.adds.filter((a) => a.replaces !== clipId) };
    });
  const setCue = (anchor: SoundAnchor, patch: Partial<Staged["musicCues"][string]>) =>
    setStaged((s) => {
      const key = cueKey(anchor);
      const entry = { ...s.musicCues[key], anchor, ...patch };
      const next = { ...s.musicCues };
      // Nothing left to change on the stretch: it is as built again.
      if (!entry.off && !entry.systemId && (entry.scale === undefined || entry.scale === 1)) delete next[key];
      else next[key] = entry;
      return { ...s, musicCues: next };
    });

  /** The sound the library gave, put where the picker asked: swapped for a clip, or added in the scene. */
  const chosenSound = (sound: SystemSound) => {
    if (!picker) return;
    if (picker.kind === "replace") {
      const clip = effects.find((c) => c.id === picker.clipId);
      const anchor = clip ? anchorAt(cues, clip.startMs) : null;
      if (!clip || !anchor) return;
      setStaged((s) => ({
        ...s,
        sfx: { ...s.sfx, [clip.id]: { remove: true } },
        adds: [
          ...s.adds.filter((a) => a.replaces !== clip.id),
          { systemId: sound.id, name: sound.name, cueId: anchor.cueId, offsetMs: anchor.offsetMs, volume: s.sfx[clip.id]?.volume ?? clip.volume, replaces: clip.id },
        ],
      }));
      setPicker(null);
    } else if (picker.kind === "add") {
      const own = cuesOf(picker.scene);
      const line = own.find((c) => c.id === cueId) ?? own[0];
      if (!line) return;
      setStaged((s) => ({ ...s, adds: [...s.adds, { systemId: sound.id, name: sound.name, cueId: line.id, offsetMs: 0, volume: 0.6 }] }));
    }
  };
  /** The music track the library gave: on a stretch, under the whole video, or as a new stretch for the scene. */
  const chosenMusic = (sound: SystemSound) => {
    if (!picker) return;
    if (picker.kind === "cue") setCue(picker.anchor, { systemId: sound.id, name: sound.name, off: false });
    else if (picker.kind === "bed") setStaged((s) => ({ ...s, music: { ...s.music, off: false, systemId: sound.id } }));
    else if (picker.kind === "newMusic") {
      const from = anchorAt(cues, picker.scene.startMs);
      const to = anchorAt(cues, picker.scene.startMs + picker.scene.durationMs - 1);
      if (!from || !to) return;
      setStaged((s) => ({
        ...s,
        musicAdds: [...s.musicAdds, { systemId: sound.id, name: sound.name, from, to, volume: 1, sceneIndex: picker.scene.sceneIndex }],
      }));
    } else return;
    setPicker(null);
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await apiClient.editPlan.addOverrides(videoId, toOps(staged, timeline));
      setStaged(EMPTY_STAGED);
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  // ---- pieces
  const hint = "text-xs text-gray-400";
  const label = "text-[11px] font-semibold tracking-wide text-gray-400 uppercase";
  const playButton = (key: string, run: () => void) => (
    <button
      type="button"
      aria-label={playing === key ? t("stop") : t("play")}
      title={playing === key ? t("stop") : t("play")}
      onClick={run}
      className={cn(
        "flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors",
        playing === key ? "bg-cyan-400 text-black" : "bg-white/10 text-white hover:bg-white/20",
      )}
    >
      {playing === key ? <PauseGlyph className="size-4" /> : <PlayGlyph className="ms-0.5 size-4" />}
    </button>
  );
  const percent = (value: number, onChange: (v: number) => void, disabled?: boolean) => (
    <label className="flex items-center gap-1.5 text-xs text-gray-400">
      <EdInput
        type="number"
        min={0}
        max={300}
        step={5}
        className="h-8 w-[72px]"
        disabled={disabled}
        value={Math.round(value * 100)}
        onChange={(e) => onChange(Math.max(0, Number(e.target.value) / 100))}
      />
      %
    </label>
  );

  /** One stretch of music that scores the scene. */
  const stretchRow = (cue: MusicCue) => {
    const anchor = anchorAt(cues, cue.startMs);
    if (!anchor) return null;
    const key = cueKey(anchor);
    const edit = staged.musicCues[key];
    const first = sceneOfMs(cue.startMs)?.sceneIndex;
    const last = sceneOfMs(Math.max(cue.startMs, cue.endMs - 1))?.sceneIndex;
    return (
      <li key={key} className={cn("space-y-2 rounded-2xl bg-white/[0.06] p-3", edit?.off && "opacity-60")}>
        <div className="flex items-center gap-3">
          {playButton(`cue:${key}`, () => {
            if (edit?.systemId) preview(`cue:${key}`, apiClient.assets.systemSounds.audioUrl(edit.systemId), 0, PREVIEW_MS, 0.6);
            else preview(`cue:${key}`, mediaUrl(videoId, cue.path), cue.sourceStartMs, PREVIEW_MS, 0.6);
          })}
          <div className="min-w-0 flex-1">
            <p className={cn("truncate text-sm font-medium text-white", edit?.off && "line-through")}>
              {cue.name}
              {edit?.systemId && <span className="ms-2 text-emerald-400">→ {edit.name}</span>}
            </p>
            <p className="truncate text-xs text-gray-400">
              {clock(cue.startMs)}–{clock(cue.endMs)}
              {first !== undefined && last !== undefined && first !== last ? ` · ${t("scenesRange", { from: first, to: last })}` : ""}
              {cue.need ? ` · ${cue.need}` : ""}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {percent(edit?.scale ?? 1, (v) => setCue(anchor, { scale: v }), edit?.off)}
          <span className="text-[11px] text-gray-500">{t("levelHint")}</span>
          <span className="ms-auto flex gap-1.5">
            <BarButton disabled={edit?.off} onClick={() => setPicker({ kind: "cue", anchor })}>
              {t("changeMusic")}
            </BarButton>
            <BarButton onClick={() => setCue(anchor, { off: !edit?.off })}>{edit?.off ? t("undoRemove") : t("musicOff")}</BarButton>
          </span>
        </div>
      </li>
    );
  };

  /** One sound effect of the scene. */
  const sfxRow = (clip: (typeof effects)[number]) => {
    const edit = staged.sfx[clip.id];
    const swapped = replacementOf(clip.id);
    const level = swapped?.volume ?? edit?.volume ?? clip.volume;
    return (
      <li key={clip.id} className={cn("flex flex-wrap items-center gap-3 rounded-2xl bg-white/[0.06] p-3", edit?.remove && !swapped && "opacity-50")}>
        {playButton(`sfx:${clip.id}`, () => {
          if (swapped) preview(`sfx:${clip.id}`, apiClient.assets.systemSounds.audioUrl(swapped.systemId), 0, PREVIEW_MS, level);
          else preview(`sfx:${clip.id}`, mediaUrl(videoId, media.get(clip.mediaId) ?? ""), clip.sourceStartMs, Math.min(PREVIEW_MS, clip.durationMs + 200), level);
        })}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-white">
            <span className={cn(edit?.remove && "line-through opacity-60")}>{baseName(media.get(clip.mediaId) ?? clip.id)}</span>
            {swapped && <span className="ms-2 text-emerald-400">→ {swapped.name}</span>}
          </p>
          <p className="text-xs text-gray-400 tabular-nums">{clock(clip.startMs)}</p>
        </div>
        {percent(level, (v) => setSfx(clip.id, { volume: v }), edit?.remove)}
        {swapped ? (
          <BarButton onClick={() => undoReplace(clip.id)}>{t("undoRemove")}</BarButton>
        ) : (
          <>
            <BarButton disabled={edit?.remove || cues.length === 0} onClick={() => setPicker({ kind: "replace", clipId: clip.id })}>
              {t("replace")}
            </BarButton>
            <BarButton onClick={() => toggleRemove(clip.id)}>{edit?.remove ? t("undoRemove") : t("remove")}</BarButton>
          </>
        )}
      </li>
    );
  };

  const sceneCard = (scene: EditPlanScene) => {
    const own = cuesOf(scene);
    const sfx = sfxOf(scene);
    const adds = addsOf(scene);
    const scoring = stretchesOf(scene);
    const newMusic = staged.musicAdds.filter((m) => m.sceneIndex === scene.sceneIndex);
    const pops = popupsOf(scene);
    return (
      <div className="space-y-5">
        <SceneFrames videoId={videoId} timeline={timeline} scene={scene} />
        {/* the music that scores the scene: only where the situation needs it */}
        <section className="space-y-2">
          <div className="flex items-center gap-2">
            <p className={cn(label, "me-auto")}>{t("music")}</p>
            <BarButton disabled={own.length === 0} onClick={() => setPicker({ kind: "newMusic", scene })}>
              {t("addMusic")}
            </BarButton>
          </div>
          {scoring.length === 0 && newMusic.length === 0 && <p className={hint}>{t("musicNone")}</p>}
          <ul className="space-y-2">
            {scoring.map(stretchRow)}
            {newMusic.map((m, i) => (
              <li key={`${m.systemId}-${i}`} className="flex items-center gap-3 rounded-2xl bg-white/[0.06] p-3">
                {playButton(`new:${m.systemId}`, () => preview(`new:${m.systemId}`, apiClient.assets.systemSounds.audioUrl(m.systemId), 0, PREVIEW_MS, 0.6))}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-white">
                    <span className="me-2 text-emerald-400">+</span>
                    {m.name}
                  </p>
                  <p className="text-xs text-gray-400">{t("newMusicHint")}</p>
                </div>
                <BarButton onClick={() => setStaged((s) => ({ ...s, musicAdds: s.musicAdds.filter((x) => x !== m) }))}>{t("remove")}</BarButton>
              </li>
            ))}
          </ul>
        </section>

        {/* sounds */}
        <section className="space-y-2">
          <div className="flex items-center gap-2">
            <p className={cn(label, "me-auto")}>{t("sounds")}</p>
            <BarButton disabled={own.length === 0} onClick={() => setPicker({ kind: "add", scene })}>
              {t("addSound")}
            </BarButton>
          </div>
          {sfx.length === 0 && adds.length === 0 && <p className={hint}>{t("soundsEmpty")}</p>}
          <ul className="space-y-2">
            {sfx.map(sfxRow)}
            {adds.map((add, i) => (
              <li key={`${add.systemId}-${i}`} className="flex items-center gap-3 rounded-2xl bg-white/[0.06] p-3">
                {playButton(`add:${add.systemId}:${i}`, () => preview(`add:${add.systemId}:${i}`, apiClient.assets.systemSounds.audioUrl(add.systemId), 0, PREVIEW_MS, add.volume))}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-white">
                    <span className="me-2 text-emerald-400">+</span>
                    {add.name}
                  </p>
                  <p className="truncate text-xs text-gray-400">{t("attachedTo", { text: oneLine(cues.find((c) => c.id === add.cueId)?.text ?? "").slice(0, 48) })}</p>
                </div>
                <BarButton onClick={() => setStaged((s) => ({ ...s, adds: s.adds.filter((x) => x !== add) }))}>{t("remove")}</BarButton>
              </li>
            ))}
          </ul>
        </section>

        {/* words */}
        <section className="space-y-2">
          <p className={label}>{t("texts")}</p>
          {own.length + pops.length === 0 && <p className={hint}>{t("textsEmpty")}</p>}
          <div className="space-y-1.5">
            {[...own.map((c) => ({ ...c, popup: false })), ...pops.map((c) => ({ ...c, popup: true }))].map((item) => {
              const original = oneLine(item.text);
              const changed = staged.text[item.id]?.text !== undefined;
              return (
                <div key={item.id} className="flex items-center gap-2">
                  <span className="w-10 shrink-0 text-xs text-gray-500 tabular-nums">{clock(item.startMs)}</span>
                  <EdInput
                    className={cn("h-9 flex-1 text-sm", changed && "ring-1 ring-amber-400")}
                    value={staged.text[item.id]?.text ?? original}
                    aria-label={item.popup ? t("popups") : t("subtitles")}
                    onChange={(e) => setWords(item.id, e.target.value, original)}
                  />
                  {item.popup && <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-gray-300">{t("popup")}</span>}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    );
  };

  /** One track under the whole video (a video whose music was not placed by situation). */
  const bedCard = (
    <div className="space-y-3">
      <p className={label}>{t("music")}</p>
      <p className={hint}>{t("bedUnderAll")}</p>
      <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-white/[0.06] p-3">
        {timeline.musicBed &&
          playButton("bed", () => {
            if (swapBed) preview("bed", apiClient.assets.systemSounds.audioUrl(swapBed.id), 0, PREVIEW_MS, 0.6);
            else preview("bed", mediaUrl(videoId, timeline.musicBed!.path), 0, PREVIEW_MS, 0.6);
          })}
        <p className="min-w-0 flex-1 truncate text-sm font-medium text-white">{swapBed ? t("willReplace", { name: swapBed.name }) : (timeline.musicBed?.name ?? "")}</p>
        <label className="flex items-center gap-2 text-xs text-gray-400">
          <Switch size="sm" checked={!staged.music.off} onCheckedChange={(on) => setStaged((s) => ({ ...s, music: on ? {} : { off: true } }))} aria-label={t("musicOn")} />
          {t("musicOn")}
        </label>
        {percent(staged.music.scale ?? 1, (v) => setStaged((s) => ({ ...s, music: { ...s.music, scale: v } })), staged.music.off)}
        <BarButton disabled={staged.music.off} onClick={() => setPicker({ kind: "bed" })}>
          {t("changeMusic")}
        </BarButton>
      </div>
    </div>
  );

  const pickerScene = picker?.kind === "add" ? picker.scene : undefined;
  const pickerCues = pickerScene ? cuesOf(pickerScene) : [];
  const pickerLine = pickerCues.find((c) => c.id === cueId) ?? pickerCues[0];
  const wantsMusic = picker?.kind === "cue" || picker?.kind === "bed" || picker?.kind === "newMusic";
  const replacing = picker?.kind === "replace" ? effects.find((c) => c.id === picker.clipId) : undefined;

  return (
    <section className="space-y-3 rounded-2xl border border-gray-200 p-4 dark:border-gray-800">
      <div className="flex flex-wrap items-center gap-2">
        <div className="me-auto min-w-0">
          <h3 className="text-base font-semibold text-gray-800 dark:text-white/90">{t("title")}</h3>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {t("description")} · {t("length", { duration: clock(timeline.durationMs) })}
          </p>
        </div>
        {count > 0 && (
          <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">{t("unsaved", { count })}</span>
        )}
        <Button className="rounded-full" disabled={saving || loading || count === 0} onClick={() => void save()}>
          {saving && <Spinner className="size-4" />}
          {saving ? t("saving") : t("save")}
        </Button>
        <Button variant="outline" className="rounded-full" disabled={exporting || loading || !canExport || count > 0} title={count > 0 ? t("saveFirst") : undefined} onClick={onExport}>
          {exporting && <Spinner className="size-4" />}
          {exporting ? t("exporting") : t("export")}
        </Button>
        <Button variant="outline" size="icon" className="rounded-full" aria-label={t("settings")} title={t("settings")} onClick={onOpenSettings}>
          <GearIcon className="size-4" />
        </Button>
      </div>

      {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-500 dark:bg-red-500/10 dark:text-red-400">{error}</p>}

      {/* the tray: one ring per story */}
      <div className="no-scrollbar -mx-1 flex gap-3 overflow-x-auto px-1 py-1" role="tablist" aria-label={t("tray")}>
        {list.map((item, i) => {
          const isBed = item.type === "bed";
          const scene = item.type === "scene" ? item.scene : null;
          const lit = isBed || (scene ? hasContent(scene) : false);
          return (
            <button
              key={scene ? scene.sceneIndex : "bed"}
              type="button"
              role="tab"
              aria-selected={i === at}
              onClick={() => goTo(i)}
              className="group relative flex shrink-0 cursor-pointer flex-col items-center gap-1 outline-hidden"
            >
              <span className={cn("rounded-full p-[2.5px] transition-transform group-focus-visible:ring-2 group-focus-visible:ring-brand-500", lit ? RING : "bg-gray-300 dark:bg-white/20", i === at && "scale-105")}>
                <span
                  className={cn(
                    "flex size-14 items-center justify-center rounded-full border-2 border-white text-base font-semibold tabular-nums dark:border-gray-900",
                    i === at ? "bg-gray-900 text-white dark:bg-white dark:text-gray-900" : "bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-white/90",
                  )}
                >
                  {isBed ? "♪" : scene!.sceneIndex}
                </span>
              </span>
              {scene && edited(scene) && <span className="absolute end-0 top-0 size-3 rounded-full border-2 border-white bg-amber-400 dark:border-gray-900" />}
              <span className={cn("text-[11px]", i === at ? "font-semibold text-gray-800 dark:text-white/90" : "text-gray-500 dark:text-gray-400")}>
                {isBed ? t("music") : t("scene", { n: scene!.sceneIndex })}
              </span>
            </button>
          );
        })}
      </div>

      {/* the story card */}
      {current && (
        <div className="mx-auto w-full max-w-2xl overflow-hidden rounded-3xl bg-linear-to-b from-[#26262b] via-[#17171a] to-[#0c0c0e] text-gray-200 shadow-theme-lg">
          <div className="space-y-3 p-4 pb-2">
            <div className="flex gap-1" aria-hidden>
              {list.map((_, i) => (
                <button key={i} type="button" tabIndex={-1} onClick={() => goTo(i)} className="h-1 flex-1 cursor-pointer overflow-hidden rounded-full bg-white/20">
                  <span className={cn("block h-full rounded-full bg-white", i <= at ? "w-full" : "w-0")} />
                </button>
              ))}
            </div>
            <div className="flex items-center gap-3">
              <span className={cn("rounded-full p-[2px]", RING)}>
                <span className="flex size-9 items-center justify-center rounded-full border-2 border-[#17171a] bg-gray-900 text-sm font-semibold text-white tabular-nums">
                  {current.type === "bed" ? "♪" : current.scene.sceneIndex}
                </span>
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-white">{current.type === "bed" ? t("music") : t("scene", { n: current.scene.sceneIndex })}</p>
                <p className="text-xs text-gray-400 tabular-nums">
                  {current.type === "bed" ? `${clock(0)}–${clock(timeline.durationMs)}` : `${clock(current.scene.startMs)}–${clock(current.scene.startMs + current.scene.durationMs)}`}
                </p>
              </div>
              <span className="text-xs text-gray-500 tabular-nums">
                {at + 1}/{list.length}
              </span>
            </div>
          </div>
          <div className="min-h-64 p-4 pt-2">{current.type === "bed" ? bedCard : sceneCard(current.scene)}</div>
          <div className="flex items-center justify-between border-t border-white/[0.06] p-3">
            <BarButton disabled={at === 0} onClick={() => goTo(at - 1)}>
              <ChevronLeftIcon className="size-4 rtl:rotate-180" />
              {t("prev")}
            </BarButton>
            <BarButton disabled={at >= list.length - 1} onClick={() => goTo(at + 1)}>
              {t("next")}
              <ChevronRightIcon className="size-4 rtl:rotate-180" />
            </BarButton>
          </div>
        </div>
      )}

      <Dialog open={picker !== null} onOpenChange={(open) => !open && setPicker(null)}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>
              {replacing ? t("replaceTitle", { name: baseName(media.get(replacing.mediaId) ?? "") }) : wantsMusic ? t("pickMusicTitle") : t("pickerTitle")}
            </DialogTitle>
            <DialogDescription>{replacing ? t("replaceHint") : wantsMusic ? t("pickMusicHint") : t("pickerHint")}</DialogDescription>
          </DialogHeader>
          {picker?.kind === "add" && (
            <div className="space-y-1.5">
              <Label className="text-sm font-semibold text-gray-800 dark:text-white/90">{t("attach")}</Label>
              <Select value={pickerLine?.id ?? ""} onValueChange={(v) => setCueId(v as string)}>
                <SelectTrigger className="w-full">
                  <SelectValue>{() => (pickerLine ? `${clock(pickerLine.startMs)} · ${oneLine(pickerLine.text).slice(0, 70)}` : "")}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {pickerCues.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {clock(c.startMs)} · {oneLine(c.text).slice(0, 70)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {/* The library is the editor's dark media bin, whatever the app's theme. */}
          <div className="h-[420px] overflow-hidden rounded-xl bg-[#1a1a1d] text-gray-200">
            <EditorLibrary
              key={wantsMusic ? "music" : "sound"}
              sounds={sounds}
              musicId={staged.music.systemId}
              lockTab={wantsMusic ? "music" : "sound"}
              onAddSound={chosenSound}
              onUseMusic={chosenMusic}
            />
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
