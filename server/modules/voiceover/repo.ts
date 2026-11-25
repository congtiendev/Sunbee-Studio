import { randomUUID } from "node:crypto";
import type { VoiceProfile } from "../../../shared/types.js";
import { getDb } from "../../services/db/client.js";

interface VoiceProfileRow {
  id: string;
  user_id: string;
  name: string;
  engine: "local";
  sample_file_id: string | null;
  created_at: string;
  preset_id: string | null;
  preset_voice_id: string | null;
}

function rowToProfile(row: VoiceProfileRow): VoiceProfile {
  return {
    id: row.id,
    name: row.name,
    engine: row.engine,
    sampleFileId: row.sample_file_id ?? undefined,
    presetVoiceId: row.preset_voice_id ?? undefined,
    createdAt: row.created_at,
    presetId: row.preset_id ?? undefined,
  };
}

export function listVoiceProfiles(userId: string): VoiceProfile[] {
  return (
    getDb()
      .prepare(
        "SELECT * FROM voice_profiles WHERE user_id = ? ORDER BY created_at DESC",
      )
      .all(userId) as VoiceProfileRow[]
  ).map(rowToProfile);
}

export function getVoiceProfile(
  userId: string,
  id: string,
): VoiceProfile | null {
  const row = getDb()
    .prepare("SELECT * FROM voice_profiles WHERE user_id = ? AND id = ?")
    .get(userId, id) as VoiceProfileRow | undefined;
  return row ? rowToProfile(row) : null;
}

/** Whether `presetId` is already installed for this user (install is idempotent). */
export function getVoiceProfileByPreset(
  userId: string,
  presetId: string,
): VoiceProfile | null {
  const row = getDb()
    .prepare("SELECT * FROM voice_profiles WHERE user_id = ? AND preset_id = ?")
    .get(userId, presetId) as VoiceProfileRow | undefined;
  return row ? rowToProfile(row) : null;
}

function insertRow(row: VoiceProfileRow): VoiceProfile {
  getDb()
    .prepare(
      `INSERT INTO voice_profiles
         (id, user_id, name, engine, sample_file_id, created_at, preset_id, preset_voice_id)
       VALUES (@id, @user_id, @name, @engine, @sample_file_id, @created_at, @preset_id, @preset_voice_id)`,
    )
    .run(row);
  return rowToProfile(row);
}

/** A voice cloned from the user's own reference sample. */
export function createVoiceProfile(
  userId: string,
  name: string,
  sampleFileId: string,
  presetId?: string,
): VoiceProfile {
  return insertRow({
    id: randomUUID(),
    user_id: userId,
    name,
    engine: "local",
    sample_file_id: sampleFileId,
    created_at: new Date().toISOString(),
    preset_id: presetId ?? null,
    preset_voice_id: null,
  });
}

/** One of VieNeu-TTS's built-in voices — no sample, installed from the catalog. */
export function createPresetVoiceProfile(
  userId: string,
  name: string,
  presetVoiceId: string,
  presetId: string,
): VoiceProfile {
  return insertRow({
    id: randomUUID(),
    user_id: userId,
    name,
    engine: "local",
    sample_file_id: null,
    created_at: new Date().toISOString(),
    preset_id: presetId,
    preset_voice_id: presetVoiceId,
  });
}

/** Deletes the row; returns the sample's file id to also delete (only sample-based profiles have one), or `undefined` if the row didn't exist. */
export function deleteVoiceProfile(
  userId: string,
  id: string,
): string | null | undefined {
  const row = getDb()
    .prepare(
      "SELECT sample_file_id FROM voice_profiles WHERE user_id = ? AND id = ?",
    )
    .get(userId, id) as { sample_file_id: string | null } | undefined;
  if (!row) return undefined;
  getDb()
    .prepare("DELETE FROM voice_profiles WHERE user_id = ? AND id = ?")
    .run(userId, id);
  getDb()
    .prepare("DELETE FROM voice_favorites WHERE user_id = ? AND voice_key = ?")
    .run(userId, `profile:${id}`);
  return row.sample_file_id;
}

/** Renames a voice; returns the updated voice, or `null` if it isn't this user's. */
export function renameVoiceProfile(userId: string, id: string, name: string): VoiceProfile | null {
  const result = getDb().prepare("UPDATE voice_profiles SET name = ? WHERE user_id = ? AND id = ?").run(name, userId, id);
  return result.changes > 0 ? getVoiceProfile(userId, id) : null;
}

/** The key a voice's star is kept under: a voice installed from the catalog shares its catalog entry's star. */
export function favoriteKeyOf(profile: Pick<VoiceProfile, "id" | "presetId">): string {
  return profile.presetId ? `preset:${profile.presetId}` : `profile:${profile.id}`;
}

export function favoriteVoiceKeys(userId: string): Set<string> {
  const rows = getDb()
    .prepare("SELECT voice_key FROM voice_favorites WHERE user_id = ?")
    .all(userId) as { voice_key: string }[];
  return new Set(rows.map((row) => row.voice_key));
}

export function setVoiceFavorite(userId: string, key: string, favorite: boolean): void {
  if (favorite) {
    getDb()
      .prepare("INSERT OR IGNORE INTO voice_favorites (user_id, voice_key, created_at) VALUES (?, ?, ?)")
      .run(userId, key, new Date().toISOString());
  } else {
    getDb().prepare("DELETE FROM voice_favorites WHERE user_id = ? AND voice_key = ?").run(userId, key);
  }
}

/** The user's voices for the screen: starred first, the rest keep their order (newest first). */
export function listVoiceProfilesWithFavorites(userId: string): VoiceProfile[] {
  const stars = favoriteVoiceKeys(userId);
  const profiles = listVoiceProfiles(userId).map((profile) => ({
    ...profile,
    favorite: stars.has(favoriteKeyOf(profile)),
  }));
  return [...profiles.filter((p) => p.favorite), ...profiles.filter((p) => !p.favorite)];
}
