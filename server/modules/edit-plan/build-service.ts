import type { EditPlanResponse } from "../../../shared/edit-plan.js";
import type { User } from "../../../shared/types.js";
import {
  buildKeysOf,
  planInputsKey,
  voiceMissing,
  voiceMissingScenes,
  voicesOnBuild,
} from "./build-inputs.js";
import {
  buildProgressKey,
  clearBuildProgress,
  setBuildProgress,
} from "./build-progress.js";
import { runBuild } from "./fresh-build.js";
import { buildEditedPlan } from "./overrides-service.js";
import { checkPictures } from "../assets/picture-check.js";
import { logger } from "../../services/logger.js";
import { pictureGatedRange } from "./picture-gate.js";
import { reviewedBuild } from "./review/review-loop.js";
import { savePlan } from "./saved-plans.js";

/**
 * The step's "Dựng" as a service: the route and the command line (`scripts/build-video.ts`) run the very same build —
 * missing narration read, scenes built, the AI's look at the frames with its fixes, the plan saved as what the page
 * opens on — so a build made outside the page is exactly a build made by the button.
 */

/**
 * Plans being built right now, by who asked for what. The page asks twice at once in development (React's
 * strict mode) and again after a save: those requests share one build instead of each doing a minute of work.
 */
const building = new Map<string, Promise<EditPlanResponse>>();
export function buildOnce(
  user: { id: string; role: "user" | "admin" },
  videoId: string,
  range: { fromScene?: number; toScene?: number },
  fresh = false,
  report?: (percent: number, label: string) => void,
): Promise<EditPlanResponse> {
  const key = `${user.id}|${videoId}|${range.fromScene ?? ""}|${range.toScene ?? ""}|${fresh ? "fresh" : ""}`;
  let run = building.get(key);
  if (!run) {
    run = runBuild(
      fresh,
      () => buildEditedPlan(user, videoId, range),
      report,
    ).finally(() => building.delete(key));
    building.set(key, run);
  }
  return run;
}

/** Builds being made and looked at by the AI right now, per video: a second ask waits for the same one. */
const reviewing = new Map<string, Promise<EditPlanResponse>>();

/** A build of this video is being made and looked at now (its proposals would be replaced). */
export const isBuilding = (userId: string, videoId: string) =>
  reviewing.has(`${userId}|${videoId}`);

/**
 * The step's build: missing narration read aloud, the scenes built, then looked at by the AI (`reviewedBuild`: fixed
 * on its own, or proposals for the user, per the video's switch) and saved as what the page opens on.
 * `startRound` > 1: the build after the user's yes to a round's proposals.
 */
export function buildReviewedAndSave(
  user: User,
  videoId: string,
  asked: { fromScene?: number; toScene?: number },
  fresh: boolean,
  startRound = 1,
): Promise<EditPlanResponse> {
  const key = `${user.id}|${videoId}`;
  const running = reviewing.get(key);
  if (running) return running;
  const progressKey = buildProgressKey(user.id, videoId);
  const run = (async () => {
    const gated = pictureGatedRange(user, videoId, asked);
    const report = (percent: number, label: string) =>
      setBuildProgress(progressKey, percent, label);
    report(1, "Chuẩn bị dựng");
    const toVoice = voicesOnBuild(user, videoId)
      ? voiceMissingScenes(user, videoId, gated.range)
      : [];
    if (toVoice.length > 0)
      report(3, `Đọc giọng ${toVoice.length} cảnh còn thiếu`);
    const voice = voicesOnBuild(user, videoId)
      ? await voiceMissing(user, videoId, gated.range)
      : { voiced: [] };
    // The pictures against their words, the roster and each other (only new picks are looked at): what is wrong shows
    // in the list of pictures to make again — never a reason not to build.
    report(24, "Kiểm ảnh với mô tả");
    await checkPictures(user, videoId, gated.range, (label) => report(24, label)).catch((err: unknown) =>
      logger.warn("picture check failed", { videoId, error: err instanceof Error ? err.message : String(err) }),
    );
    report(25, "Đọc xong, bắt đầu dựng");
    // ("Dựng lại ép buộc" asks the AI again only on the first build; the rebuilds after a round of fixes reuse its answers.)
    let firstBuild = true;
    const built = await reviewedBuild(
      user,
      videoId,
      () => {
        const forced = firstBuild && fresh;
        firstBuild = false;
        return buildOnce(user, videoId, gated.range, forced, report);
      },
      report,
      { range: gated.range, startRound },
    );
    // (After the review: its fixes are part of what this plan was made from.)
    const inputsKey = planInputsKey(user, videoId);
    const keys = buildKeysOf(user, videoId);
    report(99, "Lưu bản dựng");
    const plan: EditPlanResponse = {
      ...built,
      pictureGate: { toScene: gated.range.toScene, nextScene: gated.nextScene },
      builtAt: new Date().toISOString(),
    };
    if (voice.note)
      plan.diagnostics = [
        ...plan.diagnostics,
        {
          ruleId: "AUD_NO_VOICE",
          severity: "warning",
          message: voice.note,
          owner: "builder",
          autoFixed: false,
        },
      ];
    await savePlan(videoId, { plan, inputsKey, keys });
    return plan;
  })().finally(() => {
    clearBuildProgress(progressKey);
    reviewing.delete(key);
  });
  reviewing.set(key, run);
  return run;
}
