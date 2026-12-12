import type { EditOp, PulledChange } from "../../../shared/edit-overrides.js";
import type { DraftRead } from "../../services/capcut/reader.js";
import { anchorAt, type SyncSegment, type SyncSnapshot } from "../../services/capcut/sync.js";

/** CapCut snaps every time to its 30 fps frames (up to ~33 ms off, measured on a real project): two frames of difference are rounding, not an edit. */
const NOISE_MS = 70;
/** A volume that moved by less than this isn't an edit. */
const NOISE_VOLUME = 0.02;
/** A segment that moved by about what the voice moved (± this) was carried along by a cut silence. */
const RIPPLE_TOLERANCE_MS = 70;

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;
const base = (path: string | undefined) => (path ?? "").split(/[\\/]/).pop() ?? "";

/**
 * What a person changed in a CapCut project since Sunbee wrote it: the snapshot (what was written) against
 * the project as CapCut saved it. Segments are matched by CapCut's own segment id, which it keeps.
 * A change Sunbee can't apply is listed with `supported: false` rather than dropped (a deleted text or voice clip).
 */
export function diffDraft(snapshot: SyncSnapshot, draft: DraftRead): PulledChange[] {
  const changes: PulledChange[] = [];
  const push = (op: EditOp, label: string, supported = true) => changes.push({ id: `c${changes.length + 1}`, op, label, supported });

  // Cut silences make CapCut move everything after them: voice shifts first, to tell those moves from real edits.
  const voice = snapshot.segments.filter((s) => s.kind === "voice").sort((a, b) => a.startMs - b.startMs);
  const voiceShift = voice.map((s) => {
    const now = draft.segments.get(s.segmentId);
    return now ? now.startMs - s.startMs : null;
  });
  const rippled = voiceShift.some((shift) => shift !== null && Math.abs(shift) > NOISE_MS);
  /** How far the voice had moved by the time of `ms` (the last voice clip starting before it). */
  const rippleAt = (ms: number) => {
    let shift = 0;
    for (const [i, s] of voice.entries()) {
      if (s.startMs <= ms + 1 && voiceShift[i] !== null) shift = voiceShift[i]!;
    }
    return shift;
  };
  if (rippled) {
    for (const [i, s] of voice.entries()) {
      const next = voice[i + 1];
      const now = draft.segments.get(s.segmentId);
      const nextNow = next ? draft.segments.get(next.segmentId) : undefined;
      if (!next || !now || !nextNow) continue;
      const before = next.startMs - (s.startMs + s.durationMs);
      const after = nextNow.startMs - (now.startMs + now.durationMs);
      if (Math.abs(after - before) > NOISE_MS) {
        push({ kind: "gap.set", afterVoiceClip: s.clipId, ms: Math.max(0, after) }, `Khoảng lặng sau ${s.clipId}: ${seconds(before)} → ${seconds(Math.max(0, after))}`);
      }
    }
  }

  const sound = (s: SyncSegment) => ({ path: s.path ?? "", anchor: anchorAt(snapshot.cues, s.startMs) ?? { cueId: "", offsetMs: 0 } });

  for (const s of snapshot.segments) {
    if (s.kind === "voice") continue;
    const now = draft.segments.get(s.segmentId);
    // A segment carried along by a cut silence moved by what the voice moved: not its own edit.
    const carried = rippled ? rippleAt(s.startMs) : 0;
    if (!now) {
      switch (s.kind) {
        case "sfx":
          push({ kind: "sfx.remove", target: sound(s) }, `Xoá sound ${base(s.path)} tại ${seconds(s.startMs)}`);
          break;
        case "music":
          // Decided once for all music below (all of it removed = music off).
          break;
        case "visual":
          push({ kind: "visual.remove", clipId: s.clipId }, `Xoá hình ${s.clipId} (${seconds(s.startMs)})`);
          break;
        default:
          push({ kind: "text.edit", clipId: s.clipId }, `Xoá chữ ${s.clipId}: "${(s.text ?? "").slice(0, 40)}"`, false);
      }
      continue;
    }
    const startDelta = now.startMs - s.startMs - carried;
    const movedStart = Math.abs(startDelta) > (rippled ? RIPPLE_TOLERANCE_MS : NOISE_MS);
    const durationDelta = now.durationMs - s.durationMs;
    const movedLength = Math.abs(durationDelta) > NOISE_MS;
    const supported = true;
    switch (s.kind) {
      case "visual": {
        // A moving picture's own start in its file, as CapCut saved it: a cut at its start, never guessed from a move.
        const sourceDelta = s.sourceStartMs !== undefined && now.sourceStartMs !== undefined ? now.sourceStartMs - s.sourceStartMs : 0;
        const movedSource = Math.abs(sourceDelta) > NOISE_MS;
        if (movedStart || movedLength || movedSource) {
          const said = [
            movedStart ? `dời ${startDelta > 0 ? "+" : ""}${(startDelta / 1000).toFixed(2)}s` : "",
            movedLength ? `độ dài ${durationDelta > 0 ? "+" : ""}${(durationDelta / 1000).toFixed(2)}s` : "",
            movedSource ? `${sourceDelta > 0 ? "bỏ" : "thêm lại"} ${(Math.abs(sourceDelta) / 1000).toFixed(2)}s đầu` : "",
          ].filter(Boolean);
          push(
            {
              kind: "visual.trim",
              clipId: s.clipId,
              startDeltaMs: movedStart ? startDelta : 0,
              durationDeltaMs: movedLength ? durationDelta : 0,
              ...(movedSource ? { sourceStartDeltaMs: sourceDelta } : {}),
            },
            `Hình ${s.clipId}: ${said.join(", ")}`,
            supported,
          );
        }
        break;
      }
      case "sfx": {
        if (movedStart) {
          const to = anchorAt(snapshot.cues, now.startMs - carried);
          if (to) push({ kind: "sfx.move", target: sound(s), anchor: to }, `Dời sound ${base(s.path)} từ ${seconds(s.startMs)} → ${seconds(now.startMs)}`, supported);
        }
        if (s.volume !== undefined && Math.abs(now.volume - s.volume) > NOISE_VOLUME) {
          push({ kind: "sfx.volume", target: sound(s), volume: now.volume }, `Âm lượng sound ${base(s.path)} tại ${seconds(s.startMs)}: ${Math.round(s.volume * 100)}% → ${Math.round(now.volume * 100)}%`, supported);
        }
        break;
      }
      case "music":
        // Read once for all music below: one ratio, not one per piece (they multiplied: ½ × ½ × ½…).
        break;
      case "subtitle":
      case "text": {
        const words = draft.texts.get(now.materialId);
        const edited = words !== undefined && s.text !== undefined && words !== s.text && words.trim() !== "";
        if (edited || movedStart || movedLength) {
          push(
            {
              kind: "text.edit",
              clipId: s.clipId,
              ...(edited ? { text: words } : {}),
              ...(movedStart ? { startDeltaMs: startDelta } : {}),
              ...(movedLength ? { durationDeltaMs: durationDelta } : {}),
            },
            edited ? `Sửa chữ ${s.clipId}: "${(s.text ?? "").slice(0, 30)}" → "${words.slice(0, 30)}"` : `Chữ ${s.clipId}: đổi thời điểm/độ dài`,
            supported,
          );
        }
        break;
      }
    }
  }

  // The music, as one thing: all of it removed = music off; part of it removed isn't supported (the rest
  // keeps playing, so it's listed, not applied); a level change is one ratio (the median of the pieces
  // changed). Music pieces carry volume keyframes, so CapCut's slider changes nothing until it's re-exported.
  const music = snapshot.segments.filter((s) => s.kind === "music");
  if (music.length) {
    const kept = music.filter((s) => draft.segments.has(s.segmentId));
    if (kept.length === 0) push({ kind: "music.set", off: true }, "Tắt nhạc nền");
    else {
      if (kept.length < music.length) push({ kind: "music.set", off: true }, `Xoá ${music.length - kept.length}/${music.length} đoạn nhạc — chưa hỗ trợ xoá một phần, giữ nguyên nhạc`, false);
      const ratios = kept
        .filter((s) => s.volume)
        .map((s) => draft.segments.get(s.segmentId)!.volume / s.volume!)
        .filter((r) => Math.abs(r - 1) > 0.05)
        .sort((a, b) => a - b);
      if (ratios.length) {
        const ratio = ratios[Math.floor(ratios.length / 2)]!;
        push({ kind: "music.set", volume: ratio }, `Âm lượng nhạc nền: ×${ratio.toFixed(2)} (${ratios.length}/${kept.length} đoạn được chỉnh)`);
      }
    }
  }

  // Sounds put into CapCut by hand: audio segments Sunbee never wrote, on a track that isn't the voice or the music.
  const known = new Set(snapshot.segments.map((s) => s.segmentId));
  for (const now of draft.segments.values()) {
    if (now.trackType !== "audio" || known.has(now.id)) continue;
    if (/^(voice|music)(_\d+)?$/.test(now.trackName)) continue;
    const file = draft.audios.get(now.materialId);
    const anchor = anchorAt(snapshot.cues, now.startMs - (rippled ? rippleAt(now.startMs) : 0));
    if (!file || !anchor) continue;
    push(
      { kind: "sfx.add", sound: { path: file.path, name: base(file.path), durationMs: file.durationMs || now.durationMs }, anchor, volume: now.volume },
      `Thêm sound ${base(file.path)} tại ${seconds(now.startMs)}`,
    );
  }
  return changes;
}
