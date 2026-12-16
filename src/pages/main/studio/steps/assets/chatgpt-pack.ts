import { frameRatioForAi } from "@shared/frame-ratio";
import {
  isSpriteSheetText,
  relockPrompt,
  withoutSpriteHeader,
} from "@shared/prompt-lock";
import { describeShotForAi } from "@shared/shots";
import type {
  FrameRatio,
  ImageLayer,
  SceneShot,
  StyleTemplate,
} from "@shared/types";
import JSZip from "jszip";

/**
 * The "pack for ChatGPT": everything needed to generate a scene range's
 * images by hand in ChatGPT, one image per turn — instructions, the chosen
 * graphics skill (text + reference images), character/object reference
 * photos and the prompt list. The user unzips it and drags the files into
 * the chat (ChatGPT only *sees* images attached directly, not ones inside a
 * zip). The text is the content handed to ChatGPT, so it stays in Vietnamese
 * like the prompts themselves.
 */

export interface PackGroup {
  key: string;
  description: string;
  sceneContext: string;
  scenes: number[];
  /** AI-written prompt; without one the description + scene context are used. */
  prompt?: string;
  /** Roster characters/objects named in this request. */
  characters: string[];
  /** Their fixed looks as the roster gives them NOW: the prompt's locked head is made again with them. */
  looks?: { name: string; look: string }[];
  /** A whole frame of the scene, or the subject alone as a transparent PNG; unknown until a prompt is written. */
  layer?: ImageLayer;
  /** Camera angle / position / perspective in its scene. */
  placement?: string;
  /** The shot it's for, in its first scene. */
  shot?: SceneShot;
  shotTotal?: number;
  /** The recurring sets it shows (`RequiredAsset.sets`): drawn identical to each set's reference picture. */
  sets?: string[];
  /** For a cutout/sprite: the code of the background of its shot — it is drawn to fit that picture. */
  backdropKey?: string;
  /** The SCENE THUMBNAIL of a shot (`shared/shot-thumbnail.ts`): one whole picture of it, drawn first, a reference only. */
  thumbnail?: boolean;
  /** A picture of a shot that has a thumbnail: its code — the picture is drawn to match it. */
  thumbnailKey?: string;
  /** A FACE SHEET (puppet style, `shared/puppet.ts`): the code of the body picture it is drawn from. */
  faceOfKey?: string;
  /**
   * What that thumbnail, once picked, shows of this picture, measured ("Đo từ ảnh cảnh mẫu: cắt ngang hông; đầu cao ~22%
   * khung; …" — `asset.readThumbnail`): a mandatory line of its entry.
   */
  orderSheet?: string;
}

export interface PackInput {
  range: { from: number; to: number };
  /** The video's frame — every whole-frame image uses it. */
  frameRatio: FrameRatio;
  groups: PackGroup[];
  skill?: Pick<
    StyleTemplate,
    "name" | "description" | "graphicsStyle" | "instructions" | "skillMd"
  >;
  /** The skill's reference illustrations (data URLs). */
  styleImages: string[];
  /** Reference photos of roster characters/objects (data URLs). */
  characterImages: { name: string; dataUrl: string }[];
  /** The reference picture of a set this pack draws again, made in an earlier scene (outside the range). */
  setImages?: { name: string; dataUrl: string }[];
  /** Thumbnails made before this pack (their shot's pictures are in it, they are not): attached as `anh-mau-<code>`. */
  thumbnailImages?: { key: string; dataUrl: string }[];
  /** Body pictures made before this pack (their face sheet is in it, they are not): attached as `anh-than-<code>`. */
  bodyImages?: { key: string; dataUrl: string }[];
  /** Hand-edited replacement for the generated `huong-dan.md` text, if the user customized it. */
  instructionsOverride?: string;
  /** The skill's style paragraph the prompts open with (`styleAnchorOf`): lets a saved prompt's head be made again. */
  styleAnchor?: string;
}

interface PackFile {
  file: string;
  dataUrl: string;
}

function mimeOf(dataUrl: string): string {
  return /^data:([^;,]+)/.exec(dataUrl)?.[1] ?? "image/png";
}

function extensionOf(mime: string): string {
  if (mime === "image/jpeg") return "jpg";
  if (mime === "image/webp") return "webp";
  if (mime === "image/gif") return "gif";
  return "png";
}

/** "Ông Ba Đực" → "ong-ba-duc" — file names ChatGPT and every OS handle. */
function slug(text: string): string {
  return (
    text
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[đĐ]/g, "d")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "anh"
  );
}

const INSTRUCTIONS_FILE = "huong-dan.md";
/** Named after the skill, so it's obvious in the zip (and in ChatGPT) which skill was packed. */
export const skillFileName = (skill: NonNullable<PackInput["skill"]>) =>
  `skill-${slug(skill.name)}.md`;
export const promptsFileName = (range: PackInput["range"]) =>
  `prompts-canh-${range.from}-${range.to}.md`;
/** The scenes the pack's pictures are made in (each picture's first scene), in order. */
export function packScenes(input: Pick<PackInput, "groups">): number[] {
  return [...new Set(input.groups.map((g) => Math.min(...g.scenes)))].sort((a, b) => a - b);
}
/**
 * The pack holds pictures of only some scenes of its range (a pack of the pictures to make again: 5 pictures of scenes
 * 1, 3, 5 in a range of 1–100). The codes still count within the whole range — import reads "canh-<from>-<to>" from the
 * names to match them — so the range stays in the names, and the scenes really in it are said beside it (user
 * 24/11/2026: "sao lại là cảnh 1-100" for a pack of 5 pictures).
 */
function partialScenes(input: Pick<PackInput, "groups" | "range">): number[] | null {
  const scenes = packScenes(input);
  const whole = input.range.to - input.range.from + 1;
  return scenes.length > 0 && scenes.length < whole ? scenes : null;
}
const scenesLabel = (scenes: number[]) =>
  scenes.length <= 8 ? scenes.join(", ") : `${scenes[0]}–${scenes.at(-1)}`;
