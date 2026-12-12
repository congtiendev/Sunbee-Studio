/**
 * One sound at a time across the whole app (8/12/2026, the user: "only one place plays — starting one stops the other,
 * for the whole project"). Whatever starts making sound — an <audio>/<video> on the page (its own controls too), a
 * `new Audio()` never put on the page, or a Web Audio engine that claims it — stops every other sound playing.
 *
 * A player that plays several sounds together on purpose (a preview: the video, its music, its voice lines) keeps them
 * as one GROUP: sounds of one group never stop each other. A media element's group is the one given by `soundGroup()`,
 * else the `data-sound-group` of the nearest element around it, else its own (alone). Muted or silent media (a looping
 * tile, a backdrop under a voice) neither stop others nor are stopped.
 *
 * Players learn they were stopped from the element's own "pause" event (a Web Audio engine through its `stop`), so a
 * player's ▶/⏸ must follow "pause" — and ignore the pause of an element it already replaced.
 */

const groups = new WeakMap<HTMLMediaElement, string>();
/** Media playing with sound now. */
const sounding = new Set<HTMLMediaElement>();
/** Web Audio engines playing now, by group: called to stop them. */
const engines = new Map<string, () => void>();
let ownGroups = 0;
const own = new WeakMap<HTMLMediaElement, string>();

/** Puts a media element (one never on the page, typically) in a group: its sounds play together. */
export function soundGroup<T extends HTMLMediaElement>(
  el: T,
  group: string,
): T {
  groups.set(el, group);
  return el;
}

function groupOf(el: HTMLMediaElement): string {
  const given = groups.get(el);
  if (given) return given;
  const around = el.isConnected
    ? el.closest<HTMLElement>("[data-sound-group]")?.dataset.soundGroup
    : undefined;
  if (around) return around;
  let mine = own.get(el);
  if (!mine) {
    mine = `own-${++ownGroups}`;
    own.set(el, mine);
  }
  return mine;
}

const audible = (el: HTMLMediaElement) => !el.muted && el.volume > 0;

/** Everything playing outside `group` stopped. */
function silenceAllBut(group: string) {
  for (const el of [...sounding]) {
    if (groupOf(el) === group) continue;
    sounding.delete(el);
    if (!el.paused) el.pause();
  }
  for (const [g, stop] of [...engines]) {
    if (g === group) continue;
    engines.delete(g);
    stop();
  }
}

function started(el: HTMLMediaElement) {
  if (!audible(el)) return;
  silenceAllBut(groupOf(el));
  sounding.add(el);
}

/**
 * A Web Audio engine starts making sound in `group`: every other sound stops; `stop` is called when another starts
 * (the engine pauses itself and updates its view). Call `release` when it stops on its own.
 */
export function claimSound(group: string, stop: () => void): () => void {
  silenceAllBut(group);
  engines.set(group, stop);
  return () => {
    if (engines.get(group) === stop) engines.delete(group);
  };
}

let installed = false;

/** Once, at start: every media element of the app follows the rule. */
export function installSoundFocus() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  // Media on the page (their own controls, autoplay): "play" doesn't bubble, so it is caught on the way down.
  document.addEventListener(
    "play",
    (e) => {
      if (e.target instanceof HTMLMediaElement) started(e.target);
    },
    true,
  );
  for (const type of ["pause", "ended", "emptied"])
    document.addEventListener(
      type,
      (e) => {
        if (e.target instanceof HTMLMediaElement) sounding.delete(e.target);
      },
      true,
    );
  // A muted element turned up while playing joins (and takes over) like one just started.
  document.addEventListener(
    "volumechange",
    (e) => {
      const el = e.target;
      if (!(el instanceof HTMLMediaElement) || el.paused) return;
      if (audible(el) && !sounding.has(el)) started(el);
      if (!audible(el)) sounding.delete(el);
    },
    true,
  );
  // Media never put on the page (`new Audio()`): their play() is where they start.
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
    if (!this.isConnected) {
      started(this);
      const forget = () => sounding.delete(this);
      this.addEventListener("pause", forget, { once: true });
      this.addEventListener("ended", forget, { once: true });
    }
    return play.call(this);
  };
}
