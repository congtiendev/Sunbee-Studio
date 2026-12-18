// Sunbee paper dancer: a pop-up paper doll (a bee, "Ong Sunbee") that dances on a TRANSPARENT background, to be laid over
// a video. Built by the rules of the skill papercraft-v2 (references/mechanisms.md section 12): every body part is a
// frontal card with a profile card standing right behind it, limbs hang BESIDE the body on pivots, overlapping cards sit
// in their own layers, nothing scales or stretches. The dance is a pure function of time (pose(tau), tau in beats), so a
// frame is the same however it is reached: scrubbing a video, pausing, exporting.
import * as THREE from 'three';
import * as P2 from 'papercraft/paperkit-2d.js';
import { paperTextures, makeCard, imageCard, paperLights, enableSoftShadows, PAPER_LIGHT, cardClips } from 'papercraft/paperkit-3d.js';

const D = P2.draw2;
const canvas = document.getElementById('dancer');

// ---- renderer: transparent, no post chain (a video behind it, so no vignette, blur or haze) -----------------------------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
renderer.setClearColor(0x000000, 0);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.BasicShadowMap;       // the soft-shadow patch reads raw depth
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.25;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(21, 3 / 4, 1, 100);
const LOOK = new THREE.Vector3(0, 1.85, 0);
camera.position.set(0, 2.8, 12.6);
camera.lookAt(LOOK);

const lights = paperLights(scene, { target: LOOK, shadowExtent: 5, mapSize: 2048, distance: 30,
  key: '#ffe2bc', keyIntensity: 2.5, fill: '#f6e6d0', fillIntensity: 0.95, sky: '#fff0da', ground: '#b39a78', skyIntensity: 0.5 });
enableSoftShadows(lights.key, { softness: 0.26, maxPenumbra: 1.0 });
PAPER_LIGHT.leak.value.set('#b0682e');                // a shadow on paper lets the warm colour through, never black

// ---- palette (a bee: honey, brown stripes, cream wings, a plum accent; muted paper inks) ------------------------------
const C = { honey: '#f1b531', honeyDeep: '#d9961d', stripe: '#53301a', cream: '#f6ecd4', veins: '#d8c690', skin: '#f2d3b2', blush: '#ec9a86',
  hair: '#5d3421', plum: '#5e4aa3', plumDeep: '#493a86', shoe: '#e8664a', ink: '#2a1608', mint: '#bfe2d8' };
const paper = paperTextures(renderer, { color: '#f6efe2', seed: 4, unitsPerTile: 5, fibres: 1.5, mottle: 0.08, normalStrength: 3 });

// ---- the doll ---------------------------------------------------------------------------------------------------------
const T = 0.05, GAP = 0.03, SIDE = 0.01;                 // card thickness, air between layers, clearance beside each other
const PROFILE = -Math.PI / 2;                            // a profile card: its +x points forward (+z)
const PX = 150;                                          // print resolution: the doll fills most of the frame
const root = new THREE.Group(); scene.add(root);
const hips = new THREE.Group(); hips.position.y = 0.95; root.add(hips);
const chest = new THREE.Group(); hips.add(chest);
const HIP = 0.95;

const card = ([pts, paint], seed, { x = 0, y = 0, z = 0, ry = 0, parent, back = 'mirror', name = '', cut = null } = {}) => {
  const m = makeCard(pts, { paint, paper, thickness: T, edgeWidth: 0.04, pxPerUnit: PX, seed, back, folds: [], geomPts: cut });
  m.position.set(x, y, z); m.rotation.y = ry; m.name = name; parent.add(m); return m;
};
const ext = ([pts]) => pts.reduce((e, [x, y]) => ({ x0: Math.min(e.x0, x), x1: Math.max(e.x1, x), y0: Math.min(e.y0, y), y1: Math.max(e.y1, y) }), { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity });
const behind = (piece, z0) => z0 - T / 2 - GAP - ext(piece).x1;   // a profile card's z: its front edge a gap behind a front card at z0
const band = (pts, lo, hi, k = 1) => [[lo, 1], [hi, -1]].reduce((poly, [v, s]) => {   // keep lo <= coordinate (k 0 = x, 1 = y) <= hi
  const out = [], ok = (p) => s * (p[k] - v) >= 0;
  poly.forEach((a, i) => { const b = poly[(i + 1) % poly.length]; if (ok(a)) out.push(a); if (ok(a) !== ok(b)) { const t = (v - a[k]) / (b[k] - a[k]); out.push(k ? [a[0] + (b[0] - a[0]) * t, v] : [v, a[1] + (b[1] - a[1]) * t]); } });
  return out;
}, pts);
const plain = (c) => (P) => { P.gradient(P2.shade(c, 0.08), P2.shade(c, -0.1), 0.5); P.felt(); P.innerShade(P2.shade(c, -0.5), { alpha: 0.25, blurPx: 8 }); };

// layers, front to back: face (0.08), body and arms (0), legs (-0.16), wings (behind the torso's depth)
const Z = { face: 0.08, body: 0, legs: -0.16, forearm: T + 0.006 };
const TORSO_Y = 0.86, TORSO_H = 1.28, TORSO_TOP = TORSO_Y + TORSO_H;   // 2.14

