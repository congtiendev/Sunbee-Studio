// Nothing runs on its own once a video's cards are taken (the user's rule, 2/12/2026: "after the cut, let me set it up
// and press build myself — don't build on its own"). Until then the server read the voice, picked the sounds and built
// the video right after a capture; a video still marked by that run (`settings.afterCapture`) loses the mark here.
import type { ThreadsVideo } from "../../../shared/threads-video.js";
import { updateVideo } from "./video-repo.js";

/** Clears the mark of the old run after a capture, so the page never waits for work that does not happen. */
export function resumeAfterCapture(
  userId: string,
  video: ThreadsVideo,
): ThreadsVideo {
  if (!video.settings.afterCapture) return video;
  const settings = { ...video.settings };
  delete settings.afterCapture;
  return updateVideo(userId, video.id, { settings }) ?? video;
}
