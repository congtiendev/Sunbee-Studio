import type { RetentionPoint } from "../../../shared/retention.js";

/**
 * Reads the audience-retention CSV YouTube Studio exports (Analytics → Engagement → audience retention → download), in
 * any language or version it was seen in: the header names differ ("Video position (%)", "Absolute audience retention
 * (%)", "Vị trí video", "Tỷ lệ giữ chân người xem tuyệt đối"…), the delimiter may be `,` `;` or a tab, numbers may use a
 * decimal comma, positions may be percents, fractions, seconds or mm:ss, values percents or fractions. Garbage is
 * refused with a Vietnamese message (`RetentionCsvError`), never guessed into a curve.
 */

export class RetentionCsvError extends Error {}

export interface ParsedRetention {
  /** Position as a share of the video (0–1), or seconds when the file gives time. */
  rows: { at: number; pct: number }[];
  /** "share": `at` is 0–1 of the video; "sec": `at` is seconds. */
  unit: "share" | "sec";
  notes: string[];
}

/** Lower case, no marks, đ → d: headers compared across languages. */
function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .trim();
}

/** Splits CSV text into rows of cells (quotes, doubled quotes, CRLF). */
function splitCsv(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean));
}

function pickDelimiter(text: string): string {
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 10);
  let best = ",";
  let bestScore = -1;
  for (const d of [",", ";", "\t"]) {
    const counts = lines.map((l) => l.split(d).length - 1);
    // The delimiter is in most lines, the same number of times.
    const score = counts.filter((c) => c > 0 && c === counts[counts.length - 1]).length;
    if (score > bestScore) {
      best = d;
      bestScore = score;
    }
  }
  return best;
}