// torso: a honey top with two brown stripes and a cream collar; its side card stands right behind it, cut to the torso's depth
const stripes = (g, ink, x0, w, ys) => { g.fillStyle = ink(C.stripe); for (const y of ys) D.rect(g, x0, y, w, 0.13); };
const torsoFront = P2.drawnPiece((g, ink) => {
  g.fillStyle = ink(C.honey); D.rect(g, -0.38, 0, 0.76, TORSO_H, 0.22);
  stripes(g, ink, -0.38, 0.76, [0.3, 0.62]);
  g.fillStyle = ink(C.cream); D.poly(g, [[-0.27, TORSO_H], [0.27, TORSO_H], [0.1, 1.08], [-0.1, 1.08]]);
  g.fillStyle = ink(C.honeyDeep, 'print'); D.rect(g, -0.38, 0.05, 0.76, 0.03);
}, { w: 0.85, h: 1.3, name: 'torso' });
card(torsoFront, 301, { y: TORSO_Y - HIP, z: Z.body, parent: chest, name: 'torso' });
const torsoSide = P2.drawnPiece((g, ink) => {
  g.fillStyle = ink(P2.shade(C.honey, -0.05)); D.rect(g, -0.24, 0, 0.48, 1.24, 0.18);
  stripes(g, ink, -0.24, 0.48, [0.3, 0.62]);
}, { w: 0.55, h: 1.3, name: 'torso side' });
const TORSO_DEPTH = 0.32, sideZ = behind(torsoSide, Z.body), torsoBack = Z.body - T / 2 - GAP - TORSO_DEPTH;
card(torsoSide, 302, { y: TORSO_Y + 0.02 - HIP, z: sideZ, ry: PROFILE, parent: chest, name: 'torso side', cut: band(torsoSide[0], torsoBack - sideZ, 9, 0) });

// legs: a frontal + a profile card each, on hip pivots set apart so they never overlap each other or the torso's side card
const legArt = (side) => P2.drawnPiece((g, ink) => {
  const sx = side ? 0.3 : 0;
  g.fillStyle = ink(C.skin); D.rect(g, -0.07, 0.2, 0.14, 0.44, 0.03);
  g.fillStyle = ink(C.plum); D.rect(g, -0.115, 0.5, 0.23, 0.48, 0.05);
  g.fillStyle = ink(C.cream); D.rect(g, -0.085, 0.2, 0.17, 0.13, 0.02);
  g.fillStyle = ink(C.shoe); D.rect(g, -0.12, 0, 0.24 + sx, 0.23, 0.08);
  g.fillStyle = ink(C.plumDeep, 'print'); D.rect(g, -0.115, 0.52, 0.23, 0.03);
  g.fillStyle = ink(C.cream, 'print'); D.rect(g, -0.12, 0, 0.24 + sx, 0.05);
}, { w: 1.0, h: 1.0, name: side ? 'leg side' : 'leg' });
const hipX = 0.2;
const legs = [-1, 1].map((s, i) => {
  const piv = new THREE.Group(); piv.position.set(s * hipX, 0, Z.legs); hips.add(piv);
  card(legArt(false), 310 + i, { y: -0.97, parent: piv, name: `leg ${i}` });
  return piv;
});   // legs[0] = the -x leg, legs[1] = the +x leg

// head: a round face under hair and a honey headband, in front of the collar; its profile (hair behind) trimmed to above the collar
const HEAD_Y = 2.0, HEAD_PIVOT = 2.1;
const face = P2.drawnPiece((g, ink) => {
  g.fillStyle = ink(C.hair); D.ell(g, 0, 0.43, 0.43, 0.43);
  g.fillStyle = ink(C.skin); D.ell(g, 0, 0.33, 0.35, 0.3);
  g.fillStyle = ink(C.hair); D.ell(g, 0, 0.7, 0.4, 0.17); D.ell(g, -0.2, 0.57, 0.17, 0.12); D.ell(g, 0.01, 0.55, 0.18, 0.13); D.ell(g, 0.21, 0.57, 0.17, 0.12);
  g.fillStyle = ink(C.honey, 'print'); D.rect(g, -0.36, 0.66, 0.72, 0.075, 0.03);
  g.fillStyle = ink(C.ink, 'print'); D.ell(g, -0.13, 0.33, 0.045, 0.062); D.ell(g, 0.13, 0.33, 0.045, 0.062);
  g.fillStyle = ink('#ffffff', 'print'); D.ell(g, -0.115, 0.355, 0.016, 0.02); D.ell(g, 0.145, 0.355, 0.016, 0.02);
  g.fillStyle = ink(C.blush, 'print'); D.ell(g, -0.23, 0.22, 0.062, 0.04); D.ell(g, 0.23, 0.22, 0.062, 0.04);
  g.fillStyle = ink('#8a2f22', 'print'); D.ell(g, 0, 0.2, 0.07, 0.048);
  g.fillStyle = ink('#e9776a', 'print'); D.ell(g, 0, 0.18, 0.035, 0.02);
}, { w: 0.95, h: 0.95, name: 'face' });
const faceTop = HEAD_Y + ext(face).y1;
const head = new THREE.Group(); head.position.set(0, HEAD_PIVOT - HIP, 0); chest.add(head);   // neck pivot; its children use absolute y minus HEAD_PIVOT
card(face, 304, { y: HEAD_Y - HEAD_PIVOT, z: Z.face, back: plain(C.hair), parent: head, name: 'face' });
const headSide = P2.drawnPiece((g, ink) => {
  g.fillStyle = ink(C.skin); D.ell(g, 0.03, 0.34, 0.3, 0.32);
  g.fillStyle = ink(C.hair); D.ell(g, -0.1, 0.43, 0.34, 0.43);
  g.fillStyle = ink(C.skin, 'print'); D.ell(g, 0.2, 0.3, 0.12, 0.22);
  g.fillStyle = ink(C.honey, 'print'); D.rect(g, -0.4, 0.64, 0.76, 0.075, 0.03);
  g.fillStyle = ink(C.ink, 'print'); D.ell(g, 0.2, 0.33, 0.032, 0.05);
  g.fillStyle = ink(C.blush, 'print'); D.ell(g, 0.18, 0.22, 0.05, 0.035);
}, { w: 0.9, h: 0.95, name: 'head side' });
const headSideZ = behind(headSide, Z.face);
card(headSide, 305, { y: HEAD_Y - HEAD_PIVOT, z: headSideZ, ry: PROFILE, parent: head, name: 'head side',
  cut: band(headSide[0], TORSO_TOP + GAP - HEAD_Y, 9) });
