/**
 * URL strings for the app's own pages. `App.tsx` registers the routes with these
 * constants, and links/sidebar/redirects build URLs through the helpers below,
 * so a path is spelled out exactly once.
 *
 * Routes take no dynamic segments (see AGENTS.md): pages that show one record
 * read its id from the query string instead.
 */
export const paths = {
  overview: "/",
  projects: "/projects",
  projectDetail: "/projects/detail",
  studio: "/studio",
  threadsVideo: "/threads-video",
  threadsVideoMake: "/threads-video/make",
  capcutTemplates: "/capcut-templates",
  libraryMedia: "/library/media",
  libraryDocuments: "/library/documents",
  librarySkills: "/library/skills",
  libraryTraining: "/library/training",
  libraryImageTools: "/library/image-tools",
  librarySwarmTest: "/library/swarm-test",
  libraryVoices: "/library/voices",
  librarySoundEffects: "/library/sound-effects",
  settings: "/settings",
  databaseAdmin: "/database-admin",
  profile: "/profile",
} as const;

/** Query-string keys the pages above read. */
export const pathParams = {
  projectId: "id",
  videoId: "video",
  skillId: "skill",
  /** The studio's open step (`VideoStudioStepKey`), so a reload stays on it. */
  step: "step",
  /** On the Assets step: open the prompt dialog, rewrite the prompts of the pictures the AI review sent back and download their pack. */
  redoPrompts: "redoPrompts",
  /** On the Assets step: re-plan these scenes ("6,10"), write the prompts of their new pictures and download their pack. */
  redoScenes: "redoScenes",
  /** With `redoScenes`: "0" = don't plan the scenes again, only write the missing prompts and save the pack. */
  redoReplan: "redoReplan",
  /** On the image tools page: the picture (file id) to open. */
  fileId: "file",
  /** On the Threads video page: the kept post (its id) a video is made from. */
  postId: "post",
} as const;

/** The image tools page, optionally on a picture. */
export function imageToolsUrl(fileId?: string): string {
  return fileId
    ? `${paths.libraryImageTools}?${pathParams.fileId}=${encodeURIComponent(fileId)}`
    : paths.libraryImageTools;
}

export function projectUrl(projectId: string): string {
  return `${paths.projectDetail}?${pathParams.projectId}=${encodeURIComponent(projectId)}`;
}

/** The studio on one video, optionally opened at a given step (a `VideoStudioStepKey`). */
export function studioUrl(videoId: string, step?: string): string {
  const query = new URLSearchParams({ [pathParams.videoId]: videoId });
  if (step) query.set(pathParams.step, step);
  return `${paths.studio}?${query.toString()}`;
}

/** The AI-training page, optionally on an existing skill and/or with a video pre-picked. */
export function trainingUrl(
  options: { skillId?: string; videoId?: string } = {},
): string {
  const query = new URLSearchParams();
  if (options.skillId) query.set(pathParams.skillId, options.skillId);
  if (options.videoId) query.set(pathParams.videoId, options.videoId);
  const qs = query.toString();
  return qs ? `${paths.libraryTraining}?${qs}` : paths.libraryTraining;
}

/** The page that makes a video from one kept Threads post, optionally on a step (`ThreadsMakeStepKey`). */
export function threadsVideoMakeUrl(postId: string, step?: string): string {
  const query = new URLSearchParams({ [pathParams.postId]: postId });
  if (step) query.set(pathParams.step, step);
  return `${paths.threadsVideoMake}?${query.toString()}`;
}
