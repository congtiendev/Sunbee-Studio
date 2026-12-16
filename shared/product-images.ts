import type { VideoGenre } from "./video-format.js";

/**
 * A product photo of a sales video: added in step 2 before the step can make anything, then laid into the picture
 * wherever the product shows (the photo is the product's look, never redrawn by the AI).
 */
export interface VideoProductImage {
  id: string;
  videoId: string;
  /** The stored file (`GET /api/files/:id`): the photo as added, or with its background taken out. */
  fileId: string;
  name: string;
  /** The place of `ProductPhotoPlan.photos` this photo fills; null = not given one (it fills the first empty place). */
  slot: number | null;
  /** True once the background was taken out; the photo as added is kept to put back. */
  cutout: boolean;
  /** The user's own photo of the product, attached to the ChatGPT prompts: it fills no place and is never laid in a shot. */
  reference: boolean;
  createdAt: string;
}

/** One photo the scenes ask for: a distinct view of the product and the scenes that show it. */
export interface ProductPhotoNeed {
  label: string;
  scenes: number[];
  reason: string;
}

/** The photos a video's scenes ask for, decided by the AI from the analyzed scenes (`scriptKey` says which words it read). */
export interface ProductPhotoPlan {
  scriptKey: string;
  photos: ProductPhotoNeed[];
}

/** What step 2 shows of a video's product photos. */
export interface ProductPhotosState {
  /** The genre needs product photos before step 2 makes anything. */
  required: boolean;
  images: VideoProductImage[];
  /** The user's reference photos (`MAX_PRODUCT_REFERENCES` at most), attached to the prompts. */
  references: VideoProductImage[];
  /** The photos the scenes ask for; null until the AI has read them. */
  plan: ProductPhotoPlan | null;
  /** The video has an analyzed script the plan can be made from. */
  analyzed: boolean;
  /** The plan was made from scenes that have changed since. */
  stale: boolean;
  /** The product as the script describes it (name and look), for the prompt of a photo to draw; the video's name when the script names none. */
  product: string;
}

/** The most photos a video keeps (and the most its scenes may ask for). */
export const MAX_PRODUCT_IMAGES = 8;
/** The most reference photos a video keeps (they are not among `MAX_PRODUCT_IMAGES`). */
export const MAX_PRODUCT_REFERENCES = 4;
/** The biggest product photo accepted. */
export const MAX_PRODUCT_IMAGE_BYTES = 15 * 1024 * 1024;

/** Only a sales video needs product photos. */
export function needsProductImages(
  genre: VideoGenre | null | undefined,
): boolean {
  return genre === "sales";
}

/** Which photo fills which place of the plan: the place's index → the photo; photos without a place take the first empty ones. */
export function photosBySlot(
  images: VideoProductImage[],
  places: number,
): (VideoProductImage | null)[] {
  const slots: (VideoProductImage | null)[] = Array.from(
    { length: places },
    () => null,
  );
  const rest: VideoProductImage[] = [];
  for (const image of images) {
    if (image.slot !== null && image.slot < places && !slots[image.slot])
      slots[image.slot] = image;
    else rest.push(image);
  }
  for (const image of rest) {
    const free = slots.indexOf(null);
    if (free >= 0) slots[free] = image;
  }
  return slots;
}

/** A file or place name as comparable words: lower case, no accents, letters and digits only. */
const wordsOf = (text: string): string[] =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/\.[a-z0-9]{2,4}$/i, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

/**
 * Where each imported file goes, by its name. In order of trust: a number ("1", "anh-2", "slot_3" = place 1-based; "canh-7"
 * = the place whose scenes include scene 7), then the words of the place's label (at least half of the file's words found
 * in it, or the reverse). The result is one entry per file: the place index, or null when the name says nothing — the
 * caller then lays those in the empty places in name order. `taken[i]`: place i already holds a photo (never matched).
 */
