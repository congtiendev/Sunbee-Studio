import type { RequiredAsset } from "../../../shared/types.js";

/**
 * A person drawn into the background seen from behind (over the shoulder), whose own hands — holding a phone, a cup… —
 * are a separate sprite coming in from the frame's bottom edge (V4 s28/1–2, 25/11/2026). Composited, the hands belong
 * to no one: POV-sized in the middle of the frame, not joined to the shoulder in the picture; and a thing meant to be
 * "dưới mép bàn" floats over the background's desk (a cutout always lies on top). Skill image-assets §2, rule (g).
 */
export interface DetachedHandsFault {
  /**
   * handsApart: an over-the-shoulder background with the person's own hands as a separate sprite;
   * povBack: a shot marked `pov` whose background draws a person from behind (skill shot-design §8: one row per shot).
   */
  kind: "handsApart" | "povBack";
  shot: number;
  /** Whose hands. */
  name: string;
  sprite: RequiredAsset;
  background: RequiredAsset;
}

const needsPicture = (a: RequiredAsset) => a.type === "image" || a.type === "graphic";
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const FROM_BEHIND = /sau lưng|từ sau|qua vai|sau vai|gáy/i;

/** The names drawn into a background as a person seen from behind ("Vẽ sẵn …: vai phải và gáy <name> nhìn từ sau lưng"). */
function drawnFromBehind(background: string, names: readonly string[]): string[] {
  return [...names]
    .sort((a, b) => b.length - a.length)
    .filter((name) =>
      background
        .split(/[.;]/)
        .some((part) => /vẽ sẵn/i.test(part) && part.includes(name) && FROM_BEHIND.test(part)),
    );
}

export function detachedHandsFaults(
  scene: { requiredAssets: RequiredAsset[]; shots?: { order: number; angle?: string }[] },
  names: readonly string[],
): DetachedHandsFault[] {
  const out: DetachedHandsFault[] = [];
  for (const background of scene.requiredAssets) {
    if (background.layer !== "scene" || !needsPicture(background) || background.shot === undefined) continue;
    const angle = scene.shots?.find((s) => s.order === background.shot)?.angle;
    for (const name of drawnFromBehind(background.description, names)) {
      // Skill shot-design §8, one row per shot: a POV shot's background never shows the viewer's own back.
      if (angle === "pov") {
        out.push({ shot: background.shot, name, sprite: background, background, kind: "povBack" });
        continue;
      }
      const hands = new RegExp(`(?:bàn tay|hai tay|tay)[^.;]{0,20}của\\s+${escape(name)}`, "i");
      for (const sprite of scene.requiredAssets) {
        if (sprite.shot !== background.shot || sprite.layer !== "cutout" || !needsPicture(sprite)) continue;
        if (hands.test(sprite.description) && /mép dưới/i.test(sprite.description))
          out.push({ shot: background.shot, name, sprite, background, kind: "handsApart" });
      }
    }
  }
  return out;
}

/** A cutout that is only a person's hand/arm ("Bàn tay phải của Bạn cầm…", "Tay Lan đưa…"). */
const LIMB_OF = (name: string) =>
  new RegExp(`^\\s*(?:item:\\s*)?(?:bàn tay|hai bàn tay|hai tay|cánh tay|tay)(?:\\s+(?:phải|trái))?[^.;:]{0,25}?(?:của\\s+)?${escape(name)}(?![\\p{L}])`, "iu");

/**
 * One shot with a cutout of a person's hand AND a cutout of that same person whole (1/12/2026, "Nếu - Thì" s1: "Bàn
 * tay phải của Bạn cầm điện thoại" beside "Bạn … tay chống cằm"): the frame shows one person with three hands.
 */
export function limbBesideBodyFaults(
  scene: { requiredAssets: RequiredAsset[] },
  names: readonly string[],
): { shot: number; name: string; limb: RequiredAsset }[] {
  const out: { shot: number; name: string; limb: RequiredAsset }[] = [];
  const cutouts = scene.requiredAssets.filter((a) => a.layer === "cutout" && !a.faceOf && needsPicture(a) && a.shot !== undefined);
  for (const name of names) {
    const limbOf = LIMB_OF(name);
    for (const limb of cutouts.filter((a) => limbOf.test(a.description))) {
      const whole = cutouts.some(
        (a) => a !== limb && a.shot === limb.shot && !limbOf.test(a.description) && a.description.includes(name),
      );
      if (whole) out.push({ shot: limb.shot!, name, limb });
    }
  }
  return out;
}

/** That fault in words, for the shot planner asked again for the scene. */
export function limbBesideBodyText(fault: { shot: number; name: string }): string {
  return `shot ${fault.shot}: tay của ${fault.name} là một lớp riêng trong khi ${fault.name} cũng có mặt nguyên người trong cùng khung → người xem thấy một người có ba bàn tay. Chọn MỘT: (1) bàn tay đó KHÔNG gán cho ai ("một bàn tay cầm…", không tên nhân vật) và ${fault.name} không làm động tác dùng tay ấy; (2) bỏ lớp tay, ${fault.name} tự cầm vật đó trong chính sprite của mình; (3) bỏ ${fault.name} khỏi shot này`;
}

/** The fault in words, for the shot planner asked again for the scene. */
export function detachedHandsText(fault: DetachedHandsFault): string {
  if (fault.kind === "povBack")
    return `shot ${fault.shot} ghi góc POV (người xem LÀ nhân vật) mà nền lại vẽ sẵn lưng/vai ${fault.name} → trộn hai dòng của bảng §8 skill shot-design. Mỗi shot theo đúng MỘT dòng: POV thì nền chỉ là thứ nhân vật nhìn thấy, không có người đó; muốn thấy cả người thì đổi angle thành overShoulder và vẽ sẵn cả người, tay và đồ đang cầm vào nền`;
  return `shot ${fault.shot}: ${fault.name} đã VẼ SẴN trong nền, nhìn từ sau lưng, mà tay (và đồ đang cầm) của chính ${fault.name} lại là sprite riêng vào từ mép dưới khung → ghép lên, tay không nối với vai người trong nền, to như góc nhìn thứ nhất, nằm giữa khung; đồ "dưới mép bàn" lại nổi lên trên bàn của nền (sprite luôn đè lên nền). Chọn MỘT: (1) QUA VAI: vẽ cả tay và đồ đang cầm VÀO NỀN cùng người đó, đúng chỗ thân người, khuất một phần sau vai hoặc mép bàn — không sprite tay; hoặc (2) POV THẬT: nền KHÔNG có lưng người, chỉ cảnh người đó đang nhìn, sprite tay vào từ mép dưới. Nội dung màn hình cần đọc rõ thì thêm một shot cận màn hình riêng`;
}
