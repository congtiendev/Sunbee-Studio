// papercraft / sunbee-kit.js — Sunbee's shared pieces for the film "Kẽm" (sales video, 9:16): the articulated paper
// puppet (head, torso, two 2-link arms, legs), real product photos with the one light grade, a printed floor, and small
// builders (box, drum, plant, wall card, window, bunting, question mark). Every scene of the film imports this instead of
// redrawing the same pieces, so the cast and the world stay the same from scene to scene.
// Everything here is a function of the harness clock when you drive it from H.onStep; nothing reads time itself.
import * as THREE from 'three';
import * as P2 from './paperkit-2d.js';
import { makeCard, prismFold, imageCard } from './paperkit-3d.js';
import { glideSchedule, polarCameraPos, checkContinuity } from './paper-motion.js';

const D = P2.draw2, { shade, mix, rgba } = P2;
export const PAL = {
  page: '#f4eedc', groundL: '#dde4c9', groundD: '#c2cba8', jade: '#4e8c5a', leaf: '#74a86a', deep: '#2f6346', gold: '#e0a92a',
  coral: '#c8553d', lip: '#fff4d6', ink: '#2e2a1a', leak: '#6e5a20', haze: '#c9d2b4', pot: '#b8643f',
  wood: '#b98b5e', woodD: '#8a6240', plaster: '#d9c7a3', window: '#4e7c74', steel: '#9aa4a6', steelL: '#c9d2d4', rubber: '#5e6b6a', white: '#f4f7f4',
};
export const rad = (d) => (d * Math.PI) / 180;
export const ease = (u) => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };
/** progress 0..1 of t between a and b, smoothstepped */
export const seg = (t, a, b) => ease((t - a) / (b - a));
/** piecewise smooth value: keys [[t, value], ...] sorted by t */
export const track = (t, keys) => {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) return keys[i - 1][1] + (keys[i][1] - keys[i - 1][1]) * ease((t - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0]));
  return keys[keys.length - 1][1];
};

/** The real product photo, with ONE very light grade (warm key tint ~7 %, desaturate ~7 %, lift blacks ~4 %). */
export async function loadPhoto(url) {
  const img = new Image(); img.src = url; await img.decode();
  const cv = document.createElement('canvas'); cv.width = img.naturalWidth; cv.height = img.naturalHeight;
  const g = cv.getContext('2d'); g.drawImage(img, 0, 0); g.globalCompositeOperation = 'source-atop';
  g.fillStyle = 'rgba(255,226,188,0.07)'; g.fillRect(0, 0, cv.width, cv.height);
  g.fillStyle = 'rgba(150,142,120,0.07)'; g.fillRect(0, 0, cv.width, cv.height);
  g.fillStyle = 'rgba(60,52,30,0.04)'; g.fillRect(0, 0, cv.width, cv.height);
  g.globalCompositeOperation = 'source-over';
  return cv;
}
/** a photo cut-out card (ratio w/h 1.0 for all four Amagain views); returns a node for H.popup({node}) */
export const photoCard = (H, cv, height, { maxPx = 768 } = {}) => imageCard(cv, { height, paper: H.paper, rim: 0.05, thickness: 0.07, back: 'kraft', maxPx });

/** the standard Kẽm harness options for an indoor morning/day scene: pass your own view/target */
export const lightMorning = { key: '#ffe2bc', keyIntensity: 3.0, keyDir: [-0.57, 0.72, 0.4], fill: '#f0e0c8', fillIntensity: 0.42, sky: '#fff2dc', ground: '#b3b08a', skyIntensity: 0.2, leak: '#6e5a20', softness: 0.25 };
export const lensKem = { haze: PAL.haze, hazeStart: 40, hazeEnd: 110, hazeAmount: 0.22, focusBand: 0.3, ramp: 0.3, maxBlur: 15, greenDesat: 0.15 };

/** printed floor: hand-cut tiles in four tones (no ruler grid), washes, drifts of chips; opts: tones[], chips[], seedless */
export function printFloor(H, { tones = [PAL.groundL, PAL.groundD], chips = [PAL.gold, PAL.coral, PAL.lip], tile = [5.1, 4.3], rim = 'rgba(250,247,232,0.4)', stripes = null } = {}) {
  H.printGround(({ g, ppu, X, Z, rnd, washes, torn, drifts }) => {
    const B = H.bounds;
    const tt = [tones[0], mix(tones[0], PAL.page, 0.3), mix(tones[0], tones[1], 0.3), mix(tones[0], '#e6e2c4', 0.4), tones[1]];
    for (let row = 0, z = B.z0 + 0.3; z < B.z1; z += tile[1], row++) {
      for (let x = B.x0 - (row % 2) * tile[0] / 2 - rnd() * 0.8; x < B.x1; x += tile[0]) {
        const w = tile[0] - 0.4 + (rnd() - 0.5) * 0.5, d = tile[1] - 0.4 + (rnd() - 0.5) * 0.35, cx = x + tile[0] / 2, cz = z + tile[1] / 2;
        const cs = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]], pts = [];
        for (let i = 0; i < 4; i++) {
          const [ax, az] = cs[i], [bx, bz] = cs[(i + 1) % 4];
          pts.push([cx + ax + (rnd() - 0.5) * 0.4, cz + az + (rnd() - 0.5) * 0.4]);
          pts.push([cx + (ax + bx) / 2 + (rnd() - 0.5) * 0.35, cz + (az + bz) / 2 + (rnd() - 0.5) * 0.35]);
        }
        torn(pts, shade(tt[Math.floor(rnd() * tt.length)], (rnd() - 0.5) * 0.05), rim);
      }
    }
    washes([PAL.page, PAL.haze, tones[0], '#e9e3c6'], { scales: [[60, 180, 460, 0.14], [200, 50, 150, 0.09], [700, 10, 34, 0.05]] });
    drifts((x, y) => {
      const k = rnd(), col = chips[Math.floor(k * chips.length) % chips.length];
      g.fillStyle = rgba(col, 0.5 + rnd() * 0.25); g.beginPath(); g.ellipse(x, y, 1.2 + rnd() * 1.6, 0.9 + rnd() * 1.1, rnd() * 3, 0, 7); g.fill();
    }, { n: 14000 });
    if (stripes) for (const [x0, z0, x1, z1, col] of stripes) { g.strokeStyle = rgba(col, 0.55); g.lineWidth = 0.3 * ppu; g.beginPath(); g.moveTo(X(x0), Z(z0)); g.lineTo(X(x1), Z(z1)); g.stroke(); }
  });
}