/** "canh-1-3-5-tao-lai-5-anh_ma-1-11" for a pack of some scenes, else "canh-1-11" (`packRangeOf` reads either). */
function rangeSlug(input: PackInput): string {
  const some = partialScenes(input);
  const codes = `${input.range.from}-${input.range.to}`;
  return some ? `canh-${some.join("-")}-tao-lai-${packImageCount(input)}-anh_ma-${codes}` : `canh-${codes}`;
}
export const packFileName = (input: PackInput) =>
  `chatgpt-${input.skill ? `${slug(input.skill.name)}-` : ""}${rangeSlug(input)}.zip`;
/** What the user is to name ChatGPT's zip: with the range the codes count in, so the import matches them. */
const returnZipName = (input: PackInput) => `anh-${rangeSlug(input)}.zip`;
/** "cảnh 1–100", or for a pack of some scenes "5 ảnh của cảnh 1, 3, 5 (mã ảnh đánh theo cảnh 1–100)". */
function rangeTitle(input: PackInput): string {
  const some = partialScenes(input);
  return some
    ? `${packImageCount(input)} ảnh của cảnh ${scenesLabel(some)} (mã ảnh đánh theo cảnh ${input.range.from}–${input.range.to})`
    : `cảnh ${input.range.from}–${input.range.to}`;
}

function plan(input: PackInput) {
  const styleFiles: PackFile[] = input.styleImages.map((dataUrl, i) => ({
    file: `mau-phong-cach-${i + 1}.${extensionOf(mimeOf(dataUrl))}`,
    dataUrl,
  }));
  const used = new Set<string>();
  const characterFiles = input.characterImages.map(({ name, dataUrl }) => {
    let base = `nhan-vat-${slug(name)}`;
    for (let n = 2; used.has(base); n++) base = `nhan-vat-${slug(name)}-${n}`;
    used.add(base);
    return { name, file: `${base}.${extensionOf(mimeOf(dataUrl))}`, dataUrl };
  });
  const setFiles = (input.setImages ?? []).map(({ name, dataUrl }) => {
    let base = `bo-${slug(name)}`;
    for (let n = 2; used.has(base); n++) base = `bo-${slug(name)}-${n}`;
    used.add(base);
    return { name, file: `${base}.${extensionOf(mimeOf(dataUrl))}`, dataUrl };
  });
  const thumbnailFiles = (input.thumbnailImages ?? []).map(({ key, dataUrl }) => ({
    key,
    file: `anh-mau-${slug(key)}.${extensionOf(mimeOf(dataUrl))}`,
    dataUrl,
  }));
  const bodyFiles = (input.bodyImages ?? []).map(({ key, dataUrl }) => ({
    key,
    file: `anh-than-${slug(key)}.${extensionOf(mimeOf(dataUrl))}`,
    dataUrl,
  }));
  return { styleFiles, characterFiles, setFiles, thumbnailFiles, bodyFiles };
}

/**
 * Which picture of a set is its reference: one that SHOWS the set — a whole frame, not a close-up and not a blurred
 * backdrop (the first picture of a place is often the blurred background behind a phone, and the wide shot made
 * after it must not copy that). Falls back to any whole frame, then to the first picture.
 */
export function isEstablishing(picture: {
  layer?: ImageLayer;
  shotSize?: string;
  description: string;
}): boolean {
  return (
    picture.layer === "scene" &&
    picture.shotSize !== "closeUp" &&
    picture.shotSize !== "extremeCloseUp" &&
    !/xoá phông|xóa phông|mờ nhoè|mờ mạnh|bokeh|hậu cảnh mờ/i.test(
      picture.description,
    )
  );
}

/**
 * A set's reference among the pictures that show it: the one the set is the MAIN subject of (listed first in its
 * `sets`) and that shows the set whole (`isEstablishing`); else the main-subject whole frame; else any picture that
 * shows the set whole; else any whole frame; else the first. (A wide room shot with a phone on the table lists the
 * room first, so it never becomes the reference of the phone's app.)
 */
export function pickSetReference<T>(
  members: T[],
  info: (member: T) => {
    layer?: ImageLayer;
    shotSize?: string;
    description: string;
    primary: boolean;
  },
): T {
  const rank = (member: T) => {
    const i = info(member);
    const shows = isEstablishing(i);
    if (i.primary && shows) return 0;
    if (i.primary && i.layer === "scene") return 1;
    if (shows) return 2;
    if (i.layer === "scene") return 3;
    return 4;
  };
  return members.reduce(
    (best, member) => (rank(member) < rank(best) ? member : best),
    members[0]!,
  );
}

/**
 * For each picture, the reference of every set it shows: the set's reference picture in this pack (a later one in
 * the making order — pictures made before it are free), or the set's picture from an earlier scene attached as
 * `bo-*` (every picture of the set copies it). Icons are drawn last, so never a reference.
 */
function setReferencesOf(
  input: PackInput,
): Map<PackGroup, { set: string; ref: string }[]> {
  const { setFiles } = plan(input);
  const fileOf = new Map(setFiles.map((f) => [f.name, f.file]));
  const groups = input.groups.filter((g) => !isIcon(g));
  const refs = new Map<PackGroup, { set: string; ref: string }[]>();
  const add = (group: PackGroup, entry: { set: string; ref: string }) =>
    refs.set(group, [...(refs.get(group) ?? []), entry]);
  for (const set of new Set(groups.flatMap((g) => g.sets ?? []))) {
    const members = groups.filter((g) => g.sets?.includes(set));
    const file = fileOf.get(set);
    if (file) {
      for (const group of members) add(group, { set, ref: `ảnh \`${file}\`` });
      continue;
    }
    const reference = pickSetReference(members, (g) => ({
      layer: g.layer,
      shotSize: g.shot?.shotSize,
      description: g.description,
      primary: g.sets?.[0] === set,
    }));
    const at = members.indexOf(reference);
    members.forEach((group, i) => {
      if (i > at) add(group, { set, ref: `**${reference.key}**` });
    });
  }
  return refs;
}

