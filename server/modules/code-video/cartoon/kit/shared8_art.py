"""Scene 8's drawings (cartoon style): the alley, the lane seen over a shoulder, the bicycle, the washing, a sparrow, and
two neighbours drawn three-quarter to the side (walking, nodding, looking back) on the people builder's own Fig calls.
The two register as P.draw characters through `who['s8']`."""
import numpy as np, cv2
import layers1 as L
from layers1 import Cartoon, P, S, k, kd, rect, ell, rng, line

INK = '#2b1a14'
SKIN, SKIN_SH = '#f6cdb0', '#e9a98a'

BAC = dict(s8='bac', skin=SKIN, skin_sh=SKIN_SH, hair='side_part', hair_c='#2e2624', hair_sh='#191413', hair_hi='#6d625e',
           blush=0.30, shirt='#e2cfa6', shirt_sh='#c4ac7e', trousers='#737880', trousers_sh='#565a62')
CO = dict(s8='co', skin='#f9d3bb', skin_sh='#eeb096', hair='bun', hair_c='#33231f', hair_sh='#1d1311', hair_hi='#66473b',
          blush=0.55, shirt='#9c7cc0', shirt_sh='#795a9e', trousers='#9c7cc0', trousers_sh='#795a9e')


# ================================================================================================ the three-quarter head
def _eye(F, x, y, kind, lx, narrow_w=1.0, lash=False):
    rx, ry = 0.0082 * narrow_w, 0.0112
    if kind == 'shut':
        F.ink([(x - 0.013, y - 0.001), (x - 0.006, y + 0.005), (x + 0.006, y + 0.005), (x + 0.013, y - 0.001)], w=F.iw * 1.25,
              taper=(2, 2))
        return
    if kind == 'narrow':                                 # the squint: a flat heavy lid, the dark of the eye under it
        eye = F.m_ell(x + lx * 0.0055, y + 0.001, rx * 0.95, 0.0085) & F.m_poly(
            [(x - 0.03, y - 0.0012), (x + 0.03, y - 0.0012), (x + 0.03, y + 0.03), (x - 0.03, y + 0.03)], smooth=False)
        F.paint(eye, INK, outline=False)
        F.ink([(x - 0.0155, y - 0.0022), (x, y - 0.0026), (x + 0.0155, y - 0.0022)], w=F.iw * 1.45, taper=(2, 2))
        F.ink([(x - 0.010, y + 0.0115), (x, y + 0.0130), (x + 0.010, y + 0.0110)], w=F.iw * 0.6, taper=(2, 2))
    else:
        wide = kind == 'wide'
        if wide:                                         # startled: a white round the dark
            F.paint(F.m_ell(x, y + 0.001, 0.0135 * narrow_w, 0.0165), '#ffffff', width=F.iw * 1.1)
            F.paint(F.m_ell(x + lx * 0.004, y + 0.002, 0.0058 * narrow_w, 0.0070), INK, outline=False)
        else:
            top = y - ry * 0.55
            ball = F.m_ell(x + lx * 0.005, y + 0.002, rx, ry) & F.m_poly(
                [(x - 0.03, top), (x + 0.03, top), (x + 0.03, y + 0.03), (x - 0.03, y + 0.03)], smooth=False)
            F.paint(ball, INK, outline=False)
            F.c.fill(F.m_ell(x + lx * 0.005 - 0.0026, y - 0.001, 0.0022, 0.0026).astype(np.float32), '#ffffff', slop=0, wander=0,
                     knock=False, kind='fx')
            F.ink([(x - 0.0125, top + 0.003), (x - 0.005, top - 0.0004), (x + 0.005, top - 0.0004), (x + 0.0125, top + 0.003)],
                  w=F.iw * 1.15, taper=(2, 3))
    if lash:
        F.ink([(x + 0.0115, y - 0.004), (x + 0.0175, y - 0.0085)], w=F.iw * 0.9, taper=(1, 3))


