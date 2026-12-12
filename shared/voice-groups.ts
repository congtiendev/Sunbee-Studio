/**
 * The built-in voices sorted into groups by how they sound (2/12/2026, measured: every voice read the same funny
 * paragraph, then its pitch, speed and liveliness were measured — the user agreed the grouping). Keyed by the
 * VieNeu preset id; a cloned voice has no group.
 */
export const VOICE_GROUPS = [
  "deepMale",
  "youngMale",
  "youngFemale",
  "softFemale",
] as const;
export type VoiceGroup = (typeof VOICE_GROUPS)[number];

/** What a group is, for the library and for the AI choosing a voice. */
export const VOICE_GROUP_LABELS: Record<VoiceGroup, string> = {
  deepMale: "Nam trầm, đều — hợp tài liệu, kể chuyện nghiêm túc",
  youngMale: "Nam trẻ, giọng thường — hợp chuyện đời thường",
  youngFemale: "Nữ trẻ, nhanh — hợp vlog, hài nhẹ",
  softFemale: "Nữ chậm, dịu — hợp tâm sự, chuyện buồn",
};

const GROUP_OF: Record<string, VoiceGroup> = {
  "Đức Trí": "deepMale",
  "Xuân Vĩnh": "deepMale",
  "Thiền Tâm Đức": "deepMale",
  "Phạm Tuyên": "deepMale",
  "Thiện Minh": "deepMale",
  Adam: "deepMale",
  "Thái Sơn": "deepMale",
  "Hải Đăng": "youngMale",
  "Thanh Bình": "youngMale",
  "Minh Triết": "youngMale",
  "Quốc Tuấn": "youngMale",
  "Quang Sơn": "youngMale",
  "Minh Đức": "youngMale",
  "Adam bựa": "youngMale",
  "Thùy Dung": "youngFemale",
  "Trúc Ly": "youngFemale",
  "Ngọc Trân": "youngFemale",
  "Ngọc Huyền": "youngFemale",
  "Mai Anh": "youngFemale",
  "Ngọc Linh": "youngFemale",
  "Quỳnh Anh": "youngFemale",
  "Đoan Trang": "youngFemale",
  "Kim Thanh": "softFemale",
  "Mỹ Duyên": "softFemale",
  "Thục Đoan": "softFemale",
};

/** The liveliest voices (most rise and fall, or fastest): a comedy's commenters get them first. */
export const LIVELY_VOICES: readonly string[] = [
  "Thanh Bình",
  "Hải Đăng",
  "Thùy Dung",
  "Trúc Ly",
  "Ngọc Trân",
];

/** Too slow or too serious for a comedy: never read a funny video, not even a commenter's line. */
const NOT_FOR_COMEDY = new Set(["Kim Thanh", "Mỹ Duyên"]);

interface VoiceLike {
  presetId?: string;
  presetVoiceId?: string;
  name: string;
}

const keyOf = (voice: VoiceLike) =>
  voice.presetVoiceId ?? voice.presetId ?? voice.name;

/** The group of a voice (by its preset), if it is a built-in one. */
export const voiceGroupOf = (voice: VoiceLike): VoiceGroup | undefined =>
  GROUP_OF[keyOf(voice)];

/** Whether a funny video may read with this voice: no deep male voice, no slow soft one. */
export const fitsComedy = (voice: VoiceLike): boolean =>
  voiceGroupOf(voice) !== "deepMale" && !NOT_FOR_COMEDY.has(keyOf(voice));

/** Whether a voice is one of the liveliest. */
export const isLivelyVoice = (voice: VoiceLike): boolean =>
  LIVELY_VOICES.includes(keyOf(voice));
