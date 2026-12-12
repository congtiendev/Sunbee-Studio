import { apiClient } from "@/lib/api-client";
import type { DragEvent } from "react";
import { uploadSlotPicture } from "./slot-picture";

/** A library item or a free photo/video dragged from the media panel onto a slot or the phone. */
export type MediaDrag =
  | { kind: "library"; fileId: string }
  | { kind: "photo"; id: string }
  | { kind: "video"; id: string };

const TYPE = "application/x-sunbee-media";

/** Makes a tile draggable as this media. */
export const dragMedia = (payload: MediaDrag) => ({
  draggable: true,
  onDragStart: (e: DragEvent) => {
    e.dataTransfer.setData(TYPE, JSON.stringify(payload));
    e.dataTransfer.effectAllowed = "copy";
  },
});

/** Whether a drag carries media a slot can take (a panel tile or files from the computer). */
export const carriesMedia = (e: DragEvent) =>
  e.dataTransfer.types.includes(TYPE) || e.dataTransfer.types.includes("Files");

/**
 * The library file a drop puts in a slot: a library item as is, a free photo/video downloaded into the library first,
 * a file from the computer uploaded first. Null when the drop holds none.
 */
export async function fileIdOfDrop(data: DataTransfer): Promise<string | null> {
  const raw = data.getData(TYPE);
  if (raw) {
    const media = JSON.parse(raw) as MediaDrag;
    if (media.kind === "library") return media.fileId;
    const asset =
      media.kind === "photo"
        ? await apiClient.capcutTemplates.installPhoto(media.id)
        : await apiClient.threadsVideo.backdrops.install(media.id);
    return asset.fileId;
  }
  const file = data.files[0];
  return file ? (await uploadSlotPicture(file)).fileId : null;
}