def head34(F, who, a):
    """the builder's face turned: turn +1 = three-quarter the way the body faces, 0 = front, −1 = looking back"""
    t = float(a.get('turn', 1.0))
    at = abs(t)
    sg = 1.0 if t >= 0 else -1.0
    dx = 0.019 * t
    eye, lx = a.get('eye', 'open'), a.get('look', 0.0)
    brow = a.get('brow', (0.0, 0.0))                     # (back eye's brow lift, front's); negative = up
    co = who['s8'] == 'co'
    F.rot = (np.radians(a.get('tilt', 0.0)), (0.0, -0.75))

    # hair behind the face
    if co:
        bx = -0.074 * t
        by = -0.918 if at > 0.35 else -0.972
        F.paint(F.m_ell(bx, by, 0.040, 0.037), who['hair_c'], shade=who['hair_sh'], off=(0.012, 0.006))
        F.ink([(bx - 0.022, by - 0.012), (bx, by - 0.022), (bx + 0.022, by - 0.010)], w=F.iw * 0.6, taper=(3, 3))
        F.paint(F.m_poly([(-0.079, -0.862), (-0.084, -0.902), (-0.058, -0.936), (0.0, -0.946), (0.058, -0.936), (0.084, -0.902),
                          (0.079, -0.862), (0.070, -0.800), (0.0, -0.806), (-0.070, -0.800)]), who['hair_c'], shade=who['hair_sh'],
                off=(0.012, 0.006))
    else:
        F.paint(F.m_poly([(-0.077, -0.835), (-0.081, -0.882), (-0.066, -0.928), (-0.030, -0.952), (0.012, -0.958), (0.054, -0.944),
                          (0.077, -0.908), (0.080, -0.866), (0.074, -0.835)]), who['hair_c'], shade=who['hair_sh'], off=(0.010, 0.006))

    # the face, its nose breaking the line on the side it is turned to
    half = [(0.050, -0.897), (0.068, -0.862), (0.069, -0.838), (0.069, -0.822), (0.061, -0.792), (0.044, -0.772), (0.021, -0.762)]
    front = [(x + (0.001 if i < 4 else 0.0), y) for i, (x, y) in enumerate(half)]
    if at > 0.4:
        n = (at - 0.4) / 0.6
        front = front[:2] + [(0.069, -0.840), (0.070 + 0.002 * n, -0.825), (0.074 + 0.004 * n, -0.814), (0.067, -0.803)] + front[4:]
    right = front if sg > 0 else half
    left = half if sg > 0 else front
    pts = [(0.0, -0.905)] + [(x + dx * 0.25, y) for x, y in right] + [(dx * 0.7, -0.759)] + \
          [(-x + dx * 0.25, y) for x, y in reversed(left)]
    face = F.m_poly(pts)
    F.paint(face, who['skin'], shade=who['skin_sh'], off=(0.016, 0.004), soft=0.008)

    for s in (-1, 1):                                    # ears: the far one goes round as the head turns
        if s * t > 0.45:
            continue
        ex = s * (0.071 - (0.030 * at if s * t < 0 else 0.0))
        F.paint(F.m_ell(ex, -0.822, 0.012, 0.018), who['skin'], shade=who['skin_sh'], off=(0.005, 0.0), soft=0.004)
        F.ink([(ex + s * 0.003, -0.831), (ex + s * 0.006, -0.822), (ex + s * 0.001, -0.813)], w=F.iw * 0.7, taper=(2, 2))
        if co:
            F.paint(F.m_ell(ex, -0.800, 0.0055, 0.0055), '#f0c85a', width=F.iw * 0.8)

    # hair over the face
    h = dx * 0.6
    if co:
        for s in (-1, 1):
            long = s * t < -0.35                         # the side away: the hair covers more of the cheek
            lock = [(h, -0.934), (s * 0.010 + h, -0.905), (s * 0.034 + h, -0.892), (s * 0.058, -0.874), (s * 0.068, -0.848),
                    (s * 0.069, -0.826), (s * 0.079, -0.836), (s * 0.081, -0.882), (s * 0.062, -0.920), (s * 0.030 + h, -0.940)]
            if long:
                lock = lock[:5] + [(s * 0.056, -0.822), (s * 0.050, -0.792), (s * 0.072, -0.800)] + lock[7:]
            F.paint(F.m_poly(lock), who['hair_c'], shade=who['hair_sh'], off=(0.010, 0.004), soft=0.006)
            F.ink([(s * 0.012 + h, -0.920), (s * 0.040, -0.904), (s * 0.064, -0.878)], w=F.iw * 0.5, taper=(2, 5))
            F.soft(F.m_ell(s * 0.042, -0.914, 0.017, 0.005, s * 0.5), who['hair_hi'], 0.003, 0.7)
    else:
        back = -sg
        fr = [(-0.076, -0.852), (-0.079, -0.900), (-0.058, -0.944), (-0.008, -0.966), (0.042, -0.956), (0.074, -0.918),
              (0.079, -0.866), (0.068, -0.860), (0.058, -0.896), (0.028 + h, -0.904), (-0.010 + h, -0.918), (-0.046 + h, -0.902),
              (-0.064, -0.876), (-0.068, -0.850)]
        F.paint(F.m_poly(fr), who['hair_c'], shade=who['hair_sh'], off=(0.010, 0.004), soft=0.006)
        if at > 0.35:                                    # the back of the head's hair down to the nape
            nape = [(back * 0.056, -0.905), (back * 0.082, -0.880), (back * 0.081, -0.826), (back * 0.062, -0.796),
                    (back * (0.062 - 0.016 * at), -0.842), (back * 0.052, -0.874)]
            if 0.071 - 0.030 * at > 0.055:
                F.paint(F.m_poly(nape), who['hair_c'], shade=who['hair_sh'], off=(0.006, 0.004), soft=0.004)
        for p in ([(0.020 + h, -0.952), (-0.012, -0.938), (-0.044, -0.912)], [(0.044 + h, -0.944), (0.062, -0.920), (0.068, -0.890)]):
            F.ink(p, w=F.iw * 0.55, taper=(2, 5))
        for s in (-1, 1):                                # greying temples
            F.soft(F.m_ell(s * 0.070, -0.866, 0.005, 0.018), '#958c88', 0.003, 0.7, kind='fx')

    # the face's things
    xb, xf = -0.029 + dx * 1.3, 0.029 + dx * 1.0
    ey = -0.834
    wb = 1.0 - (0.18 * at if t < 0 else 0.0)
    wf = 1.0 - (0.18 * at if t > 0 else 0.0)
    _eye(F, xb, ey, eye, lx, wb)
    _eye(F, xf, ey, eye, lx, wf, lash=co)
    bw = F.iw * (1.1 if co else 2.0)
    lift = -0.010 if eye == 'wide' else 0.0
    for x, s, e in ((xb, -1, brow[0]), (xf, 1, brow[1])):
        inner = 0.008 if eye == 'narrow' else 0.0        # the squint pulls the inner ends down
        F.ink([(x - s * 0.014, -0.864 + lift + e + inner), (x, -0.871 + lift + e + inner * 0.3), (x + s * 0.015, -0.866 + lift + e * 0.6)],
              w=bw, taper=(2, 3))
    nx = dx * 1.9 + 0.003 * sg
    F.soft(F.m_ell(nx, -0.810, 0.0038, 0.0058), who['skin_sh'], 0.0025, 0.9)
    F.ink([(nx - 0.001 * sg, -0.819), (nx + 0.004 * sg, -0.809), (nx - 0.003 * sg, -0.805)], w=F.iw * 0.85, taper=(4, 2))
    mx = dx * 1.45
    if not co:                                           # the neighbour's moustache
        F.paint(F.m_poly([(mx - 0.022, -0.791), (mx - 0.010, -0.801), (mx, -0.799), (mx + 0.010, -0.801), (mx + 0.022, -0.791),
                          (mx + 0.008, -0.794), (mx, -0.793), (mx - 0.008, -0.794)]), who['hair_c'], width=F.iw * 0.7)
    mouth = a.get('mouth', 'flat')
    my = -0.783 if not co else -0.788
    if mouth == 'o':
        F.paint(F.m_ell(mx, my, 0.0058, 0.0066), '#b53b3b', width=F.iw * 1.1)
    elif mouth == 'tight':                               # lips pressed: a short line, the corners tucked
        F.ink([(mx - 0.010, my), (mx + 0.010, my - 0.0005)], w=F.iw * 1.3, taper=(1, 1))
        for s in (-1, 1):
            F.ink([(mx + s * 0.012, my - 0.004), (mx + s * 0.013, my + 0.004)], w=F.iw * 0.7, taper=(1, 1))
    elif mouth == 'side':
        F.ink([(mx - 0.010, my + 0.001), (mx + 0.003, my + 0.001), (mx + 0.012, my - 0.005)], w=F.iw * 1.2, taper=(2, 2))
    else:
        F.ink([(mx - 0.010, my), (mx + 0.010, my - 0.001)], w=F.iw * 1.1, taper=(2, 2))
    for s, x in ((-1, xb), (1, xf)):
        F.soft(F.m_ell(x + s * 0.014, -0.806, 0.012, 0.006), '#f3a59a', 0.005, who['blush'])
    if a.get('sweat'):
        x, y, r = -sg * 0.056, -0.880, 0.0085
        drop = F.m_poly([(x, y - r * 1.9), (x + r, y), (x, y + r), (x - r, y)])
        F.paint(drop, '#e8f6fd', shade='#a9d6ee', off=(0.002, 0.002), soft=0.001, width=F.iw)
    F.rot = None


