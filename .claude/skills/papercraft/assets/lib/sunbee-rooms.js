// papercraft / sunbee-rooms.js — Sunbee's ready-made PLACES for paper films: a whole room built in one call from the pieces
// the films already made and approved, so a scene imports the room and writes only what happens in it (the people, the
// product, the camera, the life). Written because a room redrawn in every scene cost ~10k output tokens each time and drifted
// between scenes: the bathroom was 250 lines in each of 4 scenes of "Rhys", the office 380 lines in each of 2.
//
// Rooms: bathroom(H, opts) · bedroom(H, opts) · office(H, opts). Each is called after createHarness and before the people:
//
//   import * as R from 'papercraft/lib/sunbee-rooms.js';
//   const room = R.bathroom(H, { palette: C });      // C = this film's PAPER SPEC palette: only the keys you give replace the default inks
//   const { top, towel, vent, streamG } = room;      // the handles the scene drives (each room's doc comment lists them)
//   room.tools.block / drum / own / onBack / onRight / thick / ngon   // (bathroom) the builders it used, for your own pieces in the same print
//
// Each function builds the room exactly as the film that made it drew it (checked: a scene rewritten on the call renders the
// same frames, to the pixel). The defaults are THAT film's inks and plan; a new film gives its own palette. The room never sets the
// light or the lens (createHarness is the scene's), and it never moves: drive its handles from H.onStep, a function of the clock.
// A place that is not here is drawn in the scene; when a new place is drawn a second time, move it here (docs/agents/code-video.md).
import * as THREE from 'three';
import * as P2 from './paperkit-2d.js';
import { makeCard, prismFold } from './paperkit-3d.js';

const D = P2.draw2, { shade, rgba } = P2;

/** The bathroom's inks (the film's palette: teal tiles, cream fixtures, brick and mustard accents). Override any with `opts.palette`. */
export const BATH = {
  cream: '#E6DFD2', creamD: '#C9BFAE', tile: '#ECE6DA', tealD: '#2F6466', teal: '#4F8F8C', mint: '#8CC0B6', brick: '#B9573A', mustard: '#D9A640',
  ink: '#2B2329', wood: '#7A4A2E', woodL: '#9A6A48', lip: '#F3EBDC', skin: '#D9A07A', vellum: '#D3E2E2', water: '#B9D3D6',
  steel: '#B3BBBD', steelD: '#7D898D', grey: '#9A9894', soap: '#E8D49A', floorA: '#A7CCC3', floorB: '#93BDB3', floorC: '#BAD9D0', grout: '#DCE5DF',
  navy: '#2E4A5E', moonPane: '#F2D9B0', sun: '#FFE2B8', foam: '#F4F2EA', blush: '#C9785E', gel: '#DCE8E4', dust: '#8E8A84', oil: '#D8C77E',
};

/**
 * The morning bathroom: printed tile floor with the wet streak to the drain and the vent's sun patch, two tiled walls (back,
 * right; the frame's top edge cuts them, no ceiling), the vent, a wall water heater, the shower (riser, arm, head), a
 * three-tier steel shelf with its clutter and a towel rail, the wooden door with its bulb, the mirror and pedestal sink, a
 * bucket with a dipper, a low stool with a basin, a laundry basket, slippers, a wiper, and the shower's water (a vellum card
 * hung from the head, at `streamG`; slide `streamCard.position.y` to run it). Units: 1 = a hand; the back wall is z = -8,
 * the right wall x = 6.5. `opts.shower` / `opts.stool` move those two ({ x, z }).
 */
