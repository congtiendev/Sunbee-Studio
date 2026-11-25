/**
 * What the reviewer SAW in each shot, person by person, before it says anything is fine. A verdict ("no problem") is
 * the weakest thing a model gives: V4 23/11, the AI looked at the very frame where the mother sits on the coffee table
 * with her feet over its top and answered "nothing wrong". Asking it what each person's seat or feet touch is easier to
 * get right, and the code — not the model's mood — decides which of those answers is an error.
 */

/** What a sitting person's bottom, or a standing person's feet, touch. */
export const RESTS_ON = [
  "seat",
  "floor",
  "table-or-shelf",
  "backrest-or-armrest",
  "air",
  "not-visible",
] as const;
export type RestsOn = (typeof RESTS_ON)[number];
export const POSES = ["sitting", "standing", "lying", "other"] as const;

export interface ReviewObservedPerson {
  /** Who, in a few words (a name, or "người mẹ áo tím"). */
  who: string;
  pose: (typeof POSES)[number];
  restsOn: RestsOn;
  /** Hidden by another person or thing — or laid over one, like sitting on someone's lap. */
  hiddenByOther: boolean;
}

export interface ReviewObservation {
  /** "s10/1". */
  shot: string;
  people: ReviewObservedPerson[];
}

/** An error the observations show, whatever the verdict said. */
export interface ObservedProblem {
  shot: string;
  problem: string;
}

const ON_WORDS: Partial<Record<RestsOn, string>> = {
  "table-or-shelf":
    "đang ở TRÊN mặt bàn/kệ (không ngồi trên đệm ghế, không đứng trên sàn)",
  "backrest-or-armrest":
    "đang ngồi trên lưng tựa hoặc tay vịn (không phải mặt đệm)",
  air: "lơ lửng, không chạm gì",
};

/** The errors shown by what was observed: someone resting on the wrong thing or in the air, or hidden by another. */
export function observedProblems(
  observations: ReviewObservation[],
): ObservedProblem[] {
  const out: ObservedProblem[] = [];
  for (const o of observations) {
    for (const p of o.people ?? []) {
      const who = p.who?.trim() || "một người";
      const on = ON_WORDS[p.restsOn];
      // A person lying down rests on whatever it is they lie on: only sitting and standing are judged by it.
      if (on && (p.pose === "sitting" || p.pose === "standing"))
        out.push({
          shot: o.shot.trim(),
          problem: `${who} ${p.pose === "sitting" ? "ngồi" : "đứng"} nhưng ${on}.`,
        });
      if (p.hiddenByOther)
        out.push({
          shot: o.shot.trim(),
          problem: `${who} bị người hoặc vật khác che gần hết, hoặc chồng lên như ngồi lên đùi người ấy.`,
        });
    }
  }
  return out;
}
