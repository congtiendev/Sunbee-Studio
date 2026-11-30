import type { LibraryMediaType } from "../../../shared/types.js";
import { getSettings, setSettings } from "../../settings-store.js";
import { saveFile } from "../../services/storage/files.js";
import { createLibraryAsset, findAssetIdBySourcePack } from "./repo.js";

/**
 * Brings a Telegram sticker pack into the media library through Telegram's Bot API (`getStickerSet`, then each file):
 * still stickers (.webp, see-through) as pictures and video stickers (.webm) as clips, each tagged `meme-ghep` (a meme to
 * lay over a video) and with the pack's name. Animated stickers (.tgs, Lottie) are left out: they need a renderer. A
 * sticker already brought in (by its unique id) is not brought in twice.
 */

/** The key the bot token is kept under, among the user's research keys (stored encrypted). */
export const TELEGRAM_BOT_KEY = "telegram-bot";

const API = "https://api.telegram.org";

export interface StickerImportResult {
  pack: string;
  title: string;
  added: number;
  kept: number;
  /** Animated (.tgs) stickers, which are not brought in. */
  skipped: number;
  failed: number;
}

interface TgSticker {
  file_id: string;
  file_unique_id: string;
  is_animated: boolean;
  is_video: boolean;
  emoji?: string;
}

/** The pack's name, from a link (`t.me/addstickers/NAME`) or the name itself. */
export function packNameOf(raw: string): string | null {
  const text = raw.trim();
  const m = text.match(/(?:t\.me|telegram\.me)\/addstickers\/([A-Za-z0-9_]+)/i);
  if (m) return m[1]!;
  return /^[A-Za-z0-9_]{1,64}$/.test(text) ? text : null;
}

async function call<T>(
  token: string,
  method: string,
  params: Record<string, string>,
): Promise<T> {
  const res = await fetch(
    `${API}/bot${token}/${method}?${new URLSearchParams(params)}`,
  );
  const body = (await res.json().catch(() => null)) as {
    ok?: boolean;
    result?: T;
    description?: string;
  } | null;
  if (!body?.ok) {
    const why = body?.description ?? `HTTP ${res.status}`;
    if (res.status === 401)
      throw new Error(
        "Bot token không đúng. Tạo lại token ở @BotFather rồi thử lại.",
      );
    if (/STICKERSET_INVALID/i.test(why))
      throw new Error("Không tìm thấy bộ sticker này. Kiểm tra lại link.");
    throw new Error(`Telegram báo lỗi: ${why}`);
  }
  return body.result as T;
}

export async function importStickerPack(
  userId: string,
  link: string,
  tokenGiven?: string,
): Promise<StickerImportResult> {
  const pack = packNameOf(link);
  if (!pack)
    throw new Error(
      "Đây không phải link bộ sticker (dạng https://t.me/addstickers/TênBộ).",
    );
  const token =
    tokenGiven?.trim() ||
    getSettings(userId).researchApiKeys?.[TELEGRAM_BOT_KEY];
  if (!token)
    throw new Error(
      "Cần bot token Telegram (tạo ở @BotFather) để tải bộ sticker.",
    );

  const set = await call<{
    name: string;
    title: string;
    stickers: TgSticker[];
  }>(token, "getStickerSet", { name: pack });
  // The token works: keep it for next time.
  if (tokenGiven?.trim())
    setSettings(userId, {
      researchApiKeys: { [TELEGRAM_BOT_KEY]: tokenGiven.trim() },
    });

  const result: StickerImportResult = {
    pack: set.name,
    title: set.title,
    added: 0,
    kept: 0,
    skipped: 0,
    failed: 0,
  };
  for (const [i, sticker] of set.stickers.entries()) {
    if (sticker.is_animated) {
      result.skipped++;
      continue;
    }
    const source = `telegram:${sticker.file_unique_id}`;
    if (findAssetIdBySourcePack(userId, source)) {
      result.kept++;
      continue;
    }
    try {
      const file = await call<{ file_path?: string }>(token, "getFile", {
        file_id: sticker.file_id,
      });
      if (!file.file_path) throw new Error("no path");
      const res = await fetch(`${API}/file/bot${token}/${file.file_path}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const bytes = Buffer.from(await res.arrayBuffer());
      const video = sticker.is_video;
      const mime = video ? "video/webm" : "image/webp";
      const mediaType: LibraryMediaType = video ? "video" : "image";
      const stored = await saveFile(
        userId,
        "asset",
        bytes,
        `${set.name}-${i + 1}.${video ? "webm" : "webp"}`,
        mime,
      );
      createLibraryAsset(userId, {
        fileId: stored.id,
        mediaType,
        name: `${set.title} ${i + 1}${sticker.emoji ? ` ${sticker.emoji}` : ""}`,
        tags: ["meme-ghep", "telegram", set.name],
        description: `Sticker Telegram (${set.title})`,
        category: "meme",
        sourcePackId: source,
      });
      result.added++;
    } catch {
      result.failed++;
    }
  }
  return result;
}
