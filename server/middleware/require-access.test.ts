// Run: npx tsx --test server/middleware/require-access.test.ts
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { NextFunction, Request, Response } from "express";

// A scratch data dir under data/scratch: never the real data/, nothing on C:.
mkdirSync(join(process.cwd(), "data", "scratch"), { recursive: true });
const dir = mkdtempSync(join(process.cwd(), "data", "scratch", "require-access-"));
process.env.SUNBEE_DATA_DIR = dir;
const { getDb } = await import("../services/db/client.js");
const { createUser } = await import("../services/db/users-repo.js");
const { createProject } = await import("../services/db/projects-repo.js");
const { createCategory } = await import("../services/db/categories-repo.js");
const { createVideo } = await import("../services/db/videos-repo.js");
const { requireVideoAccess } = await import("./require-access.js");

after(() => {
  getDb().close();
  rmSync(dir, { recursive: true, force: true });
});

const owner = createUser("access-a@test.local", "A", "password-123");
const other = createUser("access-b@test.local", "B", "password-123");
const mine = createVideo(owner.id, createCategory(owner.id, createProject(owner.id, "P").id, "C").id, "mine");
const theirs = createVideo(other.id, createCategory(other.id, createProject(other.id, "P").id, "C").id, "theirs");

/** Runs the middleware on a request; true when it let the request through. */
function passes(body: unknown, query: Record<string, unknown>): boolean {
  let through = false;
  let code = 200;
  const req = { body, query, user: { id: owner.id, role: "user" } } as unknown as Request;
  const res = {
    status(c: number) {
      code = c;
      return this;
    },
    json() {
      return this;
    },
  } as unknown as Response;
  requireVideoAccess(req, res, (() => (through = true)) as NextFunction);
  return through && code === 200;
}

void test("a video named in the query is checked even when the body names one the user may open", () => {
  assert.equal(passes({ videoId: mine.id }, { videoId: mine.id }), true);
  assert.equal(passes({ videoId: mine.id }, { videoId: theirs.id }), false);
  assert.equal(passes({ videoId: theirs.id }, { videoId: mine.id }), false);
  assert.equal(passes(undefined, { videoId: theirs.id }), false);
  assert.equal(passes(undefined, {}), true);
});