// ---- builders: each returns { h (hinge handle), node, deck } ------------------------------------------------------
const ngon = (r, n = 12, a0 = 105) => Array.from({ length: n }, (_, k) => { const a = rad(a0 - (360 / n) * k); return [r * Math.cos(a), r * Math.sin(a)]; });
const tone = (c, dd) => shade(c, dd);
const wallP = (color, rib, dots, stripe) => (P) => {
  const { box } = P;
  P.gradient(tone(color, -0.06), tone(color, 0.07), 0); P.felt(0.35);
  if (stripe) P.layer((g) => { for (let y = box.y0 + 0.35; y < box.y1 - 0.2; y += stripe) g.fillRect(box.x0 - 0.2, y, box.w + 0.4, stripe * 0.35); }, tone(color, -0.2), { depth: 0.5 });
  if (rib) P.layer((g) => g.fillRect(box.x0 - 0.2, (box.y0 + box.y1) / 2 - 0.1, box.w + 0.4, 0.2), rib, { depth: 0.6, lip: 0.3 });
  if (dots) P.marks('dot', { color: dots, alpha: 0.55, size: 0.08, density: 0.2 });
  P.marks('tick', { color: tone(color, -0.3), alpha: 0.14, size: 0.06, angle: 0.25 });
  P.innerShade(PAL.ink, { alpha: 0.28, blurPx: 7 });
};
const lidP = (color, dots) => (P) => { P.fill(tone(color, 0.06)); P.felt(0.3); if (dots) P.marks('dot', { color: dots, alpha: 0.5, size: 0.1, density: 0.2 }); };
/** a low rectangular box (table, cube, crate, bench, machine body…) standing at (x, z); parent = a deck or null */
export function box(H, { x = 0, z = 0, w = 4, d = 4, h = 2, color = PAL.jade, rib = PAL.lip, dots = PAL.gold, stripe = 0, parent = null, order = 3, seed = 100, lid = null } = {}) {
  const node = prismFold([[-w / 2, d / 2], [w / 2, d / 2], [w / 2, -d / 2], [-w / 2, -d / 2]], { h, roof: 'flat', center: true, paper: H.paper, seed,
    paints: { wall: [wallP(color, rib, dots, stripe), wallP(tone(color, -0.05), rib, null, stripe)], roof: lidP(lid || color, dots) }, print: H.cardOpts(x, z, 1, parent) });
  const hh = H.popup(null, null, { node, height: h, x, z, parent, level: true, order });
  return { h: hh, node, deck: node.userData.top };
}
/** a round drum / stool / cup / weight plate */
export function drum(H, { x = 0, z = 0, r = 2, n = 10, h = 1.5, color = PAL.coral, rib = PAL.lip, dots = null, parent = null, order = 3, seed = 120, stripe = 0 } = {}) {
  const node = prismFold(ngon(r, n), { h, roof: 'flat', center: true, paper: H.paper, seed, paints: { wall: [wallP(color, rib, dots, stripe)], roof: lidP(color, dots) }, print: H.cardOpts(x, z, 1, parent) });
  const hh = H.popup(null, null, { node, height: h, x, z, parent, level: true, order });
  return { h: hh, node, deck: node.userData.top };
}
/** a round-leaf potted plant (full cross) */
export function plant(H, { x = 0, z = 0, s = 3, parent = null, order = 2, seed = 211, pot = PAL.pot } = {}) {
  const rnd = P2.rng(seed), CROWN = [0, 1.42];
  const leaves = Array.from({ length: 18 }, (_, i) => { const ring = i < 7 ? 0.55 : i < 14 ? 0.32 : 0.08, a = i * 2.4 + rnd() * 0.5; return [CROWN[0] + Math.cos(a) * ring * 1.05, CROWN[1] + Math.sin(a) * ring * 0.95, 0.2 + rnd() * 0.07, 0.16 + rnd() * 0.04, rnd() * 3]; });
  const pts = P2.fromDrawing((g) => { D.poly(g, [[-0.32, 0], [0.32, 0], [0.4, 0.55], [-0.4, 0.55]]); D.rect(g, -0.44, 0.5, 0.88, 0.13, 0.03); D.rect(g, -0.04, 0.6, 0.08, 0.4); D.ell(g, CROWN[0], CROWN[1], 0.58, 0.52); for (const [lx, ly, a, b, t] of leaves) D.ell(g, lx, ly, a, b, t); }, { w: 2.4, h: 2.3, name: 'plant' }).map(([px, py]) => [px * s, py * s]);
  const paint = (P) => {
    const { box: bx } = P;
    P.fill(PAL.deep); P.felt(0.3);
    P.layer((g) => { g.beginPath(); g.ellipse(CROWN[0] * s, CROWN[1] * s, 0.58 * s, 0.52 * s, 0, 0, Math.PI * 2); g.fill(); }, shade(PAL.jade, -0.18), { lip: 0.4, depth: 0.8 });
    P.layer((g) => { leaves.forEach(([lx, ly, a, b, t], i) => { if (i % 2) return; g.beginPath(); g.ellipse(lx * s, ly * s, a * s, b * s, t, 0, Math.PI * 2); g.fill(); }); }, PAL.jade, { depth: 0.8 });
    P.layer((g) => { leaves.forEach(([lx, ly, a, b, t], i) => { if (!(i % 2)) return; g.beginPath(); g.ellipse(lx * s, ly * s, a * s * 0.92, b * s * 0.92, t, 0, Math.PI * 2); g.fill(); }); }, PAL.leaf, { depth: 0.8 });
    P.marks('dot', { color: PAL.lip, alpha: 0.85, size: 0.1, density: 0.12, region: { x0: bx.x0, x1: bx.x1, y0: 0.95 * s, y1: bx.y1 } });
    P.layer((g) => { g.beginPath(); g.moveTo(-0.32 * s, 0); g.lineTo(0.32 * s, 0); g.lineTo(0.4 * s, 0.55 * s); g.lineTo(-0.4 * s, 0.55 * s); g.closePath(); g.fill(); }, pot, { depth: 0.8 });
    P.layer((g) => g.fillRect(-0.4 * s, 0.24 * s, 0.8 * s, 0.08 * s), PAL.lip, { depth: 0.4 });
    P.innerShade(PAL.ink, { alpha: 0.32, blurPx: 10 });
  };
  return H.popup(pts, paint, { x, z, cross: true, sway: 0.25, order, parent });
}
/** a big printed wall card (plaster, brick patches, damp stains); w x h at (x, z) facing the camera */
export function wall(H, { x = 0, z = -26, w = 40, h = 26, color = PAL.plaster, brick = '#b5683a', order = 1, windowAt = null } = {}) {
  const pts = [[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]];
  const paint = (P) => {
    P.gradient(tone(color, -0.05), tone(color, 0.06), 0.1); P.felt(0.6);
    P.marks('tick', { color: tone(color, -0.25), alpha: 0.16, size: 0.08, angle: 0.3 });
    P.layer((g) => { for (const [bx, by, bw, bh] of [[-w / 2, 0, 5, 3.2], [w / 2 - 6, 0, 6, 2.4]]) g.fillRect(bx, by, bw, bh); }, brick, { depth: 0.6, lip: 0.3 });
    P.layer((g) => { g.beginPath(); g.ellipse(-w * 0.2, h * 0.7, 4, 2.2, 0.3, 0, Math.PI * 2); g.fill(); }, tone(color, -0.1), { depth: 0.4 });
    P.innerShade(PAL.deep, { alpha: 0.2, blurPx: 10 });
  };
  const hh = H.popup(pts, paint, { x, z, yaw: 0, res: 0.6, order });
  return hh;
}
/** a tall framed window card */
export function windowCard(H, { x = 0, z = -25, w = 8, h = 11, color = PAL.window, order = 2 } = {}) {
  const pts = [[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]];
  const paint = (P) => {
    P.fill(color); P.felt(0.4);
    P.layer((g) => g.fillRect(-w / 2 + 0.6, 0.6, w - 1.2, h - 1.2), PAL.lip, { depth: 0.7, lip: 0.4 });
    P.layer((g) => { g.fillRect(-0.12, 0.6, 0.24, h - 1.2); g.fillRect(-w / 2 + 0.6, h / 2 - 0.12, w - 1.2, 0.24); }, color, { depth: 0.8 });
    P.layer((g) => g.fillRect(w / 2 - 1.2, h / 2 - 0.35, 0.5, 0.7), PAL.gold, { depth: 0.8 });
    P.innerShade(PAL.ink, { alpha: 0.28, blurPx: 7 });
  };
  return H.popup(pts, paint, { x, z, yaw: 0, order });
}
/** a bunting / lantern string: n flags between x0..x1 at depth z, each swinging on its own */
export function bunting(H, { x0 = -12, x1 = 12, z = -22, y = 0, n = 8, order = 8, cols = [PAL.gold, PAL.coral, PAL.lip], round = false } = {}) {
  const out = [];
  for (let k = 0; k < n; k++) {
    const x = x0 + (x1 - x0) * (k / (n - 1)), sag = Math.sin((k / (n - 1)) * Math.PI) * -1.2, c = cols[k % cols.length];
    const pts = round ? P2.fromDrawing((g) => D.ell(g, 0, 1.2, 0.9, 1.2), { w: 2, h: 2.6, name: 'lantern' }) : [[-0.9, 3.4], [0.9, 3.4], [0, 1.6]];
    out.push(H.popup(pts, (P) => { P.fill(c); P.felt(0.3); P.layer((g) => g.fillRect(-1, round ? 1 : 3.1, 2, 0.3), shade(c, -0.12), { depth: 0.5 }); P.innerShade(PAL.ink, { alpha: 0.22, blurPx: 5 }); }, { x, z: z + sag, yaw: 0, sway: 0.5, res: 0.7, order }));
    out[out.length - 1].group.position.y = y;
  }
  return out;
}
/** a thick polyline as one polygon (centre line + half width) */
const thick = (cl, hw) => {
  const L = [], R = [];
  cl.forEach((p, i) => { const a = cl[Math.max(0, i - 1)], b = cl[Math.min(cl.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], n = Math.hypot(dx, dy) || 1, nx = -dy / n, ny = dx / n; L.push([p[0] + nx * hw, p[1] + ny * hw]); R.push([p[0] - nx * hw, p[1] - ny * hw]); });
  return [...L, ...R.reverse()];
};
/**
 * a paper question mark: one connected hook-and-stem card plus a separate dot card (two hinges: fold BOTH on the cue).
 * h = total height; x, z on the ground (or a parent deck); y lifts both above the deck/ground (their hinge height).
 * Returns [hook, dot].
 */
export function questionMark(H, { x = 0, z = 0, y = 0, h = 4, color = PAL.coral, parent = null, order = 12 } = {}) {
  const k = h / 6, cl = [];
  for (let i = 0; i <= 20; i++) { const a = rad(200 - 250 * (i / 20)); cl.push([Math.cos(a) * 1.5, 4.3 + Math.sin(a) * 1.5]); }   // the hook, over the top and down the right
  const end = cl[cl.length - 1];
  cl.push([end[0] - 0.35, end[1] - 0.55], [0.1, 2.0], [0.1, 1.5]);                                                                   // the stem, curving back to the middle
  const hook = P2.fromDrawing((g) => D.poly(g, thick(cl, 0.5)), { w: 4.4, h: 6.4, name: 'question hook' }).map(([px, py]) => [px * k, py * k]);
  const dot = P2.fromDrawing((g) => D.ell(g, 0, 0.5, 0.62, 0.62), { w: 1.6, h: 1.4, name: 'question dot' }).map(([px, py]) => [px * k, py * k]);
  const paint = (P) => { P.gradient(shade(color, -0.06), shade(color, 0.1), 0.2); P.felt(0.35); P.marks('dot', { color: PAL.lip, alpha: 0.5, size: 0.1, density: 0.12 }); P.innerShade(PAL.ink, { alpha: 0.28, blurPx: 6 }); };
  const mk = (pts, dy, o) => { const hh = H.popup(pts, paint, { x, z, yaw: 0, sway: 0.5, level: false, order, parent, ...o }); hh.group.position.y = y + dy; return hh; };
  return [mk(hook, 0), mk(dot, 0, { order: order + 0.1 })];
}

// ---- the paper puppet --------------------------------------------------------------------------------------------
/**
 * puppet(H, opts) -> { node, shoulderY, head, arm: { sl, sr }, reach, handWorld, tilt }
 * A jointed paper person built from cut cards: torso, head (with a hair card behind it for long hair), two arms (shoulder
 * and elbow pivots), legs unless `seated`. Faces +z. Origin: the hip, centre. Hh = standing height (hip to head top =
 * about 0.65 Hh). Place it with H.popup(null, null, { node: p.node, height, x, z, base... }) then drive it from H.onStep.
 * Arm 'sl' is on the screen-left (x < 0) when it faces the camera, 'sr' on the right.
 * reach(side, y, z, bend, across): 2-link IK in the y-z plane (y up from the hip, z forward): the hand centre goes to (y, z).
 */
export function puppet(H, o = {}) {
  const { Hh = 15, seated = true, skin = '#f0cfa8', hair = '#2e2a1a', shirt = '#fff4d6', shirt2 = null, pants = '#34506b', shoe = '#e8dcc0', sleeve = true, hairStyle = 'short', beard = false, broad = 1, muscle = 0, glovesColor = null, headBand = null, hairClip = false, seed = 500 } = o;
  const u = Hh / 15, T = 0.1 * u, root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const card = ([pts, paint], sd, { x = 0, y = 0, z = 0, parent = body, back = 'mirror', name = '' } = {}) => {
    const m = makeCard(pts, { paint, paper: H.paper, thickness: T, edgeWidth: 0.04, pxPerUnit: 64, seed: sd, back, folds: [] });
    m.position.set(x, y, z); m.name = name; parent.add(m); return m;
  };
  const TW = 4.6 * u * broad, TH = 5.0 * u, AW = 1.3 * u * (0.9 + 0.1 * broad + muscle * 0.35), L1 = 3.4 * u, L2 = 3.2 * u, HR = 0.68 * u;
  const sleeveC = sleeve ? shirt : skin, forearmC = sleeve && o.longSleeve ? shirt : skin;
  // torso
  const torso = P2.drawnPiece((g, ink) => {
    g.fillStyle = ink(shirt); D.rect(g, -TW / 2, 0, TW, TH, 0.7 * u);
    if (shirt2) { g.fillStyle = ink(shirt2, 'print'); for (let y = 0.5 * u; y < TH - 0.3 * u; y += 1.1 * u) D.rect(g, -TW / 2, y, TW, 0.5 * u); }
    g.fillStyle = ink(shade(shirt, -0.12), 'print'); D.ell(g, 0, TH - 0.15 * u, 0.9 * u, 0.5 * u);
  }, { w: TW + 0.4, h: TH + 0.2, name: 'torso' });
  card(torso, seed, { y: 0, z: 0, name: 'torso' });
  // head: neck + face ellipse + features + hair
  const HH = 3.7 * u, HW = 3.3 * u;
  const headPiece = P2.drawnPiece((g, ink) => {
    g.fillStyle = ink(skin); D.rect(g, -0.55 * u, 0, 1.1 * u, 1.0 * u, 0.2 * u); D.ell(g, 0, 0.55 * u + HH / 2, HW / 2, HH / 2);
    g.fillStyle = ink(hair);
    const cy = 0.55 * u + HH / 2, top = cy + HH / 2;
    if (hairStyle === 'long') { D.ell(g, 0, cy + 0.55 * u, HW / 2 + 0.1 * u, HH / 2 - 0.55 * u); D.rect(g, -HW / 2 - 0.1 * u, cy - 1.1 * u, 0.7 * u, 1.9 * u, 0.3 * u); D.rect(g, HW / 2 - 0.6 * u, cy - 1.1 * u, 0.7 * u, 1.9 * u, 0.3 * u); }
    else if (hairStyle === 'buzz') { D.ell(g, 0, cy + 0.85 * u, HW / 2 - 0.05 * u, HH / 2 - 0.85 * u); }
    else { D.ell(g, -0.15 * u, cy + 0.8 * u, HW / 2, HH / 2 - 0.7 * u); D.rect(g, -HW / 2, cy + 0.2 * u, 0.7 * u, 1.0 * u, 0.2 * u); }
    g.fillStyle = ink(skin); D.ell(g, 0, cy - 0.15 * u, HW / 2 - 0.35 * u, HH / 2 - 0.95 * u);
    if (beard) { g.fillStyle = ink(hair); D.rect(g, -0.9 * u, 0.55 * u, 1.8 * u, 0.9 * u, 0.4 * u); }
    g.fillStyle = ink('#2a1608', 'print'); D.ell(g, -0.62 * u, cy, 0.13 * u, 0.17 * u); D.ell(g, 0.62 * u, cy, 0.13 * u, 0.17 * u);
    g.fillStyle = ink(hair, 'print'); D.rect(g, -0.85 * u, cy + 0.32 * u, 0.55 * u, 0.1 * u, 0.04 * u); D.rect(g, 0.3 * u, cy + 0.32 * u, 0.55 * u, 0.1 * u, 0.04 * u);
    g.fillStyle = ink('#8a3a22', 'print'); D.rect(g, -0.28 * u, cy - 0.78 * u, 0.56 * u, 0.1 * u, 0.05 * u);
    g.fillStyle = ink('#e0a08a', 'print'); D.ell(g, -1.0 * u, cy - 0.35 * u, 0.2 * u, 0.12 * u); D.ell(g, 1.0 * u, cy - 0.35 * u, 0.2 * u, 0.12 * u);
    if (headBand) { g.fillStyle = ink(headBand); D.rect(g, -HW / 2 + 0.1 * u, top - 1.25 * u, HW - 0.2 * u, 0.4 * u, 0.1 * u); }
    void top;
  }, { w: HW + 1.6 * u, h: HH + 1.4 * u, name: 'head' });
  const head = new THREE.Group(); head.position.set(0, TH - 0.5 * u, 0.12 * u); body.add(head);
  card(headPiece, seed + 1, { parent: head, name: 'head' });
  if (hairStyle === 'long') {
    const back = P2.drawnPiece((g, ink) => { g.fillStyle = ink(hair); D.rect(g, -HW / 2 - 0.2 * u, 0, HW + 0.4 * u, HH + 0.9 * u, 0.9 * u); }, { w: HW + 1.2 * u, h: HH + 1.6 * u, name: 'hair back' });
    card(back, seed + 2, { parent: head, y: 0.3 * u, z: -0.5 * u, name: 'hair back' });
  }
  // eyelids: two skin cards with a lash line over the eyes, hidden until a scene sets p.lids.visible = true (eyes closed, a wince)
  const lids = new THREE.Group(); lids.visible = false; head.add(lids);
  [-1, 1].forEach((sd, i) => {
    const lid = P2.drawnPiece((g, ink) => { g.fillStyle = ink(skin); D.ell(g, 0, 0.3 * u, 0.3 * u, 0.24 * u); g.fillStyle = ink('#2a1608', 'print'); D.rect(g, -0.27 * u, 0.24 * u, 0.54 * u, 0.07 * u, 0.03 * u); }, { w: 0.9 * u, h: 0.8 * u, name: `lid ${i}` });
    card(lid, seed + 3 + i, { parent: lids, x: sd * 0.62 * u, y: 0.55 * u + HH / 2 - 0.3 * u, z: 0.09 * u, name: `lid ${i}` });
  });
  // sick face: a green face card with a queasy mouth and a sweat drop, hidden until a scene sets p.sick.visible = true
  const sick = new THREE.Group(); sick.visible = false; head.add(sick);
  { const cy2 = 0.55 * u + HH / 2, sk = P2.drawnPiece((g, ink) => { g.fillStyle = ink('#a9c48f'); D.ell(g, 0, cy2, HW / 2 - 0.02 * u, HH / 2 - 0.02 * u); g.fillStyle = ink(hair); D.ell(g, -0.15 * u, cy2 + 0.9 * u, HW / 2 - 0.1 * u, HH / 2 - 0.85 * u); g.fillStyle = ink('#a9c48f'); D.ell(g, 0, cy2 - 0.15 * u, HW / 2 - 0.4 * u, HH / 2 - 0.95 * u); g.fillStyle = ink('#2a1608', 'print'); D.ell(g, -0.62 * u, cy2, 0.15 * u, 0.1 * u); D.ell(g, 0.62 * u, cy2, 0.15 * u, 0.1 * u); g.fillStyle = ink('#5a7a45', 'print'); D.rect(g, -0.5 * u, cy2 - 0.85 * u, 1.0 * u, 0.12 * u, 0.05 * u); g.fillStyle = ink('#bfe0e6', 'print'); D.ell(g, 1.25 * u, cy2 + 0.6 * u, 0.16 * u, 0.24 * u); }, { w: HW + 1 * u, h: HH + 1.4 * u, name: 'sick face' }); card(sk, seed + 5, { parent: sick, z: 0.12 * u, y: 0.0, name: 'sick face' }); }
  // smile: a patch over the mouth with a curved smile and warm cheeks, hidden until a scene sets p.smile.visible = true
  const smile = new THREE.Group(); smile.visible = false; head.add(smile);
  { const cy3 = 0.55 * u + HH / 2, arc = []; for (let i = 0; i <= 14; i++) { const a = rad(200 + 140 * (i / 14)); arc.push([Math.cos(a) * 0.62 * u, cy3 - 0.55 * u + Math.sin(a) * 0.42 * u]); }
    const sm = P2.drawnPiece((g, ink) => { g.fillStyle = ink(skin); D.ell(g, 0, cy3 - 0.8 * u, 0.85 * u, 0.4 * u); g.fillStyle = ink('#8a3a22', 'print'); D.poly(g, thick(arc, 0.08 * u)); g.fillStyle = ink('#e0a08a', 'print'); D.ell(g, -1.0 * u, cy3 - 0.4 * u, 0.26 * u, 0.15 * u); D.ell(g, 1.0 * u, cy3 - 0.4 * u, 0.26 * u, 0.15 * u); }, { w: 2.4 * u, h: HH + 1.4 * u, name: 'smile' }); card(sm, seed + 6, { parent: smile, z: 0.13 * u, y: 0.0, name: 'smile' }); }
  // arms
  const shoulderY = TH - 0.55 * u, shX = TW / 2 + AW / 2 + 0.06 * u;
  const upper = (i) => P2.drawnPiece((g, ink) => { g.fillStyle = ink(sleeveC); D.rect(g, -AW / 2, 0, AW, L1 + 0.5 * u, AW * 0.45); if (muscle) { g.fillStyle = ink(shade(sleeveC, 0.06)); D.ell(g, 0, L1 * 0.62, AW * 0.6 + muscle * 0.2 * u, L1 * 0.2); } if (sleeve) { g.fillStyle = ink(shade(shirt, -0.1), 'print'); D.rect(g, -AW / 2, L1 + 0.1 * u, AW, 0.25 * u); } }, { w: AW + 1.2 * u, h: L1 + 0.9 * u, name: `upper ${i}` });
  const fore = (i) => P2.drawnPiece((g, ink) => {
    g.fillStyle = ink(forearmC); D.rect(g, -AW * 0.42, 0.3 * u, AW * 0.84, L2 + 0.3 * u, AW * 0.4);
    g.fillStyle = ink(skin); D.ell(g, 0, 0.25 * u, HR, HR * 1.05);
    if (glovesColor) { g.fillStyle = ink(glovesColor); D.ell(g, 0, 0.3 * u, HR * 1.12, HR * 1.12); D.rect(g, -AW * 0.45, 0.65 * u, AW * 0.9, 0.5 * u, 0.15 * u); }
  }, { w: AW + 1.2 * u, h: L2 + 1.2 * u, name: `fore ${i}` });
  const arm = {};
  [['sl', -1], ['sr', 1]].forEach(([k, s], i) => {
    const sh = new THREE.Group(); sh.position.set(s * shX, shoulderY, 0.1 * u); body.add(sh);
    const el = new THREE.Group(); el.position.set(0, -L1, 0.04 * u); sh.add(el);
    card(upper(i), seed + 10 + i, { parent: sh, y: -L1 - 0.45 * u, name: `upper ${k}` });
    card(fore(i), seed + 20 + i, { parent: el, y: -L2 - 0.4 * u, name: `fore ${k}`, z: 0.02 * u });
    const hand = new THREE.Object3D(); hand.position.set(0, -L2, 0.1 * u); el.add(hand);
    arm[k] = { sh, el, hand, x: s * shX };
  });
  // legs (standing only)
  const legs = [];
  if (!seated) {
    [-1, 1].forEach((s, i) => {
      const hip = new THREE.Group(); hip.position.set(s * 1.25 * u * broad, 0.1 * u, -0.2 * u); body.add(hip);
      const leg = P2.drawnPiece((g, ink) => { g.fillStyle = ink(pants); D.rect(g, -0.95 * u, 0.9 * u, 1.9 * u, 6.8 * u, 0.4 * u); g.fillStyle = ink(shoe); D.rect(g, -1.05 * u, 0, 2.3 * u, 1.1 * u, 0.4 * u); }, { w: 3.2 * u, h: 8 * u, name: `leg ${i}` });
      card(leg, seed + 30 + i, { parent: hip, y: -7.8 * u, name: `leg ${i}` }); legs.push(hip);
    });
  }
  const sy = shoulderY;
  function reach(side, ty, tz, bend = 1, across = 0) {
    const a = arm[side], dy0 = ty - sy, dz0 = tz;
    const dMax = L1 + L2 - 0.02, dMin = Math.abs(L1 - L2) + 0.05, d0 = Math.hypot(dy0, dz0) || 1e-6, d = Math.min(dMax, Math.max(dMin, d0));
    const dy = dy0 * d / d0, dz = dz0 * d / d0, phi = Math.atan2(dz, -dy);
    const al = Math.acos(Math.min(1, Math.max(-1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))));
    const th1 = phi - bend * al, ey = -L1 * Math.cos(th1), ez = L1 * Math.sin(th1);
    const th2 = Math.atan2(dz - ez, -(dy - ey));
    a.sh.rotation.x = -th1; a.el.rotation.x = -(th2 - th1); a.sh.rotation.z = (side === 'sl' ? 1 : -1) * across;   // across: swing toward the body's middle (rad)
  }
  const v = new THREE.Vector3();
  const handWorld = (side, out = v) => { root.updateMatrixWorld(true); return arm[side].hand.getWorldPosition(out); };
  /** tilt = head roll (rad, + leans to screen-right), nod = head pitch (rad, + looks down), lean = torso pitch */
  const tilt = (roll = 0, nod = 0, lean = 0) => { head.rotation.z = -roll; head.rotation.x = nod; body.rotation.x = lean; };
  root.userData.puppet = true;
  return { node: root, body, head, lids, sick, smile, arm, legs, shoulderY: sy, reach, handWorld, tilt, u, L1, L2, TH, TW };
}