export function bathroom(H, opts = {}) {
  const C = { ...BATH, ...(opts.palette || {}) };
  const SHOWER = opts.shower || { x: 0.3, z: -5.6 };
  const STOOL = opts.stool || { x: -2.3, z: -4.3 };
  // ---- the printed floor: small anti-slip tiles in three pale teals, the old wet streak from under the shower bending into
  // the steel drain (the room's leading line), and the morning sun through the vent: a warm slatted patch on the tiles ------
  const BACK_Z = -8.0, RIGHT_X = 6.5, DRAIN = [2.1, -4.0];
  const SUN = { x: 0.7, z: -4.6 };               // where the vent's shaft lands on the floor
  H.printGround(({ g, ppu, X, Z, rnd, washes, drifts }) => {
    const B = H.bounds, T = 0.46, tones = [C.floorA, C.floorB, C.floorC];
    g.fillStyle = C.grout; g.fillRect(X(B.x0), Z(B.z0), (B.x1 - B.x0) * ppu, (B.z1 - B.z0) * ppu);
    for (let z = -12; z < 12; z += T) for (let x = -16; x < 14; x += T) {
      const j = () => (rnd() - 0.5) * 0.035, gap = 0.035;
      g.fillStyle = shade(tones[Math.floor(rnd() * 3)], (rnd() - 0.5) * 0.05);
      g.beginPath(); g.moveTo(X(x + gap + j()), Z(z + gap + j())); g.lineTo(X(x + T - gap + j()), Z(z + gap + j()));
      g.lineTo(X(x + T - gap + j()), Z(z + T - gap + j())); g.lineTo(X(x + gap + j()), Z(z + T - gap + j())); g.closePath(); g.fill();
      if (rnd() < 0.5) { g.fillStyle = rgba(C.lip, 0.22); g.beginPath(); g.ellipse(X(x + T / 2), Z(z + T / 2), 0.05 * ppu, 0.05 * ppu, 0, 0, 7); g.fill(); }
    }
    washes([C.floorA, C.floorB, C.mint, C.grout], { scales: [[60, 180, 460, 0.06], [200, 50, 150, 0.04], [700, 10, 34, 0.025]] });
    // last night's wet patch under the shower and the streak to the drain (printed water: darker teal, cream lines)
    g.fillStyle = rgba(C.tealD, 0.16); g.beginPath(); g.ellipse(X(SHOWER.x), Z(SHOWER.z - 0.3), 1.5 * ppu, 1.0 * ppu, 0, 0, 7); g.fill();
    const streak = (w, col) => { g.strokeStyle = col; g.lineWidth = w * ppu; g.lineCap = 'round'; g.beginPath(); g.moveTo(X(SHOWER.x + 0.2), Z(SHOWER.z + 0.2)); g.bezierCurveTo(X(-0.9), Z(-4.6), X(1.9), Z(-5.1), X(1.3), Z(-4.4)); g.quadraticCurveTo(X(1.0), Z(-3.9), X(DRAIN[0]), Z(DRAIN[1])); g.stroke(); };
    streak(0.55, rgba(C.tealD, 0.22)); streak(0.3, rgba(C.teal, 0.24)); streak(0.06, rgba(C.lip, 0.5));
    // the drain: a round steel grate with slots (printed)
    g.fillStyle = C.steelD; g.beginPath(); g.arc(X(DRAIN[0]), Z(DRAIN[1]), 0.44 * ppu, 0, 7); g.fill();
    g.fillStyle = C.steel; g.beginPath(); g.arc(X(DRAIN[0]), Z(DRAIN[1]), 0.36 * ppu, 0, 7); g.fill();
    g.fillStyle = '#4c5a60'; for (let k = -2; k <= 2; k++) g.fillRect(X(DRAIN[0] - 0.24), Z(DRAIN[1] + k * 0.12 - 0.03), 0.48 * ppu, 0.06 * ppu);
    // the sun from the vent: a skewed warm patch cut by the louvre slats (printed light, the morning's leading accent)
    const sunQuad = (dz0, dz1) => { g.beginPath(); g.moveTo(X(SUN.x - 1.3), Z(SUN.z + dz0)); g.lineTo(X(SUN.x + 0.9), Z(SUN.z + dz0 - 0.35)); g.lineTo(X(SUN.x + 1.3), Z(SUN.z + dz1 - 0.35)); g.lineTo(X(SUN.x - 0.9), Z(SUN.z + dz1)); g.closePath(); g.fill(); };
    g.fillStyle = rgba(C.sun, 0.16); sunQuad(-1.1, 1.1);
    g.fillStyle = rgba(C.sun, 0.34); for (let k = 0; k < 4; k++) sunQuad(-1.0 + k * 0.52, -1.0 + k * 0.52 + 0.34);
    drifts((px, py) => { g.fillStyle = rgba(rnd() < 0.6 ? C.tealD : C.lip, 0.2 + rnd() * 0.2); g.beginPath(); g.ellipse(px, py, 0.8 + rnd() * 1.0, 0.6 + rnd() * 0.7, rnd() * 3, 0, 7); g.fill(); }, { n: 1600 });
  });

  // ---- painters (shape units, y up; every print: 3-5 inks, 3+ value steps, one ornament, a contrasting accent) ------------
  const BAND = 1.55;
  const tileWall = (P) => {
    const { box } = P, T = 0.56, r = P2.rng(31);
    P.gradient(shade(C.tile, -0.05), shade(C.tile, 0.04), 0.15); P.felt(0.12);
    P.draw((g) => { for (let y = box.y0; y < box.y1; y += T) for (let x = box.x0; x < box.x1; x += T) { const k = r(); if (k < 0.34) { g.fillStyle = rgba(k < 0.14 ? '#D8D1C2' : '#F4EFE6', 0.75); g.fillRect(x + 0.04 + (r() - 0.5) * 0.02, y + 0.04, T - 0.08, T - 0.08); } } });
    P.draw((g) => { g.fillStyle = rgba(C.teal, 0.5); for (let x = box.x0; x < box.x1; x += T) g.fillRect(x - 0.025 + (r() - 0.5) * 0.02, box.y0, 0.05, box.h); for (let y = box.y0; y < box.y1; y += T) g.fillRect(box.x0, y - 0.025, box.w, 0.05); });
    P.layer((g) => g.fillRect(box.x0 - 0.2, BAND, box.w + 0.4, 0.62), C.teal, { depth: 0.6, lip: 0.4 });
    P.layer((g) => { for (let x = box.x0 + 0.31; x < box.x1; x += 0.62) for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4; g.beginPath(); g.ellipse(x + Math.cos(a) * 0.12, BAND + 0.31 + Math.sin(a) * 0.12, 0.11, 0.07, a, 0, 7); g.fill(); } }, C.lip, { depth: 0.5 });
    P.draw((g) => { g.fillStyle = C.brick; for (let x = box.x0 + 0.31; x < box.x1; x += 0.62) { g.beginPath(); g.arc(x, BAND + 0.31, 0.055, 0, 7); g.fill(); } });
    P.layer((g) => g.fillRect(box.x0 - 0.2, 0, box.w + 0.4, 0.42), C.tealD, { depth: 0.6, lip: 0.35 });
    P.marks('dab', { color: shade(C.mint, -0.25), alpha: 0.14, size: 0.05, units: true, density: 0.08 });
    P.innerShade(C.ink, { alpha: 0.2, blurPx: 10 });
  };
  const steelPaint = (P) => {
    const { box } = P;
    P.gradient(shade(C.steel, -0.1), shade(C.steel, 0.06), 0.2); P.felt(0.1);
    P.layer((g) => { for (let x = box.x0 + 0.04; x < box.x1; x += 0.26) g.fillRect(x, box.y0, 0.07, box.h); }, shade(C.steel, -0.16), { depth: 0.3 });
    P.innerShade(C.ink, { alpha: 0.24, blurPx: 4 });
  };
  const steelLid = (P) => { P.fill(shade(C.steel, -0.02)); P.felt(0.1); P.marks('dot', { color: C.steelD, alpha: 0.6, size: 0.04, density: 0.25 }); };
  const plasticWall = (col, acc) => (P) => {
    const { box } = P;
    P.gradient(shade(col, -0.07), shade(col, 0.06), 0.2); P.felt(0.12);
    P.layer((g) => g.fillRect(box.x0, box.y1 - box.h * 0.16, box.w, box.h * 0.1), acc, { depth: 0.5, lip: 0.35 });
    P.layer((g) => g.fillRect(box.x0, box.y0 + box.h * 0.18, box.w, box.h * 0.06), shade(col, -0.16), { depth: 0.4 });
    P.innerShade(C.ink, { alpha: 0.28, blurPx: 4 });
  };
  const waterLid = (col) => (P) => {
    P.fill(shade(col, -0.05)); P.felt(0.1);
    P.layer((g) => { g.beginPath(); g.arc(0, 0, 0.45, 0, 7); g.arc(0, 0, 0.32, 0, 7, true); g.fill(); }, shade(C.water, 0.04), { depth: 0.3 });
    P.layer((g) => { g.beginPath(); g.arc(0.05, 0.05, 0.2, 0, 7); g.fill(); }, C.water, { depth: 0.3 });
    P.draw((g) => { g.fillStyle = rgba(C.lip, 0.7); g.fillRect(-0.25, 0.12, 0.2, 0.04); g.fillRect(0.08, -0.18, 0.16, 0.04); });
  };

  // ---- helpers ------------------------------------------------------------------------------------------------------------
  const ngon = (r, n, a0 = 90) => Array.from({ length: n }, (_, k) => { const a = (a0 - (360 / n) * k) * Math.PI / 180; return [r * Math.cos(a), r * Math.sin(a)]; });
  const thick = (cl, hw) => {
    const L = [], R = [];
    cl.forEach((p, i) => { const a = cl[Math.max(0, i - 1)], b = cl[Math.min(cl.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], n = Math.hypot(dx, dy) || 1, nx = -dy / n, ny = dx / n; L.push([p[0] + nx * hw, p[1] + ny * hw]); R.push([p[0] - nx * hw, p[1] - ny * hw]); });
    return [...L, ...R.reverse()];
  };
  const onBack = (pts, paint, x, y, o = {}) => { const h = H.popup(pts, paint, { x, z: BACK_Z + 0.08 + (o.dz || 0), yaw: 0, level: true, order: o.order ?? 1.5, sway: o.sway || 0 }); h.group.position.y = y; return h; };
  const onRight = (pts, paint, z, y, o = {}) => { const h = H.popup(pts, paint, { x: RIGHT_X - 0.08 - (o.dx || 0), z, yaw: -Math.PI / 2, level: true, order: o.order ?? 1.5, sway: o.sway || 0 }); h.group.position.y = y; return h; };
  function block(x, z, w, d, h, wall, lid, { parent = null, order = 4, seed = 700, yaw = 0 } = {}) {
    const node = prismFold([[-w / 2, d / 2], [w / 2, d / 2], [w / 2, -d / 2], [-w / 2, -d / 2]], { h, roof: 'flat', center: true, paper: H.paper, seed, paints: { wall: [wall], roof: lid }, print: H.cardOpts(x, z, 1, parent) });
    node.rotation.y = yaw;
    return { h: H.popup(null, null, { node, height: h, x, z, parent, level: true, order }), deck: node.userData.top, node };
  }
  function drum(x, z, r, n, h, wall, lid, { parent = null, order = 4, seed = 720 } = {}) {
    const node = prismFold(ngon(r, n), { h, roof: 'flat', center: true, paper: H.paper, seed, paints: { wall: [wall], roof: lid }, print: H.cardOpts(x, z, 1, parent) });
    return { h: H.popup(null, null, { node, height: h, x, z, parent, level: true, order }), deck: node.userData.top, node };
  }
  const own = (piece, sd, parent, x, y, z, px = 64) => { const [pts, paint] = piece; const m = makeCard(pts, { paint, paper: H.paper, thickness: 0.1, edgeWidth: 0.04, pxPerUnit: px, seed: sd, back: 'mirror', folds: [] }); m.position.set(x, y, z); parent.add(m); return m; };
  const noShadow = (o) => o.traverse((m) => { m.castShadow = false; });

  // ---- the room (scene 3's bathroom, unchanged): two tiled walls cut by the frame's top edge (no ceiling) ---------------------
  H.popup([[-10.25, 0], [10.25, 0], [10.25, 18], [-10.25, 18]], tileWall, { x: -3.75, z: BACK_Z, yaw: 0, level: true, res: 0.6, order: 1 });
  H.popup([[-6, 0], [6, 0], [6, 18], [-6, 18]], tileWall, { x: RIGHT_X, z: -2.0, yaw: -Math.PI / 2, level: true, res: 0.6, order: 1 });

  // the louvred vent high on the back wall: this morning the low sun is behind it (warm panes, the shaft's source)
  const vent = onBack([[-0.8, 0], [0.8, 0], [0.8, 1.0], [-0.8, 1.0]], (P) => {
    P.fill(shade(C.creamD, 0.03)); P.felt(0.15);
    P.layer((g) => g.fillRect(-0.66, 0.12, 1.32, 0.76), C.moonPane, { depth: 0.6, lip: 0.3 });
    P.glow((g) => { g.fillStyle = 'rgba(255,236,200,0.3)'; g.fillRect(-0.66, 0.12, 1.32, 0.76); });
    P.layer((g) => { for (let k = 0; k < 4; k++) g.fillRect(-0.7, 0.15 + k * 0.19, 1.4, 0.1); }, shade(C.creamD, -0.12), { depth: 0.6, lip: 0.3 });
    P.innerShade(C.ink, { alpha: 0.26, blurPx: 5 });
  }, -1.3, 6.1);
  H.glowing(vent.group);

  // the water heater: a 10-sided drum lying on two brackets, cream with a teal band, a red pilot light and a dial
  const heaterWall = (P) => {
    const { box } = P;
    P.gradient(shade(C.lip, -0.07), shade(C.lip, 0.02), 0.2); P.felt(0.12);
    P.layer((g) => g.fillRect(box.x0, box.y0 + box.h * 0.6, box.w, box.h * 0.13), C.teal, { depth: 0.5, lip: 0.3 });
    P.layer((g) => { g.fillRect(box.x0, box.y0, box.w, box.h * 0.07); g.fillRect(box.x0, box.y1 - box.h * 0.07, box.w, box.h * 0.07); }, C.creamD, { depth: 0.5 });
    P.innerShade(C.ink, { alpha: 0.26, blurPx: 4 });
  };
  const heaterLid = (P) => { P.fill(shade(C.lip, -0.04)); P.felt(0.12); P.layer((g) => { g.beginPath(); g.arc(0, 0, 0.42, 0, 7); g.fill(); }, C.creamD, { depth: 0.4, lip: 0.3 }); P.draw((g) => { g.fillStyle = C.teal; g.beginPath(); g.arc(0, 0, 0.14, 0, 7); g.fill(); }); };
  const heaterNode = prismFold(ngon(0.72, 10), { h: 3.0, roof: 'flat', center: true, paper: H.paper, seed: 301, paints: { wall: [heaterWall], roof: heaterLid }, print: H.cardOpts(1.6, -7.2) });
  heaterNode.rotation.z = Math.PI / 2; heaterNode.position.set(1.5, 0.72, 0);
  const heaterG = new THREE.Group(); heaterG.add(heaterNode);
  own(P2.drawnPiece((g, ink) => {
    g.fillStyle = ink(C.creamD); D.rect(g, -0.42, 0, 0.84, 0.5, 0.12);
    g.fillStyle = ink(C.brick, 'print'); D.ell(g, -0.2, 0.25, 0.09, 0.09);
    g.fillStyle = ink(C.tealD, 'print'); D.ell(g, 0.16, 0.25, 0.13, 0.13);
    g.fillStyle = ink(C.lip, 'print'); D.rect(g, 0.15, 0.25, 0.02, 0.11);
  }, { w: 1.0, h: 0.6, name: 'heater badge' }), 302, heaterG, 0.55, 0.45, 0.74, 90);
  const heater = H.popup(null, null, { node: heaterG, height: 1.44, x: 1.6, z: BACK_Z + 0.8, level: true, order: 2 });
  heater.group.position.y = 5.25;
  const bracketPts = P2.fromDrawing((g) => { D.rect(g, -0.1, 0, 0.2, 0.55, 0.04); D.rect(g, -0.1, 0.42, 0.5, 0.13, 0.04); }, { w: 0.7, h: 0.6, name: 'bracket' });
  [0.55, 2.6].forEach((x) => onBack(bracketPts, steelPaint, x, 4.78));
  onBack(P2.fromDrawing((g) => { D.rect(g, -0.26, 0, 0.14, 2.7, 0.05); D.rect(g, 0.12, 0, 0.14, 2.7, 0.05); D.rect(g, -0.26, 0, 0.52, 0.14, 0.05); }, { w: 0.7, h: 2.8, name: 'pipes' }), (P) => {
    steelPaint(P); P.layer((g) => g.fillRect(-0.28, 1.6, 0.18, 0.16), C.brick, { depth: 0.5 }); P.layer((g) => g.fillRect(0.1, 1.6, 0.18, 0.16), C.teal, { depth: 0.5 });
  }, 0.85, 2.45, { dz: 0.02 });

  // the shower (off this morning): riser and mixer on the wall, an arm out, a round head that still drips
  const riser = P2.drawnPiece((g, ink) => {
    g.fillStyle = ink(C.steel); D.rect(g, -0.07, 0.55, 0.14, 2.75); D.ell(g, 0, 3.28, 0.14, 0.12);
    g.fillStyle = ink(shade(C.steel, -0.08)); D.rect(g, -0.6, 0.55, 1.2, 0.5, 0.18); D.rect(g, -0.09, 0.15, 0.18, 0.5, 0.05);
    g.fillStyle = ink(C.brick); D.ell(g, -0.55, 0.8, 0.17, 0.17);
    g.fillStyle = ink(C.teal); D.ell(g, 0.55, 0.8, 0.17, 0.17);
    g.fillStyle = ink(C.lip, 'print'); D.rect(g, -0.45, 0.88, 0.9, 0.06); D.ell(g, -0.55, 0.8, 0.06, 0.06); D.ell(g, 0.55, 0.8, 0.06, 0.06);
    g.fillStyle = ink(C.steelD, 'print'); for (let y = 1.3; y < 3.2; y += 0.35) D.rect(g, -0.07, y, 0.14, 0.05);
  }, { w: 1.5, h: 3.45, name: 'shower riser' });
  onBack(riser[0], riser[1], SHOWER.x, 1.55, { dz: 0.02, order: 1.6 });
  const showerG = new THREE.Group(); showerG.position.set(SHOWER.x, 4.72, BACK_Z + 0.1); H.scene.add(showerG);
  const armNode = prismFold([[-0.08, 0.88], [0.08, 0.88], [0.08, -0.88], [-0.08, -0.88]], { h: 0.16, roof: 'flat', center: true, paper: H.paper, seed: 311, paints: { wall: [steelPaint], roof: steelLid }, print: H.cardOpts(SHOWER.x, -7.0) });
  armNode.position.set(0, 0, 0.88); showerG.add(armNode);
  const headNode = prismFold(ngon(0.36, 10), { h: 0.2, roof: 'flat', center: true, paper: H.paper, seed: 312, paints: { wall: [steelPaint], roof: steelLid }, print: H.cardOpts(SHOWER.x, -6.2) });
  headNode.position.set(0, -0.2, 1.72); showerG.add(headNode);
  const HEAD_Y = 4.5, HEAD_Z = BACK_Z + 0.1 + 1.72;

  // ---- the three-tier steel shelf (scene 6's: wide and low, the top ledge at Anh's shoulder), the bottle stands at its right end ---------------------------
  const SH = { x: -1.8, z: BACK_Z + 0.36, w: 2.6 };
  const LEDGE_Y = [0.95, 1.75, 2.5], TOP_Y = LEDGE_Y[2] + 0.1;
  onBack(P2.fromDrawing((g) => { D.rect(g, -1.35, 0, 0.14, 2.3, 0.05); D.rect(g, 1.21, 0, 0.14, 2.3, 0.05); D.rect(g, -1.35, 2.16, 2.7, 0.14, 0.05); D.ell(g, 0, 2.3, 0.2, 0.13); }, { w: 2.9, h: 2.5, name: 'shelf frame' }), steelPaint, SH.x, 0.65, { order: 1.6 });
  const ledges = LEDGE_Y.map((y, i) => { const b = block(SH.x, SH.z, SH.w, 0.55, 0.1, steelPaint, steelLid, { order: 2 + i * 0.1, seed: 330 + i }); b.h.group.position.y = y; return b; });
  const top = ledges[2];
  // the clutter on the lower ledges: a loofah, a folded washcloth (middle); a razor, the toothpaste, the dry cracked soap (bottom)
  H.popup(...P2.drawnPiece((g, ink) => { g.fillStyle = ink(C.mint); for (const [x, y] of [[-0.2, 0.25], [0.15, 0.22], [0, 0.42], [-0.25, 0.5], [0.22, 0.5]]) D.ell(g, x, y, 0.2, 0.18); g.fillStyle = ink(C.tealD, 'print'); for (let k = 0; k < 7; k++) D.ell(g, -0.25 + k * 0.08, 0.3 + (k % 2) * 0.12, 0.035, 0.035); g.fillStyle = ink(C.lip, 'print'); D.rect(g, -0.02, 0.6, 0.04, 0.2); }, { w: 0.9, h: 0.85, name: 'loofah' }), { parent: ledges[1].deck, x: -0.75, z: 0, yaw: 0, order: 3.2, scale: 0.7 });
  H.popup(...P2.drawnPiece((g, ink) => { g.fillStyle = ink(C.brick); D.rect(g, -0.4, 0, 0.8, 0.32, 0.06); g.fillStyle = ink(shade(C.brick, 0.15)); D.rect(g, -0.4, 0.3, 0.8, 0.12, 0.05); g.fillStyle = ink(C.lip, 'print'); for (let x = -0.32; x < 0.4; x += 0.16) D.rect(g, x, 0.05, 0.05, 0.22); }, { w: 0.95, h: 0.5, name: 'washcloth' }), { parent: ledges[1].deck, x: 0.2, z: 0, yaw: 0.05, order: 3.2 });
  H.popup(...P2.drawnPiece((g, ink) => { g.fillStyle = ink(C.lip); D.rect(g, -0.08, 0, 0.16, 0.55, 0.05); g.fillStyle = ink(C.teal); D.rect(g, -0.2, 0.5, 0.4, 0.14, 0.04); g.fillStyle = ink(C.tealD, 'print'); D.rect(g, -0.06, 0.1, 0.12, 0.08); }, { w: 0.5, h: 0.7, name: 'razor' }), { parent: ledges[0].deck, x: -0.9, z: 0, yaw: -0.05, order: 3.1, scale: 0.85 });
  H.popup(...P2.drawnPiece((g, ink) => { g.fillStyle = ink(C.lip); D.poly(g, [[-0.1, 0], [0.1, 0], [0.16, 0.6], [-0.16, 0.6]]); g.fillStyle = ink(C.brick); D.rect(g, -0.07, 0.58, 0.14, 0.12, 0.03); g.fillStyle = ink(C.teal, 'print'); D.rect(g, -0.12, 0.2, 0.24, 0.16); }, { w: 0.45, h: 0.75, name: 'toothpaste' }), { parent: ledges[0].deck, x: -0.35, z: 0, yaw: 0.1, order: 3.1, scale: 0.85 });
  // the towel rail with the hand towel (it stirs in the draught from the vent)
  onBack(P2.fromDrawing((g) => { D.rect(g, -0.85, 0.08, 1.7, 0.12, 0.05); D.ell(g, -0.85, 0.14, 0.1, 0.12); D.ell(g, 0.85, 0.14, 0.1, 0.12); }, { w: 2.0, h: 0.3, name: 'towel rail' }), steelPaint, 2.4, 3.65, { dz: 0.03 });
  const handTowel = P2.drawnPiece((g, ink) => {
    g.fillStyle = ink(C.teal); D.rect(g, -0.55, 0, 1.1, 1.45, 0.08);
    g.fillStyle = ink(shade(C.teal, 0.1)); D.rect(g, -0.55, 1.15, 1.1, 0.32, 0.06);
    g.fillStyle = ink(C.lip, 'print'); D.rect(g, -0.55, 0.18, 1.1, 0.1); D.rect(g, -0.55, 0.36, 1.1, 0.05);
    g.fillStyle = ink(C.tealD, 'print'); for (let x = -0.5; x < 0.55; x += 0.12) D.rect(g, x, 0.02, 0.04, 0.12);
  }, { w: 1.25, h: 1.55, name: 'hand towel' });
  const towel = onBack(handTowel[0], handTowel[1], 2.35, 2.32, { dz: 0.08, sway: 0.25 });

  // ---- the right wall: the wooden door with the (unlit) bulb over it, the mirror over the pedestal sink, the hook --------------
  const DOOR_Z = -6.4;
  onRight([[-0.95, 0], [0.95, 0], [0.95, 3.8], [-0.95, 3.8]], (P) => {
    P.gradient(shade(C.wood, -0.06), shade(C.woodL, 0.02), 0.15); P.felt(0.18);
    P.layer((g) => { g.fillRect(-0.72, 0.3, 1.44, 1.45); g.fillRect(-0.72, 2.0, 1.44, 1.5); }, C.woodL, { depth: 0.6, lip: 0.4 });
    P.layer((g) => { g.fillRect(-0.5, 2.25, 1.0, 1.0); }, '#A9B8C2', { depth: 0.5, lip: 0.3 });
    P.layer((g) => { for (let k = 0; k < 3; k++) g.fillRect(-0.5, 2.4 + k * 0.32, 1.0, 0.1); }, C.wood, { depth: 0.5 });
    P.layer((g) => { g.beginPath(); g.arc(0.68, 1.85, 0.09, 0, 7); g.fill(); g.fillRect(0.55, 1.8, 0.16, 0.08); }, C.mustard, { depth: 0.7 });
    P.marks('tick', { color: shade(C.wood, -0.3), alpha: 0.28, size: 0.05, angle: 0.05 });
    P.innerShade(C.ink, { alpha: 0.3, blurPx: 6 });
  }, DOOR_Z, 0, { order: 1.4 });
  onRight([[-0.32, 0], [0.32, 0], [0.32, 0.36], [-0.32, 0.36]], steelPaint, DOOR_Z, 4.32, { dx: 0.02 });
  const [bulbPts, bulbPaint] = P2.drawnPiece((g, ink) => {
    g.fillStyle = ink(C.creamD); D.rect(g, -0.06, 0.62, 0.12, 0.25);
    g.fillStyle = ink(shade(C.creamD, -0.15)); D.rect(g, -0.15, 0.48, 0.3, 0.2, 0.05);
    g.fillStyle = ink('#EBDDBE'); D.ell(g, 0, 0.27, 0.22, 0.26);                                       // off: a pale glass, no glow
    g.fillStyle = ink('#A88A5A', 'print'); D.rect(g, -0.05, 0.2, 0.1, 0.18, 0.03);
    g.fillStyle = ink(C.lip, 'print'); D.ell(g, -0.08, 0.34, 0.05, 0.08);
  }, { w: 0.6, h: 0.95, name: 'bulb' });
  const bulb = H.popup(bulbPts, bulbPaint, { x: RIGHT_X - 0.35, z: DOOR_Z, cross: true, order: 1.7 });
  bulb.group.position.y = 3.6;
  onRight([[-0.7, 0], [0.7, 0], [0.7, 1.55], [-0.7, 1.55]], (P) => {
    P.fill(C.teal); P.felt(0.15);
    P.layer((g) => g.fillRect(-0.56, 0.14, 1.12, 1.27), '#B4C2C6', { depth: 0.6, lip: 0.35 });
    P.layer((g) => { g.beginPath(); g.moveTo(-0.5, 0.6); g.lineTo(-0.1, 1.35); g.lineTo(0.05, 1.35); g.lineTo(-0.35, 0.6); g.fill(); }, '#CBD5D6', { depth: 0.3 });
    P.layer((g) => { for (const x of [-0.6, 0.6]) { g.beginPath(); g.arc(x, 0.78, 0.07, 0, 7); g.fill(); } }, C.mustard, { depth: 0.6 });
    P.innerShade(C.ink, { alpha: 0.26, blurPx: 5 });
  }, -3.3, 2.85);
  const sinkWall = (P) => { const { box } = P; P.gradient(shade(C.lip, -0.08), shade(C.lip, 0.02), 0.2); P.felt(0.12); P.layer((g) => g.fillRect(box.x0, box.y1 - 0.32, box.w, 0.14), C.teal, { depth: 0.5, lip: 0.3 }); P.layer((g) => g.fillRect(box.x0 + box.w * 0.3, box.y0, box.w * 0.4, box.h * 0.7), shade(C.lip, -0.12), { depth: 0.5 }); P.innerShade(C.ink, { alpha: 0.26, blurPx: 4 }); };
  const sinkLid = (P) => { P.fill(shade(C.lip, -0.03)); P.felt(0.12); P.layer((g) => { g.beginPath(); g.ellipse(0, 0, 0.45, 0.5, 0, 0, 7); g.fill(); }, '#C9D3D2', { depth: 0.5, lip: 0.3 }); P.draw((g) => { g.fillStyle = C.steelD; g.beginPath(); g.arc(0, 0.1, 0.07, 0, 7); g.fill(); }); };
  const sink = block(RIGHT_X - 0.72, -3.3, 1.25, 1.35, 1.75, sinkWall, sinkLid, { order: 3, seed: 351 });
  const [cupPts, cupPaint] = P2.drawnPiece((g, ink) => {
    g.fillStyle = ink(C.mustard); D.rect(g, 0.06, 0.4, 0.1, 0.52, 0.04);
    g.fillStyle = ink(C.lip); D.rect(g, 0.03, 0.84, 0.16, 0.14, 0.04);
    g.fillStyle = ink(C.brick); D.poly(g, [[-0.2, 0], [0.2, 0], [0.24, 0.5], [-0.24, 0.5]]);
    g.fillStyle = ink(C.lip, 'print'); D.rect(g, -0.22, 0.34, 0.44, 0.06);
  }, { w: 0.6, h: 1.15, name: 'toothbrush cup' });                                                 // one brush is in his hand
  H.popup(cupPts, cupPaint, { parent: sink.deck, x: 0.25, z: -0.35, cross: true, order: 4 });
  onRight(P2.fromDrawing((g) => { D.rect(g, -0.15, 0, 0.3, 0.32, 0.06); D.rect(g, -0.05, 0.1, 0.1, 0.42, 0.04); }, { w: 0.4, h: 0.6, name: 'hook' }), steelPaint, -4.8, 3.6, { dx: 0.02 });
  const [underPts, underPaint] = P2.drawnPiece((g, ink) => {
    g.fillStyle = ink(C.grey); D.poly(g, [[-0.6, 0.85], [0.6, 0.85], [0.55, 0.35], [0.15, 0], [-0.15, 0], [-0.55, 0.35]]);
    g.fillStyle = ink(shade(C.grey, -0.15), 'print'); D.rect(g, -0.6, 0.7, 1.2, 0.15); for (const s of [-1, 1]) D.poly(g, [[s * 0.55, 0.35], [s * 0.15, 0.02], [s * 0.2, 0.0], [s * 0.6, 0.32]]);
    g.fillStyle = ink(C.lip, 'print'); D.rect(g, -0.6, 0.76, 1.2, 0.03);
  }, { w: 1.3, h: 0.95, name: 'cotton underwear' });
  onRight(underPts, underPaint, -4.8, 2.75, { dx: 0.06 });

  // ---- the floor: the bucket with the dipper (S2's near piece low in the frame), the low stool with the upturned basin, the
  // woven laundry basket, spare slippers, the floor wiper -------------------------------------------
  const bucket = drum(3.2, -3.0, 0.62, 10, 1.15, plasticWall(C.teal, C.lip), waterLid(C.teal), { order: 7, seed: 401 });
  H.popup(P2.fromDrawing((g) => { const cl = []; for (let i = 0; i <= 14; i++) { const a = Math.PI * i / 14; cl.push([Math.cos(a) * 0.62, Math.sin(a) * 0.42]); } D.poly(g, thick(cl, 0.05)); }, { w: 1.45, h: 0.55, name: 'bucket handle' }), (P) => { P.fill(C.tealD); P.felt(0.1); P.innerShade(C.ink, { alpha: 0.2, blurPx: 3 }); }, { parent: bucket.deck, x: 0, z: 0, yaw: 0.2, order: 7.1 });
  const [dipPts, dipPaint] = P2.drawnPiece((g, ink) => {
    g.fillStyle = ink(C.brick); D.ell(g, -0.25, 0.22, 0.34, 0.22); D.rect(g, -0.05, 0.22, 0.95, 0.13, 0.05);
    g.fillStyle = ink(shade(C.brick, -0.18), 'print'); D.ell(g, -0.25, 0.28, 0.24, 0.1);
    g.fillStyle = ink(C.lip, 'print'); D.rect(g, 0.6, 0.25, 0.2, 0.06);
  }, { w: 1.4, h: 0.5, name: 'dipper' });
  H.popup(dipPts, dipPaint, { parent: bucket.deck, x: 0.12, z: 0.18, yaw: 0.45, order: 7.2 });
  const stoolWall = (P) => {
    const { box } = P;
    P.gradient(shade(C.brick, -0.06), shade(C.brick, 0.06), 0.2); P.felt(0.12);
    P.layer((g) => { g.beginPath(); g.moveTo(box.x0 + 0.22, box.y0); g.lineTo(box.x0 + 0.3, box.y0 + box.h * 0.62); g.quadraticCurveTo((box.x0 + box.x1) / 2, box.y0 + box.h * 0.85, box.x1 - 0.3, box.y0 + box.h * 0.62); g.lineTo(box.x1 - 0.22, box.y0); g.fill(); }, '#6E4A3A', { depth: 0.5 });
    P.layer((g) => g.fillRect(box.x0, box.y1 - 0.14, box.w, 0.1), shade(C.brick, 0.14), { depth: 0.5, lip: 0.3 });
    P.innerShade(C.ink, { alpha: 0.26, blurPx: 4 });
  };
  const stoolLid = (P) => { P.fill(shade(C.brick, 0.05)); P.felt(0.12); P.layer((g) => { for (let x = -0.45; x <= 0.46; x += 0.3) for (let y = -0.45; y <= 0.46; y += 0.3) { g.beginPath(); g.arc(x, y, 0.06, 0, 7); g.fill(); } }, shade(C.brick, -0.2), { depth: 0.4 }); };
  const stool = block(STOOL.x, STOOL.z, 1.25, 1.25, 1.1, stoolWall, stoolLid, { order: 6, seed: 410, yaw: 0.2 });
  // the basin turned upside down on the stool, and on it the forgotten bar of soap (Cục xà bông): dry, cracked, left behind
  const basinBottom = (P) => { P.fill(shade(C.mint, -0.04)); P.felt(0.12); P.layer((g) => { g.beginPath(); g.arc(0, 0, 0.6, 0, 7); g.arc(0, 0, 0.48, 0, 7, true); g.fill(); }, shade(C.mint, -0.16), { depth: 0.4 }); P.marks('dot', { color: C.tealD, alpha: 0.3, size: 0.04, density: 0.1 }); };
  const basin = drum(0, 0, 0.78, 12, 0.42, plasticWall(C.mint, C.teal), basinBottom, { parent: stool.deck, order: 6.1, seed: 411 });
  H.popup(...P2.drawnPiece((g, ink) => {
    g.fillStyle = ink(shade(C.soap, -0.08)); D.rect(g, -0.4, 0, 0.8, 0.42, 0.16);
    g.fillStyle = ink(shade(C.soap, 0.06), 'print'); D.rect(g, -0.3, 0.24, 0.55, 0.1, 0.05);
    g.fillStyle = ink('#8A5A3C', 'print'); D.poly(g, [[-0.25, 0.05], [-0.1, 0.2], [-0.16, 0.24], [0.02, 0.38], [-0.02, 0.4], [-0.2, 0.26], [-0.14, 0.22], [-0.3, 0.08]]); D.poly(g, [[0.2, 0.06], [0.3, 0.25], [0.26, 0.27], [0.16, 0.08]]);
    g.fillStyle = ink('#B9A46A', 'print'); D.rect(g, -0.36, 0.0, 0.72, 0.05, 0.02);
  }, { w: 0.9, h: 0.5, name: 'dry soap' }), { parent: ledges[0].deck, x: 0.95, z: 0.05, yaw: 0, order: 3.1 });   // forgotten in the shelf's corner
  H.popup(...P2.drawnPiece((g, ink) => { g.fillStyle = ink(C.mustard); D.rect(g, -0.5, 0, 1.0, 0.24, 0.1); g.fillStyle = ink(C.tealD); for (let x = -0.42; x < 0.45; x += 0.14) D.rect(g, x, 0.2, 0.08, 0.2, 0.03); g.fillStyle = ink(C.lip, 'print'); D.rect(g, -0.4, 0.08, 0.8, 0.05); }, { w: 1.1, h: 0.5, name: 'scrub brush' }), { x: -1.4, z: -3.7, yaw: -0.75, order: 6.2 });
  const basketWall = (P) => { const { box } = P; P.gradient(shade(C.mustard, -0.12), shade(C.mustard, 0.02), 0.2); P.felt(0.18); P.layer((g) => { for (let y = box.y0 + 0.1; y < box.y1; y += 0.2) for (let x = box.x0 + ((Math.round(y * 5) % 2) ? 0.1 : 0); x < box.x1; x += 0.24) g.fillRect(x, y, 0.13, 0.09); }, shade(C.mustard, -0.25), { depth: 0.4 }); P.layer((g) => g.fillRect(box.x0, box.y1 - 0.14, box.w, 0.1), C.lip, { depth: 0.5, lip: 0.3 }); P.innerShade(C.ink, { alpha: 0.28, blurPx: 4 }); };
  const basketLid = (P) => { P.fill(C.mustard); P.felt(0.18); P.layer((g) => { g.beginPath(); g.ellipse(-0.15, 0.05, 0.38, 0.26, 0.4, 0, 7); g.fill(); }, C.grey, { depth: 0.6, lip: 0.3 }); P.layer((g) => { g.beginPath(); g.ellipse(0.2, -0.12, 0.3, 0.2, -0.3, 0, 7); g.fill(); }, C.brick, { depth: 0.6, lip: 0.3 }); };
  const basket = drum(-3.1, -6.9, 0.72, 10, 1.15, basketWall, basketLid, { order: 3, seed: 420 });
  H.popup(...P2.drawnPiece((g, ink) => { g.fillStyle = ink('#8D8B88'); D.poly(g, [[-0.6, 0], [0.5, 0], [0.7, 0.35], [0.2, 0.55], [-0.3, 0.5], [-0.7, 0.3]]); g.fillStyle = ink(C.ink, 'print'); D.rect(g, -0.5, 0.36, 0.7, 0.05); g.fillStyle = ink('#2F4A78'); D.poly(g, [[0.1, 0.05], [0.6, 0.1], [0.55, 0.4], [0.2, 0.3]]); }, { w: 1.5, h: 0.65, name: 'clothes heap' }), { parent: basket.deck, x: 0, z: 0, yaw: 0, order: 3.1 });
  const [slipPts, slipPaint] = P2.drawnPiece((g, ink) => {
    g.fillStyle = ink(C.brick); D.ell(g, -0.36, 0.3, 0.42, 0.3, 0.1); D.ell(g, 0.36, 0.31, 0.42, 0.3, -0.12);
    g.fillStyle = ink(shade(C.brick, -0.2), 'print'); for (const cx of [-0.36, 0.36]) D.rect(g, cx - 0.3, 0.42, 0.6, 0.1, 0.04);
    g.fillStyle = ink(C.lip, 'print'); for (const cx of [-0.36, 0.36]) D.ell(g, cx, 0.22, 0.12, 0.06);
  }, { w: 1.7, h: 0.66, name: 'spare slippers' });
  H.popup(slipPts, slipPaint, { x: 2.7, z: -2.3, yaw: 0.25, order: 8 });
  H.popup(...P2.drawnPiece((g, ink) => { g.fillStyle = ink(C.creamD); D.rect(g, -0.07, 0.3, 0.14, 2.6, 0.05); g.fillStyle = ink(C.tealD); D.rect(g, -0.45, 0, 0.9, 0.36, 0.08); g.fillStyle = ink(C.ink, 'print'); D.rect(g, -0.45, 0, 0.9, 0.08); g.fillStyle = ink(C.brick, 'print'); D.rect(g, -0.07, 2.6, 0.14, 0.3); }, { w: 1.0, h: 3.0, name: 'floor wiper' }), { x: 4.6, z: -7.5, yaw: -1.0, order: 2 });

  // the shower water (S2): one vellum card of five chunky wavy strands hung from the head (scene 3's)
  const streamPts = P2.fromDrawing((g) => {
    D.rect(g, -0.42, 3.95, 0.84, 0.2, 0.08);
    for (let i = 0; i < 5; i++) {
      const cl = []; for (let j = 0; j <= 12; j++) { const u = j / 12, y = 4.05 - u * 3.9; cl.push([(-0.32 + 0.16 * i) * (1 - u) + (-1.0 + 0.5 * i) * u + 0.06 * Math.sin(j * 1.3 + i), y]); }
      D.poly(g, thick(cl, 0.06)); D.ell(g, cl[12][0], cl[12][1], 0.09, 0.12);
    }
  }, { w: 2.4, h: 4.25, name: 'shower stream' });
  const streamPaint = (P) => {
    const { box } = P;
    P.gradient(shade(C.water, 0.08), shade(C.vellum, 0.06), 0.3); P.felt(0.06);
    P.layer((g) => { for (let x = box.x0; x < box.x1; x += 0.16) g.fillRect(x, box.y0, 0.05, box.h); }, shade(C.water, -0.08), { depth: 0.3 });
    P.draw((g) => { g.fillStyle = rgba(C.lip, 0.65); for (let y = box.y0 + 0.3; y < box.y1; y += 0.55) g.fillRect(box.x0, y, box.w, 0.05); });
    P.innerShade(C.navy, { alpha: 0.12, blurPx: 4 });
  };
  const streamG = new THREE.Group(); streamG.position.set(SHOWER.x, HEAD_Y - 0.02, HEAD_Z - 0.12); H.scene.add(streamG);
  const streamCard = makeCard(streamPts, { paint: streamPaint, paper: H.paper, thickness: 0.04, edgeWidth: 0.04, pxPerUnit: 64, seed: 313, back: 'mirror', folds: [] });
  streamCard.position.y = -4.2; streamG.add(streamCard);

  return {
    C, BACK_Z, RIGHT_X, SHOWER, STOOL, DRAIN, SUN, BAND, DOOR_Z, HEAD_Y, HEAD_Z, SH, LEDGE_Y, TOP_Y,
    ledges, top, towel, vent, heater, bulb, sink, bucket, stool, basin, basket, showerG, streamG, streamCard, streamPaint,
    tools: { ngon, thick, own, block, drum, onBack, onRight, noShadow },
    painters: { tileWall, steelPaint, steelLid, plasticWall, waterLid },
  };
}

