import { randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import { resolve, sep } from "node:path";
import type Database from "better-sqlite3";
import { dataDir } from "../../env.js";

/**
 * Numbered, append-only schema migrations. Each runs once, inside a
 * transaction, and is recorded in `schema_migrations`.
 *
 * The ad-hoc `CREATE TABLE IF NOT EXISTS` / guarded `ALTER TABLE` block in
 * client.ts is the implicit baseline ("migration 0") that existing databases
 * already went through. Never edit or reorder an entry here once it has
 * shipped — add a new one instead.
 */
interface Migration {
  id: number;
  name: string;
  up: (db: Database.Database) => void;
}

const MIGRATIONS: Migration[] = [
  {
    id: 1,
    name: "prompt_overrides_and_files",
    up: (db) => {
      db.exec(`
        CREATE TABLE prompt_overrides (
          id TEXT PRIMARY KEY,
          scope TEXT NOT NULL CHECK (scope IN ('global', 'user')),
          user_id TEXT NOT NULL DEFAULT '',
          task_key TEXT NOT NULL,
          slot TEXT NOT NULL,
          content TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          UNIQUE (scope, user_id, task_key, slot)
        );

        CREATE TABLE files (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id),
          kind TEXT NOT NULL,
          original_name TEXT NOT NULL,
          mime TEXT NOT NULL,
          size INTEGER NOT NULL,
          sha256 TEXT NOT NULL,
          path TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
        CREATE INDEX idx_files_user ON files(user_id);
      `);
    },
  },
  {
    id: 2,
    name: "skills_documents_approved_versions",
    up: (db) => {
      db.exec(`
        -- Skills (still the style_templates table, so MCP tools and old backups keep working).
        ALTER TABLE style_templates ADD COLUMN description TEXT NOT NULL DEFAULT '';
        ALTER TABLE style_templates ADD COLUMN instructions TEXT NOT NULL DEFAULT '';
        ALTER TABLE style_templates ADD COLUMN origin TEXT NOT NULL DEFAULT 'app';
        ALTER TABLE style_templates ADD COLUMN skill_md TEXT;
        ALTER TABLE style_templates ADD COLUMN updated_at TEXT;

        -- A version the user reviewed (and possibly edited): usable as a few-shot example.
        ALTER TABLE script_analyses ADD COLUMN approved INTEGER NOT NULL DEFAULT 0;

        CREATE TABLE skill_examples (
          skill_id TEXT NOT NULL,
          script_analysis_id TEXT NOT NULL,
          created_at TEXT NOT NULL,
          PRIMARY KEY (skill_id, script_analysis_id)
        );

        -- Text documents: uploaded files (text extracted) or text imported with a skill.
        CREATE TABLE documents (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id),
          file_id TEXT REFERENCES files(id),
          title TEXT NOT NULL,
          mime TEXT NOT NULL,
          text_content TEXT NOT NULL,
          char_count INTEGER NOT NULL,
          created_at TEXT NOT NULL
        );
        CREATE INDEX idx_documents_user ON documents(user_id);

        -- Attaches a document to a skill or a project as reference knowledge.
        CREATE TABLE document_links (
          document_id TEXT NOT NULL,
          target_type TEXT NOT NULL CHECK (target_type IN ('skill', 'project')),
          target_id TEXT NOT NULL,
          created_at TEXT NOT NULL,
          PRIMARY KEY (document_id, target_type, target_id)
        );
        CREATE INDEX idx_document_links_target ON document_links(target_type, target_id);
      `);
    },
  },
  {
    id: 3,
    name: "script_template_source",
    up: (db) => {
      db.exec(`
        -- Source "template": the analyzed version a new script was modelled on.
        ALTER TABLE script_analyses ADD COLUMN template_source_id TEXT;
      `);
    },
  },
  {
    id: 4,
    name: "asset_library_scene_resources",
    up: (db) => {
      db.exec(`
        -- The user's internal asset library (the binaries live in the files table).
        CREATE TABLE assets (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id),
          file_id TEXT NOT NULL REFERENCES files(id),
          media_type TEXT NOT NULL CHECK (media_type IN ('image', 'video', 'audio')),
          name TEXT NOT NULL,
          tags_json TEXT NOT NULL DEFAULT '[]',
          description TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL
        );
        CREATE INDEX idx_assets_user ON assets(user_id);

        -- The asset picked for each required asset of each scene, per video.
        CREATE TABLE scene_resources (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id),
          video_id TEXT NOT NULL,
          scene_index INTEGER NOT NULL,
          asset_index INTEGER NOT NULL,
          asset_description TEXT NOT NULL DEFAULT '',
          source_key TEXT NOT NULL,
          candidate_json TEXT NOT NULL,
          created_at TEXT NOT NULL,
          UNIQUE (video_id, scene_index, asset_index)
        );
      `);
    },
  },
  {
    id: 5,
    name: "video_soft_delete",
    up: (db) => {
      db.exec(`
        -- Videos are soft-deleted like projects and categories (hidden, data kept).
        ALTER TABLE videos ADD COLUMN deleted_at TEXT;
        CREATE INDEX IF NOT EXISTS idx_videos_category ON videos(category_id);
        CREATE INDEX IF NOT EXISTS idx_categories_project ON categories(project_id);
      `);
    },
  },
  {
    id: 6,
    name: "skill_sources",
    up: (db) => {
      db.exec(`
        -- The scripts a skill's voice/style was learned from, so training can be
        -- repeated with more videos (unlike skill_examples, drafts count too).
        CREATE TABLE skill_sources (
          skill_id TEXT NOT NULL,
          script_analysis_id TEXT NOT NULL,
          created_at TEXT NOT NULL,
          PRIMARY KEY (skill_id, script_analysis_id)
        );
      `);
    },
  },
  {
    id: 7,
    name: "skill_versions",
    up: (db) => {
      db.exec(`
        -- Superseded by skill_versions, which records each training run's sources.
        DROP TABLE IF EXISTS skill_sources;

        -- One row per training run (or restore) of a skill: the full skill as it was
        -- after the run, what it learned from, and with which model.
        -- sources_json: [{ "kind": "script" | "document" | …, "id": "…" }] — generic so
        -- new training source kinds need no schema change.
        CREATE TABLE skill_versions (
          id TEXT PRIMARY KEY,
          skill_id TEXT NOT NULL,
          version INTEGER NOT NULL,
          user_id TEXT NOT NULL REFERENCES users(id),
          kind TEXT NOT NULL CHECK (kind IN ('train', 'restore', 'snapshot')),
          note TEXT NOT NULL DEFAULT '',
          snapshot_json TEXT NOT NULL,
          sources_json TEXT NOT NULL DEFAULT '[]',
          provider TEXT,
          model TEXT,
          created_at TEXT NOT NULL,
          UNIQUE (skill_id, version)
        );
        CREATE INDEX idx_skill_versions_skill ON skill_versions(skill_id);
      `);
    },
  },
  {
    id: 8,
    name: "training_digests",
    up: (db) => {
      db.exec(`
        -- AI notes on one training source, read in full (long ones chunk by chunk).
        -- Keyed by a hash of the source text + the digest prompt + the model, so
        -- cumulative training re-uses them instead of re-reading every source.
        CREATE TABLE training_digests (
          key TEXT PRIMARY KEY,
          digest_json TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
      `);
    },
  },
  {
    id: 9,
    name: "missing_owner_indexes",
    up: (db) => {
      db.exec(`
        -- script_analyses had no indexes at all: every history/by-id lookup
        -- (user's own or admin's) scanned the full table, including the
        -- frames_json/script_text blobs of every row.
        CREATE INDEX idx_script_analyses_user ON script_analyses(user_id);
        CREATE INDEX idx_script_analyses_video ON script_analyses(video_id);
        CREATE INDEX idx_script_analyses_kind ON script_analyses(kind, user_id);

        CREATE INDEX idx_projects_user ON projects(user_id);
        CREATE INDEX idx_categories_user ON categories(user_id);
        CREATE INDEX idx_style_templates_user ON style_templates(user_id);
      `);
    },
  },
  {
    id: 10,
    name: "character_roster",
    up: (db) => {
      db.exec(`
        -- Recurring characters (appear in 2+ scenes) with a locked appearance
        -- description, so independent image generations of the same person
        -- across scenes start from the same wording instead of improvising.
        ALTER TABLE script_analyses ADD COLUMN character_roster_json TEXT;
      `);
    },
  },
  {
    id: 11,
    name: "skill_graphics_style",
    up: (db) => {
      db.exec(`
        -- A skill is now exactly one type: "script" (instructions/examples/pacing,
        -- used in the Script step) or "image" (graphics_style, used in the Assets
        -- step). Existing skills default to "script" (they're all script-purpose
        -- today). graphics_style is a skill's art-style methodology, folded into
        -- every image-gen prompt so a whole video's generated art stays consistent.
        ALTER TABLE style_templates ADD COLUMN type TEXT NOT NULL DEFAULT 'script';
        ALTER TABLE style_templates ADD COLUMN graphics_style TEXT;
      `);
    },
  },
  {
    id: 12,
    name: "skill_reference_image",
    up: (db) => {
      db.exec(`
        -- type "image" skills: an optional reference illustration (style.
        -- not content, described into the prompt like graphics_style).
        -- Stored as a files.id, set only via the dedicated upload endpoint.
        ALTER TABLE style_templates ADD COLUMN reference_image_file_id TEXT;
      `);
    },
  },
  {
    id: 13,
    name: "training_images",
    up: (db) => {
      db.exec(`
        -- A user's reusable library of example images for training an "image"
        -- skill (AI reads them and writes graphicsStyle), mirroring how the
        -- document library backs the "document" training source.
        CREATE TABLE training_images (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id),
          file_id TEXT NOT NULL REFERENCES files(id),
          title TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL
        );
        CREATE INDEX idx_training_images_user ON training_images(user_id);
      `);
    },
  },
  {
    id: 14,
    name: "skill_reference_images_list",
    up: (db) => {
      // Up to 10 reference illustrations per image skill, replacing the single
      // reference_image_file_id — carries forward any existing single value.
      db.exec(
        `ALTER TABLE style_templates ADD COLUMN reference_image_files_json TEXT;`,
      );
      const rows = db
        .prepare(
          `SELECT id, reference_image_file_id FROM style_templates WHERE reference_image_file_id IS NOT NULL`,
        )
        .all() as { id: string; reference_image_file_id: string }[];
      const update = db.prepare(
        `UPDATE style_templates SET reference_image_files_json = ? WHERE id = ?`,
      );
      for (const row of rows) {
        update.run(JSON.stringify([row.reference_image_file_id]), row.id);
      }
    },
  },
  {
    id: 15,
    name: "script_analysis_style_template",
    up: (db) => {
      // Which skill was selected when writing/analyzing this version, so a
      // page refresh (which reloads the newest draft/analyzed version) also
      // restores the chosen skill instead of resetting it to "none".
      db.exec(`ALTER TABLE script_analyses ADD COLUMN style_template_id TEXT;`);
    },
  },
  {
    id: 16,
    name: "skill_editing_style",
    up: (db) => {
      // A 3rd skill type: "editing" (shot size, camera movement, cut rhythm,
      // scene transitions), used by the scene-breakdown (analyze) step
      // independently of the "script" (voice/writing) skill.
      db.exec(`ALTER TABLE style_templates ADD COLUMN editing_style TEXT;`);
    },
  },
  {
    id: 17,
    name: "script_analysis_editing_style_template",
    up: (db) => {
      // The type "editing" skill selected when analyzing this version, so it
      // also survives a page refresh, mirroring style_template_id above.
      db.exec(
        `ALTER TABLE script_analyses ADD COLUMN editing_style_template_id TEXT;`,
      );
    },
  },
  {
    id: 18,
    name: "script_analysis_provider_model_language",
    up: (db) => {
      // Records which AI provider/model/script language produced this
      // version, so versions can be compared side by side in history.
      db.exec(`ALTER TABLE script_analyses ADD COLUMN provider TEXT;`);
      db.exec(`ALTER TABLE script_analyses ADD COLUMN model TEXT;`);
      db.exec(`ALTER TABLE script_analyses ADD COLUMN language TEXT;`);
    },
  },
  {
    id: 19,
    name: "script_analysis_object_roster",
    up: (db) => {
      // Same idea as character_roster_json (migration 10), but for recurring
      // objects/props (a character's signature item, a brand logo...) so
      // their look also stays consistent across every scene's image-gen
      // prompt instead of each generation improvising a different one.
      db.exec(
        `ALTER TABLE script_analyses ADD COLUMN object_roster_json TEXT;`,
      );
    },
  },
  {
    id: 20,
    name: "asset_prompts",
    up: (db) => {
      // AI-written image prompts for a video's required assets (the batch
      // "generate via ChatGPT" dialog), saved as soon as each is written so
      // they survive closing the dialog, a reload, or picking another scene
      // range. Keyed by the asset's normalized description — the same key the
      // dialog dedupes on — so they follow the asset, not a p1/p2 code.
      db.exec(`
        CREATE TABLE asset_prompts (
          video_id TEXT NOT NULL,
          description_key TEXT NOT NULL,
          user_id TEXT NOT NULL REFERENCES users(id),
          description TEXT NOT NULL,
          prompt TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          PRIMARY KEY (video_id, description_key)
        );
      `);
    },
  },
  {
    id: 21,
    name: "video_frame_ratio",
    up: (db) => {
      // One frame shape per video ("16:9", "9:16", "1:1", "4:3"; NULL = never
      // picked, treated as 16:9) that every image made for it composes for —
      // and the one each saved prompt was written for, so a prompt for
      // another shape isn't reused.
      db.exec(`
        ALTER TABLE videos ADD COLUMN frame_ratio TEXT;
        ALTER TABLE asset_prompts ADD COLUMN frame_ratio TEXT;
      `);
    },
  },
  {
    id: 22,
    name: "asset_prompt_layer",
    up: (db) => {
      // Whether a saved prompt draws a whole frame of the scene ("scene") or
      // just its subject for a transparent PNG to composite and animate
      // ("cutout") — see `ImageLayer`.
      db.exec(`ALTER TABLE asset_prompts ADD COLUMN layer TEXT;`);
    },
  },
  {
    id: 23,
    name: "asset_prompt_rules_version",
    up: (db) => {
      // Which version of the prompt-writing rules wrote each saved prompt
      // (IMAGE_PROMPT_RULES_VERSION) — prompts from older rules aren't reused.
      db.exec(`ALTER TABLE asset_prompts ADD COLUMN rules_version INTEGER;`);
    },
  },
  {
    id: 24,
    name: "backup_import_records",
    up: (db) => {
      // Maps a bundle record's ORIGINAL id (from the account it was exported
      // from) to the new row importBundle() created for it, so re-importing
      // the same backup (or a newer backup that overlaps an older one) skips
      // records already imported instead of creating duplicates.
      db.exec(`
        CREATE TABLE import_records (
          user_id TEXT NOT NULL,
          kind TEXT NOT NULL,
          original_id TEXT NOT NULL,
          record_id TEXT NOT NULL,
          created_at TEXT NOT NULL,
          PRIMARY KEY (user_id, kind, original_id)
        );
      `);
    },
  },
  {
    id: 25,
    name: "voice_profiles",
    up: (db) => {
      // A reusable voice, cloned from one reference sample (stored via the
      // `files` service) — the local TTS sidecar re-reads the sample at
      // synthesis time, so no separate "clone" step/id is kept here.
      db.exec(`
        CREATE TABLE voice_profiles (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          name TEXT NOT NULL,
          engine TEXT NOT NULL,
          sample_file_id TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
        CREATE INDEX idx_voice_profiles_user ON voice_profiles(user_id);
      `);
    },
  },
  {
    id: 26,
    name: "voice_profile_preset",
    up: (db) => {
      // Which catalog preset (presets.ts) a profile was installed from, if
      // any — lets the library show "Installed" instead of "Install" and
      // skip creating a duplicate profile for the same preset.
      db.exec(`ALTER TABLE voice_profiles ADD COLUMN preset_id TEXT;`);
    },
  },
  {
    id: 27,
    name: "voice_profile_piper",
    up: (db) => {
      // A Piper-engine profile has no reference sample to clone — it reads
      // with a fixed, pre-trained speaker instead (piper_model + optional
      // piper_speaker_id). sample_file_id must become nullable for that, and
      // SQLite can't drop a NOT NULL via ALTER, so the table is rebuilt.
      db.exec(`
        CREATE TABLE voice_profiles_new (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          name TEXT NOT NULL,
          engine TEXT NOT NULL,
          sample_file_id TEXT,
          created_at TEXT NOT NULL,
          preset_id TEXT,
          piper_model TEXT,
          piper_speaker_id INTEGER
        );
        INSERT INTO voice_profiles_new (id, user_id, name, engine, sample_file_id, created_at, preset_id)
          SELECT id, user_id, name, engine, sample_file_id, created_at, preset_id FROM voice_profiles;
        DROP TABLE voice_profiles;
        ALTER TABLE voice_profiles_new RENAME TO voice_profiles;
        CREATE INDEX idx_voice_profiles_user ON voice_profiles(user_id);
      `);
    },
  },
  {
    id: 28,
    name: "voice_profile_vieneu",
    up: (db) => {
      // Switched the local engine from Piper to VieNeu-TTS (one engine for
      // both built-in voices and cloning — see server/services/voice/python/
      // engine.py). piper_model/piper_speaker_id are gone; preset_voice_id
      // holds a built-in voice's name (see vieneu-presets.ts) instead.
      db.exec(`
        CREATE TABLE voice_profiles_new (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          name TEXT NOT NULL,
          engine TEXT NOT NULL,
          sample_file_id TEXT,
          created_at TEXT NOT NULL,
          preset_id TEXT,
          preset_voice_id TEXT
        );
        INSERT INTO voice_profiles_new (id, user_id, name, engine, sample_file_id, created_at, preset_id)
          SELECT id, user_id, name, engine, sample_file_id, created_at, preset_id FROM voice_profiles;
        DROP TABLE voice_profiles;
        ALTER TABLE voice_profiles_new RENAME TO voice_profiles;
        CREATE INDEX idx_voice_profiles_user ON voice_profiles(user_id);
      `);
    },
  },
  {
    id: 29,
    name: "asset_category",
    up: (db) => {
      // Folder-like grouping for library assets, mainly for sound-effect
      // packs (see server/modules/assets/sound-effects/) — a pack installs
      // as many assets sharing one category + source_pack_id (so a second
      // install of the same pack is a no-op instead of duplicating rows).
      db.exec(`
        ALTER TABLE assets ADD COLUMN category TEXT;
        ALTER TABLE assets ADD COLUMN source_pack_id TEXT;
        CREATE INDEX idx_assets_source_pack ON assets(user_id, source_pack_id);
      `);
    },
  },
  {
    id: 30,
    name: "stable_scene_asset_ids",
    up: (db) => {
      // Scenes and required assets get a permanent `id` (inside scenes_json),
      // and asset picks are keyed by that id instead of (scene index, asset
      // index) — positions shift whenever scenes are renumbered (approve) or
      // an asset list is re-planned (split layers), silently re-attaching
      // picks to the wrong asset. Self-contained on purpose (no app imports):
      // a shipped migration must not change when app code does.
      type Asset = { id?: string };
      type Scene = { id?: string; index?: number; requiredAssets?: Asset[] };
      const rows = db
        .prepare(
          "SELECT id, video_id, kind, created_at, scenes_json FROM script_analyses",
        )
        .all() as {
        id: string;
        video_id: string | null;
        kind: string;
        created_at: string;
        scenes_json: string;
      }[];
      const save = db.prepare(
        "UPDATE script_analyses SET scenes_json = ? WHERE id = ?",
      );
      const parsed = new Map<string, Scene[]>();
      for (const row of rows) {
        let scenes: Scene[];
        try {
          scenes = JSON.parse(row.scenes_json) as Scene[];
        } catch {
          continue;
        }
        if (!Array.isArray(scenes)) continue;
        let changed = false;
        for (const scene of scenes) {
          if (!scene.id) {
            scene.id = randomUUID();
            changed = true;
          }
          for (const asset of scene.requiredAssets ?? []) {
            if (!asset.id) {
              asset.id = randomUUID();
              changed = true;
            }
          }
        }
        if (changed) save.run(JSON.stringify(scenes), row.id);
        parsed.set(row.id, scenes);
      }

      // A pick meant the asset at that position of the video's newest
      // analyzed version (what the Assets step showed); picks whose position
      // no longer exists there are dropped.
      const newestAnalyzed = new Map<string, Scene[]>();
      for (const row of [...rows].sort((a, b) =>
        b.created_at.localeCompare(a.created_at),
      )) {
        if (
          row.kind !== "analyzed" ||
          !row.video_id ||
          newestAnalyzed.has(row.video_id)
        )
          continue;
        const scenes = parsed.get(row.id);
        if (scenes) newestAnalyzed.set(row.video_id, scenes);
      }
      db.exec(`
        CREATE TABLE scene_resources_new (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id),
          video_id TEXT NOT NULL,
          asset_id TEXT NOT NULL,
          asset_description TEXT NOT NULL DEFAULT '',
          source_key TEXT NOT NULL,
          candidate_json TEXT NOT NULL,
          created_at TEXT NOT NULL,
          UNIQUE (video_id, asset_id)
        );
      `);
      const picks = db
        .prepare(
          "SELECT id, user_id, video_id, scene_index, asset_index, asset_description, source_key, candidate_json, created_at FROM scene_resources",
        )
        .all() as {
        id: string;
        user_id: string;
        video_id: string;
        scene_index: number;
        asset_index: number;
        asset_description: string;
        source_key: string;
        candidate_json: string;
        created_at: string;
      }[];
      const insert = db.prepare(
        `INSERT OR IGNORE INTO scene_resources_new (id, user_id, video_id, asset_id, asset_description, source_key, candidate_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const pick of picks) {
        const scene = newestAnalyzed
          .get(pick.video_id)
          ?.find((s) => s.index === pick.scene_index);
        const assetId = scene?.requiredAssets?.[pick.asset_index]?.id;
        if (!assetId) continue;
        insert.run(
          pick.id,
          pick.user_id,
          pick.video_id,
          assetId,
          pick.asset_description,
          pick.source_key,
          pick.candidate_json,
          pick.created_at,
        );
      }
      db.exec(`
        DROP TABLE scene_resources;
        ALTER TABLE scene_resources_new RENAME TO scene_resources;
        CREATE INDEX idx_scene_resources_video ON scene_resources(video_id);
      `);
    },
  },
  {
    id: 31,
    name: "video_pipeline_fields",
    up: (db) => {
      // What a video needs to run its pipeline without the user re-picking
      // things each time: the script version every later step works from
      // (instead of "whatever is newest"), the target length, the narration
      // voice, its own graphics skill (NULL = the user's default, "" = none),
      // and which steps are done ({"completed": [...]}).
      db.exec(`
        ALTER TABLE videos ADD COLUMN script_version_id TEXT;
        ALTER TABLE videos ADD COLUMN target_duration_sec INTEGER;
        ALTER TABLE videos ADD COLUMN voice_profile_id TEXT;
        ALTER TABLE videos ADD COLUMN graphics_skill_id TEXT;
        ALTER TABLE videos ADD COLUMN steps_json TEXT;
      `);
      // Existing videos keep working from what the Assets step used so far.
      db.exec(`
        UPDATE videos SET script_version_id = (
          SELECT sa.id FROM script_analyses sa
          WHERE sa.video_id = videos.id AND sa.kind = 'analyzed'
          ORDER BY sa.created_at DESC LIMIT 1
        );
      `);
    },
  },
  {
    id: 32,
    name: "edit_recipes",
    up: (db) => {
      // An editing skill's numeric recipe for the timeline builder (JSON,
      // see shared/edit-recipe.ts), and the editing skill a video's edit
      // plan follows (NULL = the one its script was analyzed with).
      db.exec(`
        ALTER TABLE style_templates ADD COLUMN edit_recipe_json TEXT;
        ALTER TABLE videos ADD COLUMN edit_skill_id TEXT;
      `);
    },
  },
  {
    id: 33,
    name: "video_render_tables",
    up: (db) => {
      // The standalone video-render tool's timeline for a video (one current
      // manifest per video, unlike script's versioned drafts — see
      // server/modules/video-render/) and its render output history
      // (append-only; the rendered file itself lives in the files table,
      // kind "render").
      db.exec(`
        CREATE TABLE edit_plans (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id),
          video_id TEXT NOT NULL UNIQUE,
          script_version_id TEXT NOT NULL,
          manifest_json TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE video_renders (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id),
          video_id TEXT NOT NULL,
          file_id TEXT NOT NULL REFERENCES files(id),
          manifest_json TEXT NOT NULL,
          duration_ms INTEGER NOT NULL,
          created_at TEXT NOT NULL
        );
        CREATE INDEX idx_video_renders_video ON video_renders(video_id, created_at);
      `);
    },
  },
  {
    id: 34,
    name: "render_projects",
    up: (db) => {
      // The video-render module became self-contained: its own projects
      // (script, scenes, images, audio) instead of a timeline built from a
      // Video Studio video. Migration 33's tables only ever held test data.
      db.exec(`
        DROP TABLE IF EXISTS edit_plans;
        DROP TABLE IF EXISTS video_renders;

        CREATE TABLE render_projects (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id),
          name TEXT NOT NULL,
          frame_ratio TEXT NOT NULL,
          source_mode TEXT NOT NULL DEFAULT 'script',
          idea_text TEXT NOT NULL DEFAULT '',
          target_duration_sec INTEGER,
          script_text TEXT NOT NULL DEFAULT '',
          scenes_json TEXT NOT NULL DEFAULT '[]',
          audio_json TEXT NOT NULL DEFAULT '[]',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE INDEX idx_render_projects_user ON render_projects(user_id, updated_at);

        CREATE TABLE render_outputs (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id),
          project_id TEXT NOT NULL REFERENCES render_projects(id) ON DELETE CASCADE,
          file_id TEXT NOT NULL REFERENCES files(id),
          manifest_json TEXT NOT NULL,
          duration_ms INTEGER NOT NULL,
          created_at TEXT NOT NULL
        );
        CREATE INDEX idx_render_outputs_project ON render_outputs(project_id, created_at);
      `);
    },
  },
  {
    id: 35,
    name: "render_project_source_options",
    up: (db) => {
      // The Video Studio's script sources (link, upload, document, template…)
      // came to the video-render module; each project remembers its inputs.
      db.exec(
        `ALTER TABLE render_projects ADD COLUMN source_options_json TEXT NOT NULL DEFAULT '{}';`,
      );
    },
  },
  {
    id: 36,
    name: "prompt_lessons",
    up: (db) => {
      // Lessons the image-prompt writer learned from its mistakes (a reported
      // wrong image, a prompt fixed by hand). Every change is a full snapshot,
      // newest = current, so a bad lesson can be undone by restoring.
      db.exec(`
        CREATE TABLE prompt_lesson_versions (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id),
          lessons_json TEXT NOT NULL,
          summary TEXT NOT NULL DEFAULT '',
          source_json TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
        CREATE INDEX idx_prompt_lesson_versions_user ON prompt_lesson_versions (user_id, created_at);
      `);
    },
  },
  {
    id: 37,
    name: "voiceover_lines",
    up: (db) => {
      // A video's narration read aloud, one audio file per scene. Re-generating
      // skips a scene whose text and voice haven't changed (same text_hash + voice).
      db.exec(`
        CREATE TABLE voiceover_lines (
          video_id TEXT NOT NULL REFERENCES videos(id),
          scene_index INTEGER NOT NULL,
          user_id TEXT NOT NULL REFERENCES users(id),
          voice_profile_id TEXT NOT NULL,
          text_hash TEXT NOT NULL,
          file_id TEXT NOT NULL,
          duration_ms INTEGER NOT NULL,
          created_at TEXT NOT NULL,
          PRIMARY KEY (video_id, scene_index)
        );
      `);
    },
  },
  {
    id: 38,
    name: "voice_profile_synthesis",
    up: (db) => {
      // Per-voice synthesis settings for cloned voices. Cloning was removed afterwards; the
      // columns stay unused (this migration already ran on installs, so it can't be dropped).
      db.exec(`
        ALTER TABLE voice_profiles ADD COLUMN synth_temperature REAL;
        ALTER TABLE voice_profiles ADD COLUMN synth_denoise INTEGER;
      `);
    },
  },
  {
    id: 39,
    name: "edit_overrides",
    up: (db) => {
      // Hand edits to a video's edit plan (see shared/edit-overrides.ts): one row per operation,
      // applied to every timeline built for the video so they outlive a rebuild. `source` says where
      // the edit was made (read back from a CapCut project, or made in Sunbee).
      db.exec(`
        CREATE TABLE edit_overrides (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id),
          video_id TEXT NOT NULL,
          op_json TEXT NOT NULL,
          source TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
        CREATE INDEX idx_edit_overrides_video ON edit_overrides(video_id, created_at);
      `);
    },
  },
  {
    id: 40,
    name: "video_format_genre",
    up: (db) => {
      // A video's format (what it's built from: still images today, short clips later — fixed once
      // created) and genre (comedy, storytelling…: picks the genre's own skills). Every existing video
      // was built from images. A skill can be a genre skill (for videos of that genre, optionally of one
      // format); `source_key` marks a skill synced from files, so a re-sync updates it instead of copying.
      db.exec(`
        ALTER TABLE videos ADD COLUMN video_format TEXT NOT NULL DEFAULT 'image';
        ALTER TABLE videos ADD COLUMN video_genre TEXT;
        ALTER TABLE style_templates ADD COLUMN video_format TEXT;
        ALTER TABLE style_templates ADD COLUMN video_genre TEXT;
        ALTER TABLE style_templates ADD COLUMN source_key TEXT;
        CREATE UNIQUE INDEX idx_style_templates_source_key ON style_templates(user_id, source_key) WHERE source_key IS NOT NULL;
      `);
    },
  },
  {
    id: 41,
    name: "script_visual_plan",
    up: (db) => {
      // Shots and pictures are planned at the prompt step, a few scenes at a time. Before the first batch the
      // whole breakdown is read once for what can be shared — a place's background (no people, its camera
      // angles, the scenes it serves) and a character's repeatable sprite — kept on the version so every later
      // batch reuses the same pictures instead of making new ones.
      db.exec(`ALTER TABLE script_analyses ADD COLUMN visual_plan_json TEXT;`);
    },
  },
  {
    id: 42,
    name: "voice_favorites",
    up: (db) => {
      // A star on a voice, kept per user. The key is "profile:<id>" for a voice the user made, or
      // "preset:<id>" for a catalog voice — shared by the catalog entry and the profile installed from it,
      // so starring one before installing keeps the star after.
      db.exec(`
        CREATE TABLE voice_favorites (
          user_id TEXT NOT NULL,
          voice_key TEXT NOT NULL,
          created_at TEXT NOT NULL,
          PRIMARY KEY (user_id, voice_key)
        );
      `);
    },
  },
  {
    id: 43,
    name: "script_character_sheet",
    up: (db) => {
      // One image of every character of the video (a lineup with their names), made once and attached to every
      // ChatGPT pack like the graphics skill, so a character looks the same in every scene's chat.
      db.exec(
        `ALTER TABLE script_analyses ADD COLUMN character_sheet_file_id TEXT;`,
      );
    },
  },
  {
    id: 44,
    name: "script_character_sheets",
    up: (db) => {
      // Up to 20 characters fit one sheet image; a video with more has several, in order. A JSON array of file ids
      // (null where a sheet isn't made yet). The single `character_sheet_file_id` of migration 43 is left unused.
      db.exec(`
        ALTER TABLE script_analyses ADD COLUMN character_sheets_json TEXT;
        UPDATE script_analyses SET character_sheets_json = '["' || character_sheet_file_id || '"]' WHERE character_sheet_file_id IS NOT NULL;
      `);
    },
  },
  {
    id: 45,
    name: "video_real_backgrounds",
    up: (db) => {
      // A video's switch for "real-photo backgrounds": when on, about half of its backgrounds (places seen wide or
      // medium) are real photos found by search or bulk import instead of drawn pictures.
      db.exec(
        `ALTER TABLE videos ADD COLUMN real_backgrounds INTEGER NOT NULL DEFAULT 0;`,
      );
    },
  },
  {
    id: 46,
    name: "video_real_background_percent",
    up: (db) => {
      // How much of the backgrounds the "real-photo backgrounds" switch aims at, in percent (the user sets it).
      db.exec(
        `ALTER TABLE videos ADD COLUMN real_background_percent INTEGER NOT NULL DEFAULT 50;`,
      );
    },
  },
  {
    id: 47,
    name: "video_real_items",
    up: (db) => {
      // The same switch for the small ITEMS (props laid on the picture): real photos of objects, background removed.
      db.exec(`
        ALTER TABLE videos ADD COLUMN real_items INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE videos ADD COLUMN real_item_percent INTEGER NOT NULL DEFAULT 50;
      `);
    },
  },
  {
    id: 48,
    name: "drop_video_render",
    up: (db) => {
      // The standalone video-render tool (Remotion MP4 export) was removed on the user's order (22/11/2026), data and
      // all: its projects, its render history, the rendered MP4s and the narration files only its scenes used.
      const hasTable = (name: string) =>
        db
          .prepare(
            "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?",
          )
          .get(name) !== undefined;
      const fileIds = new Set<string>();
      for (const row of db
        .prepare("SELECT id FROM files WHERE kind = 'render'")
        .all() as { id: string }[])
        fileIds.add(row.id);
      if (hasTable("render_projects")) {
        const usedByVoiceover = db.prepare(
          "SELECT 1 FROM voiceover_lines WHERE file_id = ?",
        );
        for (const row of db
          .prepare("SELECT scenes_json FROM render_projects")
          .all() as { scenes_json: string }[]) {
          let scenes: { voice?: { fileId?: string } }[] = [];
          try {
            scenes = JSON.parse(row.scenes_json || "[]");
          } catch {
            // A broken row has no files to find.
          }
          for (const scene of scenes) {
            const id = scene.voice?.fileId;
            if (id && !(hasTable("voiceover_lines") && usedByVoiceover.get(id)))
              fileIds.add(id);
          }
        }
      }
      // The files table holds the relative path; the bytes go after the rows (`<dataDir>/files/<path>`).
      const findPath = db.prepare("SELECT path FROM files WHERE id = ?");
      const paths = [...fileIds]
        .map((id) => (findPath.get(id) as { path: string } | undefined)?.path)
        .filter((p): p is string => Boolean(p));
      db.exec(`
        DROP TABLE IF EXISTS render_outputs;
        DROP TABLE IF EXISTS render_projects;
        DROP TABLE IF EXISTS video_renders;
      `);
      const removeRow = db.prepare("DELETE FROM files WHERE id = ?");
      for (const id of fileIds) removeRow.run(id);
      const root = resolve(dataDir(), "files");
      for (const path of paths) {
        const file = resolve(root, path);
        if (file.startsWith(root + sep)) rmSync(file, { force: true });
      }
    },
  },
  {
    id: 49,
    name: "video_review_auto_fix",
    up: (db) => {
      // A video's switch for the AI's look at each build: on = it fixes what it finds on its own (up to three rounds);
      // off (the default) = what it finds is shown to the user, and only what they confirm is fixed.
      db.exec(
        `ALTER TABLE videos ADD COLUMN review_auto_fix INTEGER NOT NULL DEFAULT 0;`,
      );
    },
  },
  {
    id: 50,
    name: "video_approved_scenes",
    up: (db) => {
      // The scenes the user approved in step 3, each with the fingerprint of what it was made from then (JSON
      // {"<scene>": "<key>"}): the AI's review skips a scene while its fingerprint is unchanged.
      db.exec(`ALTER TABLE videos ADD COLUMN approved_scenes_json TEXT;`);
    },
  },
  {
    id: 51,
    name: "review_issues",
    up: (db) => {
      // What the AI's look at a build found that the app could not put right (its fix was not kept by the build, could
      // not be applied, or the problem stayed after it): one row per problem, found again = occurrences + 1.
      db.exec(`
        CREATE TABLE IF NOT EXISTS review_issues (
          id TEXT PRIMARY KEY,
          video_id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          key TEXT NOT NULL,
          kind TEXT NOT NULL,
          scene_index INTEGER,
          shot_order INTEGER,
          problem TEXT NOT NULL,
          tried TEXT NOT NULL,
          rules_json TEXT NOT NULL,
          frame_path TEXT,
          status TEXT NOT NULL DEFAULT 'open',
          occurrences INTEGER NOT NULL DEFAULT 1,
          rules_version INTEGER,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          resolved_at TEXT,
          UNIQUE (video_id, key)
        );
        CREATE INDEX IF NOT EXISTS idx_review_issues_video ON review_issues (video_id, status);
      `);
    },
  },
  {
    id: 52,
    name: "scene_resource_history",
    up: (db) => {
      // What a batch of picks replaced (the earlier pick, or none), so an import that went to the wrong pictures can
      // be rolled back: one row per pick a batch made, `candidate_json` NULL when the picture had none before.
      db.exec(`
        CREATE TABLE IF NOT EXISTS scene_resource_history (
          id TEXT PRIMARY KEY,
          video_id TEXT NOT NULL,
          batch_id TEXT NOT NULL,
          asset_id TEXT NOT NULL,
          asset_description TEXT,
          source_key TEXT,
          candidate_json TEXT,
          replaced_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_scene_resource_history_batch ON scene_resource_history (video_id, batch_id);
      `);
    },
  },
  {
    id: 53,
    name: "picture_checks",
    up: (db) => {
      // What the AI saw when it compared a picked picture with its description and the roster (kind "scene"), or with
      // the other pictures of the same character (kind "look:<name>"). `input_key` is what it looked at (the pick, the
      // words, the prompt): a new pick or new words make the row out of date, and it is checked again.
      db.exec(`
        CREATE TABLE IF NOT EXISTS picture_checks (
          video_id TEXT NOT NULL,
          asset_id TEXT NOT NULL,
          kind TEXT NOT NULL,
          pick_url TEXT NOT NULL,
          input_key TEXT NOT NULL,
          ok INTEGER NOT NULL,
          problems_json TEXT NOT NULL,
          seen TEXT,
          checked_at TEXT NOT NULL,
          PRIMARY KEY (video_id, asset_id, kind)
        );
      `);
    },
  },
  {
    id: 54,
    name: "threads_video",
    up: (db) => {
      // "Threads → Video": the topics a user follows and the Threads posts the app read for them. A post is kept per
      // topic (the same post found for two topics is two rows); a post added from a link has topic_id ''.
      db.exec(`
        CREATE TABLE IF NOT EXISTS threads_topics (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          name TEXT NOT NULL,
          tags_json TEXT NOT NULL,
          keywords_json TEXT NOT NULL,
          created_at TEXT NOT NULL,
          last_crawled_at TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_threads_topics_user ON threads_topics (user_id);
        CREATE TABLE IF NOT EXISTS threads_posts (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          topic_id TEXT NOT NULL DEFAULT '',
          code TEXT NOT NULL,
          url TEXT NOT NULL,
          username TEXT NOT NULL,
          text TEXT NOT NULL,
          posted_at TEXT,
          likes INTEGER NOT NULL DEFAULT 0,
          replies INTEGER NOT NULL DEFAULT 0,
          reposts INTEGER NOT NULL DEFAULT 0,
          shares INTEGER NOT NULL DEFAULT 0,
          source TEXT NOT NULL,
          rank INTEGER NOT NULL DEFAULT 0,
          image_urls_json TEXT NOT NULL DEFAULT '[]',
          crawled_at TEXT NOT NULL,
          comments_json TEXT,
          comments_crawled_at TEXT,
          UNIQUE (user_id, topic_id, code)
        );
        CREATE INDEX IF NOT EXISTS idx_threads_posts_topic ON threads_posts (user_id, topic_id);
      `);
    },
  },
  {
    id: 55,
    name: "threads_video_discover",
    up: (db) => {
      // Topics the app found by itself in what is trending on Threads (auto = 1) next to the ones the user typed, and
      // the per-user settings of the automatic refresh.
      db.exec(`
        ALTER TABLE threads_topics ADD COLUMN auto INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE threads_topics ADD COLUMN trend_score INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE threads_topics ADD COLUMN discovered_at TEXT;
        CREATE TABLE IF NOT EXISTS threads_settings (
          user_id TEXT PRIMARY KEY,
          auto_enabled INTEGER NOT NULL DEFAULT 0,
          interval_hours INTEGER NOT NULL DEFAULT 6,
          max_topics INTEGER NOT NULL DEFAULT 8,
          last_run_at TEXT
        );
      `);
    },
  },
  {
    id: 56,
    name: "threads_posts_saved",
    up: (db) => {
      // A post the user saved (kept for good, listed under "Đã lưu") and the topic tag Threads put on it.
      db.exec(`
        ALTER TABLE threads_posts ADD COLUMN saved INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE threads_posts ADD COLUMN saved_at TEXT;
        ALTER TABLE threads_posts ADD COLUMN topic_tag TEXT;
        CREATE INDEX IF NOT EXISTS idx_threads_posts_saved ON threads_posts (user_id, saved);
      `);
    },
  },
  {
    id: 57,
    name: "video_swarm_scenes",
    up: (db) => {
      // Step 3's "Bầy con trỏ": the scenes (JSON array of scene numbers) where a flock of cursors flies over the
      // picture at the start. NULL / empty = off.
      db.exec(`ALTER TABLE videos ADD COLUMN swarm_scenes_json TEXT;`);
    },
  },
  {
    id: 58,
    name: "video_script_choices",
    up: (db) => {
      // Step 1's picks for this video's script (AI vendor, model, effort, language) as JSON, so a reload shows what
      // the script was written with instead of the defaults. NULL = nothing picked yet.
      db.exec(`ALTER TABLE videos ADD COLUMN script_choices_json TEXT;`);
    },
  },
  {
    id: 59,
    name: "picture_redo_marks",
    up: (db) => {
      // Step 3's list of pictures to make again: the user marked a line done ("đã xử lý") or skipped ("bỏ qua"). The
      // key names the line AND the picture picked then, so a new picture brings the line back.
      db.exec(`
        CREATE TABLE picture_redo_marks (
          video_id TEXT NOT NULL,
          mark_key TEXT NOT NULL,
          status TEXT NOT NULL,
          created_at TEXT NOT NULL,
          PRIMARY KEY (video_id, mark_key)
        );
      `);
    },
  },
  {
    id: 60,
    name: "threads_videos",
    up: (db) => {
      // "Threads → Video": a video being made from a saved post. Its cards (screenshots of the post and the parts and
      // comments picked for it, with the words on each) are a JSON array; the later steps add their own columns.
      db.exec(`
        CREATE TABLE threads_videos (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          post_id TEXT NOT NULL,
          mode TEXT NOT NULL DEFAULT 'screenshot',
          status TEXT NOT NULL DEFAULT 'draft',
          length_seconds INTEGER NOT NULL DEFAULT 60,
          cards_json TEXT NOT NULL DEFAULT '[]',
          captured_at TEXT,
          error TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE INDEX idx_threads_videos_user_post ON threads_videos (user_id, post_id);
      `);
    },
  },
  {
    id: 61,
    name: "threads_video_card_width",
    up: (db) => {
      // The width every card of a Threads video has, in per cent of the 9:16 picture (the cards' own places are in
      // cards_json). 90 is what the sample video does.
      db.exec(
        `ALTER TABLE threads_videos ADD COLUMN card_width REAL NOT NULL DEFAULT 90;`,
      );
    },
  },
  {
    id: 62,
    name: "threads_post_avatar",
    up: (db) => {
      // The author's profile picture (a link, or a copy kept on this computer), read together with the post.
      db.exec(`ALTER TABLE threads_posts ADD COLUMN avatar_url TEXT;`);
    },
  },
  {
    id: 63,
    name: "threads_post_media",
    up: (db) => {
      // The post's pictures and videos as a JSON array ({ kind, url, src }); image_urls_json keeps the stills.
      db.exec(`ALTER TABLE threads_posts ADD COLUMN media_json TEXT;`);
    },
  },
  {
    id: 64,
    name: "ai_queue",
    up: (db) => {
      // The AI calls waiting for Claude Desktop (Settings → AI source = "desktop"): a task puts its request here instead of
      // calling the API, the MCP tools hand it to Claude Desktop and take the answer back (server/services/ai/queue-repo.ts).
      db.exec(`
        CREATE TABLE ai_queue (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id),
          kind TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'pending',
          request_json TEXT NOT NULL,
          result_text TEXT,
          error TEXT,
          model_used TEXT,
          created_at TEXT NOT NULL,
          claimed_at TEXT,
          done_at TEXT
        );
        CREATE INDEX idx_ai_queue_user_status ON ai_queue(user_id, status, created_at);
      `);
    },
  },
  {
    id: 65,
    name: "threads_video_build",
    up: (db) => {
      // What the user chose for a Threads video (voice, backdrop, memes, closing) and the last video built from it.
      db.exec(`
        ALTER TABLE threads_videos ADD COLUMN settings_json TEXT;
        ALTER TABLE threads_videos ADD COLUMN result_json TEXT;
      `);
    },
  },
  {
    id: 66,
    name: "ai_queue_owner",
    up: (db) => {
      // The process that is waiting for a queued request: a server starting up cancels only the requests of processes that
      // are gone (another server on the same data — dev and prod, a build on a second port — keeps its own).
      db.exec(`ALTER TABLE ai_queue ADD COLUMN owner_pid INTEGER;`);
    },
  },
  {
    id: 67,
    name: "build_scores",
    up: (db) => {
      // A score per build (plan "tối ưu quy trình", giai đoạn 6): golden frames matched, open faults per step, rules
      // fighting — so a build is seen to be better or worse than the last, and a worse one is not handed over silently.
      db.exec(`
        CREATE TABLE IF NOT EXISTS build_scores (
          id TEXT PRIMARY KEY,
          video_id TEXT NOT NULL,
          rules_version INTEGER NOT NULL,
          built_at TEXT NOT NULL,
          metrics_json TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS build_scores_video ON build_scores (video_id, built_at);
      `);
    },
  },
  {
    id: 68,
    name: "voice_mood_voices",
    up: (db) => {
      // A voice's mood variants (30/11/2026): {mood: another voice profile id} — a line planned "excited" is read by the
      // voice cloned from an excited sample (VieNeu takes its way of reading from the sample).
      db.exec(`ALTER TABLE voice_profiles ADD COLUMN mood_voices_json TEXT;`);
    },
  },
  {
    id: 69,
    name: "project_setting_document",
    up: (db) => {
      // A project's setting (01/12/2026): a document of things typical of where its videos happen ("Đặc trưng Việt
      // Nam"); shot planning picks a few for each place instead of a second skill or the whole list in every prompt.
      db.exec(`ALTER TABLE projects ADD COLUMN setting_document_id TEXT;`);
    },
  },
  {
    id: 70,
    name: "video_setting_document",
    up: (db) => {
      // The setting belongs to the video, chosen with its genre (the user, 01/12/2026: "bối cảnh phải chọn ở bước tạo kịch
      // bản và dựng cảnh"): the script and the scene breakdown read it, not only shot planning. The project's column
      // (69) now keeps the last setting used there, offered first for the next new video.
      db.exec(`ALTER TABLE videos ADD COLUMN setting_document_id TEXT;`);
    },
  },
  {
    id: 71,
    name: "video_packaging",
    up: (db) => {
      // "Đóng gói" (01/12/2026): the latest titles + thumbnail briefs of a video (`script.package`), with the script
      // version they were made from. One row per video: a re-run replaces it.
      db.exec(`
        CREATE TABLE IF NOT EXISTS video_packaging (
          video_id TEXT PRIMARY KEY,
          version_id TEXT NOT NULL,
          result_json TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
      `);
    },
  },
  {
    id: 72,
    name: "retention_reports",
    up: (db) => {
      // "Giữ chân người xem" (01/12/2026): each audience-retention CSV exported from YouTube Studio for a video, parsed
      // into points, with the diagnosis made from it, so a report can be opened again.
      db.exec(`
        CREATE TABLE IF NOT EXISTS retention_reports (
          id TEXT PRIMARY KEY,
          video_id TEXT NOT NULL,
          file_name TEXT NOT NULL,
          duration_sec REAL NOT NULL,
          points_json TEXT NOT NULL,
          report_json TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS retention_reports_video ON retention_reports (video_id, created_at);
      `);
    },
  },
  {
    id: 73,
    name: "threads_post_video_score",
    up: (db) => {
      // "Can this post become a video?" (01/12/2026): the score the list sorts by (NULL = to work out again: the post's
      // words, numbers or comments changed) and the AI's rating of the post with its comments (tier 2).
      db.exec(`
        ALTER TABLE threads_posts ADD COLUMN video_score INTEGER;
        ALTER TABLE threads_posts ADD COLUMN video_rating_json TEXT;
      `);
    },
  },
  {
    id: 74,
    name: "threads_video_card_width_84",
    up: (db) => {
      // TikTok's safe area (2/12/2026, the user: "set the default to 84%"): TikTok cuts about a tenth of the width off
      // each side on tall phones, so a 90% card lost its corners. Videos still at the old default (90) move to 84; a
      // width set by hand to anything else stays.
      db.exec(
        `UPDATE threads_videos SET card_width = 84 WHERE card_width = 90;`,
      );
    },
  },
  {
    id: 75,
    name: "threads_post_video_score_rescore",
    up: (db) => {
      // A short line in a foreign language now counts as foreign (2/12/2026: an English post was kept as Vietnamese):
      // every post's score is worked out again (lazily), so the next load's filter sees them right.
      db.exec(`UPDATE threads_posts SET video_score = NULL;`);
    },
  },
  {
    id: 76,
    name: "capcut_templates",
    up: (db) => {
      // "Mẫu CapCut" (3/12/2026): CapCut templates rebuilt from their link as CapCut PC projects. Files (template.json,
      // preview, cover) live in data/capcut-templates/<id>/; a row per template a user added.
      db.exec(`
        CREATE TABLE IF NOT EXISTS capcut_templates (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          template_id TEXT NOT NULL,
          link TEXT NOT NULL,
          info_json TEXT NOT NULL,
          media_json TEXT NOT NULL,
          project_json TEXT,
          check_json TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS capcut_templates_user ON capcut_templates (user_id, created_at);
      `);
    },
  },
  {
    id: 77,
    name: "capcut_templates_draft",
    up: (db) => {
      // "Lưu bản nháp" (3/12/2026): the pictures picked for a template's slots, kept until the project is made.
      db.exec(`ALTER TABLE capcut_templates ADD COLUMN draft_json TEXT;`);
    },
  },
  {
    id: 78,
    name: "capcut_template_versions",
    up: (db) => {
      // Versions of a template's draft (4/12/2026): every "Lưu bản nháp" keeps the slots' picks + the voice, to restore.
      db.exec(`
        CREATE TABLE IF NOT EXISTS capcut_template_versions (
          id TEXT PRIMARY KEY,
          template_id TEXT NOT NULL REFERENCES capcut_templates(id) ON DELETE CASCADE,
          number INTEGER NOT NULL,
          work_json TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS capcut_template_versions_template ON capcut_template_versions (template_id, number);
      `);
    },
  },
  {
    id: 79,
    name: "capcut_templates_name",
    up: (db) => {
      // The user's own name for a template (4/12/2026): shown in place of CapCut's title, the CapCut project's name.
      db.exec(`ALTER TABLE capcut_templates ADD COLUMN name TEXT;`);
    },
  },
  {
    id: 80,
    name: "capcut_auto_builds",
    up: (db) => {
      // "Tạo template" (8/12/2026): 2 photos + a song laid in a learned style — the CapCut project made and its export.
      db.exec(`
        CREATE TABLE IF NOT EXISTS capcut_auto_builds (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          name TEXT NOT NULL,
          style TEXT NOT NULL,
          folder_name TEXT NOT NULL,
          request_json TEXT NOT NULL,
          info_json TEXT NOT NULL,
          video_path TEXT,
          created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS capcut_auto_builds_user ON capcut_auto_builds (user_id, created_at);
      `);
    },
  },
  {
    id: 81,
    name: "videos_code_style",
    up: (db) => {
      // A code video's drawing style (plan 2026-12-08-code-video-c): one of `shared/code-styles.ts`; null = the default.
      db.exec(`ALTER TABLE videos ADD COLUMN code_style TEXT;`);
    },
  },
  {
    id: 82,
    name: "code_worlds",
    up: (db) => {
      // A code video's worlds (plan 2026-12-08-code-video-d): each place painted once per drawing style, and the
      // figures module its characters are drawn with.
      db.exec(`
        CREATE TABLE IF NOT EXISTS code_worlds (
          id TEXT PRIMARY KEY,
          video_id TEXT NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
          key TEXT NOT NULL,
          code_style TEXT NOT NULL,
          json TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          UNIQUE (video_id, key, code_style)
        );
        CREATE TABLE IF NOT EXISTS code_figures (
          video_id TEXT NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
          code_style TEXT NOT NULL,
          source TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          PRIMARY KEY (video_id, code_style)
        );
      `);
    },
  },
  {
    id: 83,
    name: "code_scene_plans",
    up: (db) => {
      // A code video's film plan per scene (plan 2026-12-08-code-video-e): the AI's plan and the hash of what it was
      // planned from (narration words, the world's painting, the rules), so a change makes it stale.
      db.exec(`
        CREATE TABLE IF NOT EXISTS code_scene_plans (
          video_id TEXT NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
          scene_index INTEGER NOT NULL,
          plan_json TEXT NOT NULL,
          input_hash TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          PRIMARY KEY (video_id, scene_index)
        );
      `);
    },
  },
  {
    id: 84,
    name: "code_storyboards",
    up: (db) => {
      // A code video's storyboard per scene (plan 2026-12-10-code-video-storyboard): its shots, the hash of what they
      // were made from and when the user approved them. A world remembers the storyboards it was painted for.
      db.exec(`
        CREATE TABLE IF NOT EXISTS code_storyboards (
          video_id TEXT NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
          scene_index INTEGER NOT NULL,
          board_json TEXT NOT NULL,
          input_hash TEXT NOT NULL,
          approved_at TEXT,
          updated_at TEXT NOT NULL,
          PRIMARY KEY (video_id, scene_index)
        );
        ALTER TABLE code_worlds ADD COLUMN boards_json TEXT;
      `);
    },
  },
  {
    id: 85,
    name: "code_storyboard_sketches",
    up: (db) => {
      // A storyboard's sketches (the user, 12/12/2026): each shot drawn in SVG, kept with the key of the board it drew.
      db.exec(`
        CREATE TABLE IF NOT EXISTS code_storyboard_sketches (
          video_id TEXT NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
          scene_index INTEGER NOT NULL,
          board_key TEXT NOT NULL,
          sketches_json TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          PRIMARY KEY (video_id, scene_index)
        );
      `);
    },
  },
  {
    id: 86,
    name: "video_subtitles_off",
    up: (db) => {
      // A video whose exports and preview leave the narration's subtitles out (step 3's switch).
      db.exec(`ALTER TABLE videos ADD COLUMN subtitles_off INTEGER NOT NULL DEFAULT 0;`);
    },
  },
  {
    id: 87,
    name: "video_product_images",
    up: (db) => {
      // A sales video's product photos (step 2): added before the step can make anything, laid into the picture where the product shows.
      db.exec(`
        CREATE TABLE IF NOT EXISTS video_product_images (
          id TEXT PRIMARY KEY,
          video_id TEXT NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
          file_id TEXT NOT NULL,
          name TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_video_product_images_video ON video_product_images(video_id);
      `);
    },
  },
  {
    id: 88,
    name: "video_product_photo_plans",
    up: (db) => {
      // Which photo fills which place the scenes ask for, the photo as added when its background was taken out, and the
      // places themselves (what the AI read from the analyzed script).
      db.exec(`
        ALTER TABLE video_product_images ADD COLUMN slot INTEGER;
        ALTER TABLE video_product_images ADD COLUMN original_file_id TEXT;
        CREATE TABLE IF NOT EXISTS video_product_photo_plans (
          video_id TEXT PRIMARY KEY REFERENCES videos(id) ON DELETE CASCADE,
          version_id TEXT NOT NULL,
          plan_json TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);
    },
  },
  {
    id: 89,
    name: "video_product_image_reference",
    up: (db) => {
      // A reference photo: the user's own photo of the product (any background, a hand holding it is fine) that is attached to
      // the ChatGPT prompts so the clean cutouts keep the same product. It fills no place of the plan and is never laid in a shot.
      db.exec(`ALTER TABLE video_product_images ADD COLUMN reference INTEGER NOT NULL DEFAULT 0;`);
    },
  },
  {
    id: 90,
    name: "portable_paths",
    up: (db) => {
      // Paths kept in rows become relative to data/ ("system-sounds/x.mp3"), so a database copied to another machine needs no
      // rewrite. Rows written before hold the absolute path of the machine that wrote them; the part after ".../data/" is what stays.
      const foreign = /^(?:[A-Za-z]:)?\/(?:.*?\/)?(?:Sunbee-Studio\/)?data\/(.+)$/i;
      const relative = (file: string): string => {
        const slashed = file.replace(/\\/g, "/");
        const match = foreign.exec(slashed);
        return match ? match[1] : file;
      };
      const mapPaths = (value: unknown): unknown => {
        if (Array.isArray(value)) return value.map(mapPaths);
        if (value && typeof value === "object") {
          return Object.fromEntries(
            Object.entries(value).map(([key, item]) => [key, key === "path" && typeof item === "string" ? relative(item) : mapPaths(item)]),
          );
        }
        return value;
      };
      db.transaction(() => {
        const ops = db.prepare("SELECT id, op_json FROM edit_overrides").all() as { id: string; op_json: string }[];
        const setOp = db.prepare("UPDATE edit_overrides SET op_json = ? WHERE id = ?");
        for (const row of ops) {
          const next = JSON.stringify(mapPaths(JSON.parse(row.op_json)));
          if (next !== row.op_json) setOp.run(next, row.id);
        }
        const frames = db.prepare("SELECT id, frame_path FROM review_issues WHERE frame_path IS NOT NULL").all() as { id: string; frame_path: string }[];
        const setFrame = db.prepare("UPDATE review_issues SET frame_path = ? WHERE id = ?");
        for (const row of frames) if (relative(row.frame_path) !== row.frame_path) setFrame.run(relative(row.frame_path), row.id);
        const builds = db.prepare("SELECT id, video_path FROM capcut_auto_builds WHERE video_path IS NOT NULL").all() as { id: string; video_path: string }[];
        const setVideo = db.prepare("UPDATE capcut_auto_builds SET video_path = ? WHERE id = ?");
        for (const row of builds) if (relative(row.video_path) !== row.video_path) setVideo.run(relative(row.video_path), row.id);
      })();
    },
  },
  {
    id: 91,
    name: "video_captions",
    up: (db) => {
      // The post text (caption + hashtags) of a video, to copy under it on TikTok / Reels / Shorts (`script.caption`),
      // with the script version it was written from. One row per video: a re-run replaces it.
      db.exec(`
        CREATE TABLE IF NOT EXISTS video_captions (
          video_id TEXT PRIMARY KEY,
          version_id TEXT NOT NULL,
          result_json TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
      `);
    },
  },
];

export function runNumberedMigrations(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);
  renumberMovedMigrations(db);
  const applied = new Set(
    (
      db.prepare("SELECT id FROM schema_migrations").all() as { id: number }[]
    ).map((row) => row.id),
  );
  const record = db.prepare(
    "INSERT INTO schema_migrations (id, name, applied_at) VALUES (?, ?, ?)",
  );
  for (const migration of MIGRATIONS) {
    if (applied.has(migration.id)) continue;
    db.transaction(() => {
      migration.up(db);
      record.run(migration.id, migration.name, new Date().toISOString());
    })();
  }
}

/**
 * Two branches once shipped different migrations under the same ids (the
 * video-render ones were 30–32 on feature/sound-effects-module, 33–35 here).
 * A database that ran them under their old ids would otherwise skip this
 * branch's 30–32 and re-run 33–35 on tables it already has. So a record whose
 * name belongs to a migration with another id is moved to that id first —
 * freeing its old id for the migration that really owns it.
 */
/** Names a migration ran under on unmerged code before it got its final name. */
const FORMER_MIGRATION_NAMES: Record<string, string> = {
  edit_plan_video_renders: "video_render_tables",
};

function renumberMovedMigrations(db: Database.Database): void {
  const idByName = new Map(MIGRATIONS.map((m) => [m.name, m.id]));
  for (const [former, name] of Object.entries(FORMER_MIGRATION_NAMES)) {
    const id = idByName.get(name);
    if (id !== undefined) idByName.set(former, id);
  }
  const rows = db
    .prepare("SELECT id, name, applied_at FROM schema_migrations")
    .all() as {
    id: number;
    name: string;
    applied_at: string;
  }[];
  const moved = rows.filter((row) => {
    const id = idByName.get(row.name);
    return id !== undefined && id !== row.id;
  });
  if (moved.length === 0) return;
  const kept = new Set(
    rows.filter((row) => !moved.includes(row)).map((row) => row.id),
  );
  db.transaction(() => {
    const remove = db.prepare("DELETE FROM schema_migrations WHERE id = ?");
    const insert = db.prepare(
      "INSERT INTO schema_migrations (id, name, applied_at) VALUES (?, ?, ?)",
    );
    for (const row of moved) remove.run(row.id);
    for (const row of moved) {
      const id = idByName.get(row.name)!;
      if (!kept.has(id)) insert.run(id, row.name, row.applied_at);
    }
  })();
}
