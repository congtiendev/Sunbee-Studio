/** A chip's flight from where a thing was found to where it is counted (ms). */
export const FLIGHT_MS = 850;

export const reducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Chips that fly over the stage: a label from one element to another along an arc, the target bumping as it lands.
 * Drawn straight into the stage's DOM with the Web Animations API (no React state per frame); nothing flies for
 * people who asked for less motion.
 */
export function fly(
  stage: HTMLElement,
  from: Element | null,
  to: Element | null,
  label: string,
  color: string,
  delay = 0,
) {
  if (!from || !to || reducedMotion()) return;
  const base = stage.getBoundingClientRect();
  const a = from.getBoundingClientRect();
  const b = to.getBoundingClientRect();
  const chip = document.createElement("div");
  chip.textContent = label;
  chip.className =
    "pointer-events-none absolute top-0 left-0 z-30 max-w-[200px] truncate rounded-full px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap text-white shadow-[0_8px_22px_rgba(0,0,0,0.55)] ring-1 ring-white/15";
  chip.style.background = color;
  stage.appendChild(chip);
  const w = chip.offsetWidth;
  const h = chip.offsetHeight;
  const p0 = {
    x: a.left - base.left + Math.min(a.width / 2, 60),
    y: a.top - base.top + Math.min(a.height / 2, 18),
  };
  const p2 = {
    x: b.left - base.left + Math.min(b.width / 2, 80),
    y: b.top - base.top + b.height / 2,
  };
  const p1 = { x: (p0.x + p2.x) / 2, y: Math.min(p0.y, p2.y) - 70 };
  const frames: Keyframe[] = [];
  for (let i = 0; i <= 16; i++) {
    const k = i / 16;
    const x =
      (1 - k) ** 2 * p0.x + 2 * (1 - k) * k * p1.x + k * k * p2.x - w / 2;
    const y =
      (1 - k) ** 2 * p0.y + 2 * (1 - k) * k * p1.y + k * k * p2.y - h / 2;
    const scale =
      k < 0.15
        ? 0.6 + (k / 0.15) * 0.5
        : k > 0.85
          ? 1.1 - ((k - 0.85) / 0.15) * 0.45
          : 1.1;
    frames.push({
      transform: `translate(${x}px, ${y}px) scale(${scale})`,
      opacity: k > 0.9 ? 1 - (k - 0.9) * 10 : Math.min(1, k * 8),
    });
  }
  const flight = chip.animate(frames, {
    duration: FLIGHT_MS,
    delay,
    easing: "cubic-bezier(0.45, 0, 0.25, 1)",
    fill: "both",
  });
  const remove = () => chip.remove();
  flight.finished.then(remove, remove);
  to.animate(
    [
      { transform: "scale(1)" },
      { transform: "scale(1.12)", filter: "brightness(1.4)" },
      { transform: "scale(1)" },
    ],
    {
      duration: 360,
      delay: delay + FLIGHT_MS - 80,
      easing: "ease-out",
    },
  );
}

/** Whether `el` shows inside `within` (not scrolled away). */
export function isVisible(el: Element, within: Element): boolean {
  const r = el.getBoundingClientRect();
  const box =
    el.closest("[data-scroll]")?.getBoundingClientRect() ??
    within.getBoundingClientRect();
  return r.bottom > box.top && r.top < box.bottom;
}

/**
 * A picture carried from one element to another (an import: the picture lifted off the queue, flown along an arc and
 * set down on its box, shrinking to the box's size). The card is marked `data-live="carry"` so a cursor can hold it.
 * Resolves when it has landed (at once for people who asked for less motion).
 */
export function carry(stage: HTMLElement, from: Element | null, to: Element | null, imageUrl: string, label: string): Promise<void> {
  if (!from || !to || reducedMotion()) return Promise.resolve();
  const base = stage.getBoundingClientRect();
  const a = from.getBoundingClientRect();
  const b = to.getBoundingClientRect();
  const card = document.createElement("div");
  card.dataset.live = "carry";
  card.className =
    "pointer-events-none absolute top-0 left-0 z-30 overflow-hidden rounded-lg bg-[#222] shadow-[0_14px_34px_rgba(0,0,0,0.6)] ring-2 ring-[#4BA3FF]/80";
  const size = 64;
  card.style.width = `${size}px`;
  card.style.height = `${size}px`;
  const img = document.createElement("img");
  img.src = imageUrl;
  img.alt = "";
  img.className = "size-full object-contain";
  const tag = document.createElement("span");
  tag.textContent = label;
  tag.className = "absolute start-1 top-1 rounded bg-black/70 px-1 text-[10px] leading-4 font-semibold text-white";
  card.append(img, tag);
  stage.appendChild(card);
  const p0 = { x: a.left - base.left + a.width / 2 - size / 2, y: a.top - base.top + a.height / 2 - size / 2 };
  const p2 = { x: b.left - base.left + b.width / 2 - size / 2, y: b.top - base.top + b.height / 2 - size / 2 };
  const p1 = { x: (p0.x + p2.x) / 2, y: Math.min(p0.y, p2.y) - 90 };
  const endScale = Math.max(0.5, Math.min(1.2, Math.min(b.width, b.height) / size));
  const startScale = Math.max(0.5, Math.min(1.2, Math.min(a.width, a.height) / size));
  const frames: Keyframe[] = [];
  // Lifted off the queue first (a little larger, tilted), then carried, then set down.
  frames.push({ transform: `translate(${p0.x}px, ${p0.y}px) scale(${startScale}) rotate(0deg)`, opacity: 0.4, offset: 0 });
  frames.push({ transform: `translate(${p0.x}px, ${p0.y - 10}px) scale(${startScale * 1.15}) rotate(-4deg)`, opacity: 1, offset: 0.18 });
  for (let i = 1; i <= 12; i++) {
    const k = i / 12;
    const x = (1 - k) ** 2 * p0.x + 2 * (1 - k) * k * p1.x + k * k * p2.x;
    const y = (1 - k) ** 2 * (p0.y - 10) + 2 * (1 - k) * k * p1.y + k * k * p2.y;
    const scale = startScale * 1.15 + (endScale * 1.08 - startScale * 1.15) * k;
    frames.push({ transform: `translate(${x}px, ${y}px) scale(${scale}) rotate(${-4 + 4 * k}deg)`, opacity: 1, offset: 0.18 + 0.72 * k });
  }
  frames.push({ transform: `translate(${p2.x}px, ${p2.y}px) scale(${endScale}) rotate(0deg)`, opacity: 0.9, offset: 1 });
  const flight = card.animate(frames, { duration: 1050, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "forwards" });
  return flight.finished.then(
    () => card.remove(),
    () => card.remove(),
  );
}
