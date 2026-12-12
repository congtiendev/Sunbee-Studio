import { useEffect, useState, type RefObject } from "react";

/** Frames a second of the timecode (CapCut templates are 30 fps). */
export const FPS = 30;
/** The timecode's colour (as editors show the current time). */
export const TIMECODE = "text-[#F5C518]";

/** 00:00:04:12 — hours, minutes, seconds, frames. */
export function timecode(ms: number): string {
  const frames = Math.round((Math.max(0, ms) / 1000) * FPS);
  const f = frames % FPS;
  const s = Math.floor(frames / FPS);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}:${two(f)}`;
}

/** The video's time (ms) and whether it plays, read every frame. */
export function useVideoClock(video: RefObject<HTMLVideoElement | null>) {
  const [now, setNow] = useState(0);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const v = video.current;
      if (v) {
        setNow(Math.round(v.currentTime * 1000));
        setPlaying(!v.paused);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [video]);
  return { now, playing };
}

/** Moves the video to `ms` (kept inside 0…total). */
export function seekVideo(
  video: RefObject<HTMLVideoElement | null>,
  ms: number,
  total: number,
) {
  const v = video.current;
  if (v) v.currentTime = Math.min(total, Math.max(0, ms)) / 1000;
}

/** A click on the timeline stops playing first (as CapCut): it moves the playhead there, it doesn't play on. */
export function pauseVideo(video: RefObject<HTMLVideoElement | null>) {
  const v = video.current;
  if (v && !v.paused) v.pause();
}

/** Typing in a box (a slider or a switch is not typing: Space still plays). */
function typing(el: HTMLElement | null): boolean {
  if (!el) return false;
  if (el instanceof HTMLInputElement)
    return !["range", "checkbox", "radio", "button"].includes(el.type);
  return Boolean(el.closest("textarea, select, [contenteditable=true]"));
}

/**
 * Space plays/pauses, ←/→ step a frame, Home/End jump (not while typing). Space is taken before any focused button
 * (4/12/2026, the user: "Space should stop/play"): a button clicked last (the timeline's, play's) was activated by
 * Space on key-up too and undid the toggle or added a line.
 */
export function useTransportKeys(video: RefObject<HTMLVideoElement | null>) {
  useEffect(() => {
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space" && !typing(e.target as HTMLElement | null))
        e.preventDefault();
    };
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (typing(el)) return;
      const v = video.current;
      if (!v) return;
      if (e.code === "Space") {
        e.preventDefault();
        e.stopPropagation();
        if (e.repeat) return;
        if (el instanceof HTMLButtonElement) el.blur();
        if (v.paused) void v.play();
        else v.pause();
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        v.pause();
        v.currentTime = Math.max(
          0,
          v.currentTime + (e.key === "ArrowLeft" ? -1 : 1) / FPS,
        );
      } else if (e.key === "Home") v.currentTime = 0;
      else if (e.key === "End") v.currentTime = v.duration || 0;
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", onKeyUp, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("keyup", onKeyUp, true);
    };
  }, [video]);
}