// antennae: a thin curved stalk with a honey bead, on the headband, a layer behind the face (the hair hides their base)
const antennaArt = (s) => P2.drawnPiece((g, ink) => {
  const mid = []; for (let k = 0; k <= 8; k++) { const t = k / 8; mid.push([s * (0.2 * t * t + 0.02 * t), 0.7 * t]); }
  const left = mid.map(([x, y]) => [x - 0.04, y]), right = mid.map(([x, y]) => [x + 0.04, y]).reverse();
  g.fillStyle = ink(C.stripe); D.poly(g, [...left, ...right]);
  const [bx, by] = mid[8];
  g.fillStyle = ink(C.honey); D.ell(g, bx, by + 0.04, 0.11, 0.11);
  g.fillStyle = ink(C.stripe, 'print'); D.ell(g, bx, by + 0.04, 0.045, 0.045);
}, { w: 0.9, h: 0.95, name: 'antenna' });
const antennae = [-1, 1].map((s, i) => {
  const piv = new THREE.Group(); piv.position.set(s * 0.17, faceTop - 0.2 - HEAD_PIVOT, Z.face - T - GAP); head.add(piv);
  card(antennaArt(s), 340 + i, { parent: piv, name: `antenna ${i}` });
  return piv;
});

// arms: an upper arm (honey sleeve, then skin) from a shoulder pivot against the torso's edge, and a forearm with a hand
// one layer in front of it from the elbow; they can only lift OUTWARD, so a swing never sweeps through the body
const UPPER = 0.67, FORE = 0.55;
const upperArt = P2.drawnPiece((g, ink) => {
  g.fillStyle = ink(C.skin); D.rect(g, -0.085, 0, 0.17, 0.5, 0.08);
  g.fillStyle = ink(C.honey); D.rect(g, -0.105, 0.28, 0.21, 0.44, 0.09);
  g.fillStyle = ink(C.stripe, 'print'); D.rect(g, -0.105, 0.4, 0.21, 0.08);
}, { w: 0.3, h: 0.8, name: 'upper arm' });
const foreArt = P2.drawnPiece((g, ink) => {
  g.fillStyle = ink(C.skin); D.rect(g, -0.082, 0.12, 0.164, 0.5, 0.08); D.ell(g, 0, 0.1, 0.105, 0.1);
  g.fillStyle = ink(C.cream, 'print'); D.rect(g, -0.085, 0.28, 0.17, 0.05);
}, { w: 0.3, h: 0.75, name: 'forearm' });
const shoulderX = 0.38 + 0.105 + SIDE + T / 2;
const arms = [-1, 1].map((s, i) => {
  const sh = new THREE.Group(); sh.position.set(s * shoulderX, 2.02 - HIP, Z.body); chest.add(sh);
  card(upperArt, 330 + i, { y: -UPPER, parent: sh, name: `arm ${i}` });
  const el = new THREE.Group(); el.position.set(0, -UPPER, 0); sh.add(el);
  card(foreArt, 336 + i, { y: -FORE, z: Z.forearm, parent: el, name: `forearm ${i}` });
  return { sh, el };
});   // arms[0] = the -x arm, arms[1] = the +x arm

