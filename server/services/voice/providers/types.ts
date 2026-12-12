import type { PlannedVoiceCue, VoiceMood } from "../../../../shared/voice-delivery.js";

export interface VoiceSynthesisRequest {
  /** The words; laugh/sigh/throat-clear cues may be written in (`[cười]`…), any other `[note]` is dropped, not read. */
  text: string;
  /** Absolute path to the reference sample (the voice to clone), read fresh each call. Exactly one of this or `presetVoiceId`. */
  sampleAudioPath?: string;
  /** A built-in voice id (see `vieneu-presets.ts`) — no sample needed. */
  presetVoiceId?: string;
  language?: string;
  /** The line's mood: how lively the engine reads (`MOOD_TEMPERATURE`). Absent = the engine's default. */
  mood?: VoiceMood;
  /** Sampling temperature over the mood's (a voice-over tone that should vary more, `voice-tones.ts`). */
  temperature?: number;
  /** Cues to place in the words (already within the budget, `cuesWithinBudget`); see `voiceText`. */
  cues?: readonly PlannedVoiceCue[];
}

/**
 * One adapter per voice engine. Only a local sidecar exists today
 * (`local-engine.ts`); a cloud TTS vendor would be a sibling file of the
 * same shape.
 */
export interface VoiceProvider {
  /** Returns the generated audio (WAV). */
  synthesize(req: VoiceSynthesisRequest): Promise<Buffer>;
}
