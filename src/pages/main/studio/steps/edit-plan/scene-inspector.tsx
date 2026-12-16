import { useTranslations } from "@/i18n";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils";
import { anchorAt, timeOfAnchor } from "@shared/edit-anchors";
import type { EditPlanScene } from "@shared/edit-plan";
import type { AudioClip, MusicCue, Timeline } from "@shared/timeline";
import { useEffect, useState, type ReactNode } from "react";
import { Level, MusicLevel, PanelButton } from "./clip-inspector";
import { cueKey, spokenLines } from "./edit-staging";
import { mediaUrl } from "./editor-audio";
import { isAmbience } from "./editor-playback";
import { clock, listenTo, stopListening } from "./listen";
import SceneFrames from "./scene-frames";
import type { SoundEdits } from "./use-sound-edits";

const baseName = (path: string) => (path.split(/[\\/]/).pop() ?? path).replace(/\.[^.]+$/, "");
const oneLine = (text: string) => text.replace(/\s*\n\s*/g, " ");
const PREVIEW_MS = 7000;

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-1.5 border-t border-[#333] pt-2.5">
      <div className="flex items-center gap-2">
        <p className="me-auto text-[9px] font-semibold tracking-wide text-[#8A8A8A] uppercase">{title}</p>
        {action}
      </div>
      {children}
    </section>
  );
}

/**
 * One scene in the editor's right panel, as step 3's story card had it: its shots as frames, the music that scores it
 * (listen, level, another track, off — or music added for it), its sound effects (listen, level, swap, remove — and
 * ones added), and its words (subtitles and on-screen texts, edited in place). Everything is staged like the clip
 * inspector's edits; times jump the playhead there.
 */
