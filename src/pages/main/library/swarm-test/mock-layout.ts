import type { BuildElement, ElementFrame, ElementTiming } from "@shared/swarm-build";

/** The words of the layout, and what the team calls each part in its activity feed. */
export interface MockWords {
  title: string;
  line1: string;
  line2: string;
  button: string;
  card: string;
  caption: string;
  parts: {
    backdrop: string;
    title: string;
    body: string;
    button: string;
    buttonText: string;
    card: string;
    picture: string;
    cardTitle: string;
    tile: string;
    caption: string;
  };
}

/**
 * The layout the test page builds: a backdrop (the picture picked, else the colour), a title and two lines typed,
 * a button, a card with a picture box and a caption, a row of three tiles and a subtitle line — laid out on shares
 * of the canvas so every frame shape gets one.
 */
export function mockLayout(
  canvas: { width: number; height: number },
  backdrop: { picture: string | null; color: string },
  words: MockWords,
): BuildElement[] {
  const W = canvas.width;
  const H = canvas.height;
  const tall = H > W;
  const u = Math.min(W, H);
  const left = W * 0.08;
  const { parts } = words;
  const text = (id: string, label: string, y: number, font: number, value: string, weight = 600, color = "#111827"): BuildElement => ({
    id,
    label,
    kind: "text",
    x: left,
    y,
    w: Math.min(W * (tall ? 0.84 : 0.5), value.length * font * 0.56 + font * 0.4),
    h: font * 1.35,
    text: value,
    fontPx: font,
    fontWeight: weight,
    textColor: color,
  });
  const cardX = tall ? left : W * 0.62;
  const cardY = tall ? H * 0.46 : H * 0.14;
  const cardW = tall ? W * 0.84 : W * 0.3;
  const cardH = tall ? H * 0.26 : H * 0.5;
  const tileY = tall ? H * 0.75 : H * 0.62;
  const tileW = tall ? W * 0.26 : W * 0.12;
  const tileGap = W * 0.03;
  return [
    backdrop.picture
      ? { id: "backdrop", label: parts.backdrop, kind: "image", x: 0, y: 0, w: W, h: H, src: backdrop.picture }
      : { id: "backdrop", label: parts.backdrop, kind: "rect", x: 0, y: 0, w: W, h: H, fill: backdrop.color },
    text("title", parts.title, H * 0.1, u * 0.062, words.title, 800),
    text("line1", parts.body, H * 0.1 + u * 0.11, u * 0.033, words.line1, 500, "#374151"),
    text("line2", parts.body, H * 0.1 + u * 0.165, u * 0.033, words.line2, 500, "#374151"),
    { id: "button", label: parts.button, kind: "rect", x: left, y: H * 0.1 + u * 0.25, w: u * 0.24, h: u * 0.075, fill: "#465FFF", radius: u * 0.014 },
    {
      ...text("buttonText", parts.buttonText, H * 0.1 + u * 0.25 + u * 0.0375 - u * 0.03 * 0.675, u * 0.03, words.button, 700, "#ffffff"),
      x: left + u * 0.03,
    },
    { id: "card", label: parts.card, kind: "rect", x: cardX, y: cardY, w: cardW, h: cardH, fill: "#ffffff", radius: u * 0.02 },
    { id: "cardPicture", label: parts.picture, kind: "image", x: cardX + cardW * 0.06, y: cardY + cardH * 0.07, w: cardW * 0.88, h: cardH * 0.58 },
    {
      ...text("cardCaption", parts.cardTitle, cardY + cardH * 0.72, u * 0.032, words.card, 700),
      x: cardX + cardW * 0.06,
      w: Math.min(cardW * 0.88, words.card.length * u * 0.032 * 0.56 + u * 0.02),
    },
    ...["#FDE68A", "#A7F3D0", "#FBCFE8"].map(
      (fill, k): BuildElement => ({
        id: `tile${k}`,
        label: `${parts.tile} ${k + 1}`,
        kind: "rect",
        x: left + k * (tileW + tileGap),
        y: tileY,
        w: tileW,
        h: tall ? H * 0.12 : H * 0.2,
        fill,
        radius: u * 0.016,
      }),
    ),
    text("caption", parts.caption, H * 0.9, u * 0.036, words.caption, 600),
  ];
}

/** An element as it ends up: drawn, typed, coloured, not selected (the page before it fades, and after the build). */
export const finishedFrame = (timing: ElementTiming): ElementFrame => {
  const el = timing.element;
  return {
    visible: true,
    box: { x: el.x, y: el.y, w: el.w, h: el.h },
    filled: 1,
    typed: (el.text ?? "").length,
    caret: false,
    selected: false,
    drawing: false,
    claimed: false,
    checked: 0,
    guides: [],
  };
};
