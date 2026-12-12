import type {
  CapcutTemplate,
  CapcutTemplateWork,
} from "@shared/capcut-templates";
import { useEffect, useRef, useState, type RefObject } from "react";
import { SlotMedia } from "./slot-media";
import {
  duckDbOf,
  duckGain,
  duckLevelOf,
  duckWindows,
  voiceBalance,
} from "@shared/capcut-templates";
import { soundGroup } from "@/lib/sound-focus";
import { audioWithGain, setLevel, TEMPLATE_SOUND_GROUP } from "./audio-gain";
import { takeUrl, useTakes } from "./work";

/** How finely the layer follows the video's clock (ms): picks change at segment edges, never finer than this. */
const STEP_MS = 40;
/** A video clock that has not moved for this long (ms) while "playing" is stalled: its sounds wait. */
const STALL_MS = 120;

/**
 * The user's work laid over the template's own preview video (4/12/2026, the user: "when a picture goes in, Sunbee's
 * preview must change too, in step with CapCut"): each slot's pick shows in that slot's segments, at the place and
 * size CapCut gives the slot (`template.segments`, read from the template's edit), above the tracks below it; the
 * voice lines that were read play from their start at their level while the video plays with sound. The exact result
 * is CapCut's own export ("Xuất & so").
 */
/** The key of the background music among the playing sounds. */
const MUSIC_KEY = "__music";

