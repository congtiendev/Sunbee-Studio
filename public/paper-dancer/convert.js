// Picture -> paper doll parts, with no AI: take the background off (a transparent picture is used as it is; else the
// colour the border shows is flooded away), guess where the neck, hips and body edges are from the silhouette, and cut the
// figure into head, torso, two arms and two legs (or one block) that the dancer rig can swing about their joints.

export function loadImage(file) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
}

/** Take the background off. Returns { canvas: the figure trimmed to its box, hasAlpha }. */
export function cutOut(img, { tol = 40, maxH = 900, holes = true } = {}) {
  const s = Math.min(1, maxH / img.naturalHeight);
  const W = Math.max(8, Math.round(img.naturalWidth * s)), H = Math.max(8, Math.round(img.naturalHeight * s));
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, W, H);
  const id = g.getImageData(0, 0, W, H), d = id.data, n = W * H;
  let clear = 0; for (let i = 0; i < n; i++) if (d[i * 4 + 3] < 128) clear++;
  const hasAlpha = clear / n > 0.02;
  let keep = new Uint8Array(n);
  if (hasAlpha) { for (let i = 0; i < n; i++) keep[i] = d[i * 4 + 3] >= 128 ? 1 : 0; }
  else {
    // the background colour: the commonest colour on the picture's border
    const bins = new Map(), border = [];
    for (let x = 0; x < W; x++) { border.push(x, (H - 1) * W + x); }
    for (let y = 0; y < H; y++) { border.push(y * W, y * W + W - 1); }
    for (const p of border) { const k = ((d[p * 4] >> 4) << 8) | ((d[p * 4 + 1] >> 4) << 4) | (d[p * 4 + 2] >> 4); const e = bins.get(k) || { n: 0, r: 0, g: 0, b: 0 }; e.n++; e.r += d[p * 4]; e.g += d[p * 4 + 1]; e.b += d[p * 4 + 2]; bins.set(k, e); }
    let best = null; for (const e of bins.values()) if (!best || e.n > best.n) best = e;
    const br = best.r / best.n, bg = best.g / best.n, bb = best.b / best.n, t2 = tol * tol;
    const near = (p) => { const dr = d[p * 4] - br, dg = d[p * 4 + 1] - bg, db = d[p * 4 + 2] - bb; return dr * dr + dg * dg + db * db <= t2; };
    const bgm = new Uint8Array(n), q = new Int32Array(n); let qh = 0, qt = 0;
    for (const p of border) if (!bgm[p] && near(p)) { bgm[p] = 1; q[qt++] = p; }
    while (qh < qt) {
      const p = q[qh++], x = p % W, y = (p / W) | 0;
      if (x > 0 && !bgm[p - 1] && near(p - 1)) { bgm[p - 1] = 1; q[qt++] = p - 1; }
      if (x < W - 1 && !bgm[p + 1] && near(p + 1)) { bgm[p + 1] = 1; q[qt++] = p + 1; }
      if (y > 0 && !bgm[p - W] && near(p - W)) { bgm[p - W] = 1; q[qt++] = p - W; }
      if (y < H - 1 && !bgm[p + W] && near(p + W)) { bgm[p + W] = 1; q[qt++] = p + W; }
    }
    for (let i = 0; i < n; i++) keep[i] = bgm[i] ? 0 : 1;
    if (holes) {   // background caught inside the figure (between an arm and the body, between the legs): take the sizeable pockets out too
      const seen = new Uint8Array(n), qq = new Int32Array(n), lim = n * 0.08, small = n * 0.0015;
      for (let i = 0; i < n; i++) {
        if (bgm[i] || seen[i] || !near(i)) continue;
        let h = 0, t = 0; qq[t++] = i; seen[i] = 1;
        while (h < t) { const p = qq[h++], x = p % W, y = (p / W) | 0;
          for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) { if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const np = ny * W + nx; if (!seen[np] && !bgm[np] && near(np)) { seen[np] = 1; qq[t++] = np; } } }
        if (t > small && t < lim) for (let k = 0; k < t; k++) keep[qq[k]] = 0;
      }
    }
  }
  // keep the big pieces only (the figure and any large accessory): specks and stray bits go
  const lab = new Int32Array(n), sizes = [0], q2 = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    if (!keep[i] || lab[i]) continue;
    const id2 = sizes.length; let h = 0, t = 0; q2[t++] = i; lab[i] = id2; let cnt = 0;
    while (h < t) {
      const p = q2[h++]; cnt++; const x = p % W, y = (p / W) | 0;
      if (x > 0 && keep[p - 1] && !lab[p - 1]) { lab[p - 1] = id2; q2[t++] = p - 1; }
      if (x < W - 1 && keep[p + 1] && !lab[p + 1]) { lab[p + 1] = id2; q2[t++] = p + 1; }
      if (y > 0 && keep[p - W] && !lab[p - W]) { lab[p - W] = id2; q2[t++] = p - W; }
      if (y < H - 1 && keep[p + W] && !lab[p + W]) { lab[p + W] = id2; q2[t++] = p + W; }
    }
    sizes.push(cnt);
  }
  const big = Math.max(0, ...sizes);
  for (let i = 0; i < n; i++) if (keep[i] && sizes[lab[i]] < big * 0.06) keep[i] = 0;
  // pull the edge in one pixel (no halo of the old background), then soften it a little
  const er = new Uint8Array(n);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x; er[p] = keep[p] && x > 0 && x < W - 1 && y > 0 && y < H - 1 && keep[p - 1] && keep[p + 1] && keep[p - W] && keep[p + W] ? 1 : 0; }
  let x0 = W, x1 = -1, y0 = H, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x; let a = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const xx = x + i, yy = y + j; if (xx >= 0 && xx < W && yy >= 0 && yy < H) a += er[yy * W + xx]; }
    d[p * 4 + 3] = er[p] ? 255 : Math.round(255 * Math.max(0, a - 3) / 6) * (a > 3 ? 1 : 0);
    if (d[p * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) throw new Error('Không tách được nhân vật: thử chỉnh độ nhạy tách nền.');
  g.putImageData(id, 0, 0);
  const out = document.createElement('canvas'); out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
  out.getContext('2d', { willReadFrequently: true }).drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return { canvas: out, hasAlpha };
}

