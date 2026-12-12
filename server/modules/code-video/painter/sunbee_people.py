"""Sunbee people — one shared figure builder for every character and every action, drawn only by code on the
cartoon painter (`cartoon.Cartoon`). The look is the one the user approved on 11/12/2026 (a man and a bride drawn one
by one, then made shared): a character is a description (build, skin, hair, face, costume); an action is only parameters, written per shot
from the script and storyboard — nothing about a pose is fixed:

  draw(c, x, y, h, who, act)   act = {
      stance: 'even' | 'rest' | 'rest_l' | 'wide'      which leg takes the weight
      hip, lean, shoulders, slump                        balance (pelvis over the weight leg, chest, shoulder slope, drop)
      tilt (degrees), nod                                head turned about the neck, head bowed
      r, l: an arm — a named shortcut from ARMS ('wave', 'hip'…), or a dict:
            {'like': 'wave', ...any key overridden}      start from a shortcut, change what the shot needs
            {'reach': (x, y), 'hand': 'open', 'ax': (dx, dy), 'elbow': (ex, ey), 'hold': 'phone'}
                                                         the wrist goes to (x, y) (figure units, x to the viewer's right,
                                                         feet at y=0), the elbow found by two-bone IK on the `elbow` side
      look: (-1..1, -1..1) or look_at: (x, y)            where the eyes look (a point: another character, a thing)
      eye, brow, mouth                                   the expression
  }

  figure(c, x, y, s, who, mood='smile', facing='front', pose='stand', **act) -> (head_x, head_y, head_h)
      the figures contract (a video's figures.py): s × ADULT_PX tall; mood / facing / pose mapped by MOODS / FACINGS /
      POSES, then any act key above on top (a shot's own arm, gaze, balance). Not drawn yet: sitting legs ('sit' is
      drawn standing) and profile / back views ('left'/'right' turn the head and eyes, 'back' is drawn from the front).

A character is a dict like the CHARACTERS entries (written from the roster): build ('man' | 'woman'), skin, skin_sh,
hair (a HAIRS key) with hair_c / hair_sh / hair_hi, glasses, blush, brow, lashes, costume (a COSTUMES key) and the
colours that costume reads. A look the module lacks (another hairstyle, an outfit) is written in the figures module
on the same Fig calls (F.m_poly / m_tube / m_ell masks, F.paint(mask, colour, shade=…)) and added to HAIRS / COSTUMES
under a new key with the same parts (behind / back / front; lower / upper / sleeve).

What follows from the joints is worked out, never named per pose: a raised arm (elbow out, hand above it) pulls the
shirt from the armpit; a hand at the face or hair is drawn after the head; a fist at the waist's side bunches the cloth.

Units: figure height 1 = top of the hair (≈ -0.955) to the soles (0); x to the viewer's right, y down.
side -1 = the character's right (viewer's left), side +1 = the character's left.

Rules this builder keeps (one place for each):
  balance    the pelvis moves over the weight leg, the shoulder line slopes, slump drops/raises the shoulders, the
             head turns about the neck and bows (the face's features move down on the head).
  legs       the weight leg straight under the body, the free leg's knee eased in and its foot turned out.
  arms       shoulder → elbow → wrist as one smooth tube that grows out under the shoulder line (no knob, no hinge).
  hand       one template: palm wider at the knuckles, four fingers of three joints (the little finger curls most,
             spread unevenly), a thumb from a fleshy base; fingers together are one mitten split by thin lines,
             spread fingers are shapes of their own; a fist is a block with four knuckles and the thumb across;
             pointing is seen from the side.
  depth      held things lie between the palm and the fingers; outlines hidden by what is in front are not drawn.
  lines      one heavy line round the whole figure (and round the gaps it closes), light lines only where a part lies
             in front of another, none where the arm grows out of the shoulder.
  cloth      folds only where something pulls (see above), the shirt tucked in, a soft fold at the knee, the break
             over the shoe, a crease on a rolled sleeve, a crease inside a bare bent elbow.
  face       plain cartoon eyes (no anime) under a flat upper lid, one catch-light, moved to what is looked at; a nose.
"""
import numpy as np, cv2
from cartoon import Cartoon, shift

INK_DARK = '#2b1a14'
MOUTH, TONGUE = '#b53b3b', '#ec7f7f'


def cr(pts, closed=True, n=10):
    P = np.asarray(pts, np.float64)
    Q = np.vstack([P[-1:], P, P[:2]]) if closed else np.vstack([P[:1], P, P[-1:]])
    out = []
    for i in range(1, len(Q) - 2):
        p0, p1, p2, p3 = Q[i - 1], Q[i], Q[i + 1], Q[i + 2]
        for t in np.linspace(0, 1, n, endpoint=False):
            t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    if not closed:
        out.append(P[-1])
    return np.array(out, np.float64)


def rot2(v, a):
    ca, sa = np.cos(a), np.sin(a)
    return np.array([v[0] * ca - v[1] * sa, v[0] * sa + v[1] * ca])


def unit(v):
    v = np.asarray(v, float)
    return v / max(1e-9, np.hypot(*v))