# ================================================================================================ the body
def _leg(ph, amp, hip):
    """hip → knee → ankle of one leg at walk phase ph (amp 0 = standing)"""
    th = amp * np.sin(2 * np.pi * ph)
    bend = amp * 1.9 * max(0.0, np.cos(2 * np.pi * ph))
    knee = hip + 0.215 * np.array([np.sin(th), np.cos(th)])
    ank = knee + 0.212 * np.array([np.sin(th - bend), np.cos(th - bend)])
    return knee, ank


def _foot(F, who, ank, far):
    x, y = ank
    if who['s8'] == 'co':
        col, sh = '#e2657e', '#b84a62'
    else:
        col, sh = '#7a5234', '#573821'
    F.paint(F.m_poly([(x - 0.020, y - 0.004), (x + 0.020, y - 0.002), (x + 0.052, y + 0.014), (x + 0.058, y + 0.030), (x - 0.026, y + 0.030)]),
            who['skin_sh'] if far else who['skin'], width=F.lw * 0.8)
    F.paint(F.m_poly([(x - 0.032, y + 0.026), (x + 0.062, y + 0.026), (x + 0.068, y + 0.036), (x + 0.058, y + 0.046), (x - 0.028, y + 0.046),
                      (x - 0.036, y + 0.036)]), sh if far else col, width=F.lw * 0.8)
    F.paint(F.m_poly([(x + 0.012, y + 0.000), (x + 0.028, y + 0.004), (x + 0.040, y + 0.028), (x + 0.022, y + 0.029)], smooth=False),
            sh if far else col, width=F.lw * 0.7)
    F.ink([(x - 0.022, y + 0.027), (x - 0.020, y + 0.000), (x + 0.004, y - 0.004)], w=F.iw * 1.2, taper=(1, 1))


def _flowers(F, m, seed):
    """the printed cloth of the woman's matching set: little five-petal flowers kept inside the shape"""
    ys, xs = np.nonzero(m)
    if not len(xs):
        return
    r = np.random.default_rng(seed)
    step = 0.040 * F.h
    for j, gy in enumerate(np.arange(ys.min() + step * 0.4, ys.max(), step * 0.85)):
        for gx in np.arange(xs.min() + step * (0.3 + 0.5 * (j % 2)), xs.max(), step):
            px, py = gx + r.uniform(-0.1, 0.1) * step, gy + r.uniform(-0.1, 0.1) * step
            dot = np.zeros(m.shape, np.uint8)
            rad = max(2, int(step * 0.10))
            for q in range(5):
                a = q * 1.2566
                cv2.circle(dot, (int(px + np.cos(a) * rad), int(py + np.sin(a) * rad)), rad, 1, -1)
            mid = np.zeros(m.shape, np.uint8)
            cv2.circle(mid, (int(px), int(py)), max(1, int(rad * 0.6)), 1, -1)
            for mm, col in ((dot, '#f7e6f2'), (mid, '#f4c656')):
                F.c.fill((mm.astype(bool) & m.astype(bool)).astype(np.float32), col, slop=0, wander=0, drift=0, knock=False, kind='fx')


def _arm(F, who, S0, E, W, far, hand='fist', short=True, torso=None):
    skin, sh = (who['skin_sh'], '#d8977a') if far else (who['skin'], who['skin_sh'])
    R = (0.026, 0.020, 0.0145) if who['s8'] == 'bac' else (0.022, 0.017, 0.012)
    ax = P.unit(W - E)
    hm, lines, fingers = P.hand(F, W, ax, hand, 1)
    m = F.m_tube([S0, E, W], R) | hm
    F.paint(m, skin, shade=sh, off=(0.009, 0.003), soft=0.005)
    for f in fingers:
        F.paint(f, skin, shade=sh, off=(0.004, 0.002), soft=0.003, width=F.lw * 0.7)
    for ln in lines:
        F.ink(ln, w=F.iw * 0.7, taper=(2, 2))
    col, csh = (who['shirt_sh'], '#000000') if far else (who['shirt'], who['shirt_sh'])
    if far and who['s8'] == 'co':
        csh = '#5f4380'
    elif far:
        csh = '#a8905f'
    end = S0 + (E - S0) * (0.86 if short else 1.0)
    pts = [S0, end] if short else [S0, E, E + (W - E) * 0.55]
    rad = [0.034, 0.028] if short else [0.031, 0.025, 0.021]
    if who['s8'] == 'co':
        rad = [r * 0.90 for r in rad]
    sl = F.m_tube(pts, rad)
    cap = None
    if torso is not None:
        cap = F.m_ell(S0[0], S0[1], 0.047, 0.047).astype(bool) & torso.astype(bool)
    F.paint(sl, col, shade=csh, off=(0.012, 0.004), soft=0.005, hide=cap)
    if who['s8'] == 'co' and not far:
        _flowers(F, sl, 8)


