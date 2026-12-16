"""Scene 1's drawings, cartoon style: backgrounds, and every moving thing as its own layer (premultiplied colour +
alpha, matted by drawing it once over white and once over black). The host's poses come from sunbee_people."""
import os, sys, json, hashlib
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import numpy as np, cv2
import scene
from scene import P, figures, Cartoon

S = 1.25
from frame import FW, FH
W, H = int(FW * S), int(FH * S)
DIR = os.path.join(HERE, 'parts', 'one')
os.makedirs(DIR, exist_ok=True)
_src = b''.join(open(os.path.join(HERE, n), 'rb').read() for n in ('figures.py', 'layers1.py'))


def k(pts):
    return [(x * S, y * S) for x, y in pts]


def kd(pts, step=14):
    """a polygon with points all along its edges, so the brush's smoothing keeps to them"""
    out = []
    for (ax, ay), (bx, by) in zip(pts, pts[1:] + pts[:1]):
        n = max(1, int(np.hypot(bx - ax, by - ay) / step))
        out += [(ax + (bx - ax) * i / n, ay + (by - ay) * i / n) for i in range(n)]
    return k(out)


def rect(x0, y0, x1, y1, r=6):
    return Cartoon.rrect_pts(x0 * S, y0 * S, x1 * S, y1 * S, r * S)


def ell(cx, cy, rx, ry, *a):
    return Cartoon.ellipse_pts(cx * S, cy * S, rx * S, ry * S, *a)


def rng(c, n):
    c.rng = np.random.default_rng(n)


def line(c, pts, w, smooth=False, taper=(1, 1)):
    c.line(k(pts), w * S, taper=taper, smooth=smooth)


def stripes(c, poly, colour, step, wide, lean=0.28, alpha=1.0):
    """checked cloth: two sets of bands kept inside the shape"""
    m = c.mask(k(poly)) > 0.5
    XX, YY = np.meshgrid(np.arange(m.shape[1]) / S, np.arange(m.shape[0]) / S)
    for band in (((XX + lean * YY) % step) < wide, ((YY - lean * XX * 0.5) % step) < wide):
        c.fill((m & band).astype(np.float32) * alpha, colour, slop=0, wander=0, drift=0, knock=False)


def window(c, x0, y0, x1, y1):
    c.shape(rect(x0, y0, x1, y1), '#8b5a37', shade=('#66401f', 8 * S, 8 * S), width=7 * S)
    c.fill(rect(x0 + 20, y0 + 20, x1 - 20, y1 - 20, 2), '#a9c4e8', slop=1)
    c.crayon(c.mask(rect(x0 + 20, y0 + (y1 - y0) * 0.55, x1 - 20, y1 - 20, 2)), '#f0c3b0', pressure=0.75, angle=12)
    for i in (1, 2, 3):
        x = x0 + 20 + (x1 - x0 - 40) * i / 4
        line(c, [(x, y0 + 20), (x, y1 - 20)], 6)
    line(c, [(x0 + 20, (y0 + y1) / 2), (x1 - 20, (y0 + y1) / 2)], 6)


def curtain_panel(c, x0, x1, y0, y1, seed):
    rng(c, seed)
    n = 5
    foot = [(x1 - (x1 - x0) * i / (2 * n), y1 + (14 if i % 2 else 0)) for i in range(2 * n + 1)]
    pts = [(x0, y0), (x1, y0), (x1 + 6, (y0 + y1) / 2)] + foot + [(x0 - 8, (y0 + y1) / 2)]
    c.shape(kd(pts), '#d9929a', shade=('#b66c7c', 14 * S, 4 * S), width=5 * S)
    for i in range(1, 4):
        x = x0 + (x1 - x0) * i / 4
        line(c, [(x, y0 + 8), (x + 8, (y0 + y1) / 2), (x, y1 - 6)], 3, smooth=True, taper=(2, 2))
    r = np.random.default_rng(seed)
    for _ in range(int((x1 - x0) * (y1 - y0) / 4200)):
        x, y = r.uniform(x0 + 14, x1 - 14), r.uniform(y0 + 16, y1 - 20)
        for a in range(5):
            t = a * 1.2566
            c.fill(ell(x + 7 * np.cos(t), y + 7 * np.sin(t), 5, 5), '#fbeee6', slop=0)
        c.fill(ell(x, y, 3.5, 3.5), '#e3b04b', slop=0)