# ================================================================================================ drawing core
class Fig:
    """unit coordinates → canvas; masks; paint with deferred outlines (see `lines` in the module doc)"""

    def __init__(self, c, x, y, h, f=1):
        self.c, self.x, self.y, self.h, self.f = c, x, y, h, f
        self.lw = max(1.4, 0.0062 * h)
        self.iw = max(0.9, 0.0030 * h)
        self.rot = None       # (angle, pivot): the head's tilt
        self.fy = 0.0         # the face's features moved down: the head bowed
        self.warp = None      # the body's balance
        self.parts = None

    def begin(self):
        self.parts = []

    def finish(self):
        parts, self.parts = self.parts, None
        if not parts:                              # nothing of it on the canvas (wholly outside the frame)
            self.silhouette = np.zeros(self.c.YY.shape, bool)
            return
        sil = np.zeros(parts[0][0].shape, bool)
        for m, w, hide in parts:
            sil |= m
        k = max(3, int(self.lw * 1.6)) | 1
        kd = int(self.lw * 0.75) * 2 + 1
        box = self.roi(sil, k + kd + 4)            # all of it is done round the figure, not over the whole frame
        if box is None:
            self.silhouette = sil
            return
        sr = sil[box]
        inner = cv2.erode(sr.astype(np.uint8), np.ones((k, k), np.uint8)).astype(bool)
        cover = np.zeros_like(sr)
        for m, w, hide in reversed(parts):
            vis = inner & ~cover
            if hide is not None:
                vis &= ~hide[box].astype(bool)
            nv = np.ones(sil.shape, bool)
            nv[box] = ~vis
            self.outline_of(m, min(w, self.lw * 0.66), nv)
            cover |= m[box]
        self.outline_of(sil, self.lw * 1.35)
        self.silhouette = np.zeros(sil.shape, bool)   # the figure's own cut-out: its silhouette and the outline round it
        self.silhouette[box] = cv2.dilate(sr.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (kd, kd))).astype(bool)
        cs, _ = cv2.findContours(sr.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        filled = np.zeros(sr.shape, np.uint8); cv2.drawContours(filled, cs, -1, 1, -1)
        holes_r = filled.astype(bool) & ~sr
        if holes_r.any():
            holes = np.zeros(sil.shape, bool)
            holes[box] = holes_r
            self.outline_of(holes, self.lw * 1.15)

    def rp(self, p):
        if not self.rot:
            return np.array(p, float)
        a, piv = self.rot
        return np.array(piv) + rot2(np.array(p, float) - np.array(piv), a)

    def P(self, pts):
        pts = np.asarray(pts, np.float64).reshape(-1, 2)
        if self.fy:
            pts = pts + np.array([0.0, self.fy])
        if self.rot:
            pts = np.array([self.rp(p) for p in pts])
        if self.warp is not None:
            pts = self.warp(pts, bool(self.rot))
        return np.stack([self.x + pts[:, 0] * self.h * self.f, self.y + pts[:, 1] * self.h], 1).astype(np.float32)

    def blank(self):
        return np.zeros((self.c.H, self.c.W), np.uint8)

    def m_poly(self, pts, smooth=True):
        m = self.blank()
        cv2.fillPoly(m, [np.round(self.P(cr(pts) if smooth else pts)).astype(np.int32)], 1)
        return m

    def m_tube(self, joints, radii):
        m = self.blank()
        J, R = np.asarray(joints, np.float64), np.asarray(radii, np.float64)
        for i in range(len(J) - 1):
            for t in np.linspace(0, 1, 30):
                p, r = J[i] * (1 - t) + J[i + 1] * t, R[i] * (1 - t) + R[i + 1] * t
                q = self.P([p])[0]
                cv2.circle(m, (int(round(q[0])), int(round(q[1]))), max(1, int(round(r * self.h))), 1, -1)
        return m

    def m_ell(self, cx, cy, rx, ry, ang=0.0):
        t = np.linspace(0, 2 * np.pi, 36, endpoint=False)
        pts = [(cx + rx * np.cos(a) * np.cos(ang) - ry * np.sin(a) * np.sin(ang),
                cy + rx * np.cos(a) * np.sin(ang) + ry * np.sin(a) * np.cos(ang)) for a in t]
        return self.m_poly(pts, smooth=False)

    def roi(self, m, pad):
        """the slice of the canvas round a mask's pixels, `pad` px wider on every side (None: the mask is empty) — the
        figure's work is done there, not over the whole frame"""
        x, y, w, h = cv2.boundingRect(m.view(np.uint8) if m.dtype == bool else m.astype(np.uint8, copy=False))
        if w == 0 or h == 0:
            return None
        pad = int(np.ceil(pad))
        return (slice(max(0, y - pad), min(m.shape[0], y + h + pad)), slice(max(0, x - pad), min(m.shape[1], x + w + pad)))

    def paint(self, m, colour, shade=None, off=(0.016, 0.006), soft=0.010, outline=True, alpha=1.0, width=None, hide=None):
        dx, dy = off[0] * self.h * self.f, off[1] * self.h
        sig = max(0.6, soft * self.h)
        box = self.roi(m, 6 + (abs(dx) + abs(dy) + 4 * sig if shade else 0))
        full = np.zeros(m.shape, bool)
        if box is None:
            return full
        r = (cv2.GaussianBlur(m[box].astype(np.float32), (0, 0), 1.0) > 0.5)
        if not r.any():
            return full
        cs0, _ = cv2.findContours(r.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        solid = np.zeros(r.shape, np.uint8); cv2.drawContours(solid, cs0, -1, 1, -1)
        gaps = solid.astype(bool) & ~r             # pinholes are filled; a real gap (an arm bent back on itself) stays open
        n, lab, st, _ = cv2.connectedComponentsWithStats(gaps.astype(np.uint8))
        for i in range(1, n):
            if st[i, cv2.CC_STAT_AREA] < (self.lw * 3) ** 2:
                r = r | (lab == i)
        full[box] = r
        M = np.zeros(m.shape, np.float32)
        M[box] = r
        self.c.fill(M * alpha if alpha != 1 else M, colour, slop=0, wander=0, drift=0.0, knock=alpha >= 1)
        if shade:                                    # light from the upper left, airbrushed, kept inside the shape
            Mr = M[box]
            S = Mr * (1 - shift(Mr, -dx, -dy))
            S = cv2.GaussianBlur(S, (0, 0), sig) * Mr
            Sf = np.zeros(m.shape, np.float32)
            Sf[box] = np.clip(S * 1.6, 0, 1)
            self.c.fill(Sf, shade, slop=0, wander=0, drift=0, knock=False, kind='shade')
        if outline:
            if self.parts is not None:
                self.parts.append((full, width or self.lw, hide))
            else:
                self.outline_of(full, width or self.lw, hide)
        return full

    def outline_of(self, m, width, hide=None):
        box = self.roi(m, 2)
        if box is None:
            return
        oy, ox = box[0].start, box[1].start
        H = None if hide is None else cv2.erode(hide[box].astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool)
        cs, _ = cv2.findContours(np.ascontiguousarray(m[box]).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE,
                                 offset=(ox, oy))
        for cc in cs:
            qi = cc.reshape(-1, 2)
            if len(qi) < 10:
                continue
            vis = np.ones(len(qi), bool) if H is None else ~H[qi[:, 1] - oy, qi[:, 0] - ox]
            sg = max(1.5, 0.004 * self.h)
            pad = int(sg * 3) + 1
            qq = np.vstack([qi[-pad:], qi, qi[:pad]]).astype(np.float32)
            k1 = cv2.getGaussianKernel(2 * pad + 1, sg).ravel()
            q = np.stack([np.convolve(qq[:, 0], k1, 'same'), np.convolve(qq[:, 1], k1, 'same')], 1)[pad:-pad]
            if vis.all():
                self.c.outline(q[::2].astype(np.float32), width, 0.0, taper=(2, 3), jitter=0.0, press=0.0, rough=False, smooth=True)
                continue
            k = int(np.argmin(vis)); q, vis = np.roll(q, -k, 0), np.roll(vis, -k)
            run = []
            for p, v in list(zip(q, vis)) + [(None, False)]:
                if v:
                    run.append(p)
                else:
                    if len(run) > 6:
                        self.c.line(np.array(run[::2], np.float32), width, taper=(3, 3), jitter=0, press=0.0, rough=False, smooth=True)
                    run = []

    def ink(self, pts, w=None, taper=(2, 4)):
        Q = self.P(cr(pts, closed=False, n=8) if len(pts) > 2 else pts)
        self.c.line(Q, w or self.iw, taper=taper, jitter=0.0, press=0.0, rough=False, smooth=False)

    def soft(self, m, colour, sigma, strength=1.0, kind='shade'):
        sg = max(0.6, sigma * self.h)
        box = self.roi(m, 4 * sg + 2)
        if box is None:
            return
        A = np.zeros(m.shape, np.float32)
        A[box] = np.clip(cv2.GaussianBlur(m[box].astype(np.float32), (0, 0), sg) * strength, 0, 1)
        self.c.fill(A, colour, slop=0, wander=0, drift=0, knock=False, kind=kind)


# ================================================================================================ hand template
# per kind: palm length, palm half-width, finger spread (rad), curl per joint (rad, + toward the palm), thumb angle, thumb curl
HANDS = {'wave': (0.040, 0.020, 0.25, 0.0, 1.10, 0.05),
         'open': (0.040, 0.020, 0.25, 0.0, 1.10, 0.05),
         'palm_up': (0.042, 0.020, 0.05, 0.10, 0.70, 0.15),
         'flat': (0.044, 0.020, 0.02, 0.0, 0.22, 0.05),
         'rest': (0.044, 0.020, 0.02, 0.14, 0.30, 0.10),
         'hang': (0.044, 0.019, 0.03, 0.16, 0.30, 0.10),
         'fist': (0.040, 0.021, 0.0, 0.0, 0.40, 0.30),
         'claw': (0.040, 0.020, 0.14, 0.40, 0.45, 0.20)}


def hand(F, W, ax, kind, side):
    """→ (palm mask, lines, finger masks drawn after anything held). The one hand every pose uses."""
    if kind == 'point':
        return point_hand(F, W, ax)
    ax = unit(ax)
    if kind == 'palm_up':                          # palm up: the thumb is on top
        side = -side
    nx = np.array([-ax[1], ax[0]]) * side
    K = 1.22
    L = lambda a, b: W + ax * a * K + nx * b * K
    tube = lambda J, R: F.m_tube(J, [r * K * 1.08 for r in R])
    m = F.blank(); lines = []; fingers = []
    pl, pw, spread, curl, th_a, th_c = HANDS[kind]
    m |= F.m_poly([L(-0.002, -pw * 0.80), L(pl * 0.55, -pw * 1.02), L(pl, -pw * 0.98), L(pl + 0.004, 0.0), L(pl, pw * 0.98),
                   L(pl * 0.45, pw * 1.05), L(-0.002, pw * 0.80)])
    lens = [0.037, 0.041, 0.038, 0.030]            # index, middle, ring, little
    if kind in ('wave', 'open', 'palm_up'):
        lens = [l * (1.12 if kind == 'palm_up' else 1.22) for l in lens]
    bs = [0.0145, 0.0048, -0.0048, -0.0140]
    rad = [0.0056, 0.0059, 0.0056, 0.0050]
    tips = []
    if kind == 'fist':                             # a round block, four knuckles on top, the thumb across
        m = F.blank()
        m |= F.m_poly([L(-0.002, -pw * 0.80), L(0.020, -pw * 1.05), L(0.040, -pw * 1.0), L(0.050, -pw * 0.55), L(0.052, 0.0),
                       L(0.050, pw * 0.55), L(0.040, pw * 1.02), L(0.018, pw * 1.08), L(-0.002, pw * 0.80)])
        for k in range(4):
            m |= tube([L(0.044, bs[k]), L(0.050, bs[k])], [rad[k] * 1.05, rad[k] * 1.0])
        for k in range(3):
            mid = (bs[k] + bs[k + 1]) / 2
            lines.append([L(0.054, mid), L(0.040, mid)])
        lines.append([L(0.040, -pw * 0.95), L(0.037, 0.0), L(0.040, pw * 0.7)])
        t0 = L(0.008, pw * 0.95)
        m |= tube([t0, L(0.024, pw * 0.85), L(0.036, pw * 0.35)], [0.0066, 0.0060, 0.0050])
        lines.append([L(0.020, pw * 0.55), L(0.032, pw * 0.20), L(0.038, pw * 0.05)])
        return m, lines, fingers
    fan = [1.35, 0.30, -0.55, -1.45] if spread > 0.12 else [1.5, 0.5, -0.5, -1.5]
    curls = [0.75, 1.0, 1.2, 1.45]                 # the little finger curls most
    lift = [0.05, 0.0, 0.07, 0.15] if spread > 0.12 else [0.0] * 4
    for k in range(4):
        d = rot2(ax, fan[k] * spread * side)
        J = [L(pl - 0.003, bs[k])]; seg = [0.46, 0.32, 0.22]
        for j in range(3):
            d = rot2(d, (curl * curls[k] + lift[k]) * side * (1.0 if j else 0.6))
            J.append(J[-1] + d * lens[k] * seg[j] * K)
        if spread > 0.12:
            fingers.append(tube(J, [rad[k] * 0.95, rad[k] * 0.92, rad[k] * 0.86, rad[k] * 0.80]))
            n1 = np.array([-d[1], d[0]])
            lines.append([J[1] - n1 * rad[k] * 0.6 * K, J[1] + n1 * rad[k] * 0.6 * K])
        else:
            m |= tube(J, [rad[k] * 1.0, rad[k] * 1.0, rad[k] * 0.96, rad[k] * 0.90])
        tips.append(J)
    if spread <= 0.12:                             # lines between the fingers, from the tips two-thirds down
        for k in range(3):
            A, B = tips[k], tips[k + 1]
            mid = [(A[j] + B[j]) / 2 for j in range(4)]
            lines.append([mid[1] + (mid[2] - mid[1]) * 0.3, mid[2], mid[2] + (mid[3] - mid[2]) * 0.6])
    t = rot2(ax, th_a * side)
    t0 = L(0.010, pw * 0.80)
    T = [t0, t0 + t * 0.020 * K]
    T.append(T[-1] + rot2(t, -th_c * side) * 0.016 * K)
    fingers.insert(0 if kind in ('palm_up', 'flat') else len(fingers), tube([L(0.004, pw * 0.55)] + T, [0.0092, 0.0080, 0.0066, 0.0054]))
    if kind in ('wave', 'open', 'palm_up'):       # palm seen: the crease round the thumb's mound
        lines.append([L(0.006, pw * 0.15), L(0.018, pw * 0.25), L(0.030, pw * 0.15)])
    return m, lines, fingers


def point_hand(F, W, ax):
    """pointing, seen from the side: three fingers curled below, the index straight out, the thumb on top"""
    a = unit(ax); n = np.array([-a[1], a[0]])
    if n[1] < 0:
        n = -n
    K = 1.22
    L = lambda p, q: W + a * p * K + n * q * K
    m = F.m_poly([L(-0.002, -0.015), L(0.020, -0.017), L(0.034, -0.014), L(0.040, -0.002), L(0.036, 0.016), L(0.022, 0.021),
                  L(0.006, 0.019), L(-0.002, 0.014)])
    for p, q in ((0.036, 0.000), (0.032, 0.009), (0.025, 0.017)):
        m |= F.m_ell(*L(p, q), 0.0062 * K, 0.0058 * K)
    lines = [[L(0.030, 0.004), L(0.038, 0.005)], [L(0.025, 0.013), L(0.033, 0.014)], [L(0.050, -0.006), L(0.050, -0.013)]]
    fingers = [F.m_tube([L(0.026, -0.009), L(0.052, -0.010), L(0.076, -0.008)], [0.0070 * K, 0.0064 * K, 0.0057 * K]),
               F.m_tube([L(0.004, -0.012), L(0.020, -0.018), L(0.032, -0.016)], [0.0085 * K, 0.0070 * K, 0.0058 * K])]
    return m, lines, fingers


# ================================================================================================ held things
def phone_held(F, W, ax):
    """a phone held up to read: we see its back; the thumb along its edge"""
    ax = unit(ax); nx = np.array([-ax[1], ax[0]])
    c0 = W + ax * 0.075
    corner = lambda a, b: c0 + ax * a + nx * b
    body = F.m_poly([corner(-0.052, -0.027), corner(0.052, -0.027), corner(0.052, 0.027), corner(-0.052, 0.027)], smooth=False)
    body = cv2.dilate(cv2.erode(body, np.ones((5, 5), np.uint8)), np.ones((5, 5), np.uint8))
    F.paint(body, '#1e1f24', width=F.lw * 0.9)
    F.soft(F.m_poly([corner(0.045, -0.020), corner(0.020, -0.020), corner(0.045, 0.0)], smooth=False), '#6a6f7a', 0.002, 0.6, kind='fx')
    cam = F.m_poly([corner(0.030, 0.006), corner(0.046, 0.006), corner(0.046, 0.021), corner(0.030, 0.021)], smooth=False)
    F.paint(cam, '#34363d', width=F.iw * 0.8)
    for a2, b2 in ((0.042, 0.014), (0.034, 0.014)):
        F.paint(F.m_ell(*corner(a2, b2), 0.0028, 0.0028), '#0c0c10', outline=False)
    return [F.m_tube([W + ax * 0.026 + nx * 0.024, W + ax * 0.048 + nx * 0.030, W + ax * 0.066 + nx * 0.028], [0.0090, 0.0078, 0.0068])]


def mic_held(F, W, ax):
    """a silver microphone through the fist, its head above it"""
    ax = unit(ax); n = np.array([-ax[1], ax[0]])
    a, b = W + ax * 0.010, W + ax * 0.095
    F.paint(F.m_tube([a, b], [0.0075, 0.0095]), '#b9bec7', shade='#868c97', off=(0.006, 0.0), soft=0.003, width=F.lw * 0.8)
    hd = b + ax * 0.018
    F.paint(F.m_ell(hd[0], hd[1], 0.017, 0.019), '#cfd3da', shade='#8f96a3', off=(0.008, 0.004), soft=0.004, width=F.lw * 0.8)
    for k in (-1, 0, 1):
        p = hd + ax * k * 0.008
        F.ink([p - n * 0.014, p + n * 0.014], w=F.iw * 0.5, taper=(2, 2))
    return []


HELD = {'phone': phone_held, 'mic': mic_held}
HELD_REACH = {'phone': 0.127, 'mic': 0.131}     # how far past the wrist each held thing reaches


# ================================================================================================ builds, arms, legs
BUILDS = {
    'man':   dict(sh=(0.100, -0.729), s0=(0.004, 0.018), LU=0.125, LF=0.128, waist=(0.090, -0.505), arm=(0.024, 0.0235, 0.0190, 0.0200, 0.0160, 0.0128)),
    'woman': dict(sh=(0.092, -0.728), s0=(0.006, 0.008), LU=0.120, LF=0.122, waist=(0.068, -0.582), arm=(0.0235, 0.0218, 0.0168, 0.0180, 0.0138, 0.0112)),
}
MAN = 'man'              # the shortcuts below are measured on the man; other builds move them with their own body
MAN_SH = 0.100

# named shortcuts: elbow, wrist, hand axis, hand kind — for the character's left side (viewer's right), mirrored for the
# right side. A shot may start from one ({'like': 'wave', ...}) or give its own joints or a point to reach.
ARMS = {
    'hang':    dict(E=(0.126, -0.590), W=(0.131, -0.462), ax=(0.05, 1.0), hand='hang'),
    'hang2':   dict(E=(0.130, -0.592), W=(0.118, -0.468), ax=(-0.12, 1.0), hand='hang'),     # elbow eased, hand a little in
    'wave':    dict(E=(0.228, -0.655), W=(0.272, -0.785), ax=(0.35, -1.0), hand='wave'),
    'phone':   dict(E=(0.120, -0.575), W=(0.030, -0.598), ax=(0.10, -1.0), hand='fist', hold='phone'),
    'up':      dict(E=(0.168, -0.615), W=(0.178, -0.725), ax=(0.08, -1.0), hand='wave'),
    'up2':     dict(E=(0.160, -0.600), W=(0.188, -0.690), ax=(0.25, -1.0), hand='wave'),
    'scratch': dict(E=(0.182, -0.815), W=(0.090, -0.892), ax=(-0.80, -0.45), hand='claw'),
    'point':   dict(E=(0.188, -0.660), W=(0.250, -0.712), ax=(1.0, -0.30), hand='point'),
    'chin':    dict(E=(0.112, -0.610), W=(0.014, -0.700), ax=(-0.12, -1.0), hand='fist'),
    'hip':     dict(E=(0.178, -0.600), W=(0.108, -0.512), ax=(-0.45, 0.9), hand='fist', on='waist'),   # a hand on the body: kept on it
    'rest':    dict(E=(0.122, -0.605), W=(0.040, -0.585), ax=(-1.0, 0.15), hand='rest'),          # hand on the belly
    'palm':    dict(E=(0.135, -0.640), W=(0.265, -0.530), ax=(0.75, 0.66), hand='palm_up'),       # out, palm up
    'tray':    dict(E=(0.122, -0.632), W=(0.100, -0.585), ax=(-1.0, 0.10), hand='rest'),          # both hands under a tray
    'mic':     dict(E=(0.128, -0.600), W=(0.054, -0.668), ax=(-0.22, -1.0), hand='fist', hold='mic'),   # the mic by the mouth's side
}

# stances: per leg (knee x shift, ankle x shift, foot turn) for the right (-1) and left (+1) leg
STANCES = {'even': ((0.0, 0.0, 0.0), (0.0, 0.0, 0.0)),
           'rest': ((0.014, 0.004, 0.55), (0.0, 0.0, 0.25)),        # the right leg free: knee in, foot turned out
           'rest_l': ((0.0, 0.0, 0.25), (-0.014, -0.004, 0.55)),
           'wide': ((-0.010, -0.018, 0.45), (0.010, 0.018, 0.45))}


def legs_for(stance):
    out = {}
    for s, (kdx, adx, turn) in ((-1, STANCES[stance][0]), (1, STANCES[stance][1])):
        hip = np.array([s * 0.047, -0.43]); knee = np.array([s * 0.050 + kdx, -0.235]); ank = np.array([s * 0.054 + adx, -0.050])
        if kdx:
            knee[1] += 0.006
        out[s] = dict(hip=hip, knee=knee, ankle=ank, turn=turn)
    return out


def ik(S, T, LU, LF, hint):
    """two-bone IK: the elbow on the side of `hint`; a point out of reach is reached for with a straight arm"""
    d = T - S; L = np.hypot(*d)
    if L >= LU + LF - 1e-6:
        T = S + d / L * (LU + LF) * 0.999; d = T - S; L = np.hypot(*d)
    L = max(L, abs(LU - LF) + 1e-4)
    u = d / L; n = np.array([-u[1], u[0]])
    a = (LU * LU + L * L - LF * LF) / (2 * L)
    h = np.sqrt(max(LU * LU - a * a, 0.0))
    if np.dot(n, hint) < 0:
        n = -n
    return S + u * a + n * h, T


def arm_joints(B, spec, s):
    """an arm spec (a shortcut name or a dict) → shoulder, elbow, wrist, hand axis, hand kind, what it holds, and what
    follows from the joints (raised / touch / waist)"""
    if isinstance(spec, str):
        spec = {'like': spec}
    a = dict(ARMS.get(spec.get('like', ''), {}))
    a.update({k: v for k, v in spec.items() if k != 'like'})
    S = np.array([s * B['sh'][0], B['sh'][1]])
    S0 = S + np.array([-s * B['s0'][0], B['s0'][1]])
    dx = (B['sh'][0] - MAN_SH) * s
    if 'reach' in a:                               # a point in the shot (absolute x): the elbow by IK
        T = np.array(a['reach'], float)
        hint = np.array(a.get('elbow', (1.0, 0.4)), float) * np.array([s, 1.0])
        E, W = ik(S0, T, B['LU'], B['LF'], unit(hint))
        ax = np.array(a['ax'], float) * np.array([s, 1.0]) if 'ax' in a else unit(W - E)
    elif a.get('on') and B is not BUILDS[MAN]:     # a hand resting on the body: on this body's own place, elbow by IK
        ref, own = np.array(BUILDS[MAN][a['on']]), np.array(B[a['on']])
        T = np.array(a['W']) + own - ref
        T = np.array([T[0] * s, T[1]])
        E0 = np.array([a['E'][0] * s, a['E'][1]])
        E, W = ik(S0, T, B['LU'], B['LF'], unit(E0 - (S0 + T) / 2))
        ax = np.array([a['ax'][0] * s, a['ax'][1]])
    else:
        E = np.array([a['E'][0] * s + dx, a['E'][1]])
        W = np.array([a['W'][0] * s, a['W'][1]])
        if not (W[1] < -0.68 and abs(W[0]) < 0.10):   # a hand away from the face moves with its shoulder
            W[0] += dx
        ax = np.array([a['ax'][0] * s, a['ax'][1]])
    # what follows from the joints
    raised = W[1] < E[1] and (E[0] - S0[0]) * s > 0.05             # elbow out, hand above it: the armpit pulls
    reach = W + unit(ax) * (HELD_REACH.get(a.get('hold'), 0.0))   # the hand, or the tip of what it holds
    touch = any(p[1] < -0.68 and abs(p[0]) < 0.10 for p in (W, reach))   # at the face or hair: drawn after the head
    waist = -0.56 < W[1] < -0.47 and abs(W[0]) > 0.08 and a.get('hand') == 'fist'   # fist at the waist's side
    return dict(S=S, S0=S0, E=E, W=W, ax=ax, hand=a.get('hand', 'hang'), hold=a.get('hold'), raised=raised, touch=touch, waist=waist)


# ================================================================================================ the figure
def draw(c, x, y, h, who, act, f=1):
    """draw character `who` (a CHARACTERS entry) doing `act` (see the module doc) at (x, y) = between the feet"""
    back = bool(act.get('back'))
    F = Fig(c, x, y, h, -f if back else f)        # from behind: her right is the viewer's right
    B = BUILDS[who['build']]
    cos = COSTUMES[who['costume']]
    F.begin()
    hx, lean, shoulders, slump = act.get('hip', 0.0), act.get('lean', 0.0), act.get('shoulders', 0.0), act.get('slump', 0.0)

    def warp(P, head):
        P = P.copy(); X, Y = P[:, 0].copy(), P[:, 1].copy()
        low = Y > -0.49
        P[low, 0] += hx * np.clip(-Y[low] / 0.45, 0, 1)
        t = np.clip((-0.49 - Y) / 0.24, 0, 1)
        xs = np.zeros_like(X) if head else X
        P[~low, 0] += hx + lean * t[~low]
        P[~low, 1] += (-shoulders * xs[~low] + slump) * t[~low]
        return P
    F.warp = warp
    arms = {s: arm_joints(B, act.get('r' if s < 0 else 'l', 'hang'), s) for s in (-1, 1)}
    legs = legs_for(act.get('stance', 'even'))
    hair = HAIRS[who['hair']]
    if back:
        draw_back(F, B, cos, who, act, arms, legs, hair)
        F.warp = None
        F.finish()
        return F.silhouette
    if hair.get('behind'):                         # long hair hangs behind the body
        F.rot = (np.radians(act.get('tilt', 0.0)), (0.0, -0.75))
        hair['behind'](F, who)
        F.rot = None
    cos['lower'](F, who, legs)
    torso = cos['upper'](F, who, arms)
    for s in (-1, 1):
        if not arms[s]['touch']:
            draw_arm(F, B, who, arms[s], s, torso)
    if act.get('prop'):                            # a thing held in both hands, over the hands
        PROPS[act['prop']](F, who, arms)
    F.rot = (np.radians(act.get('tilt', 0.0)), (0.0, -0.75))
    head(F, who, act)
    F.rot = None
    for s in (-1, 1):
        if arms[s]['touch']:
            draw_arm(F, B, who, arms[s], s, torso)
    F.warp = None
    F.finish()
    return F.silhouette


def draw_arm(F, B, who, k, s, torso):
    """one arm: a smooth tube shoulder → elbow → wrist → hand, the sleeve by the costume, held things, fingers"""
    S, S0, E, W, ax = k['S'], k['S0'], k['E'], k['W'], k['ax']
    R = B['arm']
    upper = F.m_tube([S0, S0 + (E - S0) * 0.45, E], R[:3])
    m = F.m_tube([E, E + (W - E) * 0.28, E + (W - E) * 0.75, W], R[2:])
    hm, lines, fingers = hand(F, W, ax, k['hand'], s)
    if k['hold']:                                  # what is held lies behind the palm, the fingers wrap over it
        fingers = fingers + HELD[k['hold']](F, W, ax)
    fd, an = unit(W - E), unit(ax)
    m |= F.m_tube([W - fd * 0.014, W, W + an * 0.012], [R[5] * 1.03, R[5] * 0.977, R[5] * 1.094])   # wrist into hand
    r_band = max(3, int(0.030 * F.h)) | 1
    edge = torso.astype(bool) & ~cv2.erode(torso.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (r_band, r_band))).astype(bool)
    cap = F.m_ell(S[0] - s * 0.002, S[1] + 0.004, 0.032, 0.032).astype(bool) & torso.astype(bool)   # the seam INTO the body only: the shoulder's own top keeps its line
    # the upper arm and the forearm are two parts: a forearm folded over the upper arm keeps its line; at the elbow
    # itself no line is drawn, so a straight arm stays one smooth limb
    F.paint(upper, who['skin'], shade=who['skin_sh'], off=(0.012, 0.004), soft=0.006, hide=cap)
    # only the forearm's round end lying INSIDE the upper arm is unlined; its edge outside the upper arm (the elbow's
    # outer bend) keeps its line, else the elbow shows a gap in the outline
    inner = cv2.erode(upper.astype(np.uint8), np.ones((3, 3), np.uint8), iterations=max(1, int(F.lw * 0.6))).astype(bool)
    elbow = F.m_ell(E[0], E[1], R[2] * 1.9, R[2] * 1.9).astype(bool) & inner
    F.paint(m | hm, who['skin'], shade=who['skin_sh'], off=(0.012, 0.004), soft=0.006, hide=elbow | cap)
    sleeve = COSTUMES[who['costume']]['sleeve']
    if sleeve:
        sleeve(F, who, k, s, cap)
    else:                                          # a bare arm: a crease inside a bent elbow
        u, v = unit(E - S0), unit(W - E)
        if abs(u[0] * v[1] - u[1] * v[0]) > 0.35:
            p = E + unit(v - u) * 0.0125
            lines = lines + [[p - u * 0.004, p, p + v * 0.004]]
    core = cv2.erode(hm.astype(np.uint8), np.ones((int(F.lw * 2.2), int(F.lw * 2.2)), np.uint8))
    for fm in fingers:
        F.paint(fm, who['skin'], shade=who['skin_sh'], off=(0.006, 0.002), soft=0.003, width=F.lw * 0.8, hide=core)
    for ln in lines:
        F.ink(ln, w=F.iw * 0.7, taper=(2, 2))


# ================================================================================================ seen from behind
def draw_back(F, B, cos, who, act, arms, legs, hair):
    """the figure from behind (act back=True): the arms first — in front of the body they are behind it from here —
    and what the hands hold, then the costume's back, the back of the head (a cheek when it turns), the long hair
    over the back"""
    for s in (-1, 1):
        draw_arm(F, B, who, arms[s], s, F.blank())
    if act.get('prop'):
        PROPS[act['prop']](F, who, arms)
    if cos.get('back'):
        torso = cos['back'](F, who, arms, legs)
    else:                                          # any costume: its shapes, its main colour, no front details
        cos['lower'](F, who, legs)
        torso = cos['upper'](F, who, arms)
        C = who['colours']
        main = next(k for k in ('jacket', 'dress', 'shirt') if k in C)
        F.paint(torso & ~F.m_poly(NECK_BACK), C[main], shade=C[main + '_sh'], off=(0.03, 0.0), soft=0.01)
    if cos.get('back_over'):                       # the veil hangs from under the bun: behind the hair
        cos['back_over'](F, who)
    F.rot = (np.radians(act.get('tilt', 0.0)), (0.0, -0.75))
    head_back(F, who, act)
    if hair.get('behind'):                         # long hair falls over the back
        hair['behind'](F, who)
    F.rot = None
    return torso


NECK_BACK = [(-0.024, -0.80), (0.024, -0.80), (0.028, -0.735), (-0.028, -0.735)]


def head_back(F, who, act):
    """the back of the head: the hair where the face was, the nape under it; `turn` (−1..1, + to the character's
    right) shows the cheek, the lashes and the tip of the nose past the hair on that side"""
    t = float(act.get('turn', 0.0))
    side = -1.0 if t >= 0 else 1.0                 # the character's right is −x in figure units
    a = abs(t)
    if a > 0:
        o = 0.016 * a                              # how far the face shows past the back of the head
        cheek = [(side * 0.050, -0.872), (side * (0.072 + o * 0.6), -0.860), (side * (0.078 + o), -0.840),
                 (side * (0.080 + o), -0.826), (side * (0.086 + o), -0.818), (side * (0.081 + o), -0.810),
                 (side * (0.077 + o * 0.8), -0.794), (side * (0.064 + o * 0.4), -0.778), (side * 0.040, -0.770),
                 (side * 0.022, -0.774)]
        F.paint(F.m_poly(cheek), who['skin'], shade=who['skin_sh'], off=(-side * 0.010, 0.004), soft=0.006)
        F.soft(F.m_ell(side * (0.068 + o), -0.802, 0.009, 0.005), '#f3a59a', 0.004, who.get('blush', 0.4))
        F.ink([(side * (0.076 + o), -0.844), (side * (0.083 + o), -0.847), (side * (0.087 + o), -0.853)],
              w=F.iw * 1.2, taper=(1, 3))
    hb = [(-0.079, -0.86), (-0.083, -0.90), (-0.058, -0.932), (0.0, -0.940), (0.058, -0.932), (0.083, -0.90),
          (0.079, -0.86), (0.072, -0.822), (0.060, -0.798), (0.034, -0.786), (0.0, -0.783), (-0.034, -0.786),
          (-0.060, -0.798), (-0.072, -0.822)]
    if a > 0:                                      # the head turned: its back narrows on the side that turns away
        hb = [(px - side * 0.010 * a * (1 if px * side > 0 else 0.3), py) for px, py in hb]
    F.paint(F.m_poly(hb), who['hair_c'], shade=who['hair_sh'], off=(0.012, 0.006))
    if a > 0.3:                                    # the ear on the side she turns to
        ex = side * (0.066 + 0.004 * a)
        F.paint(F.m_ell(ex, -0.823, 0.010, 0.015), who['skin'], shade=who['skin_sh'], off=(0.004, 0.0), soft=0.003)
        F.ink([(ex + side * 0.002, -0.831), (ex + side * 0.005, -0.823), (ex + side * 0.001, -0.815)], w=F.iw * 0.7, taper=(2, 2))
    for k in (-0.05, -0.025, 0.0, 0.025, 0.05):    # strands swept up to the crown
        F.ink([(k * 1.2, -0.792), (k * 0.9, -0.84), (k * 0.4, -0.90)], w=F.iw * 0.55, taper=(3, 4))
    F.soft(F.m_ell(0.030, -0.905, 0.020, 0.008, 0.4), who['hair_hi'], 0.004, 0.7)
    top = HAIRS[who['hair']].get('top')
    if HAIRS[who['hair']] is HAIRS.get('bun'):
        bun = F.m_poly([(-0.046, -0.935), (-0.052, -0.975), (-0.030, -1.0), (0.030, -1.0), (0.052, -0.975), (0.046, -0.935)])
        F.paint(bun, who['hair_c'], shade=who['hair_sh'], off=(0.012, 0.006))
        F.ink([(-0.03, -0.985), (-0.005, -0.993), (0.025, -0.985)], w=F.iw * 0.6, taper=(3, 3))
    if top:
        top(F, who)


# ================================================================================================ face
EYE_Y, EYE_X = -0.836, 0.031


def gaze(act):
    """look (−1..1 each way) from `look`, or toward a point `look_at` in the shot (figure units, feet at 0)"""
    if 'look_at' in act:
        tx, ty = act['look_at']
        return (float(np.clip(tx / 0.25, -1, 1)), float(np.clip((ty - EYE_Y) / 0.25, -1, 1)))
    return act.get('look', (0.0, 0.0))


def head(F, who, act):
    """ears, the hair style's back, face, its front, eyes, brows, nose, mouth, blush, glasses; `nod` moves the
    features down on the face"""
    hair = HAIRS[who['hair']]
    nod = act.get('nod', 0.0)
    if hair.get('ears', True):
        for s in (-1, 1):
            F.paint(F.m_ell(s * 0.071, -0.823, 0.011, 0.016), who['skin'], shade=who['skin_sh'], off=(0.006, 0.0), soft=0.004)
            F.ink([(s * 0.074, -0.831), (s * 0.077, -0.823), (s * 0.073, -0.814)], w=F.iw * 0.7, taper=(2, 2))
    hair['back'](F, who)
    face = F.m_poly([(0.0, -0.905), (0.050, -0.897), (0.068, -0.860), (0.069, -0.822), (0.061, -0.792), (0.044, -0.772),
                     (0.021, -0.762), (0.0, -0.759), (-0.021, -0.762), (-0.044, -0.772), (-0.061, -0.792), (-0.069, -0.822),
                     (-0.068, -0.860), (-0.050, -0.897)])
    F.paint(face, who['skin'], shade=who['skin_sh'], off=(0.016, 0.004), soft=0.008)
    hair['front'](F, who, nod)
    F.fy = nod
    eye = act.get('eye', 'open')
    eyes(F, who, eye, gaze(act))
    brows(F, who, eye, act.get('brow', (0.0, 0.0)))
    F.soft(F.m_ell(0.0045, -0.812, 0.0035, 0.0055), who['skin_sh'], 0.0025, 0.9)
    F.ink([(0.003, -0.820), (0.0062, -0.811), (0.001, -0.806)], w=F.iw * 0.85, taper=(4, 2))
    mouth(F, act.get('mouth', 'smile'))
    for s in (-1, 1):
        F.soft(F.m_ell(s * 0.047, -0.806, 0.012, 0.006), '#f3a59a', 0.005, who.get('blush', 0.40))
    if who.get('glasses'):
        glasses(F)
    if act.get('pale'):                            # gone pale: a cold wash over the face, sweat at the temple
        F.soft(face, '#e6f0ee', 0.006, act['pale'] * 0.32, kind='fx')
        for (x, y, r) in ((0.060, -0.868, 0.0060), (0.066, -0.846, 0.0045), (-0.062, -0.860, 0.0050)):
            drop = F.m_poly([(x, y - r * 1.9), (x + r, y), (x, y + r), (x - r, y)])
            F.paint(drop, '#e8f6fd', shade='#a9d6ee', off=(0.002, 0.002), soft=0.001, width=F.iw * 0.9, outline=False)
            F.outline_of(cv2.GaussianBlur(drop.astype(np.float32), (0, 0), 1.0) > 0.5, F.iw * 0.9)
    F.fy = 0.0
    if hair.get('top'):
        hair['top'](F, who)


def eyes(F, who, kind, look):
    """plain eyes under a clear upper lid (flat-topped, not round), the dark of the eye moved to what is looked at"""
    for s in (-1, 1):
        ex, ey = s * EYE_X, EYE_Y
        if kind == 'happy':                        # closed, curved up
            F.ink([(ex - 0.014, ey + 0.004), (ex - 0.007, ey - 0.005), (ex + 0.007, ey - 0.005), (ex + 0.014, ey + 0.004)],
                  w=F.iw * 1.25, taper=(2, 2))
            continue
        ey += 0.002
        rx, ry, lid = {'open': (0.0080, 0.0112, 0.55), 'wide': (0.0090, 0.0128, 0.95), 'half': (0.0080, 0.0112, 0.05)}[kind]
        ix, iy = ex + look[0] * 0.0045, ey + look[1] * 0.0035
        top = ey - ry * lid
        eye = F.m_ell(ix, iy, rx, ry, s * 0.08) & F.m_poly([(ex - 0.03, top), (ex + 0.03, top - s * 0.0015), (ex + 0.03, ey + 0.03),
                                                           (ex - 0.03, ey + 0.03)], smooth=False)
        F.paint(eye, INK_DARK, outline=False)
        if kind != 'half':
            F.c.fill(F.m_ell(ix - 0.0026, max(top + 0.003, iy - 0.004), 0.0022, 0.0026).astype(np.float32), '#ffffff', slop=0,
                     wander=0, knock=False, kind='fx')
        F.ink([(ex - s * 0.0115, top + 0.0035), (ex - s * 0.004, top - 0.0004), (ex + s * 0.006, top - 0.0004), (ex + s * 0.0125, top + 0.003)],
              w=F.iw * (1.15 if kind != 'wide' else 0.9), taper=(2, 3))
        if who.get('lashes'):
            F.ink([(ex + s * 0.0115, top + 0.0026), (ex + s * 0.0155, top - 0.0016)], w=F.iw * 0.9, taper=(1, 3))


def brows(F, who, kind, brow):
    """brow = (right, left) extra lift, negative = up; 'half' drops the inner ends (sad)"""
    lift = {'wide': -0.009, 'half': 0.002}.get(kind, 0.0)
    w = F.iw * (1.7 if who.get('brow', 'thick') == 'thick' else 1.1)
    for s, extra in ((-1, brow[0]), (1, brow[1])):
        inner = -0.004 if kind == 'half' else 0.0
        F.ink([(s * 0.017, -0.866 + lift + extra + inner), (s * 0.031, -0.872 + lift + extra), (s * 0.045, -0.868 + lift + extra * 0.6)],
              w=w, taper=(2, 3))


def mouth(F, kind):
    lines = {'smile': ([(-0.013, -0.796), (0.0, -0.790), (0.013, -0.796)], 1.2),
             'flat': ([(-0.010, -0.793), (0.010, -0.794)], 1.1),
             'frown': ([(-0.011, -0.790), (0.0, -0.794), (0.011, -0.790)], 1.1),
             'side': ([(-0.010, -0.792), (0.004, -0.792), (0.013, -0.797)], 1.1)}
    if kind in lines:
        F.ink(lines[kind][0], w=F.iw * lines[kind][1], taper=(2, 2)); return
    if kind == 'sigh':                             # breathing out: a small open mouth
        F.paint(F.m_ell(0.002, -0.791, 0.0055, 0.0042), MOUTH, width=F.iw * 1.1); return
    shapes = {
        'A': [(-0.020, -0.801), (0.0, -0.799), (0.020, -0.801), (0.012, -0.785), (0.0, -0.781), (-0.012, -0.785)],
        'grin': [(-0.019, -0.800), (0.0, -0.798), (0.019, -0.800), (0.011, -0.789), (0.0, -0.786), (-0.011, -0.789)],
        'o': [(-0.007, -0.797), (0.0, -0.800), (0.007, -0.797), (0.008, -0.789), (0.0, -0.785), (-0.008, -0.789)],
    }
    mm = F.m_poly(shapes[kind])
    F.paint(mm, MOUTH, width=F.iw * 1.3)
    if kind in ('A', 'grin'):
        F.paint(F.m_poly([(-0.018, -0.801), (0.0, -0.7995), (0.018, -0.801), (0.012, -0.7935), (-0.012, -0.7935)]) & mm,
                '#ffffff', outline=False)
    F.paint(F.m_ell(0.0, -0.782 if kind != 'o' else -0.787, 0.010 if kind != 'o' else 0.005, 0.006 if kind != 'o' else 0.003) & mm,
            TONGUE, outline=False)


def glasses(F):
    """black rectangular frames on the face: lens tint, a glare stroke, bridge, temples to the ears"""
    for s in (-1, 1):
        cx, cy = s * EYE_X, EYE_Y + 0.001
        rect = F.m_poly([(cx - 0.024, cy - 0.016), (cx + 0.024, cy - 0.016), (cx + 0.025, cy + 0.013),
                         (cx + 0.020, cy + 0.017), (cx - 0.020, cy + 0.017), (cx - 0.025, cy + 0.013)])
        F.soft(rect, '#d6ecfa', 0.0015, 0.22, kind='fx')
        F.c.fill(F.m_poly([(cx - 0.017, cy + 0.008), (cx - 0.010, cy - 0.012), (cx - 0.005, cy - 0.012), (cx - 0.012, cy + 0.008)],
                          smooth=False).astype(np.float32) * 0.65, '#ffffff', slop=0, wander=0, knock=False, kind='fx')
        F.outline_of(rect.astype(bool), F.lw * 0.95)
        F.ink([(s * 0.055, cy - 0.008), (s * 0.072, cy - 0.006)], w=F.lw * 0.9, taper=(1, 1))
    F.ink([(-0.007, EYE_Y - 0.008), (0.0, EYE_Y - 0.010), (0.007, EYE_Y - 0.008)], w=F.lw * 0.85, taper=(1, 1))


# ================================================================================================ hair styles
def hair_side_part_back(F, who):
    F.paint(F.m_poly([(-0.076, -0.835), (-0.081, -0.878), (-0.068, -0.922), (-0.035, -0.948), (0.010, -0.956), (0.052, -0.943),
                      (0.076, -0.910), (0.081, -0.868), (0.076, -0.835)]), who['hair_c'], shade=who['hair_sh'], off=(0.010, 0.006))


def hair_side_part_front(F, who, nod):
    """parted high on the left (viewer's right), swept across to the right, short sideburns"""
    fringe = F.m_poly([(0.030, -0.951), (0.000, -0.948), (-0.040, -0.938), (-0.066, -0.912), (-0.075, -0.872), (-0.073, -0.833),
                       (-0.066, -0.836), (-0.063, -0.866), (-0.052, -0.880), (-0.040, -0.874), (-0.024, -0.887), (-0.008, -0.881),
                       (0.010, -0.893), (0.026, -0.889), (0.040, -0.900), (0.054, -0.903), (0.064, -0.884), (0.068, -0.858),
                       (0.072, -0.836), (0.078, -0.866), (0.077, -0.906), (0.060, -0.938)])
    F.paint(fringe, who['hair_c'], shade=who['hair_sh'], off=(0.010, 0.004), soft=0.006)
    F.fy = nod
    F.ink([(0.031, -0.950), (0.036, -0.932), (0.044, -0.912)], w=F.iw * 0.8, taper=(1, 4))
    for p in ([(0.022, -0.940), (-0.010, -0.922), (-0.040, -0.894)], [(0.012, -0.946), (-0.030, -0.930), (-0.058, -0.900)],
              [(0.048, -0.930), (0.060, -0.905), (0.063, -0.885)]):
        F.ink(p, w=F.iw * 0.5, taper=(2, 5))
    F.soft(F.m_ell(-0.018, -0.930, 0.024, 0.006, -0.35), who['hair_hi'], 0.003, 0.7)
    F.fy = 0.0


def hair_bun_back(F, who):
    F.paint(F.m_poly([(-0.079, -0.86), (-0.083, -0.90), (-0.058, -0.932), (0.0, -0.940), (0.058, -0.932), (0.083, -0.90),
                      (0.079, -0.86), (0.074, -0.80), (0.0, -0.80), (-0.074, -0.80)]), who['hair_c'], shade=who['hair_sh'], off=(0.012, 0.006))
    bun = F.m_poly([(-0.046, -0.935), (-0.052, -0.975), (-0.030, -1.0), (0.030, -1.0), (0.052, -0.975), (0.046, -0.935)])
    F.paint(bun, who['hair_c'], shade=who['hair_sh'], off=(0.012, 0.006))
    F.ink([(-0.03, -0.985), (-0.005, -0.993), (0.025, -0.985)], w=F.iw * 0.6, taper=(3, 3))


def hair_bun_front(F, who, nod):
    """bangs parted in the middle, sweeping down both sides of the face to the jaw"""
    for s in (-1, 1):
        lock = [(0.0, -0.928), (s * 0.006, -0.905), (s * 0.026, -0.892), (s * 0.050, -0.880), (s * 0.066, -0.858),
                (s * 0.071, -0.825), (s * 0.070, -0.800), (s * 0.078, -0.808), (s * 0.081, -0.845), (s * 0.079, -0.885),
                (s * 0.060, -0.916), (s * 0.030, -0.930)]
        F.paint(F.m_poly(lock), who['hair_c'], shade=who['hair_sh'], off=(0.010, 0.004), soft=0.006)
        F.ink([(s * 0.012, -0.918), (s * 0.038, -0.903), (s * 0.062, -0.880)], w=F.iw * 0.5, taper=(2, 5))
        F.soft(F.m_ell(s * 0.045, -0.905, 0.018, 0.005, s * 0.5), who['hair_hi'], 0.003, 0.7)


def hair_bun_top(F, who):
    for i, px in enumerate(np.linspace(-0.052, 0.052, 5)):
        flower(F, px, -0.928 + 0.020 * (px / 0.052) ** 2, 0.0105, '#f7b8c8' if i % 2 == 0 else '#ffffff')


def flower(F, cx, cy, r, colour):
    m = F.blank()
    for k in range(5):
        a = k * 2 * np.pi / 5 - np.pi / 2
        m |= F.m_ell(cx + np.cos(a) * r * 0.55, cy + np.sin(a) * r * 0.55, r * 0.5, r * 0.5)
    F.paint(m, colour, width=F.iw * 0.7)
    F.paint(F.m_ell(cx, cy, r * 0.28, r * 0.28), '#f4c656', outline=False)


def hair_slick_front(F, who, nod):
    """slicked back with gel: a high hairline, a quiff swept up and back, comb lines, a wet shine"""
    q = F.m_poly([(-0.075, -0.835), (-0.074, -0.872), (-0.063, -0.900), (-0.036, -0.912), (0.000, -0.915), (0.032, -0.918),
                  (0.060, -0.908), (0.072, -0.882), (0.075, -0.836), (0.081, -0.868), (0.082, -0.915), (0.062, -0.955),
                  (0.012, -0.974), (-0.040, -0.964), (-0.071, -0.936), (-0.083, -0.890)])
    F.paint(q, who['hair_c'], shade=who['hair_sh'], off=(0.010, 0.006), soft=0.006)
    for a in (-0.045, -0.018, 0.010, 0.038):        # comb lines swept up and back
        F.ink([(a, -0.914), (a + 0.010, -0.940), (a + 0.026, -0.962)], w=F.iw * 0.55, taper=(2, 5))
    F.soft(F.m_ell(-0.010, -0.950, 0.030, 0.007, -0.2), who['hair_hi'], 0.003, 0.9)


def hair_curly_behind(F, who):
    """long curly hair hanging down the back, wider than the shoulders' top, a wavy edge"""
    pts = [(-0.084, -0.90), (-0.060, -0.950), (0.0, -0.962), (0.060, -0.950), (0.084, -0.90)]
    for k, y in enumerate(np.linspace(-0.86, -0.64, 7)):
        pts.append((0.090 + 0.022 * (k / 6) + (0.008 if k % 2 else 0.0), y))
    pts += [(0.080, -0.625), (0.0, -0.640), (-0.080, -0.625)]
    for k, y in enumerate(np.linspace(-0.64, -0.86, 7)):
        pts.append((-(0.090 + 0.022 * (1 - k / 6) + (0.008 if k % 2 else 0.0)), y))
    F.paint(F.m_poly(pts), who['hair_c'], shade=who['hair_sh'], off=(0.014, 0.006), soft=0.008)


def hair_curly_front(F, who, nod):
    """a middle part, the hair falling in curls down both sides of the face and over the shoulders"""
    for s in (-1, 1):
        lock = [(0.0, -0.930), (s * 0.010, -0.905), (s * 0.034, -0.893), (s * 0.058, -0.874), (s * 0.070, -0.840),
                (s * 0.074, -0.800), (s * 0.082, -0.760), (s * 0.090, -0.720), (s * 0.098, -0.680), (s * 0.092, -0.652),
                (s * 0.110, -0.668), (s * 0.118, -0.712), (s * 0.110, -0.760), (s * 0.100, -0.805), (s * 0.090, -0.850),
                (s * 0.086, -0.895), (s * 0.064, -0.930), (s * 0.030, -0.944)]
        F.paint(F.m_poly(lock), who['hair_c'], shade=who['hair_sh'], off=(0.010, 0.004), soft=0.006)
        F.ink([(s * 0.012, -0.920), (s * 0.040, -0.904), (s * 0.064, -0.878)], w=F.iw * 0.5, taper=(2, 5))
        for (y, r) in ((-0.800, 0.010), (-0.752, 0.011), (-0.704, 0.010)):       # the curls: little C strokes
            cx = s * (0.088 + (y + 0.80) * -0.25)
            F.ink([(cx - s * r, y - r), (cx, y - r * 1.2), (cx + s * r * 0.9, y - r * 0.2), (cx + s * r * 0.2, y + r * 0.6)],
                  w=F.iw * 0.55, taper=(2, 3))
        F.soft(F.m_ell(s * 0.046, -0.904, 0.018, 0.005, s * 0.5), who['hair_hi'], 0.003, 0.7)


HAIRS = {
    'slick': dict(back=hair_side_part_back, front=hair_slick_front, ears=True),
    'curly_long': dict(behind=hair_curly_behind, back=lambda F, who: None, front=hair_curly_front, ears=False),
    'side_part': dict(back=hair_side_part_back, front=hair_side_part_front, ears=True),
    'bun': dict(back=hair_bun_back, front=hair_bun_front, top=hair_bun_top, ears=False),
}


# ================================================================================================ costumes
def office_lower(F, who, legs):
    """dark trousers over brown derbies: straight hem over the instep, pressed crease, knee fold, the break, pockets, fly"""
    C = who['colours']
    for s in (-1, 1):
        shoe(F, legs[s]['ankle'], s, legs[s]['turn'], C['shoe'], C['shoe_sh'])
    m = F.m_poly([(-0.090, -0.492), (0.090, -0.492), (0.0895, -0.45), (0.088, -0.41), (0.0, -0.40), (-0.088, -0.41), (-0.0895, -0.45)])
    for s in (-1, 1):
        g = legs[s]
        m |= F.m_tube([g['hip'], g['knee'], g['ankle'], g['ankle'] + np.array([s * 0.002, 0.030])], [0.041, 0.036, 0.035, 0.037])
    m[int(round(F.y - 0.033 * F.h)):, :] = 0
    F.paint(m, C['trousers'], shade=C['trousers_sh'], off=(0.02, 0.0), soft=0.008)
    F.ink([(0.0, -0.425), (0.0, -0.37), (0.0, -0.33)], w=F.iw * 0.9, taper=(1, 3))
    for s in (-1, 1):
        hip, knee, ank = legs[s]['hip'], legs[s]['knee'], legs[s]['ankle']
        F.ink([hip + np.array([s * 0.006, 0.01]), knee + np.array([s * 0.004, 0.0]), ank + np.array([s * 0.004, -0.02])],
              w=F.iw * 0.5, taper=(5, 5))
        F.ink([knee + np.array([-0.014, -0.004]), knee + np.array([0.0, 0.004]), knee + np.array([0.014, -0.004])],
              w=F.iw * 0.45, taper=(3, 3))
        F.ink([ank + np.array([-0.024, -0.008]), ank + np.array([-0.004, 0.002]), ank + np.array([0.012, -0.006])],
              w=F.iw * 0.55, taper=(3, 3))
    F.ink([(0.010, -0.486), (0.012, -0.445), (0.004, -0.430)], w=F.iw * 0.7, taper=(1, 2))
    for s in (-1, 1):
        F.ink([(s * 0.060, -0.488), (s * 0.072, -0.458), (s * 0.082, -0.452)], w=F.iw * 0.6, taper=(2, 3))


def shoe(F, ank, s, turn, colour, shade):
    """a leather derby seen from the front, the toe turned out by `turn`: toe box, sole, toe-cap seam, laces, shine"""
    x0 = ank[0]

    def P(u, v):
        u, v = u * 1.22, v * 1.08
        return (x0 + s * (u + turn * 0.026 * (1 + v / 0.054)), v)
    F.paint(F.m_poly([P(-0.026, -0.050), P(0.024, -0.050), P(0.034, -0.036), P(0.042, -0.018), P(0.040, -0.008),
                      P(0.020, -0.004), P(-0.020, -0.004), P(-0.034, -0.008), P(-0.036, -0.022), P(-0.032, -0.040)]),
            colour, shade=shade, off=(0.010, 0.004), soft=0.005)
    F.paint(F.m_poly([P(-0.037, -0.010), P(0.041, -0.010), P(0.044, -0.004), P(0.036, 0.001), P(-0.032, 0.001), P(-0.039, -0.004)]),
            '#2b1c15', width=F.lw * 0.8)
    F.ink([P(-0.030, -0.020), P(-0.010, -0.028), P(0.016, -0.028), P(0.034, -0.020)], w=F.iw * 0.6, taper=(3, 3))
    for v in (-0.044, -0.038):
        F.ink([P(-0.010, v), P(0.010, v - 0.003)], w=F.iw * 0.6, taper=(1, 1))
    F.soft(F.m_ell(*P(0.012, -0.020), 0.010, 0.0035, 0.0), '#9a7260', 0.002, 0.75, kind='fx')


def office_upper(F, who, arms):
    """a light shirt tucked in, collar, lanyard and badge, pocket, belt; folds where the arms pull"""
    C = who['colours']; SK, SKS = who['skin'], who['skin_sh']
    F.paint(F.m_poly([(-0.034, -0.756), (-0.027, -0.776), (0.027, -0.776), (0.034, -0.756)]), C['shirt_sh'], width=F.lw * 0.8)
    F.paint(F.m_poly([(-0.022, -0.800), (0.022, -0.800), (0.023, -0.745), (0.0, -0.738), (-0.023, -0.745)]), SK, shade=SKS, off=(0.012, 0.004))
    torso = F.m_poly([(-0.030, -0.754), (-0.070, -0.746), (-0.094, -0.736), (-0.108, -0.712), (-0.110, -0.690), (-0.100, -0.600), (-0.092, -0.512),
                      (-0.090, -0.490), (0.090, -0.490), (0.092, -0.512), (0.100, -0.600), (0.110, -0.690), (0.108, -0.712), (0.094, -0.736),
                      (0.070, -0.746), (0.030, -0.754)])
    torso = F.paint(torso, C['shirt'], shade=C['shirt_sh'], off=(0.035, 0.0), soft=0.01)
    F.soft(F.m_poly([(-0.090, -0.515), (0.090, -0.515), (0.090, -0.492), (-0.090, -0.492)], smooth=False) & torso, C['shirt_sh'], 0.006, 0.7)
    F.paint(F.m_poly([(-0.021, -0.752), (0.021, -0.752), (0.0, -0.712)], smooth=False), SK, shade=SKS, off=(0.006, 0.0), outline=False)
    F.soft(F.m_poly([(-0.018, -0.752), (0.018, -0.752), (0.0, -0.735)], smooth=False), SKS, 0.003, 0.7)
    for s in (-1, 1):                              # folds only where something pulls the cloth
        F.ink([(s * 0.034, -0.526), (s * 0.042, -0.511), (s * 0.045, -0.505)], w=F.iw * 0.45, taper=(4, 2))
        if arms[s]['raised']:
            F.ink([(s * 0.092, -0.700), (s * 0.072, -0.686), (s * 0.052, -0.676)], w=F.iw * 0.45, taper=(2, 5))
            F.ink([(s * 0.094, -0.676), (s * 0.078, -0.662), (s * 0.064, -0.655)], w=F.iw * 0.45, taper=(2, 5))
        if arms[s]['waist']:
            F.ink([(s * 0.090, -0.548), (s * 0.078, -0.540), (s * 0.070, -0.538)], w=F.iw * 0.45, taper=(2, 4))
            F.ink([(s * 0.092, -0.566), (s * 0.082, -0.560)], w=F.iw * 0.45, taper=(2, 4))
    for s in (-1, 1):
        F.paint(F.m_poly([(s * 0.026, -0.752), (s * 0.034, -0.750), (s * 0.010, -0.640), (s * 0.003, -0.642)], smooth=False),
                C['lanyard'], shade=C['lanyard_sh'], off=(0.004, 0.0), soft=0.002, width=F.iw * 1.1)
    for s in (-1, 1):
        F.paint(F.m_poly([(s * 0.030, -0.764), (s * 0.006, -0.716), (s * 0.002, -0.735), (s * 0.010, -0.752)]), C['shirt'],
                shade=C['shirt_sh'], off=(0.004, 0.0), soft=0.002, width=F.lw * 0.85)
    F.ink([(0.0, -0.712), (0.0, -0.645)], w=F.iw * 0.8, taper=(1, 1)); F.ink([(0.0, -0.585), (0.0, -0.495)], w=F.iw * 0.8, taper=(1, 1))
    for by in (-0.690, -0.540):
        F.paint(F.m_ell(0.0045, by, 0.0035, 0.0035), '#ffffff', width=F.iw * 0.7)
    F.ink([(0.040, -0.690), (0.078, -0.690), (0.077, -0.648), (0.042, -0.648), (0.040, -0.690)], w=F.iw * 0.7, taper=(1, 1))
    F.paint(F.m_poly([(-0.003, -0.648), (0.007, -0.648), (0.007, -0.636), (-0.003, -0.636)], smooth=False), '#c9ccd2', width=F.iw * 0.8)
    F.paint(F.m_poly([(-0.020, -0.640), (0.024, -0.640), (0.024, -0.585), (-0.020, -0.585)], smooth=False), '#ffffff', shade='#dfe3ea',
            off=(0.006, 0.0), soft=0.003, width=F.lw * 0.8)
    F.paint(F.m_poly([(-0.019, -0.639), (0.023, -0.639), (0.023, -0.628), (-0.019, -0.628)], smooth=False), C['lanyard'], outline=False)
    F.paint(F.m_poly([(-0.014, -0.622), (-0.002, -0.622), (-0.002, -0.606), (-0.014, -0.606)], smooth=False), '#b9c4d4', outline=False)
    F.ink([(0.002, -0.617), (0.018, -0.617)], w=F.iw * 0.7, taper=(1, 1)); F.ink([(0.002, -0.609), (0.014, -0.609)], w=F.iw * 0.7, taper=(1, 1))
    F.ink([(-0.012, -0.597), (0.016, -0.597)], w=F.iw * 0.7, taper=(1, 1))
    F.paint(F.m_poly([(-0.091, -0.505), (0.091, -0.505), (0.091, -0.487), (-0.091, -0.487)], smooth=False), C['belt'], width=F.lw * 0.9)
    F.paint(F.m_poly([(-0.010, -0.507), (0.012, -0.507), (0.012, -0.485), (-0.010, -0.485)], smooth=False), '#c9ccd2', width=F.iw)
    return torso


def office_sleeve(F, who, k, s, cap):
    """the shirt sleeve rolled to just past the elbow, the fold of the roll, a crease on the upper arm"""
    C = who['colours']
    S0, E, W = k['S0'], k['E'], k['W']
    sl_end = E + (W - E) * 0.17
    sleeve = F.m_tube([S0, S0 + (E - S0) * 0.45, E, E + (W - E) * 0.08, sl_end], [0.0275, 0.0272, 0.0238, 0.0240, 0.0246])
    F.paint(sleeve, C['shirt'], shade=C['shirt_sh'], off=(0.014, 0.004), soft=0.006, hide=cap)
    v, u = unit(W - E), unit(E - S0)
    F.soft(F.m_tube([E + (W - E) * 0.08, sl_end], [0.0236, 0.0240]) & sleeve, C['shirt_sh'], 0.002, 0.35)
    nv = np.array([-v[1], v[0]]); mid = E + (W - E) * 0.075
    F.ink([mid - nv * 0.018, mid + nv * 0.018], w=F.iw * 0.8, taper=(2, 2))
    nu = np.array([-u[1], u[0]]); a = S0 + (E - S0) * 0.55
    F.ink([a + nu * 0.012 * s, a + (E - S0) * 0.18 + nu * 0.004 * s], w=F.iw * 0.6, taper=(3, 3))


def bride_lower(F, who, legs):
    """the veil behind, the A-line skirt with pleats and a lace hem"""
    C = who['colours']
    veil = F.m_poly([(-0.05, -0.93), (-0.11, -0.89), (-0.16, -0.78), (-0.21, -0.60), (-0.255, -0.44), (-0.27, -0.38),
                     (-0.25, -0.345), (-0.19, -0.335), (0.0, -0.35), (0.19, -0.335), (0.25, -0.345), (0.27, -0.38),
                     (0.255, -0.44), (0.21, -0.60), (0.16, -0.78), (0.11, -0.89), (0.05, -0.93)])
    F.paint(veil, C['veil'], shade=C['veil_sh'], off=(0.02, 0.0), soft=0.02)
    for s in (-1, 1):
        for a0, a1 in [(0.055, 0.11), (0.09, 0.17), (0.12, 0.225)]:
            F.ink([(s * a0, -0.90 + a0 * 0.5), (s * (a0 + a1) / 2, -0.62), (s * a1, -0.365)], w=F.iw * 0.9, taper=(10, 3))
    skirt = F.m_poly([(-0.066, -0.575), (-0.092, -0.52), (-0.125, -0.43), (-0.168, -0.28), (-0.212, -0.11), (-0.236, -0.035), (-0.225, -0.008),
                      (-0.16, 0.0), (0.0, -0.002), (0.16, 0.0), (0.225, -0.008), (0.236, -0.035), (0.212, -0.11),
                      (0.168, -0.28), (0.125, -0.43), (0.092, -0.52), (0.066, -0.575)])
    F.paint(skirt, C['dress'], shade=C['dress_sh'], off=(0.045, 0.0), soft=0.012)
    for a, b in [(-0.045, -0.17), (-0.022, -0.08), (0.0, 0.01), (0.022, 0.10), (0.045, 0.175)]:
        F.ink([(a, -0.55), (a * 1.6, -0.45), (b, -0.035)], w=F.iw * 0.9, taper=(4, 1))
    zz = [(-0.222 + 0.444 * i / 40, -0.028 + (0.006 if i % 2 else 0.0) + 0.004 * (2 * i / 40 - 1) ** 2) for i in range(41)]
    F.ink(zz, w=F.iw * 0.7, taper=(1, 1))


def bride_upper(F, who, arms):
    """bare shoulders and neck, the bodice with a lace ruffle and straps, the sash and its bow"""
    C = who['colours']; SK, SKS = who['skin'], who['skin_sh']
    chest = F.m_poly([(-0.021, -0.79), (-0.021, -0.752), (-0.05, -0.742), (-0.092, -0.733), (-0.103, -0.715), (-0.10, -0.69),
                      (0.10, -0.69), (0.103, -0.715), (0.092, -0.733), (0.05, -0.742), (0.021, -0.752), (0.021, -0.79)])
    chest = F.paint(chest, SK, shade=SKS, off=(0.012, 0.004))
    F.soft(F.m_poly([(-0.021, -0.775), (0.0, -0.760), (0.021, -0.775), (0.021, -0.752), (0.0, -0.746), (-0.021, -0.752)]), SKS, 0.004, 0.9)
    F.ink([(-0.050, -0.727), (-0.022, -0.722)], w=F.iw * 0.6, taper=(3, 3)); F.ink([(0.022, -0.722), (0.050, -0.727)], w=F.iw * 0.6, taper=(3, 3))
    bod = F.m_poly([(-0.079, -0.703), (0.0, -0.698), (0.079, -0.703), (0.083, -0.672), (0.077, -0.635), (0.066, -0.595), (0.064, -0.585),
                    (-0.064, -0.585), (-0.066, -0.595), (-0.077, -0.635), (-0.083, -0.672)])
    bod = F.paint(bod, C['dress'], shade=C['dress_sh'], off=(0.03, 0.0), soft=0.01)
    F.ink([(-0.078 + 0.156 * i / 28, -0.700 + (0.0035 if i % 2 else -0.0015)) for i in range(29)], w=F.iw * 1.4, taper=(1, 1))
    for s in (-1, 1):
        F.ink([(s * 0.070, -0.703), (s * 0.074, -0.735)], w=F.iw * 0.9, taper=(1, 1))
        F.ink([(s * 0.036, -0.69), (s * 0.030, -0.655), (s * 0.026, -0.62)], w=F.iw * 0.6, taper=(3, 3))
    F.paint(F.m_poly([(-0.066, -0.600), (0.0, -0.596), (0.066, -0.600), (0.069, -0.564), (0.0, -0.560), (-0.069, -0.564)]),
            C['sash'], shade=C['sash_sh'], off=(0.03, 0.0), soft=0.006, width=F.iw * 1.5)
    bx = 0.030
    for s in (-1, 1):
        F.paint(F.m_poly([(bx, -0.580), (bx + s * 0.022, -0.596), (bx + s * 0.030, -0.582), (bx + s * 0.022, -0.565)]),
                C['sash'], shade=C['sash_sh'], off=(0.01, 0.0), soft=0.004, width=F.iw * 1.3)
    F.paint(F.m_ell(bx, -0.580, 0.0075, 0.010), '#f3b2c3', width=F.iw * 1.3)
    F.ink([(bx - 0.003, -0.571), (bx - 0.008, -0.552)], w=F.iw * 1.0, taper=(1, 2))
    F.ink([(bx + 0.003, -0.571), (bx + 0.009, -0.553)], w=F.iw * 1.0, taper=(1, 2))
    return chest | bod


def bride_back(F, who, arms, legs):
    """the bride from behind: the skirt, the bare back and shoulders, the bodice's lace edge and its row of buttons,
    the sash tied in a big bow at the back"""
    C = who['colours']; SK, SKS = who['skin'], who['skin_sh']
    skirt = F.m_poly([(-0.066, -0.575), (-0.092, -0.52), (-0.125, -0.43), (-0.168, -0.28), (-0.212, -0.11), (-0.236, -0.035), (-0.225, -0.008),
                      (-0.16, 0.0), (0.0, -0.002), (0.16, 0.0), (0.225, -0.008), (0.236, -0.035), (0.212, -0.11),
                      (0.168, -0.28), (0.125, -0.43), (0.092, -0.52), (0.066, -0.575)])
    F.paint(skirt, C['dress'], shade=C['dress_sh'], off=(0.045, 0.0), soft=0.012)
    for a, b in [(-0.05, -0.18), (-0.02, -0.07), (0.02, 0.07), (0.05, 0.18)]:
        F.ink([(a, -0.55), (a * 1.6, -0.45), (b, -0.035)], w=F.iw * 0.9, taper=(4, 1))
    skin = F.m_poly([(-0.024, -0.80), (-0.026, -0.752), (-0.05, -0.744), (-0.092, -0.735), (-0.103, -0.715), (-0.10, -0.69),
                     (0.10, -0.69), (0.103, -0.715), (0.092, -0.735), (0.05, -0.744), (0.026, -0.752), (0.024, -0.80)])
    skin = F.paint(skin, SK, shade=SKS, off=(0.012, 0.004))
    for s in (-1, 1):                              # the shoulder blades, the spine
        F.ink([(s * 0.020, -0.728), (s * 0.042, -0.716), (s * 0.052, -0.704)], w=F.iw * 0.5, taper=(4, 4))
    F.soft(F.m_poly([(-0.004, -0.745), (0.004, -0.745), (0.003, -0.705), (-0.003, -0.705)]), SKS, 0.004, 0.8)
    bod = F.m_poly([(-0.083, -0.706), (0.0, -0.702), (0.083, -0.706), (0.083, -0.672), (0.077, -0.635), (0.066, -0.595), (0.064, -0.585),
                    (-0.064, -0.585), (-0.066, -0.595), (-0.077, -0.635), (-0.083, -0.672)])
    bod = F.paint(bod, C['dress'], shade=C['dress_sh'], off=(0.03, 0.0), soft=0.01)
    F.ink([(-0.082 + 0.164 * i / 28, -0.703 + (0.0035 if i % 2 else -0.0015)) for i in range(29)], w=F.iw * 1.4, taper=(1, 1))
    F.ink([(0.0, -0.700), (0.0, -0.602)], w=F.iw * 0.6, taper=(2, 2))
    for k in range(6):
        y = -0.690 + k * 0.016
        F.paint(F.m_ell(0.0, y, 0.0042, 0.0042), '#f3eef5', width=F.iw * 0.7)
    F.paint(F.m_poly([(-0.066, -0.600), (0.0, -0.596), (0.066, -0.600), (0.069, -0.564), (0.0, -0.560), (-0.069, -0.564)]),
            C['sash'], shade=C['sash_sh'], off=(0.03, 0.0), soft=0.006, width=F.iw * 1.5)
    for s in (-1, 1):                              # the bow: two loops and two tails
        F.paint(F.m_poly([(s * 0.004, -0.581), (s * 0.034, -0.606), (s * 0.050, -0.590), (s * 0.044, -0.566), (s * 0.006, -0.575)]),
                C['sash'], shade=C['sash_sh'], off=(0.01, 0.0), soft=0.004, width=F.iw * 1.3)
        F.paint(F.m_poly([(s * 0.004, -0.574), (s * 0.020, -0.540), (s * 0.034, -0.505), (s * 0.022, -0.500), (s * 0.002, -0.560)]),
                C['sash'], shade=C['sash_sh'], off=(0.01, 0.0), soft=0.004, width=F.iw * 1.2)
    F.paint(F.m_ell(0.0, -0.580, 0.010, 0.011), C['sash_sh'], width=F.iw * 1.3)
    return skin | bod


def bride_veil_back(F, who):
    """the veil from under the bun down her back: thin tulle, the back seen through it"""
    C = who['colours']
    veil = F.m_poly([(-0.035, -0.92), (0.035, -0.92), (0.055, -0.84), (0.072, -0.74), (0.082, -0.62), (0.086, -0.53), (0.066, -0.478),
                     (0.0, -0.462), (-0.066, -0.478), (-0.086, -0.53), (-0.082, -0.62), (-0.072, -0.74), (-0.055, -0.84)])
    # thin tulle: no line round it (its hem ruled across the hips like a belt), only its two falling edges
    F.paint(veil, C['veil'], shade=C['veil_sh'], off=(0.02, 0.0), soft=0.02, alpha=0.40, outline=False)
    for s in (-1, 1):
        F.ink([(s * 0.035, -0.92), (s * 0.060, -0.84), (s * 0.078, -0.70), (s * 0.086, -0.55)], w=F.iw * 0.8, taper=(4, 10))
    for s in (-1, 1):
        for a0, a1 in [(0.015, 0.04), (0.035, 0.07)]:
            F.ink([(s * a0, -0.86), (s * (a0 + a1) / 2, -0.66), (s * a1, -0.48)], w=F.iw * 0.6, taper=(10, 3))


def suit_upper(F, who, arms):
    """a white shirt with a black bow tie under a black jacket open in a V, lapels, two buttons, a white flower on the lapel"""
    C = who['colours']; SK, SKS = who['skin'], who['skin_sh']
    F.paint(F.m_poly([(-0.022, -0.800), (0.022, -0.800), (0.023, -0.745), (0.0, -0.738), (-0.023, -0.745)]), SK, shade=SKS, off=(0.012, 0.004))
    body = [(-0.030, -0.756), (-0.070, -0.748), (-0.094, -0.738), (-0.108, -0.714), (-0.111, -0.690), (-0.102, -0.600), (-0.096, -0.512),
            (-0.095, -0.455), (0.095, -0.455), (0.096, -0.512), (0.102, -0.600), (0.111, -0.690), (0.108, -0.714), (0.094, -0.738),
            (0.070, -0.748), (0.030, -0.756)]
    shirt = F.paint(F.m_poly([(-0.034, -0.760), (0.034, -0.760), (0.034, -0.590), (-0.034, -0.590)], smooth=False), C['shirt'],
                    shade=C['shirt_sh'], off=(0.006, 0.0), soft=0.004)
    for s in (-1, 1):                                # the shirt's collar points
        F.paint(F.m_poly([(s * 0.026, -0.762), (s * 0.006, -0.738), (s * 0.002, -0.752), (s * 0.010, -0.764)]), C['shirt'],
                shade=C['shirt_sh'], off=(0.003, 0.0), soft=0.002, width=F.lw * 0.8)
    F.ink([(0.0, -0.738), (0.0, -0.600)], w=F.iw * 0.7, taper=(1, 1))
    F.paint(F.m_ell(0.0035, -0.700, 0.003, 0.003), '#ffffff', width=F.iw * 0.6)
    F.paint(F.m_ell(0.0035, -0.660, 0.003, 0.003), '#ffffff', width=F.iw * 0.6)
    jacket = F.m_poly(body).astype(bool) & ~F.m_poly([(-0.034, -0.770), (0.034, -0.770), (0.0, -0.598)], smooth=False).astype(bool)
    jacket = F.paint(jacket.astype(np.uint8), C['jacket'], shade=C['jacket_sh'], off=(0.035, 0.0), soft=0.01)
    for s in (-1, 1):                                # lapels: from the collar, a notch, down to the button
        lap = F.m_poly([(s * 0.032, -0.758), (s * 0.058, -0.746), (s * 0.060, -0.712), (s * 0.050, -0.700), (s * 0.054, -0.690),
                        (s * 0.006, -0.600), (s * 0.002, -0.612)], smooth=False)
        F.paint(lap, C['lapel'], shade=C['jacket_sh'], off=(0.008, 0.0), soft=0.003, width=F.lw * 0.75)
    for by in (-0.575, -0.525):
        F.paint(F.m_ell(0.006, by, 0.0045, 0.0045), '#3a3b42', width=F.iw * 0.7)
    F.ink([(0.003, -0.598), (0.003, -0.458)], w=F.iw * 0.8, taper=(1, 1))
    for s in (-1, 1):
        F.ink([(s * 0.062, -0.520), (s * 0.084, -0.522)], w=F.iw * 0.7, taper=(1, 1))     # hip pockets
        F.ink([(s * 0.040, -0.700), (s * 0.034, -0.640), (s * 0.030, -0.600)], w=F.iw * 0.5, taper=(3, 3))   # darts
    bow = F.m_poly([(-0.019, -0.759), (-0.003, -0.751), (0.003, -0.751), (0.019, -0.759), (0.019, -0.739), (0.003, -0.747),
                    (-0.003, -0.747), (-0.019, -0.739)], smooth=False)
    F.paint(bow, '#18181c', shade='#000000', off=(0.004, 0.0), soft=0.002, width=F.iw * 0.9)
    F.paint(F.m_ell(0.0, -0.749, 0.0045, 0.0055), '#2c2d33', width=F.iw * 0.9)
    fx, fy = 0.064, -0.700                           # the flower on his left lapel (viewer's right)
    F.paint(F.m_poly([(fx - 0.004, fy + 0.004), (fx - 0.016, fy + 0.020), (fx - 0.006, fy + 0.012)]), '#5aa35a', width=F.iw * 0.6)
    m = F.blank()
    for k in range(5):
        a = k * 2 * np.pi / 5 - np.pi / 2
        m |= F.m_ell(fx + np.cos(a) * 0.0075, fy + np.sin(a) * 0.0075, 0.0065, 0.0065)
    F.paint(m, '#ffffff', shade='#e2e6ee', off=(0.003, 0.002), soft=0.002, width=F.iw * 0.8)
    F.paint(F.m_ell(fx, fy, 0.0030, 0.0030), '#f4d27a', outline=False)
    return jacket | shirt


def suit_sleeve(F, who, k, s, cap):
    """the jacket's sleeve to the wrist, the white shirt cuff showing below it"""
    C = who['colours']
    S0, E, W = k['S0'], k['E'], k['W']
    fd = unit(W - E)
    F.paint(F.m_tube([W - fd * 0.040, W - fd * 0.014], [0.0185, 0.0180]), C['shirt'], shade=C['shirt_sh'], off=(0.004, 0.0),
            soft=0.002, width=F.lw * 0.8)
    end = W - fd * 0.034
    sl = F.m_tube([S0, S0 + (E - S0) * 0.45, E, end], [0.0285, 0.0280, 0.0250, 0.0230])
    F.paint(sl, C['jacket'], shade=C['jacket_sh'], off=(0.014, 0.004), soft=0.006, hide=cap)
    u = unit(E - S0); nu = np.array([-u[1], u[0]])
    F.ink([E - u * 0.010 + nu * 0.010 * s, E + fd * 0.004, E + fd * 0.012 - nu * 0.008 * s], w=F.iw * 0.6, taper=(3, 3))  # elbow fold


def gown_lower(F, who, legs):
    """a long A-line skirt to the floor, soft folds"""
    C = who['colours']
    skirt = F.m_poly([(-0.064, -0.575), (-0.086, -0.52), (-0.110, -0.43), (-0.140, -0.28), (-0.170, -0.11), (-0.184, -0.030),
                      (-0.172, -0.006), (-0.12, 0.0), (0.0, -0.002), (0.12, 0.0), (0.172, -0.006), (0.184, -0.030), (0.170, -0.11),
                      (0.140, -0.28), (0.110, -0.43), (0.086, -0.52), (0.064, -0.575)])
    F.paint(skirt, C['dress'], shade=C['dress_sh'], off=(0.040, 0.0), soft=0.012)
    for a, b in [(-0.040, -0.120), (-0.014, -0.045), (0.016, 0.050), (0.042, 0.125)]:
        F.ink([(a, -0.53), (a * 1.5, -0.40), (b, -0.030)], w=F.iw * 0.6, taper=(6, 2))


def gown_upper(F, who, arms):
    """bare shoulders, a fitted bodice with a sweetheart neckline and thin straps, a ribbon at the waist"""
    C = who['colours']; SK, SKS = who['skin'], who['skin_sh']
    chest = F.m_poly([(-0.021, -0.79), (-0.021, -0.752), (-0.05, -0.742), (-0.092, -0.733), (-0.103, -0.715), (-0.10, -0.69),
                      (0.10, -0.69), (0.103, -0.715), (0.092, -0.733), (0.05, -0.742), (0.021, -0.752), (0.021, -0.79)])
    chest = F.paint(chest, SK, shade=SKS, off=(0.012, 0.004))
    F.soft(F.m_poly([(-0.021, -0.775), (0.0, -0.760), (0.021, -0.775), (0.021, -0.752), (0.0, -0.746), (-0.021, -0.752)]), SKS, 0.004, 0.9)
    F.ink([(-0.050, -0.727), (-0.022, -0.722)], w=F.iw * 0.6, taper=(3, 3)); F.ink([(0.022, -0.722), (0.050, -0.727)], w=F.iw * 0.6, taper=(3, 3))
    bod = F.m_poly([(-0.079, -0.700), (-0.040, -0.712), (-0.012, -0.704), (0.0, -0.694), (0.012, -0.704), (0.040, -0.712), (0.079, -0.700),
                    (0.083, -0.672), (0.077, -0.635), (0.066, -0.595), (0.064, -0.575), (-0.064, -0.575), (-0.066, -0.595),
                    (-0.077, -0.635), (-0.083, -0.672)])
    bod = F.paint(bod, C['dress'], shade=C['dress_sh'], off=(0.03, 0.0), soft=0.01)
    for s in (-1, 1):
        F.ink([(s * 0.066, -0.704), (s * 0.072, -0.736)], w=F.iw * 0.9, taper=(1, 1))
        F.ink([(s * 0.034, -0.69), (s * 0.028, -0.640), (s * 0.026, -0.60)], w=F.iw * 0.6, taper=(3, 3))
    F.paint(F.m_poly([(-0.066, -0.592), (0.0, -0.589), (0.066, -0.592), (0.067, -0.574), (0.0, -0.571), (-0.067, -0.574)]),
            C['ribbon'], shade=C['dress_sh'], off=(0.02, 0.0), soft=0.004, width=F.iw * 1.2)
    return chest | bod


COSTUMES = {
    'suit': dict(lower=office_lower, upper=suit_upper, sleeve=suit_sleeve),
    'gown': dict(lower=gown_lower, upper=gown_upper, sleeve=None),
    'office': dict(lower=office_lower, upper=office_upper, sleeve=office_sleeve),
    'bride': dict(lower=bride_lower, upper=bride_upper, sleeve=None, back=bride_back, back_over=bride_veil_back),
}


# ================================================================================================ props held in both hands
def ring_tray(F, who, arms):
    """a small tray covered in red velvet, a gold rim, two rings on a cushion — resting on both hands"""
    Wr, Wl = arms[-1]['W'], arms[1]['W']
    cx, cy = (Wr[0] + Wl[0]) / 2, (Wr[1] + Wl[1]) / 2 - 0.004
    w = abs(Wl[0] - Wr[0]) / 2 + 0.016
    top = F.m_poly([(cx - w, cy - 0.016), (cx + w, cy - 0.016), (cx + w * 0.96, cy + 0.006), (cx - w * 0.96, cy + 0.006)])
    F.paint(F.m_poly([(cx - w * 0.97, cy), (cx + w * 0.97, cy), (cx + w * 0.93, cy + 0.020), (cx - w * 0.93, cy + 0.020)], smooth=False),
            '#e2b34a', shade='#b98a2a', off=(0.010, 0.0), soft=0.003, width=F.lw * 0.85)            # the gold rim, seen in front
    F.paint(top, '#c41f33', shade='#8d1222', off=(0.014, 0.004), soft=0.006, width=F.lw * 0.85)       # the velvet
    F.paint(F.m_poly([(cx - 0.026, cy - 0.012), (cx + 0.026, cy - 0.012), (cx + 0.024, cy - 0.001), (cx - 0.024, cy - 0.001)]),
            '#a8192b', shade='#7a0f1c', off=(0.006, 0.002), soft=0.003, width=F.iw * 0.8)              # the cushion
    for dx in (-0.010, 0.010):                       # two gold rings standing in the cushion
        ring = F.m_ell(cx + dx, cy - 0.016, 0.0085, 0.0095).astype(bool) & ~F.m_ell(cx + dx, cy - 0.016, 0.0050, 0.0062).astype(bool)
        F.paint(ring.astype(np.uint8), '#f0c85a', shade='#c0912e', off=(0.003, 0.002), soft=0.001, width=F.iw * 0.8)
    F.c.fill(F.m_ell(cx - 0.012, cy - 0.022, 0.0016, 0.0016).astype(np.float32), '#ffffff', slop=0, wander=0, knock=False, kind='fx')


PROPS = {'ring_tray': ring_tray}


# ================================================================================================ characters
CHARACTERS = {
    'Bạn': dict(build='man', skin='#fad9c3', skin_sh='#f0b99c', hair='side_part', hair_c='#3b2621', hair_sh='#24160f',
                hair_hi='#5a3d33', glasses=True, blush=0.40, brow='thick', costume='office',
                colours=dict(shirt='#c4e0f4', shirt_sh='#94c0e2', trousers='#4b505b', trousers_sh='#363a43', shoe='#5b3b2b',
                             shoe_sh='#3e271c', lanyard='#2f6fd1', lanyard_sh='#2153a6', belt='#2e2e33')),
    'Chú rể': dict(build='man', skin='#fad9c3', skin_sh='#f0b99c', hair='slick', hair_c='#2a1d19', hair_sh='#160e0b',
                   hair_hi='#6a5048', glasses=False, blush=0.35, brow='thick', costume='suit',
                   colours=dict(shirt='#fbfbfd', shirt_sh='#dde2ea', jacket='#2a2b32', jacket_sh='#16171c', lapel='#33343c',
                                trousers='#25262d', trousers_sh='#15161b', shoe='#1e1e22', shoe_sh='#0c0c0e')),
    'Cô phù dâu': dict(build='woman', skin='#fad9c3', skin_sh='#f0b99c', hair='curly_long', hair_c='#7a4b33', hair_sh='#54311f',
                       hair_hi='#a8775a', glasses=False, blush=0.70, brow='thin', lashes=True, costume='gown',
                       colours=dict(dress='#f8c4d4', dress_sh='#e9a0b8', ribbon='#ec8fae')),
    'Cô dâu': dict(build='woman', skin='#fad9c3', skin_sh='#f0b99c', hair='bun', hair_c='#3b2621', hair_sh='#24160f',
                   hair_hi='#5a3d33', glasses=False, blush=0.70, brow='thin', lashes=True, costume='bride',
                   colours=dict(dress='#fefdfb', dress_sh='#e9e1ef', veil='#f9f9fc', veil_sh='#e7e6ef', sash='#f6c6d3', sash_sh='#e9a3b6')),
}

# ================================================================================================ sample actions
# examples of what a shot passes — a shot writes its own from the script (any arm, any point, any look)
ACTIONS = {
    'đứng': dict(eye='open', mouth='smile', stance='rest', hip=0.014, shoulders=-0.10, tilt=3, r='hang2', l='hang'),
    'cười vẫy': dict(eye='happy', mouth='grin', l='wave', stance='rest_l', hip=-0.012, shoulders=0.12, tilt=6, look=(0.2, 0)),
    'xem điện thoại': dict(eye='open', mouth='flat', look=(-0.5, 1.0), r='phone', tilt=-7, nod=0.010, slump=0.004, stance='rest',
                           hip=0.008, shoulders=-0.05),
    'ngạc nhiên': dict(eye='wide', mouth='o', r='up', l='up2', stance='wide', slump=-0.012, shoulders=0.04, tilt=-2),
    'gãi đầu': dict(eye='happy', mouth='side', l='scratch', tilt=8, stance='rest', hip=0.010, shoulders=0.10, brow=(0.0, -0.005)),
    'chỉ tay': dict(eye='open', mouth='grin', look=(1.0, 0.0), r='hip', l='point', tilt=4, stance='rest_l', hip=-0.012, shoulders=0.07),
    'suy nghĩ': dict(eye='open', mouth='flat', look=(-0.8, -1.0), r='chin', l='hip', tilt=-7, stance='rest', hip=0.012,
                     shoulders=-0.06, brow=(-0.004, 0.003)),
    'thở dài': dict(eye='half', mouth='sigh', tilt=5, nod=0.014, slump=0.020, stance='even', r='hang2', l='hang2'),
    'hát': dict(eye='happy', mouth='A', r='mic', l='palm', stance='rest', hip=0.010, shoulders=-0.05, tilt=-3),
    # written from a shot, not a shortcut: reaching for something on a shelf up to the right, eyes on it
    'với đồ': dict(eye='open', mouth='flat', stance='rest', hip=0.012, shoulders=0.10, tilt=-4,
                   l={'reach': (0.30, -0.86), 'hand': 'open', 'ax': (0.3, -1.0)}, look_at=(0.36, -0.95)),
}


# ================================================================================================ the figures contract
ADULT_PX = 420                     # s = 1.0: an adult this tall (px) on a 1920×1080 frame

# what each mood / pose of the figures contract (paint-figures) means here; any act key given to figure() wins
MOODS = {
    'smile': dict(eye='open', mouth='smile'),
    'sad': dict(eye='half', mouth='sigh', brow=(0.0, 0.004), nod=0.008, slump=0.010),
    'surprised': dict(eye='wide', mouth='o', brow=(0.0, -0.006)),
    'angry': dict(eye='open', mouth='flat', brow=(-0.004, 0.005)),
    'sleep': dict(eye='half', mouth='flat', nod=0.014, slump=0.014),
}
POSES = {
    'stand': dict(stance='rest', hip=0.010, shoulders=-0.06, r='hang2', l='hang'),
    'bow': dict(stance='even', nod=0.016, slump=0.010, r='hang2', l='hang2', look=(0.0, 1.0)),
    'hold': dict(stance='rest', hip=0.010, shoulders=-0.05, r='hang2',
                 l={'like': 'phone', 'hold': None, 'hand': 'fist'}, look=(0.0, 0.6)),
    # not drawn yet: sitting legs — a seated character is drawn standing until the builder has a seated stance
    'sit': dict(stance='even', r='rest', l='rest'),
}
# not drawn yet: profile views — 'left'/'right' turn the head and eyes; 'back' is the figure from behind (`back`)
FACINGS = {'front': {}, 'left': dict(look=(-1.0, 0.0), tilt=5), 'right': dict(look=(1.0, 0.0), tilt=-5), 'back': dict(back=True)}


def head_of(x, y, h, act=None):
    """the head's centre and height on the canvas for a figure h px tall standing at (x, y)"""
    act = act or {}
    return x, y - h * (0.86 - act.get('nod', 0.0) - act.get('slump', 0.0)), h * 0.21


def figure(c, x, y, s, who, mood='smile', facing='front', pose='stand', **act):
    """the figures contract: draw `who` (a CHARACTERS-style dict) at (x, y) = between the feet, s × ADULT_PX tall;
    mood / facing / pose are the contract's names, `act` any action keys of the module doc on top (r=, l=, look_at=…).
    Returns (head_x, head_y, head_h)."""
    a = dict(POSES.get(pose, POSES['stand']))
    a.update(MOODS.get(mood, MOODS['smile']))
    a.update(FACINGS.get(facing, {}))
    a.update(act)
    h = ADULT_PX * s
    draw(c, x, y, h, who, a)
    return head_of(x, y, h, a)

