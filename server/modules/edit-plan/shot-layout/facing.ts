/**
 * Which way each picture of a shot faces — one owner (plan "tối ưu quy trình", giai đoạn 3a, 29/11/2026). The builder
 * mirrored pictures in three places, each with its own order of what to believe; an edit's flip was read for seated
 * people only, a thumbnail's facing could be overridden by the pair rule. Here one decision per picture, by precedence:
 *
 *   1. an edit (`layer.flip` of the AI review or a person) — always wins;
 *   2. the scene thumbnail, found by its pixels mirrored (`placing.mirrored`) — the surest reading there is;
 *   3. the scene thumbnail's facing (`placing.facing`, left/right): mirrored when the picture is measured facing the other way;
 *   4. the pair rule: of two people in one shot, one facing away from the other is mirrored.
 *
 * (A thumbnail that says "camera" stops 4: the person looks at the viewer.) A flip from 3 or 4 means the picture was
 * drawn the wrong way round: the decision says so, so the fault goes back to the picture as well (owner "picture").
 */

export type Facing = -1 | 0 | 1;

export type FacingSource = "edit" | "thumbnail-pixels" | "thumbnail-facing" | "pair";

export interface FacingInput {
  assetId: string;
  /** A person (not a group): the pair rule and the thumbnail's facing apply to people only. */
  person: boolean;
  /** Its middle across the frame (base units), for the pair rule. */
  x: number;
  /** An edit's flip of this picture in this shot, if any. */
  editFlip?: boolean;
  /** Found mirrored in the shot's scene thumbnail by its pixels. */
  mirrored: boolean;
  /** Which way the scene thumbnail shows it facing. */
  thumbnailFacing?: "left" | "right" | "camera";
  /** Which way the picture itself faces: its legs, then its lean, then the tagging AI's word (0: unclear). */
  measure: () => Promise<Facing>;
  /** …the same with a weaker lean still read (the pair rule's last resort). */
  measureWeak: () => Promise<Facing>;
}

export interface FacingDecision {
  assetId: string;
  /** true: mirror it; false: an edit says not mirrored; undefined: leave it as drawn. */
  flip: boolean | undefined;
  source?: FacingSource;
  /** The rule id the build reports it under, when it mirrored something on its own. */
  rule?: "LAY_FACING_FROM_THUMBNAIL" | "LAY_FACE_THE_TABLE";
  /** The picture itself was drawn facing the wrong way (a heuristic or the thumbnail had to fix it). */
  pictureFault: boolean;
}

/** The decision for every picture of one shot. */
export async function decideFacing(inputs: FacingInput[]): Promise<FacingDecision[]> {
  const people = inputs.filter((i) => i.person);
  const middle = people.length === 2 ? (people[0]!.x + people[1]!.x) / 2 : null;
  const out: FacingDecision[] = [];
  for (const input of inputs) {
    const base = { assetId: input.assetId, pictureFault: false };
    if (input.editFlip !== undefined) {
      out.push({ ...base, flip: input.editFlip, source: "edit" });
      continue;
    }
    if (input.mirrored) {
      out.push({ ...base, flip: true, source: "thumbnail-pixels", rule: "LAY_FACING_FROM_THUMBNAIL", pictureFault: true });
      continue;
    }
    if (!input.person) {
      out.push({ ...base, flip: undefined });
      continue;
    }
    const wanted = input.thumbnailFacing;
    if (wanted === "left" || wanted === "right") {
      const facing = await input.measure();
      const want: Facing = wanted === "left" ? -1 : 1;
      const wrong = facing !== 0 && facing !== want;
      out.push(
        wrong
          ? { ...base, flip: true, source: "thumbnail-facing", rule: "LAY_FACING_FROM_THUMBNAIL", pictureFault: true }
          : { ...base, flip: undefined },
      );
      continue;
    }
    if (middle !== null && wanted === undefined) {
      const side = Math.sign(input.x - middle);
      const facing = (await input.measure()) || (await input.measureWeak());
      if (side !== 0 && facing === side) {
        out.push({ ...base, flip: true, source: "pair", rule: "LAY_FACE_THE_TABLE", pictureFault: true });
        continue;
      }
    }
    out.push({ ...base, flip: undefined });
  }
  return out;
}
