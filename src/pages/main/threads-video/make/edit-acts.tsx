import { SwarmCursor } from "@/components/shared/agent-editor/swarm-cursor";
import { useTranslations } from "@/i18n";
import { SWARM_COLORS } from "@shared/swarm-motion";
import { useEffect, useRef, useState } from "react";

/**
 * While the video is being made (the voice read, the memes and sounds picked, the build), cursors act out an editor's
 * work on the real editor (the user's rule, 30/11/2026: "not cursors just going back and forth"): one drags a card's
 * picture from the bin onto the timeline, one opens a sound clip and turns its volume, one puts an effect on a clip from
 * a little menu. Only looks: nothing is clicked or changed. Each picks its things from the page as it goes.
 */
export function EditActs() {
  const t = useTranslations("threadsVideo.make.cards.acts");
  const root = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState<ActFrame[]>([]);

  useEffect(() => {
    const actors = ACTORS.map((actor, i) => ({
      ...actor,
      color: SWARM_COLORS[(i * 3 + 1) % SWARM_COLORS.length]!,
      x: 0,
      y: 0,
      act: null as Act | null,
      wait: performance.now() + i * 900,
    }));
    let raf = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const box = root.current?.getBoundingClientRect();
      const view = root.current?.parentElement;
      if (!box || !view) return;
      const shown: ActFrame[] = [];
      for (const actor of actors) {
        if (!actor.act && now >= actor.wait) {
          actor.act = actor.start(view, box, { x: actor.x, y: actor.y }, now);
          if (!actor.act) actor.wait = now + 800;
        }
        const act = actor.act;
        if (act) {
          const state = act.at(now);
          actor.x = state.x;
          actor.y = state.y;
          shown.push({ ...state, name: actor.name, color: actor.color });
          if (now >= act.end) {
            actor.act = null;
            actor.wait = now + 400 + Math.random() * 900;
          }
        }
      }
      setFrame(shown);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div
      ref={root}
      aria-hidden
      className="pointer-events-none absolute inset-0 z-[11] overflow-hidden"
    >
      {frame.map((f) => (
        <div key={f.name}>
          {/* What it holds or shows: a picture dragged, a volume dial, a menu of effects, a flash where it lands */}
          {f.ghost && (
            <img
              src={f.ghost.src}
              alt=""
              className="absolute w-16 rounded-md opacity-85 shadow-[0_8px_24px_rgba(0,0,0,0.6)] ring-2"
              style={{
                left: f.x + 10,
                top: f.y + 12,
                // The ring takes the actor's colour.
                boxShadow: `0 0 0 2px ${f.color}, 0 8px 24px rgba(0,0,0,0.6)`,
              }}
            />
          )}
          {f.flash && (
            <span
              className="absolute rounded-[3px]"
              style={{
                left: f.flash.x,
                top: f.flash.y,
                width: f.flash.w,
                height: f.flash.h,
                boxShadow: `0 0 0 2px ${f.color}`,
                background: `${f.color}33`,
                opacity: f.flash.opacity,
              }}
            />
          )}
          {f.dial !== undefined && (
            <span
              className="absolute flex w-36 flex-col gap-1 rounded-md border border-white/10 bg-[#1B1B1B]/95 px-2.5 py-2 text-[10px] text-[#D4D4D4] shadow-lg"
              style={{ left: f.x + 14, top: f.y - 46 }}
            >
              <span className="flex justify-between">
                <span>{t("volumeLabel")}</span>
                <span className="tabular-nums">{Math.round(f.dial)}%</span>
              </span>
              <span className="h-1 rounded-full bg-white/10">
                <span
                  className="block h-1 rounded-full"
                  style={{ width: `${f.dial}%`, background: f.color }}
                />
              </span>
            </span>
          )}
          {f.menu && (
            <span
              className="absolute flex w-32 flex-col rounded-md border border-white/10 bg-[#1B1B1B]/95 py-1 text-[10px] text-[#D4D4D4] shadow-lg"
              style={{ left: f.menu.x, top: f.menu.y }}
            >
              {EFFECTS.map((name, i) => (
                <span
                  key={name}
                  className="px-2.5 py-1"
                  style={
                    i === f.menu!.hover
                      ? { background: `${f.color}40`, color: "#fff" }
                      : undefined
                  }
                >
                  {t(`effects.${name}`)}
                </span>
              ))}
            </span>
          )}
          <SwarmCursor
            name={f.name}
            color={f.color}
            arrowPx={22}
            x={f.x}
            y={f.y}
            press={f.press}
            label={`${f.name} · ${t(f.verb)}`}
          />
        </div>
      ))}
    </div>
  );
}

/** What one actor shows at a moment of its act. */
interface ActState {
  x: number;
  y: number;
  press: number;
  verb: string;
  ghost?: { src: string };
  flash?: { x: number; y: number; w: number; h: number; opacity: number };
  dial?: number;
  menu?: { x: number; y: number; hover: number };
}
interface ActFrame extends ActState {
  name: string;
  color: string;
}
interface Act {
  end: number;
  at: (now: number) => ActState;
}
type Start = (
  view: HTMLElement,
  box: DOMRect,
  from: { x: number; y: number },
  now: number,
) => Act | null;

const EFFECTS = ["fade", "slideUp", "zoomIn", "shake"] as const;

const ease = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;
const mix = (a: number, b: number, t: number) => a + (b - a) * ease(t);
const pick = <T,>(list: T[]): T | undefined =>
  list[Math.floor(Math.random() * list.length)];

/** The things matching a selector inside the view that are on screen, as boxes relative to the overlay. */
function spots(view: HTMLElement, box: DOMRect, selector: string) {
  return [...view.querySelectorAll<HTMLElement>(selector)]
    .map((el) => ({ el, r: el.getBoundingClientRect() }))
    .filter(
      ({ r }) =>
        r.width > 4 &&
        r.height > 4 &&
        r.bottom > box.top &&
        r.top < box.bottom &&
        r.right > box.left &&
        r.left < box.right,
    )
    .map(({ el, r }) => ({
      el,
      x: r.left - box.left,
      y: r.top - box.top,
      w: r.width,
      h: r.height,
    }));
}

/** A move between two points over `ms`, starting at `t0`. */
const glide =
  (
    a: { x: number; y: number },
    b: { x: number; y: number },
    t0: number,
    ms: number,
  ) =>
  (now: number) => ({
    x: mix(a.x, b.x, (now - t0) / ms),
    y: mix(a.y, b.y, (now - t0) / ms),
  });

/** Drags a card's picture from the bin onto the timeline's card lane. */
const dragCard: Start = (view, box, from, t0) => {
  const card = pick(spots(view, box, '[data-live="bin-card"]'));
  const lane = spots(view, box, '[data-lane="card"]')[0];
  if (!card || !lane) return null;
  const src = (card.el as HTMLImageElement).src;
  const grab = { x: card.x + card.w / 2, y: card.y + card.h / 3 };
  const drop = {
    x: lane.x + lane.w * (0.35 + Math.random() * 0.55),
    y: lane.y + lane.h / 2,
  };
  const [go, hold, carry, rest] = [700, 250, 1300, 700];
  const toCard = glide(from, grab, t0, go);
  const toLane = glide(grab, drop, t0 + go + hold, carry);
  return {
    end: t0 + go + hold + carry + rest,
    at: (now) => {
      const t = now - t0;
      if (t < go) return { ...toCard(now), press: 0, verb: "pickPicture" };
      if (t < go + hold)
        return { ...grab, press: 1, verb: "dragPicture", ghost: { src } };
      if (t < go + hold + carry)
        return {
          ...toLane(now),
          press: 1,
          verb: "dragPicture",
          ghost: { src },
        };
      const left = (go + hold + carry + rest - t) / rest;
      return {
        ...drop,
        press: 0,
        verb: "dropPicture",
        flash: {
          x: drop.x - 34,
          y: lane.y + 2,
          w: 68,
          h: lane.h - 4,
          opacity: left,
        },
      };
    },
  };
};

/** Opens a sound on the effects lane and turns its volume up and down. */
const tuneSound: Start = (view, box, from, t0) => {
  const lane = pick([
    ...spots(view, box, '[data-lane="sfx"]'),
    ...spots(view, box, '[data-lane="music"]'),
  ]);
  if (!lane) return null;
  const at = {
    x: lane.x + lane.w * (0.15 + Math.random() * 0.7),
    y: lane.y + lane.h / 2,
  };
  const [go, click, turn, rest] = [800, 300, 1800, 400];
  const toSound = glide(from, at, t0, go);
  const start = 30 + Math.random() * 30;
  const peak = start + 25 + Math.random() * 20;
  const settle = start + 10 + Math.random() * 15;
  return {
    end: t0 + go + click + turn + rest,
    at: (now) => {
      const t = now - t0;
      if (t < go) return { ...toSound(now), press: 0, verb: "openSound" };
      if (t < go + click)
        return { ...at, press: 1, verb: "openSound", dial: start };
      if (t < go + click + turn) {
        const u = (t - go - click) / turn;
        const dial =
          u < 0.55
            ? mix(start, peak, u / 0.55)
            : mix(peak, settle, (u - 0.55) / 0.45);
        return {
          x: at.x + (dial - start) * 1.4,
          y: at.y,
          press: 1,
          verb: "volume",
          dial,
        };
      }
      return {
        x: at.x + (settle - start) * 1.4,
        y: at.y,
        press: 0,
        verb: "volume",
        dial: settle,
      };
    },
  };
};

/** Clicks a clip, opens a menu of effects and picks one; the clip lights up. */
const addEffect: Start = (view, box, from, t0) => {
  const clip = pick(spots(view, box, '[data-live="card-clip"]'));
  if (!clip) return null;
  const at = { x: clip.x + clip.w / 2, y: clip.y + clip.h / 2 };
  const menu = { x: at.x + 8, y: at.y - 92 };
  const choice = Math.floor(Math.random() * EFFECTS.length);
  const item = { x: menu.x + 40, y: menu.y + 10 + choice * 21 };
  const [go, click, browse, pickMs, rest] = [800, 300, 900, 250, 700];
  const toClip = glide(from, at, t0, go);
  const toItem = glide(at, item, t0 + go + click, browse);
  return {
    end: t0 + go + click + browse + pickMs + rest,
    at: (now) => {
      const t = now - t0;
      if (t < go) return { ...toClip(now), press: 0, verb: "pickClip" };
      if (t < go + click)
        return {
          ...at,
          press: 1,
          verb: "addEffect",
          menu: { ...menu, hover: -1 },
        };
      if (t < go + click + browse) {
        const p = toItem(now);
        const hover = Math.max(
          0,
          Math.min(EFFECTS.length - 1, Math.floor((p.y - menu.y - 4) / 21)),
        );
        return { ...p, press: 0, verb: "addEffect", menu: { ...menu, hover } };
      }
      if (t < go + click + browse + pickMs)
        return {
          ...item,
          press: 1,
          verb: `effects.${EFFECTS[choice]!}`,
          menu: { ...menu, hover: choice },
        };
      const left = (go + click + browse + pickMs + rest - t) / rest;
      return {
        ...item,
        press: 0,
        verb: `effects.${EFFECTS[choice]!}`,
        flash: { x: clip.x, y: clip.y, w: clip.w, h: clip.h, opacity: left },
      };
    },
  };
};

/** The actors: each named for its job (in English) and doing only that. */
const ACTORS: { name: string; start: Start }[] = [
  { name: "Editor", start: dragCard },
  { name: "Foley", start: tuneSound },
  { name: "Animator", start: addEffect },
];