// wings: cream cards on the shoulder blades, behind the torso's depth; they flutter about a vertical crease (rotation only)
const wingArt = (s) => P2.drawnPiece((g, ink) => {
  g.fillStyle = ink(C.cream); D.ell(g, s * 0.5, 0.72, 0.52, 0.27, s * 0.78); D.ell(g, s * 0.38, 0.22, 0.36, 0.17, s * 0.28);
  g.strokeStyle = ink(C.veins, 'print'); g.lineWidth = 0.028; g.lineCap = 'round';
  for (const [x1, y1, x2, y2] of [[0.06, 0.16, 0.8, 0.96], [0.1, 0.12, 0.84, 0.66], [0.1, 0.1, 0.68, 0.2]]) { g.beginPath(); g.moveTo(s * x1, y1); g.lineTo(s * x2, y2); g.stroke(); }
  g.fillStyle = ink(C.mint, 'print'); D.ell(g, s * 0.55, 0.7, 0.2, 0.09, s * 0.78);
}, { w: 2.4, h: 1.6, name: 'wing' });
const wingZ = torsoBack - GAP - T / 2 - 0.06;
const wings = [-1, 1].map((s, i) => {
  const piv = new THREE.Group(); piv.position.set(s * 0.1, 1.55 - HIP, wingZ); chest.add(piv);
  card(wingArt(s), 350 + i, { parent: piv, name: `wing ${i}` });
  return piv;
});

// ---- the dance: a pure function of tau (beats). 4 phrases of 4 beats, a 16-beat loop ----------------------------------
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sstep = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const lerp = (a, b, t) => a + (b - a) * t;
const frac = (x) => x - Math.floor(x);
const arc = (f) => 4 * f * (1 - f);                       // 0 -> 1 -> 0 over f in 0..1: a hop
const par = (n) => ((n % 2) + 2) % 2;
const TAU2 = Math.PI * 2;
// the value for beat k eased in from the previous beat's over the first ~45 % of the beat (a snappy arrival, a held pose)
const stepVal = (tau, fn) => lerp(fn(Math.floor(tau) - 1), fn(Math.floor(tau)), sstep(frac(tau) / 0.45));
const REST = { x: 0, y: 0, yaw: 0, twist: 0, roll: 0, headX: 0, headZ: 0, aR: 0.2, eR: 0.1, aL: 0.2, eL: 0.1, lRx: 0, lRz: 0.04, lLx: 0, lLz: 0.04, wing: 0.16 };
const phrases = [
  // 1 (beats 0-4) hop and point: a hop on every beat, the arms point up and down in turn
  (tau) => { const k = Math.floor(tau), f = frac(tau), even = par(k) === 0;
    return { y: 0.2 * arc(f), yaw: 0.26 * Math.sin(Math.PI * tau / 2), roll: stepVal(tau, (n) => (par(n) === 0 ? 0.06 : -0.06)), twist: 0,
      aR: stepVal(tau, (n) => (par(n) === 0 ? 2.65 : 0.55)), eR: stepVal(tau, (n) => (par(n) === 0 ? 0.3 : 0.15)) + 0.2 * Math.sin(TAU2 * 2 * tau),
      aL: stepVal(tau, (n) => (par(n) === 0 ? 0.55 : 2.65)), eL: stepVal(tau, (n) => (par(n) === 0 ? 0.15 : 0.3)) + 0.2 * Math.sin(TAU2 * 2 * tau + 1),
      lRx: even ? 0.5 * arc(f) : 0, lLx: even ? 0 : 0.5 * arc(f), lRz: 0.1, lLz: 0.1,
      headZ: stepVal(tau, (n) => (par(n) === 0 ? -0.1 : 0.1)), headX: 0.09 * arc(f), wing: 0.2 }; },
  // 2 (beats 4-8) step-touch and wave: weight shifts side to side, a foot taps out, both hands wave overhead
  (tau) => { const c = Math.cos(Math.PI * tau), f = frac(tau);
    return { x: 0.3 * c, y: 0.07 * arc(f), yaw: -0.16 * Math.sin(Math.PI * tau), roll: 0.07 * c, twist: 0,
      aR: 2.55 + 0.15 * Math.sin(Math.PI * tau), aL: 2.55 - 0.15 * Math.sin(Math.PI * tau),
      eR: 0.3 + 0.5 * Math.sin(TAU2 * tau), eL: 0.3 + 0.5 * Math.sin(TAU2 * tau + Math.PI),
      lLz: 0.04 + 0.45 * Math.max(0, c), lRz: 0.04 + 0.45 * Math.max(0, -c), lLx: 0.15 * Math.max(0, c), lRx: 0.15 * Math.max(0, -c),
      headZ: 0.12 * Math.sin(Math.PI * tau + 0.3), headX: 0.05, wing: 0.26 }; },
  // 3 (beats 8-12) twist and kick: the hips and shoulders twist against each other, a leg kicks forward on every beat
  (tau) => { const s = Math.sin(Math.PI * (tau - 8)), k = Math.floor(tau), f = frac(tau), kick = Math.pow(Math.sin(Math.PI * f), 1.4);
    return { y: 0.12 * arc(f), yaw: 0.5 * s, twist: -0.22 * s, roll: 0.08 * s,
      aR: 1.35 + 0.45 * s, aL: 1.35 - 0.45 * s, eR: 0.5 + 0.3 * s, eL: 0.5 - 0.3 * s,
      lRx: par(k) === 0 ? 0.82 * kick : 0, lLx: par(k) === 1 ? 0.82 * kick : 0, lRz: 0.1, lLz: 0.1,
      headZ: -0.08 * s, headX: 0.06 * arc(f), wing: 0.2 }; },
  // 4 (beats 12-16) jump: two big jumps, arms thrown up into a V, legs tucked, then the arms come down to start again
  (tau) => { const g = frac((tau - 12) / 2), ja = arc(g);
    return { y: 0.55 * ja, yaw: 0.3 * Math.sin(Math.PI * (tau - 12) / 2), twist: 0, roll: 0.04 * Math.sin(TAU2 * g),
      aR: 0.5 + 2.3 * ja, aL: 0.5 + 2.3 * ja, eR: 0.2 + 0.25 * ja, eL: 0.2 + 0.25 * ja,
      lRx: 0.35 * ja, lLx: 0.55 * ja, lRz: 0.04 + 0.28 * ja, lLz: 0.04 + 0.28 * ja,
      headX: -0.12 * ja, headZ: 0.06 * Math.sin(TAU2 * g), wing: 0.14 + 0.14 * ja }; },
];
const LOOP = 16, BLEND = 0.5;
const KEYS = Object.keys(REST);
export function pose(tauIn) {
  const tau = ((tauIn % LOOP) + LOOP) % LOOP;
  // each phrase is a function of tau; near a boundary the two neighbouring phrases are mixed (smoothstep over BLEND beats)
  const out = { ...REST };
  const at = (p, t) => ({ ...REST, ...phrases[p](t) });
  const p = Math.floor(tau / 4) % 4, local = tau - p * 4;
  let a = at(p, tau);
  if (local > 4 - BLEND / 2) { const b = at((p + 1) % 4, (p + 1) % 4 === 0 ? tau - LOOP : tau), w = sstep((local - (4 - BLEND / 2)) / BLEND); for (const k of KEYS) a[k] = lerp(a[k], b[k], w); }
  else if (local < BLEND / 2) { const b = at((p + 3) % 4, p === 0 ? tau + LOOP : tau), w = sstep((BLEND / 2 - local) / BLEND); for (const k of KEYS) a[k] = lerp(a[k], b[k], w); }
  for (const k of KEYS) out[k] = a[k];
  return out;
}

