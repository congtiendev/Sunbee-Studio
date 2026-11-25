import type { LibraryAsset } from "../../../shared/types.js";
import type { Caller } from "../../services/skills/skills.js";
import { saveFile } from "../../services/storage/files.js";
import { createLibraryAsset, getLibraryAsset } from "./repo.js";

const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
]);

/**
 * The image a pasted link really points at: Google Images' result links
 * (`/imgres?imgurl=…`) and redirect links (`/url?url=…`) carry it as a query
 * parameter. Anything that isn't http(s) is refused.
 */
export function resolveImageUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error("Link ảnh không hợp lệ.");
  }
  if (/(^|\.)google\.[a-z.]+$/i.test(url.hostname)) {
    const inner =
      url.searchParams.get("imgurl") ??
      url.searchParams.get("url") ??
      url.searchParams.get("q");
    if (inner && /^https?:\/\//i.test(inner)) return resolveImageUrl(inner);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:")
    throw new Error("Chỉ nhận link http(s).");
  return url.href;
}

/** A readable library name for an image link: its file name, else its site. */
export function imageNameFromUrl(url: string): string {
  const { pathname, hostname } = new URL(url);
  const last = pathname.split("/").pop() ?? "";
  let name = last;
  try {
    name = decodeURIComponent(last);
  } catch {
    // keep the raw segment
  }
  return name.trim() || hostname;
}

/** Downloads one web image (checked: really an image, ≤ 20 MB); throws with a reason when it isn't usable. */
export async function downloadWebImage(
  url: string,
): Promise<{ buffer: Buffer; mime: string }> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(20_000),
    redirect: "follow",
    // Many image hosts refuse requests with no User-Agent or a non-image Accept header.
    headers: {
      Accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8",
      "User-Agent": "Mozilla/5.0 (compatible; SunbeeStudio/1.0; image import)",
    },
  });
  if (!res.ok) throw new Error(`Không tải được ảnh (HTTP ${res.status}).`);
  const mime = (res.headers.get("content-type") ?? "")
    .split(";")[0]!
    .trim()
    .toLowerCase();
  if (!IMAGE_MIMES.has(mime)) {
    throw new Error(
      'Link này không trỏ thẳng tới một ảnh — mở ảnh lớn rồi chọn "Sao chép địa chỉ hình ảnh".',
    );
  }
  if (Number(res.headers.get("content-length")) > MAX_IMAGE_BYTES)
    throw new Error("Ảnh lớn hơn 20 MB.");
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length === 0) throw new Error("Ảnh rỗng.");
  if (buffer.length > MAX_IMAGE_BYTES) throw new Error("Ảnh lớn hơn 20 MB.");
  return { buffer, mime };
}

/** Saves a downloaded web image into the caller's image library; returns the new asset. */
export async function saveWebImage(
  caller: Caller,
  image: { buffer: Buffer; mime: string },
  meta: { name: string; tags: string[]; description: string },
): Promise<LibraryAsset> {
  const name = meta.name.slice(0, 120) || "Ảnh từ web";
  const stored = await saveFile(
    caller.id,
    "asset",
    image.buffer,
    name,
    image.mime,
  );
  const id = createLibraryAsset(caller.id, {
    fileId: stored.id,
    mediaType: "image",
    name,
    tags: meta.tags,
    description: meta.description,
  });
  const asset = getLibraryAsset(caller.id, caller.role === "admin", id);
  if (!asset) throw new Error("Không lưu được ảnh vào thư viện.");
  return asset;
}
