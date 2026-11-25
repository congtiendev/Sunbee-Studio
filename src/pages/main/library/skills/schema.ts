import { z } from "zod";

/** Messages are i18n keys under `videoStudio.skills.form`. */
export const skillFormSchema = z.object({
  name: z.string().trim().min(1, "nameRequired"),
  description: z.string(),
  type: z.enum(["script", "editing", "image"]),
  genre: z.string(),
  /** Comma-separated in the form, an array in the API. */
  styleTags: z.string(),
  toneDescription: z.string(),
  avgShotLengthSec: z.number({ invalid_type_error: "numberInvalid" }).min(0, "numberInvalid"),
  cutsPerMinute: z.number({ invalid_type_error: "numberInvalid" }).min(0, "numberInvalid"),
  instructions: z.string(),
  graphicsStyle: z.string(),
  editingStyle: z.string(),
  /** A `VideoGenre`, or `NOT_GENRE`. */
  videoGenre: z.string(),
  /** A `VideoFormat`, or `ANY_FORMAT`. */
  videoFormat: z.string(),
});

/** Form values for "not a genre skill" and "any format" (a select can't hold an empty value). */
export const NOT_GENRE = "none";
export const ANY_FORMAT = "any";

export type SkillFormData = z.infer<typeof skillFormSchema>;

export const EMPTY_SKILL_FORM: SkillFormData = {
  name: "",
  description: "",
  type: "script",
  genre: "",
  styleTags: "",
  toneDescription: "",
  avgShotLengthSec: 0,
  cutsPerMinute: 0,
  instructions: "",
  graphicsStyle: "",
  editingStyle: "",
  videoGenre: NOT_GENRE,
  videoFormat: ANY_FORMAT,
};

export function splitTags(value: string): string[] {
  return value
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
}