/** The inks of this room's film (also the cast's marks). Override any with `opts.palette`. */
export const BEDROOM = {
  cream: '#E6DFD2', creamD: '#C9BFAE', tealD: '#2F6466', teal: '#4F8F8C', mint: '#8CC0B6', brick: '#B9573A', mustard: '#D9A640',
  ink: '#2B2329', wood: '#7A4A2E', woodL: '#9A6A48', bamboo: '#D8C08A', lip: '#F3EBDC', skin: '#D9A07A', blush: '#C9785E',
  tee: '#9C9A96', teeD: '#5E5C5A', jeans: '#2B3F66', mortar: '#E7DAC4', tileA: '#C98E72', tileB: '#B9785E', tileC: '#D9A589', leaf: '#46704F', leafEdge: '#CFC27A',
  gap: '#2f3866', gapL: '#3d4a7a', scent: '#9EC7DC', gfSkin: '#ECC3A0', gfHair: '#3A2A2A', gown: '#EAB3BD', clip: '#E48CA0', glass: '#C9D6D8', mouth: '#8a3a22',
};

/**
 * The bedroom at night: printed terracotta floor with the striped door mat and the lamp's warm pool, the back wall with its
 * hoa-mai band, the barred "thọ" window and curtains, the wardrobe, the bed (bamboo mat, pillows, caro blanket, headboard),
 * the bedside cabinet, books, basket and slippers. Returns the bed's `deck` (parent things to it), BED / CAB (their plan) and the
 * painters. The people, the lamp's life (moth, gecko, fan) and the camera are the scene's. Back wall z = -9.2.
 */