/** Guess the cuts from the silhouette. All values are fractions of the figure's height (width for tw, cx). */
export function guessCuts(fig) {
  const W = fig.width, H = fig.height, d = fig.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
  const op = (x, y) => d[(y * W + x) * 4 + 3] > 128;
  const left = new Int32Array(H), right = new Int32Array(H), width = new Float32Array(H);
  let sx = 0, sn = 0;
  for (let y = 0; y < H; y++) {
    let l = -1, r = -1; for (let x = 0; x < W; x++) if (op(x, y)) { if (l < 0) l = x; r = x; }
    left[y] = l; right[y] = r; width[y] = l < 0 ? 0 : r - l + 1;
    if (y > H * 0.15 && y < H * 0.55) for (let x = 0; x < W; x++) if (op(x, y)) { sx += x; sn++; }
  }
  const cx = sn ? sx / sn : W / 2;
  // hips: the first row, below 40 % of the height, where the middle column opens between two legs
  let hip = -1, run = 0;
  const win = Math.max(2, Math.round(W * 0.02));
  for (let y = Math.round(H * 0.42); y < H * 0.92; y++) {
    let gap = true, any = false;
    for (let x = Math.round(cx - win); x <= Math.round(cx + win); x++) if (op(x, y)) gap = false;
    for (let x = 0; x < W; x++) if (op(x, y)) any = true;
    const sides = left[y] >= 0 && left[y] < cx - win * 2 && right[y] > cx + win * 2;
    if (gap && any && sides) { run++; if (run >= H * 0.03 && hip < 0) hip = y - run; } else run = 0;
  }
  const legsGap = hip > 0; if (!legsGap) hip = Math.round(H * 0.58);
  // neck: the narrowest row between the top 12 % and the hips (smoothed over a few rows)
  let neck = Math.round(H * 0.24), min = Infinity;
  const lo = Math.round(H * 0.12), hi = Math.min(Math.round(H * 0.42), hip - Math.round(H * 0.1));
  for (let y = lo; y < hi; y++) { let s = 0; for (let k = -3; k <= 3; k++) s += width[Math.min(H - 1, Math.max(0, y + k))]; if (s < min) { min = s; neck = y; } }
  // the body's width: the stretch between the legs just under the hips, else a fifth of the width
  let tw = W * 0.2;
  if (legsGap) { const y = Math.min(H - 1, hip + Math.round(H * 0.06)); if (left[y] >= 0) tw = Math.min(W * 0.45, Math.max(W * 0.12, (right[y] - left[y]) / 2)); }
  {   // better: the slit between each arm and the body, where one shows (columns that are clear down the torso)
    const r0 = Math.round(neck + 0.12 * H), r1 = Math.round(hip - 0.06 * H), found = [];
    if (r1 > r0 + 4) for (const step of [-1, 1]) for (let x = Math.round(cx); x >= 0 && x < W; x += step) {
      let clear = 0; for (let y = r0; y < r1; y++) if (!op(x, y)) clear++;
      if (clear / (r1 - r0) > 0.8) { const dd = Math.abs(x - cx); if (dd > W * 0.08 && dd < W * 0.48) found.push(dd); break; }
    }
    if (found.length) tw = found.reduce((a, b) => a + b, 0) / found.length - 1;
  }
  return { cx: cx / W, neck: neck / H, shoulder: Math.min(hip / H - 0.1, neck / H + 0.05), hip: hip / H, knee: (hip / H + 1) / 2, tw: tw / W, legsGap };
}