def basket(F, hx, hy, swing):
    """the red plastic market basket hanging from the hand at (hx, hy), its greens poking out"""
    c_, s_ = np.cos(swing), np.sin(swing)

    def Q(u, v):
        return (hx + u * c_ - v * s_, hy + u * s_ + v * c_)
    for u, v, r, a, col in ((-0.040, 0.052, 0.030, -0.6, '#5f9e4a'), (0.000, 0.040, 0.034, 0.1, '#76b256'), (0.046, 0.054, 0.028, 0.7, '#5f9e4a')):
        F.paint(F.m_ell(*Q(u, v), r * 0.55, r, a), col, shade='#47803a', off=(0.006, 0.002), soft=0.003, width=F.lw * 0.7)
    for u in (0.014, 0.030):
        F.paint(F.m_tube([Q(u, 0.085), Q(u + 0.026, 0.004)], [0.0060, 0.0040]), '#cfe8a8', width=F.lw * 0.7)
    F.paint(F.m_ell(*Q(-0.020, 0.072), 0.026, 0.024), '#e4503c', shade='#b83427', off=(0.006, 0.004), soft=0.003, width=F.lw * 0.7)
    body = F.m_poly([Q(-0.086, 0.078), Q(0.086, 0.078), Q(0.066, 0.182), Q(-0.066, 0.182)], smooth=False)
    F.paint(body, '#d9473a', shade='#a82f27', off=(0.030, 0.0), soft=0.008)
    F.paint(F.m_poly([Q(-0.092, 0.070), Q(0.092, 0.070), Q(0.090, 0.090), Q(-0.090, 0.090)], smooth=False), '#ea6450', width=F.lw * 0.8)
    for u in (-0.050, -0.017, 0.017, 0.050):
        F.ink([Q(u * 1.05, 0.098), Q(u * 0.82, 0.170)], w=F.iw * 0.9, taper=(1, 1))
    F.ink([Q(-0.074, 0.132), Q(0.074, 0.132)], w=F.iw * 0.9, taper=(1, 1))
    F.ink([Q(-0.062, 0.074), Q(-0.040, 0.016), Q(0.0, -0.004), Q(0.040, 0.016), Q(0.062, 0.074)], w=F.lw * 1.5, taper=(1, 1))


def body(F, who, a):
    co = who['s8'] == 'co'
    walk = a.get('walk')                                 # 0..1 walk phase, None = standing
    amp = a.get('amp', 0.36)
    mode = a.get('arms', 'free')                         # 'bike' hands on the bar, 'basket' hand carrying it
    lean = a.get('lean', 0.0)
    if walk is None:
        legs = [(np.array([-0.026, 0.0]), 0.0), (np.array([0.024, 0.0]), 0.0)]
        amp, phs = 0.0, (0.0, 0.0)
    else:
        legs = [(np.array([-0.004, 0.0]), 0.0), (np.array([0.004, 0.0]), 0.0)]
        phs = (walk + 0.5, walk)                         # far leg, near leg
    drop = []
    for i in (0, 1):
        _, an = _leg(phs[i], amp, legs[i][0])
        drop.append(an[1] - legs[i][0][1])
    hy = -0.046 - max(drop)
    jl = []
    for i in (0, 1):
        hip = legs[i][0] + np.array([0.0, hy])
        kn, an = _leg(phs[i], amp, hip)
        if walk is None:                                 # standing: straight legs a little apart
            an = an + np.array([(-0.010, 0.012)[i], 0.0])
        jl.append((hip, kn, an))
    off = np.array([0.0, hy + 0.476])                    # the upper body rides on the hips

    def U(x, y):
        return np.array([x + lean * np.clip((-0.47 - y) / 0.28, 0, 1), y]) + off

    sw = 0.0 if walk is None else np.sin(2 * np.pi * walk)
    # ---- far arm
    S_far = U(0.030, -0.712)
    if mode == 'bike':
        _arm(F, who, S_far, U(0.085, -0.590), np.array([0.178, -0.512]), True)
    elif mode == 'wheel':
        pass
    else:
        sw2 = sw * 0.55
        E = S_far + 0.122 * np.array([np.sin(sw2), np.cos(sw2)])
        W = E + 0.120 * np.array([np.sin(sw2 + 0.25), np.cos(sw2 + 0.25)])
        _arm(F, who, S_far, E, W, True, 'fist')
    # ---- far leg, hips, near leg
    tsh = who['trousers_sh']
    wid = (0.047, 0.041, 0.038) if not co else (0.046, 0.040, 0.043)
    hips = F.m_poly([U(-0.066, -0.515), U(0.060, -0.515), U(0.066, -0.455), U(0.030, -0.425), U(-0.040, -0.430), U(-0.072, -0.470)])
    for i in (0, 1):
        hip, kn, an = jl[i]
        _foot(F, who, an, i == 0)
        m = F.m_tube([hip, kn, an], wid)
        if i == 1:
            m = m | hips
        F.paint(m, tsh if i == 0 else who['trousers'], shade='#4a4d55' if (i == 0 and not co) else ('#5f4380' if i == 0 else tsh),
                off=(0.018, 0.0), soft=0.006)
        if co and i == 1:
            _flowers(F, m, 9)
        if i == 1:
            F.ink([hip + (kn - hip) * 0.45 + np.array([0.008, 0]), kn + np.array([0.008, 0.0]), an + np.array([0.006, -0.03])],
                  w=F.iw * 0.5, taper=(5, 5))
    # ---- neck, torso
    F.paint(F.m_poly([U(-0.024, -0.800), U(0.028, -0.800), U(0.032, -0.738), U(-0.028, -0.738)]), who['skin'], shade=who['skin_sh'],
            off=(0.012, 0.004))
    if co:
        tp = [U(-0.040, -0.752), U(-0.078, -0.728), U(-0.080, -0.670), U(-0.064, -0.585), U(-0.084, -0.462), U(0.074, -0.462),
              U(0.060, -0.560), U(0.070, -0.615), U(0.088, -0.665), U(0.072, -0.724), U(0.038, -0.752)]
    else:
        tp = [U(-0.040, -0.756), U(-0.086, -0.730), U(-0.092, -0.668), U(-0.074, -0.560), U(-0.070, -0.486), U(0.068, -0.486),
              U(0.074, -0.560), U(0.094, -0.670), U(0.082, -0.732), U(0.040, -0.756)]
    torso = F.m_poly(tp)
    F.paint(torso, who['shirt'], shade=who['shirt_sh'], off=(0.038, 0.0), soft=0.01)
    if co:
        _flowers(F, torso, 7)
        F.paint(F.m_poly([U(-0.026, -0.754), U(0.004, -0.716), U(0.034, -0.754)], smooth=False), who['skin'], width=F.lw * 0.8)
        F.ink([U(0.006, -0.712), U(0.016, -0.600), U(0.018, -0.475)], w=F.iw * 0.8, taper=(1, 1))
        for y in (-0.680, -0.625, -0.570, -0.515):
            F.paint(F.m_ell(*U(0.020, y), 0.0042, 0.0042), '#ffffff', width=F.iw * 0.7)
    else:
        for s in (-1, 1):
            F.paint(F.m_poly([U(0.010, -0.730), U(0.010 + s * 0.040, -0.766), U(0.010 + s * 0.042, -0.728)], smooth=False), who['shirt'],
                    shade=who['shirt_sh'], off=(0.004, 0.0), soft=0.002, width=F.lw * 0.8)
        F.ink([U(0.012, -0.728), U(0.030, -0.610), U(0.028, -0.492)], w=F.iw * 0.8, taper=(1, 1))
        for y in (-0.690, -0.635, -0.580, -0.530):
            F.paint(F.m_ell(*U(0.038 - abs(y + 0.62) * 0.12, y), 0.0042, 0.0042), '#ffffff', width=F.iw * 0.7)
        F.ink([U(0.040, -0.680), U(0.072, -0.682), U(0.068, -0.640), U(0.044, -0.638), U(0.040, -0.680)], w=F.iw * 0.7, taper=(1, 1))
        F.paint(F.m_poly([U(-0.072, -0.500), U(0.069, -0.500), U(0.068, -0.478), U(-0.071, -0.478)], smooth=False), '#4a3426',
                width=F.lw * 0.8)
    # ---- near arm
    S0 = U(-0.040, -0.712)
    if mode == 'bike':
        _arm(F, who, S0, U(-0.012, -0.580), np.array([0.150, -0.502]), False, torso=torso)
    elif mode == 'basket':
        swing = a.get('swing', 0.0)
        E = U(-0.050, -0.588)
        W = U(-0.004 + 0.012 * sw, -0.490)
        hand_at = W + np.array([0.008, 0.030])
        basket(F, hand_at[0], hand_at[1], swing)
        _arm(F, who, S0, E, W, False, 'fist', torso=torso)
    elif mode == 'wheel':
        pass
    else:
        sw2 = -sw * 0.55
        E = S0 + 0.124 * np.array([np.sin(sw2 - 0.08), np.cos(sw2 - 0.08)])
        W = E + 0.122 * np.array([np.sin(sw2 + 0.2), np.cos(sw2 + 0.2)])
        _arm(F, who, S0, E, W, False, 'hang', torso=torso)
    return off + np.array([lean, 0.0])