// ---- the café corner at the head of the alley (scenes 2, 5, 8, 13, 15, 17 …): one place, drawn once ---------------------------
/**
 * cafeSet(H, opts) -> { order, table, stool, laptop, SEAT, TOP }
 * Everything tight inside x ±11 so a 9:16 shot (about 23 units wide at distance 46) sees it: a plaster wall card with two windows and a
 * lantern string, a wooden table 15 x 8 x 10 (deck = top), the stool Anh em sits on (seat 6.8), two side stools, a glass, a laptop (screen
 * toward the camera, or toward the person with laptopTurn, at laptopAt on the deck), two potted plants, a motorbike card, a sleeping cat, a fern, pebbles.
 * `order` is [[handle, delay]]: fold them all on one cue: H.cue(0.05, () => { for (const [h, d] of set.order) H.fold(h, true, d); }).
 * The person sits at world (0, -4.5); the table centre is z = 2.5 (deck frame: x across, z to the front, 0 = centre).
 */
export function cafeSet(H, { laptopAt = [5.0, 0.8], glass = [-5.6, -2.2], laptopTurn = false, screen = 'bars' } = {}) {
  const order = [], rise = (h, d) => { order.push([h, d]); return h; };
  const floorTone = [PAL.groundL, '#cdd3ae'];
  printFloor(H, { tones: floorTone, chips: [PAL.gold, PAL.coral, PAL.lip], stripes: [[-13, 12, -6, 20, '#fffaea'], [-10, 10, -3, 18, '#fffaea']] });
  rise(wall(H, { x: 0, z: -17, w: 96, h: 56, color: PAL.plaster, order: 1 }), 0.05);
  rise(windowCard(H, { x: -8, z: -16, w: 6.5, h: 9, order: 2 }), 0.12);
  rise(windowCard(H, { x: 9, z: -16, w: 5.5, h: 8, color: PAL.deep, order: 2 }), 0.14);
  bunting(H, { x0: -12, x1: 12, z: -14, y: 17, n: 7, round: true }).forEach((h, i) => rise(h, 0.3 + i * 0.03));
  const t = box(H, { x: 0, z: 2.5, w: 15, d: 8, h: 10, color: PAL.wood, rib: PAL.woodD, dots: null, stripe: 1.4, order: 3, seed: 301, lid: '#c79a6a' });
  rise(t.h, 0.1);
  const stool = drum(H, { x: 0, z: -4.5, r: 2.5, n: 8, h: 6.8, color: PAL.coral, rib: PAL.lip, order: 4, seed: 310 });
  rise(stool.h, 0.18);
  rise(drum(H, { x: -10, z: 5, r: 2.2, n: 8, h: 5.8, color: PAL.coral, rib: PAL.lip, order: 4, seed: 311 }).h, 0.3);
  rise(drum(H, { x: 10, z: 7, r: 2.2, n: 8, h: 5.8, color: PAL.jade, rib: PAL.lip, order: 4, seed: 312 }).h, 0.32);
  const gl = drum(H, { x: glass[0], z: glass[1], r: 0.95, n: 8, h: 2.0, color: '#cfe3df', rib: '#f4fbf8', parent: t.deck, order: 6, seed: 320 });
  rise(gl.h, 0.45);
  const lb = box(H, { x: laptopAt[0], z: laptopAt[1], w: 4.6, d: 3, h: 0.35, color: '#a8a8a0', rib: null, dots: null, parent: t.deck, order: 6, seed: 321 });
  rise(lb.h, 0.48);
  const lid = H.popup([[-2.3, 0], [2.3, 0], [2.3, 3.2], [-2.3, 3.2]], (P) => { P.fill('#a8a8a0'); P.felt(0.3); P.layer((g) => g.fillRect(-2.0, 0.3, 4, 2.6), PAL.lip, { depth: 0.7, lip: 0.4 }); if (screen === 'bars') P.layer((g) => { g.fillRect(-1.6, 0.8, 0.6, 1.6); g.fillRect(-0.7, 0.8, 0.6, 1.0); }, PAL.leaf, { depth: 0.8 }); P.innerShade(PAL.ink, { alpha: 0.25, blurPx: 5 }); }, { parent: lb.deck, x: 0, z: laptopTurn ? 1.2 : -1.2, yaw: laptopTurn ? Math.PI : 0, order: 7 });
  rise(lid, 0.52);
  rise(plant(H, { x: -11, z: -8, s: 3.8, order: 2, seed: 215 }), 0.3);
  rise(plant(H, { x: 11.5, z: -6, s: 3.2, order: 2, seed: 216 }), 0.34);
  const bikePts = P2.fromDrawing((g) => { D.ell(g, -3, 1.2, 1.2, 1.2); D.ell(g, 3, 1.2, 1.2, 1.2); D.poly(g, [[-3, 1.2], [-1, 3.6], [2, 3.8], [3, 1.2], [1.4, 1.2], [0, 2.4], [-1.6, 1.2]]); D.rect(g, -0.4, 3.6, 2.6, 0.6, 0.3); D.rect(g, 2.2, 3.4, 0.4, 1.6, 0.1); }, { w: 8.4, h: 5.4, name: 'bike' });
  rise(H.popup(bikePts, (Q) => { Q.fill('#7a8a88'); Q.felt(0.3); Q.layer((g) => { g.beginPath(); g.ellipse(-3, 1.2, 0.5, 0.5, 0, 0, 7); g.ellipse(3, 1.2, 0.5, 0.5, 0, 0, 7); g.fill(); }, PAL.ink, { depth: 0.7 }); Q.layer((g) => g.fillRect(-0.4, 3.6, 2.6, 0.6), PAL.ink, { depth: 0.6 }); Q.layer((g) => g.fillRect(2.2, 4.4, 0.4, 0.6), PAL.gold, { depth: 0.6 }); Q.innerShade(PAL.ink, { alpha: 0.3, blurPx: 6 }); }, { x: 3, z: -11, cross: 'half', order: 3 }), 0.36);
  const catPts = P2.fromDrawing((g) => { D.ell(g, 0, 0.5, 1.5, 0.5); D.ell(g, 1.3, 0.8, 0.5, 0.45); D.poly(g, [[1.0, 1.1], [1.15, 1.7], [1.45, 1.2]]); D.poly(g, [[1.5, 1.1], [1.75, 1.65], [1.8, 1.0]]); }, { w: 4, h: 2.2, name: 'cat' });
  rise(H.popup(catPts, (Q) => { Q.gradient('#f1b57a', '#e69a5c', 0.3); Q.felt(0.3); Q.layer((g) => { for (let k = 0; k < 4; k++) g.fillRect(-1.2 + k * 0.7, 0.2, 0.18, 0.7); }, '#8a5a32', { depth: 0.6 }); Q.innerShade(PAL.ink, { alpha: 0.3, blurPx: 5 }); }, { x: -7, z: 9, yaw: 0, order: 5 }), 0.5);
  [[-5, 12, 0.5], [6, 12, 0.45], [-12, 4, 0.4]].forEach(([x, z, hh]) => rise(H.popup(P2.fromDrawing((g) => D.ell(g, 0, hh * 0.5, hh * 1.5, hh * 0.5), { w: hh * 3.2, h: hh * 1.2, name: 'pebble' }), (Q) => { Q.gradient(PAL.groundD, shade(PAL.groundD, -0.08), 0.2); Q.felt(0.35); Q.marks('dot', { color: PAL.gold, alpha: 0.6, size: 0.08, density: 0.18 }); Q.innerShade(PAL.ink, { alpha: 0.28, blurPx: 5 }); }, { x, z, order: 6 }), 0.55));
  rise(H.popup(P2.fromDrawing((g) => { for (let k = -2; k <= 2; k++) D.ell(g, k * 0.38, 0.9 + (2 - Math.abs(k)) * 0.15, 0.2, 0.9, k * 0.3); }, { w: 2.2, h: 2.2, name: 'fern' }).map(([x2, y]) => [x2 * 1.6, y * 1.6]), (Q) => { Q.gradient(PAL.deep, PAL.jade, 0.2); Q.felt(0.3); Q.marks('tick', { color: PAL.leaf, alpha: 0.3, size: 0.06, angle: 0.2 }); Q.innerShade(PAL.ink, { alpha: 0.3, blurPx: 6 }); }, { x: 9, z: 11, sway: 0.33, order: 7 }), 0.58);
  return { order, table: t, stool, glass: gl, laptop: { base: lb, lid }, SEAT: 6.8, TOP: 10 };
}

