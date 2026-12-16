import type { RequestHandler } from "express";

/**
 * Sunbee drives CapCut desktop on Windows only (launcher, export, template cache). Elsewhere the features that need it
 * are off: their routes answer 501 and the frontend hides them (`/api/health` → `capcut`). What only borrows CapCut's
 * name (fonts and pictures already in data/, the draft naming of exported files) stays on.
 */
export const CAPCUT_SUPPORTED = process.platform === "win32";

export const CAPCUT_OFF_MESSAGE = "Chức năng CapCut chỉ chạy trên Windows nên đã được tắt trên máy này.";

export const requireCapcut: RequestHandler = (_req, res, next) => {
  if (CAPCUT_SUPPORTED) next();
  else res.status(501).json({ error: CAPCUT_OFF_MESSAGE });
};
