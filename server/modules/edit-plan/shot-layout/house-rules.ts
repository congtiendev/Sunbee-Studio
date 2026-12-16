import { type EditPlanDiagnostic } from "../../../../shared/edit-plan.js";
import {
  type ClipTransform,
  type TimelineCanvas,
} from "../../../../shared/timeline.js";
import {
  type AssetBox,
  type RequiredAsset,
  type SceneShot,
  type ScriptScene,
} from "../../../../shared/types.js";
import {
  CHAR_WIDTH,
  LINE_HEIGHT,
  LIST_MAX_GROW,
  type Media,
  isLimbDescription,
  normalizedWords,
  quotedText,
  setInPlace,
  textWidth,
} from "../build-timeline.js";
import { type ElementTag } from "../element-tags.js";
import {
  headClearanceDrop,
  headClearanceSlide,
  readPixels,
} from "../head-clearance.js";
import {
  ITEM_MAX_HEIGHT,
  itemNoun,
  longestSide,
  scaleBox,
  sizeAgainst,
} from "../item-size.js";
import { halfExtents } from "../layout.js";
import {
  grownOverSitters,
  grownToMinimum,
  personMinHeight,
  underWords,
} from "../shot-layout/sizing.js";

/**
 * The house layout rules on a shot's boxes (plan "tối ưu quy trình", giai đoạn 3: the builder's stage B, moved out of the
 * shot loop unchanged), the user's own words of 19/11/2026 that hold whatever the boxes say: people never small
 * (`sizing.ts`), the presenter centred, a lone item centred, heads clear of the backdrop's lamps, items sized and in
 * order, review boxes, marks on their words and faces, a list filling its free side, a new hero taking the stage. They
 * write `shotBoxes` only; a box placed by an edit or from the scene thumbnail (`pinnedLayer`) is left where it is.
 */
export interface HouseRulesContext {
  boxByEdit: Map<
    `${number}/${number}/${string}`,
    { left: number; top: number; width: number; height: number }
  >;
  canvas: TimelineCanvas;
  carried: boolean;
  continuedIds: Set<string>;
  cutouts: { asset: RequiredAsset; media: Media }[];
  diag: (
    d: Omit<EditPlanDiagnostic, "autoFixed"> & {
      autoFixed?: boolean | undefined;
    },
  ) => number;
  fixedHere: (ruleId: string, message: string) => number;
  freedRegion: AssetBox | null;
  isCharacter: (asset: RequiredAsset) => boolean;
  isPresenter: (asset: RequiredAsset) => boolean;
  lastBackgroundPath: string | null;
  loweredForHead: Set<string>;
  pinnedLayer: (
    sceneIndex: number,
    shotOrder: number,
    asset: RequiredAsset,
  ) => boolean;
  readableAsset: (asset: RequiredAsset) => boolean;
  scene: ScriptScene;
  screenBox: (asset: RequiredAsset) => AssetBox | undefined;
  shot: SceneShot;
  shotBoxes: Map<string, AssetBox>;
  shownText: Map<string, ClipTransform>;
  spokenAt:
    ((phrase: string, from: number, to: number) => number | null) | null;
  tagOf: (asset: RequiredAsset) => ElementTag | undefined;
}

