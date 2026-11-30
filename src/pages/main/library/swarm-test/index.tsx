import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { useTranslations } from "@/i18n";
import { cn } from "@/utils";
import {
  SWARM_CURSORS,
  SWARM_MS,
  swarmArrowPx,
  swarmFlightAt,
  swarmFlights,
} from "@shared/swarm-motion";
import {
  buildCursorPx,
  buildProgress,
  cursorAt,
  cursorRole,
  elementAt,
  overlayUnit,
  planSwarmBuild,
  type CursorRole,
} from "@shared/swarm-build";
import { TIMELINE_CANVAS } from "@shared/timeline";
import { useEffect, useMemo, useRef, useState } from "react";
import { BuildElementView } from "./build-elements";
import { finishedFrame, mockLayout } from "./mock-layout";
import { SwarmCursor } from "@/components/shared/agent-editor/swarm-cursor";
import { EditorStage } from "@/components/shared/agent-editor/editor-stage";
import { editorWords, useEditorLabels } from "@/components/shared/agent-editor/labels";
import { EDITOR_SCREEN, planEditorBuild } from "@shared/swarm-editor";
import { CentreMark, ProgressPanel, Rulers, StatusBar } from "./stage-chrome";

type Ratio = "16:9" | "9:16" | "1:1";
/** "editor": the team builds a video in an editor; "build": a layout in a design tool; "orbit": step 3's flight. */
type Mode = "editor" | "build" | "orbit";

/** What a build uses: every knob at 1, 14 cursors, 3.4 s. */
const DEFAULTS = {
  count: SWARM_CURSORS,
  durationMs: SWARM_MS,
  ring: 1,
  spin: 1,
  size: 1,
};
const RATIOS: Ratio[] = ["16:9", "9:16", "1:1"];
const COLORS = ["#f3efe6", "#d9d9d9", "#1f2937", "#0f766e"];
const SPEEDS = [0.25, 0.5, 1];
/** A pause between two plays when looping, so the start and the end can be told apart. */
const LOOP_GAP_MS = 700;

const fmt = (n: number) => n.toFixed(2).replace(/\.?0+$/, "").replace(".", ",");

/**
 * "Thử bầy con trỏ": plays the swarm of cursors in the browser, from the same motion (`shared/swarm-motion.ts`) and
 * the same cursor layout the builder turns into CapCut clips, over a colour or a picture of one's own, with the knobs
 * a build doesn't expose. Nothing goes to the server and nothing is saved: it is for looking.
 */
