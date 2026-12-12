import type { SkillType, StyleTemplate } from "./types.js";
import type { VideoFormat, VideoGenre } from "./video-format.js";

/**
 * Which skill a step uses for a video. An explicit pick always wins — a skill id, or `""` for "none" (a
 * deliberate choice, never overridden). With no pick, the video's GENRE skill of that type is used:
 * a skill tagged with the video's genre, made for its format if one is, else for any format; several
 * equally fitting → the most recently updated. No genre (or no such skill): none, exactly as before
 * genres existed. Shared by the server (script writing, analysis) and the client pickers, so both agree.
 */

type Candidate = Pick<
  StyleTemplate,
  "id" | "type" | "videoGenre" | "videoFormat" | "createdAt" | "updatedAt"
>;

export function pickGenreSkill<T extends Candidate>(
  skills: readonly T[],
  type: SkillType,
  format: VideoFormat,
  genre: VideoGenre | null | undefined,
): T | null {
  if (!genre) return null;
  const fits = skills.filter(
    (s) =>
      (s.type ?? "script") === type &&
      s.videoGenre === genre &&
      (!s.videoFormat || s.videoFormat === format),
  );
  if (fits.length === 0) return null;
  const newest = (s: T) => s.updatedAt ?? s.createdAt;
  return [...fits].sort(
    (a, b) =>
      Number(Boolean(b.videoFormat)) - Number(Boolean(a.videoFormat)) ||
      newest(b).localeCompare(newest(a)),
  )[0]!;
}

/** The skill id a step should use: the explicit pick (`""` → none), else the genre skill's. */
export function resolveSkillId(
  explicit: string | undefined,
  genreSkill: Pick<StyleTemplate, "id"> | null,
): string | undefined {
  if (explicit !== undefined) return explicit || undefined;
  return genreSkill?.id;
}
