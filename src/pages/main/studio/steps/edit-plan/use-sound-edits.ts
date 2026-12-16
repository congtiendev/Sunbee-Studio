import { apiClient } from "@/lib/api-client";
import { anchorAt } from "@shared/edit-anchors";
import type { SoundAnchor } from "@shared/edit-overrides";
import type { EditPlanScene } from "@shared/edit-plan";
import type { Timeline } from "@shared/timeline";
import type { SystemSound } from "@shared/types";
import { useEffect, useState } from "react";
import { cueKey, EMPTY_STAGED, spokenLines, stagedCount, toOps, type Staged } from "./edit-staging";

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

const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));

/**
 * Step 3's hand edits of the sounds, the music and the words, staged until saved: each control changes `staged`; "save"
 * turns it into the operations the server keeps (`toOps`), which survive every rebuild. The editor shows and plays the
 * staged state; nothing reaches the plan until it is saved and built again.
 */
export function useSoundEdits(videoId: string, timeline: Timeline, onSaved: () => void, stableIds = false) {
  const [staged, setStaged] = useState<Staged>(EMPTY_STAGED);
  const [sounds, setSounds] = useState<SystemSound[]>([]);
  const [picker, setPicker] = useState<SoundPicker | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cues = spokenLines(timeline);
  const effects = timeline.audio.filter((c) => c.role === "sfx");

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
  const removeAdd = (index: number) => setStaged((s) => ({ ...s, adds: s.adds.filter((_, i) => i !== index) }));
  const removeMusicAdd = (index: number) => setStaged((s) => ({ ...s, musicAdds: s.musicAdds.filter((_, i) => i !== index) }));

  /** The sound the library gave, put where the picker asked: swapped for a clip, or added at a line of the scene. */
  const chosenSound = (sound: SystemSound) => {
    if (!picker) return;
    if (picker.kind === "replace") {
      const clip = effects.find((c) => c.id === picker.clipId);
      const moved = clip ? staged.sfx[clip.id] : undefined;
      const anchor = clip ? anchorAt(cues, clip.startMs + (moved?.shiftMs ?? 0)) : null;
      if (!clip || !anchor) return;
      // An ambience swapped stays an ambience, as long as the one it replaces.
      const ambience = clip.id.startsWith("amb-") ? { ambience: true, durationMs: moved?.durationMs ?? clip.durationMs } : {};
      setStaged((s) => ({
        ...s,
        sfx: { ...s.sfx, [clip.id]: { remove: true } },
        adds: [
          ...s.adds.filter((a) => a.replaces !== clip.id),
          { systemId: sound.id, name: sound.name, cueId: anchor.cueId, offsetMs: anchor.offsetMs, volume: s.sfx[clip.id]?.volume ?? clip.volume, replaces: clip.id, ...ambience },
        ],
      }));
      setPicker(null);
    } else if (picker.kind === "add") {
      if (!cues.some((c) => c.id === picker.cueId)) return;
      setStaged((s) => ({ ...s, adds: [...s.adds, { systemId: sound.id, name: sound.name, cueId: picker.cueId, offsetMs: 0, volume: ADD_VOLUME }] }));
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
    else if (picker.kind === "newMusic") {
      const from = anchorAt(cues, picker.scene.startMs);
      const to = anchorAt(cues, picker.scene.startMs + picker.scene.durationMs - 1);
      if (!from || !to) return;
      setStaged((s) => ({ ...s, musicAdds: [...s.musicAdds, { systemId: sound.id, name: sound.name, from, to, volume: 1, sceneIndex: picker.scene.sceneIndex }] }));
    } else return;
    setPicker(null);
  };

  /** A library sound added where the playhead is (on the line playing then, at that point in it). */
  const addSound = (sound: SystemSound, at: SoundAnchor) =>
    setStaged((s) => ({ ...s, adds: [...s.adds, { systemId: sound.id, name: sound.name, cueId: at.cueId, offsetMs: at.offsetMs, volume: ADD_VOLUME }] }));
  const addAmbience = (sound: SystemSound, at: SoundAnchor, durationMs: number) =>
    setStaged((s) => ({ ...s, adds: [...s.adds, { systemId: sound.id, name: sound.name, cueId: at.cueId, offsetMs: at.offsetMs, volume: ADD_AMBIENCE_VOLUME, ambience: true, durationMs: Math.round(durationMs) }] }));
  const setAdd = (index: number, patch: Partial<Staged["adds"][number]>) => setStaged((s) => ({ ...s, adds: s.adds.map((a, i) => (i === index ? { ...a, ...patch } : a)) }));

  // ---- where and how long, in the video's own time (what the fields and a drag on the timeline change)
  /** A sound clip put at `startMs` and/or made `durationMs` long (back to as built: nothing staged). */
  const placeSfx = (clipId: string, to: { startMs?: number; durationMs?: number }) => {
    const clip = effects.find((c) => c.id === clipId);
    if (!clip) return;
    setStaged((s) => {
      const entry = { ...s.sfx[clipId] };
      if (to.startMs !== undefined) {
        const shift = Math.round(Math.max(0, Math.min(timeline.durationMs - 100, to.startMs)) - clip.startMs);
        if (shift) entry.shiftMs = shift;
        else delete entry.shiftMs;
      }
      if (to.durationMs !== undefined) {
        const ms = Math.round(Math.max(100, Math.min(timeline.durationMs, to.durationMs)));
        if (ms !== clip.durationMs) entry.durationMs = ms;
        else delete entry.durationMs;
      }
      const next = { ...s.sfx, [clipId]: entry };
      if (Object.keys(entry).length === 0) delete next[clipId];
      return { ...s, sfx: next };
    });
  };
  /** A sound added and not saved yet, put at `startMs` and/or made `durationMs` long. */
  const placeAdd = (index: number, to: { startMs?: number; durationMs?: number }) => {
    const anchor = to.startMs === undefined ? null : anchorAt(cues, Math.max(0, Math.min(timeline.durationMs - 100, to.startMs)));
    setAdd(index, { ...(anchor ? { cueId: anchor.cueId, offsetMs: anchor.offsetMs } : {}), ...(to.durationMs !== undefined ? { durationMs: Math.round(Math.max(100, to.durationMs)) } : {}) });
  };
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
  const addMusic = (sound: SystemSound, scene: EditPlanScene) => {
    const from = anchorAt(cues, scene.startMs);
    const to = anchorAt(cues, scene.startMs + scene.durationMs - 1);
    if (!from || !to) return;
    setStaged((s) => ({ ...s, musicAdds: [...s.musicAdds, { systemId: sound.id, name: sound.name, from, to, volume: 1, sceneIndex: scene.sceneIndex }] }));
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await apiClient.editPlan.addOverrides(videoId, toOps(staged, timeline, stableIds));
      setStaged(EMPTY_STAGED);
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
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
    toggleRemove,
    setWords,
    replacementOf,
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
    discard: () => setStaged(EMPTY_STAGED),
    addAmbience,
    setAdd,
    placeSfx,
    placeAdd,
    placeWords,
    setStyle,
    undoStyle,
  };
}

export type SoundEdits = ReturnType<typeof useSoundEdits>;