export function bedroom(H, opts = {}) {
  const C = { ...BEDROOM, ...(opts.palette || {}) };
  // ---- the printed floor: hand-cut terracotta tiles with cream mortar, the striped door mat, the lamp's warm pool ---------
  const BED = { x: 0, z: -4.5, w: 6.0, d: 4.6, h: 1.1 };
  const CAB = { x: 3.8, z: -6.0, hw: 0.7, hd: 0.7, h: 1.6 };
  H.printGround(({ g, ppu, X, Z, rnd, washes, torn, drifts }) => {
    const B = H.bounds, T = 0.68, tones = [C.tileA, C.tileB, C.tileC];
    g.fillStyle = C.mortar; g.fillRect(X(B.x0), Z(B.z0), (B.x1 - B.x0) * ppu, (B.z1 - B.z0) * ppu);
    for (let z = B.z0; z < B.z1; z += T) for (let x = B.x0; x < B.x1; x += T) {
      const j = () => (rnd() - 0.5) * 0.04, gap = 0.048;
      g.fillStyle = shade(tones[Math.floor(rnd() * 3)], (rnd() - 0.5) * 0.04);
      g.beginPath(); g.moveTo(X(x + gap + j()), Z(z + gap + j())); g.lineTo(X(x + T - gap + j()), Z(z + gap + j()));
      g.lineTo(X(x + T - gap + j()), Z(z + T - gap + j())); g.lineTo(X(x + gap + j()), Z(z + T - gap + j())); g.closePath(); g.fill();
    }
    washes([C.tileA, C.tileB, '#a86a52', C.creamD], { scales: [[60, 180, 460, 0.06], [200, 50, 150, 0.04], [700, 10, 34, 0.025]] });
    torn([[-2.2, -1.1], [2.3, -1.2], [2.2, 0.9], [-2.3, 1.0]], '#efe5d2');                                           // the door mat
    g.fillStyle = rgba(C.teal, 0.7); for (let k = 0; k < 5; k++) g.fillRect(X(-2.0), Z(-0.85 + k * 0.4), 4.2 * ppu, 0.16 * ppu);
    g.fillStyle = rgba(C.brick, 0.6); g.fillRect(X(-2.0), Z(-0.05), 4.2 * ppu, 0.08 * ppu);
    const pool = g.createRadialGradient(X(CAB.x - 1), Z(CAB.z + 1.5), 0, X(CAB.x - 1), Z(CAB.z + 1.5), 5.5 * ppu);   // the leading light, bed head to mat
    pool.addColorStop(0, rgba(C.mustard, 0.28)); pool.addColorStop(1, rgba(C.mustard, 0));
    g.fillStyle = pool; g.fillRect(X(CAB.x - 7), Z(CAB.z - 4.5), 12 * ppu, 12 * ppu);
    drifts((px, py) => { g.fillStyle = rgba(rnd() < 0.6 ? '#8a5a44' : C.lip, 0.3 + rnd() * 0.25); g.beginPath(); g.ellipse(px, py, 0.9 + rnd() * 1.1, 0.6 + rnd() * 0.8, rnd() * 3, 0, 7); g.fill(); }, { n: 2200 });
  });

  // ---- painters (shape units, y up; every print: 3-5 inks, 3+ value steps, one ornament, a contrasting accent) ---------
  const wallPaint = (P) => {
    const { box } = P;
    P.gradient(shade(C.cream, -0.05), shade(C.cream, 0.05), 0.15); P.felt(0.2);
    P.marks('dab', { color: shade(C.cream, -0.18), alpha: 0.22, size: 0.05, units: true, density: 0.12 });
    P.layer((g) => g.fillRect(box.x0 - 0.2, 0, box.w + 0.4, 0.6), C.brick, { depth: 0.6, lip: 0.4 });
    P.layer((g) => g.fillRect(box.x0 - 0.2, 3.2, box.w + 0.4, 1.3), '#D3BB9C', { depth: 0.5, lip: 0.4 });
    P.layer((g) => { for (let x = box.x0 + 0.6; x < box.x1; x += 1.3) for (let k = 0; k < 5; k++) { const a = k * 1.2566 + 0.3; g.beginPath(); g.ellipse(x + Math.cos(a) * 0.22, 3.85 + Math.sin(a) * 0.22, 0.17, 0.11, a, 0, 7); g.fill(); } }, '#8A5A3C', { depth: 0.5 });
    P.draw((g) => { g.fillStyle = C.mustard; for (let x = box.x0 + 0.6; x < box.x1; x += 1.3) { g.beginPath(); g.arc(x, 3.85, 0.08, 0, 7); g.fill(); } });
    P.innerShade(C.ink, { alpha: 0.22, blurPx: 10 });
  };
  const windowPaint = (P) => {
    P.gradient(shade(C.wood, -0.04), shade(C.wood, 0.1), 0.2); P.felt(0.2);
    P.layer((g) => g.fillRect(-1.35, 0.3, 2.7, 3.0), '#8EA6CC', { depth: 0.7, lip: 0.4 });
    P.glow((g) => { g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(-1.35, 0.3, 2.7, 3.0); });
    P.layer((g) => { for (const x of [-0.9, -0.3, 0.3, 0.9]) g.fillRect(x - 0.07, 0.3, 0.14, 3.0); g.fillRect(-1.35, 1.75, 2.7, 0.12); }, '#3A3340', { depth: 0.6 });
    P.layer((g) => { g.beginPath(); g.arc(0, 1.81, 0.55, 0, 7); g.arc(0, 1.81, 0.36, 0, 7, true); g.fill(); g.fillRect(-0.06, 1.3, 0.12, 1.0); }, '#3A3340', { depth: 0.7 });   // the "thọ" roundel
    P.layer((g) => g.fillRect(-1.6, 0, 3.2, 0.3), C.woodL, { depth: 0.6, lip: 0.4 });
    P.innerShade(C.ink, { alpha: 0.28, blurPx: 6 });
  };
  const bedWall = (P) => {
    const { box } = P;
    P.gradient(shade(C.wood, -0.06), shade(C.wood, 0.08), 0.1); P.felt(0.2);
    P.layer((g) => g.fillRect(box.x0 + 0.25, box.y0 + 0.15, box.w - 0.5, box.h * 0.42), C.gap, { depth: 0.5 });   // the gap under the bed: navy, never black
    P.layer((g) => { const y = box.y0 + 0.17; g.fillRect(box.x0 + box.w * 0.2, y, box.w * 0.16, box.h * 0.22); g.beginPath(); g.ellipse(box.x0 + box.w * 0.64, y + 0.07, box.w * 0.07, 0.07, 0, 0, 7); g.fill(); }, C.gapL, { depth: 0.4 });
    P.layer((g) => g.fillRect(box.x0, box.y1 - box.h * 0.38, box.w, box.h * 0.2), C.woodL, { depth: 0.6, lip: 0.4 });
    P.marks('tick', { color: shade(C.wood, -0.3), alpha: 0.3, size: 0.06, angle: 0.05 });
    P.innerShade(C.ink, { alpha: 0.3, blurPx: 6 });
  };
  const matLid = (P) => {                                                                                                     // chiếu trúc
    const { box } = P;
    P.fill(C.bamboo); P.felt(0.15);
    P.draw((g) => { const tones = [shade(C.bamboo, 0.06), shade(C.bamboo, -0.08), shade(C.bamboo, -0.16)]; let i = 0; for (let y = box.y0; y < box.y1; y += 0.14, i++) { g.fillStyle = tones[i % 3]; g.fillRect(box.x0, y, box.w, 0.1); } });
    P.layer((g) => { g.beginPath(); g.rect(box.x0 + 0.15, box.y0 + 0.15, box.w - 0.3, box.h - 0.3); g.rect(box.x0 + 0.42, box.y0 + 0.42, box.w - 0.84, box.h - 0.84); g.fill('evenodd'); }, C.brick, { depth: 0.5, lip: 0.35 });
    P.marks('dot', { color: C.mustard, alpha: 0.5, size: 0.04, density: 0.08 });
  };
  const pillowPaint = (P) => {
    P.gradient(shade(C.mint, -0.05), shade(C.mint, 0.1), 0.3); P.felt(0.15);
    P.layer((g) => { for (let x = -0.85; x <= 0.85; x += 0.24) { g.beginPath(); g.arc(x, 0.72, 0.11, 0, 7); g.fill(); } g.fillRect(-0.9, 0.62, 1.8, 0.1); }, C.lip, { depth: 0.5 });
    P.marks('dot', { color: C.tealD, alpha: 0.45, size: 0.07, density: 0.2 });
    P.innerShade(C.ink, { alpha: 0.25, blurPx: 5 });
  };
  const blanketPaint = (base, k = 1) => (P) => {
    const { box } = P;
    P.gradient(shade(base, -0.06), shade(base, 0.08), 0.2); P.felt(0.15);
    P.layer((g) => { for (let x = box.x0 + 0.2 * k; x < box.x1; x += 0.7 * k) g.fillRect(x, box.y0, 0.22 * k, box.h); for (let y = box.y0 + 0.15 * k; y < box.y1; y += 0.45 * k) g.fillRect(box.x0, y, box.w, 0.14 * k); }, C.teal, { depth: 0.4 });
    P.layer((g) => g.fillRect(box.x0, box.y1 - 0.2 * k, box.w, 0.12 * k), C.lip, { depth: 0.5, lip: 0.3 });
    P.innerShade(C.ink, { alpha: 0.26, blurPx: 6 });
  };
  const cabWall = (P) => {
    const { box } = P;
    P.gradient(shade(C.wood, -0.05), shade(C.wood, 0.1), 0.2); P.felt(0.2);
    P.layer((g) => { const h = (box.h - 0.45) / 2; g.fillRect(box.x0 + 0.15, box.y0 + 0.15, box.w - 0.3, h - 0.08); g.fillRect(box.x0 + 0.15, box.y0 + 0.2 + h, box.w - 0.3, h - 0.08); }, C.woodL, { depth: 0.6, lip: 0.4 });
    P.layer((g) => { const cx = (box.x0 + box.x1) / 2, h = (box.h - 0.45) / 2; for (const y of [box.y0 + 0.15 + h / 2, box.y0 + 0.2 + h * 1.5]) { g.beginPath(); g.arc(cx, y, 0.09, 0, 7); g.fill(); } }, C.mustard, { depth: 0.7 });
    P.innerShade(C.ink, { alpha: 0.3, blurPx: 5 });
  };
  // the cabinet top now wears the caro towel (khăn caro xanh ngọc/kem) the bottle stands on: the end podium (bệ kết)
  const caro = (g, x0, y0, w, h, s) => { for (let x = x0 + 0.05 * s; x < x0 + w; x += 0.28 * s) g.fillRect(x, y0, 0.12 * s, h); for (let y = y0 + 0.05 * s; y < y0 + h; y += 0.28 * s) g.fillRect(x0, y, w, 0.12 * s); };
  const cabLid = (P) => {
    const { box } = P;
    P.fill(shade(C.wood, 0.1)); P.felt(0.2);
    P.layer((g) => g.fillRect(box.x0 + 0.04, box.y0 + 0.04, box.w - 0.08, box.h - 0.08), C.lip, { depth: 0.4, lip: 0.3 });
    P.layer((g) => caro(g, box.x0 + 0.04, box.y0 + 0.04, box.w - 0.08, box.h - 0.08, 1), rgba(C.teal, 0.75), { depth: 0.3 });
    P.layer((g) => { g.fillRect(box.x0 + 0.04, box.y0 + 0.04, box.w - 0.08, 0.06); g.fillRect(box.x0 + 0.04, box.y1 - 0.1, box.w - 0.08, 0.06); }, C.tealD, { depth: 0.4 });
  };
  const woodWall = (P) => { P.gradient(shade(C.wood, -0.06), shade(C.woodL, 0.04), 0.2); P.felt(0.15); P.marks('tick', { color: shade(C.wood, -0.3), alpha: 0.25, size: 0.04, angle: 1.5 }); };
  const woodLid = (P) => { P.fill(shade(C.woodL, 0.04)); P.felt(0.15); };
  const boxWall = (col, acc) => (P) => { const { box } = P; P.gradient(shade(col, -0.06), shade(col, 0.06), 0.15); P.felt(0.2); P.layer((g) => g.fillRect(box.x0, box.y0 + box.h * 0.35, box.w, box.h * 0.3), acc, { depth: 0.5, lip: 0.3 }); P.innerShade(C.ink, { alpha: 0.28, blurPx: 4 }); };
  const boxLid = (col, acc) => (P) => { P.fill(shade(col, 0.05)); P.felt(0.2); P.marks('dot', { color: acc, alpha: 0.4, size: 0.05, density: 0.1 }); };

  // ---- pieces -----------------------------------------------------------------------------------------------------------
  const ngon = (r, n, a0 = 90) => Array.from({ length: n }, (_, k) => { const a = (a0 - (360 / n) * k) * Math.PI / 180; return [r * Math.cos(a), r * Math.sin(a)]; });
  function block(x, z, w, d, h, wall, lid, { parent = null, order = 4, seed = 700, yaw = 0 } = {}) {
    const node = prismFold([[-w / 2, d / 2], [w / 2, d / 2], [w / 2, -d / 2], [-w / 2, -d / 2]], { h, roof: 'flat', center: true, paper: H.paper, seed, paints: { wall: [wall], roof: lid }, print: H.cardOpts(x, z, 1, parent) });
    node.rotation.y = yaw;
    return { h: H.popup(null, null, { node, height: h, x, z, parent, level: true, order }), deck: node.userData.top };
  }

  // the back wall (a backdrop flat cut by the frame's top edge), its barred window and the two curtain pairs
  H.popup([[-22, 0], [22, 0], [22, 20], [-22, 20]], wallPaint, { x: 0, z: -9.2, yaw: 0, res: 0.6, order: 1 });
  const win = H.popup([[-1.6, 0], [1.6, 0], [1.6, 3.6], [-1.6, 3.6]], windowPaint, { x: -3.6, z: -9.0, yaw: 0, order: 1.2 });
  win.group.position.y = 2.0; H.glowing(win.group);
  const curtainPts = (w, h, sd) => { const r = P2.rng(sd), pts = []; for (let k = 0; k <= 8; k++) pts.push([-w / 2 + (w * k) / 8, (k % 2 ? 0.1 : 0) + r() * 0.04]); pts.push([w * 0.44, h], [-w * 0.44, h]); return pts; };
  const curtainPaint = (base) => (P) => {
    const { box } = P;
    P.gradient(shade(base, -0.05), shade(base, 0.06), 0.2); P.felt(0.15);
    P.layer((g) => { for (let x = box.x0 + 0.18; x < box.x1; x += 0.38) g.fillRect(x, box.y0, 0.1, box.h); }, shade(base, -0.12), { depth: 0.4 });
    P.marks('dot', { color: C.brick, alpha: 0.7, size: 0.07, density: 0.3 });
    P.layer((g) => g.fillRect(box.x0, box.y0 + box.h * 0.38, box.w, 0.16), C.mustard, { depth: 0.6, lip: 0.3 });
    P.innerShade(C.ink, { alpha: 0.25, blurPx: 6 });
  };
  const CURTAINS = [];
  [-1, 1].forEach((s, i) => {
    const back = H.popup(curtainPts(1.4, 4.3, 20 + i), curtainPaint('#E9DCC6'), { x: -3.6 + s * 1.85, z: -8.92, yaw: 0, sway: 0.3, order: 1.3 });
    const front = H.popup(curtainPts(1.1, 4.0, 22 + i), curtainPaint('#F0E4CF'), { x: -3.6 + s * 2.05, z: -8.78, yaw: 0, sway: 0.4, order: 1.35 });
    back.group.position.y = 1.7; front.group.position.y = 1.75; CURTAINS.push(back, front);
  });
  const cal = H.popup([[-0.7, 0], [0.7, 0], [0.7, 1.7], [-0.7, 1.7]], (P) => {
    P.fill(C.lip); P.felt(0.2);
    P.layer((g) => g.fillRect(-0.7, 1.2, 1.4, 0.5), C.brick, { depth: 0.6, lip: 0.3 });
    P.layer((g) => { for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) g.fillRect(-0.58 + c * 0.24, 0.15 + r * 0.25, 0.18, 0.18); }, shade(C.creamD, -0.05), { depth: 0.4 });
    P.layer((g) => g.fillRect(-0.34 + 0.24 * 2, 0.15 + 0.25 * 2, 0.18, 0.18), C.mustard, { depth: 0.5 });
    P.innerShade(C.ink, { alpha: 0.22, blurPx: 4 });
  }, { x: -1.4, z: -9.08, yaw: 0, order: 1.4 });
  cal.group.position.y = 5.0;
  const [shirtPts, shirtPaint] = P2.drawnPiece((g, ink) => {
    g.fillStyle = ink('#9FB8C8');
    D.poly(g, [[-0.55, 0], [0.55, 0], [0.6, 1.1], [0.95, 0.9], [1.1, 1.25], [0.62, 1.6], [0.2, 1.7], [0, 1.62], [-0.2, 1.7], [-0.62, 1.6], [-1.1, 1.25], [-0.95, 0.9], [-0.6, 1.1]]);
    g.fillStyle = ink('#3A3340'); D.rect(g, -0.06, 1.6, 0.12, 0.42, 0.05);
    g.fillStyle = ink(C.brick, 'print'); for (let x = -0.48; x < 0.6; x += 0.3) D.rect(g, x, 0.02, 0.07, 1.55);
    g.fillStyle = ink(C.tealD, 'print'); for (let y = 0.15; y < 1.55; y += 0.3) D.rect(g, -0.58, y, 1.16, 0.06);
    g.fillStyle = ink(C.lip, 'print'); D.poly(g, [[-0.2, 1.68], [0, 1.42], [0.2, 1.68], [0, 1.6]]);
  }, { w: 2.5, h: 2.3, name: 'checked shirt' });
  const shirt = H.popup(shirtPts, shirtPaint, { x: 1.6, z: -9.05, yaw: 0, sway: 0.2, order: 1.4 });
  shirt.group.position.y = 3.9;
  const wardWall = (P) => {
    const { box } = P, w = (box.w - 0.5) / 2;
    P.gradient(shade(C.wood, -0.06), shade(C.wood, 0.08), 0.15); P.felt(0.2);
    P.layer((g) => { g.fillRect(box.x0 + 0.2, box.y0 + 0.3, w, box.h - 0.6); g.fillRect(box.x0 + 0.3 + w, box.y0 + 0.3, w, box.h - 0.6); }, C.woodL, { depth: 0.6, lip: 0.4 });
    P.layer((g) => { g.fillRect(box.x0 + 0.45, box.y0 + 0.6, w - 0.5, box.h - 1.2); g.fillRect(box.x0 + 0.55 + w, box.y0 + 0.6, w - 0.5, box.h - 1.2); }, shade(C.wood, -0.1), { depth: 0.5 });
    P.layer((g) => { const cx = (box.x0 + box.x1) / 2; g.fillRect(cx - 0.35, box.y0 + box.h * 0.45, 0.12, 0.7); g.fillRect(cx + 0.23, box.y0 + box.h * 0.45, 0.12, 0.7); }, C.mustard, { depth: 0.7 });
    P.marks('tick', { color: shade(C.wood, -0.3), alpha: 0.25, size: 0.05, angle: 0.05 });
    P.innerShade(C.ink, { alpha: 0.3, blurPx: 6 });
  };
  block(6.2, -7.8, 2.8, 1.3, 6.4, wardWall, woodLid, { order: 2, seed: 160 });

  // the bed: a low prism with the mat printed on its lid; headboard, two pillows and a layered blanket ride its deck
  const bedNode = prismFold([[-BED.w / 2, BED.d / 2], [BED.w / 2, BED.d / 2], [BED.w / 2, -BED.d / 2], [-BED.w / 2, -BED.d / 2]], { h: BED.h, roof: 'flat', center: true, paper: H.paper, seed: 101,
    paints: { wall: [bedWall], roof: matLid }, print: H.cardOpts(BED.x, BED.z) });
  H.popup(null, null, { node: bedNode, height: BED.h, x: BED.x, z: BED.z, level: true, order: 3 });
  const deck = bedNode.userData.top;
  const headPts = P2.fromDrawing((g) => { D.rect(g, -3.1, 0, 0.5, 3.0, 0.15); D.rect(g, 2.6, 0, 0.5, 3.0, 0.15); D.rect(g, -2.85, 0, 5.7, 2.55, 0.5); }, { w: 6.6, h: 3.2, name: 'headboard' });
  H.popup(headPts, (P) => {
    P.gradient(shade(C.wood, -0.05), shade(C.wood, 0.1), 0.2); P.felt(0.2);
    P.layer((g) => { D.rect(g, -2.4, 0.5, 4.8, 1.7, 0.35); }, C.woodL, { depth: 0.6, lip: 0.4 });
    P.layer((g) => { g.beginPath(); g.ellipse(0, 1.35, 0.9, 0.55, 0, 0, 7); g.fill(); }, C.mint, { depth: 0.7, lip: 0.4 });
    P.layer((g) => { for (const x of [-2.85, 2.85]) { g.beginPath(); g.arc(x, 3.0, 0.22, 0, 7); g.fill(); } }, C.mustard, { depth: 0.6 });
    P.marks('tick', { color: shade(C.wood, -0.3), alpha: 0.28, size: 0.05, angle: 0.05 });
    P.innerShade(C.ink, { alpha: 0.3, blurPx: 7 });
  }, { x: BED.x, z: BED.z - BED.d / 2 - 0.08, yaw: 0, order: 2.5 });
  const pillowPts = P2.fromDrawing((g) => D.rect(g, -0.95, 0, 1.9, 0.8, 0.32), { w: 2.1, h: 0.95, name: 'pillow' });
  [-1.4, 1.4].forEach((x, i) => H.popup(pillowPts, pillowPaint, { parent: deck, x, z: -1.75, yaw: (i ? -1 : 1) * 0.06, order: 5 }));


  return { C, BED, CAB, blanketPaint, cabWall, caro, cabLid, woodWall, woodLid, boxWall, boxLid, ngon, shirt, deck, block };
}