function styleMarkdown(skill: NonNullable<PackInput["skill"]>): string {
  const sections = [
    `# Skill phong cách đồ hoạ: ${skill.name}`,
    skill.description?.trim(),
    skill.graphicsStyle?.trim() &&
      `## Quy tắc phong cách\n\n${skill.graphicsStyle.trim()}`,
    skill.instructions?.trim() &&
      `## Ghi chú thêm\n\n${skill.instructions.trim()}`,
    skill.skillMd?.trim() &&
      skill.skillMd.trim() !== skill.graphicsStyle?.trim() &&
      `## Tài liệu skill\n\n${skill.skillMd.trim()}`,
  ];
  return `${sections.filter(Boolean).join("\n\n")}\n`;
}

export function instructionsMarkdown(input: PackInput): string {
  return input.instructionsOverride?.trim()
    ? input.instructionsOverride
    : generatedInstructionsMarkdown(input);
}

/** The computed instructions text, ignoring any hand-edited override — what "reset to default" restores. */
export function generatedInstructionsMarkdown(input: PackInput): string {
  const { styleFiles, characterFiles, setFiles, thumbnailFiles, bodyFiles } = plan(input);
  const hasFaces = input.groups.some((g) => g.faceOfKey);
  const promptsFile = promptsFileName(input.range);
  const hasThumbnails = input.groups.some((g) => g.thumbnail || g.thumbnailKey);
  const attachments = [
    `- \`${promptsFile}\` — danh sách ảnh cần tạo.`,
    input.skill
      ? `- \`${skillFileName(input.skill)}\` — skill phong cách đồ hoạ “${input.skill.name}”, BẮT BUỘC áp dụng cho mọi ảnh.`
      : "- Phong cách đồ hoạ: theo skill/Project đã đính kèm trong cuộc trò chuyện này.",
    styleFiles.length > 0 &&
      "- `mau-phong-cach-*` — ảnh mẫu của phong cách: CHỈ học nét vẽ, màu sắc, chất liệu, tỉ lệ đầu–thân. Người trong ảnh mẫu KHÔNG phải nhân vật của video: TUYỆT ĐỐI không lấy áo, kính, tóc, màu da hay khuôn mặt của họ cho bất kỳ nhân vật nào, không chép lại bối cảnh trong ảnh mẫu. Ảnh mẫu nào là SPRITE SHEET (lưới nhiều tư thế liên tiếp) thì đó cũng là mẫu BỐ CỤC: mọi mục “sprite sheet” làm đúng như vậy — cùng số cột/hàng, cùng kích thước ô và khoảng cách, nhân vật cùng cỡ và cùng vị trí trong mỗi ô, nền trong suốt.",
    characterFiles.length > 0 &&
      "- `nhan-vat-*` — ngoại hình cố định của nhân vật/vật phẩm (ảnh đã duyệt của chính video này): vẽ ĐÚNG áo, kính, tóc, màu như ảnh mỗi khi họ xuất hiện — kể cả cổ tay áo khi chỉ thấy bàn tay của họ.",
    setFiles.length > 0 &&
      "- `bo-*` — ảnh gốc của một nơi chốn/bộ đồ vật đã vẽ ở cảnh trước: ảnh nào ghi “Tham chiếu bắt buộc” tới file này thì vẽ đúng bộ trong đó.",
    thumbnailFiles.length > 0 &&
      "- `anh-mau-*` — ẢNH CẢNH MẪU đã vẽ từ trước của một shot: ảnh nào ghi “Vẽ theo ảnh cảnh mẫu” tới file này thì vẽ đúng như trong đó.",
    bodyFiles.length > 0 &&
      "- `anh-than-*` — ẢNH THÂN đã vẽ từ trước của một nhân vật: tấm mặt rời ghi “Vẽ theo ảnh thân” tới file này thì lấy đúng đầu và mặt trong đó.",
  ];
  return `# Hướng dẫn tạo ảnh — ${rangeTitle(input)}

Hãy tạo ảnh minh hoạ cho một video theo danh sách trong \`${promptsFile}\` — ${packImageCount(input)} ảnh, chia theo CẢNH và trong mỗi cảnh theo từng SHOT (như kế hoạch quay phim). Mỗi ảnh có một MÃ riêng (p1, p2…).

## Tài liệu kèm theo

${attachments.filter(Boolean).join("\n")}

## Cách làm

0. **XEM HẾT ẢNH THAM CHIẾU TRƯỚC KHI VẼ** (bắt buộc, chỉ làm một lần ở lượt đầu): mở và nhìn TỪNG ảnh đính kèm (\`mau-phong-cach-*\`, \`nhan-vat-*\`, \`bo-*\`, \`anh-mau-*\` — mọi ảnh trong cuộc trò chuyện), rồi trả lời trước, CHƯA vẽ gì: mỗi ảnh một dòng gồm tên file và 1 câu tả điều nhìn thấy trong ảnh (nét vẽ và màu; với nhân vật: áo, tóc, kính; với nơi chốn: đồ đạc chính). Không mở được ảnh nào thì nói rõ tên ảnh đó và DỪNG, không vẽ khi chưa xem được. Từ đó, trước MỖI ảnh, ghi một dòng “Theo: <các file/mã tham chiếu dùng cho ảnh này>” rồi mở lại đúng các ảnh đó trước khi vẽ — mọi ảnh có nhân vật dùng ảnh \`nhan-vat-*\` của họ, mọi ảnh dùng ảnh \`mau-phong-cach-*\`, ảnh ghi “Vẽ theo ảnh cảnh mẫu pK” hay “Tham chiếu bắt buộc” thì dùng đúng ảnh đó.
1. Làm lần lượt TỪNG CẢNH theo thứ tự trong danh sách. Mỗi lượt tạo ĐỦ tất cả ảnh của MỘT cảnh, theo thứ tự mã trong cảnh đó.
2. Ghi MÃ ngay trước mỗi ảnh (ví dụ: **p1**) để tôi biết ảnh nào là ảnh nào.
3. Ảnh ghi “dùng lại” đã được tạo ở cảnh trước — KHÔNG tạo lại.
4. Mỗi ảnh có “Loại ảnh”:
   - **Khung hình hoàn chỉnh** — vẽ cả cảnh phủ kín khung **${frameRatioForAi(input.frameRatio)}**, đúng tỉ lệ này. Mô tả nói có nhân vật hay đồ vật trong khung (ảnh “vẽ sẵn”) thì vẽ ĐỦ họ và hành động đang diễn ra; mô tả nói nền để ghép (không người, chừa chỗ) thì CHỈ vẽ nền đó.
   - **PNG nền trong suốt, mô tả có chữ “sprite sheet”** — MỘT ảnh lưới các khung tư thế liên tiếp của cùng chủ thể theo quy tắc SPRITE SHEET trong skill, theo ĐÚNG số khung và lưới ghi trong mô tả của ảnh đó (vd. “8 khung (4×2)”, “12 khung (4×3)”; không ghi thì theo sprite sheet mẫu nếu có, mặc định 12 khung 4×3), nền trong suốt thật, các ô đều nhau.
     Mỗi sprite sheet chỉ chứa CHỦ THỂ chuyển động (nhân vật/đồ vật), KHÔNG vẽ bối cảnh trong từng khung; khung cuối của nhịp trước và khung đầu của nhịp sau (“Nhịp 1/2”, “Nhịp 2/2”) phải cùng tư thế, cùng cỡ.
   - **LƯỚI ICON** — MỘT ảnh PNG nền trong suốt gồm nhiều icon và vật nhỏ (mô tả bắt đầu bằng “Icon” hay “Item:”, của nhiều cảnh), đúng số cột × hàng ghi trong danh sách, ô BẰNG NHAU, mỗi icon đứng giữa ô của nó và cách mép ô rõ ràng (không chạm, không tràn sang ô khác), các icon theo ĐÚNG thứ tự ô đã liệt kê, cùng cỡ và cùng phong cách. Các lưới nằm ở CUỐI danh sách và làm thành một lượt riêng sau khi xong các cảnh; mỗi lưới là MỘT ảnh — TUYỆT ĐỐI không vẽ icon nào thành ảnh riêng, kể cả khi đang làm cảnh có icon đó.
${hasFaces ? `   - **TẤM MẶT RỜI** — MỘT ảnh lưới 3 cột × 2 hàng (6 ô bằng nhau, không đánh số, không kẻ viền), nền TRẮNG phẳng, vẽ SAU ảnh thân của nó và nhìn đúng ảnh thân đó: cả 6 ô là CÙNG một đầu và vai, cùng góc, cùng cỡ, cùng chỗ trong ô, chép y hệt tóc, kính, tai, mũi, khuôn mặt, áo, nét; CHỈ miệng (và mắt ở ô 6) khác. Đây KHÔNG phải sprite sheet: đầu không nghiêng, không nhích giữa các ô. Ô nói (2–5) miệng nhỏ, mềm, KHÔNG hở răng.
` : ""}   - **PNG nền trong suốt** — CHỈ vẽ riêng chủ thể (vật phẩm/nhân vật), không bối cảnh, nền TRONG SUỐT THẬT (PNG có kênh alpha, không vẽ giả ô bàn cờ, không nền trắng), chủ thể chiếm gần trọn ảnh, chỉ chừa viền rất mỏng quanh chủ thể (không cắt mất phần nào của chủ thể, không để khoảng trống thừa) — để ghép vào khung hình và làm chuyển động khi dựng.
5. Mỗi ảnh vẽ đúng CỠ CẢNH và GÓC MÁY của shot chứa nó (ghi ở tiêu đề shot): shot cận thì vẽ cận, shot từ trên xuống thì vẽ từ trên xuống, shot qua vai thì vẽ qua vai nhân vật… Các ảnh trong cùng một shot phải KHỚP nhau để ghép được: cùng góc máy, cùng ánh sáng, cùng tỉ lệ kích thước giữa chủ thể và nền. Làm ĐÚNG mục “Vị trí & góc trong cảnh” của từng ảnh: PNG chủ thể vẽ theo đúng phối cảnh của chỗ nó được đặt (vd. điện thoại nằm trên chăn nhìn chéo từ trên xuống thì vẽ nghiêng, thu ngắn theo phối cảnh — không vẽ thẳng mặt dẹt), nhân vật đúng tư thế với chỗ đứng/ngồi, đúng hướng quay, kèm bóng đổ mềm ngay chỗ tiếp xúc; ảnh nền chừa trống đúng những chỗ sẽ ghép.
6. Hành động phải HỢP LÝ như người thật: tư thế, hướng nhìn, cách cầm/dùng đồ vật đúng đời thực — vd. đang xem điện thoại thì màn hình quay về phía nhân vật (người xem thấy mặt lưng máy), nhìn camera nói chuyện thì điện thoại hạ xuống/cầm hờ, không chĩa màn hình vào ống kính, trừ khi yêu cầu ghi rõ là chìa màn hình cho người xem. Mọi khung của một sprite sheet giữ cùng cách cầm và cùng tay cầm. Nếu yêu cầu có chỗ vô lý thì vẽ theo cách hợp lý.
7. Mọi ảnh phải ĐÚNG LOGIC ĐỜI THẬT — trước khi vẽ, tự hỏi với từng thứ trong ảnh: “ngoài đời nó có trông, nằm, hoạt động như thế này không?”:
   - Đồ vật giữ đúng hình dạng, tỉ lệ, cấu tạo và chiều sử dụng thật. KHÔNG xoay, kéo dãn hay bóp méo đồ vật để lấp khung — muốn vừa khung thì đổi khoảng cách, cách cắt khung hoặc góc máy; chủ thể được phép tràn ra mép khung khi quay cận.
   - Chữ, giao diện, mặt số, nhãn mác, biển hiệu hiển thị đúng chiều thiết kế của đồ vật (vd. màn hình điện thoại hiển thị theo chiều dọc của máy, chữ chạy theo cạnh ngắn — không có giao diện xoay ngang theo cạnh dài, kể cả khi khung ảnh là khung ngang). Đồ vật nằm nghiêng thì chữ/giao diện nghiêng theo nó.
   - Vật lý hợp lý: vật nằm/tựa trên bề mặt chứ không lơ lửng (trừ khi yêu cầu cho bay/rơi), mặt nước phẳng ngang, bóng đổ khớp hướng sáng, kích thước tương quan hợp lý, phối cảnh thống nhất.
   - Cơ thể đúng: đủ tay, ngón, khớp gập đúng chiều; trang phục, đồ vật đúng thời đại và bối cảnh.
   - Cùng một đồ vật/nhân vật xuất hiện ở nhiều ảnh phải vẽ Y HỆT nhau — lấy ảnh đã vẽ trước đó làm mẫu (kiểu dáng, màu, chi tiết nhận diện) và giữ đúng kích thước thật so với xung quanh. Ảnh cận chỉ là máy quay lại gần: nền xung quanh phóng to theo (nếp vải, vân gỗ to ra), đồ vật không được to lên thành vật khác (vd. điện thoại không được thành máy tính bảng).
   - Ảnh nền ghi “không có đồ vật” / “chừa trống cho…” thì TUYỆT ĐỐI không vẽ chủ thể sẽ ghép lên sau, dù prompt có nhắc tới nó.
   - Đồ vật NẰM trên một mặt phẳng (điện thoại trên tủ/bàn/chăn): vẽ NẰM SÁT mặt phẳng đó, trục dài chạy dọc theo mặt phẳng, thu ngắn theo phối cảnh của góc nhìn (nhìn xiên từ trên xuống thì thấy dẹt và ngắn lại, cạnh gần máy to hơn) — KHÔNG dựng đứng, không nghiêng chống lên, không vẽ như đang nhìn thẳng mặt dẹt của nó. Sprite có khung đầu là đồ vật nằm thì các khung đó phải nằm đúng như vậy.
   - Ảnh có dòng “Tham chiếu bắt buộc: pX” (hoặc file \`bo-*\`) là một GÓC KHÁC của cùng nơi chốn/bộ đồ vật đã vẽ: mở lại ảnh đó làm mẫu, giữ Y HỆT đồ vật, số lượng, cách bày, màu, hoa văn và kích thước thật — chỉ đổi vị trí và khoảng cách máy quay, không thiết kế lại.
   - Tay trong ảnh nhìn từ góc người cầm (góc nhìn của nhân vật, qua vai): tay PHẢI đi vào từ mép dưới-phải khung, tay TRÁI từ mép dưới-trái.
   - PNG bàn tay cầm đồ vật (điện thoại, thẻ, giấy): cổ tay/ống tay cắt NGANG ĐÚNG mép dưới của ảnh (không chừa khoảng trống dưới cổ tay), vật cầm nằm trong 3/4 phía trên của ảnh — không vẽ vật kéo dài xuống tới cổ tay.
   - NỀN CỦA PNG CHỦ THỂ: xuất được PNG trong suốt thật thì xuất luôn. Nếu không, vẽ chủ thể trên phông PHẲNG MỘT MÀU xanh lá #00FF00 (chủ thể có màu xanh lá thì dùng tím magenta #FF00FF), phủ kín mọi góc và khoảng giữa các khung, rồi GIAO NGUYÊN ảnh đó — KHÔNG tự tách nền, KHÔNG chạy code xử lý ảnh; app sẽ tách phông khi nhập. Không dùng nền trắng, nền caro hay nền chuyển sắc.
8. Không tự thêm chữ, logo hay watermark nếu yêu cầu không ghi.
9. Giữ thống nhất phong cách và ngoại hình nhân vật giữa mọi ảnh: áo, kính, tóc, phụ kiện của mỗi nhân vật CHỈ theo “Fixed looks” trong prompt và ảnh “nhan-vat-*” (nếu có) — không theo người trong ảnh mẫu phong cách. Trước khi vẽ một nhân vật đã xuất hiện ở ảnh trước, nhìn lại ảnh đó: cùng áo, cùng kính, cùng tóc; bàn tay của nhân vật mặc đúng tay áo của họ. Nét vẽ theo ĐÚNG ảnh mẫu và skill, trước mỗi ảnh nhìn lại ảnh mẫu: không tự thêm bóng bẩy, vệt sáng, phản chiếu, hiệu ứng 3D hay chất liệu nhựa/kim loại nếu ảnh mẫu không có — ảnh ra bóng như đồ chơi nhựa hoặc 3D thì vẽ lại cho phẳng như ảnh mẫu.
${hasThumbnails ? `10. **ẢNH CẢNH MẪU** (mục ghi “Loại ảnh: ẢNH CẢNH MẪU”, đứng đầu shot): vẽ NÓ TRƯỚC mọi ảnh khác của shot — một khung hình hoàn chỉnh ${frameRatioForAi(input.frameRatio)} cho thấy cả shot như người xem sẽ thấy: nền, mọi người và vật ở đúng chỗ, đúng cỡ so với nhau, đúng hướng nhìn, chữ tiêu đề/nhãn ở đúng chỗ, chừa trống 1/3 dưới khung cho phụ đề. Mỗi sprite sheet trong đó chỉ vẽ MỘT tư thế. Màn hình, thẻ, giấy, chữ cần đọc nằm TRỌN phía trên dải phụ đề; bàn tay/cánh tay đi vào từ mép khung với cổ tay/ống tay cắt ĐÚNG mép khung. Ảnh này chỉ để tham chiếu, vẫn giao nó như mọi ảnh (đúng mã). Sau đó mọi ảnh ghi “Vẽ theo ảnh cảnh mẫu pK” thì mở lại ảnh pK và vẽ ĐÚNG nhân vật, hướng quay, tư thế, nét mặt, cách cắt khung (toàn thân/ngang hông/ngang ngực…), cỡ đầu, kiểu dáng, màu và cỡ so với nhau như trong đó (dòng “BẮT BUỘC đúng như ảnh cảnh mẫu” là số đo của chính ảnh đó): nền = vẽ lại đúng cảnh đó nhưng bỏ người và vật tách rời; sprite = đúng nhân vật đó, động tác đi qua tư thế trong ảnh mẫu; PNG chủ thể = đúng vật đó.
11` : "10"}. Làm xong MỘT CẢNH thì dừng lại; khi tôi nhắn “tiếp” thì làm cảnh kế tiếp. Nếu tôi nhắn “duyệt” thì làm LUÔN MỘT LẦN tất cả các cảnh còn lại, không dừng lại hỏi giữa các cảnh nữa.

## Sau khi xong toàn bộ ảnh

Khi đã tạo xong HẾT các ảnh trong danh sách (hết mọi lượt “tiếp”):

1. Đặt tên mỗi file ảnh BẮT ĐẦU bằng đúng MÃ của nó, giữ đuôi ảnh (vd. \`p1.png\`, \`p12.png\`, \`p1-canh-2.png\` đều được, chỉ cần bắt đầu bằng mã). Ảnh LƯỚI ICON đặt đúng tên file ghi trong danh sách — đủ các mã theo thứ tự ô, nối bằng dấu gạch ngang (vd. \`p12-p13-p14.png\`).
2. Tạo MỘT thư mục riêng cho MỖI CẢNH (vd. \`canh-4\`, \`canh-5\`…), rồi xếp đúng các ảnh thuộc cảnh đó vào thư mục của nó.
3. Nén toàn bộ các thư mục cảnh đó thành MỘT file \`.zip\` duy nhất, đặt tên ĐÚNG là \`${returnZipName(input)}\` (giữ nguyên các số trong tên — app dựa vào đó để ghép mã ảnh), rồi đưa file zip đó cho tôi tải xuống.

Tôi sẽ tải file zip này lên để nhập ảnh vào dự án.

Bắt đầu với **${firstSceneLabel(input)}**.
`;
}