// ---- the corner gym (scenes 3, 4, 7, 9 …) -----------------------------------------------------------------------------------
/**
 * gymSet(H, { machine }) -> { order, door: [x, z], seat: { deck, top } | null, SOLE }
 * A rubber-tile floor, brick wall, a glass street door on the left (where Anh em stands), a long mirror, a barbell rack, a plate stack, two
 * dumbbells, a water bottle, a fan, a plant, a bench; with machine:true a chest-press seat + back pad at (2.5, -3) whose deck is `seat`.
 * Everything within x ±11. Fold all `order` on one cue.
 */
export function gymSet(H, { machine = false } = {}) {
  const order = [], rise = (h, d) => { order.push([h, d]); return h; };
  printFloor(H, { tones: [PAL.rubber, '#6b7877'], chips: [PAL.gold, PAL.coral, PAL.lip], rim: 'rgba(210,220,215,0.35)', stripes: [[-12, 14, -5, 22, '#d8dccb']] });
  rise(wall(H, { x: 0, z: -17, w: 96, h: 56, color: '#c9b79b', brick: '#9c6a4a', order: 1 }), 0.05);
  rise(windowCard(H, { x: -8.5, z: -16, w: 6.5, h: 12, color: PAL.steel, order: 2 }), 0.12);
  rise(windowCard(H, { x: 5.5, z: -16, w: 10, h: 9, color: PAL.steelL, order: 2 }), 0.14);
  // a barbell rack: two posts and a bar with plates
  [4, 11].forEach((x, i) => rise(H.popup([[-0.5, 0], [0.5, 0], [0.5, 12], [-0.5, 12]], (P) => { P.fill(PAL.steel); P.felt(0.3); P.layer((g) => { for (let y = 2; y < 11; y += 1.6) g.fillRect(-0.5, y, 1, 0.25); }, PAL.ink, { depth: 0.5 }); P.innerShade(PAL.ink, { alpha: 0.3, blurPx: 5 }); }, { x, z: -11, yaw: 0, order: 3 }), 0.3 + i * 0.02));
  const bar = H.popup([[-5, 0], [5, 0], [5, 0.7], [-5, 0.7]], (P) => { P.fill(PAL.steel); P.felt(0.3); P.layer((g) => { g.fillRect(-5, 0, 1.2, 0.7); g.fillRect(3.8, 0, 1.2, 0.7); }, PAL.ink, { depth: 0.7 }); P.innerShade(PAL.ink, { alpha: 0.3, blurPx: 4 }); }, { x: 7.5, z: -10.8, yaw: 0, order: 4 });
  bar.group.position.y = 8; rise(bar, 0.34);
  let prev = null;
  for (let i = 0; i < 3; i++) { const pl = drum(H, { x: prev ? 0 : -3, z: prev ? 0 : -9, r: 1.9 - i * 0.2, n: 12, h: 0.8, color: PAL.ink, rib: PAL.coral, parent: prev, order: 5 + i * 0.1, seed: 340 + i }); prev = pl.deck; rise(pl.h, 0.4 + i * 0.03); }
  [[-1, -12], [1.2, -11.5]].forEach(([x, z], i) => rise(H.popup(P2.fromDrawing((g) => { D.ell(g, -0.9, 0.7, 0.7, 0.7); D.ell(g, 0.9, 0.7, 0.7, 0.7); D.rect(g, -0.9, 0.55, 1.8, 0.3, 0.1); }, { w: 2.8, h: 1.6, name: 'dumbbell' }), (P) => { P.fill(PAL.ink); P.felt(0.3); P.layer((g) => { g.beginPath(); g.ellipse(-0.9, 0.7, 0.7, 0.7, 0, 0, 7); g.ellipse(0.9, 0.7, 0.7, 0.7, 0, 0, 7); g.fill(); }, shade(PAL.ink, 0.12), { depth: 0.6 }); P.layer((g) => g.fillRect(-0.9, 0.55, 1.8, 0.3), PAL.coral, { depth: 0.6 }); P.innerShade(PAL.ink, { alpha: 0.3, blurPx: 4 }); }, { x, z, yaw: 0, order: 6 }), 0.5 + i * 0.02));
  rise(drum(H, { x: 9, z: 4, r: 0.8, n: 8, h: 2.6, color: '#bfe0e6', rib: PAL.lip, order: 6, seed: 350 }).h, 0.55);
  rise(plant(H, { x: -11, z: -9, s: 3.6, order: 2, seed: 217 }), 0.3);
  const fanPts = P2.fromDrawing((g) => { D.rect(g, -0.18, 0, 0.36, 2.6); D.ell(g, 0, 3.4, 1.5, 1.5); D.ell(g, 0, 0.1, 1.0, 0.25); }, { w: 3.2, h: 5, name: 'fan' });
  rise(H.popup(fanPts, (P) => { P.fill(PAL.steel); P.felt(0.3); P.layer((g) => { g.beginPath(); g.ellipse(0, 3.4, 1.15, 1.15, 0, 0, 7); g.fill(); }, PAL.gold, { depth: 0.6 }); P.layer((g) => g.fillRect(-0.1, 3.3, 0.2, 0.2), PAL.ink, { depth: 0.7 }); P.innerShade(PAL.ink, { alpha: 0.3, blurPx: 5 }); }, { x: -4.5, z: -9, cross: true, sway: 0.2, order: 6 }), 0.58);
  rise(box(H, { x: -9, z: 6, w: 5, d: 1.6, h: 2.2, color: '#8a3a30', rib: PAL.lip, dots: null, order: 6, seed: 351 }).h, 0.5);
  let seat = null;
  if (machine) {
    const sb = box(H, { x: 2.5, z: -3, w: 4.2, d: 3.6, h: 4.0, color: '#8a3a30', rib: PAL.lip, dots: PAL.gold, order: 5, seed: 352 }); rise(sb.h, 0.35);
    const back = box(H, { x: 2.5, z: -5.6, w: 4.2, d: 1.2, h: 8.5, color: '#7a3028', rib: PAL.lip, dots: PAL.gold, order: 5, seed: 353 }); rise(back.h, 0.36);
    seat = { deck: sb.deck, top: 4.0 };
  }
  return { order, door: [-8.5, 1.5], seat, SOLE: 0 };
}