export function matchPhotoFiles(
  names: string[],
  needs: ProductPhotoNeed[],
  taken: boolean[],
): (number | null)[] {
  const used = [...taken];
  const labels = needs.map((n) => new Set(wordsOf(n.label)));
  return names.map((name) => {
    const words = wordsOf(name);
    const pick = (i: number | undefined): number | null => {
      if (i === undefined || i < 0 || i >= needs.length || used[i]) return null;
      used[i] = true;
      return i;
    };
    const joined = words.join(" ");
    const scene = /^(?:canh|scene)\s*(\d+)\b/.exec(joined)?.[1];
    if (scene) {
      const hit = needs.findIndex(
        (n, i) => !used[i] && n.scenes.includes(Number(scene)),
      );
      const got = pick(hit < 0 ? undefined : hit);
      if (got !== null) return got;
    }
    const number = /^(?:[a-z]+\s+)*(\d+)$/.exec(joined)?.[1];
    if (number) {
      const got = pick(Number(number) - 1);
      if (got !== null) return got;
    }
    let best = -1;
    let bestScore = 0;
    labels.forEach((label, i) => {
      if (used[i] || words.length === 0) return;
      const shared = words.filter((w) => label.has(w)).length;
      const score = Math.max(shared / words.length, shared / label.size);
      if (shared >= 2 && score >= 0.5 && score > bestScore) {
        best = i;
        bestScore = score;
      }
    });
    return pick(best < 0 ? undefined : best);
  });
}

/** What step 2 may not do yet: null when the photos are enough (any sales video needs one; once the scenes were read, one for each place they ask). */
export function productImagesProblem(
  images: VideoProductImage[],
  plan: ProductPhotoPlan | null,
): string | null {
  if (plan) {
    const missing = photosBySlot(images, plan.photos.length).filter(
      (p) => p === null,
    ).length;
    return missing > 0
      ? `Kịch bản cần ${plan.photos.length} ảnh sản phẩm, còn thiếu ${missing}: thêm đủ ảnh ở bước này để sang bước tiếp theo.`
      : null;
  }
  return images.length > 0
    ? null
    : "Video bán hàng cần ảnh sản phẩm: thêm ít nhất một ảnh ở bước này để sang bước tiếp theo.";
}

/**
 * The prompt to paste into ChatGPT for a product photo the user doesn't have: the product ALONE (nothing holding, wearing
 * or touching it — the code-drawn characters hold and use it in the film), a real-looking studio shot, as a PNG with a
 * transparent background (or, when ChatGPT cannot, a plain white one so the app can cut it out). `hasReference`: the
 * user's own photo of the product is attached, so ChatGPT keeps the very same product (its hand, table and background
 * are not copied).
 */
export function productPhotoPrompt(
  product: string,
  need: ProductPhotoNeed,
  hasReference: boolean,
): string {
  return [
    "Tạo MỘT ảnh sản phẩm như ảnh chụp thật trong studio (kiểu ảnh đăng sàn thương mại điện tử), tỉ lệ vuông 1:1, độ phân giải cao.",
    `Sản phẩm: ${product.trim()}`,
    `Góc nhìn cần chụp: ${need.label.trim()}.`,
    "Yêu cầu: chỉ có SẢN PHẨM, đứng một mình giữa khung hình, chiếm khoảng 80% khung, thấy rõ trọn phần cần nhìn. Xuất PNG NỀN TRONG SUỐT (xoá sạch nền); nếu không làm được nền trong suốt thì dùng nền trắng tinh đồng nhất để xoá nền sau đó. Không bóng đổ, không phản chiếu, không mặt bàn, không vật nào chạm hay đỡ sản phẩm. Ánh sáng mềm, đều; màu sắc thật.",
    "Không có người, không bàn tay hay ngón tay cầm, giữ, đổ hay đỡ sản phẩm, không phụ kiện hay vật khác trong khung, không thêm chữ hay logo ngoài những gì có sẵn trên sản phẩm. Nhân vật trong video sẽ tự cầm và dùng sản phẩm, nên ảnh này chỉ cần chính sản phẩm.",
    ...(hasReference
      ? [
          "Giữ đúng hình dáng, màu sắc và chi tiết của sản phẩm như trong ảnh tham chiếu đính kèm. Chỉ lấy sản phẩm: bỏ bàn tay, nền và mọi vật xung quanh trong ảnh tham chiếu.",
        ]
      : []),
  ].join("\n");
}

/** The file name a generated photo is saved under for place `slot`: `matchPhotoFiles` reads the number, so the import puts it back in its place. */
export const productPhotoFileName = (slot: number): string => `anh-${slot + 1}`;

/** The reference photos' file names in the prompt pack (`tham-chieu-1`, …; the extension is the photo's own). */
export const productReferenceFileName = (index: number): string =>
  `tham-chieu-${index + 1}`;
