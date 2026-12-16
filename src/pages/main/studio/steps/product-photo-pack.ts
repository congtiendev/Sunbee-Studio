import JSZip from "jszip";
import { apiClient } from "@/lib/api-client";
import {
  productPhotoFileName,
  productPhotoPrompt,
  productReferenceFileName,
  type ProductPhotoNeed,
  type VideoProductImage,
} from "@shared/product-images";

/**
 * The prompts of every product photo the scenes ask for, as one text to paste into ChatGPT one by one. Each prompt names
 * the file its picture is saved under (`anh-<n>`): the import reads the number, so the picture goes back to its place.
 */
export function bulkPromptText(
  product: string,
  needs: ProductPhotoNeed[],
  hasReference: boolean,
): string {
  return needs
    .map((need, slot) =>
      [
        `## Ảnh ${slot + 1} — ${need.label.trim()}`,
        `Cảnh dùng ảnh này: ${need.scenes.join(", ")}`,
        `Lưu ảnh tạo ra thành: ${productPhotoFileName(slot)}.png`,
        "",
        productPhotoPrompt(product, need, hasReference),
      ].join("\n"),
    )
    .join("\n\n---\n\n");
}

function guideText(
  product: string,
  needs: ProductPhotoNeed[],
  references: { file: string }[],
): string {
  return [
    `# Ảnh sản phẩm: ${product.trim()}`,
    "",
    `Cần ${needs.length} ảnh sản phẩm PNG nền trong, chỉ có sản phẩm (không tay cầm, không người, không vật khác): nhân vật trong video tự cầm và dùng sản phẩm.`,
    "",
    "## Cách làm",
    references.length > 0
      ? `1. Mở ChatGPT. Kéo thẳng ${references.map((r) => r.file).join(", ")} vào khung chat (ChatGPT chỉ nhìn thấy ảnh gắn trực tiếp, không đọc ảnh nằm trong zip).`
      : "1. Mở ChatGPT.",
    "2. Mỗi ảnh một lượt: dán nội dung của `prompt-anh-<số>.txt` (hoặc mục tương ứng trong `prompts.md`), chờ ChatGPT tạo ảnh.",
    "3. Tải ảnh về và đặt tên đúng số: `anh-1.png`, `anh-2.png`… (đúng tên ghi trong prompt). Cần PNG nền trong; nếu ChatGPT cho nền trắng cũng được, Sunbee sẽ tự xoá nền khi nhập.",
    "4. Gom các ảnh vào một tệp zip, ở bước Thế giới của video bấm **Nhập zip ảnh**: ảnh tự vào đúng ô theo số.",
    "",
    "## Các ảnh cần",
    ...needs.map(
      (need, slot) =>
        `- ${productPhotoFileName(slot)}.png — ${need.label.trim()} (cảnh ${need.scenes.join(", ")})`,
    ),
    "",
  ].join("\n");
}

const extensionOf = (blob: Blob, name: string): string => {
  const fromName = /\.([a-z0-9]{2,4})$/i.exec(name)?.[1]?.toLowerCase();
  if (fromName) return fromName;
  if (blob.type === "image/jpeg") return "jpg";
  if (blob.type === "image/webp") return "webp";
  return "png";
};

/**
 * The zip the user takes to ChatGPT: the guide, every prompt (all in `prompts.md`, and one `prompt-anh-<n>.txt` each) and
 * the reference photos, attached to the chat by hand (`tham-chieu-<n>`). Downloaded as `prompt-anh-san-pham.zip`.
 */
export async function downloadPromptPack(
  product: string,
  needs: ProductPhotoNeed[],
  references: VideoProductImage[],
): Promise<void> {
  const zip = new JSZip();
  const files: { file: string }[] = [];
  for (const [i, reference] of references.entries()) {
    const response = await fetch(
      apiClient.videos.productImages.fileUrl(reference.fileId),
    );
    if (!response.ok)
      throw new Error(`Không tải được ảnh tham chiếu ${reference.name}.`);
    const blob = await response.blob();
    const file = `${productReferenceFileName(i)}.${extensionOf(blob, reference.name)}`;
    zip.file(file, blob);
    files.push({ file });
  }
  const hasReference = references.length > 0;
  zip.file("huong-dan.md", guideText(product, needs, files));
  zip.file("prompts.md", bulkPromptText(product, needs, hasReference));
  needs.forEach((need, slot) =>
    zip.file(
      `prompt-${productPhotoFileName(slot)}.txt`,
      productPhotoPrompt(product, need, hasReference),
    ),
  );
  const blob = await zip.generateAsync({ type: "blob" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "prompt-anh-san-pham.zip";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