// ---- cutting ---------------------------------------------------------------------------------------------------------
const lumOf = (d, i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];

/** Keep the main body of a mask: its largest piece and any piece over 15 % of that (specks and stray bits go). */
function cleanMask(m, W, H) {
  const lab = new Int32Array(W * H), sizes = [0], q = new Int32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    if (!m[i] || lab[i]) continue;
    const id = sizes.length; let h = 0, t = 0, cnt = 0; q[t++] = i; lab[i] = id;
    while (h < t) { const p = q[h++]; cnt++; const x = p % W;
      if (x > 0 && m[p - 1] && !lab[p - 1]) { lab[p - 1] = id; q[t++] = p - 1; }
      if (x < W - 1 && m[p + 1] && !lab[p + 1]) { lab[p + 1] = id; q[t++] = p + 1; }
      if (p >= W && m[p - W] && !lab[p - W]) { lab[p - W] = id; q[t++] = p - W; }
      if (p < W * H - W && m[p + W] && !lab[p + W]) { lab[p + W] = id; q[t++] = p + W; } }
    sizes.push(cnt);
  }
  const big = Math.max(0, ...sizes), out = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) if (m[i] && sizes[lab[i]] >= big * 0.15) out[i] = 1;
  return out;
}

/** A part from a mask: a trimmed canvas of the figure's pixels under it. */
function buildPart(m0, src, W, H, tidy = true) {
  const m = tidy ? cleanMask(m0, W, H) : m0;
  let x0 = W, x1 = -1, y0 = H, y1 = -1, cnt = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (m[y * W + x]) { cnt++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (cnt < 40) return null;
  const w = x1 - x0 + 1, h = y1 - y0 + 1, c = document.createElement('canvas'); c.width = w; c.height = h;
  const cg = c.getContext('2d'), od = cg.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = (y + y0) * W + (x + x0); if (m[p]) { const a = p * 4, b = (y * w + x) * 4; od.data[b] = src[a]; od.data[b + 1] = src[a + 1]; od.data[b + 2] = src[a + 2]; od.data[b + 3] = src[a + 3]; } }
  cg.putImageData(od, 0, 0);
  return { canvas: c, x0, y0, w, h, mask: m };
}

/** Eyes and mouth in the head: dark blobs that sit inside the face (not on its outline or the hair). They are painted out of
 *  the head and come back as small separate cards that can blink, look about and talk. Returns null when they are not found. */