# ------------------------------------------------------------------ shot A: the bedroom from above
def bg_a(c):
    rng(c, 1)
    c.fill(rect(-20, -20, 1940, 1100, 0), '#e6dcc6', slop=0)
    YY = c.YY / S
    c.crayon(c.mask(rect(-20, -20, 1940, 760, 0)), '#aebbd4', pressure=np.clip(1 - YY / 900, 0, 1) * 0.6, angle=25)
    c.fill(rect(-20, 720, 1940, 1100, 0), '#c29a80', slop=0)
    line(c, [(-10, 720), (1930, 720)], 5)
    for y in (800, 900, 1020):
        line(c, [(-10, y), (1930, y)], 2.4)
    for x in range(-300, 2300, 200):
        line(c, [(960 + (x - 960) * 0.8, 722), (960 + (x - 960) * 1.2, 1085)], 2.4)
    rng(c, 2)
    window(c, 1240, 70, 1540, 400)
    rng(c, 3)                                                    # the clock at six
    c.shape(ell(250, 190, 100, 100), '#8b5a37', shade=('#66401f', 6 * S, 6 * S), width=6 * S)
    c.shape(ell(250, 190, 80, 80), '#fbf6ec', width=4 * S)
    for i in range(12):
        t = i * np.pi / 6
        line(c, [(250 + 66 * np.sin(t), 190 - 66 * np.cos(t)), (250 + 74 * np.sin(t), 190 - 74 * np.cos(t))], 3)
    line(c, [(250, 190), (250, 126)], 6)
    line(c, [(250, 190), (250, 236)], 10)
    c.fill(ell(250, 190, 8, 8), '#1e1a1c', slop=0)
    rng(c, 4)                                                    # headboard, bed, bamboo mat
    c.shape(rect(330, 290, 1130, 480, 40), '#a86a37', shade=('#7f4b22', 14 * S, 10 * S), width=7 * S)
    bed = [(300, 440), (1160, 440), (1330, 1095), (130, 1095)]
    c.shape(kd(bed), '#d9bd7e', shade=('#bd9d5e', 14 * S, 0), width=8 * S)
    for i in range(1, 24):
        u = i / 24
        line(c, [(300 + 860 * u, 446), (130 + 1200 * u, 1090)], 1.8)
    for y in (560, 700, 860, 1010):
        u = (y - 440) / 655
        line(c, [(300 - 170 * u, y), (1160 + 170 * u, y)], 1.8)
    rng(c, 5)                                                    # pillow
    c.shape(rect(500, 460, 920, 610, 60), '#eef1f6', shade=('#c9d0de', 12 * S, 14 * S), width=6 * S)
    rng(c, 6)                                                    # nightstand, cup, glasses
    c.shade(ell(1600, 990, 260, 30), '#9a745c', None)
    c.shape(rect(1420, 716, 1800, 980, 8), '#9a5f30', shade=('#74431d', 14 * S, 0), width=7 * S)
    c.shape(rect(1446, 748, 1774, 846, 6), '#ab6d39', width=4 * S)
    c.shape(ell(1610, 796, 16, 16), '#e3b04b', width=4 * S)
    c.shape(kd([(1430, 610), (1790, 610), (1812, 722), (1408, 722)]), '#c08348', shade=('#a06a35', 0, 10 * S), width=7 * S)
    c.shape(kd([(1678, 596), (1744, 596), (1736, 684), (1686, 684)]), '#cfe6ee', shade=('#a7cbd8', 10 * S, 0), width=5 * S)
    c.shape(ell(1711, 596, 33, 11), '#e8f5f9', width=4 * S)
    for x in (1462, 1516):
        line(c, [(p[0] / S, p[1] / S) for p in ell(x, 690, 23, 15)], 6)
    line(c, [(1485, 688), (1493, 688)], 5)
    line(c, [(1539, 686), (1566, 668)], 5)