export function PreviewLayer({
  template,
  work,
  video,
  muted,
}: {
  template: CapcutTemplate;
  work: CapcutTemplateWork;
  video: RefObject<HTMLVideoElement | null>;
  muted: boolean;
}) {
  useTakes();
  const [now, setNow] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState<{ w: number; h: number } | null>(null);
  const audios = useRef(new Map<string, HTMLAudioElement>());

  // The video is drawn cover-fit in the screen: the layer takes the same rectangle.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const aspect =
      template.width && template.height
        ? template.width / template.height
        : 9 / 16;
    const measure = () => {
      const W = el.clientWidth;
      const H = el.clientHeight;
      setFrame(
        W / H > aspect ? { w: W, h: W / aspect } : { w: H * aspect, h: H },
      );
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [template.width, template.height]);

  // The latest work and sound state for the clock below (read each frame; the loop itself runs once).
  const latest = useRef({ voice: work.voice, music: work.music, muted });
  useEffect(() => {
    latest.current = { voice: work.voice, music: work.music, muted };
  });

  // The clock: the video's time, and each voice line played/paused/sought to match it.
  useEffect(() => {
    let raf = 0;
    const playing = audios.current;
    // When the video's clock last moved: a video "playing" but stalled (loading, seeking, waiting for data — e.g. while
    // a new voice's take loads) keeps one time, and syncing the voice to it pulled the voice back to the same place
    // every frame: "Hào hào hào hào…" (8/12/2026). A stalled clock holds the sounds instead.
    let lastT = -1;
    let movedAt = 0;
    const loop = () => {
      const { voice, music, muted } = latest.current;
      const lines = (voice?.lines ?? []).filter((l) => l.text.trim());
      const v = video.current;
      const t = v ? v.currentTime * 1000 : 0;
      setNow(Math.floor(t / STEP_MS) * STEP_MS);
      const clock = performance.now();
      if (t !== lastT) {
        lastT = t;
        movedAt = clock;
      }
      const running =
        v !== null &&
        !v.paused &&
        !v.seeking &&
        v.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA &&
        clock - movedAt < STALL_MS;
      const live = running && !muted;
      // Where a voice is heard, for lowering the music under it (on unless turned off).
      const spans: { startMs: number; lengthMs: number }[] = [];
      for (const line of lines) {
        const url = voice ? takeUrl(voice.profileId, line.text, voice) : null;
        let audio = playing.get(line.id);
        if (!url) {
          audio?.pause();
          continue;
        }
        if (!audio || audio.dataset.src !== url) {
          audio?.pause();
          audio = soundGroup(audioWithGain(url), TEMPLATE_SOUND_GROUP);
          audio.dataset.src = url;
          playing.set(line.id, audio);
        }
        // The take is already at the voice's speed and evened loudness; past 100% the music goes down instead.
        setLevel(audio, voiceBalance(voice?.volume).voice);
        // From its start on the timeline, its trimmed head skipped, cut at its length.
        if (!Number.isNaN(audio.duration))
          spans.push({
            startMs: line.startMs,
            lengthMs: line.lengthMs ?? audio.duration * 1000 - (line.inMs ?? 0),
          });
        const played = (t - line.startMs) / 1000;
        const into = played + (line.inMs ?? 0) / 1000;
        const inside =
          played >= 0 &&
          (line.lengthMs === undefined || played * 1000 < line.lengthMs) &&
          (Number.isNaN(audio.duration) || into < audio.duration) &&
          t < template.durationMs;
        if (live && inside) {
          if (audio.paused) {
            audio.currentTime = into;
            void audio.play().catch(() => {});
          } else if (Math.abs(audio.currentTime - into) > 0.25)
            audio.currentTime = into;
        } else if (!audio.paused) audio.pause();
      }
      const duck =
        (voice?.duck !== false && spans.length
          ? duckGain(
              t,
              duckWindows(spans),
              duckLevelOf(duckDbOf(voice?.duckDb)),
            )
          : 1) * (lines.length ? voiceBalance(voice?.volume).music : 1);
      // The template's own sound plays from the video: lowered there.
      if (v && !music && Math.abs(v.volume - duck) > 0.01) v.volume = duck;
      // The picked background music (the video itself is muted then): where it was laid, at its level.
      const musicUrl = music
        ? music.own
          ? template.soundUrl || null
          : `/api/files/${music.fileId}`
        : null;
      let track = playing.get(MUSIC_KEY);
      if (track && track.dataset.src !== musicUrl) {
        track.pause();
        playing.delete(MUSIC_KEY);
        track = undefined;
      }
      if (musicUrl && music) {
        if (!track) {
          track = soundGroup(audioWithGain(musicUrl), TEMPLATE_SOUND_GROUP);
          track.dataset.src = musicUrl;
          playing.set(MUSIC_KEY, track);
        }
        setLevel(track, music.volume * duck);
        // At its speed (as CapCut plays it, pitch kept): the file runs `speed` times as fast as the timeline.
        const speed = music.speed ?? 1;
        if (track.playbackRate !== speed) track.playbackRate = speed;
        const played = ((t - (music.startMs ?? 0)) / 1000) * speed;
        const into = played + (music.inMs ?? 0) / 1000;
        const inside =
          played >= 0 &&
          (music.lengthMs === undefined || played * 1000 < music.lengthMs) &&
          (Number.isNaN(track.duration) || into < track.duration);
        if (live && inside) {
          if (track.paused) {
            track.currentTime = into;
            void track.play().catch(() => {});
          } else if (Math.abs(track.currentTime - into) > 0.25)
            track.currentTime = into;
        } else if (!track.paused) track.pause();
      }
      for (const [id, audio] of playing)
        if (id !== MUSIC_KEY && !lines.some((l) => l.id === id)) {
          audio.pause();
          playing.delete(id);
        }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      for (const audio of playing.values()) audio.pause();
    };
  }, [video, template.durationMs, template.soundUrl]);

  const shown = template.segments
    .map((seg, order) => ({ seg, order }))
    .filter(
      ({ seg }) =>
        seg.slot &&
        work.photoFileIds[seg.slot - 1] &&
        now >= seg.startMs &&
        now < seg.startMs + seg.durationMs,
    );

  return (
    <div
      ref={box}
      className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
    >
      {frame ? (
        <div
          className="relative shrink-0 overflow-hidden"
          style={{ width: frame.w, height: frame.h }}
        >
          {shown.map(({ seg, order }) => (
            <div
              key={`${order}-${work.photoFileIds[seg.slot! - 1]}`}
              className="absolute overflow-hidden"
              style={{
                left: `${seg.box.x * 100}%`,
                top: `${seg.box.y * 100}%`,
                width: `${seg.box.w * 100}%`,
                height: `${seg.box.h * 100}%`,
                zIndex: seg.track + 1,
              }}
            >
              <SlotMedia
                fileId={work.photoFileIds[seg.slot! - 1]}
                alt=""
                playing
              />
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