def shoulder_view(F, who, a):
    """the neighbour from behind, big in the foreground: his shoulders and the back of his head, a cheek showing"""
    F.paint(F.m_poly([(-0.028, -0.800), (0.028, -0.800), (0.034, -0.740), (-0.034, -0.740)]), who['skin'], shade=who['skin_sh'],
            off=(0.012, 0.004))
    m = F.m_poly([(-0.034, -0.766), (-0.092, -0.748), (-0.128, -0.716), (-0.146, -0.640), (-0.140, -0.450), (0.140, -0.450),
                  (0.146, -0.640), (0.128, -0.716), (0.092, -0.748), (0.034, -0.766), (0.0, -0.752)])
    F.paint(m, who['shirt'], shade=who['shirt_sh'], off=(0.050, 0.0), soft=0.012)
    F.ink([(-0.034, -0.764), (0.0, -0.750), (0.034, -0.764)], w=F.iw * 1.3, taper=(2, 2))
    F.ink([(-0.112, -0.700), (-0.050, -0.715), (0.0, -0.712), (0.050, -0.715), (0.112, -0.700)], w=F.iw * 0.7, taper=(4, 4))
    F.ink([(0.108, -0.650), (0.092, -0.600), (0.090, -0.540)], w=F.iw * 0.6, taper=(3, 4))
    F.rot = (np.radians(a.get('tilt', 0.0)), (0.0, -0.75))
    P.head_back(F, who, dict(turn=a.get('turn', 0.7)))
    for s in (-1, 1):
        F.soft(F.m_ell(s * 0.060, -0.846, 0.005, 0.014), '#8a817d', 0.003, 0.45, kind='fx')
    F.rot = None


def draw_neighbour(c, x, y, h, who, a):
    F = P.Fig(c, x, y, h, a.get('f', 1))
    F.begin()
    if a.get('view') == 'back':
        shoulder_view(F, who, a)
    else:
        lean = a.get('lean', 0.0)
        walk = a.get('walk')
        off = body(F, who, a)
        nod = a.get('nod', 0.0)
        ha = dict(a, tilt=a.get('tilt', 0.0) + 17 * nod + (4 if walk is not None else 0) * (1 if a.get('turn', 1) > 0.5 else 0))
        move = off + np.array([0.008 + 0.012 * nod, 0.016 * nod])
        F.warp = lambda pts, head: pts + move
        head34(F, who, ha)
        F.warp = None
    F.finish()
    return F.silhouette


_draw = getattr(P, '_s8_base', P.draw)
P._s8_base = _draw


def _dispatch(c, x, y, h, who, act, f=1):
    if 's8' in who:
        return draw_neighbour(c, x, y, h, who, act)
    return _draw(c, x, y, h, who, act, f)


P.draw = _dispatch


# ================================================================================================ the places
def _plant(c, x, y, sc, seed):
    r = np.random.default_rng(seed)
    for _ in range(9):
        u, v = r.uniform(-34, 34) * sc, r.uniform(-52, -6) * sc
        c.shape(ell(x + u, y + v, 17 * sc, 11 * sc, r.uniform(-60, 60)), ('#6fa552', '#5a9145')[int(r.integers(2))], width=3.5 * S)
    c.shape(kd([(x - 30 * sc, y - 4), (x + 30 * sc, y - 4), (x + 21 * sc, y + 40 * sc), (x - 21 * sc, y + 40 * sc)], 10), '#c8693d',
            shade=('#9e4c28', 8 * S, 0), width=5 * S)


def _patch(c, pts, colour):
    c.shape(kd(pts), colour, width=2.6 * S)