/** The scene an image is made in: the first scene of the range that uses it. */
const homeScene = (group: PackGroup) => Math.min(...group.scenes);

function firstSceneLabel(input: PackInput): string {
  const inGrid = new Set(iconGridsOf(input.groups).flat());
  const scenes = input.groups
    .filter((group) => !inGrid.has(group))
    .map(homeScene);
  if (scenes.length === 0 && inGrid.size > 0) return "lưới icon";
  return `Cảnh ${scenes.length ? Math.min(...scenes) : input.range.from}`;
}

const isSpriteSheet = (group: PackGroup) => isSpriteSheetText(group.description);

/** A short description: one small thing ("Ổ khoá vàng nhỏ", "Dấu chấm hỏi vàng to"). */
const MAX_ICON_DESCRIPTION = 60;

/**
 * A small standalone icon or pop-up prop: "Icon …" / "Biểu tượng …", or any
 * short single-thing cutout whose subject isn't one of the video's recurring
 * characters/objects (those keep a full image for their look — merely naming
 * one, "… cạnh Người dẫn", doesn't count). All the pack's icons are drawn in
 * a few grid images instead of one image each — far fewer image turns — and
 * cut back into single icons on import.
 */
const isIcon = (group: PackGroup) => {
  const description = group.description.trim();
  if (group.layer !== "cutout" || /sprite|sticker|lớp riêng/i.test(description))
    return false;
  const lower = description.toLowerCase();
  const subjectIsRecurring = group.characters.some((name) =>
    lower.startsWith(name.toLowerCase()),
  );
  // Marked by the shot planning: a small static item, drawn in a grid with the others (recurring objects too).
  if (/^item\s*:/i.test(description)) return true;
  return (
    /^(icon|biểu tượng)\b/i.test(description) ||
    (!subjectIsRecurring && description.length <= MAX_ICON_DESCRIPTION)
  );
};