function findFace(head, W, H, src) {
  const w = head.w, h = head.h, id = head.canvas.getContext('2d').getImageData(0, 0, w, h), d = id.data, n = w * h;
  const dark = new Uint8Array(n), opaque = new Uint8Array(n);
  for (let i = 0; i < n; i++) { opaque[i] = d[i * 4 + 3] > 128 ? 1 : 0; dark[i] = opaque[i] && lumOf(d, i * 4) < 95 ? 1 : 0; }
  // blobs of dark pixels; one that touches the silhouette (outline, hair) is not a feature
  const lab = new Int32Array(n), blobs = [], q = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    if (!dark[i] || lab[i]) continue;
    const bid = blobs.length + 1; let hq = 0, t = 0, x0 = w, x1 = 0, y0 = h, y1 = 0, edge = false, cnt = 0; q[t++] = i; lab[i] = bid;
    while (hq < t) { const p = q[hq++], x = p % w, y = (p / w) | 0; cnt++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;   // the head is cut at the neck: running off its canvas is not touching its outline
        if (!opaque[ny * w + nx]) { edge = true; continue; }
        const np = ny * w + nx; if (dark[np] && !lab[np]) { lab[np] = bid; q[t++] = np; } } }
    blobs.push({ id: bid, x0, x1, y0, y1, cnt, edge, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, bw: x1 - x0 + 1, bh: y1 - y0 + 1 });
  }
  const area = opaque.reduce((a, b) => a + b, 0);
  const cand = blobs.filter((b) => !b.edge && b.cnt > area * 0.0006 && b.cnt < area * 0.05 && b.cy > h * 0.25 && b.cy < h * 0.92 && b.cx > w * 0.15 && b.cx < w * 0.85);
  let pair = null, score = 0;
  for (let i = 0; i < cand.length; i++) for (let j = i + 1; j < cand.length; j++) {
    const a = cand[i], b = cand[j]; if (a.cx > b.cx) continue;
    const ratio = Math.min(a.cnt, b.cnt) / Math.max(a.cnt, b.cnt), dy = Math.abs(a.cy - b.cy) / h, gap = (b.cx - a.cx) / w;
    if (ratio < 0.5 || dy > 0.08 || gap < 0.12 || gap > 0.6) continue;
    const sc = (a.cnt + b.cnt) * ratio * (1 - dy * 4); if (sc > score) { score = sc; pair = [a, b]; }
  }
  if (!pair) return null;
  const eyeY = (pair[0].cy + pair[1].cy) / 2, midX = (pair[0].cx + pair[1].cx) / 2, eh = Math.max(pair[0].bh, pair[1].bh);
  let mouth = null;
  for (const b of cand) if (b !== pair[0] && b !== pair[1] && b.cy > eyeY + eh * 0.8 && Math.abs(b.cx - midX) < w * 0.25 && (!mouth || b.cnt > mouth.cnt)) mouth = b;
  const grow = (b) => {   // the blob, plus what is enclosed in it (a highlight in an eye), plus a pixel of soft edge
    const x0 = Math.max(0, b.x0 - 2), y0 = Math.max(0, b.y0 - 2), bw = Math.min(w, b.x1 + 3) - x0, bh = Math.min(h, b.y1 + 3) - y0;
    const m = new Uint8Array(bw * bh), out = new Uint8Array(bw * bh), qq = [];
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) m[y * bw + x] = lab[(y + y0) * w + x + x0] === b.id ? 1 : 0;
    for (let x = 0; x < bw; x++) for (const y of [0, bh - 1]) if (!m[y * bw + x] && !out[y * bw + x]) { out[y * bw + x] = 1; qq.push(y * bw + x); }
    for (let y = 0; y < bh; y++) for (const x of [0, bw - 1]) if (!m[y * bw + x] && !out[y * bw + x]) { out[y * bw + x] = 1; qq.push(y * bw + x); }
    while (qq.length) { const p = qq.pop(), x = p % bw, y = (p / bw) | 0; for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) if (nx >= 0 && ny >= 0 && nx < bw && ny < bh && !m[ny * bw + nx] && !out[ny * bw + nx]) { out[ny * bw + nx] = 1; qq.push(ny * bw + nx); } }
    const full = new Uint8Array(bw * bh); for (let i = 0; i < full.length; i++) full[i] = out[i] ? 0 : 1;
    const dil = new Uint8Array(bw * bh);   // one pixel wider, for the cut
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { let on = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const xx = x + i, yy = y + j; if (xx >= 0 && yy >= 0 && xx < bw && yy < bh && full[yy * bw + xx]) on = 1; } dil[y * bw + x] = on; }
    return { x0, y0, bw, bh, mask: dil };
  };
  const feats = {};
  for (const [name, b] of [['eyeL', pair[0]], ['eyeR', pair[1]], ['mouth', mouth]]) {
    if (!b) continue;
    const g = grow(b), c = document.createElement('canvas'); c.width = g.bw; c.height = g.bh;
    const cg = c.getContext('2d'), od = cg.createImageData(g.bw, g.bh); let sr = 0, sg = 0, sb = 0, sn = 0;
    for (let y = 0; y < g.bh; y++) for (let x = 0; x < g.bw; x++) if (g.mask[y * g.bw + x]) { const a = ((y + g.y0) * w + x + g.x0) * 4, o = (y * g.bw + x) * 4; od.data.set([d[a], d[a + 1], d[a + 2], 255], o); if (lumOf(d, a) < 120) { sr += d[a]; sg += d[a + 1]; sb += d[a + 2]; sn++; } }
    cg.putImageData(od, 0, 0);
    // paint the feature out of the head with the colour around it
    let rr = 0, rg = 0, rb = 0, rn = 0;
    for (let y = -4; y < g.bh + 4; y++) for (let x = -4; x < g.bw + 4; x++) { const xx = x + g.x0, yy = y + g.y0; if (xx < 0 || yy < 0 || xx >= w || yy >= h || !opaque[yy * w + xx]) continue; const inside = x >= 0 && y >= 0 && x < g.bw && y < g.bh && g.mask[y * g.bw + x]; if (inside) continue; const a = (yy * w + xx) * 4; if (lumOf(d, a) < 110) continue; rr += d[a]; rg += d[a + 1]; rb += d[a + 2]; rn++; }
    const fill = rn ? [rr / rn, rg / rn, rb / rn] : [240, 205, 170];
    for (let y = 0; y < g.bh; y++) for (let x = 0; x < g.bw; x++) if (g.mask[y * g.bw + x]) { const o = ((y + g.y0) * w + x + g.x0) * 4; d[o] = fill[0]; d[o + 1] = fill[1]; d[o + 2] = fill[2]; }
    feats[name] = { canvas: c, x0: head.x0 + g.x0, y0: head.y0 + g.y0, w: g.bw, h: g.bh, ink: sn ? [sr / sn, sg / sn, sb / sn] : [40, 25, 20] };
  }
  head.canvas.getContext('2d').putImageData(id, 0, 0);
  return feats;
}

