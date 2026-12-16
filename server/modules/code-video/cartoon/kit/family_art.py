"""The family of the film's "Gia đình" chapter, drawn once for every scene that needs them: Bố, Mẹ, Người con (sitting
cross-legged on the floor), their living room at night, the reed mat and the round aluminium tray with dinner.

Characters: BO, ME, CON. A seated figure is placed with `sit(who, act, x, floor_y, h)` — `floor_y` is where they sit
(the figure's feet point lies 0.345 h below it). Poses with `act(r, l, ...)`, arms with `arm(E, W, ax, hand, hold)`.
"""
import numpy as np, cv2
from PIL import Image, ImageDraw
import kit
from kit import k, kd, rect, ell, rng, line, S, P, Cartoon
import layers1 as L

FLOOR = 0.345                                  # the floor under a cross-legged figure, in figure units above `feet`


# ================================================================================================ poses
def arm(E, W, ax, hand, hold=None):
    d = dict(like='hang2', E=list(E), W=list(W), ax=list(ax), hand=hand)
    if hold:
        d['hold'] = hold
    return d


LAP = arm((0.134, -0.572), (0.074, -0.462), (-0.55, 0.85), 'rest')        # hand resting in the lap
KNEES = arm((0.148, -0.562), (0.142, -0.452), (-0.10, 1.0), 'hang')       # hand on the knee


def act(r=LAP, l=LAP, eye='open', mouth='flat', look=(0.0, 0.0), br=0.0, bl=0.0, tilt=0.0, nod=0.0, hy=0.0, slump=0.0,
        hx=0.0):
    return dict(eye=eye, mouth=mouth, look=[look[0], look[1]], brow=[br, bl], tilt=tilt, nod=nod, slump=slump, lean=0.0,
                head=[hx, hy], stance='even', r=r, l=l)


def sit(who, a, x, floor, h, s=1.25, box=None):
    box = box or (int(x - 0.27 * h), int(floor - 0.69 * h), int(x + 0.27 * h), int(min(1080, floor + 0.06 * h)))
    return kit.person(who, a, h, box, (x, round(floor + FLOOR * h, 1)), s)


