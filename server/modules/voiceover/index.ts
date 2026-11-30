import type { FeatureModule } from "../types.js";
import router from "./routes.js";
import { planDeliveryTask } from "./tasks/plan-delivery.js";

/**
 * Voice library: voices cloned from a sample or picked from the built-in catalog (each may name other voices for its
 * moods), run through a local TTS sidecar (`server/services/voice/`), and a video's narration read aloud. Its one AI
 * task plans how each scene is read (mood, pace, laugh/sigh cues) — its prompt has its own tab in Settings → Prompts.
 */
export const voiceoverModule: FeatureModule = {
  key: "voiceover",
  mountPath: "voiceover",
  router,
  tasks: [planDeliveryTask],
};