export function SceneInspector({
  scene,
  scenes,
  videoId,
  timeline,
  edits,
  lineAtPlayhead,
  onSeek,
  onScene,
  onClose,
  film = false,
}: {
  scene: EditPlanScene;
  scenes: EditPlanScene[];
  videoId: string;
  timeline: Timeline;
  edits: SoundEdits;
  /** The line under the playhead, when it is in this scene (a sound added goes there). */
  lineAtPlayhead?: string;
  onSeek: (ms: number) => void;
  onScene: (sceneIndex: number) => void;
  onClose: () => void;
  /** A code video's film: its ambience is listed and edited like the sounds. */
  film?: boolean;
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
  const last = scenes.at(-1);
  const inScene = (ms: number) => ms >= scene.startMs && (ms < scene.startMs + scene.durationMs || scene === last);
  const own = lines.filter((c) => inScene(c.startMs));
  const popups = (timeline.texts ?? []).filter((c) => inScene(c.startMs));
  const sfx = timeline.audio.filter((c) => c.role === "sfx" && !isAmbience(c) && inScene(c.startMs)).sort((a, b) => a.startMs - b.startMs);
  const stretches = (timeline.musicCues ?? []).filter((c) => c.startMs < scene.startMs + scene.durationMs && c.endMs > scene.startMs);
  const bedOnly = !!timeline.musicBed && (timeline.musicCues ?? []).length === 0;
  const added = staged.adds.map((a, i) => ({ a, i, at: timeOfAnchor(spoken, { cueId: a.cueId, offsetMs: a.offsetMs }) })).filter(({ a, at: ms }) => !a.replaces && ms !== null && inScene(ms));
  const adds = added.filter(({ a }) => !a.ambience);
  const ambience = timeline.audio.filter((c) => c.role === "sfx" && isAmbience(c) && c.startMs < scene.startMs + scene.durationMs && c.startMs + c.durationMs > scene.startMs).sort((a, b) => a.startMs - b.startMs);
  const musicAdds = staged.musicAdds.map((m, i) => ({ m, i })).filter(({ m }) => m.sceneIndex === scene.sceneIndex);
  const at = scenes.findIndex((s) => s.sceneIndex === scene.sceneIndex);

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
  const play = (key: string, run: () => void) => <PanelButton onClick={run}>{heard === key ? "■" : "▶"}</PanelButton>;
  const time = (ms: number, to?: number) => (
    <button type="button" onClick={() => onSeek(ms)} className="cursor-pointer text-[9.5px] text-[#4BA3FF] tabular-nums hover:underline">
      {clock(ms)}
      {to !== undefined ? `–${clock(to)}` : ""}
    </button>
  );
  const row = "space-y-1.5 rounded-[3px] bg-[#262626] p-2";
  const addRow = ({ a, i, at: atMs }: (typeof added)[number]) => (
    <li key={`add-${i}`} className={cn(row, "space-y-1.5")}>
      <div className="flex items-center gap-2">
        {play(`add:${i}`, () => listen(`add:${i}`, apiClient.assets.systemSounds.audioUrl(a.systemId), 0, PREVIEW_MS, a.volume))}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[10.5px] font-semibold text-[#F2F2F2]">
            <span className="me-1 text-[#3FB950]">+</span>
            {a.name}
          </p>
          <p className="text-[9.5px]">{atMs !== null ? time(atMs) : null}</p>
        </div>
        <PanelButton tone="danger" onClick={() => edits.removeAdd(i)}>
          {tp("remove")}
        </PanelButton>
      </div>
      {film && <Level value={a.volume} max={levelMax} onChange={(v) => edits.setAdd(i, { volume: v })} />}
    </li>
  );

  const stretchRow = (cue: MusicCue) => {
    const anchor = anchorAt(spoken, cue.startMs);
    if (!anchor) return null;
    const key = cueKey(anchor);
    const edit = staged.musicCues[key];
    return (
      <li key={key} className={cn(row, edit?.off && "opacity-60")}>
        <div className="flex items-center gap-2">
          {play(`cue:${key}`, () =>
            edit?.systemId ? listen(`cue:${key}`, apiClient.assets.systemSounds.audioUrl(edit.systemId), 0, PREVIEW_MS, 0.6) : listen(`cue:${key}`, mediaUrl(videoId, cue.path), cue.sourceStartMs, PREVIEW_MS, 0.6),
          )}
          <div className="min-w-0 flex-1">
            <p className={cn("truncate text-[10.5px] font-semibold text-[#F2F2F2]", edit?.off && "line-through")} title={cue.name}>
              {cue.name}
              {edit?.systemId && <span className="ms-1 text-[#3FB950]">→ {edit.name}</span>}
            </p>
            <p className="truncate text-[9.5px] text-[#8A8A8A]">
              {time(cue.startMs, cue.endMs)}
              {cue.need ? ` · ${cue.need}` : ""}
            </p>
          </div>
        </div>
        <MusicLevel timeline={timeline} scale={edit?.scale ?? 1} {...(edit?.systemId ? { swapBase: 0.45 } : {})} disabled={edit?.off} onChange={(v) => edits.setCue(anchor, { scale: v })} />
        <div className="flex flex-wrap gap-1">
          <PanelButton disabled={edit?.off} onClick={() => edits.setPicker({ kind: "cue", anchor })}>
            {tp("changeMusic")}
          </PanelButton>
          <PanelButton tone={edit?.off ? "plain" : "danger"} onClick={() => edits.setCue(anchor, { off: !edit?.off })}>
            {edit?.off ? tp("undoRemove") : tp("musicOff")}
          </PanelButton>
        </div>
      </li>
    );
  };

  const soundRow = (clip: AudioClip) => {
    const edit = staged.sfx[clip.id];
    const swapped = edits.replacementOf(clip.id);
    const level = swapped?.volume ?? edit?.volume ?? clip.volume;
    const name = baseName(media.get(clip.mediaId) ?? clip.id);
    return (
      <li key={clip.id} className={cn(row, edit?.remove && !swapped && "opacity-50")}>
        <div className="flex items-center gap-2">
          {play(`sfx:${clip.id}`, () =>
            swapped
              ? listen(`sfx:${clip.id}`, apiClient.assets.systemSounds.audioUrl(swapped.systemId), 0, PREVIEW_MS, level)
              : listen(`sfx:${clip.id}`, mediaUrl(videoId, media.get(clip.mediaId) ?? ""), clip.sourceStartMs, Math.min(PREVIEW_MS, clip.durationMs + 200), level),
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-[10.5px] font-semibold text-[#F2F2F2]" title={name}>
              <span className={cn(edit?.remove && "line-through opacity-60")}>{name}</span>
              {swapped && <span className="ms-1 text-[#3FB950]">→ {swapped.name}</span>}
            </p>
            <p className="text-[9.5px]">{time(clip.startMs + (edit?.shiftMs ?? 0))}</p>
          </div>
        </div>
        <Level value={level} max={levelMax} disabled={edit?.remove && !swapped} onChange={(v) => (swapped ? edits.setAdd(staged.adds.indexOf(swapped), { volume: v }) : edits.setSfx(clip.id, { volume: v }))} />
        <div className="flex flex-wrap gap-1">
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
      </li>
    );
  };

  const bed = timeline.musicBed;
  const swapBed = edits.sounds.find((s) => s.id === staged.music.systemId);

  return (
    <div className="space-y-2.5 p-3">
      {edits.error && <p className="rounded-[3px] bg-[#3A1F1F] px-2 py-1 text-[10px] text-[#FFB4B4]">{edits.error}</p>}
      {/* The scene, and the ones either side */}
      <div className="flex items-center gap-1.5">
        <PanelButton disabled={at <= 0} title={tp("prev")} onClick={() => onScene(scenes[at - 1]!.sceneIndex)}>
          ‹
        </PanelButton>
        <div className="min-w-0 flex-1 text-center">
          <p className="text-[11px] font-semibold text-[#F2F2F2]">{t("scene", { n: scene.sceneIndex })}</p>
          <p className="text-[9.5px] text-[#8A8A8A]">
            {time(scene.startMs, scene.startMs + scene.durationMs)} · {at + 1}/{scenes.length}
          </p>
        </div>
        <PanelButton disabled={at >= scenes.length - 1} title={tp("next")} onClick={() => onScene(scenes[at + 1]!.sceneIndex)}>
          ›
        </PanelButton>
        <PanelButton title={t("sceneClose")} onClick={onClose}>
          ✕
        </PanelButton>
      </div>

      {/* Shots */}
      <div className="[&_figcaption]:text-[9.5px]">
        <SceneFrames videoId={videoId} timeline={timeline} scene={scene} onPick={onSeek} height="64px" />
      </div>

      {/* Music: only where the situation needs it */}
      <Section
        title={tp("music")}
        action={
          !bedOnly && (
            <PanelButton disabled={own.length === 0} onClick={() => edits.setPicker({ kind: "newMusic", scene })}>
              + {tp("addMusic")}
            </PanelButton>
          )
        }
      >
        {bedOnly && bed ? (
          <div className={cn(row, staged.music.off && "opacity-60")}>
            <div className="flex items-center gap-2">
              {play("bed", () => (swapBed ? listen("bed", apiClient.assets.systemSounds.audioUrl(swapBed.id), 0, PREVIEW_MS, 0.6) : listen("bed", mediaUrl(videoId, bed.path), 0, PREVIEW_MS, 0.6)))}
              <div className="min-w-0 flex-1">
                <p className="truncate text-[10.5px] font-semibold text-[#F2F2F2]">{swapBed ? tp("willReplace", { name: swapBed.name }) : bed.name}</p>
                <p className="text-[9.5px] text-[#8A8A8A]">{tp("bedUnderAll")}</p>
              </div>
            </div>
            <MusicLevel timeline={timeline} scale={staged.music.scale ?? 1} {...(swapBed ? { swapBase: 0.35 } : {})} disabled={staged.music.off} onChange={(v) => edits.setBed({ scale: v })} />
            <div className="flex flex-wrap gap-1">
              <PanelButton disabled={staged.music.off} onClick={() => edits.setPicker({ kind: "bed" })}>
                {tp("changeMusic")}
              </PanelButton>
              <PanelButton tone={staged.music.off ? "plain" : "danger"} onClick={() => edits.setBed({ off: !staged.music.off })}>
                {staged.music.off ? tp("undoRemove") : tp("musicOff")}
              </PanelButton>
            </div>
          </div>
        ) : stretches.length === 0 && musicAdds.length === 0 ? (
          <p className="text-[10px] text-[#6A6A6A]">{tp("musicNone")}</p>
        ) : (
          <ul className="space-y-1.5">
            {stretches.map(stretchRow)}
            {musicAdds.map(({ m, i }) => (
              <li key={`madd-${i}`} className={cn(row, "flex items-center gap-2 space-y-0")}>
                {play(`madd:${i}`, () => listen(`madd:${i}`, apiClient.assets.systemSounds.audioUrl(m.systemId), 0, PREVIEW_MS, 0.6))}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[10.5px] font-semibold text-[#F2F2F2]">
                    <span className="me-1 text-[#3FB950]">+</span>
                    {m.name}
                  </p>
                  <p className="truncate text-[9.5px] text-[#8A8A8A]">{tp("newMusicHint")}</p>
                </div>
                <PanelButton tone="danger" onClick={() => edits.removeMusicAdd(i)}>
                  {tp("remove")}
                </PanelButton>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {/* Sound effects */}
      <Section
        title={tp("sounds")}
        action={
          <PanelButton
            disabled={own.length === 0}
            onClick={() => edits.setPicker({ kind: "add", scene, cueId: lineAtPlayhead && own.some((c) => c.id === lineAtPlayhead) ? lineAtPlayhead : own[0]!.id })}
          >
            + {tp("addSound")}
          </PanelButton>
        }
      >
        {sfx.length === 0 && adds.length === 0 ? (
          <p className="text-[10px] text-[#6A6A6A]">{tp("soundsEmpty")}</p>
        ) : (
          <ul className="space-y-1.5">
            {sfx.map(soundRow)}
            {adds.map(addRow)}
          </ul>
        )}
      </Section>

      {/* The place's background sound (a film's ambience is edited like a sound) */}
      {film && (
        <Section
          title={tf("ambience")}
          action={
            <PanelButton disabled={own.length === 0} onClick={() => edits.setPicker({ kind: "ambience", scene })}>
              + {tf("addAmbience")}
            </PanelButton>
          }
        >
          {ambience.length === 0 && added.every(({ a }) => !a.ambience) ? (
            <p className="text-[10px] text-[#6A6A6A]">{tf("ambienceNone")}</p>
          ) : (
            <ul className="space-y-1.5">
              {ambience.map(soundRow)}
              {added.filter(({ a }) => a.ambience).map(addRow)}
            </ul>
          )}
        </Section>
      )}

      {/* Words: subtitles and on-screen texts */}
      <Section title={tp("texts")}>
        {own.length + popups.length === 0 ? (
          <p className="text-[10px] text-[#6A6A6A]">{tp("textsEmpty")}</p>
        ) : (
          <div className="space-y-1">
            {[...own.map((c) => ({ ...c, popup: false })), ...popups.map((c) => ({ ...c, popup: true }))]
              .sort((a, b) => a.startMs - b.startMs)
              .map((item) => {
                const original = oneLine(item.text);
                const value = staged.text[item.id]?.text ?? original;
                const changed = value !== original;
                return (
                  <div key={item.id} className="flex items-start gap-1.5">
                    <span className="w-8 shrink-0 pt-1">{time(item.startMs)}</span>
                    <textarea
                      rows={1}
                      value={value}
                      aria-label={item.popup ? tp("popups") : tp("subtitles")}
                      onChange={(e) => edits.setWords(item.id, e.target.value, original)}
                      className={cn(
                        "min-h-[24px] flex-1 resize-y rounded-[3px] border bg-[#151515] px-1.5 py-1 text-[10.5px] leading-snug text-[#F2F2F2] outline-none focus:border-[#4BA3FF]",
                        changed ? "border-[#F5B83D]" : "border-[#333]",
                      )}
                    />
                    {item.popup && <span className="mt-1 shrink-0 rounded-[2px] bg-[#D8705F]/25 px-1 text-[8.5px] font-semibold text-[#F0A090]">{tp("popup")}</span>}
                  </div>
                );
              })}
          </div>
        )}
      </Section>
    </div>
  );
}