/** Icons per grid image (4 × 3). */
const MAX_ICONS_PER_GRID = 12;

/** How a grid of `count` icons is laid out: up to 4 per row, filled left → right, top → bottom. */
export function iconGridOf(count: number): { cols: number; rows: number } {
  const cols = Math.min(4, Math.max(1, count));
  return { cols, rows: Math.ceil(count / cols) };
}

/** A grid image's file name: every code in cell order (what the importer splits by). */
export const iconGridFileName = (codes: string[]) => `${codes.join("-")}.png`;

/**
 * Every icon of the pack, in code order, split into as few grids as fit
 * (≤ 12 each, sizes evened out). Icons don't have to match a scene's
 * background, so they're grouped across scenes. A lone icon stays a normal image.
 */
function iconGridsOf(groups: PackGroup[]): PackGroup[][] {
  const icons = groups.filter(isIcon);
  if (icons.length < 2) return [];
  const count = Math.ceil(icons.length / MAX_ICONS_PER_GRID);
  const size = Math.ceil(icons.length / count);
  const grids: PackGroup[][] = [];
  for (let i = 0; i < icons.length; i += size)
    grids.push(icons.slice(i, i + size));
  return grids;
}

/** How many images ChatGPT actually makes for the pack (an icon grid counts once). */
export function packImageCount(input: Pick<PackInput, "groups">): number {
  const grids = iconGridsOf(input.groups);
  const inGrids = grids.reduce((n, grid) => n + grid.length, 0);
  return input.groups.length - inGrids + grids.length;
}