def alley(c):
    """the alley seen across: peeling yellow tube-house walls, the green iron gate, the washing line, the convex mirror
    at one end and the pole full of little adverts at the other; cement to walk on"""
    rng(c, 80)
    c.fill(rect(-20, -20, 1940, 1100, 0), '#bfe0ef', slop=0)
    # walls of three houses
    for x0, x1, top, col, sh in ((-20, 520, 80, '#f2c25c', '#d9a43f'), (520, 1360, 40, '#f6d27a', '#dcb155'), (1360, 1940, 100, '#e9d9a8', '#cdb97f')):
        rng(c, 81 + x0 % 7)
        c.shape(rect(x0, top, x1, 790, 4), col, width=7 * S)
        c.crayon(c.mask(rect(x0 + 8, top + 8, x1 - 8, 780, 0)), sh, pressure=0.34, angle=70)
        c.shape(rect(x0 - 6, top - 22, x1 + 6, top + 12, 6), '#b9603f', width=6 * S)
    rng(c, 84)                                           # peeled plaster showing bricks
    for px, py, w, hh in ((180, 560, 150, 96), (1210, 330, 90, 120), (1600, 600, 160, 80), (590, 190, 80, 56)):
        _patch(c, [(px, py + hh * 0.3), (px + w * 0.2, py), (px + w * 0.55, py + hh * 0.12), (px + w, py + hh * 0.05),
                   (px + w * 0.9, py + hh * 0.7), (px + w * 0.6, py + hh), (px + w * 0.15, py + hh * 0.85)], '#c9805a')
        for j in range(1, 4):
            yy = py + hh * j / 4
            line(c, [(px + w * 0.16, yy), (px + w * 0.86, yy)], 2.2)
            for q in range(3):
                xx = px + w * (0.3 + 0.2 * q + 0.08 * (j % 2))
                line(c, [(xx, yy), (xx, yy + hh * 0.2)], 2.0)
    rng(c, 85)                                           # windows with bars, a balcony with pots
    for x0, y0, x1, y1 in ((60, 250, 280, 450), (1500, 260, 1700, 440)):
        c.shape(rect(x0, y0, x1, y1), '#8b5a37', width=6 * S)
        c.fill(rect(x0 + 14, y0 + 14, x1 - 14, y1 - 14, 2), '#8fb7d6', slop=1)
        line(c, [((x0 + x1) / 2, y0 + 14), ((x0 + x1) / 2, y1 - 14)], 6)
        for i in range(1, 6):
            line(c, [(x0 + (x1 - x0) * i / 6, y0 + 14), (x0 + (x1 - x0) * i / 6, y1 - 14)], 3)
        c.shape(rect(x0 - 16, y1, x1 + 16, y1 + 22, 4), '#b9a98a', width=5 * S)
    _plant(c, 100, 215, 0.9, 86); _plant(c, 250, 220, 0.8, 87); _plant(c, 1670, 222, 0.9, 88)
    rng(c, 89)                                           # the gate
    c.shape(rect(770, 330, 1140, 790, 6), '#9a7b52', width=7 * S)
    c.shape(rect(794, 354, 1116, 790, 2), '#3f7fa0', shade=('#2f6280', 14 * S, 0), width=6 * S)
    for i in range(9):
        x = 816 + i * 36
        line(c, [(x, 370), (x, 786)], 5)
        c.fill(k([(x - 9, 374), (x, 352), (x + 9, 374)]), '#23485f', slop=0, wander=0)
    for y in (450, 700):
        line(c, [(796, y), (1114, y)], 9)
    line(c, [(955, 356), (955, 788)], 8)
    c.shape(ell(933, 580, 11, 11), '#e3b04b', width=3 * S)
    c.shape(ell(977, 580, 11, 11), '#e3b04b', width=3 * S)
    c.shape(rect(1160, 420, 1222, 470, 6), '#3a6fae', width=4 * S)          # house number
    # moss at the foot of the wall
    rng(c, 90)
    r = np.random.default_rng(91)
    for x in range(20, 1920, 62):
        if 760 < x < 1150:
            continue
        w, hh = r.uniform(30, 70), r.uniform(10, 34)
        c.fill(kd([(x - w / 2, 790), (x - w * 0.3, 790 - hh * 0.7), (x, 790 - hh), (x + w * 0.35, 790 - hh * 0.6), (x + w / 2, 790)], 8),
               '#7f9c55', slop=1)
    # cement ground
    rng(c, 92)
    c.fill(rect(-20, 790, 1940, 1100, 0), '#b9b3a8', slop=0)
    c.crayon(c.mask(rect(-20, 790, 1940, 1100, 0)), '#a29c92', pressure=0.42, angle=6)
    line(c, [(-20, 790), (1940, 790)], 7)
    c.fill(rect(-20, 794, 1940, 822, 0), '#948e85', slop=0)
    line(c, [(-20, 822), (1940, 822)], 3)
    for x in (260, 800, 1400):
        line(c, [(x, 824), (x - 70, 1090)], 2.6)
    for pts in ([(420, 960), (470, 975), (490, 1000), (540, 1008)], [(1240, 860), (1290, 872), (1300, 896)], [(1700, 990), (1760, 985), (1790, 1010)]):
        line(c, pts, 3, smooth=True, taper=(2, 6))
    for _ in range(60):
        x, y = r.uniform(0, 1920), r.uniform(840, 1070)
        c.fill(ell(x, y, r.uniform(2, 5), r.uniform(1.5, 3)), '#8f897f', slop=0)
    # the line the washing hangs on
    line(c, [(230, 150), (600, 196), (960, 208), (1340, 190), (1640, 140)], 3.6, smooth=True)
    # convex mirror on its post, left
    rng(c, 93)
    c.shape(rect(372, 330, 392, 800, 4), '#8d949e', width=5 * S)
    c.shape(ell(382, 310, 74, 74), '#e8792f', width=7 * S)
    c.shape(ell(382, 310, 55, 55), '#bcd6e4', shade=('#8fb2c8', 14 * S, 12 * S), width=5 * S)
    c.shape(kd([(345, 335), (372, 300), (392, 318), (420, 296), (424, 340), (392, 356)], 8), '#e9c675', width=2.5 * S)
    line(c, [(350, 296), (362, 278), (382, 268)], 6, smooth=True)
    # the pole with its adverts, right
    rng(c, 94)
    c.shape(rect(1778, -20, 1842, 830, 8), '#9b968d', shade=('#7d786f', 16 * S, 0), width=7 * S)
    for y in (90, 130):
        line(c, [(1500, y - 40), (1810, y), (1940, y - 30)], 3.4, smooth=True)
        line(c, [(-20, y - 60), (900, y - 20), (1810, y + 8)], 2.6, smooth=True)
    for x0, y0, x1, y1, col in ((1786, 300, 1836, 380, '#fbfaf2'), (1782, 420, 1832, 476, '#f7d94c'), (1788, 520, 1840, 600, '#fbfaf2')):
        c.shape(rect(x0, y0, x1, y1, 3), col, width=3.5 * S)
        for j in range(3):
            line(c, [(x0 + 9, y0 + 16 + j * 17), (x1 - 9, y0 + 14 + j * 17)], 4)