/** The inks of this room's film (also the cast's marks). Override any with `opts.palette`. */
export const OFFICE = {
  cream: '#E6DFD2', creamD: '#C9BFAE', tealD: '#2F6466', teal: '#4F8F8C', mint: '#8CC0B6', brick: '#B9573A', mustard: '#D9A640',
  ink: '#2B2329', wood: '#7A4A2E', woodL: '#9A6A48', oak: '#CFB083', oakD: '#B48F5C', lip: '#F3EBDC', skin: '#D9A07A', blush: '#C9785E',
  tee: '#8D8B88', jeans: '#2B3F66', smell: '#A9B25E', haze: '#B9B3A6', steel: '#AEB3B0', steelD: '#7E8584', plastic: '#DDD6CA',
  tileA: '#DBCDB3', tileB: '#CFC0A4', tileC: '#E2D6BF', joint: '#EFE7D7', leaf: '#5E7A46', leafSpot: '#D8C76A', cork: '#B98A5C',
  cwSkin: '#E2B48C', cwHair: '#5A3A28', polo: '#D9A640', khaki: '#CBB894', collar: '#F2ECE0', screen: '#C3DDD6', sky: '#CBDCDD',
  dark: '#3A3340', water: '#A9CBD6', paper: '#F4EFE4',
};

/**
 * The office in the morning: beige ceramic floor with the worn aisle that bends twice, the back and left walls (a corner cut by
 * the frame's top edge), the wall clock (`clock`, `hourH`), the barred window with its wires and sparrow (`wires`, `bird`), the
 * air-conditioner, the water cooler, cabinets, a printer, the standing fan in the corner (`fanHead` swings, `fanSpin` spins), two
 * back-row desks side by side and one empty desk in front, each with monitor, mug, pen pot and papers, and their five-star swivel
 * chairs (`chair`, `chairA`). Plan: back wall z = -9.6, left wall x = -9.6, Anh's desk DA / chair CA, the colleague's DB / CB.
 */