def curtain_a(c):
    rng(c, 7)
    line(c, [(1180, 56), (1610, 56)], 9)
    curtain_panel(c, 1188, 1300, 60, 520, 8)
    curtain_panel(c, 1486, 1600, 60, 520, 9)


BLANKET = {
    'covered': [(470, 560), (540, 480), (660, 448), (790, 500), (850, 600), (1010, 650), (1190, 790), (1300, 960),
                (1340, 1100), (170, 1100), (210, 900), (330, 720), (390, 610)],
    'open': [(330, 690), (470, 640), (620, 668), (790, 636), (900, 640), (1050, 690), (1200, 820), (1300, 960),
             (1340, 1100), (170, 1100), (210, 900), (260, 760)],
}


def blanket(c, which):
    rng(c, 10)
    poly = BLANKET[which]
    c.shape(kd(poly), '#7f9fc4', width=7 * S)
    stripes(c, poly, '#e8eef6', 150, 30, alpha=0.55)
    stripes(c, poly, '#c9453a', 150, 6, alpha=0.8)
    line(c, [(420, 800), (560, 740), (720, 760), (850, 840)], 4.5, smooth=True, taper=(3, 8))
    line(c, [(620, 900), (800, 880), (980, 960)], 4.5, smooth=True, taper=(3, 8))
    line(c, [(880, 720), (1020, 760), (1110, 850)], 4.5, smooth=True, taper=(3, 8))
    if which == 'covered':                                       # only a tuft of hair shows
        c.shape(kd([(560, 486), (548, 446), (580, 466), (590, 428), (616, 456), (640, 432), (646, 470), (676, 452), (660, 490)]),
                '#1f1a1c', width=4 * S)


def phone_a(c, lit):
    rng(c, 11)
    c.shape(kd([(1578, 628), (1664, 634), (1642, 708), (1556, 700)]), '#1e1f24', width=5 * S)
    c.shape(kd([(1586, 638), (1652, 643), (1635, 697), (1570, 692)]), '#ff4a3d' if lit else '#3a3d46', width=2 * S)
    if lit:
        c.fill(k([(1596, 656), (1644, 659), (1640, 674), (1592, 671)]), '#ffffff', slop=0)


# ------------------------------------------------------------------ shot B1: sitting up
def bg_b(c):
    rng(c, 20)
    c.fill(rect(-20, -20, 1940, 1100, 0), '#e6dcc6', slop=0)
    c.crayon(c.mask(rect(-20, -20, 1940, 700, 0)), '#aebbd4', pressure=np.clip(1 - c.YY / S / 900, 0, 1) * 0.6, angle=25)
    rng(c, 21)
    window(c, 70, 90, 420, 520)
    line(c, [(30, 72), (470, 72)], 9)
    curtain_panel(c, 34, 150, 76, 640, 22)
    curtain_panel(c, 350, 466, 76, 640, 23)
    rng(c, 24)
    c.shape(rect(330, 590, 1560, 1000, 60), '#a86a37', shade=('#7f4b22', 16 * S, 12 * S), width=8 * S)
    for x in (640, 945, 1250):
        line(c, [(x, 620), (x, 960)], 4)
    rng(c, 25)
    c.shape(rect(1590, 760, 1960, 1100, 8), '#9a5f30', shade=('#74431d', 14 * S, 0), width=7 * S)
    c.shape(kd([(1590, 690), (1960, 690), (1970, 764), (1575, 764)]), '#c08348', shade=('#a06a35', 0, 10 * S), width=7 * S)


