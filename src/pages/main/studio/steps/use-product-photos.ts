import { useEffect, useState } from "react";
import { apiClient } from "@/lib/api-client";
import JSZip from "jszip";
import {
  MAX_PRODUCT_IMAGES,
  MAX_PRODUCT_REFERENCES,
  matchPhotoFiles,
  photosBySlot,
  type ProductPhotosState,
  type VideoProductImage,
} from "@shared/product-images";

export const errorMessage = (err: unknown) =>
  err instanceof Error ? err.message : String(err);

export const IMAGE_FILE = /\.(png|jpe?g|webp|gif|bmp|avif)$/i;

/** The pictures in the chosen files: images as they are, zips opened (folders ignored, names sorted so "2" comes before "10"). */
async function unpackImages(
  files: File[],
): Promise<{ name: string; file: File }[]> {
  const found: { name: string; file: File }[] = [];
  for (const file of files) {
    if (/\.zip$/i.test(file.name) || file.type.includes("zip")) {
      const zip = await JSZip.loadAsync(file);
      for (const entry of Object.values(zip.files)) {
        const name = entry.name.split("/").pop() ?? entry.name;
        if (entry.dir || name.startsWith(".") || !IMAGE_FILE.test(name))
          continue;
        const blob = await entry.async("blob");
        found.push({
          name,
          file: new File([blob], name, { type: blob.type || "image/png" }),
        });
      }
    } else if (file.type.startsWith("image/") || IMAGE_FILE.test(file.name)) {
      found.push({ name: file.name, file });
    }
  }
  return found.sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true }),
  );
}

/** A sales video's product photos: loaded once, added, cut out and removed one by one. */
export function useProductPhotos(videoId: string) {
  const [state, setState] = useState<ProductPhotosState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState("");

  useEffect(() => {
    let active = true;
    apiClient.videos.productImages
      .list(videoId)
      .then((next) => {
        if (!active) return;
        setState(next);
        setError("");
      })
      .catch((err: unknown) => active && setError(errorMessage(err)));
    return () => {
      active = false;
    };
  }, [videoId]);

  const withImages = (
    change: (images: VideoProductImage[]) => VideoProductImage[],
  ) =>
    setState((prev) =>
      prev ? { ...prev, images: change(prev.images) } : prev,
    );
  const withReferences = (
    change: (images: VideoProductImage[]) => VideoProductImage[],
  ) =>
    setState((prev) =>
      prev ? { ...prev, references: change(prev.references) } : prev,
    );

  /**
   * Takes the background out of photos just added (a product photo is laid in the film as a cutout: nothing around it,
   * nothing holding it). One that cannot be cut stays as added (it can be cut by hand). Gives how many could not be cut.
   */
  const cutAll = async (added: VideoProductImage[]): Promise<number> => {
    let failed = 0;
    for (const image of added) {
      try {
        const next = await apiClient.videos.productImages.removeBackground(
          videoId,
          image.id,
        );
        withImages((images) =>
          images.map((i) => (i.id === image.id ? next : i)),
        );
      } catch {
        failed++;
      }
    }
    return failed;
  };

  /** Runs one action, marking what is busy (a photo's id, "add", "plan"); an error shows above the photos. */
  const run = async (key: string, action: () => Promise<void>) => {
    setBusy(key);
    setError("");
    setNote("");
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return {
    state,
    error,
    note,
    busy,
    fail: setError,
    add: (files: File[], slot?: number) =>
      run("add", async () => {
        const added: VideoProductImage[] = [];
        for (const file of files) {
          const image = await apiClient.videos.productImages.add(
            videoId,
            file,
            slot,
          );
          added.push(image);
          withImages((images) => [...images, image]);
        }
        if ((await cutAll(added)) > 0)
          throw new Error(
            "Không xoá được nền của một số ảnh: bấm Xoá nền ở ảnh đó.",
          );
      }),
    /** The user's own photos of the product (any background, even a hand): attached to the ChatGPT prompts, filling no place. */
    addReference: (files: File[]) =>
      run("reference", async () => {
        const room = MAX_PRODUCT_REFERENCES - (state?.references.length ?? 0);
        for (const file of files.slice(0, Math.max(0, room))) {
          const image = await apiClient.videos.productImages.add(
            videoId,
            file,
            undefined,
            true,
          );
          withReferences((list) => [...list, image]);
        }
        if (files.length > room)
          setNote(
            `Chỉ giữ tối đa ${MAX_PRODUCT_REFERENCES} ảnh tham chiếu: bỏ ${files.length - room} ảnh.`,
          );
      }),
    /** Files (images, or zips of them) laid by name into the plan's places; what the names don't place fills the empty places in name order. */
    importFiles: (files: File[]) =>
      run("add", async () => {
        const needs = state?.plan?.photos ?? [];
        const images = state?.images ?? [];
        const found = await unpackImages(files);
        if (found.length === 0)
          throw new Error("Không thấy ảnh nào trong tệp đã chọn.");
        const taken = photosBySlot(images, needs.length).map((p) => p !== null);
        const slotOf = matchPhotoFiles(
          found.map((f) => f.name),
          needs,
          taken,
        );
        slotOf.forEach((slot) => {
          if (slot !== null) taken[slot] = true;
        });
        let room = MAX_PRODUCT_IMAGES - images.length;
        let byName = 0;
        let inOrder = 0;
        let skipped = 0;
        const added: VideoProductImage[] = [];
        for (const [i, file] of found.entries()) {
          if (room <= 0) {
            skipped++;
            continue;
          }
          let slot = slotOf[i] ?? undefined;
          if (slot === undefined) {
            const free = taken.indexOf(false);
            if (free >= 0) {
              slot = free;
              taken[free] = true;
            }
          }
          const image = await apiClient.videos.productImages.add(
            videoId,
            file.file,
            slot,
          );
          room--;
          if (slotOf[i] === null) inOrder++;
          else byName++;
          added.push(image);
          withImages((list) => [...list, image]);
        }
        const notCut = await cutAll(added);
        setNote(
          `Đã nhập ${byName + inOrder} ảnh: ${byName} khớp theo tên` +
            (inOrder > 0
              ? `, ${inOrder} xếp vào ô trống theo thứ tự tên`
              : "") +
            (skipped > 0
              ? `; bỏ ${skipped} ảnh vì đã đủ ${MAX_PRODUCT_IMAGES} ảnh`
              : "") +
            ". Nền đã được xoá" +
            (notCut > 0
              ? `, trừ ${notCut} ảnh chưa xoá được (bấm Xoá nền ở ảnh đó).`
              : "."),
        );
      }),
    remove: (image: VideoProductImage) =>
      run(image.id, async () => {
        await apiClient.videos.productImages.remove(videoId, image.id);
        const keep = (images: VideoProductImage[]) =>
          images.filter((i) => i.id !== image.id);
        if (image.reference) withReferences(keep);
        else withImages(keep);
      }),
    cutOut: (image: VideoProductImage) =>
      run(image.id, async () => {
        const next = await apiClient.videos.productImages.removeBackground(
          videoId,
          image.id,
        );
        withImages((images) =>
          images.map((i) => (i.id === image.id ? next : i)),
        );
      }),
    restore: (image: VideoProductImage) =>
      run(image.id, async () => {
        const next = await apiClient.videos.productImages.restoreBackground(
          videoId,
          image.id,
        );
        withImages((images) =>
          images.map((i) => (i.id === image.id ? next : i)),
        );
      }),
    plan: () =>
      run("plan", async () => {
        setState(await apiClient.videos.productImages.plan(videoId));
      }),
  };
}

export type Photos = ReturnType<typeof useProductPhotos>;
