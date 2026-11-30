import { EditorStage } from "@/components/shared/agent-editor/editor-stage";
import { editorWords, useEditorLabels } from "@/components/shared/agent-editor/labels";
import { useTranslations } from "@/i18n";
import { apiClient } from "@/lib/api-client";
import type { BuildPreviewResponse, EditBuildEvent } from "@shared/edit-plan";
import { EDITOR_SCREEN, MAX_VIEW_SCENES } from "@shared/swarm-editor";
import { LIVE_STAGES, LiveEditorBuild, liveStages } from "@shared/swarm-live";
import { useEffect, useMemo, useRef, useState } from "react";

/** How many cursors work in the view. */
const TEAM = 10;

/** The narration cut into short lines (the view's sample subtitles until the build's own arrive). */
function linesOf(scenes: BuildPreviewResponse["scenes"]): string[] {
  return scenes
    .flatMap((s) => s.narration.split(/(?<=[.!?…])\s+/))
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 12);
}

/**
 * Step 3 while a build runs: an editor where a team of cursors replays what the builder reports it is doing — the
 * video's own pictures dropped where the build laid them, its cut-outs placed in their boxes, its sounds, music,
 * ambience, texts and subtitles, the AI's look — with the build's real per cent and step. Nothing here changes the
 * build; it only shows it.
 */
export function AgentBuildView({
  videoId,
  range,
  percent,
  label,
  events,
  done,
  onFinished,
}: {
  videoId: string;
  range?: { fromScene?: number; toScene?: number };
  percent: number;
  label: string;
  events: EditBuildEvent[];
  /** The build has ended: the view finishes what it shows, then calls `onFinished`. */
  done: boolean;
  onFinished: () => void;
}) {
  "use no memo";
  const te = useTranslations("agentEditor");
  const [preview, setPreview] = useState<BuildPreviewResponse | null>(null);
  const [engine, setEngine] = useState<LiveEditorBuild | null>(null);
  const [started] = useState(() => performance.now());
  const [now, setNow] = useState(0);
  const stage = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const labels = useEditorLabels(preview?.videoName ?? "");
  const from = range?.fromScene;
  const to = range?.toScene;

  // The scenes of the build and their pictures, once; then the team that will replay it.
  useEffect(() => {
    let alive = true;
    const ready = (p: BuildPreviewResponse) => {
      if (!alive) return;
      // Fetch every picture now: big drawings would otherwise show up black for a moment as they are dropped.
      for (const ref of Object.values(p.pictures)) new Image().src = ref.src;
      for (const s of p.scenes) if (s.backdropUrl) new Image().src = s.backdropUrl;
      setPreview(p);
      setEngine(new LiveEditorBuild({ seed: videoId, count: TEAM, preview: p, words: editorWords(te, { subtitles: linesOf(p.scenes) }) }));
    };
    apiClient.editPlan
      .buildPreview(videoId, { fromScene: from, toScene: to })
      .then(ready)
      .catch(() => ready({ videoName: "", scenes: [], pictures: {} }));
    return () => {
      alive = false;
    };
  }, [videoId, from, to, te]);

  // What the build did, as it arrives.
  useEffect(() => {
    engine?.ingest(events, performance.now() - started);
  }, [engine, events, started]);
  // The build is over: what is left plays out quickly, Export is pressed, then the view hands over.
  useEffect(() => {
    if (!done) return;
    if (!engine) {
      onFinished();
      return;
    }
    const closeAt = engine.finish(performance.now() - started);
    const wait = Math.min(14000, Math.max(800, closeAt - (performance.now() - started)));
    const timer = window.setTimeout(onFinished, wait);
    return () => window.clearTimeout(timer);
  }, [done, engine, started, onFinished]);

  // While the build waits on the AI, the team keeps at what this stage is about.
  const stageNow = [...LIVE_STAGES].reverse().find((s) => percent >= s.from)?.key ?? "voice";
  useEffect(() => {
    if (!engine || done) return;
    const timer = window.setInterval(() => {
      const t = performance.now() - started;
      engine.tick(t);
      engine.idle(t, stageNow);
    }, 250);
    return () => window.clearInterval(timer);
  }, [engine, done, stageNow, started]);

  // The clock.
  useEffect(() => {
    let frame = 0;
    let last = 0;
    const tick = (stamp: number) => {
      // 30 frames a second: smooth for cursors, half the drawing of a long timeline.
      if (stamp - last >= 32) {
        last = stamp;
        setNow(performance.now() - started);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [started]);

  // Drawn at the editor's own size and scaled to the width there is.
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const watch = new ResizeObserver(() => setWidth(el.clientWidth));
    watch.observe(el);
    setWidth(el.clientWidth);
    return () => watch.disconnect();
  }, []);

  const media = useMemo(() => {
    const scenes = preview?.scenes.slice(0, MAX_VIEW_SCENES) ?? [];
    return { backdrops: scenes.map((s) => s.backdropUrl), sprites: scenes.map((s) => s.sprite) };
  }, [preview]);
  return (
    <div
      ref={stage}
      role="status"
      aria-live="polite"
      aria-label={`${Math.round(percent)}% · ${label}`}
      className="relative w-full overflow-hidden rounded-2xl border border-gray-200 bg-[#121212] dark:border-gray-800"
      style={{ aspectRatio: `${EDITOR_SCREEN.width} / ${EDITOR_SCREEN.height}` }}
    >
      {engine && width > 0 && (
        <div className="absolute start-0 top-0 origin-top-left" style={{ width: EDITOR_SCREEN.width, height: EDITOR_SCREEN.height, transform: `scale(${width / EDITOR_SCREEN.width})` }}>
          <EditorStage
            plan={engine.plan()}
            ms={now}
            media={media}
            labels={labels}
            showNames={false}
            live={{ percent, label }}
            stagesView={liveStages(percent)}
          />
        </div>
      )}
      {/* The editor only shows the build: nothing in it can be pressed. */}
      <div className="absolute inset-0 cursor-not-allowed" aria-hidden />
    </div>
  );
}
