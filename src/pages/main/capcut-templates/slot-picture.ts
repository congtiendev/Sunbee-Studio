import { apiClient } from "@/lib/api-client";
import type { LibraryAsset } from "@shared/types";

/** Uploads a picture or video from this computer into the library (tagged as a template slot's picture). */
export function uploadSlotPicture(file: File): Promise<LibraryAsset> {
  if (!file.type.startsWith("image/") && !file.type.startsWith("video/"))
    return Promise.reject(new Error("Chỉ nhận file ảnh hoặc video."));
  return apiClient.assets.library.upload(file, {
    name: file.name.replace(/\.[^.]+$/, ""),
    tags: "anh-o-mau",
  });
}
