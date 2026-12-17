import { useTranslations } from "@/i18n";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils";
import { anchorAt, timeOfAnchor } from "@shared/edit-anchors";
import type { EditPlanScene } from "@shared/edit-plan";
import type { Timeline } from "@shared/timeline";
import { useEffect, useState, type ReactNode } from "react";
import { addLength, cueKey, spokenLines } from "./edit-staging";
import { mediaUrl } from "./editor-audio";
import { addUrl, musicBase } from "./editor-playback";
import { refOf, soundKindOf } from "./editor-timeline";
import { AmbienceLevelFields, SecondsField, SubtitleStyleFields } from "./film-fields";
import { clock, listenTo, stopListening } from "./listen";
import type { SoundEdits } from "./use-sound-edits";

const baseName = (path: string) => (path.split(/[\\/]/).pop() ?? path).replace(/\.[^.]+$/, "");
const oneLine = (text: string) => text.replace(/\s*\n\s*/g, " ");

/** A small button of the editor's dark panels. */
export function PanelButton({ children, onClick, disabled, tone = "plain", title }: { children: ReactNode; onClick: () => void; disabled?: boolean; tone?: "plain" | "primary" | "danger"; title?: string }) {
  return (
    <button
      type="button"
      disabled={disabled}
      title={title}
      onClick={onClick}
      className={cn(
        "cursor-pointer rounded-[3px] px-2 py-[3px] text-[10px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40",
        tone === "primary" ? "bg-[#2D8CEB] text-white hover:bg-[#3D9BF5]" : tone === "danger" ? "bg-[#4A2626] text-[#FFB4B4] hover:bg-[#5A2E2E]" : "bg-[#2C2C2C] text-[#E5E5E5] hover:bg-[#383838]",
      )}
    >
      {children}
    </button>
  );
}

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2 text-[10px]">
      <span className="w-[64px] shrink-0 text-[#8A8A8A]">{label}</span>
      <div className="flex min-w-0 flex-1 items-center gap-1.5">{children}</div>
    </div>
  );
}

/** The level of music, as a share of its file (see `musicBase`); `scale` is what is staged on top of the built level, `swapBase` the player's level for another track in its place. */
export function MusicLevel({ timeline, scale, swapBase, disabled, onChange }: { timeline: Timeline; scale: number; swapBase?: number; disabled?: boolean; onChange: (scale: number) => void }) {
  const base = Math.max(0.001, swapBase ?? musicBase(timeline));
  return <Level value={scale * base} max={2} disabled={disabled} onChange={(v) => onChange(v / base)} />;
}

/** A level in per cent (0–300). */
export function Level({ value, onChange, disabled, max = 2 }: { value: number; onChange: (v: number) => void; disabled?: boolean; max?: number }) {
  return (
    <span className="flex flex-1 items-center gap-1.5">
      <input
        type="range"
        min={0}
        max={Math.max(max, Math.ceil(value * 20) / 20) * 100}
        step={5}
        disabled={disabled}
        value={Math.round(value * 100)}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        className="h-1 flex-1 cursor-pointer accent-[#4BA3FF] disabled:opacity-40"
      />
      <span className="w-9 text-end text-[#4BA3FF] tabular-nums">{Math.round(value * 100)}%</span>
    </span>
  );
}

/**
 * The right panel after the build: what the clip picked on the timeline is, and what can be changed on it — a sound
 * (listen, level, swap, remove), a stretch of music or the track under the whole video (listen, level, another track,
 * off), the words of a subtitle or an on-screen text. Pictures and the voice are shown, not changed here (their own
 * steps change them). With nothing picked: the edits not saved yet.
 */
