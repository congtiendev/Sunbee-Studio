import { CAPCUT_SUPPORTED } from "../../services/capcut/support.js";
import type { EditPlanDiagnostic, EditPlanResponse } from "../../../shared/edit-plan.js";

/** The QA report's file name inside an exported project folder. */
export const QA_REPORT_FILE = "sunbee-qa-report.md";

const OWNER: Record<EditPlanDiagnostic["owner"], string> = {
  builder: "Bộ dựng",
  "scene-prompt": "Phân cảnh (prompt chia cảnh)",
  "image-prompt": "Prompt ảnh",
  asset: "Ảnh / tài nguyên",
  script: "Kịch bản",
  world: "Thế giới (video code)",
  film: "Kế hoạch phim (video code)",
};
const SEVERITY: Record<EditPlanDiagnostic["severity"], string> = { error: "Lỗi", warning: "Cảnh báo", info: "Ghi chú" };

const where = (d: EditPlanDiagnostic) =>
  [d.sceneIndex !== undefined ? `cảnh ${d.sceneIndex}` : "", d.shotOrder !== undefined ? `shot ${d.shotOrder}` : "", d.atMs !== undefined ? `${(d.atMs / 1000).toFixed(2)}s` : ""]
    .filter(Boolean)
    .join(" · ") || "toàn video";

/**
 * The QA report written next to an exported CapCut project: what the builder
 * fixed on its own, what it couldn't (and who has to act — a new asset, a better
 * scene breakdown), and what nobody has checked yet (the real CapCut export).
 */
export function qaReportMarkdown(plan: EditPlanResponse, project: { folderName: string; builtAt: Date }): string {
  const fixed = plan.diagnostics.filter((d) => d.autoFixed);
  const open = plan.diagnostics.filter((d) => !d.autoFixed);
  const count = (severity: EditPlanDiagnostic["severity"]) => open.filter((d) => d.severity === severity).length;
  const lines = [
    `# Báo cáo kiểm tra — ${project.folderName}`,
    "",
    `Dựng lúc ${project.builtAt.toLocaleString("vi-VN")} · ${(plan.timeline.durationMs / 1000).toFixed(1)} giây · ${plan.scenes.length} cảnh · ${
      plan.estimatedTiming ? "thời lượng ƯỚC TÍNH (chưa đủ giọng đọc)" : "thời lượng theo giọng đọc thật"
    }`,
    "",
    `Còn mở: **${count("error")} lỗi**, ${count("warning")} cảnh báo, ${count("info")} ghi chú. Bộ dựng tự sửa: ${fixed.length}.`,
    "",
    `Bản này là bản xem thử: đã kiểm tra tự động trên timeline, chưa ai duyệt ${CAPCUT_SUPPORTED ? "bản CapCut" : "bản MP4"} xuất thật.`,
    "",
  ];
  const byOwner = new Map<string, EditPlanDiagnostic[]>();
  for (const d of open) byOwner.set(d.owner, [...(byOwner.get(d.owner) ?? []), d]);
  for (const [owner, items] of byOwner) {
    lines.push(`## Cần xử lý — ${OWNER[owner as EditPlanDiagnostic["owner"]]}`, "", "| Mức | Quy tắc | Ở đâu | Nội dung |", "| --- | --- | --- | --- |");
    for (const d of items.sort((a, b) => (a.sceneIndex ?? 0) - (b.sceneIndex ?? 0))) {
      lines.push(`| ${SEVERITY[d.severity]} | ${d.ruleId} | ${where(d)} | ${d.message.replace(/\|/g, "/")} |`);
    }
    lines.push("");
  }
  if (fixed.length) {
    lines.push("## Bộ dựng đã tự sửa", "", "| Quy tắc | Ở đâu | Nội dung |", "| --- | --- | --- |");
    for (const d of fixed) lines.push(`| ${d.ruleId} | ${where(d)} | ${d.message.replace(/\|/g, "/")} |`);
    lines.push("");
  }
  lines.push(
    "## Mức tương đồng của bản xem trước (scripts/edit-plan-preview.ts)",
    "",
    "| Khía cạnh | Mức | Ghi chú |",
    "| --- | --- | --- |",
    "| Hình học (vị trí, cỡ, lớp, thời điểm) | Giống | Đọc chính timeline mà bộ xuất CapCut dùng. |",
    "| Chữ | Gần đúng | Bản xem trước dùng Arial, CapCut dùng phông thư viện (Coiny); độ rộng chữ ước lượng — duyệt các shot chữ dài trên bản xuất. |",
    "| Chuyển động | Gần đúng | Keyframe nội suy tuyến tính; hiệu ứng vào/ra của CapCut (nếu có) không vẽ. |",
    "| Chuyển cảnh, hiệu ứng | Không vẽ | Chỉ có trong bản CapCut. |",
    "| Âm thanh | Không kiểm tra bằng tai | Mức hiệu ứng âm thanh chỉnh theo số đo (ffmpeg), chưa nghe duyệt. |",
    "",
  );
  if (plan.warnings.length) {
    lines.push("## Cảnh báo khi dựng", "");
    for (const w of plan.warnings) lines.push(`- ${w.code}${w.sceneIndex !== undefined ? ` (cảnh ${w.sceneIndex})` : ""}${w.detail ? `: ${w.detail.slice(0, 100)}` : ""}`);
    lines.push("");
  }
  return lines.join("\n");
}