def talk(T, f, rest='flat'):
    """(mouth, head bob) by the voice"""
    lv = T.level(f)
    if lv < 0.16:
        return rest, 0.0
    if lv < 0.45:
        return 'm1', 0.003
    return ('mo' if ((f - f % 2) // 4) % 3 == 1 else 'm2'), 0.006


# ================================================================================================ faces
_eyes, _mouth = P.eyes, P.mouth


def eyes(F, who, kind, look):
    if kind != 'f_squint':                                      # narrowed, suspicious: a flat lid low over the eye
        return _eyes(F, who, kind, look)
    for s in (-1, 1):
        ex, ey = s * P.EYE_X, P.EYE_Y + 0.003
        ix = ex + look[0] * 0.0048
        eye = F.m_ell(ix, ey, 0.0082, 0.0100) & F.m_poly([(ex - 0.03, ey - 0.0022), (ex + 0.03, ey - 0.0022),
                                                          (ex + 0.03, ey + 0.0062), (ex - 0.03, ey + 0.0062)], smooth=False)
        F.paint(eye, P.INK_DARK, outline=False)
        F.ink([(ex - 0.0135, ey - 0.0022), (ex, ey - 0.0034), (ex + 0.0135, ey - 0.0022)], w=F.iw * 1.35, taper=(2, 2))
        F.ink([(ex - 0.0095, ey + 0.0088), (ex, ey + 0.0072), (ex + 0.0095, ey + 0.0088)], w=F.iw * 0.8, taper=(3, 3))
    F.c.rng = np.random.default_rng(301)


def mouth(F, kind):
    if kind != 'f_whistle':                                     # pursed, whistling
        return _mouth(F, kind)
    F.paint(F.m_ell(0.008, -0.791, 0.0062, 0.0070), P.MOUTH, width=F.iw * 1.5)
    F.paint(F.m_ell(0.008, -0.791, 0.0026, 0.0032), '#5a1c1c', outline=False)
    F.c.rng = np.random.default_rng(302)


P.eyes, P.mouth = eyes, mouth


# ================================================================================================ sitting cross-legged
def _foot(F, who, x, y, d):
    """a bare foot seen from the front-side, its toes toward d (+1 right)"""
    SK, SKS = who['skin'], who['skin_sh']
    F.paint(F.m_poly([(x - d * 0.026, y - 0.016), (x + d * 0.008, y - 0.020), (x + d * 0.030, y - 0.010), (x + d * 0.034, y + 0.006),
                      (x + d * 0.020, y + 0.016), (x - d * 0.014, y + 0.015), (x - d * 0.028, y + 0.002)]), SK, shade=SKS,
            off=(0.004, -0.006), soft=0.003)
    for i in range(3):
        px = x + d * (0.012 + i * 0.007)
        F.ink([(px, y + 0.002 - i * 0.004), (px + d * 0.008, y + 0.004 - i * 0.005)], w=F.iw * 0.6, taper=(1, 1))


def crossed(shorts=False, flowers=False):
    """legs folded on the floor: the thighs run out to the knees, the shins cross back, a bare foot peeks under each"""
    def lower(F, who, legs):
        C = who['colours']; SK, SKS = who['skin'], who['skin_sh']
        pc, ps = C['trousers'], C['trousers_sh']
        seat = F.m_poly([(-0.088, -0.515), (0.088, -0.515), (0.116, -0.455), (0.122, -0.385), (0.0, -0.362), (-0.122, -0.385),
                         (-0.116, -0.455)])
        F.paint(seat, pc, shade=ps, off=(0.020, 0.0), soft=0.01)
        for s in (-1, 1):
            end = (s * 0.196, -0.400)
            thigh = F.m_tube([(s * 0.060, -0.465), (s * 0.135, -0.428), end], [0.046, 0.043, 0.037])
            F.paint(thigh, pc, shade=ps, off=(0.006, -0.012), soft=0.008)
        for s, y0, y1 in ((-1, -0.392, -0.366), (1, -0.384, -0.347)):      # the back shin, then the front one
            a, m, b = (s * 0.196, y0), (s * 0.060, (y0 + y1) / 2 - 0.004), (-s * 0.072, y1)
            _foot(F, who, -s * 0.108, y1 + 0.002, -s)
            if shorts:
                F.paint(F.m_tube([a, m, b], [0.028, 0.025, 0.018]), SK, shade=SKS, off=(0.002, -0.012), soft=0.006)
                knee = F.m_tube([a, (s * 0.150, y0 + 0.004)], [0.036, 0.033])
                F.paint(knee, pc, shade=ps, off=(0.004, -0.010), soft=0.006)
            else:
                sh = F.paint(F.m_tube([a, m, b], [0.036, 0.029, 0.022]), pc, shade=ps, off=(0.002, -0.014), soft=0.006)
                if flowers:
                    _dots(F, sh, C, ((s * 0.150, y0 - 0.004), (s * 0.075, y0 + 0.012), (s * 0.005, y1 - 0.004)))
        if flowers:
            _dots(F, seat, C, ((-0.070, -0.450), (0.010, -0.420), (0.080, -0.470)))
    return lower


def _dots(F, mask, C, pts, r=0.0075):
    """small five-petal flowers printed on cloth, kept inside it"""
    for cx, cy in pts:
        m = F.blank()
        for i in range(5):
            a = i * 2 * np.pi / 5 - np.pi / 2
            m |= F.m_ell(cx + np.cos(a) * r * 0.75, cy + np.sin(a) * r * 0.75, r * 0.52, r * 0.52)
        F.c.fill((m.astype(bool) & mask.astype(bool)).astype(np.float32), C['flower'], slop=0, wander=0, drift=0, knock=False, kind='fx')
        F.c.fill((F.m_ell(cx, cy, r * 0.36, r * 0.36).astype(bool) & mask.astype(bool)).astype(np.float32), '#fbe39a', slop=0,
                 wander=0, drift=0, knock=False, kind='fx')


# ================================================================================================ tops
def _neck(F, who):
    F.paint(F.m_poly([(-0.022, -0.800), (0.022, -0.800), (0.023, -0.745), (0.0, -0.736), (-0.023, -0.745)]), who['skin'],
            shade=who['skin_sh'], off=(0.012, 0.004))


TORSO_M = [(-0.030, -0.754), (-0.070, -0.746), (-0.094, -0.736), (-0.110, -0.710), (-0.108, -0.680), (-0.096, -0.590),
           (-0.090, -0.515), (-0.092, -0.478), (0.092, -0.478), (0.090, -0.515), (0.096, -0.590), (0.108, -0.680),
           (0.110, -0.710), (0.094, -0.736), (0.070, -0.746), (0.030, -0.754)]


def _plaid(F, mask, C, lines):
    for a, b in lines:
        a_, b_ = np.asarray(a, float), np.asarray(b, float)
        u = P.unit(b_ - a_); n = np.array([-u[1], u[0]]) * 0.0024
        m = F.m_poly([a_ + n, b_ + n, b_ - n, a_ - n], smooth=False).astype(bool) & mask.astype(bool)
        F.c.fill(m.astype(np.float32) * 0.85, C['check'], slop=0, wander=0, drift=0, knock=False, kind='fx')


def bo_upper(F, who, arms):
    C = who['colours']
    _neck(F, who)
    torso = F.paint(F.m_poly(TORSO_M), C['shirt'], shade=C['shirt_sh'], off=(0.035, 0.0), soft=0.01)
    _plaid(F, torso, C, [((x, -0.78), (x, -0.46)) for x in (-0.085, -0.052, -0.019, 0.019, 0.052, 0.085)] +
           [((-0.13, y), (0.13, y)) for y in (-0.705, -0.660, -0.615, -0.570, -0.525)])
    F.paint(F.m_poly([(-0.022, -0.754), (0.022, -0.754), (0.0, -0.712)], smooth=False), who['skin'], shade=who['skin_sh'],
            off=(0.006, 0.0), outline=False)
    F.ink([(0.0, -0.712), (0.0, -0.480)], w=F.iw * 0.9, taper=(1, 1))
    for y in (-0.680, -0.625, -0.570, -0.515):
        F.paint(F.m_ell(0.007, y, 0.0040, 0.0040), '#ffffff', width=F.iw * 0.7)
    for s in (-1, 1):
        F.paint(F.m_poly([(s * 0.030, -0.764), (s * 0.004, -0.716), (s * 0.042, -0.714), (s * 0.048, -0.750)]), C['shirt'],
                shade=C['shirt_sh'], off=(0.004, 0.0), soft=0.002, width=F.lw * 0.85)
    return torso


def me_upper(F, who, arms):
    C = who['colours']
    _neck(F, who)
    torso = F.m_poly([(-0.028, -0.754), (-0.066, -0.746), (-0.092, -0.732), (-0.102, -0.708), (-0.090, -0.680), (-0.076, -0.620),
                      (-0.074, -0.560), (-0.088, -0.478), (0.088, -0.478), (0.074, -0.560), (0.076, -0.620), (0.090, -0.680),
                      (0.102, -0.708), (0.092, -0.732), (0.066, -0.746), (0.028, -0.754)])
    torso = F.paint(torso, C['shirt'], shade=C['shirt_sh'], off=(0.030, 0.0), soft=0.01)
    _dots(F, torso, C, ((-0.064, -0.700), (-0.030, -0.650), (0.040, -0.690), (0.066, -0.630), (-0.056, -0.575), (0.022, -0.580),
                        (-0.012, -0.515), (0.060, -0.520), (-0.070, -0.500), (-0.040, -0.732), (0.070, -0.725)))
    v = F.m_poly([(-0.024, -0.756), (0.024, -0.756), (0.0, -0.716)], smooth=False)
    F.paint(v, who['skin'], shade=who['skin_sh'], off=(0.006, 0.0), outline=False)
    F.ink([(-0.030, -0.756), (0.0, -0.710), (0.030, -0.756)], w=F.lw * 1.1, taper=(1, 1))
    F.ink([(0.0, -0.710), (0.0, -0.482)], w=F.iw * 0.8, taper=(1, 1))
    for y in (-0.670, -0.615, -0.560):
        F.paint(F.m_ell(0.0065, y, 0.0036, 0.0036), '#f4ecfa', width=F.iw * 0.7)
    return torso


def con_upper(F, who, arms):
    C = who['colours']
    white, grey, dark = '#f7f7f5', '#c9ccd4', '#8d919c'
    F.paint(F.m_tube([(-0.052, -0.742), (-0.038, -0.772), (0.0, -0.784), (0.038, -0.772), (0.052, -0.742)],
                     [0.009, 0.009, 0.009, 0.009, 0.009]), white, shade=grey, off=(0.004, 0.003), width=F.lw * 0.8)
    _neck(F, who)
    torso = F.paint(F.m_poly(TORSO_M), C['shirt'], shade=C['shirt_sh'], off=(0.035, 0.0), soft=0.01)
    F.paint(F.m_poly([(-0.027, -0.754), (0.027, -0.754), (0.016, -0.734), (0.0, -0.728), (-0.016, -0.734)]), who['skin'],
            shade=who['skin_sh'], off=(0.008, 0.0), width=F.lw * 0.8)
    F.ink([(-0.033, -0.752), (-0.020, -0.728), (0.0, -0.720), (0.020, -0.728), (0.033, -0.752)], w=F.lw * 0.8, taper=(1, 1))
    for s in (-1, 1):                                            # the white headphones round the neck: two cups
        cup = F.paint(F.m_ell(s * 0.052, -0.722, 0.021, 0.029, s * 0.35), white, shade=grey, off=(0.008, 0.004), soft=0.004)
        F.paint(F.m_ell(s * 0.043, -0.721, 0.009, 0.022, s * 0.35), dark, width=F.iw * 0.8)
    return torso


def short_sleeve(F, who, k_, s, cap):
    C = who['colours']
    S0, E = k_['S0'], k_['E']
    end = S0 + (E - S0) * 0.66
    sl = F.paint(F.m_tube([S0, S0 + (E - S0) * 0.35, end], [0.0300, 0.0292, 0.0270]), C['shirt'], shade=C['shirt_sh'],
                 off=(0.012, 0.004), soft=0.006, hide=cap)
    u = P.unit(E - S0); n = np.array([-u[1], u[0]])
    printed = sl
    if k_.get('touch'):                          # the forearm comes up in front of the sleeve (a hand at the face)
        W = k_['W']
        fore = F.paint(F.m_tube([E + (W - E) * 0.16, E + (W - E) * 0.75, W], [0.0205, 0.0158, 0.0128]), who['skin'],
                       shade=who['skin_sh'], off=(0.008, 0.003), soft=0.004, width=F.lw * 0.8)
        printed = sl & ~cv2.dilate(fore.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool)
    if 'check' in C:
        for d in (0.30, 0.52):
            p = S0 + (E - S0) * d
            _plaid(F, printed, C, [(p - n * 0.04, p + n * 0.04)])
        _plaid(F, printed, C, [(S0, end)])
    if not k_.get('touch'):
        F.ink([end - u * 0.010 - n * 0.024, end - u * 0.010 + n * 0.024], w=F.iw * 0.8, taper=(2, 2))


def me_sleeve(F, who, k_, s, cap):
    C = who['colours']
    S0, E, W = k_['S0'], k_['E'], k_['W']
    fd = P.unit(W - E); end = W - fd * 0.018
    sl = F.paint(F.m_tube([S0, S0 + (E - S0) * 0.45, E, end], [0.0265, 0.0252, 0.0215, 0.0180]), C['shirt'], shade=C['shirt_sh'],
                 off=(0.012, 0.004), soft=0.006, hide=cap)
    _dots(F, sl, C, (tuple(S0 + (E - S0) * 0.55), tuple(E + (end - E) * 0.45)), 0.0062)


P.COSTUMES['f_bo_sit'] = dict(lower=crossed(), upper=bo_upper, sleeve=short_sleeve)
P.COSTUMES['f_me_sit'] = dict(lower=crossed(flowers=True), upper=me_upper, sleeve=me_sleeve)
P.COSTUMES['f_con_sit'] = dict(lower=crossed(shorts=True), upper=con_upper, sleeve=short_sleeve)


# ================================================================================================ hair
def bo_front(F, who, nod):
    """short black hair parted at the side, grey at both temples; brown-framed reading glasses; a forehead line"""
    P.hair_side_part_front(F, who, nod)
    for s in (-1, 1):
        for dy in (0.0, 0.012):
            F.c.fill(F.m_tube([(s * 0.069, -0.846 + dy), (s * 0.075, -0.882 + dy)], [0.0030, 0.0024]).astype(np.float32),
                     '#c3beb9', slop=0, wander=0, knock=False, kind='fx')
    F.fy = nod
    F.ink([(-0.020, -0.893), (0.0, -0.896), (0.020, -0.893)], w=F.iw * 0.55, taper=(4, 4))
    for s in (-1, 1):
        cx, cy = s * 0.033, -0.833
        lens = F.m_poly([(cx - 0.024, cy - 0.016), (cx + 0.024, cy - 0.016), (cx + 0.024, cy + 0.008), (cx + 0.014, cy + 0.018),
                         (cx - 0.014, cy + 0.018), (cx - 0.024, cy + 0.008)])
        F.soft(lens, '#d6ecfa', 0.0015, 0.20, kind='fx')
        ring = lens.astype(bool) & ~cv2.erode(lens, np.ones((max(3, int(F.h * 0.0058)) | 1,) * 2, np.uint8)).astype(bool)
        F.c.fill(ring.astype(np.float32), '#7a4a1e', slop=0, wander=0, drift=0, knock=False, kind='fx')
        F.ink([(s * 0.056, cy - 0.006), (s * 0.072, -0.834)], w=F.lw * 0.8, taper=(1, 1))
    F.ink([(-0.009, -0.840), (0.0, -0.844), (0.009, -0.840)], w=F.lw * 0.9, taper=(1, 1))
    F.fy = 0.0


P.HAIRS['f_bo'] = dict(back=P.hair_side_part_back, front=bo_front, ears=True)


def me_behind(F, who):
    """the low bun at her nape, showing beside the neck"""
    F.paint(F.m_ell(0.062, -0.772, 0.036, 0.033), who['hair_c'], shade=who['hair_sh'], off=(0.010, 0.006), soft=0.006)
    F.ink([(0.052, -0.788), (0.074, -0.778), (0.082, -0.762)], w=F.iw * 0.6, taper=(3, 3))


def me_back(F, who):
    F.paint(F.m_poly([(-0.078, -0.83), (-0.083, -0.895), (-0.058, -0.938), (0.0, -0.950), (0.058, -0.938), (0.083, -0.895),
                      (0.078, -0.83), (0.0, -0.82)]), who['hair_c'], shade=who['hair_sh'], off=(0.012, 0.006))


def me_front(F, who, nod):
    for s in (-1, 1):
        lock = [(0.0, -0.932), (s * 0.004, -0.908), (s * 0.028, -0.891), (s * 0.052, -0.878), (s * 0.064, -0.858),
                (s * 0.068, -0.836), (s * 0.078, -0.842), (s * 0.082, -0.880), (s * 0.064, -0.922), (s * 0.032, -0.943)]
        F.paint(F.m_poly(lock), who['hair_c'], shade=who['hair_sh'], off=(0.010, 0.004), soft=0.006)
        F.ink([(s * 0.012, -0.922), (s * 0.038, -0.906), (s * 0.062, -0.882)], w=F.iw * 0.5, taper=(2, 5))
        F.soft(F.m_ell(s * 0.044, -0.912, 0.018, 0.005, s * 0.5), who['hair_hi'], 0.003, 0.8)


def me_pearls(F, who):
    for s in (-1, 1):
        F.paint(F.m_ell(s * 0.074, -0.802, 0.0075, 0.0075), '#ffffff', shade='#cfd3e2', off=(0.003, 0.002), width=F.iw * 1.1)


P.HAIRS['f_me'] = dict(behind=me_behind, back=me_back, front=me_front, top=me_pearls, ears=True)


def con_front(F, who, nod):
    """short, a little tousled: a ragged fringe and two tufts up"""
    for tuft in ([(-0.030, -0.940), (-0.038, -0.984), (-0.004, -0.956), (0.010, -0.950)],
                 [(0.012, -0.950), (0.040, -0.982), (0.046, -0.946), (0.040, -0.938)]):
        F.paint(F.m_poly(tuft, smooth=False), who['hair_c'], shade=who['hair_sh'], off=(0.006, 0.004), soft=0.003)
    fringe = F.m_poly([(-0.080, -0.850), (-0.079, -0.912), (-0.052, -0.948), (0.0, -0.960), (0.052, -0.948), (0.079, -0.912),
                       (0.080, -0.850), (0.072, -0.838), (0.064, -0.878), (0.050, -0.868), (0.038, -0.894), (0.020, -0.874),
                       (0.004, -0.896), (-0.016, -0.870), (-0.028, -0.892), (-0.046, -0.868), (-0.056, -0.884), (-0.072, -0.838)],
                      smooth=False)
    F.paint(fringe, who['hair_c'], shade=who['hair_sh'], off=(0.010, 0.004), soft=0.006)
    for p in ([(0.010, -0.944), (-0.006, -0.920), (-0.012, -0.900)], [(-0.028, -0.940), (-0.046, -0.916), (-0.050, -0.892)],
              [(0.036, -0.936), (0.046, -0.914), (0.046, -0.894)]):
        F.ink(p, w=F.iw * 0.6, taper=(2, 5))
    F.soft(F.m_ell(-0.016, -0.934, 0.026, 0.006, -0.2), who['hair_hi'], 0.003, 0.7)


P.HAIRS['f_con'] = dict(back=P.hair_side_part_back, front=con_front, ears=True)


# ================================================================================================ held things
def bowl_held(F, W, ax):
    """a white rice bowl held up in both hands from below its sides; drawn with the arm on the viewer's left"""
    cx, top = W[0] + 0.090, W[1] - 0.090
    body = F.m_poly([(cx - 0.098, top), (cx - 0.050, top - 0.001), (cx, top - 0.001), (cx + 0.050, top - 0.001), (cx + 0.098, top),
                     (cx + 0.092, top + 0.030), (cx + 0.074, top + 0.057), (cx + 0.044, top + 0.076), (cx, top + 0.082),
                     (cx - 0.044, top + 0.076), (cx - 0.074, top + 0.057), (cx - 0.092, top + 0.030)])
    F.paint(F.m_poly([(cx - 0.034, top + 0.074), (cx + 0.034, top + 0.074), (cx + 0.030, top + 0.098), (cx - 0.030, top + 0.098)],
                     smooth=False), '#e3e7f0', width=F.lw * 0.7)
    F.paint(body, '#fbfbf8', shade='#cfd5e4', off=(0.030, 0.010), soft=0.012)
    for dy in (0.018, 0.031):
        F.c.fill((F.m_tube([(cx - 0.105, top + dy), (cx - 0.05, top + dy + 0.008), (cx, top + dy + 0.010), (cx + 0.05, top + dy + 0.008),
                            (cx + 0.105, top + dy)], [0.0032] * 5).astype(bool) & body.astype(bool)).astype(np.float32), '#3f6fb8',
                 slop=0, wander=0, knock=False, kind='fx')
    F.paint(F.m_ell(cx, top, 0.098, 0.0090), '#eef1f7', width=F.lw * 0.85)
    return []


def chop_held(F, W, ax):
    """a pair of bamboo chopsticks pinching a strand of morning glory, pointing down toward the viewer's right"""
    d = P.unit(np.array([0.78, 0.62])); n = np.array([-d[1], d[0]])
    tip = W + d * 0.175
    for off in (-1, 1):
        a = W - d * 0.020 + n * off * 0.012
        b = tip + n * off * 0.0022
        F.paint(F.m_tube([a, b], [0.0046, 0.0028]), '#d9a45c', shade='#b37f3c', off=(0.002, 0.002), width=F.lw * 0.5)
    green, gsh = '#5e9c3f', '#417229'
    F.paint(F.m_tube([tip + (-0.004, -0.004), tip + (0.004, 0.022), tip + (-0.010, 0.044), tip + (0.004, 0.070), tip + (-0.002, 0.092)],
                     [0.0050, 0.0048, 0.0046, 0.0040, 0.0030]), green, shade=gsh, off=(0.003, 0.0), width=F.lw * 0.6)
    for dx, dy, a in ((0.012, 0.024, 0.6), (-0.018, 0.052, -0.5), (0.014, 0.082, 0.9)):
        F.paint(F.m_ell(tip[0] + dx, tip[1] + dy, 0.014, 0.0075, a), '#73b34a', shade=gsh, off=(0.003, 0.002), width=F.lw * 0.5)
    return [F.m_tube([W + d * 0.012 - n * 0.020, W + d * 0.034 - n * 0.014, W + d * 0.050 - n * 0.004], [0.0088, 0.0076, 0.0064])]


P.HELD['f_bowl'] = bowl_held
P.HELD['f_chop'] = chop_held


# ================================================================================================ the people
_SKIN = dict(skin='#fad9c3', skin_sh='#f0b99c')
BO = dict(_SKIN, build='man', hair='f_bo', hair_c='#2b2423', hair_sh='#151111', hair_hi='#6b625f', glasses=False,
          blush=0.30, brow='thick', costume='f_bo_sit',
          colours=dict(shirt='#8fc0ea', shirt_sh='#649cd2', check='#2f5e9e', trousers='#8a8e98', trousers_sh='#666a75',
                       shoe='#5b3b2b', shoe_sh='#3e271c'))
ME = dict(_SKIN, build='woman', hair='f_me', hair_c='#241c1f', hair_sh='#120d10', hair_hi='#5c4d55', glasses=False,
          blush=0.55, brow='thin', lashes=True, costume='f_me_sit',
          colours=dict(shirt='#c7aae6', shirt_sh='#a586cc', trousers='#c7aae6', trousers_sh='#a586cc', flower='#ffffff',
                       shoe='#c9453a', shoe_sh='#9e332b'))
CON = dict(_SKIN, build='man', hair='f_con', hair_c='#2a201d', hair_sh='#160f0d', hair_hi='#6a5048', glasses=False,
           blush=0.45, brow='thick', costume='f_con_sit',
           colours=dict(shirt='#e8b23a', shirt_sh='#c58d1c', trousers='#33343c', trousers_sh='#1f2026',
                        shoe='#5b3b2b', shoe_sh='#3e271c'))


# ================================================================================================ the living room
WALL, WALL_C = '#f3e3b0', '#e6cc8a'


def wall(c, bottom):
    rng(c, 601)
    c.fill(rect(-20, -20, 1940, 1100, 0), WALL, slop=0)
    c.crayon(c.mask(rect(-20, -20, 1940, bottom, 0)), WALL_C, pressure=0.45, angle=28)


def tiles(c, top, step=190):
    """patterned cement floor tiles in perspective, from the wall's foot (y = top) to the frame's bottom"""
    rng(c, 602)
    c.fill(rect(-20, top, 1940, 1100, 0), '#d3a983', slop=0)
    vx, vy = 960.0, top - 620.0
    X = lambda x_at_bottom, y: vx + (x_at_bottom - vx) * (y - vy) / (1100 - vy)
    ys, y, d = [float(top)], float(top), 46.0
    while y < 1100:
        y += d; d *= 1.16; ys.append(y)
    cols = list(range(-1560, 3480, step))
    for j, (a, b) in enumerate(zip(ys, ys[1:])):
        ym = (a + b) / 2
        for i, x0 in enumerate(cols):
            x = X(x0 + step / 2, ym)
            if not -60 < x < 1980:
                continue
            w = X(x0 + step, ym) - X(x0, ym); h = b - a
            if (i + j) % 2:
                c.fill(kd([(X(x0, a), a), (X(x0 + step, a), a), (X(x0 + step, b), b), (X(x0, b), b)], 30), '#c99a78', slop=0)
            for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                c.fill(ell(x + dx * w * 0.14, ym + dy * h * 0.17, w * 0.10 if dx else w * 0.055, h * 0.085 if dx else h * 0.14),
                       '#a8624e' if (i + j) % 2 else '#7f9a8c', slop=0)
            c.fill(ell(x, ym, w * 0.05, h * 0.07), '#f0d9a8', slop=0)
    for y in ys:
        line(c, [(-20, y), (1940, y)], 2.0)
    for x0 in cols:
        if -100 < X(x0, top) < 2020 or -100 < X(x0, 1100) < 2020:
            line(c, [(X(x0, top), top), (X(x0, 1100), 1100)], 2.0)
    c.fill(rect(-20, top - 20, 1940, top, 0), '#b9793f', slop=0)
    line(c, [(-20, top - 20), (1940, top - 20)], 5)
    line(c, [(-20, top), (1940, top)], 6)


def mat(c, x0, x1, y0, x2, x3, y1):
    """the reed mat on the floor: top edge x0..x1 at y0, bottom edge x2..x3 at y1; woven, two red bands"""
    rng(c, 603)
    pts = [(x0, y0), (x1, y0), (x3, y1), (x2, y1)]
    c.shape(kd(pts, 26), '#e3c87a', shade=('#c8a952', 16 * S, 0), width=7 * S)
    n = 0
    y = y0 + 9
    while y < y1:
        u = (y - y0) / (y1 - y0)
        line(c, [(x0 + (x2 - x0) * u + 8, y), (x1 + (x3 - x1) * u - 8, y)], 1.3)
        n += 1
        y += 12 + n * 0.6
    for i in range(1, 9):
        u = i / 9
        for d in (0.0, 0.006):
            line(c, [(x0 + (x1 - x0) * (u + d), y0 + 5), (x2 + (x3 - x2) * (u + d), y1 - 5)], 1.0)
    for u0 in (0.050, 0.905):
        a, b = u0, u0 + 0.040
        band = [(x0 + (x1 - x0) * a, y0 + 3), (x0 + (x1 - x0) * b, y0 + 3), (x2 + (x3 - x2) * b, y1), (x2 + (x3 - x2) * a, y1)]
        c.fill(kd(band, 26), '#c4584a', slop=0)


def tube_light(c, cx, y, w=420):
    rng(c, 604)
    c.fill(ell(cx, y + 6, w * 0.62, 52), '#fbf0c6', slop=1)
    c.shape(rect(cx - w / 2 - 34, y - 12, cx + w / 2 + 34, y + 2, 5), '#b9bec7', width=4 * S)
    c.shape(rect(cx - w / 2, y, cx + w / 2, y + 26, 13), '#fdfdfa', width=5 * S)
    for x in (cx - w / 2, cx + w / 2):
        c.shape(rect(x - 14, y - 2, x + 14, y + 28, 4), '#c9ccd2', width=4 * S)


def tv_shelf(c, x, floor, w=380, k_=1.0):
    """a wooden stand with the old TV under a white lace cloth; x its centre, floor its feet"""
    rng(c, 605)
    W2 = w / 2
    top = floor - 130 * k_
    c.shade(ell(x, floor + 6, W2 + 30, 16), '#9a745c', None)
    c.shape(rect(x - W2, top, x + W2, floor - 16, 8), '#a86a37', shade=('#7f4b22', 14 * S, 0), width=7 * S)
    for xx in (x - W2 + 26, x + W2 - 26):
        c.shape(rect(xx - 12, floor - 20, xx + 12, floor + 4, 3), '#7f4b22', width=4 * S)
    for a, b in ((x - W2 + 20, x - 10), (x + 10, x + W2 - 20)):
        c.shape(rect(a, top + 24, b, floor - 34, 5), '#b9793f', width=4 * S)
        c.shape(ell((a + b) / 2, (top + floor - 10) / 2, 8, 8), '#e3b04b', width=2.5 * S)
    th = 190 * k_
    c.shape(rect(x - W2 * 0.76, top - th, x + W2 * 0.76, top - 4, 24), '#3a3b45', shade=('#25262e', 16 * S, 0), width=8 * S)
    c.shape(rect(x - W2 * 0.64, top - th + 22, x + W2 * 0.45, top - 26, 14), '#59606e', width=5 * S)
    line(c, [(x - W2 * 0.55, top - th + 76), (x - W2 * 0.30, top - th + 40)], 5)
    for yy in (top - th * 0.62, top - th * 0.40):
        c.shape(ell(x + W2 * 0.61, yy, 11, 11), '#c9ccd2', width=3 * S)
    lace = [(x - W2 * 0.84, top - th - 8), (x + W2 * 0.84, top - th - 8), (x + W2 * 0.86, top - th + 26)]
    n = 9
    for i in range(n):
        a = x + W2 * 0.86 - (i + 0.5) * W2 * 1.72 / n
        lace += [(a, top - th + 44), (a - W2 * 0.86 / n, top - th + 24)]
    c.shape(kd(lace, 10), '#fdfbf5', shade=('#dcd6e2', 0, 8 * S), width=5 * S)
    for i in range(n):
        a = x + W2 * 0.86 - (i + 0.5) * W2 * 1.72 / n
        c.fill(ell(a, top - th + 24, 5, 5), '#e4cfa0', slop=0)


def calendar(c, x, y):
    """the tear-off block calendar; (x, y) the top centre"""
    rng(c, 606)
    line(c, [(x - 40, y + 6), (x, y - 34), (x + 40, y + 6)], 3)
    c.shape(ell(x, y - 34, 6, 6), '#59606e', width=2 * S)
    c.shape(rect(x - 76, y, x + 76, y + 196, 8), '#c9453a', shade=('#9e332b', 10 * S, 0), width=6 * S)
    c.shape(rect(x - 60, y + 48, x + 60, y + 178, 4), '#fdfbf5', width=4 * S)
    for dx in (-26, 26):
        c.shape(ell(x + dx, y + 24, 9, 9), '#f3d27a', width=3 * S)
    line(c, [(x - 40, y + 76), (x - 26, y + 68), (x - 10, y + 76), (x - 14, y + 92), (x - 40, y + 120), (x - 8, y + 120)], 9)   # 2
    line(c, [(x + 24, y + 92), (x + 10, y + 82), (x + 24, y + 68), (x + 38, y + 82), (x + 24, y + 92), (x + 8, y + 106),
             (x + 24, y + 121), (x + 40, y + 106), (x + 24, y + 92)], 9, smooth=True)                                           # 8
    for yy, w in ((y + 140, 80), (y + 158, 56)):
        c.fill(rect(x - w / 2, yy, x + w / 2, yy + 6, 3), '#b9b4ae', slop=0)


def window(c, x0, y0, x1, y1):
    rng(c, 607)
    c.shape(rect(x0, y0, x1, y1, 8), '#8b5a37', shade=('#66401f', 8 * S, 8 * S), width=7 * S)
    c.fill(rect(x0 + 20, y0 + 20, x1 - 20, y1 - 20, 2), '#2f3560', slop=1)
    c.fill(ell(x1 - 74, y0 + 78, 30, 30), '#fbeaa0', slop=0)
    r = np.random.default_rng(5)
    for _ in range(14):
        c.fill(ell(r.uniform(x0 + 36, x1 - 36), r.uniform(y0 + 36, y1 - 90), 3, 3), '#e8e8ff', slop=0)
    for i in (1, 2):
        x = x0 + (x1 - x0) * i / 3
        line(c, [(x, y0 + 20), (x, y1 - 20)], 6)
    line(c, [(x0 + 20, (y0 + y1) / 2), (x1 - 20, (y0 + y1) / 2)], 6)


def family_photo(c, x, y):
    rng(c, 608)
    c.shape(rect(x - 90, y - 64, x + 90, y + 64, 8), '#b9793f', width=6 * S)
    c.fill(rect(x - 74, y - 48, x + 74, y + 48, 3), '#cfe2ee', slop=0)
    for dx, dy, col in ((-38, 4, '#8fc0ea'), (2, 16, '#e8b23a'), (40, 2, '#c7aae6')):
        c.shape(kd([(x + dx - 20, y + 48), (x + dx - 14, y + dy + 14), (x + dx + 14, y + dy + 14), (x + dx + 20, y + 48)]), col, width=3 * S)
        c.shape(ell(x + dx, y + dy - 2, 15, 16), '#fad9c3', width=3 * S)
        c.fill(ell(x + dx, y + dy - 12, 15, 8), '#2b2423', slop=0)


def shadow(c, x, y, rx, ry, col='#b9985a'):
    c.shade(ell(x, y, rx, ry), col, None)


# ================================================================================================ the standing fan
FAN = (200, 420)                                 # the fan's hub as drawn, stage px


def fan_stand(c):
    rng(c, 610)
    x, y = FAN
    c.shade(ell(x, 800, 130, 20), '#a8826a', None)
    c.shape(rect(x - 13, y + 60, x + 13, 790, 6), '#5fb3a4', shade=('#3f8a7e', 9 * S, 0), width=6 * S)
    c.shape(ell(x, 790, 96, 24), '#5fb3a4', shade=('#3f8a7e', 0, -10 * S), width=7 * S)
    c.shape(rect(x - 34, y + 70, x + 34, y + 122, 14), '#5fb3a4', shade=('#3f8a7e', 10 * S, 0), width=6 * S)
    for dx in (-16, 0, 16):
        c.shape(ell(x + dx, y + 96, 6, 6), '#f3ecd8', width=2.5 * S)
    c.fill(ell(x, y, 122, 122), '#c9ded6', slop=0)


def fan_blades(c):
    rng(c, 611)
    x, y = FAN
    for i in range(3):
        a = i * 2 * np.pi / 3
        pts = [(x + np.cos(a + t) * r, y + np.sin(a + t) * r) for t, r in ((-0.20, 24), (-0.45, 70), (-0.30, 104), (0.10, 112),
                                                                            (0.55, 96), (0.60, 60), (0.30, 26))]
        c.shape(k(pts), '#7fc7b9', shade=('#5aa596', 8 * S, 6 * S), width=5 * S)


def fan_cage(c):
    rng(c, 612)
    x, y = FAN
    for r, w in ((128, 8), (92, 3), (56, 3)):
        line(c, [(x + r * np.cos(t), y + r * np.sin(t)) for t in np.linspace(0, 2 * np.pi, 60)], w)
    for i in range(16):
        a = i * np.pi / 8
        line(c, [(x + 24 * np.cos(a), y + 24 * np.sin(a)), (x + 126 * np.cos(a + 0.16), y + 126 * np.sin(a + 0.16))], 2.0)
    c.shape(ell(x, y, 30, 30), '#5fb3a4', shade=('#3f8a7e', 8 * S, 6 * S), width=5 * S)


FAN_LAYERS = {'fan_stand': fan_stand, 'fan_blades': fan_blades, 'fan_cage': fan_cage}


def fan(img, m, f, x, y, k_=1.0, s=S):
    """the fan with its hub at stage (x, y), blades turning"""
    dx, dy = x - FAN[0], y - FAN[1]
    kit.layer(img, m, 'fan_stand', dx=dx, dy=dy, k_=k_, about=FAN, s=s)
    kit.layer(img, m, 'fan_blades', dx=dx, dy=dy, k_=k_, deg=(f * 47) % 360, about=FAN, s=s)
    kit.layer(img, m, 'fan_cage', dx=dx, dy=dy, k_=k_, about=FAN, s=s)


# ================================================================================================ dinner
def chopsticks(c, x0, y0, x1, y1):
    for d in (-6, 7):
        c.shape(kd([(x0, y0 + d - 4), (x1, y1 + d - 2), (x1, y1 + d + 2), (x0, y0 + d + 4)]), '#d9a45c', width=2.8 * S)


def rice_bowl(c, x, y, r=50, sticks=True):
    """a bowl of rice, (x, y) the middle of its rim, a pair of chopsticks lying across it"""
    c.shade(ell(x, y + r * 0.72, r * 0.95, r * 0.22), '#9aa2ae', None)
    c.shape(kd([(x - r, y), (x - r * 0.80, y + r * 0.50), (x - r * 0.42, y + r * 0.74), (x + r * 0.42, y + r * 0.74),
                (x + r * 0.80, y + r * 0.50), (x + r, y)], 8), '#fbfbf8', shade=('#cfd5e4', 10 * S, 0), width=4.5 * S)
    line(c, [(x - r * 0.88, y + r * 0.28), (x, y + r * 0.46), (x + r * 0.88, y + r * 0.28)], 3.5, smooth=True)
    c.shape(ell(x, y, r, r * 0.34), '#ffffff', width=4 * S)
    for dx, dy in ((-0.45, -0.05), (-0.15, -0.14), (0.2, -0.10), (0.5, -0.02), (0.05, 0.02), (-0.25, 0.04)):
        c.fill(ell(x + dx * r, y + dy * r, r * 0.11, r * 0.07), '#e7e4d8', slop=0)
    if sticks:
        chopsticks(c, x - r * 1.35, y - r * 0.04, x + r * 1.20, y - r * 0.30)


def greens(c, x, y, rx, ry, seed=7):
    """the plate of boiled morning glory"""
    c.shape(ell(x, y, rx, ry), '#fbfbf8', shade=('#cfd5e4', 0, -9 * S), width=5 * S)
    line(c, [(x + rx * 0.86 * np.cos(t), y + ry * 0.82 * np.sin(t)) for t in np.linspace(0, 2 * np.pi, 40)], 2.0)
    r = np.random.default_rng(seed)
    for i in range(16):
        x0, y0 = x + r.uniform(-0.56, 0.40) * rx, y + r.uniform(-0.46, 0.30) * ry
        line(c, [(x0, y0), (x0 + rx * 0.18, y0 - ry * r.uniform(0.1, 0.35)), (x0 + rx * 0.36, y0 + ry * r.uniform(-0.1, 0.2))],
             7, smooth=True, taper=(2, 2))
    for i in range(20):
        c.shape(ell(x + r.uniform(-0.62, 0.62) * rx, y + r.uniform(-0.55, 0.32) * ry, rx * 0.13, ry * 0.14, r.uniform(-40, 40)),
                ('#5e9c3f', '#73b34a', '#4f8a35')[i % 3], width=2.6 * S)


def sauce(c, x, y, r=34):
    c.shape(kd([(x - r, y), (x - r * 0.6, y + r * 0.62), (x + r * 0.6, y + r * 0.62), (x + r, y)], 8), '#fbfbf8', width=4 * S)
    c.shape(ell(x, y, r, r * 0.38), '#ffffff', width=3.5 * S)
    c.fill(ell(x, y + 1, r * 0.74, r * 0.24), '#b56a24', slop=0)
    c.fill(ell(x - 7, y, 6, 3), '#d9342b', slop=0)


def rice_cooker(c, x, y, r=72):
    """(x, y) the middle of its foot"""
    c.shade(ell(x, y + 2, r * 1.15, r * 0.26), '#9aa2ae', None)
    c.shape(kd([(x - r, y - r * 1.20), (x + r, y - r * 1.20), (x + r * 0.92, y - r * 0.10), (x + r * 0.66, y + r * 0.08),
                (x - r * 0.66, y + r * 0.08), (x - r * 0.92, y - r * 0.10)], 10), '#f7f3ec', shade=('#d5cfc4', 14 * S, 0), width=6 * S)
    c.shape(kd([(x - r * 1.02, y - r * 1.22), (x - r * 0.72, y - r * 1.58), (x, y - r * 1.70), (x + r * 0.72, y - r * 1.58),
                (x + r * 1.02, y - r * 1.22)], 10), '#c9453a', shade=('#9e332b', 12 * S, 0), width=6 * S)
    c.shape(rect(x - r * 0.24, y - r * 1.88, x + r * 0.24, y - r * 1.64, 6), '#3a3b45', width=4 * S)
    c.shape(rect(x - r * 0.40, y - r * 0.86, x + r * 0.40, y - r * 0.28, 9), '#e6e9ee', width=3.5 * S)
    c.fill(ell(x - r * 0.16, y - r * 0.57, 8, 8), '#e2483c', slop=0)
    c.fill(ell(x + r * 0.16, y - r * 0.57, 8, 8), '#e3b04b', slop=0)


def tray_base(c, cx, cy, rx, ry, seed=620):
    """the round aluminium tray: rim, well, a few hammered rings"""
    rng(c, seed)
    c.shade(ell(cx, cy + ry * 0.20 + 14, rx * 1.03, ry * 1.02), '#a98a4e', None)
    c.shape(ell(cx, cy + 16, rx, ry), '#9aa2ae', width=7 * S)
    c.shape(ell(cx, cy, rx, ry), '#dfe3ea', shade=('#b9c0cc', 0, -12 * S), width=7 * S)
    c.shape(ell(cx, cy + 3, rx * 0.91, ry * 0.87), '#cdd3dc', width=4 * S)
    line(c, [(cx + rx * 0.70 * np.cos(t), cy + ry * 0.66 * np.sin(t)) for t in np.linspace(3.5, 4.6, 14)], 4)
    line(c, [(cx + rx * 0.80 * np.cos(t), cy + ry * 0.76 * np.sin(t)) for t in np.linspace(0.6, 1.3, 14)], 3)


def steam(img, x, y, t, s=S, k_=1.0):
    """thin curls rising from stage (x, y)"""
    over = img.copy()
    for i in range(3):
        phase = (t * 0.55 + i / 3.0) % 1.0
        base = y - phase * 78 * k_
        pts = [((x + (i - 1) * 26 * k_ + 13 * k_ * np.sin(j * 0.75 + t * 3 + i * 2)) * s, (base - j * 8 * k_) * s) for j in range(9)]
        a = 0.85 * np.sin(np.pi * phase)
        layer_ = over.copy()
        cv2.polylines(layer_, [np.int32(pts)], False, (255, 255, 255), int(6 * s * k_), cv2.LINE_AA)
        over = cv2.addWeighted(layer_, a, over, 1 - a, 0)
    img[...] = over
    return img


# ================================================================================================ phones on the mat
def phone_down(c, x, y, colour, shade, deg=0.0, w=92, h=124):
    """a phone lying face down (seen at a slant), (x, y) its centre"""
    a = np.radians(deg); ca, sa = np.cos(a), np.sin(a)
    R = lambda u, v: (x + u * ca - v * sa, y + (u * sa + v * ca) * 0.62)

    def box(x0, y0, x1, y1, r):
        pts = [(x0 + r, y0), (x1 - r, y0), (x1, y0 + r), (x1, y1 - r), (x1 - r, y1), (x0 + r, y1), (x0, y1 - r), (x0, y0 + r)]
        return kd([R(u, v) for u, v in pts], 9)
    c.shade(ell(x + 6, y + h * 0.30, w * 0.62, h * 0.22), '#a98a4e', None)
    c.shape(box(-w / 2, -h / 2 + 12, w / 2, h / 2 + 12, 16), shade, width=5 * S)
    c.shape(box(-w / 2, -h / 2, w / 2, h / 2, 16), colour, width=5 * S)
    c.shape(box(-w / 2 + 10, -h / 2 + 10, -w / 2 + 44, -h / 2 + 52, 8), '#3a3b45', width=3 * S)
    for v in (-h / 2 + 22, -h / 2 + 40):
        px, py = R(-w / 2 + 27, v)
        c.fill(ell(px, py, 7, 4.5), '#8fb4d8', slop=0)


def phone_up(c, x, y, deg=0.0, w=92, h=124):
    """the same phone turned over, the app open on it"""
    a = np.radians(deg); ca, sa = np.cos(a), np.sin(a)
    R = lambda u, v: (x + u * ca - v * sa, y + (u * sa + v * ca) * 0.62)
    Q = lambda x0, y0, x1, y1: kd([R(x0, y0), R(x1, y0), R(x1, y1), R(x0, y1)], 9)
    c.shade(ell(x + 6, y + h * 0.30, w * 0.62, h * 0.22), '#a98a4e', None)
    c.shape(Q(-w / 2, -h / 2, w / 2, h / 2), '#2b2b34', width=5 * S)
    c.fill(Q(-w / 2 + 8, -h / 2 + 8, w / 2 - 8, h / 2 - 8), '#fbfaf7', slop=0)
    c.fill(Q(-w / 2 + 8, -h / 2 + 8, w / 2 - 8, -h / 2 + 36), '#d9342b', slop=0)
    for v in (-4, 24):
        px, py = R(-w / 2 + 22, v)
        c.fill(ell(px, py, 7, 5), '#d9342b', slop=0)
        c.fill(Q(-w / 2 + 36, v - 6, w / 2 - 18, v + 6), '#c5c8cf', slop=0)


# ================================================================================================ the room, two views
# floor_y of the three seats in the wide view (Bố at the back of the tray, Mẹ left, Người con right)
WIDE = dict(bo=(960, 738, 760), me=(500, 848, 800), con=(1420, 848, 800))


def room_wide(c):
    """the living room from a high angle: the three seats round the middle of the mat"""
    wall(c, 500)
    tube_light(c, 1010, 46)
    calendar(c, 720, 128)
    family_photo(c, 1232, 236)
    tiles(c, 500)
    tv_shelf(c, 1570, 548, 340)
    mat(c, 330, 1600, 588, 150, 1790, 1120)
    for x, floor, h in WIDE.values():
        shadow(c, x, floor, h * 0.25, h * 0.040)


def room_mid(c):
    """the same room at the height of a seated eye, looking across the tray"""
    wall(c, 610)
    tube_light(c, 960, 40)
    calendar(c, 300, 130)
    window(c, 1560, 110, 1840, 420)
    tiles(c, 610, 210)
    tv_shelf(c, 960, 648, 430, 1.05)
    mat(c, 130, 1790, 730, -130, 2050, 1130)


def tray_wide(c):
    """the tray of the wide view, its middle at (960, 865)"""
    tray_base(c, 960, 838, 300, 132)
    rice_bowl(c, 902, 749, 46)
    rice_cooker(c, 1128, 811, 60)
    greens(c, 938, 869, 108, 48)
    sauce(c, 792, 835, 36)
    rice_bowl(c, 748, 885, 46)
    rice_bowl(c, 1158, 885, 46)