def blanket_b(c):
    rng(c, 26)
    poly = [(230, 940), (420, 850), (640, 892), (900, 846), (1150, 900), (1390, 852), (1560, 930), (1620, 1100), (170, 1100)]
    c.shape(kd(poly), '#7f9fc4', width=7 * S)
    stripes(c, poly, '#e8eef6', 150, 30, alpha=0.55)
    stripes(c, poly, '#c9453a', 150, 6, alpha=0.8)
    line(c, [(520, 960), (700, 940), (860, 1000)], 4.5, smooth=True, taper=(3, 8))
    line(c, [(1060, 950), (1240, 940), (1380, 1020)], 4.5, smooth=True, taper=(3, 8))


def phone_b(c):
    rng(c, 27)
    c.shape(kd([(1668, 696), (1796, 702), (1776, 748), (1648, 742)]), '#1e1f24', width=5 * S)
    c.shape(kd([(1682, 704), (1780, 708), (1765, 741), (1664, 736)]), '#ff4a3d', width=2 * S)


# ------------------------------------------------------------------ shot B2: the nightstand up close
def bg_c(c):
    rng(c, 30)
    c.fill(rect(-20, -20, 1940, 1100, 0), '#e6dcc6', slop=0)
    c.crayon(c.mask(rect(-20, -20, 1940, 520, 0)), '#aebbd4', pressure=0.5, angle=25)
    c.shape(rect(-60, 400, 1980, 1140, 30), '#c08348', width=9 * S)
    r = np.random.default_rng(31)
    for y in range(440, 1080, 46):
        xs = np.linspace(-20, 1940, 9)
        line(c, [(x, y + r.uniform(-10, 10)) for x in xs], 2.6, smooth=True, taper=(2, 2))
    rng(c, 32)
    c.shade(ell(330, 640, 190, 44), '#a06a35', None)
    c.shape(kd([(190, 250), (460, 250), (430, 620), (220, 620)]), '#cfe6ee', shade=('#a7cbd8', 30 * S, 0), width=8 * S)
    c.shape(ell(325, 250, 135, 40), '#e8f5f9', width=7 * S)
    for x in (1480, 1660):
        line(c, [(p[0] / S, p[1] / S) for p in ell(x, 560, 78, 46)], 13)
    line(c, [(1556, 550), (1584, 550)], 11)
    line(c, [(1736, 548), (1850, 470)], 11)


def phone_c(c):
    rng(c, 33)
    c.shade(ell(985, 920, 250, 40), '#8c5a2c', None)
    c.shape(kd([(846, 450), (1130, 450), (1190, 915), (790, 915)]), '#1e1f24', width=8 * S)
    c.shape(kd([(866, 474), (1110, 474), (1162, 888), (816, 888)]), '#e23a30', shade=('#b92a22', 16 * S, 10 * S), width=3 * S)
    c.letter('6:00', 988 * S, 640 * S, 96 * S, '#ffffff', anchor='m')
    c.shape(kd([(868, 700), (1110, 700), (1124, 800), (854, 800)]), '#ffffff', width=4 * S)
    for y, a, b in ((732, 892, 1080), (766, 886, 1010)):
        line(c, [(a, y), (b, y)], 9)


SKIN, SKIN_SH = figures.HOST['skin'], figures.HOST['skin_sh']


def fig(c, x, y, h, lw, iw):
    F = P.Fig(c, x * S, y * S, h * S)
    F.lw, F.iw = lw * S, iw * S
    return F