/**
 * filmCamera(H, { duration, cuts, a, b, focus, hold }): one eased dolly from a to b on the harness clock, checkContinuity run for you.
 * a, b = { target: [x, y, z], dist, pitch (deg), azim (deg) }; shots = [{ from, to, a, b }] for a film with cuts (each shot its own eased dolly); focus = [x, y, z] of the sharp band; hold = [seconds still at the start, at the end].
 */
/** how much further back the camera stands than the shot was written for: a tall 9:16 frame sees a narrow slice of the world (`?cam=` tries another) */
const CAM_SCALE = Number(new URLSearchParams(globalThis.location?.search ?? '').get('cam')) || 1.7;
export function filmCamera(H, { duration, cuts = [], a, b, shots = null, focus = [0, 11, 0] /* null: the sharp band follows the camera's target */, drift = 0.05, hold = [0.7, 0.5] } = {}) {
  const glide = glideSchedule({ duration, fps: 60, holdStart: hold[0], easeIn: 1.0, easeOut: 1.0, holdEnd: hold[1] });
  const lerp = (p, q, k) => p + (q - p) * k;
  const camAt = (t) => {
    let k = glide(Math.min(Math.max(t, 0), duration - 1e-6));
    if (shots) { const sh = shots.find((x) => t < x.to) || shots[shots.length - 1]; k = ease((Math.min(t, sh.to) - sh.from) / (sh.to - sh.from)); a = sh.a; b = sh.b; }
    const target = [0, 1, 2].map((i) => lerp(a.target[i], b.target[i], k));
    const pitchDeg = lerp(a.pitch, b.pitch, k), dist = lerp(a.dist, b.dist, k) * CAM_SCALE, azim = rad(lerp(a.azim, b.azim, k));
    return { pos: polarCameraPos({ target, azim, pitchDeg, dist, time: t, drift }), target, pitchDeg, dist, azim };
  };
  H.setCameraController((time, dt, { camera, target, lights, fitShadow, shadowAt, setFocus }) => {
    const c = camAt(time);
    target.set(c.target[0], c.target[1], c.target[2]);
    camera.position.set(c.pos[0], c.pos[1], c.pos[2]); camera.lookAt(target);
    const f = focus || c.target;
    setFocus(f[0], f[1], f[2]);
    if (shadowAt.distanceTo(target) > 0.5) { shadowAt.copy(target); fitShadow(lights, shadowAt); }
  });
  const check = checkContinuity(camAt, { duration, fps: 60, cuts });
  if (!check.ok) console.warn('the camera path jumps', check.issues);
}
/** Anh em, the same everywhere: a young man in a cream tee and dark jeans */
export const anhEm = (H, o = {}) => puppet(H, { Hh: 15, skin: '#f0cfa8', hair: PAL.ink, shirt: '#fff4d6', pants: '#34506b', shoe: '#e8dcc0', hairStyle: 'short', sleeve: true, ...o });
/** the bodybuilder, the same everywhere */
export const athlete = (H, o = {}) => puppet(H, { Hh: 16.5, skin: '#d9a877', hair: PAL.ink, shirt: '#2e2a1a', pants: '#8a8a84', shoe: '#e8dcc0', hairStyle: 'buzz', beard: true, sleeve: false, broad: 1.45, muscle: 0.7, glovesColor: PAL.coral, ...o });

