import { apiClient } from "@/lib/api-client";
import { anchorAt, timeOfAnchor } from "@shared/edit-anchors";
import type { SoundAnchor } from "@shared/edit-overrides";
import type { EditPlanScene } from "@shared/edit-plan";
import type { Timeline } from "@shared/timeline";
import type { SystemSound } from "@shared/types";
import { useEffect, useRef, useState } from "react";
import { lookOf, OVERLAY_DEFAULT_FADE_MS, OVERLAY_DEFAULT_MS, OVERLAY_DEFAULT_SCALE, type OverlayImage, type OverlayLook } from "@shared/film-overlays";
import { addLength, cueKey, EMPTY_STAGED, NEW_OVERLAY, spokenLines, stagedCount, toOps, withOverlays, type Staged, type StagedAdd } from "./edit-staging";
import { refOf } from "./editor-timeline";

/** What the sound library is open for. */
export type SoundPicker =
  | { kind: "add"; scene: EditPlanScene; cueId: string }
  | { kind: "replace"; clipId: string }
  | { kind: "cue"; anchor: SoundAnchor }
  | { kind: "bed" }
  | { kind: "newMusic"; scene: EditPlanScene }
  /** A place's background sound for a scene, from its start to its end. */
  | { kind: "ambience"; scene: EditPlanScene };

/** How loud a sound comes in when added by hand: an effect, and a background sound. */
const ADD_VOLUME = 0.6;
const ADD_AMBIENCE_VOLUME = 0.3;

/** Changes this close together are one undo step (a drag, a slider moved). */
const HISTORY_JOIN_MS = 700;
const HISTORY_STEPS = 100;
/** The shortest a sound can be cut to. */
const MIN_SOUND_MS = 100;

/** `staged` with this sound clip's edits (none left: as built). */
function withSfx(s: Staged, clipId: string, entry: Staged["sfx"][string]): Staged {
  const next = { ...s.sfx, [clipId]: entry };
  if (Object.keys(entry).length === 0) delete next[clipId];
  return { ...s, sfx: next };
}

const fileOf = (sound: SystemSound) => Math.round(sound.duration * 1000) || undefined;

const baseName = (path: string) => (path.split(/[\\/]/).pop() ?? path).replace(/\.[^.]+$/, "");

/** A sound on the effects or ambience track as it plays now (the staged edits on it), whichever kind of clip it is. */
export interface SoundNow {
  startMs: number;
  durationMs: number;
  sourceStartMs: number;
  /** The whole file's length (Infinity: not known). */
  fileMs: number;
  speed: number;
  loop: boolean;
  volume: number;
  fadeInMs: number;
  fadeOutMs: number;
  name: string;
  /** As a sound added by hand: a copy of it. */
  copy: StagedAdd;
}

const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));

/**
 * Step 3's hand edits of the sounds, the music and the words, staged until saved: each control changes `staged`; "save"
 * turns it into the operations the server keeps (`toOps`), which survive every rebuild. The editor shows and plays the
 * staged state; nothing reaches the plan until it is saved and built again.
 */