/** A number from a cell ("12.5", "12,5", "12,5 %", "1.234,5"), or null. */
export function parseNumber(cell: string): number | null {
  let s = cell.replace(/[%\s ]/g, "");
  if (!s) return null;
  if (s.includes(",") && s.includes(".")) {
    // The last of the two is the decimal mark.
    s = s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (s.includes(",")) s = s.replace(",", ".");
  if (!/^[-+]?\d*\.?\d+(e[-+]?\d+)?$/i.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Seconds from "m:ss" / "h:mm:ss", or null. */
export function parseClock(cell: string): number | null {
  const m = /^(\d+):(\d{1,2})(?::(\d{1,2}))?(?:[.,](\d+))?$/.exec(cell.trim());
  if (!m) return null;
  const [a, b, c] = [Number(m[1]), Number(m[2]), m[3] !== undefined ? Number(m[3]) : null];
  const frac = m[4] ? Number(`0.${m[4]}`) : 0;
  return (c === null ? a * 60 + b : a * 3600 + b * 60 + c) + frac;
}

const POSITION_WORDS = ["position", "vi tri", "thoi diem", "thoi gian", "time", "moment", "posicion", "posicao", "elapsed"];
const RETENTION_WORDS = ["retention", "giu chan", "giu lai", "audience", "nguoi xem", "khan gia", "retencion", "retencao", "viewers"];
/** Not the curve: compared with other videos, or the "typical" curve. */
const NOT_ABSOLUTE = ["relative", "tuong doi", "typical", "dien hinh", "thong thuong", "thuong gap", "relativa"];

function hasAny(text: string, words: string[]): boolean {
  return words.some((w) => text.includes(w));
}

export function parseRetentionCsv(rawText: string): ParsedRetention {
  const text = rawText.replace(/^﻿/, "");
  if (!text.trim()) throw new RetentionCsvError("File trống.");
  if (/^\s*</.test(text) || text.includes("\u0000")) throw new RetentionCsvError("Đây không phải file CSV (có vẻ là trang web hoặc file nhị phân).");
  const rows = splitCsv(text, pickDelimiter(text));
  const numericCells = (r: string[]) => r.filter((c) => parseNumber(c) !== null || parseClock(c) !== null).length;

  // The header: the last row with words before the first run of numbers.
  const firstData = rows.findIndex((r, i) => numericCells(r) >= 2 && numericCells(rows[i + 1] ?? []) >= 2);
  if (firstData < 0) throw new RetentionCsvError("Không thấy bảng số nào trong file: cần ít nhất hai cột số (vị trí trong video và tỷ lệ giữ chân).");
  const header = firstData > 0 ? rows[firstData - 1]!.map(fold) : [];
  const data = rows.slice(firstData).filter((r) => numericCells(r) >= 2);
  const width = Math.max(...data.map((r) => r.length));
  const notes: string[] = [];

  const numericColumn = (i: number) => data.filter((r) => r[i] !== undefined && (parseNumber(r[i]!) !== null || parseClock(r[i]!) !== null)).length >= data.length * 0.8;
  const columns = Array.from({ length: width }, (_, i) => i).filter(numericColumn);
  let posCol = columns.find((i) => hasAny(header[i] ?? "", POSITION_WORDS));
  let valCol = columns.find(
    (i) => i !== posCol && hasAny(header[i] ?? "", RETENTION_WORDS) && !hasAny(header[i] ?? "", NOT_ABSOLUTE) && !hasAny(header[i] ?? "", POSITION_WORDS),
  );
  // An "absolute" column wins over any other retention column.
  const absolute = columns.find((i) => i !== posCol && /absolute|tuyet doi|absolut/.test(header[i] ?? ""));
  if (absolute !== undefined) valCol = absolute;
  if (posCol === undefined || valCol === undefined) {
    const rest = columns.filter((i) => !hasAny(header[i] ?? "", NOT_ABSOLUTE));
    posCol ??= rest[0];
    valCol ??= rest.find((i) => i !== posCol);
    if (posCol === undefined || valCol === undefined) throw new RetentionCsvError("Không nhận ra cột vị trí trong video và cột tỷ lệ giữ chân.");
    notes.push("Không nhận ra tên cột: lấy cột số đầu tiên làm vị trí, cột kế tiếp làm tỷ lệ giữ chân.");
  }
  const posHead = header[posCol] ?? "";
  const valHead = header[valCol] ?? "";
  if (header.length) notes.push(`Cột vị trí: "${rows[firstData - 1]![posCol]}"; cột giữ chân: "${rows[firstData - 1]![valCol]}".`);

  const clockCells = data.filter((r) => r[posCol!]?.includes(":")).length;
  const raw = data
    .map((r) => {
      const posCell = r[posCol!] ?? "";
      const at = posCell.includes(":") ? parseClock(posCell) : parseNumber(posCell);
      const pct = parseNumber(r[valCol!] ?? "");
      return at === null || pct === null ? null : { at, pct };
    })
    .filter((p): p is { at: number; pct: number } => p !== null);
  if (raw.length < 5) throw new RetentionCsvError(`Chỉ đọc được ${raw.length} điểm — quá ít để vẽ đường giữ chân (cần ít nhất 5).`);

  // Position: time (mm:ss or a seconds header), else a share of the video (percent or fraction).
  let unit: "share" | "sec";
  const maxAt = Math.max(...raw.map((p) => p.at));
  if (clockCells > 0 || /sec|giay|\(s\)|seconds|segundo/.test(posHead)) {
    unit = "sec";
    notes.push("Vị trí tính bằng giây.");
  } else if (maxAt <= 1.0001) {
    unit = "share";
    notes.push("Vị trí là tỷ lệ 0–1 của video.");
  } else if (maxAt <= 100.0001) {
    unit = "share";
    for (const p of raw) p.at /= 100;
    if (!/%|percent|phan tram/.test(posHead)) notes.push("Vị trí đoán là phần trăm video (0–100).");
  } else {
    unit = "sec";
    notes.push("Vị trí vượt 100: đoán là giây.");
  }

  // Values: percent, or a fraction (1 = everyone).
  const maxPct = Math.max(...raw.map((p) => p.pct));
  if (maxPct <= 3 && !/%/.test(valHead)) {
    for (const p of raw) p.pct *= 100;
    notes.push("Tỷ lệ giữ chân ghi dạng số thập phân (1 = 100%).");
  }
  if (raw.some((p) => p.pct < 0 || p.pct > 400)) throw new RetentionCsvError("Tỷ lệ giữ chân có giá trị lạ (âm hoặc trên 400%): đây có phải file \"Audience retention\" của YouTube Studio không?");
  if (raw.some((p) => p.at < 0)) throw new RetentionCsvError("Vị trí trong video có giá trị âm.");

  const sorted = [...raw].sort((a, b) => a.at - b.at);
  // One point per position (keep the first).
  const rowsOut = sorted.filter((p, i) => i === 0 || p.at > sorted[i - 1]!.at);
  if (rowsOut.length < 5) throw new RetentionCsvError("Các vị trí trong video trùng nhau gần hết: không đọc được đường giữ chân.");
  return { rows: rowsOut, unit, notes };
}

/** The curve in seconds, given the video's length (needed when the file gives shares). */
export function toPoints(parsed: ParsedRetention, durationSec: number): RetentionPoint[] {
  return parsed.rows.map((r) => ({
    sec: Math.round((parsed.unit === "share" ? r.at * durationSec : r.at) * 100) / 100,
    pct: Math.round(r.pct * 100) / 100,
  }));
}