/**
 * a paper sign with a number printed on it (the number is on an OBJECT: allowed): a rounded card in `color`, a lip frame and the text in ink.
 * Pop it up over a head: y lifts the hinge (from a deck or the ground); fold it on a cue.
 */
export function numberCard(H, { text = '90%', x = 0, z = 0, y = 0, w = 6.5, h = 3.6, color = PAL.gold, parent = null, order = 12 } = {}) {
  const pts = P2.fromDrawing((g) => D.rect(g, -w / 2, 0, w, h, 0.7), { w: w + 0.6, h: h + 0.4, name: 'number card' });
  const paint = (P) => {
    P.gradient(shade(color, -0.05), shade(color, 0.1), 0.2); P.felt(0.35);
    P.layer((g) => { g.beginPath(); g.rect(-w / 2 + 0.25, 0.25, w - 0.5, h - 0.5); g.rect(-w / 2 + 0.4, 0.4, w - 0.8, h - 0.8); g.fill('evenodd'); }, PAL.lip, { depth: 0.6 });
    P.draw((g) => {
      // the words are measured and shrunk to sit inside the lip frame (a long number never runs off its card)
      g.font = 'bold 128px Arial, Helvetica, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const k = Math.min(h * 0.0105, (w - 1.6) / Math.max(1, g.measureText(text).width));
      g.save(); g.translate(0, h / 2); g.scale(k, -k); g.fillStyle = PAL.ink; g.fillText(text, 0, 6); g.restore();
    });
    P.innerShade(PAL.ink, { alpha: 0.25, blurPx: 6 });
  };
  const hh = H.popup(pts, paint, { x, z, yaw: 0, sway: 0.5, level: false, order, parent });
  hh.group.position.y = y;
  return hh;
}