export function useSoundEdits(videoId: string, timeline: Timeline, onSaved: () => void, stableIds = false) {
  const [staged, setShown] = useState<Staged>(EMPTY_STAGED);
  // ---- undo / redo: every change keeps the state before it; a run of changes close together (a drag, a slider) is one step
  const current = useRef<Staged>(EMPTY_STAGED);
  const past = useRef<Staged[]>([]);
  const future = useRef<Staged[]>([]);
  const lastChange = useRef(0);
  const show = (next: Staged) => {
    current.current = next;
    setShown(next);
  };
  /** `step`: this change is its own undo step, however soon after the last one. */
  const setStaged = (change: Staged | ((s: Staged) => Staged), step = false) => {
    const before = current.current;
    const next = typeof change === "function" ? change(before) : change;
    if (next === before) return;
    const now = Date.now();
    if (step || now - lastChange.current > HISTORY_JOIN_MS) {
      past.current = [...past.current.slice(-(HISTORY_STEPS - 1)), before];
      future.current = [];
    }
    lastChange.current = step ? 0 : now;
    show(next);
  };
  const undo = () => {
    const before = past.current.at(-1);
    if (!before) return;
    past.current = past.current.slice(0, -1);
    future.current = [...future.current, current.current];
    lastChange.current = 0;
    show(before);
  };
  const redo = () => {
    const after = future.current.at(-1);
    if (!after) return;
    future.current = future.current.slice(0, -1);
    past.current = [...past.current, current.current];
    lastChange.current = 0;
    show(after);
  };
  /** The sound copied (Ctrl+C), pasted at the playhead. */
  const [clipboard, setClipboard] = useState<StagedAdd | null>(null);
  const [sounds, setSounds] = useState<SystemSound[]>([]);
  const [picker, setPicker] = useState<SoundPicker | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cues = spokenLines(timeline);
  // The sound clips edited one by one: the effects and ambience; in a film (`stableIds`) its music clips too.
  const effects = timeline.audio.filter((c) => c.role === "sfx" || (stableIds && c.role === "music" && !c.id.startsWith("amb-") && !c.id.startsWith("bed-")));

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

  const setSfx = (clipId: string, patch: Staged["sfx"][string]) => setStaged((s) => ({ ...s, sfx: { ...s.sfx, [clipId]: { ...s.sfx[clipId], ...patch } } }));
  /** Every place-sound clip of a film louder or softer by `db` from the level it was built at (0 = as built), as one step. */
  const setAmbienceDb = (clips: { id: string; volume: number }[], db: number, max: number) =>
    setStaged((s) => {
      const next = { ...s.sfx };
      for (const clip of clips) {
        if (next[clip.id]?.remove) continue;
        const { volume: _was, ...rest } = next[clip.id] ?? {};
        const volume = Math.min(max, Math.round(clip.volume * 10 ** (db / 20) * 1000) / 1000);
        const entry = db === 0 ? rest : { ...rest, volume };
        if (Object.keys(entry).length === 0) delete next[clip.id];
        else next[clip.id] = entry;
      }
      return { ...s, sfx: next };
    });
  const toggleRemove = (clipId: string) =>
    setStaged((s) => {
      const next = { ...s.sfx };
      if (next[clipId]?.remove) delete next[clipId];
      else next[clipId] = { remove: true };
      return { ...s, sfx: next };
    }, true);
  const setWords = (id: string, text: string, original: string) =>
    setStaged((s) => {
      const next = { ...s.text };
      const entry = { ...(next[id] ?? { startDeltaMs: 0, durationDeltaMs: 0 }), text };
      if (text === original) {
        delete (entry as { text?: string }).text;
        if (!entry.startDeltaMs && !entry.durationDeltaMs) delete next[id];
        else next[id] = entry;
      } else next[id] = entry;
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
  const setBed = (patch: Staged["music"]) => setStaged((s) => ({ ...s, music: { ...s.music, ...patch } }));
  const removeAdd = (index: number) => setStaged((s) => ({ ...s, adds: s.adds.filter((_, i) => i !== index) }), true);
  /** The level of music added the old way (1 = the film's music level). */
  const setMusicAddVolume = (index: number, volume: number) =>
    setStaged((s) => ({ ...s, musicAdds: s.musicAdds.map((m, i) => (i === index ? { ...m, volume: Math.max(0, volume) } : m)) }));
  const removeMusicAdd = (index: number) => setStaged((s) => ({ ...s, musicAdds: s.musicAdds.filter((_, i) => i !== index) }));

  /** A built sound swapped for a library one (the picker's "replace", or a sound dropped on an empty slot of the timeline). */
  const replaceClip = (clipId: string, sound: SystemSound) => {
    const clip = effects.find((c) => c.id === clipId);
    const moved = clip ? staged.sfx[clip.id] : undefined;
    const anchor = clip ? anchorAt(cues, clip.startMs + (moved?.shiftMs ?? 0)) : null;
    if (!clip || !anchor) return;
    // An ambience swapped stays an ambience, as long as the one it replaces.
    const ambience = clip.id.startsWith("amb-")
      ? { ambience: true, durationMs: moved?.durationMs ?? clip.durationMs }
      : clip.role === "music"
        ? { music: true, durationMs: moved?.durationMs ?? clip.durationMs }
        : {};
    setStaged((s) => ({
      ...s,
      sfx: { ...s.sfx, [clip.id]: { remove: true } },
      adds: [
        ...s.adds.filter((a) => a.replaces !== clip.id),
        { systemId: sound.id, name: sound.name, cueId: anchor.cueId, offsetMs: anchor.offsetMs, volume: s.sfx[clip.id]?.volume ?? clip.volume, replaces: clip.id, fileMs: fileOf(sound), ...ambience },
      ],
    }), true);
  };

  /** The sound the library gave, put where the picker asked: swapped for a clip, or added at a line of the scene. */
  const chosenSound = (sound: SystemSound) => {
    if (!picker) return;
    if (picker.kind === "replace") {
      replaceClip(picker.clipId, sound);
      setPicker(null);
    } else if (picker.kind === "add") {
      if (!cues.some((c) => c.id === picker.cueId)) return;
      setStaged((s) => ({ ...s, adds: [...s.adds, { systemId: sound.id, name: sound.name, cueId: picker.cueId, offsetMs: 0, volume: ADD_VOLUME, fileMs: fileOf(sound) }] }), true);
      setPicker(null);
    } else if (picker.kind === "ambience") {
      const from = anchorAt(cues, picker.scene.startMs);
      if (!from) return;
      addAmbience(sound, from, picker.scene.durationMs);
      setPicker(null);
    }
  };
  /** The music track the library gave: on a stretch, under the whole video, or as a new stretch for the scene. */
  const chosenMusic = (sound: SystemSound) => {
    if (!picker) return;
    if (picker.kind === "cue") setCue(picker.anchor, { systemId: sound.id, name: sound.name, off: false });
    else if (picker.kind === "bed") setBed({ off: false, systemId: sound.id });
    else if (picker.kind === "newMusic") addMusic(sound, picker.scene);
    else return;
    setPicker(null);
  };

  /** A library sound added where the playhead is (on the line playing then, at that point in it). */
  /** Returns the new clip's editor id. */
  const addSound = (sound: SystemSound, at: SoundAnchor): string => {
    const s = current.current;
    setStaged({ ...s, adds: [...s.adds, { systemId: sound.id, name: sound.name, cueId: at.cueId, offsetMs: at.offsetMs, volume: ADD_VOLUME, fileMs: fileOf(sound) }] }, true);
    return `add:${s.adds.length}`;
  };
  const addAmbience = (sound: SystemSound, at: SoundAnchor, durationMs: number): string => {
    const s = current.current;
    setStaged({ ...s, adds: [...s.adds, { systemId: sound.id, name: sound.name, cueId: at.cueId, offsetMs: at.offsetMs, volume: ADD_AMBIENCE_VOLUME, ambience: true, durationMs: Math.round(durationMs), fileMs: fileOf(sound) }] }, true);
    return `add:${s.adds.length}`;
  };
  const setAdd = (index: number, patch: Partial<Staged["adds"][number]>) => setStaged((s) => ({ ...s, adds: s.adds.map((a, i) => (i === index ? { ...a, ...patch } : a)) }));

  // ---- where and how long, in the video's own time (what the fields and a drag on the timeline change)
  /** A sound clip put at `startMs` and/or made `durationMs` long (back to as built: nothing staged); never past its file's end. */
  const placeSfx = (clipId: string, to: { startMs?: number; durationMs?: number }) => {
    const clip = effects.find((c) => c.id === clipId);
    if (!clip) return;
    setStaged((s) => {
      const entry = { ...s.sfx[clipId] };
      if (to.startMs !== undefined) {
        const shift = Math.round(Math.max(0, Math.min(timeline.durationMs - MIN_SOUND_MS, to.startMs)) - clip.startMs);
        if (shift) entry.shiftMs = shift;
        else delete entry.shiftMs;
      }
      if (to.durationMs !== undefined) {
        const now = soundIn(s, { kind: "sfx", clip });
        const most = now && !now.loop ? (now.fileMs - now.sourceStartMs) / now.speed : Infinity;
        const ms = Math.round(Math.max(MIN_SOUND_MS, Math.min(timeline.durationMs, most, to.durationMs)));
        if (ms !== clip.durationMs) entry.durationMs = ms;
        else delete entry.durationMs;
      }
      return withSfx(s, clipId, entry);
    });
  };
  /** A sound added and not saved yet, put at `startMs` and/or made `durationMs` long (an effect: never past its file's end). */
  const placeAdd = (index: number, to: { startMs?: number; durationMs?: number }) => {
    const add = current.current.adds[index];
    if (!add) return;
    const anchor = to.startMs === undefined ? null : anchorAt(cues, Math.max(0, Math.min(timeline.durationMs - MIN_SOUND_MS, to.startMs)));
    const most = !add.ambience && !add.loop && add.fileMs !== undefined ? add.fileMs - (add.sourceStartMs ?? 0) : Infinity;
    setAdd(index, { ...(anchor ? { cueId: anchor.cueId, offsetMs: anchor.offsetMs } : {}), ...(to.durationMs !== undefined ? { durationMs: Math.round(Math.max(MIN_SOUND_MS, Math.min(most, to.durationMs))) } : {}) });
  };

  /**
   * Music added for a scene, moved to `startMs` and/or made `durationMs` long (the drag on the music lane: move, stretch
   * either edge). It is kept as two line anchors, so both ends follow the voice like every other sound.
   */
  const placeMusicAdd = (index: number, to: { startMs?: number; durationMs?: number }) => {
    const add = current.current.musicAdds[index];
    if (!add) return;
    const from = timeOfAnchor(cues, add.from);
    const end = timeOfAnchor(cues, add.to);
    if (from === null || end === null) return;
    const startMs = Math.round(Math.max(0, Math.min(timeline.durationMs - MIN_SOUND_MS, to.startMs ?? from)));
    const sound = sounds.find((s) => s.id === add.systemId);
    const most = sound ? (fileOf(sound) ?? Infinity) : Infinity;
    const length = Math.round(Math.max(MIN_SOUND_MS, Math.min(most, timeline.durationMs - startMs, to.durationMs ?? end - from)));
    const a = anchorAt(cues, startMs);
    const b = anchorAt(cues, startMs + length);
    if (!a || !b) return;
    setStaged((s) => ({ ...s, musicAdds: s.musicAdds.map((m, i) => (i === index ? { ...m, from: a, to: b } : m)) }));
  };

  // ---- CapCut's basic sound tools, on any clip of the effects / ambience tracks (built or added by hand)
  type SoundClip = { kind: "sfx"; clip: (typeof effects)[number] } | { kind: "add"; index: number };
  /** The clip behind an editor clip id; a built sound swapped for another is the added one that plays. */
  const soundClip = (s: Staged, clipId: string): SoundClip | null => {
    const ref = refOf(clipId);
    if (ref?.kind === "add") return s.adds[ref.index] && !s.adds[ref.index]!.replaces ? { kind: "add", index: ref.index } : null;
    if (ref?.kind !== "sfx" && ref?.kind !== "ambience" && ref?.kind !== "musicClip") return null;
    const clip = effects.find((c) => c.id === ref.id);
    if (!clip) return null;
    const swap = s.adds.findIndex((a) => a.replaces === clip.id);
    if (swap >= 0) return { kind: "add", index: swap };
    return s.sfx[clip.id]?.remove ? null : { kind: "sfx", clip };
  };
  /** How a sound clip plays with what is staged. */
  const soundIn = (s: Staged, target: SoundClip): SoundNow | null => {
    if (target.kind === "sfx") {
      const { clip } = target;
      const edit = s.sfx[clip.id];
      const media = timeline.media.find((m) => m.id === clip.mediaId);
      if (!media) return null;
      const speed = clip.speed ?? 1;
      const sourceStartMs = Math.max(0, clip.sourceStartMs + (edit?.sourceDeltaMs ?? 0));
      const durationMs = edit?.durationMs ?? clip.durationMs;
      const fileMs = media.durationMs || (clip.loop ? Infinity : clip.sourceStartMs + clip.durationMs * speed);
      const now = {
        startMs: clip.startMs + (edit?.shiftMs ?? 0),
        durationMs,
        sourceStartMs,
        fileMs,
        speed,
        loop: edit?.loop ?? !!clip.loop,
        volume: edit?.volume ?? clip.volume,
        fadeInMs: edit?.fadeInMs ?? clip.fadeInMs ?? 0,
        fadeOutMs: edit?.fadeOutMs ?? clip.fadeOutMs ?? 0,
        name: baseName(media.path),
      };
      const anchor = anchorAt(cues, now.startMs);
      return {
        ...now,
        copy: {
          systemId: "",
          file: { path: media.path, name: now.name, durationMs: Number.isFinite(fileMs) ? Math.round(fileMs) : (media.durationMs ?? 0) },
          name: now.name,
          cueId: anchor?.cueId ?? "",
          offsetMs: anchor?.offsetMs ?? 0,
          volume: now.volume,
          ...(Number.isFinite(fileMs) ? { fileMs: Math.round(fileMs) } : {}),
          ...(clip.loop && clip.role !== "music" ? { ambience: true } : {}),
          ...(clip.role === "music" ? { music: true } : {}),
          ...(now.loop ? { loop: true } : {}),
          durationMs,
          sourceStartMs,
          fadeInMs: now.fadeInMs,
          fadeOutMs: now.fadeOutMs,
        },
      };
    }
    const add = s.adds[target.index];
    const at = add ? timeOfAnchor(cues, { cueId: add.cueId, offsetMs: add.offsetMs }) : null;
    if (!add || at === null) return null;
    const { replaces: _replaces, ...copy } = add;
    return {
      startMs: at,
      durationMs: addLength(add),
      sourceStartMs: add.sourceStartMs ?? 0,
      fileMs: add.fileMs ?? Infinity,
      speed: 1,
      loop: !!add.ambience || !!add.loop,
      volume: add.volume,
      fadeInMs: add.fadeInMs ?? (add.ambience ? 400 : 0),
      fadeOutMs: add.fadeOutMs ?? (add.ambience ? 400 : 0),
      name: add.name,
      copy: { ...copy, durationMs: addLength(add) },
    };
  };
  /** A copy of a sound as an added one, starting at `startMs` (null: no line to hang it on there). */
  const copyAt = (copy: StagedAdd, startMs: number): StagedAdd | null => {
    const anchor = anchorAt(cues, Math.max(0, Math.min(timeline.durationMs - MIN_SOUND_MS, startMs)));
    return anchor ? { ...copy, cueId: anchor.cueId, offsetMs: anchor.offsetMs } : null;
  };
  /** The sound as it plays now (for the panel); null when the clip is not a sound that can be cut. */
  const soundNow = (clipId: string) => {
    const target = soundClip(staged, clipId);
    return target ? soundIn(staged, target) : null;
  };

  /** Drags the clip's left edge to `startMs`: what plays before is cut off (the rest stays where it is in time). */
  const trimStart = (clipId: string, startMs: number) =>
    setStaged((s) => {
      const target = soundClip(s, clipId);
      const now = target ? soundIn(s, target) : null;
      if (!target || !now) return s;
      const end = now.startMs + now.durationMs;
      // Back to the file's start at most (a loop can always reach further back).
      const earliest = now.loop ? 0 : Math.max(0, now.startMs - now.sourceStartMs / now.speed);
      const from = Math.round(Math.max(earliest, Math.min(end - MIN_SOUND_MS, startMs)));
      let source = now.sourceStartMs + (from - now.startMs) * now.speed;
      if (now.loop && Number.isFinite(now.fileMs) && now.fileMs > 0) source = ((source % now.fileMs) + now.fileMs) % now.fileMs;
      source = Math.max(0, Math.round(source));
      if (target.kind === "add") {
        const anchor = anchorAt(cues, from);
        if (!anchor) return s;
        return { ...s, adds: s.adds.map((a, i) => (i === target.index ? { ...a, cueId: anchor.cueId, offsetMs: anchor.offsetMs, durationMs: end - from, sourceStartMs: source } : a)) };
      }
      const { clip } = target;
      const entry = { ...s.sfx[clip.id], shiftMs: from - clip.startMs, durationMs: end - from, sourceDeltaMs: source - clip.sourceStartMs };
      if (!entry.shiftMs) delete (entry as { shiftMs?: number }).shiftMs;
      if (!entry.sourceDeltaMs) delete (entry as { sourceDeltaMs?: number }).sourceDeltaMs;
      if (entry.durationMs === clip.durationMs) delete (entry as { durationMs?: number }).durationMs;
      return withSfx(s, clip.id, entry);
    });

  /** A copy of the clip right after it (Ctrl+D). Returns the copy's editor id. */
  const duplicate = (clipId: string): string | null => {
    const s = current.current;
    const target = soundClip(s, clipId);
    const now = target ? soundIn(s, target) : null;
    const copy = now ? copyAt(now.copy, now.startMs + now.durationMs) : null;
    if (!copy) return null;
    setStaged({ ...s, adds: [...s.adds, copy] }, true);
    return `add:${s.adds.length}`;
  };

  /** Cuts the clip in two at `atMs` (Ctrl+B): the first part stays, the second becomes its own clip. Returns its id. */
  const split = (clipId: string, atMs: number): string | null => {
    const s = current.current;
    const target = soundClip(s, clipId);
    const now = target ? soundIn(s, target) : null;
    if (!target || !now || atMs < now.startMs + MIN_SOUND_MS || atMs > now.startMs + now.durationMs - MIN_SOUND_MS) return null;
    const first = Math.round(atMs - now.startMs);
    const rest = now.durationMs - first;
    let source = now.sourceStartMs + first * now.speed;
    if (now.loop && Number.isFinite(now.fileMs) && now.fileMs > 0) source %= now.fileMs;
    const second = copyAt({ ...now.copy, durationMs: rest, sourceStartMs: Math.round(source), fadeInMs: 0 }, atMs);
    if (!second) return null;
    let next: Staged;
    if (target.kind === "add") next = { ...s, adds: s.adds.map((a, i) => (i === target.index ? { ...a, durationMs: first, fadeOutMs: 0 } : a)) };
    else next = withSfx(s, target.clip.id, { ...s.sfx[target.clip.id], durationMs: first, fadeOutMs: 0 });
    setStaged({ ...next, adds: [...next.adds, second] }, true);
    return `add:${next.adds.length}`;
  };

  /**
   * The clip carried to the other sound lane (dropped there): an effect becomes an ambience — looped, as long as it was,
   * soft fades — and an ambience an effect. A built one is taken off and a copy made on the new lane. Returns its id.
   */
  const moveToLane = (clipId: string, lane: "sfx" | "ambience"): string | null => {
    const s = current.current;
    const target = soundClip(s, clipId);
    const now = target ? soundIn(s, target) : null;
    if (!target || !now || now.copy.music || now.loop === (lane === "ambience")) return null;
    const ambience = lane === "ambience";
    const { ambience: _was, ...rest } = now.copy;
    const moved: StagedAdd = {
      ...rest,
      ...(ambience ? { ambience: true, fadeInMs: Math.max(now.fadeInMs, 400), fadeOutMs: Math.max(now.fadeOutMs, 400) } : { fadeInMs: 0, fadeOutMs: 0 }),
      volume: ambience ? Math.min(now.volume, ADD_AMBIENCE_VOLUME * 2) : now.volume,
    };
    if (target.kind === "add") {
      // A swap carried away is a sound of its own now (the built one it replaced stays off).
      setStaged({ ...s, adds: s.adds.map((a, i) => (i === target.index ? moved : a)) }, true);
      return `add:${target.index}`;
    }
    const next = withSfx(s, target.clip.id, { remove: true });
    setStaged({ ...next, adds: [...next.adds, moved] }, true);
    return `add:${next.adds.length}`;
  };

  /** Takes the clip off the timeline (Delete). */
  const removeClip = (clipId: string) => {
    const s = current.current;
    const target = soundClip(s, clipId);
    if (!target) return;
    if (target.kind === "add") setStaged({ ...s, adds: s.adds.filter((_, i) => i !== target.index) }, true);
    else setStaged(withSfx(s, target.clip.id, { remove: true }), true);
  };

  /** Copies the clip (Ctrl+C); `paste` puts the copy at a moment (Ctrl+V). */
  const copyClip = (clipId: string): boolean => {
    const target = soundClip(current.current, clipId);
    const now = target ? soundIn(current.current, target) : null;
    if (now) setClipboard(now.copy);
    return !!now;
  };
  const paste = (atMs: number): string | null => {
    const s = current.current;
    const copy = clipboard ? copyAt(clipboard, atMs) : null;
    if (!copy) return null;
    setStaged({ ...s, adds: [...s.adds, copy] }, true);
    return `add:${s.adds.length}`;
  };

  /** The clip's fade in / fade out (ms; 0 = none), at most half its length. */
  const setFade = (clipId: string, fade: { fadeInMs?: number; fadeOutMs?: number }) =>
    setStaged((s) => {
      const target = soundClip(s, clipId);
      const now = target ? soundIn(s, target) : null;
      if (!target || !now) return s;
      const half = Math.floor(now.durationMs / 2);
      const patch = {
        ...(fade.fadeInMs !== undefined ? { fadeInMs: Math.round(Math.max(0, Math.min(half, fade.fadeInMs))) } : {}),
        ...(fade.fadeOutMs !== undefined ? { fadeOutMs: Math.round(Math.max(0, Math.min(half, fade.fadeOutMs))) } : {}),
      };
      if (target.kind === "add") return { ...s, adds: s.adds.map((a, i) => (i === target.index ? { ...a, ...patch } : a)) };
      return withSfx(s, target.clip.id, { ...s.sfx[target.clip.id], ...patch });
    });
  /**
   * Played on a loop (it can then be stretched past its file: the file starts again) or not (it ends with its file, cut
   * back there if it was longer). An ambience always loops.
   */
  const setLoop = (clipId: string, on: boolean) =>
    setStaged((s) => {
      const target = soundClip(s, clipId);
      const now = target ? soundIn(s, target) : null;
      if (!target || !now || now.loop === on) return s;
      const rest = Number.isFinite(now.fileMs) && now.fileMs > 0 ? Math.max(MIN_SOUND_MS, (now.fileMs - now.sourceStartMs) / now.speed) : Infinity;
      // Music looped runs to the end of the video, the track starting again each time it ends (the user, 17/12/2026:
      // "lặp lại là tự nhân bản nhạc cho khít video"); off: back to where its file ends.
      const music = target.kind === "add" ? !!s.adds[target.index]?.music : target.clip.role === "music";
      const toEnd = Math.round(timeline.durationMs - now.startMs);
      const durationMs = on && music && toEnd > now.durationMs ? toEnd : !on && now.durationMs > rest ? Math.round(rest) : undefined;
      if (target.kind === "add") {
        const add = s.adds[target.index];
        if (!add || add.ambience) return s;
        return { ...s, adds: s.adds.map((a, i) => (i === target.index ? { ...a, loop: on || undefined, ...(durationMs !== undefined ? { durationMs } : {}) } : a)) };
      }
      const { clip } = target;
      if (clip.loop && clip.role !== "music") return s;
      const entry = { ...s.sfx[clip.id] };
      if (on === !!clip.loop) delete entry.loop;
      else entry.loop = on;
      if (durationMs !== undefined) {
        if (durationMs !== clip.durationMs) entry.durationMs = durationMs;
        else delete entry.durationMs;
      }
      return withSfx(s, clip.id, entry);
    });
  /** A subtitle or on-screen text put at `startMs` and/or made `durationMs` long. */
  const placeWords = (id: string, to: { startMs?: number; durationMs?: number }) => {
    const item = timeline.subtitles.find((c) => c.id === id) ?? (timeline.texts ?? []).find((c) => c.id === id);
    if (!item) return;
    setStaged((s) => {
      const entry = { ...(s.text[id] ?? { startDeltaMs: 0, durationDeltaMs: 0 }) };
      if (to.startMs !== undefined) entry.startDeltaMs = Math.round(Math.max(0, Math.min(timeline.durationMs - 100, to.startMs)) - item.startMs);
      if (to.durationMs !== undefined) entry.durationDeltaMs = Math.round(Math.max(200, to.durationMs) - item.durationMs);
      const next = { ...s.text, [id]: entry };
      if (entry.text === undefined && !entry.startDeltaMs && !entry.durationDeltaMs) delete next[id];
      return { ...s, text: next };
    });
  };
  const setStyle = (patch: NonNullable<Staged["style"]>) => setStaged((s) => ({ ...s, style: { ...s.style, ...patch } }));
  const undoStyle = () => setStaged(({ style: _style, ...rest }) => rest);
  /** A library track as new music for a scene, from its first line to its last. */
  // A clip on the music track like any other sound (CapCut's: stretch, cut, loop, copy, delete), levelled by the server.
  const addMusic = (sound: SystemSound, scene: EditPlanScene): string | null => {
    const from = anchorAt(cues, scene.startMs);
    if (!from) return null;
    const s = current.current;
    const fileMs = fileOf(sound);
    const durationMs = Math.round(Math.max(MIN_SOUND_MS, Math.min(scene.durationMs, timeline.durationMs - scene.startMs, fileMs ?? Infinity)));
    setStaged({ ...s, adds: [...s.adds, { systemId: sound.id, name: sound.name, cueId: from.cueId, offsetMs: from.offsetMs, volume: 1, music: true, leveled: true, durationMs, fileMs }] }, true);
    return `add:${s.adds.length}`;
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await apiClient.editPlan.addOverrides(videoId, toOps(staged, timeline, stableIds));
      // Saved: the timeline is built again from it, so nothing before it can be undone here.
      past.current = [];
      future.current = [];
      show(EMPTY_STAGED);
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  // ---- pictures laid over the film by hand (CapCut's "overlay"): no AI, a picture from one moment to another
  /** An overlay as it shows with what is staged: its look, its picture, whether it is saved yet. */
  const overlayIn = (s: Staged, id: string) => {
    const laid = withOverlays(timeline, s);
    const clip = laid.visual.find((c) => c.id === id && c.overlay);
    const media = clip ? laid.media.find((m) => m.id === clip.mediaId) : undefined;
    if (!clip || !media) return null;
    return { look: lookOf(clip), name: clip.overlay?.name ?? "", path: media.path, image: { path: media.path, name: clip.overlay?.name ?? "", width: media.width ?? 0, height: media.height ?? 0 }, isNew: id.startsWith(NEW_OVERLAY) };
  };
  const overlayNow = (id: string) => overlayIn(staged, id);
  /** Lays a picture over the film from `atMs` (3 s, centred, 60 % of the frame, soft in and out); returns its editor clip id. */
  const addOverlay = (image: OverlayImage, atMs: number, look?: Partial<OverlayLook>): string => {
    const s = current.current;
    const startMs = Math.round(Math.max(0, Math.min(timeline.durationMs - 500, atMs)));
    const full: OverlayLook = { startMs, durationMs: Math.min(OVERLAY_DEFAULT_MS, timeline.durationMs - startMs), x: 0, y: 0, scale: OVERLAY_DEFAULT_SCALE, fadeInMs: OVERLAY_DEFAULT_FADE_MS, fadeOutMs: OVERLAY_DEFAULT_FADE_MS, ...look };
    const adds = [...(s.overlayAdds ?? []), { image, look: full }];
    setStaged({ ...s, overlayAdds: adds }, true);
    return `overlay:${NEW_OVERLAY}${adds.length - 1}`;
  };
  /** An overlay given a new look (only what `patch` names changes). */
  const placeOverlay = (id: string, patch: Partial<OverlayLook>) =>
    setStaged((s) => {
      const now = overlayIn(s, id);
      if (!now) return s;
      const look = { ...now.look, ...patch };
      if (id.startsWith(NEW_OVERLAY)) {
        const i = Number(id.slice(NEW_OVERLAY.length));
        return { ...s, overlayAdds: (s.overlayAdds ?? []).map((a, n) => (n === i ? { ...a, look } : a)) };
      }
      return { ...s, overlays: { ...s.overlays, [id]: { look } } };
    });
  /** An overlay taken away (one not saved yet is forgotten). */
  const removeOverlay = (id: string) =>
    setStaged((s) => {
      if (!id.startsWith(NEW_OVERLAY)) return { ...s, overlays: { ...s.overlays, [id]: { remove: true } } };
      const i = Number(id.slice(NEW_OVERLAY.length));
      return { ...s, overlayAdds: (s.overlayAdds ?? []).filter((_, n) => n !== i) };
    }, true);
  /** A copy of an overlay right after it; returns the copy's editor clip id. */
  const duplicateOverlay = (id: string): string | null => {
    const now = overlayIn(current.current, id);
    if (!now) return null;
    return addOverlay(now.image, now.look.startMs + now.look.durationMs, { ...now.look, startMs: now.look.startMs + now.look.durationMs });
  };

  return {
    staged,
    count: stagedCount(staged),
    sounds,
    picker,
    setPicker,
    saving,
    error,
    setError,
    setSfx,
    setAmbienceDb,
    toggleRemove,
    setWords,
    replacementOf,
    replaceClip,
    undoReplace,
    setCue,
    setBed,
    removeAdd,
    removeMusicAdd,
    chosenSound,
    chosenMusic,
    addSound,
    addMusic,
    save,
    discard: () => setStaged(EMPTY_STAGED, true),
    addAmbience,
    setAdd,
    placeSfx,
    placeAdd,
    placeMusicAdd,
    setMusicAddVolume,
    undo,
    redo,
    canUndo: past.current.length > 0,
    canRedo: future.current.length > 0,
    soundNow,
    trimStart,
    duplicate,
    split,
    removeClip,
    moveToLane,
    copyClip,
    paste,
    canPaste: clipboard !== null,
    setFade,
    setLoop,
    overlayNow,
    addOverlay,
    placeOverlay,
    removeOverlay,
    duplicateOverlay,
    placeWords,
    setStyle,
    undoStyle,
  };
}

export type SoundEdits = ReturnType<typeof useSoundEdits>;
