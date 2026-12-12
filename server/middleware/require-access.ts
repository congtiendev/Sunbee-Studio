import type { NextFunction, Request, Response } from "express";
import { canAccessVideo } from "../services/db/videos-repo.js";

/**
 * Rejects a request that names a video (`videoId` in the body or query) the
 * signed-in user may not work on — so an id from someone else's account can't
 * pull their project's documents into an AI prompt or attach work to their video.
 * `videoId` stays optional: requests without one pass through.
 *
 * Mount after `requireAuth` and after any body parser the route uses (e.g. multer).
 */
export function requireVideoAccess(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  // Every id named is checked: a route may read the query's while the body names another video.
  const named = [
    (req.body as { videoId?: unknown } | undefined)?.videoId,
    req.query.videoId,
  ].filter((id) => id !== undefined && id !== null && id !== "");
  const admin = req.user!.role === "admin";
  if (
    named.some(
      (id) => typeof id !== "string" || !canAccessVideo(req.user!.id, admin, id),
    )
  ) {
    res.status(404).json({ error: "Không tìm thấy video." });
    return;
  }
  next();
}