def lane(c):
    """looking down the alley: the two walls running back, the gate, the washing lines, the mirror at the far end"""
    rng(c, 100)
    c.fill(rect(-20, -20, 1940, 1100, 0), '#bfe0ef', slop=0)
    c.shape(rect(770, 180, 1150, 640, 4), '#e9d9a8', width=6 * S)          # the house closing the far end
    c.shape(rect(760, 160, 1160, 196, 4), '#b9603f', width=5 * S)
    for x in (820, 1010):
        c.shape(rect(x, 260, x + 90, 370, 4), '#8fb7d6', width=5 * S)
        line(c, [(x + 45, 262), (x + 45, 368)], 4)
    c.shape(rect(900, 450, 1020, 640, 3), '#8b5a37', width=5 * S)
    rng(c, 101)                                          # the walls
    for pts, col, sh, seed in (([(-20, -20), (380, -20), (770, 190), (770, 640), (-20, 1100)], '#f6d27a', '#dcb155', 102),
                               ([(1940, -20), (1540, -20), (1150, 190), (1150, 640), (1940, 1100)], '#f2c25c', '#d9a43f', 103)):
        rng(c, seed)
        c.shape(kd(pts), col, width=8 * S)
        c.crayon(c.mask(kd(pts)), sh, pressure=0.34, angle=70)
    rng(c, 104)                                          # ground
    g = [(-20, 1100), (770, 640), (1150, 640), (1940, 1100)]
    c.shape(kd(g), '#b9b3a8', width=7 * S)
    c.crayon(c.mask(kd(g)), '#a29c92', pressure=0.4, angle=4)
    for x in (860, 960, 1060):
        line(c, [(x, 644), (960 + (x - 960) * 5.4, 1100)], 2.4)
    for y in (690, 770, 900):
        w = 190 + (y - 640) / 460 * 790
        line(c, [(960 - w, y), (960 + w, y)], 2.4)

    def on_wall(left, d, v):
        """a point on a side wall: d 0 near → 1 far, v 0 top → 1 foot"""
        x = -20 + 790 * d
        top, foot = -20 + 210 * d, 1100 - 460 * d
        return (x if left else 1920 - x, top + (foot - top) * v)

    def quad(left, d0, d1, v0, v1, col, w=5):
        pts = [on_wall(left, d0, v0), on_wall(left, d1, v0), on_wall(left, d1, v1), on_wall(left, d0, v1)]
        c.shape(kd(pts), col, width=w * S)
    rng(c, 105)
    quad(True, 0.36, 0.60, 0.34, 0.985, '#3f7fa0', 7)    # the green-blue gate, left wall
    for i in range(1, 7):
        d = 0.36 + 0.24 * i / 7
        line(c, [on_wall(True, d, 0.36), on_wall(True, d, 0.97)], 4)
    for v in (0.48, 0.82):
        line(c, [on_wall(True, 0.36, v), on_wall(True, 0.60, v)], 7)
    for left, d0, d1 in ((True, 0.08, 0.24), (False, 0.12, 0.34), (False, 0.52, 0.68), (True, 0.74, 0.86)):
        quad(left, d0, d1, 0.28, 0.55, '#8fb7d6', 6)
        line(c, [on_wall(left, (d0 + d1) / 2, 0.28), on_wall(left, (d0 + d1) / 2, 0.55)], 4)
    for left, d0, d1, v0, v1 in ((True, 0.14, 0.28, 0.68, 0.80), (False, 0.30, 0.46, 0.66, 0.82), (False, 0.74, 0.86, 0.14, 0.24)):
        quad(left, d0, d1, v0, v1, '#c9805a', 3)
        line(c, [on_wall(left, d0, (v0 + v1) / 2), on_wall(left, d1, (v0 + v1) / 2)], 2.4)
    for left in (True, False):                           # moss along the wall's foot
        for i in range(12):
            d = i / 12 + 0.02
            x, y = on_wall(left, d, 0.995)
            c.fill(ell(x, y - 4, 34 * (1 - d * 0.7), 14 * (1 - d * 0.6)), '#7f9c55', slop=1)
    rng(c, 106)                                          # one line of washing across, sagging
    line(c, [(262, 148), (600, 196), (960, 214), (1320, 196), (1660, 140)], 3.4, smooth=True)
    for x, y, col, kind in ((520, 182, '#e2606a', 'towel'), (800, 207, '#f4f1e8', 'shirt'), (1130, 208, '#5d93c9', 'shorts'),
                            (1420, 182, '#8fbf6d', 'shirt')):
        w = 1.0 if kind == 'shirt' else 0.8
        if kind == 'shirt':
            pts = [(-34, 0), (-15, -3), (0, 8), (15, -3), (34, 0), (68, 34), (48, 53), (34, 40), (37, 108), (-37, 108), (-34, 40),
                   (-48, 53), (-68, 34)]
        elif kind == 'shorts':
            pts = [(-40, 0), (40, 0), (50, 92), (11, 95), (0, 46), (-11, 95), (-50, 92)]
        else:
            pts = [(-34, 0), (34, 0), (37, 100), (15, 93), (-10, 103), (-36, 94)]
        c.shape(kd([(x + u, y + v) for u, v in pts], 9), col, width=4.5 * S)
        for u in (-22, 22):
            c.shape(rect(x + u - 5, y - 12, x + u + 5, y + 12, 2), '#e3b04b', width=2.5 * S)
    rng(c, 107)                                          # the convex mirror far down
    c.shape(rect(1128, 420, 1138, 660, 2), '#8d949e', width=3 * S)
    c.shape(ell(1133, 405, 34, 34), '#e8792f', width=4 * S)
    c.shape(ell(1133, 405, 24, 24), '#bcd6e4', width=3 * S)
    rng(c, 108)
    _plant(c, 1330, 760, 1.0, 110)


