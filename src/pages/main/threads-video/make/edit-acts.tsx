import { SwarmCursor } from "@/components/shared/agent-editor/swarm-cursor";
import { useTranslations } from "@/i18n";
import type { ThreadsBuildStatus } from "@shared/threads-video";
import { SWARM_COLORS } from "@shared/swarm-motion";
import { useEffect, useRef, useState } from "react";

/** What the build is doing now, as the cursors need it. */
export interface ActsState {
  build: ThreadsBuildStatus;
  /** Cards laid on the timeline so far (null: they are all there already — a video built before). */
  laid: number | null;
  /** Cards in the video. */
  cards: number;
}

/**
 * While the video is built, cursors act out the step the build is REALLY in, on the real editor (the user's rule,
 * 2/12/2026: "the cursors follow the build: the first build drags each picture down to the timeline and lines them up;
 * at the voice step a voice is dragged onto the timeline and adjusted, so I see what is really loading"):
 * - Editor: on a first build lays the cards one by one from the bin into their slots on the timeline (`onLaid` shows
 *   each one landed); while the picture is put together it works the clip being rendered; at the end it saves.
 * - Meme Curator / Foley: while the AI picks the memes and sounds, they drag them onto their tracks.
 * - Narrator: reads the cards' words while they are made ready, then drags each voice part into its slot as the build
 *   reads it and trims it there until the next part is read (the slot fills as the part really comes in).
 * - Foley mixes the sounds while the picture is put together.
 * A cursor only shows while its job is under way. Only looks: nothing is clicked or changed.
 */