export function office(H, opts = {}) {
  const C = { ...OFFICE, ...(opts.palette || {}) };
  // ---- the room's plan (world units; the hero is 3.6) -----------------------------------------------------------------
  const WALL_Z = -9.6, LEFT_X = -9.6, SEAT = 1.3;
  const DESK = { w: 3.6, d: 1.7, h: 1.75 };
  const DA = { x: 2.6, z: -5.2 }, DB = { x: -1.4, z: -5.2 }, DF = { x: -0.6, z: 1.6 };   // Anh's desk, the colleague's, the empty front desk
  const CA = { x: 2.5, z: -6.95 }, CB = { x: -1.6, z: -6.95 }, CF = { x: -0.6, z: 3.3 };   // their swivel chairs
  const CLK = { x: -7.0, y: 5.2 }, WIN = { x: -3.2, y: 1.5 }, FAN = { x: -7.6, z: -7.4 };
  const SA = 3.6 / 15, SB = 3.5 / 15;   // the puppets are built at Hh 15 and scaled (Anh 3.6, the colleague 3.5)

  // ---- the printed floor: beige ceramic tiles (60 cm ~ 1.36 units) with fine cream joints, a worn aisle that bends twice
  // from the door to Anh's desk (the leading line), dropped sheets and grit in drifts ------------------------------------
  const chaikin = (pts, n = 3) => { let p = pts; for (let k = 0; k < n; k++) { const q = [p[0]]; for (let i = 0; i < p.length - 1; i++) { const [a, b] = [p[i], p[i + 1]]; q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); } q.push(p[p.length - 1]); p = q; } return p; };
  const bandAround = (pts, half) => { const L = [], R = []; pts.forEach(([x, z], i) => { const [ax, az] = pts[Math.max(0, i - 1)], [bx, bz] = pts[Math.min(pts.length - 1, i + 1)], tx = bx - ax, tz = bz - az, n = Math.hypot(tx, tz) || 1; L.push([x - tz / n * half, z + tx / n * half]); R.push([x + tz / n * half, z - tx / n * half]); }); return [...L, ...R.reverse()]; };
  H.printGround(({ g, ppu, X, Z, rnd, washes, torn, drifts }) => {
    const B = H.bounds, T = 1.36, tones = [C.tileA, C.tileB, C.tileC];
    g.fillStyle = C.joint; g.fillRect(X(B.x0), Z(B.z0), (B.x1 - B.x0) * ppu, (B.z1 - B.z0) * ppu);
    for (let z = B.z0; z < B.z1; z += T) for (let x = B.x0; x < B.x1; x += T) {
      const j = () => (rnd() - 0.5) * 0.03, gap = 0.035;
      g.fillStyle = shade(tones[Math.floor(rnd() * 3)], (rnd() - 0.5) * 0.035);
      g.beginPath(); g.moveTo(X(x + gap + j()), Z(z + gap + j())); g.lineTo(X(x + T - gap + j()), Z(z + gap + j()));
      g.lineTo(X(x + T - gap + j()), Z(z + T - gap + j())); g.lineTo(X(x + gap + j()), Z(z + T - gap + j())); g.closePath(); g.fill();
      if (rnd() < 0.4) { g.fillStyle = rgba(C.lip, 0.4); g.beginPath(); g.ellipse(X(x + T * (0.25 + rnd() * 0.5)), Z(z + T * (0.25 + rnd() * 0.5)), 0.22 * ppu, 0.1 * ppu, rnd() * 3, 0, 7); g.fill(); }   // a glaze mottle
    }
    washes([C.tileA, C.tileB, C.creamD, '#c8b796'], { scales: [[60, 180, 460, 0.05], [200, 50, 150, 0.035], [700, 10, 34, 0.02]] });
    // the aisle between the rows: worn a step darker, from the door on the left wall, bending twice to Anh's desk
    const aisle = chaikin([[-9.8, 4.0], [-6.5, 1.0], [-3.8, -2.6], [-0.6, -2.0], [2.6, -3.6], [5.0, -3.2]]);
    torn(bandAround(aisle, 1.0), rgba('#B9A684', 0.42), 'rgba(250,244,230,0.55)');
    g.fillStyle = rgba('#8f7a5a', 0.22); for (let i = 2; i < aisle.length - 2; i += 3) { const [x, z] = aisle[i]; g.beginPath(); g.ellipse(X(x + (rnd() - 0.5) * 0.9), Z(z + (rnd() - 0.5) * 0.6), 0.32 * ppu, 0.07 * ppu, rnd() * 3, 0, 7); g.fill(); }   // scuffs of chair wheels and shoes
    // two dropped sheets and a power cord printed flat by the chairs
    torn([[-3.9, -8.2], [-3.1, -8.4], [-2.95, -7.5], [-3.75, -7.35]], '#f1ebdd'); torn([[0.9, -3.0], [1.7, -2.8], [1.55, -2.05], [0.75, -2.2]], '#ece4d2');
    g.strokeStyle = rgba(C.dark, 0.8); g.lineWidth = 0.09 * ppu; g.lineCap = 'round'; g.beginPath(); g.moveTo(X(0.6), Z(-7.3)); g.bezierCurveTo(X(1.4), Z(-6.4), X(-0.2), Z(-6.0), X(0.7), Z(-5.2)); g.stroke();
    drifts((px, py) => { g.fillStyle = rgba(rnd() < 0.55 ? '#9a8466' : C.lip, 0.25 + rnd() * 0.2); g.beginPath(); g.ellipse(px, py, 0.8 + rnd(), 0.6 + rnd() * 0.7, rnd() * 3, 0, 7); g.fill(); }, { n: 1800 });
  });

  // ---- helpers ---------------------------------------------------------------------------------------------------------
  const all = [];   // every hinge: the office stands from t = 0 (no reveal in this scene)
  const pop = (pts, paint, o) => { const h = H.popup(pts, paint, o); all.push(h); return h; };
  const rectFP = (w, d) => [[-w / 2, d / 2], [w / 2, d / 2], [w / 2, -d / 2], [-w / 2, -d / 2]];
  const ngon = (r, n, a0 = 90) => Array.from({ length: n }, (_, k) => { const a = (a0 - (360 / n) * k) * Math.PI / 180; return [r * Math.cos(a), r * Math.sin(a)]; });
  const fold = (fp, h, wall, lid, seed, roof = 'flat') => prismFold(fp, { h, roof, center: true, paper: H.paper, seed, paints: { wall: [wall], ...(lid ? { roof: lid } : {}) }, print: H.cardOpts(0, 0) });
  /** a box fold on the page or a deck: returns { h, node, deck } */
  function block(x, z, w, d, h, wall, lid, { parent = null, order = 4, seed = 700, yaw = 0 } = {}) {
    const node = prismFold(rectFP(w, d), { h, roof: 'flat', center: true, paper: H.paper, seed, paints: { wall: [wall], roof: lid }, print: H.cardOpts(x, z, 1, parent) });
    node.rotation.y = yaw;
    return { h: pop(null, null, { node, height: h, x, z, parent, level: true, order }), node, deck: node.userData.top };
  }
  /** a loose card glued to a part (puppet marks, flip faces, fan parts) */
  const own = (piece, sd, parent, x, y, z, { thickness = 0.1, ppu = 64 } = {}) => { const [pts, paint] = piece; const m = makeCard(pts, { paint, paper: H.paper, thickness, edgeWidth: 0.04, pxPerUnit: ppu, seed: sd, back: 'mirror', folds: [] }); m.position.set(x, y, z); parent.add(m); return m; };
  const thick = (cl, hw) => { const L = [], R = []; cl.forEach((p, i) => { const a = cl[Math.max(0, i - 1)], b = cl[Math.min(cl.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], n = Math.hypot(dx, dy) || 1, nx = -dy / n, ny = dx / n; L.push([p[0] + nx * hw, p[1] + ny * hw]); R.push([p[0] - nx * hw, p[1] - ny * hw]); }); return [...L, ...R.reverse()]; };
  const arc = (cx, cy, r, a0, a1, n = 16) => Array.from({ length: n + 1 }, (_, i) => { const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });

  // ---- painters (shape units, y up; every print: 3-5 inks, 3+ value steps, one ornament, a contrasting accent) ---------
  const wallPaint = (P) => {
    const { box } = P;
    P.gradient(shade(C.cream, -0.05), shade(C.cream, 0.05), 0.15); P.felt(0.2);
    P.marks('dab', { color: shade(C.cream, -0.16), alpha: 0.2, size: 0.05, units: true, density: 0.1 });
    P.layer((g) => g.fillRect(box.x0 - 0.2, 0, box.w + 0.4, 1.35), C.mint, { depth: 0.6, lip: 0.4 });                              // a mint dado
    P.layer((g) => g.fillRect(box.x0 - 0.2, 1.25, box.w + 0.4, 0.16), C.teal, { depth: 0.5, lip: 0.3 });                           // its rail
    P.layer((g) => g.fillRect(box.x0 - 0.2, 0, box.w + 0.4, 0.36), C.wood, { depth: 0.6, lip: 0.4 });                              // skirting
    P.layer((g) => { g.fillRect(box.x0 - 0.2, 7.2, box.w + 0.4, 0.24); for (let x = box.x0 + 0.8; x < box.x1; x += 2.6) g.fillRect(x, 7.1, 0.3, 0.44); }, C.lip, { depth: 0.6, lip: 0.3 });   // the cable conduit and its clips
    P.layer((g) => { g.beginPath(); g.ellipse(box.x0 + box.w * 0.3, 8.8, 2.4, 1.0, 0.2, 0, 7); g.fill(); g.beginPath(); g.ellipse(box.x0 + box.w * 0.72, 0.9, 1.4, 0.35, 0, 0, 7); g.fill(); }, shade(C.cream, -0.08), { depth: 0.3 });   // damp stains
    P.marks('dot', { color: C.tealD, alpha: 0.3, size: 0.05, density: 0.06, region: { x0: box.x0, x1: box.x1, y0: 0.45, y1: 1.2 } });
    P.innerShade(C.ink, { alpha: 0.2, blurPx: 10 });
  };
  const deskWall = (P) => {
    const { box } = P;
    P.gradient(shade(C.wood, -0.06), shade(C.wood, 0.08), 0.1); P.felt(0.2);
    P.layer((g) => g.fillRect(box.x0, box.y1 - 0.22, box.w, 0.16), C.oakD, { depth: 0.6, lip: 0.4 });                                // the top's edge band
    if (box.w > 2) P.layer((g) => { g.fillRect(box.x1 - 1.15, box.y0 + 0.25, 0.95, 0.5); g.fillRect(box.x1 - 1.15, box.y0 + 0.85, 0.95, 0.5); }, C.woodL, { depth: 0.6, lip: 0.4 });   // two drawers
    if (box.w > 2) P.layer((g) => { g.fillRect(box.x1 - 0.86, box.y0 + 0.46, 0.38, 0.08); g.fillRect(box.x1 - 0.86, box.y0 + 1.06, 0.38, 0.08); }, C.mustard, { depth: 0.7 });   // brass pulls
    P.marks('tick', { color: shade(C.wood, -0.3), alpha: 0.28, size: 0.05, angle: 0.05 });
    P.innerShade(C.ink, { alpha: 0.3, blurPx: 6 });
  };
  const deskLid = (P) => {
    const { box } = P;
    P.gradient(shade(C.oak, -0.04), shade(C.oak, 0.06), 0.3); P.felt(0.15);
    P.layer((g) => { for (let y = box.y0 + 0.12; y < box.y1; y += 0.3) g.fillRect(box.x0, y, box.w, 0.07); }, shade(C.oak, -0.1), { depth: 0.3 });   // oak grain bands
    P.layer((g) => g.fillRect(-0.9, box.y0 + 0.25, 1.8, box.h * 0.45), C.tealD, { depth: 0.5, lip: 0.3 });                                         // a desk mat
    P.marks('tick', { color: C.oakD, alpha: 0.4, size: 0.05, angle: 1.57 });
  };
  const partitionPaint = (P) => {
    const { box } = P;
    P.gradient(shade(C.tealD, -0.04), shade(C.tealD, 0.1), 0.2); P.felt(0.3);
    P.layer((g) => g.fillRect(box.x0, box.y1 - 0.14, box.w, 0.12), C.steel, { depth: 0.6, lip: 0.4 });                                            // aluminium cap
    const notes = [[-1.3, 0.2, C.mustard], [-0.8, 0.28, '#E8B6B0'], [0.9, 0.18, C.mint], [1.3, 0.26, C.lip]];
    P.layer((g) => { for (const [x, y] of notes) g.fillRect(x - 0.17, y, 0.34, 0.3); }, C.lip, { depth: 0.6, lip: 0.3 });
    P.draw((g) => { for (const [x, y, c] of notes) { g.fillStyle = c; g.fillRect(x - 0.14, y + 0.03, 0.28, 0.24); g.fillStyle = C.brick; g.beginPath(); g.arc(x, y + 0.27, 0.04, 0, 7); g.fill(); } });
    P.marks('dot', { color: shade(C.tealD, 0.2), alpha: 0.35, size: 0.04, density: 0.15 });
    P.innerShade(C.ink, { alpha: 0.25, blurPx: 4 });
  };
  const plasticWall = (P) => { const { box } = P; P.gradient(shade(C.plastic, -0.06), shade(C.plastic, 0.04), 0.2); P.felt(0.15); P.layer((g) => { for (let x = box.x0 + 0.12; x < box.x1 - 0.1; x += 0.16) g.fillRect(x, box.y1 - box.h * 0.35, 0.07, box.h * 0.2); }, shade(C.plastic, -0.18), { depth: 0.4 }); P.innerShade(C.ink, { alpha: 0.25, blurPx: 3 }); };
  const plasticLid = (P) => { P.fill(shade(C.plastic, 0.03)); P.felt(0.15); };
  const darkWall = (P) => { const { box } = P; P.gradient(shade(C.dark, -0.04), shade(C.dark, 0.1), 0.2); P.felt(0.2); P.layer((g) => { for (let y = box.y0 + 0.15; y < box.y1 * 0.5; y += 0.12) g.fillRect(box.x0 + 0.08, y, box.w - 0.16, 0.05); }, shade(C.dark, 0.18), { depth: 0.4 }); P.layer((g) => { g.beginPath(); g.arc((box.x0 + box.x1) / 2, box.y1 - 0.18, 0.05, 0, 7); g.fill(); }, C.mustard, { depth: 0.6 }); P.innerShade(C.ink, { alpha: 0.3, blurPx: 3 }); };
  const darkLid = (P) => { P.fill(shade(C.dark, 0.06)); P.felt(0.2); };
  const steelWall = (P) => { P.gradient(shade(C.steel, -0.08), shade(C.steel, 0.05), 0.2); P.felt(0.15); P.marks('tick', { color: C.steelD, alpha: 0.3, size: 0.04, angle: 1.57 }); };
  const steelLid = (P) => { P.fill(C.steel); P.felt(0.15); };
  const woodWall = (P) => { P.gradient(shade(C.wood, -0.06), shade(C.woodL, 0.04), 0.2); P.felt(0.15); P.marks('tick', { color: shade(C.wood, -0.3), alpha: 0.25, size: 0.04, angle: 1.5 }); P.innerShade(C.ink, { alpha: 0.25, blurPx: 4 }); };
  const woodLid = (P) => { P.fill(shade(C.woodL, 0.04)); P.felt(0.15); };
  const boxWall = (col, acc) => (P) => { const { box } = P; P.gradient(shade(col, -0.06), shade(col, 0.06), 0.15); P.felt(0.2); P.layer((g) => g.fillRect(box.x0, box.y0 + box.h * 0.35, box.w, box.h * 0.3), acc, { depth: 0.5, lip: 0.3 }); P.innerShade(C.ink, { alpha: 0.28, blurPx: 3 }); };
  const boxLid = (col, acc) => (P) => { P.fill(shade(col, 0.05)); P.felt(0.2); P.marks('dot', { color: acc, alpha: 0.4, size: 0.05, density: 0.1 }); };

  // ---- the room: two backdrop flats cut by the frame's top edge (the back wall and the left wall: the room's corner) ----
  pop([[-22, 0], [22, 0], [22, 20], [-22, 20]], wallPaint, { x: 0, z: WALL_Z, yaw: 0, res: 0.6, order: 1 });
  pop([[-15, 0], [15, 0], [15, 20], [-15, 20]], wallPaint, { x: LEFT_X, z: 5, yaw: Math.PI / 2, res: 0.6, order: 1 });

  // the window (a card with two panes cut through it) over a printed street view, the bundle of wires and a sparrow on them
  const HOLE = { w: 3.6, h: 2.8, y: 1.0 };
  const panePaint = (P) => {
    P.gradient('#D9E5E2', C.sky, 0.0); P.felt(0.15);
    P.layer((g) => { for (const [x, w, h] of [[-2.1, 1.0, 1.5], [-1.0, 0.85, 2.1], [-0.05, 1.1, 1.25], [1.1, 1.0, 1.85]]) g.fillRect(x, 0, w, h); }, '#DCCBB0', { depth: 0.6, lip: 0.3 });   // the houses opposite
    P.layer((g) => { for (const [x, w, h] of [[-2.1, 1.0, 1.5], [-1.0, 0.85, 2.1], [-0.05, 1.1, 1.25], [1.1, 1.0, 1.85]]) g.fillRect(x - 0.05, h - 0.16, w + 0.1, 0.18); }, C.brick, { depth: 0.6, lip: 0.3 });   // their roof lips
    P.layer((g) => { for (const [x, y] of [[-1.85, 0.5], [-1.5, 0.5], [-0.75, 0.9], [-0.4, 0.9], [-0.75, 1.5], [0.25, 0.4], [1.35, 0.7], [1.7, 0.7], [1.35, 1.3]]) g.fillRect(x, y, 0.22, 0.3); }, C.teal, { depth: 0.5 });   // shutters
    P.innerShade(C.ink, { alpha: 0.22, blurPx: 6 });
  };
  const pane = pop([[-2.1, 0], [2.1, 0], [2.1, 3.2], [-2.1, 3.2]], panePaint, { x: WIN.x, z: WALL_Z + 0.15, yaw: 0, order: 1.1 });
  pane.group.position.y = WIN.y + HOLE.y - 0.2;
  // the wires: one connected cut (every wire runs into the pole on the right), sagging thick cords and a transformer drum
  const wireCl = (y0, y1, sag, x0 = -2.4, x1 = 1.45) => Array.from({ length: 13 }, (_, i) => { const u = i / 12; return [x0 + (x1 - x0) * u, y0 + (y1 - y0) * u - sag * Math.sin(Math.PI * u)]; });
  const [wirePts, wirePaint] = P2.drawnPiece((g, ink) => {
    g.fillStyle = ink(C.dark);
    for (const [a, b, s] of [[2.5, 2.3, 0.45], [2.25, 2.1, 0.6], [2.0, 1.95, 0.4], [1.7, 1.65, 0.7]]) D.poly(g, thick(wireCl(a, b, s), 0.05));
    D.poly(g, thick(wireCl(2.3, 2.6, 0.2, 1.45, 2.4), 0.05));
    g.fillStyle = ink('#8E8A84'); D.rect(g, 1.33, 0, 0.26, 3.2, 0.05);                                                                    // the pole
    g.fillStyle = ink('#6E7472'); D.rect(g, 1.1, 2.6, 0.72, 0.5, 0.12);                                                                   // transformer
    g.fillStyle = ink(C.lip, 'print'); D.rect(g, 1.15, 2.78, 0.62, 0.06); g.fillStyle = ink(C.mustard, 'print'); D.rect(g, 1.36, 2.65, 0.2, 0.08);
    g.fillStyle = ink(shade('#8E8A84', -0.15), 'print'); for (let y = 0.3; y < 2.5; y += 0.5) D.rect(g, 1.33, y, 0.26, 0.05);
  }, { w: 5.0, h: 3.4, name: 'wires' });
  const wires = pop(wirePts, wirePaint, { x: WIN.x, z: WALL_Z + 0.28, yaw: 0, order: 1.15 });
  wires.group.position.y = WIN.y + HOLE.y - 0.2;
  const [birdPts, birdPaint] = P2.drawnPiece((g, ink) => {
    g.fillStyle = ink('#9A7552'); D.ell(g, 0, 0.2, 0.2, 0.14); D.ell(g, 0.17, 0.3, 0.1, 0.09); D.poly(g, [[-0.15, 0.16], [-0.36, 0.26], [-0.33, 0.12]]);
    g.fillStyle = ink(C.lip, 'print'); D.ell(g, 0.02, 0.15, 0.12, 0.06); g.fillStyle = ink(C.ink, 'print'); D.ell(g, 0.2, 0.32, 0.025, 0.025); D.rect(g, 0.06, 0.24, 0.08, 0.05);
    g.fillStyle = ink(C.mustard); D.poly(g, [[0.26, 0.31], [0.34, 0.29], [0.26, 0.27]]);
  }, { w: 0.9, h: 0.5, name: 'sparrow' });
  const bird = pop(birdPts, birdPaint, { x: WIN.x - 0.6, z: WALL_Z + 0.36, yaw: 0, order: 1.18 });
  const BIRD_Y = WIN.y + HOLE.y - 0.2 + 2.0 - 0.06;
  // the surround: aluminium frame and sill, two panes cut out (the mullion stays); wide enough to hide the bird when it goes
  const surPaint = (P) => {
    P.gradient(shade(C.cream, -0.03), shade(C.cream, 0.06), 0.2); P.felt(0.2);
    P.layer((g) => { g.beginPath(); g.rect(-HOLE.w / 2 - 0.32, HOLE.y - 0.32, HOLE.w + 0.64, HOLE.h + 0.64); g.rect(-HOLE.w / 2, HOLE.y, HOLE.w, HOLE.h); g.fill('evenodd'); g.fillRect(-0.1, HOLE.y, 0.2, HOLE.h); }, C.steel, { depth: 0.7, lip: 0.4 });
    P.layer((g) => g.fillRect(-HOLE.w / 2 - 0.55, HOLE.y - 0.6, HOLE.w + 1.1, 0.32), C.lip, { depth: 0.7, lip: 0.4 });            // sill
    P.layer((g) => { g.fillRect(-HOLE.w / 2 - 0.32, HOLE.y + HOLE.h * 0.5, 0.12, 0.4); }, C.dark, { depth: 0.6 });                // latch
    P.marks('dab', { color: shade(C.cream, -0.15), alpha: 0.2, size: 0.05, units: true, density: 0.1 });
    P.innerShade(C.ink, { alpha: 0.24, blurPx: 6 });
  };
  const holes = [[[-HOLE.w / 2, HOLE.y], [-0.1, HOLE.y], [-0.1, HOLE.y + HOLE.h], [-HOLE.w / 2, HOLE.y + HOLE.h]], [[0.1, HOLE.y], [HOLE.w / 2, HOLE.y], [HOLE.w / 2, HOLE.y + HOLE.h], [0.1, HOLE.y + HOLE.h]]];
  const sur = pop([[-2.6, 0], [2.6, 0], [2.6, 4.8], [-2.6, 4.8]], surPaint, { x: WIN.x, z: WALL_Z + 0.48, yaw: 0, holes, order: 1.2 });
  sur.group.position.y = WIN.y;

  // the wall clock (a round facing card) with two mover hands
  const [clockPts, clockPaint] = P2.drawnPiece((g, ink) => {
    g.fillStyle = ink(C.tealD); D.ell(g, 0, 0.78, 0.78, 0.78);
    g.fillStyle = ink(C.lip, 'print'); D.ell(g, 0, 0.78, 0.64, 0.64);
    g.fillStyle = ink(C.ink, 'print'); for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; D.ell(g, Math.sin(a) * 0.53, 0.78 + Math.cos(a) * 0.53, k % 3 ? 0.03 : 0.06, k % 3 ? 0.03 : 0.06); }
    g.fillStyle = ink(C.brick, 'print'); D.rect(g, -0.2, 0.36, 0.4, 0.1, 0.04);
  }, { w: 1.8, h: 1.7, name: 'wall clock' });
  const clock = pop(clockPts, clockPaint, { x: CLK.x, z: WALL_Z + 0.15, yaw: 0, order: 1.3 });
  clock.group.position.y = CLK.y - 0.78;
  const handsG = new THREE.Group(); handsG.position.set(CLK.x, CLK.y, WALL_Z + 0.3); H.scene.add(handsG);
  const handCard = (len, w, sd) => { const m = makeCard([[-w / 2, -0.1], [w / 2, -0.1], [w * 0.4, len - 0.06], [0, len], [-w * 0.4, len - 0.06]], { paint: (P) => { P.fill(C.ink); P.layer((g) => g.fillRect(-w / 2, len * 0.6, w, len * 0.25), C.mustard, { depth: 0.5 }); }, paper: H.paper, thickness: 0.03, edgeWidth: 0.02, pxPerUnit: 96, seed: sd, back: 'mirror', folds: [] }); const p = new THREE.Group(); p.add(m); handsG.add(p); return p; };
  const hourH = handCard(0.36, 0.11, 951), minH = handCard(0.54, 0.08, 952); minH.position.z = 0.03;
  const capPiece = own(P2.drawnPiece((g, ink) => { g.fillStyle = ink(C.mustard); D.ell(g, 0, 0.08, 0.08, 0.08); }, { w: 0.25, h: 0.2, name: 'clock pin' }), 953, handsG, 0, -0.08, 0.06, { thickness: 0.03 });
  void capPiece;

  // the wall air conditioner (a box fold on the wall): slatted vent, a small green light
  const acWall = (P) => {
    const { box } = P;
    P.gradient(shade('#EEE8DC', -0.06), shade('#EEE8DC', 0.04), 0.3); P.felt(0.2);
    if (box.w > 2) {
      P.layer((g) => g.fillRect(box.x0 + 0.15, box.y0 + 0.08, box.w - 0.3, 0.26), shade('#EEE8DC', -0.16), { depth: 0.6, lip: 0.3 });
      P.layer((g) => { for (let x = box.x0 + 0.25; x < box.x1 - 0.2; x += 0.22) g.fillRect(x, box.y0 + 0.11, 0.09, 0.2); }, C.steelD, { depth: 0.4 });
      P.layer((g) => { g.beginPath(); g.arc(box.x1 - 0.35, box.y0 + 0.55, 0.06, 0, 7); g.fill(); }, '#6FB58A', { depth: 0.6 });
      P.layer((g) => g.fillRect(box.x0 + 0.2, box.y0 + 0.62, 0.9, 0.06), C.teal, { depth: 0.5 });
    }
    P.innerShade(C.ink, { alpha: 0.25, blurPx: 4 });
  };
  const acNode = fold(rectFP(2.8, 0.7), 0.85, acWall, plasticLid, 960);
  const ac = pop(null, null, { node: acNode, height: 0.85, x: DA.x, z: WALL_Z + 0.4, level: true, order: 1.4 });
  ac.group.position.y = 5.6;

  // the pinboard (cork, wooden frame) with its paper notes (no words), each pinned on its own card that the air stirs
  const board = pop([[-1.15, 0], [1.15, 0], [1.15, 1.6], [-1.15, 1.6]], (P) => {
    P.fill(C.cork); P.felt(0.3); P.marks('dot', { color: shade(C.cork, -0.2), alpha: 0.5, size: 0.04, density: 0.4 });
    P.layer((g) => { g.beginPath(); g.rect(-1.15, 0, 2.3, 1.6); g.rect(-1.0, 0.15, 2.0, 1.3); g.fill('evenodd'); }, C.wood, { depth: 0.7, lip: 0.4 });
    P.innerShade(C.ink, { alpha: 0.25, blurPx: 5 });
  }, { x: 5.6, z: WALL_Z + 0.15, yaw: 0, order: 1.3 });
  board.group.position.y = 2.95;
  const noteCols = [C.mustard, '#E8B6B0', C.mint, '#9EC7DC', C.lip, C.mustard, '#E8B6B0'];
  noteCols.forEach((col, i) => {
    const r = P2.rng(970 + i), w = 0.36 + r() * 0.1;
    const n = pop([[-w / 2, 0], [w / 2, 0], [w / 2, w], [-w / 2, w]], (P) => { P.fill(col); P.felt(0.2); P.layer((g) => g.fillRect(-w / 2, w * 0.55, w, w * 0.12), shade(col, -0.15), { depth: 0.4 }); P.layer((g) => { g.beginPath(); g.arc(0, w * 0.86, 0.05, 0, 7); g.fill(); }, C.brick, { depth: 0.7 }); }, { x: 5.6 - 0.75 + (i % 4) * 0.5 + r() * 0.08, z: WALL_Z + 0.27, yaw: 0, sway: 0.25, order: 1.35 });
    n.group.position.y = 2.95 + 0.25 + (i < 4 ? 0.62 : 0.0) + r() * 0.1;
  });
  // the wall calendar (a blank grid, one day ringed in mustard: no numbers, no words)
  const cal = pop([[-0.7, 0], [0.7, 0], [0.7, 1.7], [-0.7, 1.7]], (P) => {
    P.fill(C.lip); P.felt(0.2);
    P.layer((g) => g.fillRect(-0.7, 1.2, 1.4, 0.5), C.teal, { depth: 0.6, lip: 0.3 });
    P.layer((g) => { for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) g.fillRect(-0.58 + c * 0.24, 0.15 + r * 0.25, 0.18, 0.18); }, shade(C.creamD, -0.05), { depth: 0.4 });
    P.layer((g) => g.fillRect(-0.34 + 0.24 * 3, 0.15 + 0.25, 0.18, 0.18), C.brick, { depth: 0.5 });
    P.innerShade(C.ink, { alpha: 0.22, blurPx: 4 });
  }, { x: 8.3, z: WALL_Z + 0.15, yaw: 0, sway: 0.15, order: 1.3 });
  cal.group.position.y = 3.3;

  // the door in the left wall: a printed doorway (the dim corridor) and the leaf standing open on its hinge
  const doorway = pop([[-1.1, 0], [1.1, 0], [1.1, 3.8], [-1.1, 3.8]], (P) => {
    P.fill(C.wood); P.felt(0.2);
    P.layer((g) => g.fillRect(-0.85, 0, 1.7, 3.5), '#5B4636', { depth: 0.6 });
    P.layer((g) => g.fillRect(-0.85, 0, 1.7, 0.7), '#8C7358', { depth: 0.5 });                                                      // the corridor floor beyond
    P.layer((g) => g.fillRect(-0.3, 1.6, 0.6, 1.2), '#7A6650', { depth: 0.4 });                                                     // a far door
    P.innerShade(C.ink, { alpha: 0.3, blurPx: 6 });
  }, { x: LEFT_X + 0.12, z: 3.4, yaw: Math.PI / 2, order: 1.2 });
  void doorway;
  const leafG = new THREE.Group(); leafG.position.set(LEFT_X + 0.25, 0.02, 3.4 + 0.85); leafG.rotation.y = Math.PI / 2 - 1.05; H.scene.add(leafG);
  own(P2.drawnPiece((g, ink) => {
    g.fillStyle = ink(C.wood); D.rect(g, 0, 0, 1.7, 3.45, 0.06);
    g.fillStyle = ink(C.woodL, 'print'); D.rect(g, 0.2, 0.25, 1.3, 1.35, 0.06); D.rect(g, 0.2, 1.85, 1.3, 1.35, 0.06);
    g.fillStyle = ink(C.mustard, 'print'); D.rect(g, 1.42, 1.62, 0.18, 0.1); D.ell(g, 1.5, 1.52, 0.05, 0.05);
  }, { w: 3.6, h: 3.6, name: 'door leaf' }), 980, leafG, 0, 0, 0, { thickness: 0.09, ppu: 40 });

  // ---- the room's furniture along the walls ----------------------------------------------------------------------------
  // the filing cabinet (three drawers with blank cream label slots), the heart-leaf pothos trailing from its top
  const cabWall = (P) => {
    const { box } = P;
    P.gradient(shade('#97A6A2', -0.06), shade('#97A6A2', 0.06), 0.15); P.felt(0.2);
    if (box.w > 1.2) {
      P.layer((g) => { for (let k = 0; k < 3; k++) g.fillRect(box.x0 + 0.12, box.y0 + 0.15 + k * 0.82, box.w - 0.24, 0.7); }, shade('#97A6A2', 0.08), { depth: 0.6, lip: 0.4 });
      P.layer((g) => { for (let k = 0; k < 3; k++) { g.fillRect(-0.3, box.y0 + 0.62 + k * 0.82, 0.6, 0.12); } }, C.lip, { depth: 0.6 });
      P.layer((g) => { for (let k = 0; k < 3; k++) g.fillRect(-0.22, box.y0 + 0.38 + k * 0.82, 0.44, 0.1); }, C.steelD, { depth: 0.7 });
    }
    P.innerShade(C.ink, { alpha: 0.28, blurPx: 5 });
  };
  const fileCab = block(6.4, WALL_Z + 0.75, 1.6, 1.1, 2.6, cabWall, steelLid, { order: 2, seed: 990 });
  const [pothosPts, pothosPaint] = P2.drawnPiece((g, ink) => {
    const leaves = [[-0.5, 0.75, 0.2], [-0.2, 0.95, -0.3], [0.2, 0.9, 0.4], [0.5, 0.7, -0.2], [-0.75, 0.3, 0.6], [0.7, 0.2, -0.6], [0, 1.15, 0]];
    g.fillStyle = ink(C.leaf); for (const [x, y, a] of leaves) { D.ell(g, x - 0.08, y, 0.15, 0.17, a); D.ell(g, x + 0.08, y, 0.15, 0.17, -a); D.poly(g, [[x - 0.2, y - 0.05], [x + 0.2, y - 0.05], [x, y - 0.28]]); }
    D.rect(g, -0.8, 0.12, 1.6, 0.12, 0.05);
    g.fillStyle = ink(C.leafSpot, 'print'); for (const [x, y] of leaves) { D.ell(g, x - 0.05, y + 0.03, 0.05, 0.03, 0.4); D.ell(g, x + 0.07, y - 0.06, 0.04, 0.025, -0.3); }
    g.fillStyle = ink(C.brick); D.poly(g, [[-0.3, 0.12], [0.3, 0.12], [0.36, 0.62], [-0.36, 0.62]]);
    g.fillStyle = ink(C.lip, 'print'); D.rect(g, -0.34, 0.46, 0.68, 0.08);
  }, { w: 2.0, h: 1.5, name: 'pothos' });
  pop(pothosPts, pothosPaint, { parent: fileCab.deck, x: 0, z: 0, cross: true, sway: 0.2, order: 2.5 });
  // the water cooler: a cream cabinet, the pale blue bottle upside down on it, a stack of paper cups on its side
  const cooler = block(-8.3, -3.4, 0.9, 0.9, 1.5, boxWall('#E9E3D6', C.teal), plasticLid, { order: 3, seed: 1000 });
  const bottle = fold(ngon(0.36, 10), 1.0, (P) => { const { box } = P; P.gradient(shade(C.water, -0.08), shade(C.water, 0.08), 0.2); P.felt(0.1); P.layer((g) => { g.fillRect(box.x0, box.y0 + box.h * 0.3, box.w, box.h * 0.1); g.fillRect(box.x0, box.y0 + box.h * 0.62, box.w, box.h * 0.1); }, shade(C.water, -0.14), { depth: 0.4 }); P.layer((g) => g.fillRect(box.x0, box.y1 - box.h * 0.18, box.w, box.h * 0.08), C.lip, { depth: 0.5, lip: 0.3 }); }, (P) => { P.fill(shade(C.water, 0.05)); P.felt(0.1); }, 1001);
  pop(null, null, { node: bottle, height: 1.0, parent: cooler.deck, x: 0, z: 0, level: true, order: 3.2 });
  const [cupsPts, cupsPaint] = P2.drawnPiece((g, ink) => { g.fillStyle = ink(C.lip); D.poly(g, [[-0.12, 0], [0.12, 0], [0.16, 0.7], [-0.16, 0.7]]); g.fillStyle = ink(C.teal, 'print'); for (let y = 0.1; y < 0.7; y += 0.14) D.rect(g, -0.15, y, 0.3, 0.03); }, { w: 0.5, h: 0.8, name: 'cups' });
  pop(cupsPts, cupsPaint, { parent: cooler.deck, x: 0.36, z: 0.3, order: 3.3 });
  // the printer on its low wooden cabinet, a sheet in its tray
  const lowCab = block(-8.0, -0.4, 1.8, 1.1, 1.3, woodWall, woodLid, { order: 3, seed: 1010 });
  const printer = block(0, 0, 1.3, 0.85, 0.52, (P) => { const { box } = P; plasticWall(P); if (box.w > 1) P.layer((g) => g.fillRect(box.x0 + 0.2, box.y0 + 0.1, box.w - 0.4, 0.12), C.dark, { depth: 0.6 }); P.layer((g) => { g.beginPath(); g.arc(box.x1 - 0.2, box.y1 - 0.15, 0.05, 0, 7); g.fill(); }, '#6FB58A', { depth: 0.6 }); }, plasticLid, { parent: lowCab.deck, order: 3.2, seed: 1011 });
  pop([[-0.45, 0], [0.45, 0], [0.4, 0.5], [-0.4, 0.5]], (P) => { P.fill(C.paper); P.felt(0.2); P.layer((g) => { for (let y = 0.12; y < 0.45; y += 0.08) g.fillRect(-0.3, y, 0.55, 0.03); }, C.creamD, { depth: 0.3 }); }, { parent: printer.deck, x: 0, z: -0.25, order: 3.3 });
  // the mesh bin by Anh's desk (a 10-sided prism, a woven-wire print)
  const binWall = (P) => { const { box } = P; P.fill(shade(C.dark, 0.08)); P.felt(0.2); P.layer((g) => { for (let x = box.x0 + 0.04; x < box.x1; x += 0.11) for (let y = box.y0 + 0.08; y < box.y1 - 0.1; y += 0.11) g.fillRect(x, y, 0.07, 0.07); }, C.steelD, { depth: 0.3 }); P.layer((g) => g.fillRect(box.x0, box.y1 - 0.1, box.w, 0.08), C.steel, { depth: 0.6, lip: 0.4 }); };
  const bin = fold(ngon(0.36, 10), 0.75, binWall, (P) => { P.fill('#DCD3C1'); P.felt(0.2); P.layer((g) => { g.beginPath(); g.ellipse(0.05, 0, 0.2, 0.14, 0.4, 0, 7); g.fill(); }, C.paper, { depth: 0.6, lip: 0.3 }); }, 1020);
  pop(null, null, { node: bin, height: 0.75, x: 5.0, z: -3.9, level: true, order: 6 });
  // the PC towers beside the back desks, and a power strip lying by the chairs (a low card)
  block(4.05, -6.6, 0.45, 1.0, 1.1, darkWall, darkLid, { order: 4, seed: 1030 });
  block(-3.55, -6.6, 0.45, 1.0, 1.1, darkWall, darkLid, { order: 4, seed: 1031 });
  pop([[-0.6, 0], [0.6, 0], [0.6, 0.2], [-0.6, 0.2]], (P) => { P.fill(C.lip); P.felt(0.2); P.layer((g) => { for (let k = 0; k < 4; k++) g.fillRect(-0.45 + k * 0.25, 0.05, 0.12, 0.1); }, C.dark, { depth: 0.5 }); P.layer((g) => g.fillRect(0.42, 0.06, 0.1, 0.08), C.brick, { depth: 0.6 }); }, { x: 0.6, z: -7.4, order: 5 });

  // ---- the standing fan in the corner (a mover: its head swings, its blades spin) ---------------------------------------
  const fanNode = new THREE.Group();
  const fanBase = fold(ngon(0.55, 10), 0.2, (P) => { const { box } = P; P.gradient(shade('#E4DCCB', -0.1), shade('#E4DCCB', 0.02), 0.2); P.felt(0.2); P.layer((g) => { for (let k = 0; k < 3; k++) g.fillRect(box.x0 + 0.15 + k * 0.12, box.y0 + 0.04, 0.08, 0.1); }, C.brick, { depth: 0.6 }); }, (P) => { P.fill('#E4DCCB'); P.felt(0.2); P.layer((g) => { for (const [x, c] of [[-0.2, C.brick], [0, C.mustard], [0.2, C.teal]]) { g.fillStyle = c; g.fillRect(x - 0.07, 0.15, 0.14, 0.12); } }, C.ink, { depth: 0.5 }); }, 1040);
  fanNode.add(fanBase);
  const fanPole = fold(ngon(0.07, 6), 3.0, steelWall, steelLid, 1041); fanPole.position.y = 0.2; fanNode.add(fanPole);
  const fanHead = new THREE.Group(); fanHead.position.y = 3.35; fanNode.add(fanHead);
  const fanMotor = fold(rectFP(0.46, 0.55), 0.46, (P) => { P.gradient(shade('#E4DCCB', -0.08), shade('#E4DCCB', 0.04), 0.2); P.felt(0.2); P.marks('tick', { color: C.steelD, alpha: 0.35, size: 0.05, angle: 1.57 }); }, (P) => { P.fill('#E4DCCB'); P.felt(0.2); }, 1042);
  fanMotor.position.set(0, -0.23, -0.4); fanHead.add(fanMotor);
  const R = 0.82, circle = (r, n = 28) => Array.from({ length: n }, (_, k) => { const a = (k / n) * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r]; });
  const cageBack = makeCard(circle(R), { paint: (P) => { P.fill('#E9E1CF'); P.felt(0.2); P.layer((g) => { for (const r of [0.75, 0.55, 0.35]) { g.beginPath(); g.arc(0, 0, r, 0, 7); g.arc(0, 0, r - 0.06, 0, 7, true); g.fill('evenodd'); } }, C.steelD, { depth: 0.4 }); P.layer((g) => { g.beginPath(); g.arc(0, 0, 0.16, 0, 7); g.fill(); }, '#E4DCCB', { depth: 0.6, lip: 0.3 }); P.innerShade(C.ink, { alpha: 0.25, blurPx: 4 }); }, paper: H.paper, thickness: 0.05, edgeWidth: 0.04, pxPerUnit: 64, seed: 1043, back: 'kraft', folds: [] });
  cageBack.position.z = -0.06; fanHead.add(cageBack);
  const fanSpin = new THREE.Group(); fanSpin.position.z = 0.08; fanHead.add(fanSpin);
  for (let k = 0; k < 3; k++) {
    const arm = new THREE.Group(); arm.rotation.z = k * 2.0944; fanSpin.add(arm);
    arm.add(makeCard([[-0.08, 0.1], [0.08, 0.1], [0.24, 0.45], [0.2, 0.7], [0, 0.76], [-0.18, 0.66], [-0.2, 0.4]], { paint: (P) => { P.gradient(shade(C.mint, -0.06), shade(C.mint, 0.08), 0.3); P.felt(0.15); P.layer((g) => g.fillRect(-0.2, 0.5, 0.4, 0.06), C.tealD, { depth: 0.4 }); }, paper: H.paper, thickness: 0.04, edgeWidth: 0.03, pxPerUnit: 80, seed: 1044 + k, back: 'mirror', folds: [] }));
  }
  const sector = (a0) => { const pts = []; for (let i = 0; i <= 8; i++) { const a = (a0 + 8 + (74 * i) / 8) * Math.PI / 180; pts.push([Math.cos(a) * (R - 0.1), Math.sin(a) * (R - 0.1)]); } for (let i = 8; i >= 0; i--) { const a = (a0 + 14 + (62 * i) / 8) * Math.PI / 180; pts.push([Math.cos(a) * 0.26, Math.sin(a) * 0.26]); } return pts; };
  const grille = makeCard(circle(R), { paint: (P) => { P.fill('#E9E1CF'); P.felt(0.2); P.layer((g) => { g.beginPath(); g.arc(0, 0, R, 0, 7); g.arc(0, 0, R - 0.08, 0, 7, true); g.fill('evenodd'); }, shade('#E9E1CF', -0.12), { depth: 0.5, lip: 0.3 }); P.innerShade(C.ink, { alpha: 0.2, blurPx: 3 }); }, holes: [0, 90, 180, 270].map(sector), paper: H.paper, thickness: 0.04, edgeWidth: 0.03, pxPerUnit: 80, seed: 1048, back: 'mirror', folds: [] });
  grille.position.z = 0.24; fanHead.add(grille);
  own(P2.drawnPiece((g, ink) => { g.fillStyle = ink('#E4DCCB'); D.ell(g, 0, 0.2, 0.2, 0.2); g.fillStyle = ink(C.brick, 'print'); D.ell(g, 0, 0.2, 0.09, 0.09); }, { w: 0.5, h: 0.45, name: 'fan cap' }), 1049, fanHead, 0, -0.2, 0.3, { thickness: 0.04 });
  pop(null, null, { node: fanNode, height: 4.2, x: FAN.x, z: FAN.z, level: true, order: 2.2 });

  // ---- the desks: two back-row desks side by side (Anh's on the right), one empty desk in front ----------------------
  const desk = (p, seed) => block(p.x, p.z, DESK.w, DESK.d, DESK.h, deskWall, deskLid, { order: 4, seed });
  const dA = desk(DA, 1100), dB = desk(DB, 1120), dF = desk(DF, 1140);
  // low cubicle panels on the desks' front edges (the front desk: on its back edge), pinned notes printed on them
  pop([[-1.8, 0], [1.8, 0], [1.8, 0.62], [-1.8, 0.62]], partitionPaint, { parent: dA.deck, x: 0, z: DESK.d / 2 - 0.06, order: 5 });
  pop([[-1.8, 0], [1.8, 0], [1.8, 0.62], [-1.8, 0.62]], partitionPaint, { parent: dB.deck, x: 0, z: DESK.d / 2 - 0.06, order: 5 });
  pop([[-1.8, 0], [1.8, 0], [1.8, 0.9], [-1.8, 0.9]], partitionPaint, { parent: dF.deck, x: 0, z: -DESK.d / 2 + 0.06, order: 5 });
  // a monitor: a thin plastic box (vents printed on its back) with a screen card on its face, on a neck and foot
  const screenPaint = (P) => {
    P.fill(C.ink); P.felt(0.1);
    P.layer((g) => g.fillRect(-0.6, 0.08, 1.2, 0.74), C.screen, { depth: 0.5 });
    P.layer((g) => g.fillRect(-0.6, 0.7, 1.2, 0.12), C.teal, { depth: 0.4 });                                                       // window bar
    P.layer((g) => { g.fillRect(-0.55, 0.14, 0.28, 0.5); }, shade(C.screen, -0.12), { depth: 0.4 });                                // side panel
    P.layer((g) => { for (let k = 0; k < 4; k++) g.fillRect(-0.2, 0.18 + k * 0.12, 0.7 - (k % 2) * 0.25, 0.07); }, C.lip, { depth: 0.4 });   // rows (no words)
    P.layer((g) => { for (const [x, h] of [[0.2, 0.18], [0.32, 0.28], [0.44, 0.12]]) g.fillRect(x, 0.16, 0.08, h); }, C.mustard, { depth: 0.5 });
  };
  function monitor(deck, x, z, yaw, seed, order) {
    const node = new THREE.Group();
    const foot = fold(rectFP(0.6, 0.4), 0.05, plasticWall, plasticLid, seed); node.add(foot);
    const neck = makeCard([[-0.08, 0], [0.08, 0], [0.08, 0.45], [-0.08, 0.45]], { paint: (P) => { P.fill(shade(C.plastic, -0.08)); P.felt(0.15); }, paper: H.paper, thickness: 0.06, edgeWidth: 0.03, pxPerUnit: 64, seed: seed + 1, back: 'mirror', folds: [] });
    neck.position.set(0, 0.05, -0.12); node.add(neck);
    const body = fold(rectFP(1.4, 0.14), 0.95, plasticWall, plasticLid, seed + 2); body.position.set(0, 0.38, 0); node.add(body);
    const scr = makeCard([[-0.66, 0], [0.66, 0], [0.66, 0.86], [-0.66, 0.86]], { paint: screenPaint, paper: H.paper, thickness: 0.03, edgeWidth: 0.02, pxPerUnit: 72, seed: seed + 3, back: 'kraft', folds: [] });
    scr.position.set(0, 0.42, 0.09); node.add(scr);
    return pop(null, null, { node, height: 1.35, parent: deck, x, z, yaw, level: true, order });
  }
  monitor(dA.deck, 1.0, -0.2, Math.PI + 0.3, 1160, 5.2);   // this morning his screen stands at the desk's right end
  monitor(dB.deck, -1.25, -0.25, Math.PI - 0.35, 1170, 5.2);
  monitor(dF.deck, 0.55, -0.3, 0.12, 1180, 5.2);
  // keyboards and mice (low folds), mugs, pen pots, paper stacks (layered sheets), books
  const keyLid = (P) => { const { box } = P; P.fill(C.plastic); P.felt(0.15); P.layer((g) => { for (let r = 0; r < 3; r++) for (let x = box.x0 + 0.05; x < box.x1 - 0.06; x += 0.1) g.fillRect(x, box.y0 + 0.05 + r * 0.1, 0.07, 0.07); }, shade(C.plastic, -0.15), { depth: 0.4 }); };
  const desks = [[dA, -0.05, -0.55, 0], [dB, 0.05, -0.55, 0], [dF, -0.2, 0.35, 0]];
  desks.forEach(([d, x, z], i) => {
    block(x, z, 1.05, 0.38, 0.06, plasticWall, keyLid, { parent: d.deck, order: 5.1, seed: 1200 + i });
    pop(null, null, { node: fold(ngon(0.1, 8), 0.07, plasticWall, plasticLid, 1210 + i), height: 0.07, parent: d.deck, x: x + 0.8, z, level: true, order: 5.1 });
  });
  const [mugPts, mugPaint] = P2.drawnPiece((g, ink) => { g.fillStyle = ink(C.lip); D.rect(g, -0.15, 0, 0.3, 0.36, 0.05); D.ell(g, 0.2, 0.2, 0.1, 0.1); g.fillStyle = ink(C.brick, 'print'); D.rect(g, -0.15, 0.12, 0.3, 0.06); D.rect(g, -0.15, 0.24, 0.3, 0.04); g.fillStyle = ink('#5B3A24', 'print'); D.rect(g, -0.13, 0.32, 0.26, 0.04); }, { w: 0.7, h: 0.45, name: 'mug' });
  pop(mugPts, mugPaint, { parent: dA.deck, x: -1.3, z: -0.4, order: 5.3 });
  pop(mugPts, mugPaint, { parent: dB.deck, x: 1.2, z: -0.5, yaw: 0.2, order: 5.3 });
  pop(mugPts, mugPaint, { parent: dF.deck, x: -1.25, z: 0.2, yaw: -0.15, order: 5.3 });
  const penPot = (d, x, z, col, sd) => {
    const pot = fold(ngon(0.13, 8), 0.3, boxWall(col, C.lip), (P) => { P.fill(shade(col, -0.2)); }, sd);
    const h = pop(null, null, { node: pot, height: 0.3, parent: d.deck, x, z, level: true, order: 5.3 });
    const [pp, pPaint] = P2.drawnPiece((g, ink) => { for (const [px, c, hh] of [[-0.07, C.brick, 0.42], [0.0, C.ink, 0.5], [0.07, C.mustard, 0.38]]) { g.fillStyle = ink(c); D.rect(g, px - 0.03, 0, 0.06, hh, 0.02); } g.fillStyle = ink(C.lip); D.rect(g, -0.11, 0, 0.22, 0.12); }, { w: 0.4, h: 0.6, name: 'pens' });
    pop(pp, pPaint, { parent: pot.userData.top, x: 0, z: 0, cross: true, order: 5.4 });
    return h;
  };
  penPot(dA, 1.55, 0.25, C.teal, 1220); penPot(dF, 1.4, 0.1, C.brick, 1221);
  const sheetStack = (deck, x, z, n, seed, order) => {
    for (let k = 0; k < n; k++) {
      const r = P2.rng(seed + k), w = 0.75 + r() * 0.1, hh = 0.36 - k * 0.07;
      pop([[-w / 2, 0], [w / 2, 0], [w / 2, hh], [-w / 2, hh]], (P) => { P.fill(shade(C.paper, -0.03 * k)); P.felt(0.2); P.layer((g) => { for (let y = 0.05; y < hh - 0.03; y += 0.06) g.fillRect(-w / 2, y, w, 0.02); }, C.creamD, { depth: 0.3 }); P.layer((g) => g.fillRect(-w / 2 + 0.08, hh - 0.08, 0.2, 0.06), [C.mustard, C.mint, '#E8B6B0'][k % 3], { depth: 0.5 }); }, { parent: deck, x: x + (r() - 0.5) * 0.12, z: z + k * 0.09, yaw: (r() - 0.5) * 0.2, order: order + k * 0.01 });
    }
  };
  sheetStack(dA.deck, 0.95, 0.15, 3, 1230, 5.5);
  sheetStack(dB.deck, 1.15, 0.15, 3, 1240, 5.5);
  sheetStack(dF.deck, -1.1, -0.45, 3, 1250, 5.5);
  sheetStack(null, 2.6, 4.2, 4, 1260, 8);                                                                                        // a pile on the floor near the lens
  const books = block(-1.5, -0.45, 0.9, 0.6, 0.18, boxWall(C.brick, C.lip), boxLid(C.lip, C.brick), { parent: dB.deck, order: 5.3, seed: 1270 });
  block(0.02, 0.02, 0.8, 0.5, 0.16, boxWall(C.mustard, C.tealD), boxLid(C.lip, C.mustard), { parent: books.deck, order: 5.35, seed: 1271, yaw: 0.2 });
  // the sheet that flutters in the fan's wind on the colleague's desk (pinned at its front edge by a mustard clip)
  const flapG = new THREE.Group(); flapG.position.set(-1.45, 0.02, 0.45); dB.deck.add(flapG);
  const flap = makeCard([[-0.34, 0], [0.34, 0], [0.34, 0.85], [-0.34, 0.85]], { paint: (P) => { P.fill(C.paper); P.felt(0.2); P.layer((g) => { for (let y = 0.12; y < 0.75; y += 0.09) g.fillRect(-0.26, y, 0.5 - (y * 7 % 2 < 1 ? 0.15 : 0), 0.03); }, C.creamD, { depth: 0.3 }); P.layer((g) => g.fillRect(-0.12, 0, 0.24, 0.1), C.mustard, { depth: 0.6, lip: 0.3 }); }, paper: H.paper, thickness: 0.02, edgeWidth: 0.02, pxPerUnit: 80, seed: 1280, back: 'mirror', folds: [] });
  flap.rotation.x = -Math.PI / 2; flapG.add(flap);

  // ---- the swivel chairs: a five-star base (two slotted side cards), a post, a round seat, a mesh back ----------------
  const meshPaint = (P) => {
    const { box } = P;
    P.gradient(shade(C.tealD, -0.06), shade(C.tealD, 0.08), 0.2); P.felt(0.25);
    P.layer((g) => { for (let y = box.y0 + 0.1; y < box.y1 - 0.08; y += 0.16) for (let x = box.x0 + ((Math.round(y / 0.16) % 2) ? 0.08 : 0); x < box.x1; x += 0.16) { g.beginPath(); g.moveTo(x, y - 0.06); g.lineTo(x + 0.06, y); g.lineTo(x, y + 0.06); g.lineTo(x - 0.06, y); g.closePath(); g.fill(); } }, shade(C.tealD, 0.2), { depth: 0.3 });   // the diamond mesh
    P.layer((g) => { g.beginPath(); g.rect(box.x0, box.y0, box.w, box.h); g.rect(box.x0 + 0.1, box.y0 + 0.1, box.w - 0.2, box.h - 0.2); g.fill('evenodd'); }, C.dark, { depth: 0.6, lip: 0.4 });   // frame
    P.layer((g) => g.fillRect(box.x0 + 0.1, box.y0 + 0.4, box.w - 0.2, 0.12), C.mustard, { depth: 0.5 });                     // lumbar strap
    P.innerShade(C.ink, { alpha: 0.25, blurPx: 4 });
  };
  const seatWall = (P) => { const { box } = P; P.gradient(shade(C.tealD, -0.1), shade(C.tealD, 0.04), 0.2); P.felt(0.25); P.layer((g) => g.fillRect(box.x0, box.y0, box.w, box.h * 0.3), C.dark, { depth: 0.5 }); };
  const seatLid = (P) => { P.gradient(shade(C.tealD, 0.02), shade(C.tealD, 0.12), 0.4); P.felt(0.3); P.layer((g) => { g.beginPath(); g.ellipse(0, 0, 0.36, 0.3, 0, 0, 7); g.fill(); }, shade(C.tealD, 0.16), { depth: 0.4, lip: 0.3 }); P.marks('dot', { color: C.mint, alpha: 0.35, size: 0.04, density: 0.12 }); };
  const basePiece = P2.drawnPiece((g, ink) => {
    g.fillStyle = ink(C.dark); D.poly(g, [[-0.85, 0.14], [0.85, 0.14], [0.9, 0.24], [0.12, 0.36], [-0.12, 0.36], [-0.9, 0.24]]); for (const x of [-0.78, 0, 0.78]) D.ell(g, x, 0.09, 0.1, 0.09);
    g.fillStyle = ink('#6A6470', 'print'); D.rect(g, -0.7, 0.2, 1.4, 0.05); g.fillStyle = ink(C.steel, 'print'); for (const x of [-0.78, 0, 0.78]) D.ell(g, x, 0.09, 0.04, 0.04);
  }, { w: 2.0, h: 0.5, name: 'chair base' });
  function chair(seed) {
    const node = new THREE.Group();
    for (const r of [Math.PI / 4, -Math.PI / 4]) { const m = makeCard(basePiece[0], { paint: basePiece[1], paper: H.paper, thickness: 0.06, edgeWidth: 0.03, pxPerUnit: 64, seed: seed + (r > 0 ? 0 : 1), back: 'mirror', folds: ['bottom'] }); m.rotation.y = r; node.add(m); }
    const post = fold(ngon(0.07, 6), 0.9, steelWall, steelLid, seed + 2); post.position.y = 0.3; node.add(post);
    const seat = fold(ngon(0.6, 10), 0.18, seatWall, seatLid, seed + 3); seat.position.y = SEAT - 0.18; node.add(seat);
    const stem = makeCard([[-0.1, 0], [0.1, 0], [0.1, 0.55], [-0.1, 0.55]], { paint: (P) => { P.fill(C.dark); P.felt(0.2); }, paper: H.paper, thickness: 0.06, edgeWidth: 0.03, pxPerUnit: 64, seed: seed + 4, back: 'mirror', folds: [] });
    stem.position.set(0, SEAT - 0.15, -0.6); node.add(stem);
    const back = makeCard(P2.fromDrawing((g) => D.rect(g, -0.62, 0, 1.24, 1.4, 0.32), { w: 1.4, h: 1.5, name: 'chair back' }), { paint: meshPaint, paper: H.paper, thickness: 0.08, edgeWidth: 0.04, pxPerUnit: 64, seed: seed + 5, back: 'mirror', folds: [] });
    back.position.set(0, SEAT + 0.25, -0.62); back.rotation.x = -0.08; node.add(back);
    return node;
  }
  const chairA = chair(1300), chairB = chair(1310), chairF = chair(1320);
  pop(null, null, { node: chairA, height: 2.9, x: CA.x, z: CA.z, level: true, order: 4.5 });
  pop(null, null, { node: chairB, height: 2.9, x: CB.x, z: CB.z, level: true, order: 4.5 });
  chairF.rotation.y = Math.PI - 0.25;
  pop(null, null, { node: chairF, height: 2.9, x: CF.x, z: CF.z, level: true, order: 7 });


  return { C, WALL_Z, CA, SA, chaikin, all, pop, own, thick, arc, wires, bird, BIRD_Y, clock, hourH, fanHead, fanSpin, desk, flapG, chairA, SEAT, DB, CB, WIN, FAN, SB, minH, chairB, chair };
}
