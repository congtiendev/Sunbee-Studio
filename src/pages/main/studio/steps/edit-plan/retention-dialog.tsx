import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { RunCursors, type RunJob } from "../../run-cursors";
import { useLocale, useTranslations } from "@/i18n";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils";
import type { RetentionReport, RetentionReportSummary } from "@shared/retention";
import type { ApexOptions } from "apexcharts";
import { useEffect, useRef, useState } from "react";
import ReactApexChart from "react-apexcharts";
import { formatClock } from "../script/format-clock";

const PRIMARY_BUTTON =
  "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md bg-[#2D8CEB] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#3D9BF5] disabled:cursor-not-allowed disabled:opacity-40";
const CARD = "rounded-lg border border-[#2E2E2E] bg-[#1B1B1B] p-3";
/** Scene numbers on the chart only while they stay readable. */
const MAX_SCENE_LABELS = 30;
/** The job of reading the viewer-retention report, for the agent cursors. */
const RETENTION_JOBS: RunJob[] = [{ id: "retention", name: "Analyst", member: 2, targets: ["[data-run=retention]"] }];

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Seconds from "590", "9:50" or "1:02:03"; null when it isn't one. */
function parseDuration(text: string): number | null {
  const s = text.trim();
  if (!s) return null;
  if (/^\d+([.,]\d+)?$/.test(s)) return Number(s.replace(",", "."));
  const parts = s.split(":").map(Number);
  if (parts.length < 2 || parts.length > 3 || parts.some((n) => !Number.isFinite(n))) return null;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

/**
 * "Giữ chân người xem": the person uploads the audience-retention CSV YouTube Studio exports for this video; the server
 * reads it and names ONE problem (hook leak, a cliff, the slide, or the packaging) with the step that fixes it. The
 * curve is drawn with the scenes of the last build marked. Every report is kept and can be opened again.
 */
export default function RetentionDialog({
  open,
  onOpenChange,
  videoId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  videoId: string;
}) {
  const t = useTranslations("videoStudio.editPlan.retention");
  const locale = useLocale();
  const [reports, setReports] = useState<RetentionReportSummary[]>([]);
  const [planDuration, setPlanDuration] = useState<number | null>(null);
  const [report, setReport] = useState<RetentionReport | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [durationText, setDurationText] = useState("");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    apiClient.retention
      .list(videoId)
      .then(async (res) => {
        if (!active) return;
        setReports(res.reports);
        setPlanDuration(res.planDurationSec);
        const latest = res.reports[0];
        if (latest) {
          const full = await apiClient.retention.get(videoId, latest.id);
          if (active) setReport((now) => now ?? full);
        }
      })
      .catch((err) => active && setError(errorMessage(err)));
    return () => {
      active = false;
    };
  }, [open, videoId]);

  const typedDuration = parseDuration(durationText);
  const durationBad = durationText.trim() !== "" && (typedDuration === null || typedDuration <= 0);

  const upload = async () => {
    if (!file || durationBad) return;
    setWorking(true);
    setError(null);
    try {
      const csv = await file.text();
      const made = await apiClient.retention.upload({
        videoId,
        fileName: file.name,
        csv,
        ...(typedDuration ? { durationSec: typedDuration } : {}),
      });
      setReport(made);
      setReports((prev) => [{ id: made.id, fileName: made.fileName, createdAt: made.createdAt, problem: made.diagnosis.problem }, ...prev]);
      setFile(null);
      if (fileInput.current) fileInput.current.value = "";
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setWorking(false);
    }
  };

  const openReport = async (id: string) => {
    setError(null);
    try {
      setReport(await apiClient.retention.get(videoId, id));
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const remove = async (id: string) => {
    try {
      await apiClient.retention.delete(videoId, id);
      setReports((prev) => prev.filter((r) => r.id !== id));
      if (report?.id === id) setReport(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const when = (iso: string) => new Date(iso).toLocaleString(locale, { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });

  return (
    <Dialog open={open} onOpenChange={(next) => !working && onOpenChange(next)}>
      {/* The workspace's dark look whatever the app's theme. */}
      <DialogContent className="dark flex max-h-[90vh] flex-col gap-0 overflow-hidden border-[#2A2A2A]! bg-[#121212]! p-0 text-[#D4D4D4] sm:max-w-[min(1100px,95vw)]">
        <div className="shrink-0 border-b border-[#2A2A2A] py-3 ps-4 pe-14">
          <DialogTitle className="text-sm font-semibold text-[#F2F2F2]">{t("title")}</DialogTitle>
          <DialogDescription className="mt-0.5 text-xs text-[#8A8A8A]">{t("description")}</DialogDescription>
        </div>

        <div className="custom-scrollbar min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          {/* Upload */}
          <div className={cn(CARD, "space-y-2")}>
            <p className="text-xs leading-relaxed text-[#B5B5B5]">{t("howTo")}</p>
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex flex-col gap-1 text-[11px] text-[#8A8A8A]">
                {t("file")}
                <input
                  ref={fileInput}
                  type="file"
                  accept=".csv,text/csv,text/plain"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                  className="max-w-72 text-xs text-[#D4D4D4] file:me-2 file:cursor-pointer file:rounded-md file:border-0 file:bg-[#2A2A2A] file:px-2.5 file:py-1.5 file:text-xs file:font-semibold file:text-[#E5E5E5] hover:file:bg-[#353535]"
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px] text-[#8A8A8A]">
                {t("duration")}
                <input
                  type="text"
                  inputMode="numeric"
                  value={durationText}
                  onChange={(e) => setDurationText(e.target.value)}
                  placeholder={planDuration ? t("durationFromPlan", { time: formatClock(planDuration) }) : t("durationPlaceholder")}
                  className={cn(
                    "h-8 w-44 rounded-md border bg-[#151515] px-2 text-xs text-[#E5E5E5] outline-none placeholder:text-[#666] focus:border-[#2D8CEB]",
                    durationBad ? "border-[#E5484D]" : "border-[#333]",
                  )}
                />
              </label>
              <button type="button" data-run="retention" className={PRIMARY_BUTTON} disabled={!file || durationBad || working} onClick={() => void upload()}>
                {working && <Spinner />}
                {t("read")}
              </button>
            </div>
            {!planDuration && <p className="text-[11px] text-[#F5C76A]">{t("noPlan")}</p>}
            {error && <p className="text-xs text-[#FF8A8E]">{error}</p>}
          </div>

          {/* Earlier reports */}
          {reports.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-[#8A8A8A]">{t("earlier")}</span>
              {reports.map((r) => (
                <span
                  key={r.id}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full py-0.5 ps-2.5 pe-1 text-[11px]",
                    report?.id === r.id ? "bg-[#2D8CEB]/20 text-[#E5E5E5] ring-1 ring-[#2D8CEB]/60" : "bg-[#222] text-[#B5B5B5]",
                  )}
                >
                  <button type="button" className="cursor-pointer" onClick={() => void openReport(r.id)} title={r.fileName}>
                    {when(r.createdAt)} · {t(`problems.${r.problem}`)}
                  </button>
                  <button
                    type="button"
                    aria-label={t("delete")}
                    title={t("delete")}
                    className="cursor-pointer rounded-full px-1 text-[#8A8A8A] hover:text-[#FF8A8E]"
                    onClick={() => void remove(r.id)}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}

          {report ? <ReportView report={report} /> : reports.length === 0 && <p className="py-6 text-center text-xs text-[#8A8A8A]">{t("empty")}</p>}
        </div>
        <RunCursors running={working} jobs={RETENTION_JOBS} />
      </DialogContent>
    </Dialog>
  );
}

function ReportView({ report }: { report: RetentionReport }) {
  const t = useTranslations("videoStudio.editPlan.retention");
  const d = report.diagnosis;
  const cliff = d.cliff !== undefined ? d.cliffs[d.cliff] : undefined;

  const headline =
    d.problem === "hook"
      ? t("diagnosis.hook", { loss: d.hookLossPct, sec: Math.round(d.hookEndSec) })
      : d.problem === "cliff" && cliff
        ? cliff.sceneIndex !== undefined
          ? t("diagnosis.cliff", { time: formatClock(cliff.fromSec), drop: cliff.dropPct, secs: Math.round(cliff.toSec - cliff.fromSec), scene: cliff.sceneIndex })
          : t("diagnosis.cliffNoScene", { time: formatClock(cliff.fromSec), drop: cliff.dropPct, secs: Math.round(cliff.toSec - cliff.fromSec) })
        : d.problem === "slide"
          ? t("diagnosis.slide", { rate: d.slidePerMin })
          : t("diagnosis.packaging");
  const change =
    d.problem === "cliff" && cliff
      ? cliff.sceneIndex !== undefined
        ? t("change.cliff", { scene: cliff.sceneIndex })
        : t("change.cliffNoScene", { time: formatClock(cliff.fromSec) })
      : t(`change.${d.problem}`);

  const options: ApexOptions = {
    chart: { type: "area", height: 280, toolbar: { show: false }, zoom: { enabled: false }, background: "transparent", fontFamily: "inherit", animations: { enabled: false } },
    theme: { mode: "dark" },
    colors: ["#4BA3FF"],
    stroke: { curve: "straight", width: 2 },
    fill: { type: "gradient", gradient: { opacityFrom: 0.35, opacityTo: 0 } },
    dataLabels: { enabled: false },
    grid: { borderColor: "#262626", xaxis: { lines: { show: false } } },
    xaxis: {
      type: "numeric",
      min: 0,
      max: report.durationSec,
      tickAmount: 10,
      labels: { formatter: (v: string) => formatClock(Number(v)), style: { colors: "#8A8A8A", fontSize: "11px" } },
      axisBorder: { show: false },
      axisTicks: { show: false },
    },
    yaxis: {
      min: 0,
      labels: { formatter: (v: number) => `${Math.round(v)}%`, style: { colors: "#8A8A8A", fontSize: "11px" } },
    },
    tooltip: {
      theme: "dark",
      x: { formatter: (v: number) => formatClock(v) },
      y: { formatter: (v: number) => `${v.toFixed(1)}%` },
    },
    annotations: {
      xaxis: [
        { x: 0, x2: d.hookEndSec, fillColor: "#F5B83D", opacity: 0.08, borderColor: "transparent", label: { text: t("chart.hook"), borderColor: "transparent", style: { background: "transparent", color: "#F5C76A", fontSize: "10px" } } },
        ...report.scenes.map((s) => ({
          x: s.startSec,
          borderColor: "#3A3A3A",
          strokeDashArray: 3,
          ...(report.scenes.length <= MAX_SCENE_LABELS
            ? { label: { text: String(s.sceneIndex), orientation: "horizontal", borderColor: "transparent", style: { background: "transparent", color: "#6E6E6E", fontSize: "9px" } } }
            : {}),
        })),
        ...d.cliffs.map((c) => ({
          x: c.fromSec,
          x2: c.toSec,
          fillColor: "#E5484D",
          opacity: c.significant ? 0.3 : 0.12,
          borderColor: "transparent",
        })),
      ],
    },
  };
  const series = [{ name: t("chart.series"), data: report.points.map((p) => [p.sec, p.pct] as [number, number]) }];

  return (
    <div className="space-y-3">
      {/* The one problem and the one change */}
      <div className={cn("space-y-1.5 rounded-lg p-3", d.problem === "packaging" ? "bg-[#2D8CEB]/10" : "bg-[#E5484D]/10")}>
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn("text-[13px] font-semibold", d.problem === "packaging" ? "text-[#7DB9F5]" : "text-[#FF9DA0]")}>{headline}</span>
          <span className="rounded-full bg-[#2A2A2A] px-2 py-0.5 text-[10px] font-semibold text-[#D4D4D4]">{t(`owner.${d.owner}`)}</span>
        </div>
        <p className="text-xs leading-relaxed text-[#D4D4D4]">{change}</p>
        {d.problem === "cliff" && cliff?.narration && <p className="text-xs leading-relaxed text-[#B5B5B5] italic">“{cliff.narration}”</p>}
        {d.problem === "slide" && d.longScenes && d.longScenes.length > 0 && (
          <ul className="space-y-1 pt-1">
            {d.longScenes.map((s) => (
              <li key={s.sceneIndex} className="text-xs leading-relaxed text-[#C8C8C8]">
                <span className="font-semibold text-[#E5E5E5]">{t("sceneAt", { scene: s.sceneIndex, time: formatClock(s.startSec), secs: Math.round(s.durationSec) })}</span>
                {s.narration && <span className="text-[#9A9A9A]"> — {s.narration}</span>}
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* The numbers */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <div className={CARD}>
          <p className="text-[11px] text-[#8A8A8A]">{t("stats.hook", { sec: Math.round(d.hookEndSec) })}</p>
          <p className={cn("text-lg font-semibold tabular-nums", d.hookHealthy ? "text-[#7DD3A0]" : "text-[#FF9DA0]")}>{d.hookLossPct}%</p>
          <p className="text-[10.5px] text-[#6E6E6E]">{t("stats.hookAim")}</p>
        </div>
        <div className={CARD}>
          <p className="text-[11px] text-[#8A8A8A]">{t("stats.slide", { from: formatClock(d.middle.fromSec), to: formatClock(d.middle.toSec) })}</p>
          <p className={cn("text-lg font-semibold tabular-nums", d.slideFlat ? "text-[#7DD3A0]" : "text-[#F5C76A]")}>{t("stats.perMin", { rate: d.slidePerMin })}</p>
          <p className="text-[10.5px] text-[#6E6E6E]">{t("stats.slideAim")}</p>
        </div>
        <div className={CARD}>
          <p className="text-[11px] text-[#8A8A8A]">{t("stats.length")}</p>
          <p className="text-lg font-semibold text-[#E5E5E5] tabular-nums">{formatClock(report.durationSec)}</p>
          <p className="text-[10.5px] text-[#6E6E6E]">{t(`durationFrom.${report.durationFrom}`)}</p>
        </div>
      </div>

      <div className={CARD}>
        <ReactApexChart options={options} series={series} type="area" height={280} />
        <p className="text-[10.5px] text-[#6E6E6E]">{report.scenes.length > 0 ? t("chart.legend") : t("chart.noScenes")}</p>
        {report.scenesScaled && <p className="text-[10.5px] text-[#F5C76A]">{t("chart.scaled")}</p>}
      </div>

      {/* The steepest drops */}
      <div className={cn(CARD, "space-y-2")}>
        <p className="text-[11px] font-semibold tracking-wide text-[#8A8A8A] uppercase">{t("cliffs")}</p>
        {d.cliffs.length === 0 ? (
          <p className="text-xs text-[#8A8A8A]">{t("noCliffs")}</p>
        ) : (
          d.cliffs.map((c) => (
            <div key={c.fromSec} className="space-y-0.5 rounded-md bg-[#151515] p-2.5">
              <p className="text-xs">
                <span className="font-semibold text-[#E5E5E5] tabular-nums">
                  {formatClock(c.fromSec)}–{formatClock(c.toSec)}
                </span>
                <span className={cn("ms-2", c.significant ? "text-[#FF9DA0]" : "text-[#9A9A9A]")}>{t("cliffDrop", { drop: c.dropPct, rate: c.ratePerSec })}</span>
                {c.sceneIndex !== undefined && <span className="ms-2 text-[#7DB9F5]">{t("scene", { scene: c.sceneIndex })}</span>}
                {!c.significant && <span className="ms-2 text-[10.5px] text-[#6E6E6E]">{t("mild")}</span>}
              </p>
              {c.narration && <p className="text-xs leading-relaxed text-[#9A9A9A]">{c.narration}</p>}
            </div>
          ))
        )}
      </div>

      {report.readNotes.length > 0 && (
        <p className="text-[10.5px] leading-relaxed text-[#6E6E6E]">
          {report.fileName} — {report.readNotes.join(" ")}
        </p>
      )}
    </div>
  );
}