// ---- the green showroom podium (scenes 11, 14, 18, 19 …) ------------------------------------------------------------------
/**
 * showSet(H) -> { order, podium }  (podium.deck: top at y = 6.4, centre (0, 0), radius 6.5; deck x across, z to the front)
 * Sage tiles, a cream wall with three nested leaf arches, a jade 12-sided podium with a gold/cream band, plants, a gift box, a cube, a star, a
 * bunting string. Everything inside x ±12.
 */
export function showSet(H) {
  const order = [], rise = (h, d) => { order.push([h, d]); return h; };
  printFloor(H, { tones: [PAL.groundL, '#d3dab9'], chips: [PAL.gold, PAL.coral, PAL.lip], stripes: [[-16, 12, -6, 24, '#fffaea']] });
  rise(wall(H, { x: 0, z: -22, w: 96, h: 60, color: '#e3ddc0', brick: '#c2cba8', order: 1 }), 0.05);
  const arch = (w, h) => { const r = w / 2, p = [[-r, 0], [r, 0]]; for (let k = 0; k <= 16; k++) { const a = (k / 16) * Math.PI; p.push([r * Math.cos(a), h - r + r * Math.sin(a)]); } return p; };
  [[-20, 30, 26, shade(PAL.leaf, 0.08), shade(PAL.leaf, 0.16)], [-19, 24, 22, PAL.leaf, shade(PAL.leaf, -0.04)], [-18, 18, 17, PAL.jade, shade(PAL.jade, 0.06)]].forEach(([z, w, h, c0, c1], i) => rise(H.popup(arch(w, h), (P) => { P.gradient(c0, c1, 0.1); P.felt(0.6); P.marks('scallop', { color: shade(c1, -0.2), alpha: 0.16, size: 0.06 }); P.marks('dot', { color: PAL.gold, alpha: 0.5, size: 0.06, density: 0.15 }); P.innerShade(PAL.deep, { alpha: 0.2, blurPx: 10 }); }, { x: 0, z, yaw: 0, res: 0.6, order: 2 + i * 0.1 }), 0.1 + i * 0.08));
  const ring = drum(H, { x: 0, z: 0, r: 7.6, n: 12, h: 0.5, color: PAL.deep, rib: PAL.gold, order: 3, seed: 400 });
  const podium = drum(H, { x: 0, z: 0, r: 6.5, n: 12, h: 6.4, color: PAL.jade, rib: PAL.lip, dots: PAL.gold, order: 4, seed: 401 });
  rise(ring.h, 0.12); rise(podium.h, 0.2);
  rise(plant(H, { x: -11, z: -9, s: 3.8, order: 2, seed: 215 }), 0.3);
  rise(plant(H, { x: 11.5, z: -8, s: 3.4, order: 2, seed: 216 }), 0.34);
  rise(box(H, { x: -10, z: 8, w: 2.4, d: 2.4, h: 1.9, color: PAL.coral, rib: PAL.lip, dots: PAL.gold, order: 6, seed: 410 }).h, 0.45);
  rise(box(H, { x: 10, z: 9, w: 2.8, d: 2.8, h: 2.4, color: mix(PAL.jade, PAL.lip, 0.3), rib: PAL.leaf, dots: PAL.leaf, order: 6, seed: 411 }).h, 0.47);
  rise(H.popup(Array.from({ length: 10 }, (_, k) => { const a = rad(90 + k * 36), rr = k % 2 ? 0.62 : 1.3; return [Math.cos(a) * rr, 1.5 + Math.sin(a) * rr]; }), (P) => { P.gradient(PAL.gold, shade(PAL.gold, 0.14), 0.3); P.felt(0.35); P.layer((g) => { g.beginPath(); g.arc(0, 1.5, 0.3, 0, Math.PI * 2); g.fill(); }, PAL.coral, { depth: 0.6 }); P.innerShade(PAL.ink, { alpha: 0.28, blurPx: 6 }); }, { x: 8.5, z: 6.5, cross: 'half-front', order: 7 }), 0.5);
  bunting(H, { x0: -12, x1: 12, z: -14, y: 20, n: 8, order: 8 }).forEach((h, i) => rise(h, 0.55 + i * 0.02));
  return { order, podium };
}