/**
 * The image list, by scene — ChatGPT makes one whole scene per turn, so the
 * images that have to fit together (a background and what goes on it) are
 * made together. An image several scenes share is listed in its first scene
 * and named as "reused" in the later ones. Codes run in this same order, so
 * "assign in order" on import still matches.
 */
export function promptsMarkdown(input: PackInput): string {
  const { characterFiles } = plan(input);
  const fileOf = new Map(characterFiles.map((c) => [c.name, c.file]));
  const setRefs = setReferencesOf(input);
  // The locked head as it holds now: the roster's current looks, each with its `nhan-vat-*` picture.
  const relocked = (group: PackGroup) =>
    group.prompt &&
    relockPrompt(isSpriteSheet(group) ? group.prompt : withoutSpriteHeader(group.prompt), {
      ...(input.styleAnchor ? { anchor: input.styleAnchor } : {}),
      characters: (group.looks ?? []).map((l) => ({
        ...l,
        ...(fileOf.has(l.name) ? { picture: fileOf.get(l.name)! } : {}),
      })),
    });
  // A thumbnail in this pack is named by its code; one made before by its attached file.
  const { thumbnailFiles } = plan(input);
  const thumbnailRef = (key: string) =>
    input.groups.some((g) => g.thumbnail && g.key === key)
      ? `**${key}**`
      : thumbnailFiles.some((f) => f.key === key)
        ? `ảnh \`${thumbnailFiles.find((f) => f.key === key)!.file}\``
        : null;
  // A face sheet's body picture: named by its code when this pack makes it, else by its attached file.
  const { bodyFiles } = plan(input);
  const bodyRef = (key: string) => {
    const file = bodyFiles.find((f) => f.key === key)?.file;
    return file ? `ảnh \`${file}\`` : `**${key}**`;
  };
  const describe = (group: PackGroup) => {
    const characters = group.characters
      .map((name) =>
        fileOf.has(name) ? `${name} (ảnh \`${fileOf.get(name)}\`)` : name,
      )
      .join(", ");
    const prompt = relocked(group);
    const bullets = [
      group.thumbnail
        ? `- Loại ảnh: ẢNH CẢNH MẪU — khung hình hoàn chỉnh ${frameRatioForAi(input.frameRatio)} của cả shot, vẽ TRƯỚC mọi ảnh khác của shot; chỉ để tham chiếu (mỗi sprite sheet chỉ một tư thế, chừa 1/3 dưới cho phụ đề: màn hình, thẻ, giấy, chữ cần đọc nằm TRỌN phía trên dải đó; mọi bàn tay/cánh tay đi vào từ mép khung, cổ tay/ống tay cắt ĐÚNG mép khung, không lơ lửng)`
        : group.faceOfKey
        ? "- Loại ảnh: TẤM MẶT RỜI — MỘT ảnh lưới 3×2 (6 ô bằng nhau), nền trắng phẳng; không phải sprite sheet"
        : group.layer === "cutout"
        ? isSpriteSheet(group)
          ? "- Loại ảnh: SPRITE SHEET — PNG nền trong suốt, lưới nhiều khung liên tiếp"
          : "- Loại ảnh: PNG nền trong suốt (chỉ chủ thể, để ghép và làm chuyển động)"
        : `- Loại ảnh: Khung hình hoàn chỉnh ${frameRatioForAi(input.frameRatio)}`,
      characters && `- Nhân vật/vật phẩm: ${characters}`,
      `- Mô tả: ${group.description}`,
      group.placement && !group.faceOfKey && `- Vị trí & góc trong cảnh: ${group.placement}`,
      group.faceOfKey &&
        `- Vẽ theo ảnh thân ${bodyRef(group.faceOfKey)} — mở lại và đính kèm ảnh đó vào lượt này: đúng đầu, tóc, kính, áo và góc mặt của nó; 6 ô chỉ khác miệng (ô 6 khác mắt).`,
      group.thumbnailKey && thumbnailRef(group.thumbnailKey) &&
        `- Vẽ theo ảnh cảnh mẫu ${thumbnailRef(group.thumbnailKey)} — mở lại ảnh đó: ${
          group.layer === "cutout"
            ? isSpriteSheet(group)
              ? "đúng nhân vật, hướng quay, kiểu dáng và cỡ như trong ảnh mẫu; động tác đi qua tư thế trong ảnh mẫu"
              : "đúng vật đó trong ảnh mẫu: kiểu dáng, màu, hướng, tỉ lệ"
            : "vẽ lại đúng cảnh của ảnh mẫu (góc máy, bàn ghế, đồ đạc, màu), chỉ bỏ người và các vật được vẽ thành ảnh riêng"
        }.`,
      group.orderSheet &&
        `- BẮT BUỘC đúng như ảnh cảnh mẫu — ${group.orderSheet}. Giữ ĐÚNG cách cắt, cỡ đầu, tư thế, nét mặt và hướng này (không cắt chặt hơn, không đổi tay, không đổi mắt/miệng).`,
      group.backdropKey &&
        `- Ghép lên nền: ${group.backdropKey} — làm SAU khi ${group.backdropKey} đã có ảnh, và đính kèm ảnh ${group.backdropKey} vào lượt này làm mẫu: vẽ chủ thể cùng góc máy, phối cảnh, hướng và màu ánh sáng, nét viền và cỡ so với đồ đạc trong ảnh đó; chỗ chạm của chủ thể nằm đúng đáy ảnh; KHÔNG vẽ lại nền.`,
      ...(setRefs.get(group) ?? []).map(
        ({ set, ref }) =>
          `- Tham chiếu bắt buộc: ${ref} — cùng “${set}”: giữ y hệt đồ vật, cách bày, màu, hoa văn và kích thước thật; chỉ đổi góc và khoảng cách máy quay.`,
      ),
      prompt ? `- Prompt: ${prompt}` : `- Bối cảnh: ${group.sceneContext}`,
    ];
    const alsoIn = group.scenes.filter((scene) => scene !== homeScene(group));
    const heading = `#### ${group.key}${alsoIn.length ? ` (dùng lại ở cảnh ${alsoIn.join(", ")})` : ""}`;
    return `${heading}\n\n${bullets.filter(Boolean).join("\n")}`;
  };

  // Icons of every scene, drawn in a few grids made as their own last turn.
  const grids = iconGridsOf(input.groups);
  const inGrid = new Set(grids.flat());
  const gridOf = new Map(
    grids.flatMap((grid) => grid.map((group) => [group, grid] as const)),
  );
  const gridName = (grid: PackGroup[]) =>
    iconGridFileName(grid.map((group) => group.key));

  const sceneNumbers = [
    ...new Set(input.groups.flatMap((group) => group.scenes)),
  ].sort((a, b) => a - b);
  // A scene with nothing of its own to make (only reused images, or only icons drawn in a grid) is left out, so ChatGPT never stops on an empty turn.
  const sections = sceneNumbers
    .filter((scene) =>
      input.groups.some(
        (group) => homeScene(group) === scene && !inGrid.has(group),
      ),
    )
    .map((scene) => {
      const allMade = input.groups.filter(
        (group) => homeScene(group) === scene,
      );
      const made = allMade.filter((group) => !inGrid.has(group));
      const icons = allMade.filter((group) => inGrid.has(group));
      const reused = input.groups.filter(
        (group) => homeScene(group) !== scene && group.scenes.includes(scene),
      );
      // Images under their shot, shots in screen order; images with no shot last.
      const shotOrders = [
        ...new Set(
          made.map((group) => group.shot?.order ?? Number.MAX_SAFE_INTEGER),
        ),
      ].sort((a, b) => a - b);
      const shotSections = shotOrders.map((order) => {
        const inShot = made.filter(
          (group) => (group.shot?.order ?? Number.MAX_SAFE_INTEGER) === order,
        );
        const shot = inShot[0]?.shot;
        const title = shot
          ? `### ${describeShotForAi(shot, inShot[0]?.shotTotal)}`
          : "### Ảnh khác";
        return [title, ...inShot.map(describe)].join("\n\n");
      });
      const lines = [
        `## Cảnh ${scene} — ${made.length} ảnh cần tạo`,
        ...shotSections,
        icons.length
          ? `Icon của cảnh này nằm trong LƯỚI ICON ở cuối danh sách — KHÔNG vẽ riêng: ${icons.map((group) => `${group.key} (\`${gridName(gridOf.get(group)!)}\`)`).join(", ")}`
          : null,
        reused.length
          ? `Dùng lại (đã tạo ở cảnh trước, không tạo lại): ${reused.map((group) => group.key).join(", ")}`
          : null,
      ];
      return lines.filter(Boolean).join("\n\n");
    });

  const gridSections = grids.map((grid, index) => {
    const { cols, rows } = iconGridOf(grid.length);
    const cells = grid.map((group, i) => {
      const alsoIn = group.scenes.filter((s) => s !== homeScene(group));
      return [
        `  ${i + 1}. **${group.key}** (cảnh ${homeScene(group)}${alsoIn.length ? `, dùng lại ở cảnh ${alsoIn.join(", ")}` : ""}) — ${group.description}${group.thumbnailKey && thumbnailRef(group.thumbnailKey) ? ` (vẽ đúng như vật này trong ảnh cảnh mẫu ${thumbnailRef(group.thumbnailKey)})` : ""}`,
        group.prompt ? `     Prompt: ${relocked(group)}` : null,
      ]
        .filter(Boolean)
        .join("\n");
    });
    return [
      `### Lưới ${index + 1}/${grids.length}: ${grid.map((group) => group.key).join(" · ")} — MỘT ảnh, ${grid.length} icon`,
      `- Loại ảnh: LƯỚI ICON — MỘT PNG nền trong suốt, ${cols} cột × ${rows} hàng ô BẰNG NHAU, mỗi ô một icon đứng giữa ô, cách mép ô rõ ràng, không icon nào chạm hay tràn sang ô khác${cols * rows > grid.length ? "; ô thừa ở cuối để trống" : ""}`,
      `- Đặt tên file: \`${gridName(grid)}\``,
      "- Lưu ý: mỗi prompt bên dưới chỉ tả MỘT icon — “single icon”, “canvas”, “fills the canvas” trong prompt nghĩa là Ô của icon đó trong lưới. Vẫn vẽ TẤT CẢ trong MỘT ảnh duy nhất, cùng cỡ, cùng nét và cùng bảng màu.",
      "- Thứ tự ô (trái → phải, trên → dưới):",
      ...cells,
    ].join("\n");
  });
  if (gridSections.length) {
    sections.push(
      [
        `## Lưới icon — ${grids.length} ảnh (làm sau cùng, mỗi lưới là MỘT ảnh)`,
        ...gridSections,
      ].join("\n\n"),
    );
  }
  return `# Danh sách ảnh — ${rangeTitle(input)}${partialScenes(input) ? "" : ` (${packImageCount(input)} ảnh)`}\n\n${sections.join("\n\n")}\n`;
}

