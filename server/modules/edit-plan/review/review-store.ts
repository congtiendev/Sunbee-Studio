import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type {
  EditReviewPictureNote,
  EditReviewProposal,
} from "../../../../shared/edit-plan.js";
import type { EditOp } from "../../../../shared/edit-overrides.js";
import { dataDir } from "../../../env.js";

/**
 * What the AI's look at a video's builds keeps between builds, one JSON file per video: the fixes waiting for the
 * user's yes (switch "AI tự sửa" off), the fixes the user said no to (never proposed again), and the problems only a
 * new picture can fix (kept while the shot's pictures stay the same; the user can send them to step 2).
 */

/** A proposal as kept: what the user is shown, and what saying yes does. */
export interface PendingFix extends EditReviewProposal {
  /** The edit to save (null: the fix only takes an earlier review fix back). */
  op: EditOp | null;
  /** Earlier review edits to forget (taken back, or replaced by `op`). */
  undo: string[];
  /** The fix in the reviewer's history words. */
  history: string;
}

export interface PendingReview {
  round: number;
  /** The scenes the build was of: the rebuild after a yes builds the same ones. */
  range: { fromScene: number; toScene: number };
  at: string;
  fixes: PendingFix[];
}

/** A picture note as kept: also the shot's picked pictures when it was noted (a new picture there retires it). */
export interface StoredPictureNote extends EditReviewPictureNote {
  picks: string;
}

export interface ReviewStore {
  pending: PendingReview | null;
  /** Fixes the user said no to: the reviewer is told, and the same edit is never proposed again. */
  declined: { text: string; op: EditOp | null }[];
  pictures: StoredPictureNote[];
}

const EMPTY: ReviewStore = { pending: null, declined: [], pictures: [] };
/** The user's no's kept for the reviewer (the newest). */
const DECLINED_KEPT = 60;

const storeFile = (videoId: string) =>
  join(dataDir(), "cache", "review", `${videoId.replace(/[^\w-]/g, "")}.json`);

export async function readReviewStore(videoId: string): Promise<ReviewStore> {
  try {
    const parsed = JSON.parse(
      await readFile(storeFile(videoId), "utf8"),
    ) as Partial<ReviewStore>;
    return {
      pending: parsed.pending ?? null,
      declined: parsed.declined ?? [],
      pictures: parsed.pictures ?? [],
    };
  } catch {
    return { ...EMPTY, declined: [], pictures: [] };
  }
}

export async function writeReviewStore(
  videoId: string,
  store: ReviewStore,
): Promise<void> {
  const file = storeFile(videoId);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(
    file,
    JSON.stringify(
      { ...store, declined: store.declined.slice(-DECLINED_KEPT) },
      null,
      2,
    ),
  );
}

/** A stable id for a note or a proposal, from what it is about. */
export function reviewId(...parts: (string | number)[]): string {
  return createHash("sha1").update(parts.join("|")).digest("hex").slice(0, 12);
}

/** An edit without its stored fields, for comparing. */
export const opKey = (op: EditOp | null) =>
  op
    ? JSON.stringify({
        ...op,
        id: undefined,
        createdAt: undefined,
        source: undefined,
      })
    : "";

/**
 * What a fix is about, without its numbers: a no to it covers the same fix with slightly other numbers too (a box a
 * few % off, a sound moved 0.1 s further) — test 23/11. Empty: an edit that isn't one.
 */
export function ideaKey(op: EditOp | null): string {
  const file = (path: string) => path.replace(/\\/g, "/").toLowerCase();
  switch (op?.kind) {
    case "shot.drop":
      return `drop|${op.sceneIndex}|${op.shotOrder}`;
    case "layer.box":
      return `box|${op.sceneIndex}|${op.shotOrder}|${op.assetId}`;
    case "layer.flip":
      return `flip|${op.sceneIndex}|${op.shotOrder}|${op.assetId}`;
    case "sfx.remove":
      return `remove|${file(op.target.path)}|${op.target.anchor.cueId}`;
    case "sfx.move":
      return `move|${file(op.target.path)}|${op.target.anchor.cueId}`;
    case "sfx.add":
      return `add|${file(op.sound.path)}|${op.anchor.cueId}`;
    default:
      return op ? opKey(op) : "";
  }
}

/** What the user is shown of a kept note. */
export const pictureView = ({
  picks: _picks,
  ...note
}: StoredPictureNote): EditReviewPictureNote => note;
export const proposalView = ({
  op: _op,
  undo: _undo,
  history: _history,
  ...fix
}: PendingFix): EditReviewProposal => fix;