/** Cut the figure into parts. cuts: { cx, neck, shoulder, hip, knee, tw } (fractions), oneLeg: legs as one block, face: look for eyes + mouth.
 *  Returns { head, torso, arms: [{ side, up, lo, sh, el, rest }], legs: [{ side, up, lo, hip, knee }], face, W, H, cx, hip } (joints in figure pixels). */
export function cutParts(fig, cuts, { oneLeg = false, face = true, underlay = null, ext = 0, armMask = null } = {}) {
  const W = fig.width, H = fig.height, src = fig.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
  const cx = cuts.cx * W, neck = cuts.neck * H, hip = cuts.hip * H, tw = cuts.tw * W, drop = H * 0.08, ov = H * 0.02, shoulderY = cuts.shoulder * H;
  const names = ['head', 'torso', 'armL', 'armR', 'legL', 'legR'];
  const mask = Object.fromEntries(names.map((k) => [k, new Uint8Array(W * H)]));
  const inCol = (x) => Math.abs(x - cx) <= tw;
  const am = armMask ? armMask.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data : null;   // the arms as the model outlined them
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (src[(y * W + x) * 4 + 3] <= 8) continue;
    const p = y * W + x, side = x < cx ? 'L' : 'R', legSide = oneLeg ? 'L' : side;
    let main;
    if (y < neck) main = 'head';
    else if (am && y >= neck && y < hip + drop && am[p * 4] > 128) main = 'arm' + side;
    else if (am && y >= neck && y < hip + drop && !inCol(x)) continue;                  // not the arm, not the body: a leftover, dropped
    else if (y < hip + drop) main = !inCol(x) ? 'arm' + side : y < hip ? 'torso' : 'leg' + legSide;
    else main = 'leg' + legSide;
    mask[main][p] = 1;
    if (y >= neck - ov && y < neck && inCol(x)) mask.torso[p] = 1;                  // the torso reaches up behind the head
    if (y >= hip - ov && y < hip && inCol(x)) mask['leg' + legSide][p] = 1;          // the legs reach up behind the torso
  }
  const out = { W, H, cx, hip, neck, arms: [], legs: [], face: null };
  out.head = buildPart(mask.head, src, W, H);
  if (underlay) {   // the torso from the picture the models completed (the body behind the arms painted in), a little wider than the column
    const ud = underlay.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data, tm = new Uint8Array(W * H), e = tw + ext * W;
    for (let y = Math.max(0, Math.floor(neck - ov)); y < hip; y++) for (let x = 0; x < W; x++) if (Math.abs(x - cx) <= e && ud[(y * W + x) * 4 + 3] > 128) tm[y * W + x] = 1;
    out.torso = buildPart(tm, ud, W, H);
  } else out.torso = buildPart(mask.torso, src, W, H);
  if (out.head && face) out.face = findFace(out.head, W, H, src);
  // arms: two segments, split halfway along the arm (from the shoulder joint to its farthest point)
  for (const [side, sx] of [['L', cx - tw], ['R', cx + tw]]) {
    const whole = buildPart(mask['arm' + side], src, W, H); if (!whole) continue;
    let far = 0, fx = sx, fy = shoulderY + 1;
    for (let y = whole.y0; y < whole.y0 + whole.h; y += 2) for (let x = whole.x0; x < whole.x0 + whole.w; x += 2) if (whole.mask[y * W + x]) { const dd = (x - sx) ** 2 + (y - shoulderY) ** 2; if (dd > far) { far = dd; fx = x; fy = y; } }
    const L = Math.sqrt(far), ax = (fx - sx) / (L || 1), ay = (fy - shoulderY) / (L || 1);
    const tOf = (x, y) => ((x - sx) * ax + (y - shoulderY) * ay) / (L || 1);
    let ex = sx + (fx - sx) / 2, ey = shoulderY + (fy - shoulderY) / 2, en = 0, exs = 0, eys = 0;
    for (let y = whole.y0; y < whole.y0 + whole.h; y++) for (let x = whole.x0; x < whole.x0 + whole.w; x++) if (whole.mask[y * W + x] && Math.abs(tOf(x, y) - 0.5) < 0.04) { exs += x; eys += y; en++; }
    if (en) { ex = exs / en; ey = eys / en; }
    const rest = (jx, jy, tx, ty) => Math.min(Math.PI, Math.max(0, Math.atan2(Math.abs(tx - jx), ty - jy)));
    if (L < H * 0.12) { out.arms.push({ side, up: whole, lo: null, sh: [sx, shoulderY], el: [ex, ey], rest: rest(sx, shoulderY, fx, fy) }); continue; }
    const up = new Uint8Array(W * H), lo = new Uint8Array(W * H);
    for (let y = whole.y0; y < whole.y0 + whole.h; y++) for (let x = whole.x0; x < whole.x0 + whole.w; x++) { const p = y * W + x; if (!whole.mask[p]) continue; const t = tOf(x, y); if (t < 0.56) up[p] = 1; if (t >= 0.5) lo[p] = 1; }
    out.arms.push({ side, up: buildPart(up, src, W, H), lo: buildPart(lo, src, W, H), sh: [sx, shoulderY], el: [ex, ey], rest: rest(sx, shoulderY, ex, ey) });
  }
  // legs: a thigh and a shin split at the knee row (or one block)
  const kneeY = (cuts.knee ?? (cuts.hip + 1) / 2) * H;
  for (const side of oneLeg ? ['L'] : ['L', 'R']) {
    const whole = buildPart(mask['leg' + side], src, W, H); if (!whole) continue;
    let sum = 0, n = 0;
    for (let y = whole.y0; y < whole.y0 + Math.max(3, whole.h * 0.08); y++) for (let x = whole.x0; x < whole.x0 + whole.w; x++) if (whole.mask[y * W + x]) { sum += x; n++; }
    const hx = oneLeg ? cx : n ? sum / n : whole.x0 + whole.w / 2;
    if (oneLeg || kneeY < whole.y0 + whole.h * 0.2 || kneeY > whole.y0 + whole.h * 0.9) { out.legs.push({ side: oneLeg ? 'O' : side, up: whole, lo: null, hip: [hx, hip], knee: [hx, kneeY] }); continue; }
    let ks = 0, kn = 0;
    for (let y = Math.round(kneeY) - 2; y <= Math.round(kneeY) + 2; y++) for (let x = whole.x0; x < whole.x0 + whole.w; x++) if (whole.mask[y * W + x]) { ks += x; kn++; }
    const up = new Uint8Array(W * H), lo = new Uint8Array(W * H);
    for (let y = whole.y0; y < whole.y0 + whole.h; y++) for (let x = whole.x0; x < whole.x0 + whole.w; x++) { const p = y * W + x; if (!whole.mask[p]) continue; if (y < kneeY + ov) up[p] = 1; if (y >= kneeY) lo[p] = 1; }
    out.legs.push({ side, up: buildPart(up, src, W, H), lo: buildPart(lo, src, W, H), hip: [hx, hip], knee: [kn ? ks / kn : hx, kneeY] });
  }
  return out;
}