export function ClipInspector({
  clipId,
  videoId,
  timeline,
  scenes,
  edits,
  onSeek,
  onSelect,
  film = false,
  subtitlesOff = false,
}: {
  clipId: string | null;
  videoId: string;
  timeline: Timeline;
  scenes: EditPlanScene[];
  edits: SoundEdits;
  onSeek: (ms: number) => void;
  onSelect: (clipId: string) => void;
  /** A code video's film: sounds and words are placed in time, ambience is edited like a sound, the subtitles have a font. */
  film?: boolean;
  /** The video's subtitle switch is off: a subtitle edited here isn't seen until it is on. */
  subtitlesOff?: boolean;
}) {
  const tf = useTranslations("agentEditor.film");
  const t = useTranslations("agentEditor.edit");
  const tp = useTranslations("videoStudio.editPlan.picks");
  const [heard, setHeard] = useState("");
  useEffect(() => () => stopListening(), []);
  const { staged } = edits;
  const media = new Map(timeline.media.map((m) => [m.id, m.path]));
  const lines = timeline.subtitles;
  const spoken = spokenLines(timeline);
  const levelMax = film ? 3 : 2;
  const sceneOf = (ms: number) => scenes.find((s) => ms >= s.startMs && ms < s.startMs + s.durationMs)?.sceneIndex;

  /** Listens to one sound alone (toggle). */
  const listen = (key: string, url: string, startMs: number, maxMs: number, volume: number) => {
    const again = heard === key;
    stopListening();
    setHeard("");
    if (again) return;
    setHeard(key);
    listenTo(url, startMs, maxMs, volume, () => setHeard((now) => (now === key ? "" : now)), (reason) => {
      edits.setError(tp("playFailed", { reason }));
      setHeard("");
    });
  };
  const listenButton = (key: string, run: () => void) => (
    <PanelButton onClick={run}>{heard === key ? `■ ${tp("stop")}` : `▶ ${tp("play")}`}</PanelButton>
  );

  const head = (kind: string, title: string, from: number, to: number) => (
    <div className="space-y-0.5 border-b border-[#333] pb-2">
      <p className="text-[9px] font-semibold tracking-wide text-[#8A8A8A] uppercase">{kind}</p>
      <p className="truncate text-[11px] font-semibold text-[#F2F2F2]" title={title}>
        {title}
      </p>
      <button type="button" onClick={() => onSeek(from)} className="cursor-pointer text-[10px] text-[#4BA3FF] tabular-nums hover:underline">
        {clock(from)}–{clock(to)}
        {sceneOf(from) !== undefined ? ` · ${t("scene", { n: sceneOf(from)! })}` : ""}
      </button>
    </div>
  );

  /** A sound's fades, a copy of it, and CapCut's keys for the rest (split, copy, paste, undo: the timeline's tool column). */
  const soundTools = (id: string) => {
    const now = edits.soundNow(id);
    if (!now) return null;
    return (
      <>
        <SecondsField label={tf("fadeIn")} ms={now.fadeInMs} changed={now.fadeInMs > 0} onChange={(ms) => edits.setFade(id, { fadeInMs: ms })} />
        <SecondsField label={tf("fadeOut")} ms={now.fadeOutMs} changed={now.fadeOutMs > 0} onChange={(ms) => edits.setFade(id, { fadeOutMs: ms })} />
        {!now.copy.ambience && (
          <label className="flex cursor-pointer items-center gap-1.5 text-[10px] text-[#D0D0D0]" title={tf("loopHint")}>
            <input type="checkbox" className="accent-[#2D8CEB]" checked={now.loop} onChange={(e) => edits.setLoop(id, e.target.checked)} />
            ⟲ {tf("loop")}
          </label>
        )}
        <div className="flex flex-wrap gap-1.5">
          <PanelButton
            onClick={() => {
              const copy = edits.duplicate(id);
              if (copy) onSelect(copy);
            }}
          >
            ⧉ {tf("tools.duplicate")}
          </PanelButton>
        </div>
        <p className="text-[9.5px] leading-snug text-[#6A6A6A]">{tf("dragHint")}</p>
        <p className="text-[9.5px] leading-snug text-[#6A6A6A]">{tf("tools.keys")}</p>
      </>
    );
  };

  const ref = clipId ? refOf(clipId) : null;
  let body: ReactNode;
  if (!ref) {
    // Nothing picked: what is staged.
    const list: { id: string; label: string }[] = [
      ...Object.entries(staged.sfx).map(([id, e]) => ({ id: `${soundKindOf(timeline, id)}:${id}`, label: `${e.remove ? "✕" : "≈"} ${baseName(media.get(timeline.audio.find((c) => c.id === id)?.mediaId ?? "") ?? id)}` })),
      ...staged.adds.flatMap((a, i) => (a.replaces ? [] : [{ id: `add:${i}`, label: `+ ${a.name}` }])),
      ...Object.entries(staged.musicCues).map(([key, e]) => ({ id: `cue:${key}`, label: `♪ ${e.off ? "✕" : "≈"} ${e.name ?? ""}`.trim() })),
      ...staged.musicAdds.map((m, i) => ({ id: `musicAdd:${i}`, label: `♪ + ${m.name}` })),
      ...Object.entries(staged.text).map(([id, e]) => ({ id: lines.some((c) => c.id === id) ? `subtitle:${id}` : `text:${id}`, label: `Aa ${e.text ?? oneLine(lines.find((c) => c.id === id)?.text ?? id)}` })),
    ];
    body = (
      <div className="space-y-2">
        <p className="text-[10px] leading-relaxed text-[#8A8A8A]">{film ? tf("intro") : t("pickHint")}</p>
        <p className="text-[9px] font-semibold tracking-wide text-[#8A8A8A] uppercase">{t("unsaved", { count: list.length })}</p>
        {list.length === 0 ? (
          <p className="text-[10px] text-[#6A6A6A]">{t("noEdits")}</p>
        ) : (
          <ul className="space-y-1">
            {list.map((item) => (
              <li key={item.id}>
                <button type="button" onClick={() => onSelect(item.id)} className="w-full cursor-pointer truncate rounded-[3px] bg-[#262626] px-2 py-1 text-start text-[10px] text-[#D4D4D4] hover:bg-[#2E2E2E]">
                  {item.label}
                </button>
              </li>
            ))}
          </ul>
        )}
        {film && <AmbienceLevelFields timeline={timeline} edits={edits} />}
        {film && <SubtitleStyleFields timeline={timeline} edits={edits} />}
      </div>
    );
  } else if (ref.kind === "sfx" || (film && (ref.kind === "ambience" || ref.kind === "musicClip"))) {
    const clip = timeline.audio.find((c) => c.id === ref.id);
    if (!clip) return null;
    const edit = staged.sfx[clip.id];
    const swapped = edits.replacementOf(clip.id);
    const level = swapped?.volume ?? edit?.volume ?? clip.volume;
    const name = baseName(media.get(clip.mediaId) ?? clip.id);
    body = (
      <div className="space-y-2.5">
        {head(t(ref.kind === "musicClip" ? "kind.bed" : `kind.${ref.kind}`), swapped ? `${name} → ${swapped.name}` : name, clip.startMs + (edit?.shiftMs ?? 0), clip.startMs + (edit?.shiftMs ?? 0) + (edit?.durationMs ?? clip.durationMs))}
        <div className="flex flex-wrap gap-1.5">
          {listenButton(`sfx:${clip.id}`, () =>
            swapped
              ? listen(`sfx:${clip.id}`, addUrl(videoId, swapped), swapped.sourceStartMs ?? 0, 7000, level)
              : listen(`sfx:${clip.id}`, mediaUrl(videoId, media.get(clip.mediaId) ?? ""), clip.sourceStartMs, Math.min(7000, clip.durationMs + 200), level),
          )}
          {swapped ? (
            <PanelButton onClick={() => edits.undoReplace(clip.id)}>{tp("undoRemove")}</PanelButton>
          ) : (
            <>
              <PanelButton disabled={edit?.remove || lines.length === 0} onClick={() => edits.setPicker({ kind: "replace", clipId: clip.id })}>
                {tp("replace")}
              </PanelButton>
              <PanelButton tone={edit?.remove ? "plain" : "danger"} onClick={() => edits.toggleRemove(clip.id)}>
                {edit?.remove ? tp("undoRemove") : tp("remove")}
              </PanelButton>
            </>
          )}
        </div>
        {!swapped && name.startsWith("CHÈN ÂM") && <p className="text-xs text-amber-600 dark:text-amber-400">{tp("slotHint")}</p>}
        <Row label={t("level")}>
          <Level value={level} max={levelMax} disabled={edit?.remove && !swapped} onChange={(v) => (swapped ? edits.setAdd(staged.adds.indexOf(swapped), { volume: v }) : edits.setSfx(clip.id, { volume: v }))} />
        </Row>
        {film && !swapped && !edit?.remove && (
          <>
            <SecondsField label={tf("start")} ms={clip.startMs + (edit?.shiftMs ?? 0)} changed={!!edit?.shiftMs} onChange={(ms) => edits.placeSfx(clip.id, { startMs: ms })} />
            <SecondsField label={tf("length")} ms={edit?.durationMs ?? clip.durationMs} changed={edit?.durationMs !== undefined} onChange={(ms) => edits.placeSfx(clip.id, { durationMs: ms })} />
          </>
        )}
        {film && !edit?.remove && clipId && soundTools(clipId)}
        {film && ref.kind === "ambience" && <AmbienceLevelFields timeline={timeline} edits={edits} />}
      </div>
    );
  } else if (ref.kind === "cue") {
    const cue = (timeline.musicCues ?? []).find((c) => {
      const a = anchorAt(spoken, c.startMs);
      return a && cueKey(a) === ref.key;
    });
    const anchor = cue ? anchorAt(spoken, cue.startMs) : null;
    if (!cue || !anchor) return null;
    const edit = staged.musicCues[ref.key];
    body = (
      <div className="space-y-2.5">
        {head(t("kind.cue"), edit?.name ? `${cue.name} → ${edit.name}` : cue.name, cue.startMs, cue.endMs)}
        {cue.need && <p className="text-[10px] leading-snug text-[#8A8A8A]">{cue.need}</p>}
        <div className="flex flex-wrap gap-1.5">
          {listenButton(`cue:${ref.key}`, () =>
            edit?.systemId
              ? listen(`cue:${ref.key}`, apiClient.assets.systemSounds.audioUrl(edit.systemId), 0, 7000, 0.6)
              : listen(`cue:${ref.key}`, mediaUrl(videoId, cue.path), cue.sourceStartMs, 7000, 0.6),
          )}
          <PanelButton disabled={edit?.off} onClick={() => edits.setPicker({ kind: "cue", anchor })}>
            {tp("changeMusic")}
          </PanelButton>
          <PanelButton tone={edit?.off ? "plain" : "danger"} onClick={() => edits.setCue(anchor, { off: !edit?.off })}>
            {edit?.off ? tp("undoRemove") : tp("musicOff")}
          </PanelButton>
        </div>
        <Row label={t("level")}>
          <MusicLevel timeline={timeline} scale={edit?.scale ?? 1} {...(edit?.systemId ? { swapBase: 0.45 } : {})} disabled={edit?.off} onChange={(v) => edits.setCue(anchor, { scale: v })} />
        </Row>
        <p className="text-[9.5px] text-[#6A6A6A]">{tp("levelHint")}</p>
      </div>
    );
  } else if (ref.kind === "bed") {
    const bed = timeline.musicBed;
    if (!bed) return null;
    const swap = edits.sounds.find((s) => s.id === staged.music.systemId);
    body = (
      <div className="space-y-2.5">
        {head(t("kind.bed"), swap ? `${bed.name} → ${swap.name}` : bed.name, 0, timeline.durationMs)}
        <div className="flex flex-wrap gap-1.5">
          {listenButton("bed", () => (swap ? listen("bed", apiClient.assets.systemSounds.audioUrl(swap.id), 0, 7000, 0.6) : listen("bed", mediaUrl(videoId, bed.path), 0, 7000, 0.6)))}
          <PanelButton disabled={staged.music.off} onClick={() => edits.setPicker({ kind: "bed" })}>
            {tp("changeMusic")}
          </PanelButton>
          <PanelButton tone={staged.music.off ? "plain" : "danger"} onClick={() => edits.setBed({ off: !staged.music.off })}>
            {staged.music.off ? tp("undoRemove") : tp("musicOff")}
          </PanelButton>
        </div>
        <Row label={t("level")}>
          <MusicLevel timeline={timeline} scale={staged.music.scale ?? 1} {...(swap ? { swapBase: 0.35 } : {})} disabled={staged.music.off} onChange={(v) => edits.setBed({ scale: v })} />
        </Row>
      </div>
    );
  } else if (ref.kind === "subtitle" || ref.kind === "text") {
    const item = ref.kind === "subtitle" ? lines.find((c) => c.id === ref.id) : (timeline.texts ?? []).find((c) => c.id === ref.id);
    if (!item) return null;
    const original = oneLine(item.text);
    const value = staged.text[item.id]?.text ?? original;
    body = (
      <div className="space-y-2.5">
        {head(t(`kind.${ref.kind}`), original, item.startMs, item.startMs + item.durationMs)}
        <textarea
          value={value}
          rows={3}
          onChange={(e) => edits.setWords(item.id, e.target.value, original)}
          aria-label={t("words")}
          className={cn("w-full resize-none rounded-[3px] border bg-[#151515] px-2 py-1.5 text-[11px] text-[#F2F2F2] outline-none focus:border-[#4BA3FF]", value !== original ? "border-[#F5B83D]" : "border-[#3A3A3A]")}
        />
        {value !== original && <PanelButton onClick={() => edits.setWords(item.id, original, original)}>{tp("undoRemove")}</PanelButton>}
        {film && subtitlesOff && ref.kind === "subtitle" && <p className="rounded-[3px] bg-[#3A311F] px-2 py-1 text-[10px] leading-snug text-[#F5D58A]">{tf("subtitlesOff")}</p>}
        {film && (
          <>
            <SecondsField label={tf("start")} ms={item.startMs + (staged.text[item.id]?.startDeltaMs ?? 0)} changed={!!staged.text[item.id]?.startDeltaMs} onChange={(ms) => edits.placeWords(item.id, { startMs: ms })} />
            <SecondsField label={tf("length")} ms={item.durationMs + (staged.text[item.id]?.durationDeltaMs ?? 0)} changed={!!staged.text[item.id]?.durationDeltaMs} onChange={(ms) => edits.placeWords(item.id, { durationMs: ms })} />
            <p className="text-[9.5px] leading-snug text-[#6A6A6A]">{tf("dragHint")}</p>
            {ref.kind === "subtitle" && <SubtitleStyleFields timeline={timeline} edits={edits} />}
          </>
        )}
      </div>
    );
  } else if (ref.kind === "add" || ref.kind === "musicAdd") {
    const add = ref.kind === "add" ? staged.adds[ref.index] : staged.musicAdds[ref.index];
    if (!add) return null;
    const at = ref.kind === "add" ? timeOfAnchor(spoken, { cueId: staged.adds[ref.index]!.cueId, offsetMs: staged.adds[ref.index]!.offsetMs }) : timeOfAnchor(spoken, staged.musicAdds[ref.index]!.from);
    const sound = ref.kind === "add" ? staged.adds[ref.index] : undefined;
    body = (
      <div className="space-y-2.5">
        {head(sound?.ambience ? t("kind.ambience") : t(`kind.${ref.kind}`), add.name, at ?? 0, (at ?? 0) + (sound ? addLength(sound) : 1500))}
        <div className="flex flex-wrap gap-1.5">
          {listenButton(`${ref.kind}:${ref.index}`, () =>
            sound
              ? listen(`${ref.kind}:${ref.index}`, addUrl(videoId, sound), sound.sourceStartMs ?? 0, Math.min(7000, addLength(sound) + 200), add.volume)
              : listen(`${ref.kind}:${ref.index}`, apiClient.assets.systemSounds.audioUrl(add.systemId), 0, 7000, add.volume),
          )}
          <PanelButton tone="danger" onClick={() => (ref.kind === "add" ? edits.removeAdd(ref.index) : edits.removeMusicAdd(ref.index))}>
            {tp("remove")}
          </PanelButton>
        </div>
        {ref.kind === "musicAdd" && (
          <Row label={t("level")}>
            <Level value={add.volume} max={levelMax} onChange={(v) => edits.setMusicAddVolume(ref.index, v)} />
          </Row>
        )}
        {film && sound && (
          <>
            <Row label={t("level")}>
              <Level value={sound.volume} max={levelMax} onChange={(v) => edits.setAdd(ref.index, { volume: v })} />
            </Row>
            <SecondsField label={tf("start")} ms={at ?? 0} onChange={(ms) => edits.placeAdd(ref.index, { startMs: ms })} />
            <SecondsField label={tf("length")} ms={addLength(sound)} onChange={(ms) => edits.placeAdd(ref.index, { durationMs: ms })} />
            {clipId && soundTools(clipId)}
          </>
        )}
      </div>
    );
  } else if (ref.kind === "overlay") {
    const now = edits.overlayNow(ref.id);
    if (!now) return null;
    const { look } = now;
    const place = (patch: Partial<typeof look>) => edits.placeOverlay(ref.id, patch);
    body = (
      <div className="space-y-2.5">
        {head(tf("overlay"), now.name, look.startMs, look.startMs + look.durationMs)}
        <img src={mediaUrl(videoId, now.path)} alt="" className="max-h-28 w-full rounded-[3px] bg-[#0E0E0E] object-contain" />
        <SecondsField label={tf("appear")} ms={look.startMs} onChange={(ms) => place({ startMs: ms })} />
        <SecondsField label={tf("disappear")} ms={look.startMs + look.durationMs} onChange={(ms) => place({ durationMs: Math.max(100, ms - look.startMs) })} />
        <SecondsField label={tf("fadeIn")} ms={look.fadeInMs} changed={look.fadeInMs > 0} onChange={(ms) => place({ fadeInMs: ms })} />
        <SecondsField label={tf("fadeOut")} ms={look.fadeOutMs} changed={look.fadeOutMs > 0} onChange={(ms) => place({ fadeOutMs: ms })} />
        <Row label={tf("size")}>
          <Level value={look.scale} max={2} onChange={(v) => place({ scale: Math.max(0.05, v) })} />
        </Row>
        <Row label={tf("posX")}>
          <Level value={(look.x + 1) / 2} max={1} onChange={(v) => place({ x: v * 2 - 1 })} />
        </Row>
        <Row label={tf("posY")}>
          <Level value={(look.y + 1) / 2} max={1} onChange={(v) => place({ y: v * 2 - 1 })} />
        </Row>
        <div className="flex flex-wrap gap-1.5">
          <PanelButton onClick={() => place({ x: 0, y: 0 })}>⊕ {tf("center")}</PanelButton>
          <PanelButton
            onClick={() => {
              const copy = edits.duplicateOverlay(ref.id);
              if (copy) onSelect(copy);
            }}
          >
            ⧉ {tf("tools.duplicate")}
          </PanelButton>
          <PanelButton tone="danger" onClick={() => edits.removeOverlay(ref.id)}>
            {tp("remove")}
          </PanelButton>
        </div>
        <p className="text-[9.5px] leading-snug text-[#6A6A6A]">{tf("overlayHint")}</p>
      </div>
    );
  } else {
    // Pictures, the voice, the ambience: shown, changed elsewhere.
    const visual = ref.kind === "picture" || ref.kind === "layer" ? timeline.visual.find((c) => c.id === ref.id) : undefined;
    const audio = ref.kind === "voice" || ref.kind === "ambience" ? timeline.audio.find((c) => c.id === ref.id) : undefined;
    const clip = visual ?? audio;
    if (!clip) return null;
    const path = media.get(clip.mediaId) ?? "";
    const isPicture = !!visual;
    body = (
      <div className="space-y-2.5">
        {head(t(`kind.${ref.kind}`), baseName(path), clip.startMs, clip.startMs + clip.durationMs)}
        {isPicture ? (
          <img src={mediaUrl(videoId, timeline.media.find((m) => m.id === clip.mediaId)?.poster ?? path)} alt="" className="max-h-28 w-full rounded-[3px] bg-[#0E0E0E] object-contain" />
        ) : (
          <div className="flex gap-1.5">{listenButton(`${ref.kind}:${clip.id}`, () => listen(`${ref.kind}:${clip.id}`, mediaUrl(videoId, path), audio!.sourceStartMs, Math.min(9000, clip.durationMs), audio!.volume))}</div>
        )}
        <p className="text-[10px] leading-snug text-[#8A8A8A]">{film && (ref.kind === "picture" || ref.kind === "voice") ? tf(`hint.${ref.kind}`) : t(`hint.${ref.kind}`)}</p>
      </div>
    );
  }
  return (
    <div className="space-y-3 p-3">
      {edits.error && <p className="rounded-[3px] bg-[#3A1F1F] px-2 py-1 text-[10px] text-[#FFB4B4]">{edits.error}</p>}
      {body}
    </div>
  );
}