# ================================================================================================ things that move
def _cloth(c, x, y, kind, col, sh, seed):
    rng(c, seed)
    if kind == 'shirt':
        pts = [(x - 44, y), (x - 20, y - 4), (x, y + 10), (x + 20, y - 4), (x + 44, y), (x + 88, y + 46), (x + 62, y + 70),
               (x + 44, y + 52), (x + 48, y + 146), (x - 48, y + 146), (x - 44, y + 52), (x - 62, y + 70), (x - 88, y + 46)]
    elif kind == 'shorts':
        pts = [(x - 52, y), (x + 52, y), (x + 64, y + 118), (x + 14, y + 122), (x, y + 60), (x - 14, y + 122), (x - 64, y + 118)]
    else:
        pts = [(x - 46, y), (x + 46, y), (x + 50, y + 132), (x + 20, y + 124), (x - 14, y + 136), (x - 48, y + 126)]
    c.shape(kd(pts, 10), col, shade=(sh, 14 * S, 0), width=6 * S)
    for u in (-30, 30):
        c.shape(rect(x + u - 7, y - 16, x + u + 7, y + 16, 3), '#e3b04b', width=3 * S)


CLOTHS = (('shirt', '#f4f1e8', '#d6d0bf', 640, 195), ('shorts', '#5d93c9', '#41719f', 860, 205), ('towel', '#e2606a', '#b8434e', 1240, 193))


def cloth0(c):
    _cloth(c, CLOTHS[0][3], CLOTHS[0][4], CLOTHS[0][0], CLOTHS[0][1], CLOTHS[0][2], 110)


def cloth1(c):
    _cloth(c, CLOTHS[1][3], CLOTHS[1][4], CLOTHS[1][0], CLOTHS[1][1], CLOTHS[1][2], 111)


def cloth2(c):
    _cloth(c, CLOTHS[2][3], CLOTHS[2][4], CLOTHS[2][0], CLOTHS[2][1], CLOTHS[2][2], 112)


# the bicycle, drawn for a man whose feet are at (960, 930), 620 tall, walking right
WHEEL_R = 104
WHEEL_F, WHEEL_B = (1172, 828), (806, 828)


def bike(c):
    rng(c, 120)
    paint = '#2f7a62'

    def tube(pts, w=13):
        line(c, pts, w + 9)
        for (ax, ay), (bx, by) in zip(pts, pts[1:]):
            n = np.array([-(by - ay), bx - ax], float); n *= w / 2 / max(1e-6, np.hypot(*n))
            c.fill(k([(ax + n[0], ay + n[1]), (bx + n[0], by + n[1]), (bx - n[0], by - n[1]), (ax - n[0], ay - n[1])]), paint, slop=0,
                   wander=0)
    for cx, cy in (WHEEL_F, WHEEL_B):
        t = np.linspace(0, 2 * np.pi, 60)
        ring = [(cx + np.cos(a) * WHEEL_R, cy + np.sin(a) * WHEEL_R) for a in t]
        line(c, ring, 19)
        rim = [(cx + np.cos(a) * (WHEEL_R - 15), cy + np.sin(a) * (WHEEL_R - 15)) for a in t]
        line(c, rim, 5)
    bb = (962, 838)
    head = (1112, 668)
    seat = (890, 682)
    tube([WHEEL_B, bb]); tube([WHEEL_B, seat], 11); tube([bb, seat]); tube([seat, head]); tube([bb, head])
    tube([head, WHEEL_F], 14)
    tube([(1120, 700), (1086, 616)], 10)                 # stem up to the bar
    line(c, [(1086, 616), (1060, 608), (1040, 622)], 15, smooth=True)
    line(c, [(1086, 616), (1112, 612)], 12)
    c.shape(kd([(848, 650), (918, 646), (930, 660), (886, 668), (850, 664)], 8), '#6b4128', width=5 * S)
    line(c, [(890, 668), (892, 688)], 8)
    line(c, [WHEEL_B, (790, 706), (866, 704)], 5)        # the carrier
    line(c, [(782, 708), (868, 708)], 9)
    c.shape(kd([(1112, 626), (1212, 624), (1198, 702), (1128, 704)], 10), '#c9ced6', shade=('#9aa0aa', 10 * S, 0), width=6 * S)
    for x in (1136, 1162, 1188):
        line(c, [(x, 628), (x - (x - 1162) * 0.2, 700)], 3)
    line(c, [(1118, 662), (1206, 660)], 3)
    c.shape(ell(bb[0], bb[1], 24, 24), '#8d949e', width=5 * S)
    line(c, [bb, (990, 872)], 9)
    c.shape(rect(976, 868, 1014, 884, 4), '#4a4e58', width=3 * S)
    c.shape(ell(1122, 640, 11, 13), '#f4e3a0', width=4 * S)


def spokes(c):
    rng(c, 121)
    cx, cy = WHEEL_F
    for i in range(6):
        a = i * np.pi / 6
        line(c, [(cx - np.cos(a) * (WHEEL_R - 17), cy - np.sin(a) * (WHEEL_R - 17)),
                 (cx + np.cos(a) * (WHEEL_R - 17), cy + np.sin(a) * (WHEEL_R - 17))], 2.6)
    c.shape(ell(cx, cy, 14, 14), '#8d949e', width=4 * S)
    c.shape(rect(cx - 6, cy - WHEEL_R + 18, cx + 6, cy - WHEEL_R + 32, 3), '#f08a2c', width=2.5 * S)


def sparrow(c):
    """a sparrow on the ground, feet at (960, 1000), looking right"""
    rng(c, 122)
    line(c, [(950, 984), (948, 1000), (938, 1002)], 4)
    line(c, [(968, 984), (972, 1000), (984, 1002)], 4)
    c.shape(kd([(930, 964), (900, 942), (912, 966), (926, 976)], 8), '#7a5334', width=4 * S)
    c.shape(ell(956, 964, 34, 24, -10), '#a9764a', shade=('#86593a', 6 * S, 6 * S), width=5 * S)
    c.shape(ell(982, 942, 21, 20), '#a9764a', width=5 * S)
    c.shape(kd([(1000, 938), (1018, 946), (1000, 950)], 5), '#e3b04b', width=3 * S)
    c.fill(ell(988, 939, 4, 4), INK, slop=0)
    c.fill(ell(962, 972, 22, 12), '#e7d3b4', slop=0)
    line(c, [(934, 958), (956, 968), (974, 960)], 3.5, smooth=True)


BGS = {'alley': alley, 'lane': lane}
LAYERS = {'cloth0': cloth0, 'cloth1': cloth1, 'cloth2': cloth2, 'bike': bike, 'spokes': spokes, 'sparrow': sparrow}
