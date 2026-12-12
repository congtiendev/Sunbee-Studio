import type { AssetBox, RequiredAsset, ScriptScene } from "../../../../shared/types.js";
import type { CapcutRef, ClipTransform, TextClip } from "../../../../shared/timeline.js";
import type { EditPlanDiagnostic } from "../../../../shared/edit-plan.js";
import type { ElementTag } from "../element-tags.js";
import { animateLayer, halfExtents, type CameraKnot, type LayerIntro } from "../layout.js";
import { isSetPieceText } from "../set-piece.js";
import {
  CARD_FILL_MIN,
  CARD_GROW_MAX,
  ITEMS_GAP,
  ITEMS_OVERLAP_SHARE,
  LABEL_GAP,
  LABEL_HEIGHT_SHARE,
  LABEL_MAX_BOTTOM,
  LABEL_MIN_HH,
  LABEL_MIN_WIDTH,
  PAPER_BACKDROP,
  READABLE_OVERLAP_SHARE,
  SAFE_X,
  SUBTITLE_BAND_TOP,
  isLimbDescription,
  isMarkDescription,
  textWidth,
  type LaidLayer,
  type Media,
} from "../build-timeline.js";
import { followHosts, type Relation } from "./relations.js";

/**
 * The one "resolve" pass of a shot (plan "tối ưu quy trình", giai đoạn 4, 29/11/2026): every move made after the
 * pictures are placed to keep them from fighting — a card's pictures grown together, the card's gaps closed, words off
 * the pictures, pictures pushed apart, a picture to read lifted off the subtitles, each label under its picture, and
 * marks, crosses and bubbles put back by their host — in this fixed order, in one place. Before, these passes were
 * spread through the builder's shot loop between checks and other passes. Moved here as they were (the build is the
 * same); each one leaves a locked layer (an edit's box, a scene thumbnail's) where it is.
 */

/** What the pass reads and writes of the shot being laid out. */
export interface ResolveContext {
  scene: ScriptScene;
  shot: { order: number };
  cutouts: { asset: RequiredAsset; media: Media }[];
  canvas: { width: number; height: number };
  shotLayers: Map<string, LaidLayer>;
  shotTexts: Map<string, { clip: TextClip; base: ClipTransform; from: number; to: number; intro?: LayerIntro }>;
  knots: CameraKnot[];
  version: { scenes: ScriptScene[] };
  lastBackgroundAsset: string | undefined;
  own: RequiredAsset[];
  continuedIds: Set<string>;
  boxByEdit: Map<string, AssetBox>;
  relations: Relation[];
  placedThen: Map<string, AssetBox>;
  isCharacter: (asset: RequiredAsset) => boolean;
  tagOf: (asset: RequiredAsset) => ElementTag | undefined;
  isTitle: (asset: RequiredAsset) => boolean;
  faceWidthOf: (font: CapcutRef | undefined) => number;
  pinnedLayer: (sceneIndex: number, shotOrder: number, asset: RequiredAsset) => boolean;
  fixedHere: (ruleId: string, message: string) => void;
  diag: (d: Omit<EditPlanDiagnostic, "autoFixed"> & { autoFixed?: boolean }) => void;
  boxNow: (base: ClipTransform, media: Media) => AssetBox;
  /** The picture a line of words is the label of, as `editPlan.composeShot` read it (asset ids; absent: not said). */
  labelHostOf?: (textAssetId: string) => string | undefined;
}

/** A person's face: the middle share of the box's width (each side of its centre), the top share of a close/bust box, of a whole figure's. */
const FACE_ACROSS = 0.6;
const FACE_DOWN_CLOSE = 0.45;
const FACE_DOWN_WHOLE = 0.2;
/** Words moved off a face keep this much (±1 units) from it, and shrink no further than this. */
const FACE_GAP = 0.04;
const FACE_MIN_SHRINK = 0.6;