def hand_c(c, kind):
    """the hand that comes up from the bottom edge: the painter's own hand, a pyjama sleeve"""
    rng(c, 34)
    F = fig(c, 985, 970, 4100, 9, 5.5)
    F.begin()
    W0, ax = np.array([0.0, 0.0]), np.array([-0.10, -1.0])
    m, lines, fingers = P.hand(F, W0, ax, kind, 1)
    m |= F.m_tube([(0.008, 0.035), (0.0, -0.004)], [0.0215, 0.0200])
    F.paint(m, SKIN, shade=SKIN_SH, off=(0.004, 0.002), soft=0.003)
    for fm in fingers:
        F.paint(fm, SKIN, shade=SKIN_SH, off=(0.002, 0.001), soft=0.002, width=F.lw * 0.8)
    if kind == 'fist':
        for ln in lines:
            F.ink(ln, w=F.iw, taper=(2, 2))
    F.paint(F.m_tube([(0.070, 0.240), (0.010, 0.030)], [0.046, 0.026]), '#9db7c9', shade='#7693a8', off=(0.006, 0.001), soft=0.003)
    F.paint(F.m_tube([(0.0115, 0.036), (0.0085, 0.022)], [0.0275, 0.0265]), '#7693a8', width=F.lw * 0.8)
    F.finish()


# ------------------------------------------------------------------ shot C: the screen
def bg_d(c):
    bg_c(c)


def palm_d(c):
    rng(c, 40)
    F = fig(c, 0, 0, 1000, 9, 5)
    F.begin()
    F.paint(F.m_tube([(1.62, 1.38), (1.25, 1.00)], [0.17, 0.13]), '#9db7c9', shade='#7693a8', off=(0.02, 0.0), soft=0.01)
    F.paint(F.m_poly([(0.66, 0.66), (0.90, 0.60), (1.27, 0.62), (1.38, 0.80), (1.36, 1.04), (1.18, 1.14), (0.90, 1.10), (0.70, 0.94)]),
            SKIN, shade=SKIN_SH, off=(0.02, 0.008), soft=0.012)
    F.finish()


def phone_d(c):
    rng(c, 41)
    c.shape(rect(668, 36, 1252, 1044, 84), '#1e1f24', shade=('#3a3d46', -10 * S, -6 * S), width=9 * S)
    c.fill(rect(692, 62, 1228, 1018, 62), '#3d141c', slop=0)
    c.crayon(c.mask(rect(692, 62, 1228, 1018, 62)), '#8c2730', pressure=np.clip(1 - c.YY / S / 1000, 0, 1) * 0.9, angle=30)
    c.fill(rect(885, 74, 1035, 108, 17), '#15161a', slop=0)


def front_d(c):
    rng(c, 42)
    F = fig(c, 0, 0, 1000, 9, 5)
    F.begin()
    for i, y in enumerate((0.690, 0.792, 0.894)):                # fingertips over the left edge
        F.paint(F.m_tube([(0.622, y + 0.016), (0.668, y + 0.004), (0.708, y)], [0.046, 0.043, 0.035]), SKIN, shade=SKIN_SH,
                off=(0.008, 0.008), soft=0.005, width=F.lw * 0.85)
    F.paint(F.m_tube([(1.345, 1.02), (1.292, 0.855), (1.214, 0.752)], [0.082, 0.056, 0.040]), SKIN, shade=SKIN_SH,
            off=(0.012, 0.006), soft=0.008)
    F.paint(F.m_ell(1.214, 0.752, 0.017, 0.027, -0.75), '#fbe6dc', width=F.iw)
    F.finish()


LAYERS = {'curtain_a': curtain_a, 'blanket_covered': lambda c: blanket(c, 'covered'), 'blanket_open': lambda c: blanket(c, 'open'),
          'phone_a': lambda c: phone_a(c, False), 'phone_a_lit': lambda c: phone_a(c, True), 'blanket_b': blanket_b,
          'phone_b': phone_b, 'phone_c': phone_c, 'hand_open': lambda c: hand_c(c, 'open'), 'hand_grip': lambda c: hand_c(c, 'fist'),
          'palm_d': palm_d, 'phone_d': phone_d, 'front_d': front_d}
