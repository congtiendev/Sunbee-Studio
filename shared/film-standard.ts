/**
 * "Chuẩn phim" — the acceptance table of a finished image video (the user's film-quality plan, giai đoạn 7, 12/12/2026).
 * One list, read by three judges: the builder's own checks (its open faults, by rule code), the AI that watches the
 * exported MP4 (each finding names the criterion it breaks) and the sound measured on the MP4. A criterion passes when
 * none of them finds a fault in it; the video is done when all pass.
 */

export const FILM_CRITERIA = ["alive", "frame", "text", "pace", "look", "sound"] as const;
export type FilmCriterion = (typeof FILM_CRITERIA)[number];

export interface FilmCriterionSpec {
  key: FilmCriterion;
  /** What a viewer should see (Vietnamese, shown on step 3 and given to the MP4 reviewer). */
  vi: string;
  /** The builder's rule codes whose open faults break it (`when`: only diagnostics whose message matches). */
  codes: { code: string; when?: RegExp }[];
}

export const FILM_STANDARD: FilmCriterionSpec[] = [
  {
    key: "alive",
    vi: "Nhân vật không đứng hình khi trong khung (trừ nhịp giữ phản ứng); đang nói thì miệng mấp máy; đổi tư thế chỉ ở chỗ ngắt lời",
    codes: [{ code: "MOT_HELD_STILL" }, { code: "AST_LOW_MOTION" }, { code: "AST_POSE_JUMPS" }, { code: "MOT_POSE_MID_WORD" }, { code: "AST_FACE_SHEET" }],
  },
  {
    key: "frame",
    vi: "Khung không rung, không hở mép đen, không lớp nào tràn ra ngoài hay cụt lơ lửng",
    codes: [
      { code: "GEO_OFF_FRAME" },
      { code: "CAM_BACKDROP_COVERS" },
      { code: "GEO_FACE_CLIPPED" },
      { code: "LAY_STUB_FLOATING" },
      { code: "VIS_VOID" },
    ],
  },
  {
    key: "text",
    vi: "Chữ không đè mặt hay chữ cần đọc; hình và chữ hiện đúng lúc lời nói tới, cắt không rơi giữa câu",
    codes: [{ code: "TXT_ON_FACE" }, { code: "TXT_SUBTITLE_OVER_READABLE" }, { code: "PACE_CUT_MID_SPEECH" }],
  },
  {
    key: "pace",
    vi: "Không shot nào đứng im quá 3 giây; shot hành động đủ dài để xem trọn hành động; không hình nào lướt quá nhanh",
    codes: [{ code: "MOT_STILL_SHOT" }, { code: "PACE_ACTION_SHORT" }, { code: "VIS_TOO_FAST" }],
  },
  {
    key: "look",
    vi: "Mọi ảnh cùng một nét vẽ, nhân vật không mềm hơn nền, đồ vật liên tục giữa các shot và không hiện hai bản khi chuyển cảnh, không nền ca-rô giả trong suốt, nhân vật có bóng dưới chân",
    codes: [
      { code: "AST_STYLE_MISMATCH" },
      { code: "AST_FAKE_TRANSPARENCY" },
      { code: "LAY_ENTITY_DUPLICATE" },
      { code: "AST_UPSCALED" },
      { code: "TRANS_DOUBLE_OBJECT" },
    ],
  },
  {
    key: "sound",
    vi: "Nhịp hài và nhịp phản ứng có âm, không khoảng lặng chết, độ to đúng đích, không vỡ tiếng",
    codes: [
      { code: "AUD_DEAD_AIR" },
      { code: "AUD_LIBRARY_GAP", when: /^Nhịp giữ phản ứng/ },
      { code: "AUD_MIX_LOUDNESS" },
      { code: "AUD_MIX_PEAK" },
    ],
  },
];

export const FILM_SPEC = new Map(FILM_STANDARD.map((spec) => [spec.key, spec]));

/** One criterion judged: faults the builder left open, faults seen in the MP4 (absent: not watched yet). */
export interface FilmCriterionScore {
  key: FilmCriterion;
  builder: number;
  viewer?: number;
  pass: boolean;
}

interface DiagnosticLike {
  ruleId: string;
  severity: string;
  message: string;
  autoFixed?: boolean;
}

/** The builder's side: each criterion's open faults (warnings and errors it did not fix on its own). */
export function filmFaultsOf(diagnostics: DiagnosticLike[]): Record<FilmCriterion, number> {
  const out = Object.fromEntries(FILM_CRITERIA.map((k) => [k, 0])) as Record<FilmCriterion, number>;
  for (const d of diagnostics) {
    if (d.autoFixed || d.severity === "info") continue;
    for (const spec of FILM_STANDARD)
      if (spec.codes.some((c) => c.code === d.ruleId && (!c.when || c.when.test(d.message)))) out[spec.key] += 1;
  }
  return out;
}

/** The table: the builder's faults, plus what the MP4 showed when it was watched. */
export function filmScore(builder: Record<FilmCriterion, number>, viewer?: Partial<Record<FilmCriterion, number>>): FilmCriterionScore[] {
  return FILM_CRITERIA.map((key) => {
    const seen = viewer ? (viewer[key] ?? 0) : undefined;
    return { key, builder: builder[key], ...(seen !== undefined ? { viewer: seen } : {}), pass: builder[key] === 0 && !seen };
  });
}
