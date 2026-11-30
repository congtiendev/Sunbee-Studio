import type { AssetCandidate } from "../../../../shared/types.js";
import {
  DEFAULT_PER_PAGE,
  fromStockSource,
  type ResearchSource,
} from "../../../services/research/types.js";

/**
 * Pexels (30/11/2026): free stock photos and videos, free for commercial use without credit (a link to Pexels where the
 * results are shown), no AI-made uploads accepted. A free key (Settings → API keys), 200 requests an hour. Used by the
 * research panel and by the backdrop catalog's upright clips (`scripts/build-backdrop-catalog.ts --pexels`).
 */

export interface PexelsVideo {
  id: number;
  url: string;
  image: string;
  duration: number;
  width: number;
  height: number;
  user?: { name?: string };
  video_files: {
    link: string;
    width: number | null;
    height: number | null;
    quality?: string;
  }[];
}

/** Searches Pexels' videos (`orientation` portrait for upright clips). */
export async function searchPexelsVideos(
  apiKey: string,
  query: string,
  options: {
    orientation?: "portrait" | "landscape";
    perPage?: number;
    page?: number;
  } = {},
): Promise<PexelsVideo[]> {
  const params = new URLSearchParams({
    query,
    per_page: String(options.perPage ?? DEFAULT_PER_PAGE),
    page: String(options.page ?? 1),
    ...(options.orientation ? { orientation: options.orientation } : {}),
  });
  const res = await fetch(`https://api.pexels.com/videos/search?${params}`, {
    headers: { Authorization: apiKey },
  });
  if (!res.ok)
    throw new Error(
      res.status === 401
        ? "Pexels API key không hợp lệ."
        : `Pexels lỗi HTTP ${res.status}.`,
    );
  const body = (await res.json()) as { videos?: PexelsVideo[] };
  return body.videos ?? [];
}

/** The file of a Pexels video nearest a height (upright files only when the video is upright). */
export function pexelsFileNear(video: PexelsVideo, height: number) {
  const files = video.video_files.filter(
    (f) => f.width && f.height && f.link.includes(".mp4"),
  );
  return files.sort(
    (a, b) => Math.abs(a.height! - height) - Math.abs(b.height! - height),
  )[0];
}

/** A small copy of a Pexels picture (their image server resizes on request). */
export const pexelsThumb = (image: string, width = 360) =>
  `${image.split("?")[0]}?auto=compress&cs=tinysrgb&w=${width}`;

export const pexelsSource: ResearchSource = fromStockSource({
  key: "pexels",
  label: "Pexels",
  kind: "stock",
  mediaTypes: ["video"],
  requiresKey: true,
  keyUrl: "https://www.pexels.com/api/",

  async validateKey(apiKey) {
    try {
      await searchPexelsVideos(apiKey, "rain", { perPage: 1 });
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : String(err);
    }
  },

  async search({ query, perPage }, { apiKey }): Promise<AssetCandidate[]> {
    if (!apiKey) throw new Error("Chưa thiết lập Pexels API key.");
    const videos = await searchPexelsVideos(apiKey, query, { perPage });
    return videos.flatMap((v) => {
      const file = pexelsFileNear(v, 1080);
      return file
        ? [
            {
              sourceKey: "pexels",
              externalId: String(v.id),
              mediaType: "video" as const,
              title: v.url.split("/").filter(Boolean).pop() ?? `Pexels ${v.id}`,
              previewUrl: pexelsThumb(v.image),
              url: file.link,
              pageUrl: v.url,
              attribution: `${v.user?.name ?? "Pexels"} / Pexels`,
              width: file.width ?? v.width,
              height: file.height ?? v.height,
              durationSec: v.duration,
            },
          ]
        : [];
    });
  },
});
