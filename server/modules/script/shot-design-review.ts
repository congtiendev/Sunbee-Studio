/**
 * The look-back after shots are planned: the self-check of skill `shot-design` (§10) as code. Each check names what is
 * wrong in words, so the planner is asked again for that scene only (`planShotsForRange`).
 *
 *  1. A wide shot with action is not held past ~4 s (§6, §10.4): too long and too wide, no detail can be followed.
 *  2. Never three shots in a row of the same size, the same angle and about the same length (§10.6): that is the one-take
 *     boredom the skill is about, only cut into pieces.
 *  3. At most one odd angle (the camera put where an object is) in a scene's chain of shots (§5, §10.5).
 *  4. An odd angle on the video's first shot still shows a person or words (§5: the hook rule).
 *  5. A scene with several shots isn't cut so fast the viewer can't take a picture in (§6, 22/11/2026: "tốc độ hơi nhanh,
 *     người xem còn chưa kịp nhìn"): no shot under {@link MIN_SHOT_SEC}, and the scene's shots average at least
 *     {@link AVG_SHOT_SEC} — the sample videos' 1.4 s a shot is for filmed footage, not for pictures built from stills.
 *
 * Pictures and sprites are checked elsewhere (`shot-plan-service.ts`); a scene of one long take is `singleShotScene` there.
 */

export const WIDE_HOLD_SEC = 4;
/** A shot of a still-picture video is up at least this long (the build holds it longer still: `MIN_HOLD_MS`). */
export const MIN_SHOT_SEC = 1.8;
/** …and a scene's shots average at least this long. */
export const AVG_SHOT_SEC = 2;
/** Shots this close in length count as "about the same length". */
export const SAME_LENGTH_SEC = 0.5;

export interface ReviewShot {
  order: number;
  shotSize?: string;
  angle?: string;
  durationSec?: number;
  technique?: string;
}

export interface ReviewAsset {
  shot?: number;
  layer?: string;
  description: string;
  text?: string;
}

const WIDE = new Set(["wide", "extremeWide"]);

/** A shot whose camera sits where an object is ("GÓC LẠ: máy đặt ở …", as the planner writes it). */
export const isOddAngle = (shot: ReviewShot): boolean => /góc lạ/iu.test(shot.technique ?? "");

/** Shots of a scene in screen order. */
const inOrder = (shots: ReviewShot[]) => [...shots].sort((a, b) => a.order - b.order);

/** Wide shots held longer than {@link WIDE_HOLD_SEC}. */
export function longWideShots(shots: ReviewShot[]): ReviewShot[] {
  return shots.filter((s) => WIDE.has(s.shotSize ?? "") && (s.durationSec ?? 0) > WIDE_HOLD_SEC);
}

/**
 * The scene is cut too fast for the viewer: some shot (when there is more than one) is under {@link MIN_SHOT_SEC}, or
 * the shots average under {@link AVG_SHOT_SEC}. Returns the shots under the minimum (all of them when only the average fails).
 */
/**
 * The shots a scene's narration can carry (the edit drops the rest, `edit-plan/shot-trim.ts`): one per ~1.5 s of speech,
 * measured from the narration's length at the reader's speed — a 2 s line gets one picture, not two (V4 scenes 6 and 9,
 * 22/11/2026: two shots each for ~2 s of voice, the second would be made and then dropped).
 */
export function shotsVoiceCarries(narration: string, charsPerSecond: number, minShotSec = 1.5): number {
  const spokenSec = narration.replace(/\s+/g, " ").trim().length / charsPerSecond;
  return Math.max(1, Math.floor((spokenSec + 0.6) / minShotSec));
}

export function tooFastShots(shots: ReviewShot[]): ReviewShot[] {
  if (shots.length < 2) return [];
  const timed = shots.filter((s) => s.durationSec !== undefined);
  if (timed.length < 2) return [];
  const short = timed.filter((s) => (s.durationSec ?? 0) < MIN_SHOT_SEC);
  if (short.length > 0) return short;
  const avg = timed.reduce((sum, s) => sum + (s.durationSec ?? 0), 0) / timed.length;
  return avg < AVG_SHOT_SEC ? timed : [];
}

