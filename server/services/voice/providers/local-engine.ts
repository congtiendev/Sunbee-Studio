import {
  MOOD_TEMPERATURE,
  voiceText,
} from "../../../../shared/voice-delivery.js";
import { spokenText } from "../../../../shared/voice-tones.js";
import { logger } from "../../logger.js";
import { withVoiceEngine } from "../engine-process.js";
import {
  LOOP_SECONDS_PER_SYLLABLE,
  secondsPerSyllable,
} from "../read-check.js";
import type { VoiceProvider, VoiceSynthesisRequest } from "./types.js";

/** FastAPI's HTTPException body is `{"detail": "..."}` — pull that out instead of showing the raw JSON. */
async function describeError(res: Response): Promise<string> {
  const text = await res.text().catch(() => "");
  try {
    const body = JSON.parse(text) as { detail?: string };
    if (typeof body.detail === "string") return body.detail;
  } catch {
    // Not JSON — fall through to the raw text.
  }
  return text;
}

/** Reads at most this many times when the engine loops (`read-check.ts`); the read with the least speech is kept. */
const MAX_READS = 3;

/** Calls the local Python sidecar started by `engine-process.ts`. */
export function createLocalVoiceEngine(): VoiceProvider {
  return {
    // The engine runs only while something is read (started here, stopped after a while unused).
    synthesize: (req) => withVoiceEngine((baseUrl) => read(baseUrl, req)),
  };
}

async function read(
  baseUrl: string,
  req: VoiceSynthesisRequest,
): Promise<Buffer> {
  // Every reading goes through the cue algorithm: other [notes] would be read out loud, "haizz" spelled out.
  // Then its marks made pauses the engine keeps: a comma inside a line read as "..." (`spokenText`: it ran
  // over commas or paused inside a phrase, 8/12/2026 — narration, Threads, templates, previews alike).
  const text = spokenText(voiceText(req.text, req.cues));
  const readOnce = async (): Promise<Buffer> => {
    const res = await fetch(`${baseUrl}/synthesize`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text,
        ...(req.temperature !== undefined
          ? { temperature: req.temperature }
          : req.mood
            ? { temperature: MOOD_TEMPERATURE[req.mood] }
            : {}),
        sample_path: req.sampleAudioPath,
        preset_voice_id: req.presetVoiceId,
        language: req.language ?? "vi",
      }),
    });
    if (!res.ok) {
      throw new Error(
        `Engine giọng nói lỗi (${res.status}). ${await describeError(res)}`.trim(),
      );
    }
    return Buffer.from(await res.arrayBuffer());
  };
  // The engine samples and now and then loops (a phrase said twice, made-up words): such a read holds far more
  // speech than its words need, and is read again — else the broken take is kept and played every time.
  let best: { wav: Buffer; rate: number } | null = null;
  for (let attempt = 1; attempt <= MAX_READS; attempt++) {
    const wav = await readOnce();
    const rate = secondsPerSyllable(wav, text);
    if (rate === null || rate <= LOOP_SECONDS_PER_SYLLABLE) return wav;
    logger.warn("voice read looks looped, reading again", {
      attempt,
      secondsPerSyllable: Number(rate.toFixed(3)),
      text: text.slice(0, 80),
    });
    if (!best || rate < best.rate) best = { wav, rate };
  }
  return best!.wav;
}