export async function applyHouseRules(ctx: HouseRulesContext): Promise<void> {
  const {
    boxByEdit,
    canvas,
    carried,
    continuedIds,
    cutouts,
    diag,
    fixedHere,
    freedRegion,
    isCharacter,
    isPresenter,
    lastBackgroundPath,
    loweredForHead,
    pinnedLayer,
    readableAsset,
    scene,
    screenBox,
    shot,
    shotBoxes,
    shownText,
    spokenAt,
    tagOf,
  } = ctx;
  {
    const r3 = (v: number) => Math.round(v * 1000) / 1000;
    const boxOfAsset = (a: RequiredAsset) =>
      shotBoxes.get(a.id) ?? screenBox(a);
    /** A box of `height` (share of the frame) for a picture of this pixel aspect. */
    const widthFor = (media: Media, height: number) =>
      (height * canvas.height * (media.width / Math.max(1, media.height))) /
      canvas.width;
    const people = cutouts.filter(({ asset }) => isCharacter(asset));
    const faceMarks = cutouts.filter(
      ({ asset, media }) =>
        !media.text && !isCharacter(asset) && tagOf(asset)?.onFace === true,
    );
    // A hand or arm coming in from an edge is foreground, not an illustration: it doesn't count as the one picture
    // beside a presenter, and the person is placed against it (V4 22/11/2026: Claude moved the father right, clear of
    // the lamp, with the phone-in-hand on the left; the "one illustration → centre" rule put the lamp back on his head).
    const limbLayers = cutouts.filter(
      ({ asset, media }) =>
        !media.text &&
        !isCharacter(asset) &&
        isLimbDescription(asset.description),
    );
    const heroes = cutouts.filter(({ asset, media }) => {
      const tag = tagOf(asset);
      return (
        !media.text &&
        !isCharacter(asset) &&
        !isLimbDescription(asset.description) &&
        !tag?.onFace &&
        tag?.role !== "expressive" &&
        tag?.role !== "symbol" &&
        // (A picture that carries words — a paper banner, a sign — is the shot's title, not an illustration: it is not
        // the "one illustration" put above or beside the presenter. LAY_BANNER_CLEARANCE keeps heads clear of it.)
        tag?.role !== "text"
      );
    });
    const presenter = people.length === 1 ? people[0]! : null;
    // RULE: people are never small ("nhân vật bị bé quá"): a person cut at the waist/chest stands at least
    // PERSON_MIN_HEIGHT.bust of the frame tall, a close-up .closeup, a whole figure .full — grown about the
    // bottom (feet or cut line stay put), kept inside the frame. (Not one carried on: it keeps the shot before's.)
    // Only a person alone in the shot: several people are one scene at one scale, sized against each other from
    // the pictures (V3 20/11: three people grown to the same box height — the father, drawn head-to-belly behind
    // the tray, came out with a head twice theirs).
    for (const person of people.length === 1 ? people : []) {
      if (
        carried ||
        continuedIds.has(person.asset.id) ||
        pinnedLayer(scene.index, shot.order, person.asset)
      )
        continue;
      const b = boxOfAsset(person.asset);
      if (!b) continue;
      const framing = tagOf(person.asset)?.framing;
      // (Beside illustrations a person is not blown up to a close-up's size: `shot-layout/sizing.ts`.)
      const grown = grownToMinimum(
        b,
        personMinHeight(framing, heroes.length > 0),
      );
      if (!grown) continue;
      shotBoxes.set(person.asset.id, grown);
      fixedHere(
        "LAY_PERSON_SIZE",
        `Người cao ${Math.round(b.height * 100)}% → ${Math.round(grown.height * 100)}% khung (${framing ?? "full"}).`,
      );
    }
    // RULE (V4 s16/2, 28/11/2026, user: "nhân vật không đều nhau … phi logic"): people of one frame are one scene at one
    // scale — a whole figure STANDING is never shorter than one SITTING beside them (the lawyer standing came out shorter
    // than the seated presenter). The standing one grows from their feet to STAND_OVER_SIT × the tallest sitter.
    if (people.length >= 2 && !carried) {
      const posture = (a: RequiredAsset) => {
        const words = `${a.description} ${a.placement ?? ""}`.normalize("NFC");
        // (Not `\b`: it doesn't see "đ"/"ồ" as letters.)
        const has = (word: string) =>
          new RegExp(`(?<!\\p{L})${word}(?!\\p{L})`, "iu").test(words);
        return has("đứng") && !has("ngồi")
          ? "stand"
          : has("ngồi")
            ? "sit"
            : null;
      };
      const whole = people.filter(
        ({ asset }) => (tagOf(asset)?.framing ?? "full") === "full",
      );
      const sitters = whole.filter(({ asset }) => posture(asset) === "sit");
      const tallestSit = Math.max(
        0,
        ...sitters.map(({ asset }) => boxOfAsset(asset)?.height ?? 0),
      );
      for (const person of whole) {
        if (
          posture(person.asset) !== "stand" ||
          tallestSit === 0 ||
          continuedIds.has(person.asset.id) ||
          pinnedLayer(scene.index, shot.order, person.asset)
        )
          continue;
        const b = boxOfAsset(person.asset);
        const grown = b ? grownOverSitters(b, tallestSit) : null;
        if (!b || !grown) continue;
        shotBoxes.set(person.asset.id, grown);
        fixedHere(
          "GEO_PEOPLE_SCALE",
          `Người đứng cao ${Math.round(b.height * 100)}% → ${Math.round(grown.height * 100)}% khung (không thấp hơn người ngồi cạnh): ${person.asset.description.slice(0, 40)}`,
        );
      }
    }
    // RULE: a presenter with at most one illustration stands in the MIDDLE ("nhân vật cần đứng giữa nếu chỉ
    // có 1 item minh họa"); the one illustration goes above the head, or beside when there's no room. (Not one
    // carried on from the shot before: that one stays where it stood.)
    // (A character of a story is not a presenter: a thing in their scene stays where it is — V4 22/11: Mẹ Linh alone at
    // night with a plate on the table was centred and the plate sent above her head. Them, only with no item at all.)
    if (
      presenter &&
      (isPresenter(presenter.asset)
        ? heroes.length <= 1
        : heroes.length === 0) &&
      limbLayers.length === 0 &&
      !carried &&
      !continuedIds.has(presenter.asset.id) &&
      // A presenter laid from the scene thumbnail or an edit stays exactly there, and so do the words and the one
      // illustration placed around them (V1 13/12/2026: a pinned presenter was centred and grown 1.4× — the head
      // cut by the top edge in s3/3, s4/4, s5/4, sitting above the stool in s5/1). Words on the face are then
      // reported (TXT_ON_FACE) for the thumbnail's owner, never fixed by moving the person.
      !pinnedLayer(scene.index, shot.order, presenter.asset)
    ) {
      const b = boxOfAsset(presenter.asset);
      // (Also when they already stand in the middle: the words beside the head and the one illustration still go
      // above it — V4 s12/2 and s13/2, 27/11/2026: the presenter was centred, so nothing else was looked at.)
      if (b) {
        const offCentre = Math.abs(b.left + b.width / 2 - 0.5) > 0.04;
        let centred = offCentre ? { ...b, left: r3(0.5 - b.width / 2) } : b;
        // Words the move would put on the presenter go up to the title band, top-centre; a head that would
        // still touch them comes down (the presenter smaller, on the same bottom line).
        const overlaps = (a: AssetBox, c: AssetBox) =>
          a.left < c.left + c.width &&
          c.left < a.left + a.width &&
          a.top < c.top + c.height &&
          c.top < a.top + a.height;
        // Several words going up share the band side by side, or one line each when they don't fit — never two
        // on one spot (V4 26/11/2026: "NHIỀU" and "SỚM" both sent top-centre, SỚM over NHIỀU read "ISỚMI").
        // A short heading or key word set beside the head (not a list) goes up too, on ONE line when it fits
        // (V4 s12/2: "XEM BẰNG / TAI NGHE" stood in two lines at the right of a centred presenter).
        const shortWords = (value: string) =>
          value.replace(/\s+/g, " ").trim().split(" ").length <= 6;
        // Words already on screen from the shot before stay where they are: the band is laid out under them,
        // never on them (V4 s17, 27/11/2026: a new word centred top-middle sat on "NHIỀU" held there).
        const heldWords = (asset: RequiredAsset) => {
          const w =
            asset.type === "graphic"
              ? asset.text
                ? normalizedWords(asset.text)
                : quotedText(asset.description)
              : null;
          return w ? shownText.get(w) : undefined;
        };
        const heldBottom = Math.max(
          0,
          ...cutouts.flatMap(({ asset, media }) => {
            const t = media.text ? heldWords(asset) : undefined;
            if (!t) return [];
            const e = halfExtents(t, media, canvas);
            const bottom = (t.y + e.hh + 1) / 2;
            return bottom < 0.45 ? [bottom] : [];
          }),
        );
        const going = cutouts.flatMap(({ asset, media }, k) => {
          const tb = media.text ? boxOfAsset(asset) : undefined;
          if (!tb || !media.text || heldWords(asset)) return [];
          const beside =
            media.text.align !== "left" &&
            shortWords(media.text.value) &&
            tb.top < centred.top + centred.height * 0.45;
          if (!overlaps(tb, centred) && !beside) return [];
          let one = media;
          if (media.text.align !== "left" && media.text.value.includes("\n")) {
            const value = media.text.value.replace(/\s*\n\s*/g, " ");
            const flat: Media = {
              ...media,
              width: Math.round(
                Math.max(textWidth(value) / CHAR_WIDTH, 1) * CHAR_WIDTH * 100,
              ),
              height: Math.round(LINE_HEIGHT * 100),
              text: { ...media.text, value },
            };
            if (widthFor(flat, Math.min(tb.height, 0.14)) <= 0.88) {
              one = flat;
              cutouts[k] = { ...cutouts[k]!, media: flat };
            }
          }
          const height = Math.min(
            one === media
              ? tb.height
              : tb.height / Math.max(1, media.text.value.split("\n").length),
            0.14,
          );
          return [
            {
              id: asset.id,
              height: Math.max(height, 0.07),
              width: Math.min(0.88, widthFor(one, Math.max(height, 0.07))),
            },
          ];
        });
        const BAND_TOP = heldBottom > 0 ? heldBottom + 0.02 : 0.08;
        const BAND_GAP = 0.03;
        const row =
          going.reduce((sum, w) => sum + w.width, 0) +
          BAND_GAP * Math.max(0, going.length - 1);
        let wordsBottom = 0;
        if (row <= 0.88) {
          const rowHeight = Math.max(0, ...going.map((w) => w.height));
          let left = 0.5 - row / 2;
          for (const w of going) {
            shotBoxes.set(w.id, {
              left: r3(left),
              top: r3(BAND_TOP + (rowHeight - w.height) / 2),
              width: r3(w.width),
              height: r3(w.height),
            });
            left += w.width + BAND_GAP;
          }
          if (going.length > 0) wordsBottom = BAND_TOP + rowHeight;
        } else {
          let top = BAND_TOP;
          for (const w of going) {
            shotBoxes.set(w.id, {
              left: r3(0.5 - w.width / 2),
              top: r3(top),
              width: r3(w.width),
              height: r3(w.height),
            });
            top += w.height + 0.02;
          }
          wordsBottom = top - 0.02;
        }
        // (The last word on the presenter's size in this stage: under the words it just moved up.)
        centred = underWords(centred, wordsBottom);
        shotBoxes.set(presenter.asset.id, centred);
        if (offCentre || going.length > 0)
          fixedHere(
            "LAY_PRESENTER_CENTRE",
            `Người dẫn ở giữa (${heroes.length} hình minh hoạ)${going.length ? `, ${going.length} chữ lên dải trên đầu` : ""}.`,
          );
        const illustrations = cutouts.filter(
          ({ asset, media }) =>
            !media.text &&
            !isCharacter(asset) &&
            !isLimbDescription(asset.description) &&
            !tagOf(asset)?.onFace &&
            tagOf(asset)?.role !== "expressive" &&
            tagOf(asset)?.role !== "text",
        );
        const hero =
          heroes[0] ??
          (isPresenter(presenter.asset) && illustrations.length === 1
            ? illustrations[0]
            : undefined);
        const hb = hero ? boxOfAsset(hero.asset) : undefined;
        // RULE (V4 s13/2, 27/11/2026, user: "nếu có 1 item thì nên đặt nó ở giữa thay vì cạnh bên"): the one
        // illustration goes in the middle above the head, under the words; beside only when there's no room.
        // (Not a thing set in the place — a laptop on the desk stays on the desk.)
        const movable = hero && hb && !setInPlace(hero.asset);
        const offMiddle = hb
          ? Math.abs(hb.left + hb.width / 2 - 0.5) > 0.12
          : false;
        if (hero && hb && movable && (offCentre || offMiddle)) {
          const ceiling = Math.max(
            0.04,
            wordsBottom > 0 ? wordsBottom + 0.02 : 0.04,
          );
          const room = centred.top - 0.02 - ceiling;
          if (room >= 0.14) {
            const height = Math.min(0.3, room, Math.max(hb.height, 0.16));
            const width = Math.min(0.5, widthFor(hero.media, height));
            shotBoxes.set(hero.asset.id, {
              left: r3(0.5 - width / 2),
              top: r3(centred.top - 0.02 - height),
              width: r3(width),
              height: r3(height),
            });
            fixedHere(
              "LAY_LONE_ITEM_CENTRE",
              `Một hình minh hoạ: đặt giữa, trên đầu người dẫn — ${hero.asset.description.slice(0, 40)}`,
            );
          } else {
            const leftRoom = centred.left - 0.06;
            const rightRoom = 0.94 - (centred.left + centred.width);
            const width = Math.min(
              Math.max(leftRoom, rightRoom) - 0.03,
              Math.max(hb.width, 0.2),
            );
            const height = Math.min(
              0.6,
              (width * canvas.width * hero.media.height) /
                (Math.max(1, hero.media.width) * canvas.height),
            );
            const left =
              leftRoom >= rightRoom
                ? centred.left - 0.03 - width
                : centred.left + centred.width + 0.03;
            shotBoxes.set(hero.asset.id, {
              left: r3(left),
              top: r3(Math.max(0.08, centred.top)),
              width: r3(width),
              height: r3(height),
            });
            fixedHere(
              "LAY_LONE_ITEM_CENTRE",
              `Một hình minh hoạ: trên đầu không đủ chỗ, đặt bên cạnh người dẫn — ${hero.asset.description.slice(0, 40)}`,
            );
          }
        }
      }
    } else if (
      // The presenter carried on from the shot before stays put — the one illustration of THIS shot still goes in
      // the middle above their head when there's room (V4 s13/2, 27/11/2026: the play icon stayed at the right edge).
      presenter &&
      isPresenter(presenter.asset) &&
      limbLayers.length === 0 &&
      (carried || continuedIds.has(presenter.asset.id))
    ) {
      const pb = boxOfAsset(presenter.asset);
      const lone = cutouts.filter(
        ({ asset, media }) =>
          !media.text &&
          !isCharacter(asset) &&
          !isLimbDescription(asset.description) &&
          !tagOf(asset)?.onFace &&
          tagOf(asset)?.role !== "expressive" &&
          tagOf(asset)?.role !== "text" &&
          !continuedIds.has(asset.id),
      );
      const item = lone.length === 1 ? lone[0]! : undefined;
      const ib = item ? boxOfAsset(item.asset) : undefined;
      const words = cutouts.some(({ media }) => media.text);
      if (
        pb &&
        item &&
        ib &&
        !words &&
        !setInPlace(item.asset) &&
        Math.abs(ib.left + ib.width / 2 - 0.5) > 0.12
      ) {
        const room = pb.top - 0.06;
        if (room >= 0.14) {
          const height = Math.min(0.3, room, Math.max(ib.height, 0.16));
          const width = Math.min(0.5, widthFor(item.media, height));
          shotBoxes.set(item.asset.id, {
            left: r3(0.5 - width / 2),
            top: r3(pb.top - 0.02 - height),
            width: r3(width),
            height: r3(height),
          });
          fixedHere(
            "LAY_LONE_ITEM_CENTRE",
            `Một hình minh hoạ: đặt giữa, trên đầu người dẫn — ${item.asset.description.slice(0, 40)}`,
          );
        }
      }
    }
    // RULE (V4 22/11/2026: a hanging lamp rode on the father's and the mother's heads in close-ups): a person alone in a
    // close-up or bust shot never stands with something of the backdrop over the head. The backdrop picture is read for
    // anything that isn't wall over where the head will be, and the person slides sideways to the nearest clear place.
    // (Not with a picture above the head in the same shot: that layout was made for the middle. And NOT for one
    // character alone with no item at all: they stand in the MIDDLE unless the picture is cut at an edge — the
    // user's rule, 22/11/2026 — so a lamp over the head is only reported, for the background to be made again.)
    if (
      people.length === 1 &&
      heroes.length === 0 &&
      !carried &&
      !continuedIds.has(people[0]!.asset.id) &&
      lastBackgroundPath
    ) {
      const person = people[0]!;
      const framing = tagOf(person.asset)?.framing;
      const b = boxOfAsset(person.asset);
      if (
        b &&
        (framing === "closeup" || framing === "bust") &&
        b.width >= 0.3
      ) {
        const bg = await readPixels(
          lastBackgroundPath,
          canvas.width,
          canvas.height,
        ).catch(() => null);
        const alone = limbLayers.length === 0 && faceMarks.length === 0;
        const slide = bg ? headClearanceSlide(bg, b) : 0;
        // A pinned layer (an edit's box, or measured on the scene thumbnail) is never moved: the drawing put the
        // head there, so a backdrop thing over it is the drawing's fault — reported for step 2 (2/12/2026: scenes
        // 4/3 and 5/3 were lowered off their thumbnail by this rule).
        if (pinnedLayer(scene.index, shot.order, person.asset)) {
          if (slide !== 0)
            diag({
              ruleId: "LAY_HEAD_CLEAR",
              severity: "warning",
              sceneIndex: scene.index,
              shotOrder: shot.order,
              message:
                "Vật treo/dựng của nền (đèn, khung ảnh…) sát đầu người đặt theo ảnh cảnh mẫu — không dời lớp đã khoá; vẽ lại ảnh cảnh mẫu hoặc nền cho đầu khỏi trùng vật đó.",
              owner: "asset",
            });
        } else {
          // Alone in the middle (it stays there) or no sideways place is clear: lowered instead (V4 scene 4,
          // 24/11/2026: the lamp hung just over the mother's head; scene 9's review had fixed the same by lowering).
          const drop =
            bg && (slide === null || (slide && alone))
              ? headClearanceDrop(bg, b)
              : 0;
          if (drop) {
            shotBoxes.set(person.asset.id, { ...b, top: r3(b.top + drop) });
            loweredForHead.add(person.asset.id);
            fixedHere(
              "LAY_HEAD_CLEAR",
              `Hạ người ${Math.round(drop * 100)}% khung cho đầu không dính vật treo/dựng của nền (đèn, khung ảnh…).`,
            );
          } else if (slide && alone) {
            diag({
              ruleId: "LAY_HEAD_CLEAR",
              severity: "warning",
              sceneIndex: scene.index,
              shotOrder: shot.order,
              message:
                "Vật treo/dựng của nền (đèn, khung ảnh…) sát đầu người đứng giữa khung — người một mình ở giữa nên không dịch; tạo lại nền cận để giữa-trên khung trống, đồ trang trí lệch ra hai bên.",
              owner: "asset",
            });
          } else if (slide) {
            shotBoxes.set(person.asset.id, {
              ...b,
              left: r3(b.left + slide),
            });
            fixedHere(
              "LAY_HEAD_CLEAR",
              `Dịch người ${Math.round(Math.abs(slide) * 100)}% khung sang ${slide > 0 ? "phải" : "trái"} cho đầu không dính vật treo/dựng của nền (đèn, khung ảnh…).`,
            );
          } else if (slide === null) {
            diag({
              ruleId: "LAY_HEAD_CLEAR",
              severity: "warning",
              sceneIndex: scene.index,
              shotOrder: shot.order,
              message:
                "Vật treo/dựng của nền (đèn, khung ảnh…) đè lên đầu người mà không dịch ngang nào tránh được — tạo lại nền cận để giữa-trên khung trống, đồ trang trí lệch ra hai bên.",
              owner: "asset",
            });
          }
        }
      }
    }
    // RULE (V4 scene 8, 22/11/2026: a phone "lying face down beside the plate, ~0.8 of its width" stood 87% of the
    // frame tall over the plate): things keep their real size against each other. An item sized in its words against
    // another item of the shot ("dài ~0,8 đường kính đĩa") is scaled to that; and no item stands taller than
    // ITEM_MAX_HEIGHT of the frame (a person, words, a picture filling the frame are not items).
    {
      // (A screen or a page to read, and what a point-of-view shot holds up, may fill the frame: not capped.)
      const items = cutouts.filter(
        ({ asset, media }) =>
          !media.text &&
          !isCharacter(asset) &&
          tagOf(asset)?.role !== "expressive" &&
          !tagOf(asset)?.onFace &&
          !readableAsset(asset) &&
          shot.angle !== "pov" &&
          // A hand holding something up is cut at the wrist: shrunk about its centre, the cut left the frame's edge
          // and floated (V4 s22/2, 27/11/2026). It is sized by its own shot, its cut stays on the edge.
          !isLimbDescription(asset.description),
      );
      const nouns = items.map(({ asset }) => ({
        id: asset.id,
        noun: itemNoun(asset.description),
      }));
      for (const { asset } of items) {
        const b = boxOfAsset(asset);
        if (!b) continue;
        let next = b;
        const against = sizeAgainst(
          asset.placement ?? "",
          nouns.filter((n) => n.id !== asset.id),
        );
        const ref = against
          ? boxOfAsset(items.find((i) => i.asset.id === against.id)!.asset)
          : undefined;
        if (against && ref) {
          const want =
            against.ratio * longestSide(ref, canvas.width, canvas.height);
          const have = longestSide(next, canvas.width, canvas.height);
          if (have > want * 1.15) next = scaleBox(next, want / have);
        }
        if (next.height > ITEM_MAX_HEIGHT)
          next = scaleBox(next, ITEM_MAX_HEIGHT / next.height);
        if (next !== b) {
          shotBoxes.set(asset.id, next);
          fixedHere(
            "LAY_ITEM_SIZE",
            `Đồ vật về đúng cỡ (${Math.round(b.height * 100)}% → ${Math.round(next.height * 100)}% khung${against ? `, ~${against.ratio} lần vật cạnh nó theo lời` : ""}): ${asset.description.slice(0, 50)}`,
          );
        }
      }
    }
    // RULE (V4 s15/2, 27/11/2026: "về quyền riêng tư, về y tế" with the medical page left of the lock): pictures in a
    // row read left to right in the order the voice names them — their places are swapped, not their sizes.
    if (spokenAt) {
      const row = cutouts
        .filter(
          ({ asset, media }) =>
            !media.text &&
            !isCharacter(asset) &&
            !isLimbDescription(asset.description) &&
            !tagOf(asset)?.relational &&
            !boxByEdit.has(`${scene.index}/${shot.order}/${asset.id}`),
        )
        .flatMap(({ asset }) => {
          const box = shotBoxes.get(asset.id) ?? screenBox(asset);
          const cue = tagOf(asset)?.cue?.trim();
          const at = cue ? spokenAt(cue, 0, Number.MAX_SAFE_INTEGER) : null;
          return box && at !== null ? [{ asset, box, at }] : [];
        });
      const middles = row.map((r) => r.box.top + r.box.height / 2);
      // (Pictures with their own labels under or over them keep their places: moved, they'd leave the label.)
      const labelled = cutouts.some(({ asset, media }) => {
        const tb = media.text ? boxOfAsset(asset) : undefined;
        return (
          tb !== undefined &&
          row.some(
            (r) =>
              tb.left < r.box.left + r.box.width &&
              r.box.left < tb.left + tb.width,
          )
        );
      });
      if (
        row.length >= 2 &&
        !labelled &&
        Math.max(...middles) - Math.min(...middles) < 0.15
      ) {
        const slots = row
          .map((r) => r.box.left + r.box.width / 2)
          .sort((a, b) => a - b);
        const bySaid = [...row].sort((a, b) => a.at - b.at);
        let moved = false;
        bySaid.forEach((r, k) => {
          const centre = slots[k]!;
          if (Math.abs(centre - (r.box.left + r.box.width / 2)) < 0.01) return;
          shotBoxes.set(r.asset.id, {
            ...r.box,
            left: r3(centre - r.box.width / 2),
          });
          moved = true;
        });
        if (moved)
          fixedHere(
            "LAY_ITEM_ORDER",
            "Xếp hình theo thứ tự lời đọc nhắc tới (trái → phải).",
          );
      }
    }
    // A box the AI's review (or a person) set for a picture in this shot: it wins over every rule above.
    for (const { asset } of cutouts) {
      const box = boxByEdit.get(`${scene.index}/${shot.order}/${asset.id}`);
      if (box) {
        shotBoxes.set(asset.id, box);
        fixedHere(
          "LAY_REVIEW_BOX",
          `Khung đặt theo lần xem lại của AI: ${asset.description.slice(0, 50)}`,
        );
      }
    }
    // RULE (V4 s17, 27/11/2026: red strike lines stood beside "NHIỀU", "ÍT", "MUỘN" instead of across them): a mark
    // drawn over words (a strike, a circle, an X — a symbol tied to them) lies ON those words: same centre, as wide
    // as them. Matched by the words the voice says for both, or the words the mark's description quotes.
    for (const { asset, media } of cutouts) {
      const tag = tagOf(asset);
      if (
        media.text ||
        isCharacter(asset) ||
        !tag?.relational ||
        tag.role !== "symbol"
      )
        continue;
      if (boxByEdit.has(`${scene.index}/${shot.order}/${asset.id}`)) continue;
      const cue = tag.cue?.trim().toLowerCase();
      const quoted = quotedText(asset.description)?.toLowerCase();
      const word = cutouts.find(({ asset: other, media: om }) => {
        if (!om.text) return false;
        const value = om.text.value.toLowerCase();
        const otherCue = tagOf(other)?.cue?.trim().toLowerCase();
        return (
          (cue !== undefined && cue !== "" && otherCue === cue) ||
          (quoted !== undefined && value.includes(quoted)) ||
          (cue !== undefined &&
            cue !== "" &&
            cue.includes(value.replace(/\s+/g, " ").trim()))
        );
      });
      const wb = word
        ? (shotBoxes.get(word.asset.id) ?? screenBox(word.asset))
        : undefined;
      if (!word || !wb) continue;
      const width = Math.min(0.9, wb.width * 1.1);
      const height = Math.min(
        0.6,
        (width * canvas.width * media.height) /
          (Math.max(1, media.width) * canvas.height),
      );
      shotBoxes.set(asset.id, {
        left: r3(wb.left + wb.width / 2 - width / 2),
        top: r3(wb.top + wb.height / 2 - height / 2),
        width: r3(width),
        height: r3(height),
      });
      fixedHere(
        "LAY_MARK_ON_WORDS",
        `Dấu gạch/khoanh đặt đè lên chữ "${word.media.text!.value.replace(/\n/g, " ").slice(0, 20)}"`,
      );
    }
    // RULE: a mark drawn ON a face (blush, sweat, anger veins, embarrassed lines) sits on the face of the
    // person feeling it, sized to the face — never big in the middle of the frame like an illustration.
    const host = presenter ?? people[0];
    const hostBox = host ? boxOfAsset(host.asset) : undefined;
    if (host && hostBox) {
      const framing = tagOf(host.asset)?.framing;
      const [faceY, faceW] =
        framing === "closeup"
          ? [0.5, 0.8]
          : framing === "bust"
            ? [0.3, 0.62]
            : [0.13, 0.5];
      for (const mark of faceMarks) {
        // (Placed by an edit or from the scene thumbnail: stays there — giai đoạn 4.)
        if (pinnedLayer(scene.index, shot.order, mark.asset)) continue;
        const width = hostBox.width * faceW;
        const height =
          (width * canvas.width * mark.media.height) /
          (Math.max(1, mark.media.width) * canvas.height);
        const cx = hostBox.left + hostBox.width / 2;
        const cy = hostBox.top + hostBox.height * faceY;
        shotBoxes.set(mark.asset.id, {
          left: r3(cx - width / 2),
          top: r3(cy - height / 2),
          width: r3(width),
          height: r3(height),
        });
        fixedHere(
          "LAY_FACE_MARK",
          `Dán biểu cảm lên mặt: ${mark.asset.description.slice(0, 50)}`,
        );
      }
    }
    // RULE: a list (lines sharing a left edge, one under another, with the icons in their rows) is the content
    // of its shot: when it's small in a frame with room ("3 item minh họa quá nhỏ trong khi màn hình còn trống
    // nhiều"), the whole block grows together — one scale, its column kept — to fill the free side, centred
    // in height between the title band and the subtitles.
    {
      // A line's box is as wide as its words (kept on its left edge): words centred in a wider box sit far from
      // their icon, and the block's real width decides how much it can grow.
      const lineItems = cutouts
        .filter(({ media }) => media.text)
        .map(({ asset, media }) => {
          const box = boxOfAsset(asset);
          return {
            asset,
            box: box
              ? {
                  ...box,
                  width: Math.min(box.width, widthFor(media, box.height)),
                }
              : undefined,
          };
        })
        .filter((x): x is { asset: RequiredAsset; box: AssetBox } =>
          Boolean(x.box),
        );
      const column = lineItems.filter((a) =>
        lineItems.some(
          (b) =>
            b !== a &&
            Math.abs(b.box.left - a.box.left) <= 0.03 &&
            Math.abs(b.box.top - a.box.top) >= a.box.height * 0.6,
        ),
      );
      if (column.length >= 2) {
        const rows = column.map(({ box }) => box);
        const icons = cutouts
          .filter(({ asset, media }) => !media.text && !isCharacter(asset))
          .map(({ asset }) => ({ asset, box: boxOfAsset(asset) }))
          .filter((x): x is { asset: RequiredAsset; box: AssetBox } => {
            if (!x.box) return false;
            const mid = x.box.top + x.box.height / 2;
            return rows.some((r) => mid >= r.top && mid <= r.top + r.height);
          });
        const members = [...column, ...icons];
        const left = Math.min(...members.map((m) => m.box.left));
        const top = Math.min(...members.map((m) => m.box.top));
        const right = Math.max(...members.map((m) => m.box.left + m.box.width));
        const bottom = Math.max(
          ...members.map((m) => m.box.top + m.box.height),
        );
        const personBox = presenter ? boxOfAsset(presenter.asset) : undefined;
        const onLeft =
          !personBox ||
          personBox.left + personBox.width / 2 > (left + right) / 2;
        const freeLeft = onLeft
          ? 0.06
          : personBox!.left + personBox!.width + 0.04;
        const freeRight = onLeft
          ? personBox
            ? personBox.left - 0.04
            : 0.94
          : 0.94;
        const band = { top: 0.1, bottom: 0.8 };
        const scale = Math.min(
          LIST_MAX_GROW,
          (freeRight - freeLeft) / (right - left),
          ((band.bottom - band.top) * 0.85) / (bottom - top),
        );
        {
          // Too small for its frame: grows and centres in the free side; otherwise it stays where it was laid
          // (its lines still trimmed to their words).
          // (Not when one of its lines was placed by an edit or from the scene thumbnail — giai đoạn 4.)
          const grows =
            scale > 1.15 &&
            !members.some((m) => pinnedLayer(scene.index, shot.order, m.asset));
          const k = grows ? scale : 1;
          const newH = (bottom - top) * k;
          const newTop = grows
            ? band.top + (band.bottom - band.top - newH) / 2
            : top;
          const newLeft = grows
            ? freeLeft +
              Math.max(0, (freeRight - freeLeft - (right - left) * k) / 2)
            : left;
          for (const m of members) {
            shotBoxes.set(m.asset.id, {
              left: r3(newLeft + (m.box.left - left) * k),
              top: r3(newTop + (m.box.top - top) * k),
              width: r3(m.box.width * k),
              height: r3(m.box.height * k),
            });
          }
          if (grows)
            fixedHere(
              "LAY_LIST_FILLS",
              `Danh sách ${column.length} dòng phóng ×${k.toFixed(1)} cho lấp phía trống.`,
            );
        }
      }
    }
    // RULE: a new prominent picture in a shot that continues the frame takes the place of what left, big
    // (≥ 40% of the frame's height) — not a small thing squeezed beside the presenter.
    if (freedRegion) {
      const region: AssetBox = freedRegion;
      for (const hero of heroes.filter(
        ({ asset }) =>
          !continuedIds.has(asset.id) &&
          !pinnedLayer(scene.index, shot.order, asset),
      )) {
        const height = Math.min(0.8, Math.max(0.42, region.height));
        let width = widthFor(hero.media, height);
        const maxWidth = Math.max(0.2, region.width + 0.1);
        const scale = width > maxWidth ? maxWidth / width : 1;
        width *= scale;
        const h = height * scale;
        const cx = Math.min(
          0.94 - width / 2,
          Math.max(0.06 + width / 2, region.left + region.width / 2),
        );
        const cy = Math.min(
          0.8 - h / 2,
          Math.max(0.08 + h / 2, region.top + region.height / 2),
        );
        shotBoxes.set(hero.asset.id, {
          left: r3(cx - width / 2),
          top: r3(cy - h / 2),
          width: r3(width),
          height: r3(h),
        });
        fixedHere(
          "LAY_HERO_TAKES_STAGE",
          `Hình nổi bật mới chiếm chỗ các hình vừa rời khung: ${hero.asset.description.slice(0, 50)}`,
        );
      }
    }
    // RULE (LAY_BANNER_CLEARANCE): a picture that carries words (a paper banner, a sign — role "text") over a person's
    // head keeps clear of it. The banner goes up to the frame's top first (when nothing placed it on purpose), then the
    // person gets shorter about their bottom (feet, cut or desk edge stay put) so the head sits under it. The person is
    // never shrunk by more than BANNER_MAX_SHRINK: then it is the shot's layout that can't hold both — a note for the
    // shot step. (15/1 test: the banner was squeezed to a fifth of its size beside a presenter seated at the desk edge.)
    {
      const BANNER_GAP = 0.02;
      const BANNER_TOP = 0.03;
      const BANNER_MAX_SHRINK = 0.3;
      const banners = cutouts.filter(
        ({ asset, media }) =>
          !media.text && !isCharacter(asset) && tagOf(asset)?.role === "text",
      );
      for (const banner of banners) {
        let bb = boxOfAsset(banner.asset);
        if (!bb) continue;
        for (const person of people) {
          const pb = boxOfAsset(person.asset);
          if (
            !pb ||
            pinnedLayer(scene.index, shot.order, person.asset) ||
            continuedIds.has(person.asset.id)
          )
            continue;
          const across =
            bb.left < pb.left + pb.width && pb.left < bb.left + bb.width;
          const above = bb.top + bb.height / 2 < pb.top + pb.height * 0.3;
          if (!across || !above || bb.top + bb.height + BANNER_GAP <= pb.top)
            continue;
          if (
            bb.top > BANNER_TOP &&
            !pinnedLayer(scene.index, shot.order, banner.asset)
          ) {
            bb = { ...bb, top: r3(BANNER_TOP) };
            shotBoxes.set(banner.asset.id, bb);
          }
          const newTop = bb.top + bb.height + BANNER_GAP;
          if (newTop <= pb.top) continue;
          const bottom = pb.top + pb.height;
          const height = bottom - newTop;
          if (height < pb.height * (1 - BANNER_MAX_SHRINK)) {
            diag({
              ruleId: "LAY_BANNER_CLEARANCE",
              severity: "warning",
              sceneIndex: scene.index,
              shotOrder: shot.order,
              message: `Băng chữ "${banner.asset.description.slice(0, 40)}" đè đầu người mà không đủ chỗ cho cả hai — lên shot lại cho băng chữ và người không cùng một chỗ.`,
              owner: "scene-prompt",
            });
            continue;
          }
          const width = (pb.width * height) / pb.height;
          shotBoxes.set(person.asset.id, {
            left: r3(pb.left + pb.width / 2 - width / 2),
            top: r3(newTop),
            width: r3(width),
            height: r3(height),
          });
          fixedHere(
            "LAY_BANNER_CLEARANCE",
            `Người thu nhỏ ×${(height / pb.height).toFixed(2)} cho đầu nằm dưới băng chữ: ${banner.asset.description.slice(0, 40)}`,
          );
        }
      }
    }
  }
}