// ---- the pharma factory (scene 12, 16, 17 …) ---------------------------------------------------------------------------------
/**
 * factorySet(H) -> { order, belt, MACHINE_X }  a clean epoxy floor, a white wall with a jade band, windows, a leaf sign, strip lights, a belt (deck y = 3),
 * a packing machine standing over it at x = MACHINE_X with a press head you animate (`press` hinge: set group.position.y), a hopper with falling
 * white powder, a tray, a control panel, a cardboard box, a pallet truck, a plant. Mostly inside x ±14.
 */
export function factorySet(H) {
  const order = [], rise = (h, d) => { order.push([h, d]); return h; };
  printFloor(H, { tones: [PAL.steelL, '#d7e0e0'], chips: [PAL.gold, PAL.steel], rim: 'rgba(255,255,255,0.45)', stripes: [[-20, 8, 20, 8, PAL.gold], [-20, -9, 20, -9, PAL.gold]] });
  rise(wall(H, { x: 0, z: -18, w: 100, h: 56, color: PAL.white, brick: PAL.jade, order: 1 }), 0.05);
  [[-9, 8, 9], [9, 8, 9]].forEach(([x, w, h], i) => rise(windowCard(H, { x, z: -17, w, h, color: PAL.jade, order: 2 }), 0.12 + i * 0.02));
  rise(H.popup(P2.fromDrawing((g) => { D.rect(g, -3.2, 0, 6.4, 4.2, 0.4); }, { w: 7, h: 4.6, name: 'sign' }), (P) => { P.fill(PAL.lip); P.felt(0.3); P.layer((g) => { g.beginPath(); g.ellipse(0, 2.1, 1.1, 1.6, 0.5, 0, Math.PI * 2); g.fill(); }, PAL.jade, { depth: 0.7 }); P.layer((g) => g.fillRect(-0.06, 0.8, 0.12, 2.6), PAL.lip, { depth: 0.8 }); P.innerShade(PAL.jade, { alpha: 0.3, blurPx: 5 }); }, { x: 0, z: -16.5, yaw: 0, sway: 0.2, order: 3 }), 0.2);
  const belt = box(H, { x: 0, z: 0, w: 44, d: 3.2, h: 3, color: PAL.steel, rib: PAL.gold, dots: PAL.ink, stripe: 0.6, order: 3, seed: 420, lid: '#c9d2d4' });
  rise(belt.h, 0.1);
  const MX = -8;
  [-3.4, 3.4].forEach((dx, i) => rise(box(H, { x: MX + dx, z: -2.2, w: 1.6, d: 1.6, h: 8, color: PAL.white, rib: PAL.jade, dots: null, order: 4, seed: 421 + i }).h, 0.2 + i * 0.02));
  rise(box(H, { x: MX, z: -2.2, w: 8.6, d: 2.4, h: 2.6, color: PAL.white, rib: PAL.jade, dots: PAL.jade, order: 4.5, seed: 423 }).h, 0.28);
  const topBox = H.popup([[-4, 0], [4, 0], [4, 2.6], [-4, 2.6]], (P) => { P.fill(PAL.white); P.felt(0.3); P.layer((g) => g.fillRect(-4, 0.9, 8, 0.5), PAL.jade, { depth: 0.6 }); P.layer((g) => g.fillRect(-1.2, 0.3, 2.4, 1.6), PAL.lip, { depth: 0.7, lip: 0.4 }); P.innerShade(PAL.ink, { alpha: 0.25, blurPx: 5 }); }, { x: MX, z: -1.0, yaw: 0, order: 5 });
  topBox.group.position.y = 8; rise(topBox, 0.3);
  const press = H.popup([[-1.6, 0], [1.6, 0], [1.6, 1.0], [-1.6, 1.0]], (P) => { P.fill(PAL.steel); P.felt(0.3); P.layer((g) => g.fillRect(-1.6, 0, 3.2, 0.3), PAL.gold, { depth: 0.7 }); P.innerShade(PAL.ink, { alpha: 0.3, blurPx: 4 }); }, { x: MX, z: -0.6, yaw: 0, order: 6 });
  press.group.position.y = 7.2; rise(press, 0.32);
  rise(drum(H, { x: MX, z: -5.5, r: 1.8, n: 12, h: 2.2, color: PAL.steel, rib: PAL.gold, order: 5, seed: 424 }).h, 0.3);
  rise(box(H, { x: 3, z: -6, w: 3.4, d: 2.2, h: 4.4, color: PAL.steelL, rib: PAL.jade, dots: PAL.jade, order: 5, seed: 425 }).h, 0.34);
  rise(box(H, { x: 12, z: -5, w: 3.6, d: 3.6, h: 3.6, color: '#c79a6a', rib: PAL.jade, dots: PAL.gold, order: 5, seed: 426 }).h, 0.38);
  rise(box(H, { x: -14, z: -5, w: 3, d: 2.6, h: 2.2, color: PAL.steelL, rib: PAL.gold, dots: PAL.ink, order: 5, seed: 427 }).h, 0.4);
  rise(plant(H, { x: 15, z: 4, s: 3.4, order: 2, seed: 217 }), 0.4);
  [-6, 4, 14].forEach((x, i) => { const h = H.popup([[-3, 0], [3, 0], [3, 0.5], [-3, 0.5]], (P) => { P.fill(PAL.lip); P.felt(0.3); P.innerShade(PAL.ink, { alpha: 0.15, blurPx: 4 }); }, { x, z: -12, yaw: 0, order: 3 }); h.group.position.y = 19; rise(h, 0.5 + i * 0.02); });
  return { order, belt, MACHINE_X: MX, press };
}
