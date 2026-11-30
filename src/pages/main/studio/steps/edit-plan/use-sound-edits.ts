import { apiClient } from "@/lib/api-client";
import { anchorAt } from "@shared/edit-anchors";
import type { SoundAnchor } from "@shared/edit-overrides";
import type { EditPlanScene } from "@shared/edit-plan";
import type { Timeline } from "@shared/timeline";
import type { SystemSound } from "@shared/types";
import { useEffect, useState } from "react";
import { cueKey, EMPTY_STAGED, stagedCount, toOps, type Staged } from "./edit-staging";

/** What the sound library is open for. */
export type SoundPicker =
  | { kind: "add"; scene: EditPlanScene; cueId: string }
  | { kind: "replace"; clipId: string }
  | { kind: "cue"; anchor: SoundAnchor }
  | { kind: "bed" }
  | { kind: "newMusic"; scene: EditPlanScene };

const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));

/**
 * Step 3's hand edits of the sounds, the music and the words, staged until saved: each control changes `staged`; "save"
 * turns it into the operations the server keeps (`toOps`), which survive every rebuild. The editor shows and plays the
 * staged state; nothing reaches the plan until it is saved and built again.
 */
export function useSoundEdits(videoId: string, timeline: Timeline, onSaved: () => void) {
  const [staged, setStaged] = useState<Staged>(EMPTY_STAGED);
  const [sounds, setSounds] = useState<SystemSound[]>([]);
  const [picker, setPicker] = useState<SoundPicker | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cues = timeline.subtitles;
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
  const setBed = (patch: Staged["music"]) => setStaged((s) => ({ ...s, music: { ...s.music, ...patch } }));
  const removeAdd = (index: number) => setStaged((s) => ({ ...s, adds: s.adds.filter((_, i) => i !== index) }));
  const removeMusicAdd = (index: number) => setStaged((s) => ({ ...s, musicAdds: s.musicAdds.filter((_, i) => i !== index) }));

  /** The sound the library gave, put where the picker asked: swapped for a clip, or added at a line of the scene. */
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
      if (!cues.some((c) => c.id === picker.cueId)) return;
      setStaged((s) => ({ ...s, adds: [...s.adds, { systemId: sound.id, name: sound.name, cueId: picker.cueId, offsetMs: 0, volume: 0.6 }] }));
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
    setStaged((s) => ({ ...s, adds: [...s.adds, { systemId: sound.id, name: sound.name, cueId: at.cueId, offsetMs: at.offsetMs, volume: 0.6 }] }));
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
      await apiClient.editPlan.addOverrides(videoId, toOps(staged, timeline));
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
  };
}

export type SoundEdits = ReturnType<typeof useSoundEdits>;