export default function SwarmTestPage() {
  const t = useTranslations("swarmTest");
  const te = useTranslations("agentEditor");
  const [mode, setMode] = useState<Mode>("editor");
  const [scenePictures, setScenePictures] = useState<string[]>([]);
  const sceneInput = useRef<HTMLInputElement>(null);
  const [showNames, setShowNames] = useState(false);
  const [ratio, setRatio] = useState<Ratio>("16:9");
  const [count, setCount] = useState(DEFAULTS.count);
  const [durationMs, setDurationMs] = useState(DEFAULTS.durationMs);
  const [ring, setRing] = useState(DEFAULTS.ring);
  const [spin, setSpin] = useState(DEFAULTS.spin);
  const [size, setSize] = useState(DEFAULTS.size);
  const [seed, setSeed] = useState("1");
  const [color, setColor] = useState(COLORS[0]!);
  const [picture, setPicture] = useState<string | null>(null);
  const [playing, setPlaying] = useState(true);
  const [loop, setLoop] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [now, setNow] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);

  // The canvas a build would use for this frame, and the flight (worked out here, like the builder does).
  const canvas = TIMELINE_CANVAS[ratio];
  const flights = useMemo(
    () => swarmFlights(canvas, count, durationMs, seed, { ring, spin, size }),
    [canvas, count, durationMs, seed, ring, spin, size],
  );
  const arrowPx = swarmArrowPx(canvas.height, { size });
  const plan = useMemo(() => {
    const labels = {
      title: t("mock.title"),
      line1: t("mock.line1"),
      line2: t("mock.line2"),
      button: t("mock.button"),
      card: t("mock.card"),
      caption: t("mock.caption"),
      parts: {
        backdrop: t("parts.backdrop"),
        title: t("parts.title"),
        body: t("parts.body"),
        button: t("parts.button"),
        buttonText: t("parts.buttonText"),
        card: t("parts.card"),
        picture: t("parts.picture"),
        cardTitle: t("parts.cardTitle"),
        tile: t("parts.tile"),
        caption: t("parts.caption"),
      },
    };
    return planSwarmBuild(canvas, mockLayout(canvas, { picture, color }, labels), {
      count,
      seed,
      tuning: { ring, spin, size },
    });
  }, [t, canvas, picture, color, count, seed, ring, spin, size]);
  const editorPlan = useMemo(
    () =>
      planEditorBuild({
        count,
        seed,
        words: editorWords(te),
      }),
    [te, count, seed],
  );
  const editorLabels = useEditorLabels(te("project"));
  /** Overlay "pixels" (outline, handles, badge) sized for the frame, readable once scaled down. */
  const unit = overlayUnit(canvas);
  const buildPx = buildCursorPx(canvas, { size });
  const roleName = (role: CursorRole) => t(`roles.${role}`);
  // A knob moved: the new flight plays from the start.
  const current: object = mode === "editor" ? editorPlan : mode === "build" ? plan : flights;
  const [playingWhat, setPlayingWhat] = useState<object>(current);
  if (playingWhat !== current) {
    setPlayingWhat(current);
    setNow(0);
    setPlaying(true);
  }

  // The stage is drawn at the canvas's own pixels and scaled down to the width it has.
  const stage = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const watch = new ResizeObserver(() => setShown(el.clientWidth));
    watch.observe(el);
    setShown(el.clientWidth);
    return () => watch.disconnect();
  }, []);

  // The clock: moves `now` while playing; at the end it stops, or starts again after a short pause.
  const length = mode === "editor" ? editorPlan.durationMs : mode === "build" ? plan.durationMs : durationMs;
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let last = performance.now();
    const tick = (stamp: number) => {
      // (A frame's stamp can be a little older than the moment the clock started: never go back.)
      const step = Math.max(0, stamp - last) * speed;
      last = Math.max(last, stamp);
      setNow((prev) => {
        const next = prev + step;
        if (next < length + (loop ? LOOP_GAP_MS : 0)) return next;
        if (loop) return 0;
        setPlaying(false);
        return length;
      });
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, speed, loop, length]);

  // The picture chosen as background lives only in this tab.
  useEffect(() => () => {
    if (picture) URL.revokeObjectURL(picture);
  }, [picture]);

  const reset = () => {
    setCount(DEFAULTS.count);
    setDurationMs(DEFAULTS.durationMs);
    setRing(DEFAULTS.ring);
    setSpin(DEFAULTS.spin);
    setSize(DEFAULTS.size);
  };
  const replay = () => {
    setNow(0);
    setPlaying(true);
  };

  const at = Math.min(now, length);

  const knob = (
    label: string,
    value: number,
    set: (v: number) => void,
    min: number,
    max: number,
    step: number,
    shown: string,
  ) => (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-sm">
        <Label className="font-medium text-gray-700 dark:text-gray-300">
          {label}
        </Label>
        <span className="text-gray-500 tabular-nums dark:text-gray-400">
          {shown}
        </span>
      </div>
      <Slider
        value={[value]}
        min={min}
        max={max}
        step={step}
        onValueChange={(v) => set(Array.isArray(v) ? v[0]! : v)}
      />
    </div>
  );

  return (
    <>
      <PageMeta title={t("title")} description={t("intro")} />
      <PageBreadcrumb pageTitle={t("title")} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-3 rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.03]">
          <div className="flex justify-center">
            <div
              ref={stage}
              className="relative w-full overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800"
              style={{
                aspectRatio: mode === "editor" ? `${EDITOR_SCREEN.width} / ${EDITOR_SCREEN.height}` : `${canvas.width} / ${canvas.height}`,
                maxWidth: mode !== "editor" && canvas.height > canvas.width ? "26rem" : undefined,
                background: mode === "editor" ? "#15161A" : mode === "build" ? "#ffffff" : color,
              }}
            >
              {mode === "orbit" && picture && (
                <img
                  src={picture}
                  alt=""
                  className="absolute inset-0 size-full object-cover"
                />
              )}
              {mode === "editor" && (
                <div
                  className="absolute start-0 top-0 origin-top-left"
                  style={{
                    width: EDITOR_SCREEN.width,
                    height: EDITOR_SCREEN.height,
                    transform: `scale(${shown / EDITOR_SCREEN.width})`,
                  }}
                >
                  <EditorStage plan={editorPlan} ms={at} media={{ backdrops: scenePictures }} labels={editorLabels} showNames={showNames} />
                </div>
              )}
              <div
                className="absolute start-0 top-0 origin-top-left"
                style={{
                  width: canvas.width,
                  height: canvas.height,
                  transform: `scale(${shown / canvas.width})`,
                  display: mode === "editor" ? "none" : undefined,
                }}
              >
                {mode === "build" ? (
                  <>
                    {/* The finished page first, fading to white before the swarm comes. */}
                    {at < plan.fadeMs && (
                      <div className="absolute inset-0" style={{ opacity: 1 - at / plan.fadeMs }}>
                        {plan.elements.map((timing) => (
                          <BuildElementView
                            key={timing.element.id}
                            timing={timing}
                            frame={finishedFrame(timing)}
                            unit={unit}
                            canvas={canvas}
                            agent={plan.cursors[timing.cursor]!}
                          />
                        ))}
                      </div>
                    )}
                    <CentreMark plan={plan} ms={at} />
                    {plan.elements.map((timing) => (
                      <BuildElementView
                        key={timing.element.id}
                        timing={timing}
                        frame={elementAt(timing, at)}
                        unit={unit}
                        canvas={canvas}
                        agent={plan.cursors[timing.cursor]!}
                      />
                    ))}
                    <Rulers
                      plan={plan}
                      ms={at}
                      unit={unit}
                      canvas={canvas}
                      selected={plan.elements
                        .map((timing) => elementAt(timing, at))
                        .filter((f) => f.selected)
                        .map((f) => f.box)}
                    />
                    {plan.cursors.map((cursor, i) => {
                      const f = cursorAt(cursor, at);
                      const role = cursorRole(plan, i, at);
                      return (
                        <SwarmCursor
                          key={i}
                          name={cursor.name}
                          color={cursor.color}
                          arrowPx={buildPx}
                          x={f.x}
                          y={f.y}
                          rotation={f.rotation}
                          shape={f.shape}
                          press={f.press}
                          showName={showNames}
                          label={role ? `${cursor.name} · ${roleName(role)}` : undefined}
                        />
                      );
                    })}
                    <ProgressPanel
                      plan={plan}
                      ms={at}
                      unit={unit}
                      canvas={canvas}
                      active={plan.cursors.filter((_, i) => cursorRole(plan, i, at)).length}
                      labels={{
                        title: t("progress.title"),
                        parts: t("progress.parts"),
                        working: t("progress.working"),
                        stages: {
                          claimed: t("progress.claimed"),
                          drawing: t("progress.drawing"),
                          typing: t("progress.typing"),
                          filling: t("progress.filling"),
                          review: t("progress.review"),
                          done: t("progress.done"),
                        },
                      }}
                    />
                    <StatusBar
                      plan={plan}
                      ms={at}
                      unit={unit}
                      canvas={canvas}
                      {...buildProgress(plan, at)}
                      labels={{ scanning: t("hud.scanning"), cursors: t("hud.cursors"), layers: t("hud.layers") }}
                    />
                  </>
                ) : (
                  flights.map((flight, i) => {
                    const p = swarmFlightAt(flight, at, durationMs);
                    return (
                      <SwarmCursor
                        key={i}
                        name={flight.name}
                        color={flight.color}
                        arrowPx={arrowPx}
                        x={p.x}
                        y={p.y}
                        opacity={p.opacity}
                        showName={showNames}
                      />
                    );
                  })
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button size="sm" onClick={() => (playing ? setPlaying(false) : now >= length ? replay() : setPlaying(true))}>
              {playing ? t("pause") : t("play")}
            </Button>
            <Button size="sm" variant="outline" onClick={replay}>
              {t("replay")}
            </Button>
            <div className="min-w-40 flex-1">
              <Slider
                value={[at]}
                min={0}
                max={length}
                step={10}
                onValueChange={(v) => {
                  setPlaying(false);
                  setNow(Array.isArray(v) ? v[0]! : v);
                }}
              />
            </div>
            <span className="w-24 text-end text-sm text-gray-500 tabular-nums dark:text-gray-400">
              {(at / 1000).toFixed(2).replace(".", ",")} / {(length / 1000).toFixed(1).replace(".", ",")} s
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-sm text-gray-600 dark:text-gray-300">
            <span className="flex items-center gap-2">
              {t("speed")}
              {SPEEDS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSpeed(s)}
                  className={cn(
                    "cursor-pointer rounded-lg px-2 py-0.5 tabular-nums",
                    s === speed
                      ? "bg-brand-500 text-white"
                      : "bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-white/5 dark:text-gray-300 dark:hover:bg-white/10",
                  )}
                >
                  {fmt(s)}×
                </button>
              ))}
            </span>
            <label className="flex items-center gap-2">
              <Switch size="sm" checked={loop} onCheckedChange={setLoop} />
              {t("loop")}
            </label>
            <label className="flex items-center gap-2">
              <Switch size="sm" checked={showNames} onCheckedChange={setShowNames} />
              {t("names")}
            </label>
          </div>
          <p className="text-xs text-gray-500 dark:text-gray-400">{t("sameAsBuild")}</p>
        </div>

        <div className="space-y-5 rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.03]">
          <p className="text-sm text-gray-600 dark:text-gray-300">{t("intro")}</p>

          <div className="space-y-2">
            <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">
              {t("mode")}
            </Label>
            <div className="flex gap-2">
              {(["editor", "build", "orbit"] as const).map((m) => (
                <Button
                  key={m}
                  size="sm"
                  variant={m === mode ? "default" : "outline"}
                  onClick={() => setMode(m)}
                >
                  {t(m === "editor" ? "modeEditor" : m === "build" ? "modeBuild" : "modeOrbit")}
                </Button>
              ))}
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {t(mode === "editor" ? "modeEditorHint" : mode === "build" ? "modeBuildHint" : "modeOrbitHint")}
            </p>
            {mode === "editor" && (
              <>
                <Button size="sm" variant="outline" onClick={() => sceneInput.current?.click()}>
                  {t("pickScenes")}
                </Button>
                <input
                  ref={sceneInput}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    const files = [...(e.target.files ?? [])].slice(0, 6);
                    if (files.length) setScenePictures(files.map((f) => URL.createObjectURL(f)));
                    e.target.value = "";
                  }}
                />
              </>
            )}
          </div>

          <div className="space-y-2">
            <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">
              {t("ratio")}
            </Label>
            <div className="flex gap-2">
              {RATIOS.map((r) => (
                <Button
                  key={r}
                  size="sm"
                  variant={r === ratio ? "default" : "outline"}
                  onClick={() => setRatio(r)}
                >
                  {r}
                </Button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">
              {t("background")}
            </Label>
            <div className="flex flex-wrap items-center gap-2">
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={c}
                  onClick={() => {
                    setPicture(null);
                    setColor(c);
                  }}
                  className={cn(
                    "size-8 cursor-pointer rounded-lg border-2",
                    !picture && c === color
                      ? "border-brand-500"
                      : "border-gray-200 dark:border-gray-700",
                  )}
                  style={{ background: c }}
                />
              ))}
              <Button size="sm" variant="outline" onClick={() => fileInput.current?.click()}>
                {t("pickPicture")}
              </Button>
              <input
                ref={fileInput}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) setPicture(URL.createObjectURL(file));
                  e.target.value = "";
                }}
              />
            </div>
          </div>

          {knob(t("count"), count, setCount, 4, 30, 1, String(count))}
          {mode === "orbit" &&
            knob(t("duration"), durationMs, setDurationMs, 1500, 6000, 100, `${fmt(durationMs / 1000)} s`)}
          {knob(t("ring"), ring, setRing, 0.4, 1.6, 0.05, `×${fmt(ring)}`)}
          {knob(t("spin"), spin, setSpin, 0.3, 2.5, 0.05, `×${fmt(spin)}`)}
          {knob(t("size"), size, setSize, 0.5, 2, 0.05, `×${fmt(size)}`)}

          <div className="space-y-2">
            <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">
              {t("seed")}
            </Label>
            <div className="flex gap-2">
              <Input
                className="h-9"
                value={seed}
                maxLength={64}
                onChange={(e) => setSeed(e.target.value)}
              />
              <Button
                size="sm"
                variant="outline"
                onClick={() => setSeed(String(Math.floor(Math.random() * 100000)))}
              >
                {t("shuffle")}
              </Button>
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400">{t("seedHint")}</p>
          </div>

          <div className="space-y-2 border-t border-gray-100 pt-4 dark:border-gray-800">
            <Button size="sm" variant="outline" onClick={reset}>
              {t("reset")}
            </Button>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {t("summary", {
                count,
                duration: fmt(durationMs / 1000),
                ring: fmt(ring),
                spin: fmt(spin),
                size: fmt(size),
              })}
            </p>
          </div>
        </div>
      </div>
    </>
  );
}