// ---- a character made from the user's picture (convert.js cut it into parts): the same joints, the same dance ----------------
let custom = null;
const disposeGroup = (g) => g.traverse((o) => { if (o.geometry) o.geometry.dispose(); for (const m of o.material ? [].concat(o.material) : []) { for (const k of ['map', 'emissiveMap']) if (m[k]) m[k].dispose(); m.dispose(); } });
const mkCanvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = Math.max(4, Math.round(w)); c.height = Math.max(4, Math.round(h)); draw(c.getContext('2d'), c.width, c.height); return c; };
export function setCustom(cut) {
  if (custom) { root.remove(custom.group); disposeGroup(custom.group); custom = null; }
  hips.visible = !cut;
  if (!cut) return;
  const { H, cx, hip, neck } = cut, s = 3.4 / H, hipY = (H - hip) * s;               // the figure is 3.4 units tall, feet on y = 0
  const group = new THREE.Group(); root.add(group);
  const cHips = new THREE.Group(); cHips.position.y = hipY; group.add(cHips);
  const cChest = new THREE.Group(); cHips.add(cChest);
  const at = (u, v) => [(u - cx) * s, (H - v) * s - hipY];                           // figure pixel -> position under the hips
  // a part on a pivot at its joint (figure px); under another pivot (its joint given) or straight under the hips
  const add = (part, parent, z, joint, parentJoint = null, thick = 0.06, rim = 0.04) => {
    if (!part) return null;
    const [ju, jv] = joint, piv = new THREE.Group(), [px, py] = at(ju, jv), [qx, qy] = parentJoint ? at(parentJoint[0], parentJoint[1]) : [0, 0];
    piv.position.set(px - qx, py - qy, 0); parent.add(piv);
    const card = imageCard(part.canvas, { height: part.h * s, paper, thickness: thick, back: 'kraft', rim, contact: 0, tooth: 0.4, maxPx: 1024 });
    card.position.set(((part.x0 + part.w / 2) - ju) * s, (jv - (part.y0 + part.h)) * s, z);
    piv.add(card); return piv;
  };
  const c = { group, cHips, cChest, arms: [], legs: [], face: null };
  c.torso = add(cut.torso, cChest, 0, [cx, hip]);
  c.head = add(cut.head, cChest, 0.1, [cx, neck]);
  for (const a of cut.arms) {
    const up = add(a.up, cChest, 0.04, a.sh); if (!up) continue;   // arms between the body (0) and the head (0.1): a raised arm passes behind the face
    up.userData.rest = a.rest;
    const lo = a.lo ? add(a.lo, up, 0.03, a.el, a.sh) : null;
    c.arms.push({ side: a.side, up, lo });
  }
  for (const l of cut.legs) {
    const up = add(l.up, cHips, -0.1, l.hip); if (!up) continue;
    const lo = l.lo ? add(l.lo, up, 0.03, l.knee, l.hip) : null;
    c.legs.push({ side: l.side, up, lo });
  }
  // eyes and mouth: small cards in front of the head that blink, look about and talk (the head was painted clean of them)
  const f = cut.face;
  if (c.head && f && f.eyeL && f.eyeR) {
    const j = [cx, neck], put = (cv, x0, y0, w, h, z) => { const card = imageCard(cv, { height: h * s, paper, thickness: 0.03, back: 'kraft', rim: 0.02, contact: 0, tooth: 0.3, maxPx: 512 }); card.position.set(((x0 + w / 2) - j[0]) * s, (j[1] - (y0 + h)) * s, z); const g = new THREE.Group(); g.add(card); c.head.add(g); return g; };
    const ink = (e) => `rgb(${e.ink.map(Math.round)})`;
    c.face = { eyes: [f.eyeL, f.eyeR].map((e) => {
      const closed = mkCanvas(e.w * 1.1, Math.max(6, e.w * 0.4), (g, w, h) => { g.strokeStyle = ink(e); g.lineWidth = Math.max(2.5, e.w * 0.16); g.lineCap = 'round'; g.beginPath(); g.moveTo(g.lineWidth, h * 0.3); g.quadraticCurveTo(w / 2, h * 1.05, w - g.lineWidth, h * 0.3); g.stroke(); });
      const cy = e.y0 + e.h / 2;
      return { w: e.w, open: put(e.canvas, e.x0, e.y0, e.w, e.h, 0.16), closed: put(closed, e.x0 + e.w / 2 - closed.width / 2, cy - closed.height / 2, closed.width, closed.height, 0.16) };
    }), mouth: null };
    if (f.mouth) {
      const m = f.mouth, mcx = m.x0 + m.w / 2, mcy = m.y0 + m.h / 2;
      const openArt = (w, h) => mkCanvas(w, h, (g, cw, ch) => { g.fillStyle = '#5a1a18'; g.beginPath(); g.ellipse(cw / 2, ch / 2, cw / 2 - 1, ch / 2 - 1, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = '#d8665c'; g.beginPath(); g.ellipse(cw / 2, ch * 0.78, cw * 0.3, ch * 0.2, 0, Math.PI, Math.PI * 2, true); g.fill(); });
      const sm = openArt(Math.max(10, m.w * 0.7), Math.max(10, m.w * 0.5)), bg = openArt(Math.max(14, m.w * 0.95), Math.max(14, m.w * 0.85));
      c.face.mouth = { closed: put(m.canvas, m.x0, m.y0, m.w, m.h, 0.16), small: put(sm, mcx - sm.width / 2, mcy - sm.height / 2, sm.width, sm.height, 0.17), big: put(bg, mcx - bg.width / 2, mcy - bg.height / 2, bg.width, bg.height, 0.17) };
    }
    c.face.unit = s;
  }
  custom = c;
}

// ---- a doll cut along its bones by the Python prep (DWPose + SAM + LaMa): parts with their joint and parent, eyes, mouth -------
// It moves FROM the picture's own pose: every angle of the dance is applied as a change from the dance's rest, so a figure in a
// guard pose dances from its guard instead of being forced straight.
export function setRig(rig) {
  if (custom) { root.remove(custom.group); disposeGroup(custom.group); custom = null; }
  hips.visible = !rig;
  if (!rig) return;
  const [W, H] = rig.size, sk = rig.skeleton, s = 3.4 / H;
  const feet = Math.max(...rig.parts.map((p) => p.y0 + p.h));                      // the lowest pixel stands on y = 0
  const pel = sk.pelvis, hipY = (feet - pel[1]) * s;
  const group = new THREE.Group(); root.add(group);
  const cHips = new THREE.Group(); cHips.position.y = hipY; group.add(cHips);
  const cChest = new THREE.Group(); cHips.add(cChest);
  const at = (u, v) => [(u - pel[0]) * s, (pel[1] - v) * s];                       // figure pixel -> position under the pelvis
  const byName = Object.fromEntries(rig.parts.map((p) => [p.name, p])), piv = {};
  const make = (p) => {
    if (piv[p.name]) return piv[p.name];
    const parentPart = p.parent ? byName[p.parent] : null;
    const parent = parentPart ? make(parentPart) : (p.name.startsWith('thigh') ? cHips : cChest);
    const g = new THREE.Group(), [px, py] = at(p.joint[0], p.joint[1]), [qx, qy] = parentPart ? at(parentPart.joint[0], parentPart.joint[1]) : [0, 0];
    g.position.set(px - qx, py - qy, 0); parent.add(g);
    const card = imageCard(p.canvas, { height: p.h * s, paper, thickness: 0.06, back: 'kraft', rim: 0.035, contact: 0, tooth: 0.4, maxPx: 1024 });
    card.position.set(((p.x0 + p.w / 2) - p.joint[0]) * s, (p.joint[1] - (p.y0 + p.h)) * s, p.z);
    g.add(card); piv[p.name] = g; return g;
  };
  rig.parts.forEach(make);
  const c = { group, cHips, cChest, rig: true, piv, face: null };
  const head = piv.head;
  if (head && rig.eyes && rig.eyes.length === 2) {
    const j = byName.head.joint;
    const put = (cv, x0, y0, w, h, z) => { const card = imageCard(cv, { height: h * s, paper, thickness: 0.03, back: 'kraft', rim: 0.015, contact: 0, tooth: 0.3, maxPx: 512 }); card.position.set(((x0 + w / 2) - j[0]) * s, (j[1] - (y0 + h)) * s, z); const g = new THREE.Group(); g.add(card); head.add(g); return g; };
    const ink = (e) => `rgb(${e.ink.map(Math.round)})`;
    c.face = { unit: s, eyes: rig.eyes.map((e) => {
      const closed = mkCanvas(e.w * 1.05, Math.max(6, e.w * 0.35), (g, w, h) => { g.strokeStyle = ink(e); g.lineWidth = Math.max(2.5, e.w * 0.12); g.lineCap = 'round'; g.beginPath(); g.moveTo(g.lineWidth, h * 0.3); g.quadraticCurveTo(w / 2, h * 1.05, w - g.lineWidth, h * 0.3); g.stroke(); });
      const cy = e.y0 + e.h / 2;
      return { w: e.w, open: put(e.canvas, e.x0, e.y0, e.w, e.h, 0.16), closed: put(closed, e.x0 + e.w / 2 - closed.width / 2, cy - closed.height / 2, closed.width, closed.height, 0.16) };
    }), mouth: null };
    const m = rig.mouth;
    if (m) {
      const mcx = m.x0 + m.w / 2, mcy = m.y0 + m.h / 2;
      const openArt = (w, h) => mkCanvas(w, h, (g, cw, ch) => { g.fillStyle = '#5a1a18'; g.beginPath(); g.ellipse(cw / 2, ch / 2, cw / 2 - 1, ch / 2 - 1, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = '#d8665c'; g.beginPath(); g.ellipse(cw / 2, ch * 0.78, cw * 0.3, ch * 0.2, 0, Math.PI, Math.PI * 2, true); g.fill(); });
      const sm = openArt(Math.max(10, m.w * 0.7), Math.max(10, m.w * 0.5)), bg = openArt(Math.max(14, m.w * 0.9), Math.max(14, m.w * 0.8));
      c.face.mouth = { closed: put(m.canvas, m.x0, m.y0, m.w, m.h, 0.16), small: put(sm, mcx - sm.width / 2, mcy - sm.height / 2, sm.width, sm.height, 0.17), big: put(bg, mcx - bg.width / 2, mcy - bg.height / 2, bg.width, bg.height, 0.17) };
    }
  }
  custom = c;
}

function applyRig(p, tau) {
  const c = custom, P = c.piv;
  c.cHips.rotation.z = p.roll; c.cChest.rotation.z = -p.roll * 1.5; c.cChest.rotation.y = p.twist;
  if (P.head) P.head.rotation.set(p.headX, -0.45 * p.yaw, p.headZ);
  // changes from the dance's rest (REST.aR 0.2, eR 0.1), outward positive on each side
  // a picture's arm is drawn in its own pose (a guard, fists up): it swings from there, gently, and never past ~70 deg
  for (const [side, sg, a, e] of [['L', -1, p.aL, p.eL], ['R', 1, p.aR, p.eR]]) {
    if (P['upperarm' + side]) P['upperarm' + side].rotation.z = sg * clamp((a - REST.aR) * 0.45, -0.35, 1.2);
    if (P['forearm' + side]) P['forearm' + side].rotation.z = sg * clamp((e - REST.eR) * 0.6, -0.3, 0.5);
  }
  const air = clamp(p.y / 0.4, 0, 1);
  for (const [side, sg, fwd, out] of [['L', -1, p.lLx, p.lLz], ['R', 1, p.lRx, p.lRz]]) {
    if (P['thigh' + side]) P['thigh' + side].rotation.set(-fwd * 0.5, 0, sg * (out - REST.lRz) * 0.8);
    if (P['shin' + side]) P['shin' + side].rotation.set(fwd * 0.45, 0, sg * (0.25 * air + 0.2 * (out - REST.lRz) + 0.25 * fwd));
  }
  animateFace(c.face, p, tau);
}

function animateFace(f, p, tau) {
  if (!f) return;
  const blink = frac(tau / 3.7) < 0.045;
  const look = clamp(-p.headZ * 6 + 0.5 * Math.sin(Math.PI * tau / 2), -1, 1);
  for (const e of f.eyes) { e.open.visible = !blink; e.closed.visible = blink; e.open.position.x = e.closed.position.x = look * e.w * 0.15 * f.unit; }
  if (f.mouth) {
    const m = 0.5 + 0.5 * Math.sin(TAU2 * tau - 1), amt = p.y > 0.2 || m > 0.8 ? 2 : m > 0.45 ? 1 : 0;
    f.mouth.closed.visible = amt === 0; f.mouth.small.visible = amt === 1; f.mouth.big.visible = amt === 2;
  }
}

function applyCustom(p, tau) {
  const c = custom;
  c.cHips.rotation.z = p.roll; c.cChest.rotation.z = -p.roll * 1.5; c.cChest.rotation.y = p.twist;
  // the head turns back toward the viewer against the body's yaw, tilts and nods; its pivot is the neck
  if (c.head) c.head.rotation.set(p.headX, -0.45 * p.yaw, p.headZ);
  // an arm's angle is measured from hanging down: the picture's own pose (its rest angle) is taken off; the elbow bends the same way
  for (const a of c.arms) {
    const right = a.side === 'R', ang = right ? p.aR : p.aL, el = right ? p.eR : p.eL, sg = right ? 1 : -1;
    a.up.rotation.z = sg * (Math.max(0.02, ang) - a.up.userData.rest);
    if (a.lo) a.lo.rotation.z = sg * el;
  }
  // legs: the thigh swings out and forward from the hip, the shin trails and tucks at the knee (more in the air)
  const air = clamp(p.y / 0.4, 0, 1);
  for (const l of c.legs) {
    if (l.side === 'O') { l.up.rotation.z = (p.lRz - p.lLz) * 0.4 + (p.lRx - p.lLx) * 0.15; continue; }
    const right = l.side === 'R', sg = right ? 1 : -1, fwd = right ? p.lRx : p.lLx, out = Math.max(0.03, right ? p.lRz : p.lLz);
    l.up.rotation.set(-fwd * 0.6, 0, sg * out);
    if (l.lo) l.lo.rotation.set(fwd * 0.55, 0, sg * (0.3 * air + 0.25 * out + 0.3 * fwd));
  }
  const f = c.face;
  if (f) {
    const blink = frac(tau / 3.7) < 0.045;
    // the eyes look toward the side the head tilts (and drift a little), within the face
    const look = clamp(-p.headZ * 6 + 0.5 * Math.sin(Math.PI * tau / 2), -1, 1);
    for (const e of f.eyes) { e.open.visible = !blink; e.closed.visible = blink; e.open.position.x = e.closed.position.x = look * e.w * 0.2 * f.unit; e.open.position.y = e.closed.position.y = -0.04 * e.w * f.unit * Math.abs(look); }
    if (f.mouth) {
      const m = 0.5 + 0.5 * Math.sin(TAU2 * tau - 1), amt = p.y > 0.2 || m > 0.8 ? 2 : m > 0.45 ? 1 : 0;   // closed, a little open, wide (shouting in the jumps)
      f.mouth.closed.visible = amt === 0; f.mouth.small.visible = amt === 1; f.mouth.big.visible = amt === 2;
    }
  }
}

export function apply(tau) {
  const p = pose(tau);
  root.position.set(p.x, p.y, 0); root.rotation.y = p.yaw;
  if (custom) { if (custom.rig) applyRig(p, tau); else applyCustom(p, tau); return; }
  hips.rotation.z = p.roll; chest.rotation.z = -p.roll * 1.5; chest.rotation.y = p.twist;
  head.rotation.set(p.headX, 0, p.headZ);
  // arms lift only outward (a >= 0): the -x arm turns the other way; the elbow bends on the same side
  arms[1].sh.rotation.z = Math.max(0.02, p.aR); arms[1].el.rotation.z = p.eR;
  arms[0].sh.rotation.z = -Math.max(0.02, p.aL); arms[0].el.rotation.z = -p.eL;
  legs[1].rotation.set(-p.lRx, 0, Math.max(0.03, p.lRz)); legs[0].rotation.set(-p.lLx, 0, -Math.max(0.03, p.lLz));
  const flap = Math.min(0.28, p.wing) * Math.sin(TAU2 * 2 * tau);       // 2 flutters per beat, never past 0.28 rad (a tip must not reach the arms' layer)
  wings[1].rotation.y = flap; wings[0].rotation.y = -flap;
  const sway = 0.26 * Math.sin(Math.PI * tau - 1.4);                    // the antennae lag behind the body
  antennae[1].rotation.z = -0.2 + sway; antennae[0].rotation.z = 0.2 + sway;
}

// ---- shadow catcher: an invisible floor that shows only the doll's shadow (optional, for a doll standing on the video) ----
const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ color: '#3a2010', opacity: 0.32 }));
floor.rotation.x = -Math.PI / 2; floor.position.y = -0.01; floor.receiveShadow = true; floor.visible = false; scene.add(floor);

// ---- surface for the page ----------------------------------------------------------------------------------------------
export function resize() {
  const w = canvas.clientWidth || 600, h = canvas.clientHeight || 800, dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
export function render() { renderer.render(scene, camera); }
export function setShadow(on) { floor.visible = on; }
export function clips() {   // the doll through the whole dance: pairs of cards that cut into each other (references/mechanisms.md 12)
  const seen = new Map();
  for (let tau = 0; tau < LOOP; tau += 0.125) {
    apply(tau);
    for (const c of cardClips(root)) { const key = `${c.a} / ${c.b}`; const e = seen.get(key) || { pair: key, kind: c.kind, depth: c.depth, tau: [] }; e.tau.push(tau); seen.set(key, e); }
  }
  return [...seen.values()];
}
export const info = { loop: LOOP };
window.__dancer = { apply, render, resize, clips, pose, setShadow, setCustom, setRig, root };
