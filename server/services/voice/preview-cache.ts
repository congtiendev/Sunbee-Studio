import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { dataDir } from "../../env.js";
import { logger } from "../logger.js";

/**
 * The voice library's listen-again cache (7/12/2026, the user: "cache giọng đi sau nghe thử không phải load lâu"): a line
 * read in a voice is kept on disk by everything it depends on — the voice (`speakerKey`: its sample and mood variants,
 * or the catalog voice), the words and the mood — so hearing it again, after a reload or a restart, costs nothing.
 * Bump `VERSION` when the engine reads the same words differently (`voice-delivery.ts`, the engine adapter): old takes
 * are then made again. The newest `KEEP` takes stay; older ones are removed.
 */
const VERSION = 1;
const KEEP = 400;

const dir = () => join(dataDir(), "cache", "voice-preview", "takes");

export async function cachedPreview(parts: readonly string[], make: () => Promise<Buffer>): Promise<Buffer> {
  const name = createHash("sha1")
    .update([`v${VERSION}`, ...parts].join("\u0000"))
    .digest("hex");
  const file = join(dir(), `${name}.wav`);
  if (existsSync(file)) {
    try {
      return await readFile(file);
    } catch {
      // unreadable: read the line again
    }
  }
  const wav = await make();
  try {
    await mkdir(dir(), { recursive: true });
    // Written beside it, then moved in: a half-written file is never served.
    const part = `${file}.${process.pid}.part`;
    await writeFile(part, wav);
    await rename(part, file);
    void prune();
  } catch (error) {
    logger.warn("voice preview not cached", { error });
  }
  return wav;
}

async function prune(): Promise<void> {
  try {
    const names = (await readdir(dir())).filter((n) => n.endsWith(".wav"));
    if (names.length <= KEEP) return;
    const dated = await Promise.all(
      names.map(async (n) => ({ n, t: (await stat(join(dir(), n))).mtimeMs })),
    );
    dated.sort((a, b) => b.t - a.t);
    await Promise.all(dated.slice(KEEP).map(({ n }) => unlink(join(dir(), n)).catch(() => {})));
  } catch {
    // pruning is best effort
  }
}