/** The first shot of every run of three (or more) in a row alike in size, angle and length. */
export function monotonousRuns(shots: ReviewShot[]): { from: number; to: number }[] {
  const ordered = inOrder(shots);
  const alike = (a: ReviewShot, b: ReviewShot) =>
    (a.shotSize ?? "") === (b.shotSize ?? "") &&
    (a.angle ?? "") === (b.angle ?? "") &&
    Math.abs((a.durationSec ?? 0) - (b.durationSec ?? 0)) <= SAME_LENGTH_SEC;
  const runs: { from: number; to: number }[] = [];
  let start = 0;
  for (let i = 1; i <= ordered.length; i++) {
    if (i < ordered.length && alike(ordered[i - 1]!, ordered[i]!)) continue;
    if (i - start >= 3) runs.push({ from: ordered[start]!.order, to: ordered[i - 1]!.order });
    start = i;
  }
  return runs;
}

/** The odd-angle shots after the first one of a scene (one is the limit for a chain of actions). */
export function extraOddAngles(shots: ReviewShot[]): ReviewShot[] {
  return inOrder(shots).filter(isOddAngle).slice(1);
}

/**
 * The first shot of the video starts on an odd angle without a person or words in it: `names` are the characters'
 * names, and a picture of the shot counts when it names one of them or carries text.
 */
export function oddOpenerWithoutPerson(shots: ReviewShot[], assets: ReviewAsset[], names: string[]): ReviewShot | null {
  const first = inOrder(shots)[0];
  if (!first || !isOddAngle(first)) return null;
  const own = assets.filter((a) => a.shot === first.order);
  const shown = own.some((a) => (a.text ?? "").trim() !== "" || names.some((n) => a.description.includes(n)));
  return shown ? null : first;
}

/** Every problem of a planned scene, each in words (the planner is asked again with these). */
export function shotDesignProblems(
  scene: { index: number; shots: ReviewShot[]; requiredAssets: ReviewAsset[] },
  names: string[],
): string[] {
  const out: string[] = [];
  for (const shot of longWideShots(scene.shots)) {
    out.push(
      `shot ${shot.order} là toàn cảnh dài ${shot.durationSec} giây: quá dài và quá rộng, người xem không thấy chi tiết nào → chia hành động thành mở đầu (toàn, 2–3 giây) – diễn biến (trung/cận vào tay, đồ vật) – kết thúc (cận kết quả, hoặc nhân vật rời khung), hoặc rút toàn cảnh xuống ≤ ${WIDE_HOLD_SEC} giây`,
    );
  }
  const fast = tooFastShots(scene.shots);
  if (fast.length > 0) {
    const total = scene.shots.reduce((sum, s) => sum + (s.durationSec ?? 0), 0);
    const room = Math.max(1, Math.floor(total / AVG_SHOT_SEC));
    out.push(
      `shot ${fast.map((s) => `${s.order} (${s.durationSec} giây)`).join(", ")} quá ngắn: cảnh dài ${Math.round(total * 10) / 10} giây mà cắt ${scene.shots.length} shot, người xem chưa kịp nhìn → mỗi shot ≥ ${MIN_SHOT_SEC} giây (hình có chữ cần đọc ≥ 3 giây), trung bình ≥ ${AVG_SHOT_SEC} giây, nên cảnh này tối đa ${room} shot: gộp các nhịp gần nhau (giữ nhịp quan trọng nhất), rồi chia lại độ dài`,
    );
  }
  for (const run of monotonousRuns(scene.shots)) {
    out.push(
      `shot ${run.from}–${run.to} cùng cỡ, cùng góc và gần cùng độ dài (ba shot liền như nhau = một cú quay nhàm bị cắt nhỏ) → đổi cỡ hoặc góc theo điều người xem cần thấy ở từng nhịp, và cho nhịp giữa ngắn hơn nhịp kết`,
    );
  }
  for (const shot of extraOddAngles(scene.shots)) {
    out.push(`shot ${shot.order} là GÓC LẠ thứ hai trong cùng một cảnh (tối đa một góc lạ cho một chuỗi hành động; dùng nhiều thì hết lạ) → đổi về góc thường, giữ góc lạ ở shot đầu tiên có nó`);
  }
  if (scene.index === 1) {
    const opener = oddOpenerWithoutPerson(scene.shots, scene.requiredAssets, names);
    if (opener) {
      out.push(`shot ${opener.order} mở video bằng góc lạ nhưng khung không có mặt người hay chữ → thêm nhân vật (hoặc chữ) vào khung đầu tiên, vì khung đầu phải có mặt người hoặc chữ`);
    }
  }
  return out;
}