BGS = {'bg_a': bg_a, 'bg_b': bg_b, 'bg_c': bg_c}


def _draw(fn, fill, w, h):
    c = Cartoon(w, h, seed=12)
    if fill:
        c.fill(Cartoon.rrect_pts(-30, -30, w + 30, h + 30, 1), fill, slop=0)
    if fn:
        fn(c)
    tmp = os.path.join(DIR, f'tmp{os.getpid()}.png')
    c.save(tmp)
    im = cv2.imread(tmp, cv2.IMREAD_COLOR).astype(np.float32)
    os.remove(tmp)
    return im


def path(name):
    return os.path.join(DIR, name + '-' + hashlib.md5(_src).hexdigest()[:8] + '.png')


def make(name):
    """a background (BGR) or a layer (premultiplied BGRA)"""
    cv2.setNumThreads(2)
    out = path(name)
    if os.path.exists(out):
        return name
    if name in BGS:
        cv2.imwrite(out, _draw(BGS[name], None, W, H), [cv2.IMWRITE_PNG_COMPRESSION, 1])
        return name
    white, black = _draw(LAYERS[name], '#ffffff', W, H), _draw(LAYERS[name], '#000000', W, H)
    base_w, base_k = _draw(None, '#ffffff', W, H), _draw(None, '#000000', W, H)
    a = 1 - (white - black).mean(2) / np.maximum((base_w - base_k).mean(2), 1)
    a = np.clip(a, 0, 1)
    a[a < 0.02] = 0
    colour = np.clip(black - base_k * (1 - a[..., None]), 0, 255)
    colour[a == 0] = 0
    rgba = np.dstack([colour, a * 255]).astype(np.uint8)
    if name in ('palm_d', 'front_d'):
        rgba = rgba[:, ::-1]
    cv2.imwrite(out, rgba, [cv2.IMWRITE_PNG_COMPRESSION, 1])
    return name


# ------------------------------------------------------------------ the host's poses
def pose_path(p):
    return os.path.join(DIR, 'pose-' + hashlib.md5(_src + json.dumps(p, sort_keys=True).encode()).hexdigest()[:14] + '.png')


def draw_pose(p):
    """a pose on a canvas of its own: p.cw × p.ch stage px, the feet at (p.fx, p.fy), figure height p.h"""
    cv2.setNumThreads(2)
    out = pose_path(p)
    if os.path.exists(out):
        return out
    c = Cartoon(int(p['cw'] * S), int(p['ch'] * S), seed=12)
    c.fill(Cartoon.rrect_pts(-30, -30, p['cw'] * S + 30, p['ch'] * S + 30, 1), '#e6dcc6', slop=0)
    rng(c, 100)
    host = dict(figures.HOST, glasses=False,
                colours=dict(figures.HOST['colours'], top='#9db7c9', top_sh='#7693a8', hood_in='#86a2b6'))

    def arm(a):
        return dict(like='hang2', E=a[0], W=a[1], ax=a[2], hand=a[3])
    sil = P.draw(c, p['fx'] * S, p['fy'] * S, p['h'] * S, host,
                 dict(eye=p['eye'], mouth=p['mouth'], look=(p['lx'], 0.0), brow=(p['br'], p['br']), tilt=p['tilt'], nod=p['nod'],
                      slump=p['slump'], lean=p['lean'], stance='even', r=arm(p['r']), l=arm(p['l'])))
    tmp = out + '.tmp.png'
    c.save(tmp)
    im = cv2.imread(tmp, cv2.IMREAD_COLOR)
    os.remove(tmp)
    a = cv2.GaussianBlur(sil.astype(np.uint8) * 255, (0, 0), 0.8).astype(np.float32) / 255
    cv2.imwrite(out, np.dstack([im * a[..., None], a * 255]).astype(np.uint8), [cv2.IMWRITE_PNG_COMPRESSION, 1])
    return out
