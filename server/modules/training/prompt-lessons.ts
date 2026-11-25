import { readFile } from "node:fs/promises";
import type {
  PromptLessonLearnRequest,
  PromptLessonLearnResponse,
  PromptLessonSource,
  PromptLessonVersion,
  User,
} from "../../../shared/types.js";
import { hasProviderKey, runTask, taskContextFor } from "../../services/ai/task.js";
import { getFileForUser } from "../../services/storage/files.js";
import {
  currentPromptLessons,
  getPromptLessonVersion,
  savePromptLessonVersion,
} from "./prompt-lessons-repo.js";
import { learnPromptLessonTask } from "./tasks/learn-prompt-lesson.js";

/** Largest image sent to the AI along with a report. */
const MAX_REPORT_IMAGE_BYTES = 8 * 1024 * 1024;

async function imageDataUrl(user: User, fileId: string): Promise<string | undefined> {
  const file = getFileForUser(user.id, user.role === "admin", fileId);
  if (!file || !file.mime.startsWith("image/") || file.size > MAX_REPORT_IMAGE_BYTES) return undefined;
  const buffer = await readFile(file.absolutePath);
  return `data:${file.mime};base64,${buffer.toString("base64")}`;
}

/**
 * Teaches the image-prompt writer from one case. A report is saved straight
 * away (the user said it's wrong); a hand edit only proposes, since the user
 * may have changed the prompt for reasons that aren't a rule — they confirm
 * with `saveLessons`.
 */
export async function learnFromCase(
  user: User,
  req: PromptLessonLearnRequest,
): Promise<PromptLessonLearnResponse> {
  const isEdit = typeof req.editedPrompt === "string";
  if (!req.description?.trim() || !req.prompt?.trim()) {
    throw new Error("Thiếu mô tả hoặc prompt.");
  }
  if (!isEdit && !req.reason?.trim()) throw new Error("Hãy ghi lý do ảnh/prompt bị sai.");
  const ctx = taskContextFor(user.id);
  if (!hasProviderKey(ctx, req.provider)) {
    throw new Error(`Chưa thiết lập API key cho ${req.provider}.`);
  }
  const image = req.imageFileId ? await imageDataUrl(user, req.imageFileId) : undefined;
  const output = await runTask(
    learnPromptLessonTask,
    {
      currentLessons: currentPromptLessons(user.id),
      description: req.description,
      sceneContext: req.sceneContext,
      prompt: req.prompt,
      reason: req.reason?.trim() || undefined,
      editedPrompt: req.editedPrompt,
      image,
      provider: req.provider,
      model: req.model,
      effort: req.effort,
    },
    ctx,
  );
  if (!req.apply || !output.changed) return output;
  const source: PromptLessonSource = isEdit
    ? { kind: "edit", description: req.description, prompt: req.prompt, editedPrompt: req.editedPrompt! }
    : {
        kind: "report",
        description: req.description,
        prompt: req.prompt,
        reason: req.reason!.trim(),
        withImage: Boolean(image),
      };
  const version = savePromptLessonVersion(user.id, {
    lessons: output.lessons,
    summary: output.summary,
    source,
  });
  return { ...output, version };
}

export function saveLessons(
  user: User,
  input: { lessons: unknown; summary: unknown; source: unknown },
): PromptLessonVersion {
  const source = input.source as PromptLessonSource | undefined;
  if (
    !Array.isArray(input.lessons) ||
    !input.lessons.every((l) => typeof l === "string") ||
    !source ||
    (source.kind !== "edit" && source.kind !== "report")
  ) {
    throw new Error("Dữ liệu bài học không hợp lệ.");
  }
  return savePromptLessonVersion(user.id, {
    lessons: input.lessons as string[],
    summary: typeof input.summary === "string" ? input.summary : "",
    source,
  });
}

/** Brings an older version back as a new one (history is never rewritten). */
export function restoreLessons(user: User, versionId: string): PromptLessonVersion {
  const old = getPromptLessonVersion(user.id, versionId);
  if (!old) throw new Error("Không tìm thấy phiên bản.");
  return savePromptLessonVersion(user.id, {
    lessons: old.lessons,
    summary: `Khôi phục phiên bản v${old.version}.`,
    source: { kind: "restore", fromVersionId: old.id },
  });
}