export function EditActs({
  state,
  onLaid,
}: {
  state: ActsState;
  /** A card was dropped into its slot. */
  onLaid: () => void;
}) {
  const t = useTranslations("threadsVideo.make.cards.acts");
  const root = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState<ActFrame[]>([]);
  const live = useRef({ state, onLaid });
  live.current = { state, onLaid };

  useEffect(() => {
    const actors = ACTORS.map((actor, i) => ({
      ...actor,
      color: SWARM_COLORS[(i * 3 + 1) % SWARM_COLORS.length]!,
      x: -1,
      y: -1,
      act: null as Act | null,
      wait: performance.now() + i * 500,
      turn: 0,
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
          // A cursor first seen comes in from the middle of the editor.
          const from =
            actor.x < 0 ? { x: box.width / 2, y: box.height / 2 } : actor;
          actor.act = actor.start({
            view,
            box,
            from: { x: from.x, y: from.y },
            now,
            state: live.current.state,
            turn: actor.turn++,
            onLaid: () => live.current.onLaid(),
          });
          if (!actor.act) actor.wait = now + 600;
        }
        const act = actor.act;
        if (!act) continue;
        const state = act.at(now);
        actor.x = state.x;
        actor.y = state.y;
        shown.push({ ...state, name: actor.name, color: actor.color });
        if (now >= act.end || act.over?.(live.current.state)) {
          act.done?.();
          actor.act = null;
          actor.wait = now + 150 + Math.random() * 350;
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
          {/* What it holds or shows: a picture, a voice or a sound dragged, a volume dial, a menu, a flash */}
          {f.ghost?.src && (
            <img
              src={f.ghost.src}
              alt=""
              className="absolute w-16 rounded-md bg-white opacity-90"
              style={{
                left: f.x + 10,
                top: f.y + 12,
                // The ring takes the actor's colour.
                boxShadow: `0 0 0 2px ${f.color}, 0 8px 24px rgba(0,0,0,0.6)`,
              }}
            />
          )}
          {f.ghost?.label && (
            <span
              className="absolute flex h-6 max-w-40 items-center gap-1 truncate rounded-[3px] px-1.5 text-[10px] text-white"
              style={{
                left: f.x + 10,
                top: f.y + 12,
                background: f.ghost.tint ?? f.color,
                boxShadow: `0 0 0 2px ${f.color}, 0 8px 24px rgba(0,0,0,0.6)`,
              }}
            >
              {f.ghost.label}
            </span>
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
  ghost?: { src?: string; label?: string; tint?: string };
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
  /** Ends the act before `end` (the build moved on). */
  over?: (state: ActsState) => boolean;
  /** Runs once when the act ends. */
  done?: () => void;
}
interface StartArgs {
  view: HTMLElement;
  box: DOMRect;
  from: { x: number; y: number };
  now: number;
  state: ActsState;
  /** How many acts this actor began before (to walk lists in turn). */
  turn: number;
  onLaid: () => void;
}
type Start = (args: StartArgs) => Act | null;

const EFFECTS = ["fade", "slideUp", "zoomIn", "shake"] as const;
const VOICE_TINT = "#3FA866";
const SOUND_TINT = "#2F9C8E";
const MEME_TINT = "#8E7CDB";

const ease = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;
const mix = (a: number, b: number, t: number) => a + (b - a) * ease(t);

interface Spot {
  el: HTMLElement;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The things matching a selector inside the view that are on screen, as boxes relative to the overlay. */
function spots(view: HTMLElement, box: DOMRect, selector: string): Spot[] {
  return [...view.querySelectorAll<HTMLElement>(selector)]
    .map((el) => ({ el, r: el.getBoundingClientRect() }))
    .filter(
      ({ r }) =>
        r.width > 2 &&
        r.height > 2 &&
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
const spot = (view: HTMLElement, box: DOMRect, selector: string) =>
  spots(view, box, selector)[0];
const middle = (s: Spot) => ({ x: s.x + s.w / 2, y: s.y + s.h / 2 });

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

/**
 * Picks something up at `grab` and carries it to `target`, where it lands with a flash (`landed` runs then). `ghost`
 * is what is carried.
 */
function carry(
  from: { x: number; y: number },
  grab: { x: number; y: number },
  target: Spot,
  t0: number,
  ghost: ActState["ghost"],
  verbs: { pick: string; drag: string; drop: string },
  landed?: () => void,
): Act {
  const drop = middle(target);
  const [go, hold, move, rest] = [550, 200, 950, 450];
  const toGrab = glide(from, grab, t0, go);
  const toDrop = glide(grab, drop, t0 + go + hold, move);
  return {
    end: t0 + go + hold + move + rest,
    done: landed,
    at: (now) => {
      const t = now - t0;
      if (t < go) return { ...toGrab(now), press: 0, verb: verbs.pick };
      if (t < go + hold) return { ...grab, press: 1, verb: verbs.drag, ghost };
      if (t < go + hold + move)
        return { ...toDrop(now), press: 1, verb: verbs.drag, ghost };
      return {
        ...drop,
        press: 0,
        verb: verbs.drop,
        flash: { ...target, opacity: (go + hold + move + rest - t) / rest },
      };
    },
  };
}

/** Goes to a thing, clicks it and rests there a moment. */
function visit(
  from: { x: number; y: number },
  target: Spot,
  t0: number,
  verb: string,
  ms = 1400,
): Act {
  const at = middle(target);
  const go = 600;
  const toIt = glide(from, at, t0, go);
  return {
    end: t0 + go + ms,
    at: (now) => {
      const t = now - t0;
      if (t < go) return { ...toIt(now), press: 0, verb };
      const press = t < go + 180 ? 1 : 0;
      return {
        ...at,
        press,
        verb,
        flash: { ...target, opacity: 1 - (t - go) / ms },
      };
    },
  };
}

/** Lays the next card from the bin into its slot on the timeline. */
const layCard = ({ view, box, from, now, state, onLaid }: StartArgs) => {
  const index = state.laid ?? 0;
  const slot = spot(view, box, `[data-card-slot="${index}"]`);
  if (!slot) return null;
  const src = slot.el.dataset.src ?? "";
  // The card in the bin when it is in view, else from where the cursor is.
  const binCard = spots(view, box, '[data-live="bin-card"]').find(
    (s) => s.el.dataset.cardId === slot.el.dataset.cardId,
  );
  const grab = binCard
    ? { x: binCard.x + binCard.w / 2, y: binCard.y + binCard.h / 3 }
    : { x: from.x, y: from.y };
  return carry(
    from,
    grab,
    slot,
    now,
    { src },
    { pick: "pickPicture", drag: "dragPicture", drop: "dropPicture" },
    onLaid,
  );
};

/** Works on the clip the picture is being put together at: picks it and gives it its entrance. */
const renderClip = ({ view, box, from, now, state }: StartArgs) => {
  const k = Math.min(
    state.cards - 1,
    Math.floor((state.build.progress ?? 0) * state.cards),
  );
  const clip = spot(view, box, `[data-card-slot="${Math.max(0, k)}"]`);
  if (!clip) return null;
  const at = middle(clip);
  const menu = { x: at.x + 8, y: at.y - 92 };
  const choice = k % EFFECTS.length;
  const item = { x: menu.x + 40, y: menu.y + 10 + choice * 21 };
  const [go, click, browse, pickMs, rest] = [650, 250, 700, 250, 600];
  const toClip = glide(from, at, now, go);
  const toItem = glide(at, item, now + go + click, browse);
  const verb = `effects.${EFFECTS[choice]!}`;
  return {
    end: now + go + click + browse + pickMs + rest,
    at: (t1: number): ActState => {
      const t = t1 - now;
      if (t < go) return { ...toClip(t1), press: 0, verb: "pickClip" };
      if (t < go + click)
        return {
          ...at,
          press: 1,
          verb: "addEffect",
          menu: { ...menu, hover: -1 },
        };
      if (t < go + click + browse) {
        const p = toItem(t1);
        const hover = Math.max(
          0,
          Math.min(EFFECTS.length - 1, Math.floor((p.y - menu.y - 4) / 21)),
        );
        return { ...p, press: 0, verb: "addEffect", menu: { ...menu, hover } };
      }
      if (t < go + click + browse + pickMs)
        return { ...item, press: 1, verb, menu: { ...menu, hover: choice } };
      return {
        ...item,
        press: 0,
        verb,
        flash: {
          ...clip,
          opacity: (go + click + browse + pickMs + rest - t) / rest,
        },
      };
    },
  };
};

/**
 * Drags the voice part being read into its slot, then trims it there (small moves along the clip) until the build has
 * read it and the next part begins.
 */
const placeVoice = ({ view, box, from, now, state }: StartArgs) => {
  const index = state.build.done;
  const slot = spot(view, box, `[data-voice-slot="${index}"]`);
  const lane = spot(view, box, '[data-lane="voice"]');
  if (!slot || !lane) return null;
  const grab = { x: lane.x + 40, y: lane.y + lane.h / 2 };
  const drop = middle(slot);
  const [go, hold, move] = [450, 150, 800];
  const toGrab = glide(from, grab, now, go);
  const toDrop = glide(grab, drop, now + go + hold, move);
  const ghost = { label: "🎙 ▂▅▃▆▂▄", tint: VOICE_TINT };
  return {
    // Kept until that part is read (at most a minute, then it goes round again).
    end: now + 60_000,
    over: (s: ActsState) => s.build.done !== index || s.build.stage !== "voice",
    at: (t1: number): ActState => {
      const t = t1 - now;
      if (t < go) return { ...toGrab(t1), press: 0, verb: "pickVoice" };
      if (t < go + hold) return { ...grab, press: 1, verb: "dragVoice", ghost };
      if (t < go + hold + move)
        return { ...toDrop(t1), press: 1, verb: "dragVoice", ghost };
      // Trimming: a slow sway along the slot's edge, pressing now and then.
      const u = (t - go - hold - move) / 1000;
      return {
        x: drop.x + Math.sin(u * 2.2) * Math.min(18, slot.w / 3),
        y: drop.y,
        press: Math.sin(u * 2.2) > 0.6 ? 1 : 0,
        verb: "adjustVoice",
        flash: { ...slot, opacity: 0.5 + 0.3 * Math.sin(u * 4) },
      };
    },
  };
};

/** Reads the words of the cards in turn (they are being made ready for the voice). */
const readWords = ({ view, box, from, now, turn }: StartArgs) => {
  const clips = spots(view, box, "[data-card-slot]");
  const clip = clips[turn % Math.max(1, clips.length)];
  return clip ? visit(from, clip, now, "readWords", 1100) : null;
};

/** Drags a meme the AI picked onto its card (each in turn); none yet: looks over the cards for the moments. */
const placeMeme = ({ view, box, from, now, turn }: StartArgs) => {
  const memes = spots(view, box, "[data-meme-clip]");
  const meme = memes[turn % Math.max(1, memes.length)];
  if (!meme) {
    const clips = spots(view, box, "[data-card-slot]");
    const clip = clips[(turn * 3) % Math.max(1, clips.length)];
    return clip ? visit(from, clip, now, "pickMeme", 1300) : null;
  }
  const src = meme.el.querySelector("img")?.getAttribute("src");
  return carry(
    from,
    { x: meme.x + meme.w / 2, y: Math.max(8, meme.y - 70) },
    meme,
    now,
    src ? { src } : { label: "🖼 meme", tint: MEME_TINT },
    { pick: "pickMeme", drag: "dragMeme", drop: "dropMeme" },
  );
};

/** Drags a sound onto its moment on the effects track (each in turn), then sets its volume. */
const placeSound = ({ view, box, from, now, turn }: StartArgs) => {
  const sounds = spots(view, box, "[data-sound-clip]");
  const sound = sounds[turn % Math.max(1, sounds.length)];
  if (!sound) {
    const lane = spot(view, box, '[data-lane="sfx"]');
    return lane
      ? visit(
          from,
          { ...lane, x: lane.x + lane.w * (0.2 + Math.random() * 0.6), w: 40 },
          now,
          "pickSound",
          1300,
        )
      : null;
  }
  return carry(
    from,
    { x: sound.x + sound.w / 2, y: Math.max(8, sound.y - 60) },
    sound,
    now,
    {
      label: (sound.el.textContent ?? "♪").trim().slice(0, 24),
      tint: SOUND_TINT,
    },
    { pick: "pickSound", drag: "dragSound", drop: "dropSound" },
  );
};

/** Opens a sound or the music and sets its level (the mix, while the picture is put together). */
const mixSound = ({ view, box, from, now, turn }: StartArgs) => {
  const lanes = [
    ...spots(view, box, "[data-sound-clip]"),
    ...spots(view, box, '[data-lane="music"]'),
  ];
  const lane = lanes[turn % Math.max(1, lanes.length)];
  if (!lane) return null;
  const at = middle(lane);
  const [go, click, turnMs, rest] = [650, 250, 1500, 350];
  const toSound = glide(from, at, now, go);
  const start = 35 + (turn % 4) * 8;
  const peak = start + 25;
  const settle = start + 12;
  return {
    end: now + go + click + turnMs + rest,
    at: (t1: number): ActState => {
      const t = t1 - now;
      if (t < go) return { ...toSound(t1), press: 0, verb: "openSound" };
      if (t < go + click)
        return { ...at, press: 1, verb: "openSound", dial: start };
      const u = Math.min(1, (t - go - click) / turnMs);
      const dial =
        u < 0.55
          ? mix(start, peak, u / 0.55)
          : mix(peak, settle, (u - 0.55) / 0.45);
      return {
        x: at.x + (dial - start) * 1.4,
        y: at.y,
        press: u < 1 ? 1 : 0,
        verb: "volume",
        dial,
      };
    },
  };
};

/** The AI chooses the video's genre, edit style and voice: the cursor goes over those settings in turn. */
const chooseStyle = ({ view, box, from, now, turn }: StartArgs) => {
  const fields = spots(view, box, "[data-style-field]");
  const field = fields[turn % Math.max(1, fields.length)];
  return field ? visit(from, field, now, "chooseStyle", 1600) : null;
};

/** The video is being saved: the phone, where it will play. */
const saveVideo = ({ view, box, from, now }: StartArgs) => {
  const phone = spot(view, box, '[data-live="phone"]');
  return phone ? visit(from, phone, now, "saving", 1600) : null;
};

const layingCards = (s: ActsState) => s.laid !== null && s.laid < s.cards;

/** The actors: each named for its job (in English) and doing only what the build is doing now. */
const ACTORS: { name: string; start: Start }[] = [
  {
    name: "Director",
    start: (a) => (a.state.build.stage === "style" ? chooseStyle(a) : null),
  },
  {
    name: "Editor",
    start: (a) =>
      layingCards(a.state)
        ? layCard(a)
        : a.state.build.phase === "compose"
          ? renderClip(a)
          : a.state.build.phase === "saving"
            ? saveVideo(a)
            : null,
  },
  {
    name: "Narrator",
    start: (a) =>
      a.state.build.phase !== "voice"
        ? null
        : a.state.build.stage === "voice"
          ? placeVoice(a)
          : a.state.build.stage === "words"
            ? readWords(a)
            : null,
  },
  {
    name: "Meme Curator",
    start: (a) =>
      a.state.build.phase === "voice" && a.state.build.stage === "sounds"
        ? placeMeme(a)
        : null,
  },
  {
    name: "Foley",
    start: (a) =>
      a.state.build.phase === "voice" && a.state.build.stage === "sounds"
        ? placeSound(a)
        : a.state.build.phase === "compose"
          ? mixSound(a)
          : null,
  },
];