export function resolveShot(ctx: ResolveContext): void {
  const {
    scene,
    shot,
    cutouts,
    canvas,
    shotLayers,
    shotTexts,
    knots,
    version,
    lastBackgroundAsset,
    own,
    continuedIds,
    boxByEdit,
    relations,
    placedThen,
    isCharacter,
    tagOf,
    isTitle,
    faceWidthOf,
    pinnedLayer,
    fixedHere,
    diag,
    boxNow,
    labelHostOf,
  } = ctx;
      // RULE (V4 s18/2, 28/11/2026, user's own fix in CapCut: the silhouettes about twice as big): on a plain-paper card
      // with no person the pictures ARE the shot — when they cover little of it they grow together, about their group's
      // middle (a cross stays on its object), up to CARD_GROW_MAX, inside the safe area and above the subtitles.
      // (Not a card whose layout was decided — by an edit or its scene thumbnail: these card passes moved the review's
      // fixes again, 28/11 audit.)
      const shotPinned = cutouts.some(({ asset }) => pinnedLayer(scene.index, shot.order, asset));
      if (lastBackgroundAsset && !shotPinned && !cutouts.some(({ asset }) => isCharacter(asset))) {
        const bg = version.scenes.flatMap((sc) => sc.requiredAssets).find((a) => a.id === lastBackgroundAsset);
        if (bg && PAPER_BACKDROP.test(bg.description)) {
          const pics = cutouts.flatMap(({ asset, media }, i) => {
            const layer = shotLayers.get(`s${scene.index}-${shot.order}-c${i + 1}`);
            if (!layer || media.text || continuedIds.has(asset.id)) return [];
            return [{ layer, e: halfExtents(layer.base, media, canvas) }];
          });
          const area = pics.reduce((sum, p) => sum + p.e.hw * p.e.hh, 0);
          if (pics.length > 0 && area < CARD_FILL_MIN) {
            const minX = Math.min(...pics.map((p) => p.layer.base.x - p.e.hw));
            const maxX = Math.max(...pics.map((p) => p.layer.base.x + p.e.hw));
            const minY = Math.min(...pics.map((p) => p.layer.base.y - p.e.hh));
            const maxY = Math.max(...pics.map((p) => p.layer.base.y + p.e.hh));
            const top = -1 + 0.16;
            const bottom = LABEL_MAX_BOTTOM * 2 - 1 - 0.14;
            const k = Math.min(
              CARD_GROW_MAX,
              Math.sqrt(CARD_FILL_MIN / Math.max(area, 0.001)),
              (2 * SAFE_X) / Math.max(0.01, maxX - minX),
              (bottom - top) / Math.max(0.01, maxY - minY),
            );
            if (k > 1.08) {
              const cx = (minX + maxX) / 2;
              const cy = (minY + maxY) / 2;
              // Grown about the middle, then moved back inside the safe band if it ran out.
              const nMinX = cx + (minX - cx) * k;
              const nMaxX = cx + (maxX - cx) * k;
              const nMinY = cy + (minY - cy) * k;
              const nMaxY = cy + (maxY - cy) * k;
              const dx = nMinX < -SAFE_X ? -SAFE_X - nMinX : nMaxX > SAFE_X ? SAFE_X - nMaxX : 0;
              const dy = nMinY < top ? top - nMinY : nMaxY > bottom ? bottom - nMaxY : 0;
              for (const { layer } of pics) {
                const base = {
                  ...layer.base,
                  scale: Math.round(layer.base.scale * k * 10000) / 10000,
                  x: cx + (layer.base.x - cx) * k + dx,
                  y: cy + (layer.base.y - cy) * k + dy,
                };
                layer.base = base;
                for (const { clip, from, to, first } of layer.clips) {
                  const moved = animateLayer(knots, base, from, to, first && !layer.capcutIntro ? layer.intro : undefined);
                  clip.transform = moved.transform;
                  if (moved.keyframes) clip.keyframes = moved.keyframes;
                  else delete clip.keyframes;
                }
              }
              fixedHere(
                "VIS_CARD_GROW",
                `Thẻ trên nền giấy: hình chỉ phủ ${Math.round(area * 100)}% khung — phóng cả nhóm ×${k.toFixed(2)} quanh tâm nhóm`,
              );
            }
          }
        }
      }
      // A card with its content split by a wide empty band (icons at the top, the title far below) reads as two unrelated
      // things, not one card (V4 s11/2, 27/11/2026: a 30% void between the icons and the title). Measured on plain-paper
      // shots with no person: the widest vertical gap between the pictures and words, inside the safe area.
      if (lastBackgroundAsset && !shotPinned) {
        const bg = version.scenes.flatMap((sc) => sc.requiredAssets).find((a) => a.id === lastBackgroundAsset);
        if (
          bg &&
          PAPER_BACKDROP.test(bg.description) &&
          !cutouts.some(({ asset }) => isCharacter(asset))
        ) {
          // One entry per picture / line of words: its band (fraction of the frame height) and how to move it.
          const parts: Array<{ top: number; bottom: number; shift: (dy: number) => void }> = [];
          const shiftBase = (base: ClipTransform, dy: number): ClipTransform => ({ ...base, y: base.y + dy * 2 });
          cutouts.forEach(({ media }, i) => {
            const layer = shotLayers.get(`s${scene.index}-${shot.order}-c${i + 1}`);
            if (!layer || media.text) return;
            const e = halfExtents(layer.base, media, canvas);
            parts.push({
              top: (layer.base.y - e.hh + 1) / 2,
              bottom: (layer.base.y + e.hh + 1) / 2,
              shift: (dy) => {
                const base = shiftBase(layer.base, dy);
                layer.base = base;
                for (const { clip, from, to, first } of layer.clips) {
                  const moved = animateLayer(knots, base, from, to, first && !layer.capcutIntro ? layer.intro : undefined);
                  clip.transform = moved.transform;
                  if (moved.keyframes) clip.keyframes = moved.keyframes;
                  else delete clip.keyframes;
                }
              },
            });
          });
          for (const t of shotTexts.values()) {
            const h = t.clip.text.split(String.fromCharCode(10)).length * t.clip.style.size * 1.1 * (t.base.scale || 1);
            parts.push({
              top: (t.base.y - h + 1) / 2,
              bottom: (t.base.y + h + 1) / 2,
              shift: (dy) => {
                t.base = shiftBase(t.base, dy);
                const moved = animateLayer(knots, t.base, t.from, t.to, t.intro);
                t.clip.transform = moved.transform;
                if (moved.keyframes) t.clip.keyframes = moved.keyframes;
                else delete t.clip.keyframes;
              },
            });
          }
          const widestGap = () => {
            const sorted = [...parts].sort((x, y) => x.top - y.top);
            let reach = sorted[0]?.bottom ?? 0;
            let gap = 0;
            let at = 0;
            for (const part of sorted.slice(1)) {
              if (part.top - reach > gap) {
                gap = part.top - reach;
                at = reach;
              }
              reach = Math.max(reach, part.bottom);
            }
            return { gap, at };
          };
          const before = widestGap();
          if (parts.length >= 2 && before.gap > 0.22) {
            // Bring the lower group up to ~10% under the upper one, then centre the whole card (V4 s11/2: icons at the top,
            // the title 30% below them).
            const dy = before.gap - 0.1;
            for (const part of parts) {
              if (part.top >= before.at + before.gap - 0.005) {
                part.shift(-dy);
                part.top -= dy;
                part.bottom -= dy;
              }
            }
            const top = Math.min(...parts.map((x) => x.top));
            const bottom = Math.max(...parts.map((x) => x.bottom));
            const centre = Math.max(0.1 - top, Math.min(0.76 - bottom, 0.44 - (top + bottom) / 2));
            if (Math.abs(centre) > 0.01) for (const part of parts) part.shift(centre);
            const after = widestGap();
            if (after.gap <= 0.22)
              fixedHere(
                "VIS_VOID",
                `Thẻ trên nền giấy: dời nhóm dưới lên sát nhóm trên (trống ${Math.round(before.gap * 100)}% → ${Math.round(after.gap * 100)}%) rồi căn cả cụm vào giữa`,
              );
            else
              diag({
                ruleId: "VIS_VOID",
                severity: "warning",
                sceneIndex: scene.index,
                shotOrder: shot.order,
                message: `Thẻ trên nền giấy còn khoảng trống ${Math.round(after.gap * 100)}% chiều cao khung giữa hai nhóm nội dung — hình và chữ của một thẻ phải gom thành một cụm, cách nhau không quá ~15%: đặt lại khung (layer.box) cho nhóm dưới lên sát nhóm trên.`,
                owner: "builder",
              });
          }
        }
      }
      // RULE (V33, 28/11/2026: on the paper card 11/2 the title "CỦA MỖI NGƯỜI ĐỀU CÔNG KHAI?" lay across the filled-in
      // form under it, even after the AI review moved it once): on a card with no person, words never lie on a picture —
      // they go just under the pictures, or just over them when there's no room before the subtitles.
      if (lastBackgroundAsset && !shotPinned && !cutouts.some(({ asset }) => isCharacter(asset))) {
        const bgWords = version.scenes.flatMap((sc) => sc.requiredAssets).find((a) => a.id === lastBackgroundAsset)?.description ?? "";
        if (PAPER_BACKDROP.test(bgWords)) {
          const boxes = cutouts.flatMap(({ media }, i) => {
            const layer = shotLayers.get(`s${scene.index}-${shot.order}-c${i + 1}`);
            if (!layer || media.text) return [];
            const e = halfExtents(layer.base, media, canvas);
            return [{ x: layer.base.x, y: layer.base.y, hw: e.hw, hh: e.hh }];
          });
          const freed: string[] = [];
          for (const t of shotTexts.values()) {
            if (t.base.rotation || boxes.length === 0) continue;
            const scale = t.base.scale || 1;
            const lines = t.clip.text.split(String.fromCharCode(10));
            const hh = lines.length * t.clip.style.size * 1.1 * scale;
            const width = Math.max(...lines.map((line) => textWidth(line) * faceWidthOf(t.clip.style.font)));
            const hw = Math.min(t.clip.maxWidth, (width * t.clip.style.size * canvas.height) / canvas.width) * scale;
            const on = boxes.filter((b) => Math.abs(b.x - t.base.x) < b.hw + hw && Math.abs(b.y - t.base.y) < b.hh + hh);
            if (on.length === 0) continue;
            const under = Math.max(...boxes.map((b) => b.y + b.hh)) + hh + 0.04;
            const over = Math.min(...boxes.map((b) => b.y - b.hh)) - hh - 0.04;
            const y = under + hh <= LABEL_MAX_BOTTOM * 2 - 1 ? under : over - hh >= -1 + 0.06 ? over : null;
            if (y === null) continue;
            t.base = { ...t.base, y };
            const moved = animateLayer(knots, t.base, t.from, t.to, t.intro);
            t.clip.transform = moved.transform;
            if (moved.keyframes) t.clip.keyframes = moved.keyframes;
            else delete t.clip.keyframes;
            freed.push(`"${t.clip.text.replace(/\s+/g, " ").slice(0, 40)}"`);
          }
          if (freed.length) fixedHere("TXT_OFF_PICTURE", `Chữ trên thẻ giấy không nằm đè lên hình: ${freed.join(", ")}`);
        }
      }
      // RULE (12/12/2026, V1 s2/1, s2/2, s3/1, s3/3, s5/1, the user: "chữ bị đè lên mặt"): words never lie on a person's
      // face. The face is read off the person's box (a bust or close-up: the top 45% of it, a whole figure: the top 20%;
      // the middle 60% across). Words on it move together, as one group, to the side of the frame with more room, shrunk
      // to fit (not under 60%); words placed by an edit or the scene thumbnail are reported instead (step 2).
      {
        const faces = cutouts.flatMap(({ asset, media }, i) => {
          if (media.text || !isCharacter(asset) || isLimbDescription(asset.description)) return [];
          const layer = shotLayers.get(`s${scene.index}-${shot.order}-c${i + 1}`);
          if (!layer) return [];
          const e = halfExtents(layer.base, media, canvas);
          const top = Math.max(-1, layer.base.y - e.hh);
          const bottom = Math.min(1, layer.base.y + e.hh);
          const close = bottom >= 0.95 && bottom - top >= 1.2;
          return [
            {
              left: layer.base.x - e.hw * FACE_ACROSS,
              right: layer.base.x + e.hw * FACE_ACROSS,
              top,
              bottom: top + (bottom - top) * (close ? FACE_DOWN_CLOSE : FACE_DOWN_WHOLE),
            },
          ];
        });
        const sized = [...shotTexts.entries()].flatMap(([key, t]) => {
          if (t.base.rotation) return [];
          const scale = t.base.scale || 1;
          const lines = t.clip.text.split(String.fromCharCode(10));
          const hh = lines.length * t.clip.style.size * 1.1 * scale * 0.5;
          const width = Math.max(...lines.map((line) => textWidth(line) * faceWidthOf(t.clip.style.font)));
          const hw = Math.min(t.clip.maxWidth, (width * t.clip.style.size * canvas.height) / canvas.width) * scale;
          return [{ key, t, hw, hh }];
        });
        const onFace = sized.filter(({ t, hw, hh }) =>
          faces.some((f) => t.base.x + hw > f.left && t.base.x - hw < f.right && t.base.y + hh > f.top && t.base.y - hh < f.bottom),
        );
        if (faces.length && onFace.length) {
          const assetOf = (key: string) => (/^c(\d+)$/.test(key) ? cutouts[Number(key.slice(1)) - 1]?.asset : undefined);
          const locked = onFace.filter(({ key }) => {
            const a = assetOf(key);
            return a ? pinnedLayer(scene.index, shot.order, a) : false;
          });
          const words = onFace.map(({ t }) => `"${t.clip.text.replace(/\s+/g, " ").slice(0, 30)}"`).join(", ");
          if (locked.length) {
            diag({
              ruleId: "TXT_ON_FACE",
              severity: "warning",
              sceneIndex: scene.index,
              shotOrder: shot.order,
              message: `Chữ ${words} nằm đè lên mặt người, mà chỗ của chữ đã được ghim (theo ảnh cảnh mẫu/lần sửa): vẽ lại ảnh cảnh mẫu với chữ ở phía trống, hoặc đặt lại khung chữ.`,
              owner: "scene-prompt",
            });
          } else {
            const groupLeft = Math.min(...onFace.map(({ t, hw }) => t.base.x - hw));
            const groupRight = Math.max(...onFace.map(({ t, hw }) => t.base.x + hw));
            const faceLeft = Math.min(...faces.map((f) => f.left)) - FACE_GAP;
            const faceRight = Math.max(...faces.map((f) => f.right)) + FACE_GAP;
            const rooms = [
              { from: -SAFE_X, to: faceLeft },
              { from: faceRight, to: SAFE_X },
            ].filter((r) => r.to > r.from);
            const room = rooms.sort((a, b) => b.to - b.from - (a.to - a.from))[0];
            const width = groupRight - groupLeft;
            const k = room ? Math.min(1, (room.to - room.from) / Math.max(0.01, width)) : 0;
            if (!room || k < FACE_MIN_SHRINK) {
              diag({
                ruleId: "TXT_ON_FACE",
                severity: "warning",
                sceneIndex: scene.index,
                shotOrder: shot.order,
                message: `Chữ ${words} nằm đè lên mặt người và hai bên không đủ chỗ: lên shot lại (người nhỏ hơn hoặc chữ ở shot khác).`,
                owner: "scene-prompt",
              });
            } else {
              const centre = (groupLeft + groupRight) / 2;
              const target = (room.from + room.to) / 2;
              for (const { t } of onFace) {
                t.base = { ...t.base, x: target + (t.base.x - centre) * k, scale: (t.base.scale || 1) * k };
                const moved = animateLayer(knots, t.base, t.from, t.to, t.intro);
                t.clip.transform = moved.transform;
                if (moved.keyframes) t.clip.keyframes = moved.keyframes;
                else delete t.clip.keyframes;
              }
              fixedHere("TXT_OFF_FACE", `Chữ không đè lên mặt người: ${words} sang phía trống${k < 1 ? ` (thu ×${k.toFixed(2)})` : ""}`);
            }
          }
        }
      }
      // RULE (V4 28/11/2026, user: "item bị dính nhau" — the locked page and the medical page laid over each other above the
      // monitor): two illustrations of one shot never overlap — pushed apart sideways until a small gap shows (never off the
      // frame). Things set in the place, people, hands, feelings by a head and words are left where they are.
      {
        const pics = cutouts.flatMap(({ asset, media }, i) => {
          const layer = shotLayers.get(`s${scene.index}-${shot.order}-c${i + 1}`);
          const tag = tagOf(asset);
          if (!layer || media.text || isCharacter(asset) || isLimbDescription(asset.description)) return [];
          if (tag?.role === "expressive" || tag?.bubble || tag?.onFace || isSetPieceText(asset.placement ?? "")) return [];
          // Laid where the shot's scene thumbnail shows it: overlapping there is meant (a cross over its paper).
          if (pinnedLayer(scene.index, shot.order, asset)) return [];
          // RULE (V4 s21/1, 28/11/2026, user: "edit lỗi gây lệch"): a mark placed ON another picture (a red cross over the
          // paper, a circle round a detail, an arrow at one picture) overlaps it on purpose — pushing the two apart moved
          // the three crosses beside their objects and the stars onto the camera. Such a mark, and what it is on, stay.
          if (tag?.relational || isMarkDescription(asset.description)) return [];
          const e = halfExtents(layer.base, media, canvas);
          return [{ asset, layer, hw: e.hw, hh: e.hh }];
        });
        // …and the picture a mark lies on stays with it (moving the paper would leave its cross on the empty paper card).
        const marks = cutouts.flatMap(({ asset, media }, i) => {
          const layer = shotLayers.get(`s${scene.index}-${shot.order}-c${i + 1}`);
          if (!layer || media.text || !(tagOf(asset)?.relational || isMarkDescription(asset.description))) return [];
          const e = halfExtents(layer.base, media, canvas);
          return [{ x: layer.base.x, y: layer.base.y, hw: e.hw, hh: e.hh }];
        });
        const marked = (p: (typeof pics)[number]) =>
          marks.some(
            (m) =>
              Math.abs(m.x - p.layer.base.x) < p.hw + m.hw * 0.5 && Math.abs(m.y - p.layer.base.y) < p.hh + m.hh * 0.5,
          );
        for (let k = pics.length - 1; k >= 0; k--) if (marked(pics[k]!)) pics.splice(k, 1);
        const moved: string[] = [];
        for (let a = 0; a < pics.length; a++)
          for (let b = a + 1; b < pics.length; b++) {
            const p = pics[a]!;
            const q = pics[b]!;
            const ox = p.hw + q.hw - Math.abs(p.layer.base.x - q.layer.base.x);
            const oy = p.hh + q.hh - Math.abs(p.layer.base.y - q.layer.base.y);
            if (ox <= 0 || oy <= 0) continue;
            const smaller = Math.min(p.hw * p.hh, q.hw * q.hh) * 4;
            if ((ox * oy) / smaller < ITEMS_OVERLAP_SHARE) continue;
            const [left, right] = p.layer.base.x <= q.layer.base.x ? [p, q] : [q, p];
            const push = ox / 2 + ITEMS_GAP / 2;
            const shiftX = (it: typeof p, dx: number) => {
              const x = Math.max(-SAFE_X + it.hw, Math.min(SAFE_X - it.hw, it.layer.base.x + dx));
              const base = { ...it.layer.base, x };
              it.layer.base = base;
              for (const { clip, from, to, first } of it.layer.clips) {
                const done = animateLayer(knots, base, from, to, first && !it.layer.capcutIntro ? it.layer.intro : undefined);
                clip.transform = done.transform;
                if (done.keyframes) clip.keyframes = done.keyframes;
                else delete clip.keyframes;
              }
            };
            shiftX(left, -push);
            shiftX(right, push);
            moved.push(`${left.asset.description.slice(0, 24)} ↔ ${right.asset.description.slice(0, 24)}`);
          }
        if (moved.length) fixedHere("LAY_ITEMS_APART", `Tách hai hình minh hoạ đang dính nhau: ${moved.join("; ")}`);
      }
      // RULE (V37 review 02:24, 28/11/2026: the subtitles lay over the lower part of the dating profile on the phone): a
      // picture the viewer has to READ (a phone screen, a form, a notice) never reaches into the subtitle band — it moves up
      // until its bottom clears the band, and shrinks about its top when it is too tall to fit. A hand holding it from the
      // frame's bottom can't move up: reported for the review to lay out again.
      {
        const fixed: string[] = [];
        for (const [i, { asset, media }] of cutouts.entries()) {
          if (media.text || isCharacter(asset) || !tagOf(asset)?.readable) continue;
          const layer = shotLayers.get(`s${scene.index}-${shot.order}-c${i + 1}`);
          if (!layer) continue;
          const e = halfExtents(layer.base, media, canvas);
          const bottom = (layer.base.y + e.hh + 1) / 2;
          // (`SUBTITLE_BAND_TOP` is in −1…1 units like every base: 0.64 there is 82% of the frame — read as a share
          // here first, pictures were pushed above 63% of the frame.)
          const limit = (SUBTITLE_BAND_TOP + 1) / 2 - 0.01;
          if (bottom <= limit + 0.005) continue;
          // (Only its bottom edge in the band — a phone's chin, the wrist holding it — is no fault: the review of V39 found
          // the words clear in 4 of the 8 shots reported; READABLE_OVERLAP_SHARE of its height or more is.)
          if (bottom - limit < READABLE_OVERLAP_SHARE * e.hh) continue;
          // (Giai đoạn 4: a locked layer is never moved by the resolve pass. Placed by an edit: the edit put it there — the
          // review lays it out again. Placed from the scene thumbnail: the thumbnail drew it low — the picture step draws it
          // again higher.)
          if (pinnedLayer(scene.index, shot.order, asset)) {
            const byEdit = boxByEdit.has(`${scene.index}/${shot.order}/${asset.id}`);
            diag({
              ruleId: "TXT_SUBTITLE_OVER_READABLE",
              severity: "warning",
              sceneIndex: scene.index,
              shotOrder: shot.order,
              layerIds: [layer.clips[0]?.clip.id ?? ""],
              message: byEdit
                ? `Lệnh sửa đặt vật cần đọc xuống dải phụ đề (đáy ở ${Math.round(bottom * 100)}% khung): ${asset.description.slice(0, 50)} — sửa lại khung của lệnh sửa.`
                : `Ảnh cảnh mẫu đặt vật cần đọc xuống dải phụ đề (đáy ở ${Math.round(bottom * 100)}% khung): ${asset.description.slice(0, 50)} — vẽ lại ảnh cảnh mẫu với vật này cao hơn.`,
              owner: byEdit ? "builder" : "asset",
            });
            continue;
          }
          if (isLimbDescription(asset.description) || media.cutBottom) {
            diag({
              ruleId: "TXT_SUBTITLE_OVER_READABLE",
              severity: "warning",
              sceneIndex: scene.index,
              shotOrder: shot.order,
              layerIds: [layer.clips[0]?.clip.id ?? ""],
              message: `Phụ đề đè lên vật cần đọc (đáy ở ${Math.round(bottom * 100)}% khung, dải phụ đề từ ${Math.round(((SUBTITLE_BAND_TOP + 1) / 2) * 100)}%): ${asset.description.slice(0, 50)} — đặt lại khung cho vật lên trên dải phụ đề.`,
              owner: "builder",
            });
            continue;
          }
          // (`e.hh` is half the height in −1…1 units, which is the whole height as a share of the frame.)
          const top = (layer.base.y - e.hh + 1) / 2;
          const k = Math.min(1, (limit - 0.04) / Math.max(0.01, e.hh));
          const height = e.hh * k;
          const newTop = Math.max(0.04, Math.min(top, limit - height));
          const y = (newTop + height / 2) * 2 - 1;
          const base = { ...layer.base, scale: Math.round(layer.base.scale * k * 10000) / 10000, y };
          layer.base = base;
          for (const { clip, from, to, first } of layer.clips) {
            const moved = animateLayer(knots, base, from, to, first && !layer.capcutIntro ? layer.intro : undefined);
            clip.transform = moved.transform;
            if (moved.keyframes) clip.keyframes = moved.keyframes;
            else delete clip.keyframes;
          }
          fixed.push(`${asset.description.slice(0, 40)}${k < 0.99 ? ` (thu ×${k.toFixed(2)})` : ""}`);
        }
        if (fixed.length) fixedHere("TXT_SUBTITLE_OVER_READABLE", `Đưa vật cần đọc lên trên dải phụ đề: ${fixed.join("; ")}`);
      }
      // RULE (V4 27/11/2026, user: "chữ quá to, chữ cần bé hơn item minh họa" — "HẸN HÒ", "HÔN NHÂN", "CÔNG SỞ" as big as
      // their heart, ring and briefcase, "HÔN NHÂN" over the ring; "KINH TẾ" twice the coin's width): a label beside or
      // under a picture is the picture's caption — narrower than it (or LABEL_MIN_WIDTH), at most LABEL_HEIGHT_SHARE of its
      // height, never below LABEL_MIN_HH, and never over it.
      {
        const items = cutouts.flatMap(({ asset, media }, i) => {
          const layer = shotLayers.get(`s${scene.index}-${shot.order}-c${i + 1}`);
          // (Not an inline mark — ⚠ ✓ beside a line — nor a bubble or a feeling round a head: those sit by their words.)
          const role = tagOf(asset)?.role ?? "";
          if (!layer || media.text || isCharacter(asset) || isLimbDescription(asset.description)) return [];
          if (role === "expressive" || role === "connector" || tagOf(asset)?.bubble) return [];
          const e = halfExtents(layer.base, media, canvas);
          return [{ asset, x: layer.base.x, y: layer.base.y, hw: e.hw, hh: e.hh }];
        });
        const extentOf = (t: { clip: TextClip; base: ClipTransform }) => {
          const scale = t.base.scale || 1;
          const lines = t.clip.text.split(String.fromCharCode(10));
          const width = Math.max(...lines.map((line) => textWidth(line) * faceWidthOf(t.clip.style.font)));
          return {
            hw: Math.min(t.clip.maxWidth, (width * t.clip.style.size * canvas.height) / canvas.width) * scale,
            hh: lines.length * t.clip.style.size * 1.1 * scale,
          };
        };
        const resized: string[] = [];
        // Each label goes with ONE picture and each picture has one label: pairs are made best first — a picture just
        // above the label before one beside it, nearer before farther (V4 s14/2 test: "HÔN NHÂN" was matched to the heart
        // over it, not to the ring it was under, and the two labels piled up).
        const pairs: { key: string; item: (typeof items)[number]; score: number }[] = [];
        for (const [key, t] of shotTexts) {
          if (t.base.rotation) continue; // a tilted heading badge
          // (A title — a chapter's, a shot's heading — is not a picture's caption, even right under a picture.)
          const k = /^c(\d+)$/.exec(key);
          const owner = k ? cutouts[Number(k[1]) - 1]?.asset : undefined;
          if (!owner || isTitle(owner) || scene.narrativeRole === "transition") continue;
          // (The AI that laid the shot out said which picture these words label: that pair, before any guess by distance —
          // giai đoạn 7; the guess matched "HÔN NHÂN" to the heart above it instead of its ring.)
          const said = labelHostOf?.(owner.id);
          const host = said ? items.find((it) => it.asset.id === said) : undefined;
          if (host) {
            pairs.push({ key, item: host, score: -10 });
            continue;
          }
          const e = extentOf(t);
          for (const it of items) {
            // Beside or under it — never above it (that's a title over a picture).
            if (t.base.y < it.y - it.hh) continue;
            // (A mark set right after the words, as tall as they are — ⚠ ✓ — is the words' own, not their picture.)
            if (it.x - it.hw >= t.base.x + e.hw - 0.02 && Math.abs(it.y - t.base.y) < e.hh && it.hh <= e.hh * 1.5) continue;
            if (Math.abs(t.base.x - it.x) > it.hw + e.hw + 0.12 || Math.abs(t.base.y - it.y) > it.hh + e.hh + 0.18) continue;
            const under = t.base.y >= it.y + it.hh * 0.5 && Math.abs(t.base.x - it.x) <= it.hw + e.hw * 0.5;
            pairs.push({ key, item: it, score: Math.hypot(it.x - t.base.x, it.y - t.base.y) - (under ? 0.25 : 0) });
          }
        }
        const placedLabels: { x: number; y: number; hw: number; hh: number }[] = [];
        const pictureOf = new Map<string, (typeof items)[number]>();
        const taken = new Set<(typeof items)[number]>();
        for (const pair of pairs.sort((a, b) => a.score - b.score)) {
          if (pictureOf.has(pair.key) || taken.has(pair.item)) continue;
          pictureOf.set(pair.key, pair.item);
          taken.add(pair.item);
        }
        for (const [key, t] of shotTexts) {
          const near = pictureOf.get(key);
          if (!near) continue;
          const e = extentOf(t);
          // (A list's row — its icon just left of the line, on the same row — keeps the list's own layout.)
          if (near.x + near.hw <= t.base.x - e.hw + 0.04 && Math.abs(near.y - t.base.y) < Math.max(near.hh, e.hh) * 0.6) continue;
          const scale = t.base.scale || 1;
          const fit = Math.min(
            1,
            Math.max(near.hw * 1.1, LABEL_MIN_WIDTH) / e.hw,
            (near.hh * 2 * LABEL_HEIGHT_SHARE) / e.hh,
          );
          const next = Math.max(fit, LABEL_MIN_HH / e.hh);
          let base = t.base;
          if (next < 0.97) base = { ...base, scale: scale * next };
          const h = { hw: e.hw * (base.scale / scale), hh: e.hh * (base.scale / scale) };
          // Centred right under its picture (above it when there's no room before the subtitles), the same way for every
          // label of the shot (V4 s14/3 test, 27/11/2026, user: "chữ bị lệch so với item" — "SỨC KHỎE" beside the
          // stethoscope and lower, "KINH TẾ" off the coin's middle).
          const over = Math.abs(base.x - near.x) < near.hw + h.hw && Math.abs(base.y - near.y) < near.hh + h.hh;
          const below = near.y + near.hh + h.hh + LABEL_GAP;
          const above = near.y - near.hh - h.hh - LABEL_GAP;
          const x = Math.max(-SAFE_X + h.hw, Math.min(SAFE_X - h.hw, near.x));
          // Under it unless that runs into the subtitles or onto another picture or label; then above; else under, as low
          // as the subtitles allow (V4 s14/2 test: "HÔN NHÂN" pushed above the ring onto the heart's label).
          const clear = (y: number) =>
            items.every((it) => it === near || Math.abs(it.x - x) >= it.hw + h.hw || Math.abs(it.y - y) >= it.hh + h.hh) &&
            placedLabels.every((o) => Math.abs(o.x - x) >= o.hw + h.hw + 0.01 || Math.abs(o.y - y) >= o.hh + h.hh + 0.01);
          const lowest = LABEL_MAX_BOTTOM * 2 - 1 - h.hh;
          const y =
            below <= lowest && clear(below)
              ? below
              : above - h.hh >= -1 + 0.06 && clear(above)
                ? above
                : Math.min(below, lowest);
          placedLabels.push({ x, y, hw: h.hw, hh: h.hh });
          if (Math.abs(base.x - x) > 0.01 || Math.abs(base.y - y) > 0.01) base = { ...base, x, y };
          if (base === t.base) continue;
          t.base = base;
          const moved = animateLayer(knots, base, t.from, t.to, t.intro);
          t.clip.transform = moved.transform;
          if (moved.keyframes) t.clip.keyframes = moved.keyframes;
          else delete t.clip.keyframes;
          resized.push(`"${t.clip.text.replace(/\s+/g, " ")}"${over ? " (dời khỏi hình)" : ""}`);
        }
        if (resized.length > 0)
          fixedHere("TXT_LABEL_UNDER_ITEM", `Nhãn nhỏ hơn hình nó đi kèm, không đè lên hình: ${resized.join(", ")}`);
      }
      // Pictures that belong to another follow it: a host moved or grown by a later rule takes its marks and bubbles along
      // (28/11 audit: blushes, crosses and bubbles were left where the host had been). Not one an edit placed.
      if (relations.length) {
        const layerOfAsset = new Map(
          cutouts.flatMap(({ asset, media }, i) => {
            const layer = shotLayers.get(`s${scene.index}-${shot.order}-c${i + 1}`);
            return layer && !media.text ? [[asset.id, { layer, media }] as const] : [];
          }),
        );
        const laidNow = new Map([...layerOfAsset].map(([id, { layer, media }]) => [id, boxNow(layer.base, media)] as const));
        const ownOf = (id: string) => own.find((a) => a.id === id);
        // (Locked = placed by an edit or from the scene thumbnail: it stays where its source put it.)
        const moves = followHosts(relations, placedThen, laidNow, (id) => {
          const asset = ownOf(id);
          return asset ? pinnedLayer(scene.index, shot.order, asset) : true;
        });
        for (const move of moves) {
          const entry = layerOfAsset.get(move.id);
          if (!entry) continue;
          const { layer, media } = entry;
          const before = boxNow(layer.base, media);
          const scale = layer.base.scale * (move.box.height / Math.max(0.001, before.height));
          const base = {
            ...layer.base,
            x: (move.box.left + move.box.width / 2) * 2 - 1,
            y: (move.box.top + move.box.height / 2) * 2 - 1,
            scale: Math.round(scale * 10000) / 10000,
          };
          layer.base = base;
          for (const { clip, from, to, first } of layer.clips) {
            const done = animateLayer(knots, base, from, to, first && !layer.capcutIntro ? layer.intro : undefined);
            clip.transform = done.transform;
            if (done.keyframes) clip.keyframes = done.keyframes;
            else delete clip.keyframes;
          }
        }
        if (moves.length)
          fixedHere(
            "LAY_FOLLOW_HOST",
            `Lớp đi theo hình chủ vừa bị dời/phóng: ${moves
              .map((m) => `${ownOf(m.id)?.description.slice(0, 24) ?? m.id} → ${ownOf(m.host)?.description.slice(0, 24) ?? m.host}`)
              .join("; ")}`,
          );
      }
}
