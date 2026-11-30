import type { AssetCandidate } from "../../../../shared/types.js";
import {
  DEFAULT_PER_PAGE,
  fromStockSource,
  type ResearchSource,
} from "../../../services/research/types.js";

/**
 * Pixabay videos (30/11/2026): free for commercial use without credit, but not to hand out on their own (only inside a
 * bigger work, as a backdrop is). AI-made uploads are allowed there and marked (`isAiGenerated`): they are always left
 * out. A free key (Settings → API keys), 100 requests a minute. Used by the research panel and by the backdrop catalog
 * (`scripts/build-backdrop-catalog.ts --pixabay`, upright clips only: the API has no orientation filter).
 */

interface PixabayFile {
  url: string;
  width: number;
  height: number;
  size: number;
  thumbnail: string;
}

export interface PixabayVideo {
  id: number;
  pageURL: string;
  tags: string;
  duration: number;
  user?: string;
  isAiGenerated?: boolean;
  isLowQuality?: boolean;
  videos: Partial<Record<"large" | "medium" | "small" | "tiny", PixabayFile>>;
}

/** Searches Pixabay's filmed videos (never animations), AI-made and low-quality ones left out. */
export async function searchPixabayVideos(
  apiKey: string,
  query: string,
  options: { perPage?: number; page?: number } = {},
): Promise<{ total: number; videos: PixabayVideo[] }> {
  const params = new URLSearchParams({
    key: apiKey,
    q: query,
    video_type: "film",
    safesearch: "true",
    per_page: String(Math.max(3, options.perPage ?? DEFAULT_PER_PAGE)),
    page: String(options.page ?? 1),
  });
  const res = await fetch(`https://pixabay.com/api/videos/?${params}`);
  if (!res.ok)
    throw new Error(
      res.status === 400 || res.status === 401
        ? "Pixabay API key không hợp lệ."
        : `Pixabay lỗi HTTP ${res.status}.`,
    );
  const body = (await res.json()) as {
    totalHits?: number;
    hits?: PixabayVideo[];
  };
  return {
    total: body.totalHits ?? 0,
    videos: (body.hits ?? []).filter(
      (v) =>
        !v.isAiGenerated &&
        !v.isLowQuality &&
        !/\bai\b|generated/i.test(v.tags),
    ),
  };
}

export const pixabaySource: ResearchSource = fromStockSource({
  key: "pixabay",
  label: "Pixabay",
  kind: "stock",
  mediaTypes: ["video"],
  requiresKey: true,
  keyUrl: "https://pixabay.com/api/docs/",

  async validateKey(apiKey) {
    try {
      await searchPixabayVideos(apiKey, "rain", { perPage: 3 });
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : String(err);
    }
  },

  async search({ query, perPage }, { apiKey }): Promise<AssetCandidate[]> {
    if (!apiKey) throw new Error("Chưa thiết lập Pixabay API key.");
    const { videos } = await searchPixabayVideos(apiKey, query, { perPage });
    return videos.flatMap((v) => {
      const file = v.videos.medium ?? v.videos.large ?? v.videos.small;
      return file
        ? [
            {
              sourceKey: "pixabay",
              externalId: String(v.id),
              mediaType: "video" as const,
              title: v.tags.split(",")[0]?.trim() || `Pixabay ${v.id}`,
              previewUrl: file.thumbnail,
              url: file.url,
              pageUrl: v.pageURL,
              attribution: `${v.user ?? "Pixabay"} / Pixabay`,
              width: file.width,
              height: file.height,
              durationSec: v.duration,
              description: v.tags,
            },
          ]
        : [];
    });
  },
});
