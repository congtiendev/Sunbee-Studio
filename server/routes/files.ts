import { Router } from "express";
import { requireAuth } from "../middleware/require-auth.js";
import { getFileForUser } from "../services/storage/files.js";

const router = Router();

router.get("/:id", requireAuth, (req, res) => {
  const file = getFileForUser(
    req.user!.id,
    req.user!.role === "admin",
    req.params.id as string,
  );
  if (!file) {
    res.status(404).json({ error: "Không tìm thấy file." });
    return;
  }
  res.setHeader("Content-Type", file.mime);
  // `?download=<name>` saves the file under that name (path and control characters dropped) instead of showing it.
  const asked =
    typeof req.query.download === "string"
      ? req.query.download.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "").trim()
      : "";
  res.setHeader(
    "Content-Disposition",
    asked
      ? `attachment; filename*=UTF-8''${encodeURIComponent(asked.slice(0, 120))}`
      : `inline; filename*=UTF-8''${encodeURIComponent(file.originalName)}`,
  );
  res.sendFile(file.absolutePath);
});

export default router;
