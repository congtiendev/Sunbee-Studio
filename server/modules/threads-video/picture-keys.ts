// The same picture posted again by other readers (29/11/2026: one Shin-chan meme came three times in a video): each
// comment picture gets a small fingerprint (a difference hash: the picture as 9×8 greys, one bit per neighbour pair),
// and two fingerprints a few bits apart are the same picture. Made before the cards are chosen, kept by picture.
import { spawn } from "node:child_process";
import type { ThreadsPost } from "../../../shared/threads-video.js";
import { getFileForUser } from "../../services/storage/files.js";

/** The fingerprint of each picture by its address (`/api/files/<id>`), once per run of the server. */
const keys = new Map<string, bigint>();

/**
 * Bits two fingerprints may differ by and still be the same picture (out of 64): measured 29/11/2026, the same meme
 * cropped a little differently was 13 apart (the same file 2), different pictures 27–29.
 */
const SAME_BITS = 16;

/** Makes the fingerprints of the post's comment pictures not known yet. */
export async function preparePictureKeys(
  userId: string,
  post: ThreadsPost,
): Promise<void> {
  const urls = [
    ...new Set(
      (post.comments ?? []).flatMap((c) => (c.media ?? []).map((m) => m.url)),
    ),
  ].filter((url) => !keys.has(url));
  for (const url of urls) {
    const id = url.match(/^\/api\/files\/([\w-]+)$/)?.[1];
    const file = id ? getFileForUser(userId, false, id) : null;
    if (!file) continue;
    const key = await fingerprint(file.absolutePath);
    if (key !== null) keys.set(url, key);
  }
}

/** Whether two comments show the same picture (any of theirs); false when either has none known. */
export function samePicture(
  a: readonly { url: string }[] | undefined,
  b: readonly { url: string }[] | undefined,
): boolean {
  for (const x of a ?? []) {
    const kx = keys.get(x.url);
    if (kx === undefined) continue;
    for (const y of b ?? []) {
      const ky = keys.get(y.url);
      if (ky !== undefined && bitsApart(kx, ky) <= SAME_BITS) return true;
    }
  }
  return false;
}

function bitsApart(a: bigint, b: bigint): number {
  let x = a ^ b;
  let n = 0;
  while (x) {
    n += Number(x & 1n);
    x >>= 1n;
  }
  return n;
}

/** A picture's difference hash, or null when ffmpeg can't read it. */
function fingerprint(path: string): Promise<bigint | null> {
  return new Promise((resolve) => {
    const child = spawn("ffmpeg", [
      "-v",
      "error",
      "-i",
      path,
      "-frames:v",
      "1",
      "-vf",
      "scale=9:8:flags=area,format=gray",
      "-f",
      "rawvideo",
      "-",
    ]);
    const chunks: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
    child.on("error", () => resolve(null));
    child.on("close", () => {
      const px = Buffer.concat(chunks);
      if (px.length < 72) return resolve(null);
      let key = 0n;
      for (let row = 0; row < 8; row++)
        for (let col = 0; col < 8; col++)
          key =
            (key << 1n) |
            (px[row * 9 + col]! > px[row * 9 + col + 1]! ? 1n : 0n);
      resolve(key);
    });
  });
}