/** The files a pack holds, in the order they're listed to the user. */
export function packFileList(input: PackInput): string[] {
  const { styleFiles, characterFiles, setFiles, thumbnailFiles, bodyFiles } = plan(input);
  return [
    INSTRUCTIONS_FILE,
    promptsFileName(input.range),
    ...(input.skill ? [skillFileName(input.skill)] : []),
    ...styleFiles.map((f) => f.file),
    ...characterFiles.map((f) => f.file),
    ...setFiles.map((f) => f.file),
    ...thumbnailFiles.map((f) => f.file),
    ...bodyFiles.map((f) => f.file),
  ];
}

/**
 * Everything the pack holds that can be plain text — instructions, the
 * skill's methodology, and the prompt list — for pasting straight into a
 * chat. The only things it can't carry are the reference *images*
 * themselves (style samples, character photos): those still need the zip,
 * or already living in a ChatGPT Project this is pasted into.
 */
export function packAsText(input: PackInput): string {
  const parts = [
    instructionsMarkdown(input),
    input.skill && styleMarkdown(input.skill),
    promptsMarkdown(input),
  ];
  return parts.filter(Boolean).join("\n---\n\n");
}

export async function buildPackZip(input: PackInput): Promise<Blob> {
  const { styleFiles, characterFiles, setFiles, thumbnailFiles, bodyFiles } = plan(input);
  const zip = new JSZip();
  zip.file(INSTRUCTIONS_FILE, instructionsMarkdown(input));
  zip.file(promptsFileName(input.range), promptsMarkdown(input));
  if (input.skill)
    zip.file(skillFileName(input.skill), styleMarkdown(input.skill));
  for (const { file, dataUrl } of [
    ...styleFiles,
    ...characterFiles,
    ...setFiles,
    ...thumbnailFiles,
    ...bodyFiles,
  ]) {
    zip.file(file, await (await fetch(dataUrl)).blob());
  }
  return zip.generateAsync({ type: "blob" });
}
