import type { VoiceProfile } from "../../../shared/types.js";
import type { PlannedVoiceCue, VoiceMood } from "../../../shared/voice-delivery.js";
import { getFileForUser } from "../../services/storage/files.js";
import { createLocalVoiceEngine } from "../../services/voice/providers/local-engine.js";
import { getVoiceProfile } from "./repo.js";

/** How one line is read: its mood (picks the voice's mood variant, sets how lively) and the cues to place in it. */
export interface Delivery {
  mood?: VoiceMood;
  /** How much the read varies, over the mood's own (`MOOD_TEMPERATURE`). */
  temperature?: number;
  cues?: readonly PlannedVoiceCue[];
}

/** A voice that reads: a key for its takes (changes when the voice or its mood variants change) and words → WAV. */
export interface Speaker {
  key: string;
  speak(text: string, delivery?: Delivery): Promise<Buffer>;
}

/**
 * The one way every place reads with a user's voice (a video's narration, Threads videos, the library's preview): a line
 * of a mood is read by the voice set for that mood (`VoiceProfile.moodVoices`, a sample recorded in that mood) when there
 * is one, else by the voice itself; the engine places the cues and sets the liveliness (`local-engine.ts`).
 */
export function speakerOf(userId: string, admin: boolean, profile: VoiceProfile): Speaker {
  const engine = createLocalVoiceEngine();
  const variants = new Map<string, VoiceProfile>();
  const voiceFor = (mood: VoiceMood | undefined): VoiceProfile => {
    const id = mood ? profile.moodVoices?.[mood] : undefined;
    if (!id) return profile;
    if (!variants.has(id)) variants.set(id, getVoiceProfile(userId, id) ?? profile);
    return variants.get(id)!;
  };
  const sampleOf = (voice: VoiceProfile): string | undefined => {
    if (!voice.sampleFileId) return undefined;
    const path = getFileForUser(userId, admin, voice.sampleFileId)?.absolutePath;
    if (!path) throw new Error(`Không tìm thấy mẫu giọng của giọng "${voice.name}".`);
    return path;
  };
  // Fail early (not at the first line) when the voice's own sample is gone.
  sampleOf(profile);
  return {
    key: speakerKey(profile),
    speak: (text, delivery) => {
      const voice = voiceFor(delivery?.mood);
      return engine.synthesize({
        text,
        presetVoiceId: voice.presetVoiceId,
        sampleAudioPath: sampleOf(voice),
        language: "vi",
        mood: delivery?.mood,
        temperature: delivery?.temperature,
        cues: delivery?.cues,
      });
    },
  };
}

/** What a take read by this voice depends on: the voice, its sample, and which voice reads each mood. */
export function speakerKey(profile: Pick<VoiceProfile, "id" | "presetVoiceId" | "sampleFileId" | "moodVoices">): string {
  const moods = Object.entries(profile.moodVoices ?? {})
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([mood, id]) => `${mood}=${id}`)
    .join(",");
  return `${profile.id}|${profile.presetVoiceId ?? ""}|${profile.sampleFileId ?? ""}${moods ? `|${moods}` : ""}`;
}
