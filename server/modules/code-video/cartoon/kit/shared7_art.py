"""Scene 7's drawings: the pavement iced-tea stall, the middle-aged uncle (tank top, khaki shorts, honeycomb sandals,
green towel, red plastic stool), and the over-the-shoulder phone. Cartoon style, as scenes 1-5."""
import numpy as np, cv2
from layers1 import Cartoon, P, figures, S, k, kd, rect, ell, rng, line, fig, SKIN, SKIN_SH

RED, RED_SH = '#d9443a', '#a92c26'
BLUE, BLUE_SH = '#3f86c4', '#2c6498'
GREEN, GREEN_SH = '#4f9d6a', '#37764c'
KHAKI, KHAKI_SH = '#b59a68', '#8f774b'

# ---------------------------------------------------------------- the uncle
UNCLE = dict(build='man', skin='#f3c49f', skin_sh='#dea47f', hair='s7_buzz', hair_c='#4b4548', hair_sh='#2f2a2d',
             hair_hi='#77716f', glasses=False, blush=0.35, brow='thick', costume='s7_uncle',
             colours=dict(shirt='#f7f6f1', shirt_sh='#d3d4d6', trousers=KHAKI, trousers_sh=KHAKI_SH))


def lower(F, who, legs):
    for x0, x1 in ((-0.092, -0.122), (0.092, 0.122), (-0.030, -0.040), (0.030, 0.040)):      # the red stool's legs
        F.paint(F.m_tube([(x0, -0.40), (x1, -0.180)], [0.013, 0.011]), RED_SH if abs(x0) < 0.05 else RED, width=F.lw * 0.7)
    F.paint(F.m_poly([(-0.135, -0.425), (0.135, -0.425), (0.128, -0.378), (-0.128, -0.378)], smooth=False), RED,
            shade=RED_SH, off=(0.0, -0.014))
    for s in (-1, 1):                                                                        # bare shins
        F.paint(F.m_tube([(s * 0.090, -0.398), (s * 0.090, -0.30), (s * 0.094, -0.212)], [0.031, 0.027, 0.019]), who['skin'],
                shade=who['skin_sh'], off=(0.012, 0.0), soft=0.006)
    for s in (-1, 1):                                                                        # honeycomb sandals
        F.paint(F.m_ell(s * 0.102, -0.190, 0.046, 0.025), '#5fae8c', shade='#3f8466', off=(0.008, -0.006))
        for dx, dy in ((-0.022, -0.004), (-0.008, -0.010), (0.008, -0.010), (0.022, -0.004), (-0.014, 0.008), (0.014, 0.008)):
            F.paint(F.m_ell(s * 0.102 + dx, -0.188 + dy, 0.0042, 0.0042), '#2c5f49', outline=False)
        F.paint(F.m_tube([(s * 0.072, -0.196), (s * 0.100, -0.216), (s * 0.128, -0.196)], [0.007, 0.008, 0.007]), '#4a9777',
                width=F.iw)
    for s in (-1, 1):                                                                        # shorts, the thighs coming at us
        F.paint(F.m_tube([(s * 0.048, -0.465), (s * 0.090, -0.400)], [0.052, 0.045]), KHAKI, shade=KHAKI_SH,
                off=(0.010, -0.012), soft=0.008)
        F.ink([(s * 0.052, -0.392), (s * 0.090, -0.368), (s * 0.126, -0.386)], w=F.iw * 0.8, taper=(1, 1))


def upper(F, who, arms):
    SK, SKS, C = who['skin'], who['skin_sh'], who['colours']
    F.paint(F.m_poly([(-0.024, -0.800), (0.024, -0.800), (0.026, -0.742), (0.0, -0.730), (-0.026, -0.742)]), SK, shade=SKS,
            off=(0.012, 0.004))
    torso = F.m_poly([(-0.030, -0.756), (-0.072, -0.746), (-0.100, -0.734), (-0.112, -0.708), (-0.108, -0.660), (-0.100, -0.560),
                      (-0.100, -0.462), (0.100, -0.462), (0.100, -0.560), (0.108, -0.660), (0.112, -0.708), (0.100, -0.734),
                      (0.072, -0.746), (0.030, -0.756), (0.0, -0.736)])
    torso = F.paint(torso, SK, shade=SKS, off=(0.020, 0.0), soft=0.008)
    vest = F.m_poly([(-0.072, -0.750), (-0.042, -0.754), (-0.036, -0.706), (-0.018, -0.682), (0.0, -0.676), (0.018, -0.682),
                     (0.036, -0.706), (0.042, -0.754), (0.072, -0.750), (0.074, -0.700), (0.088, -0.668), (0.101, -0.650),
                     (0.103, -0.560), (0.102, -0.460), (-0.102, -0.460), (-0.103, -0.560), (-0.101, -0.650), (-0.088, -0.668),
                     (-0.074, -0.700)], smooth=False)
    F.paint(vest, C['shirt'], shade=C['shirt_sh'], off=(0.034, 0.0), soft=0.012)
    for x in (-0.060, -0.030, 0.030, 0.060):                                                 # the ribbed cotton
        F.ink([(x, -0.645), (x * 1.04, -0.490)], w=F.iw * 0.35, taper=(6, 6))
    F.paint(F.m_poly([(-0.103, -0.482), (0.103, -0.482), (0.101, -0.456), (-0.101, -0.456)], smooth=False), KHAKI,
            shade=KHAKI_SH, off=(0.012, 0.0))
    towel = F.m_poly([(-0.090, -0.752), (-0.048, -0.758), (-0.040, -0.700), (-0.046, -0.610), (-0.086, -0.604), (-0.094, -0.690)])
    F.paint(towel, GREEN, shade=GREEN_SH, off=(0.012, 0.0))
    for y in (-0.640, -0.628):
        F.ink([(-0.086, y), (-0.047, y - 0.004)], w=F.iw * 0.8, taper=(1, 1))
    return torso


def phone_back(F, cx, cy):
    body = F.m_poly([(cx - 0.043, cy - 0.070), (cx + 0.043, cy - 0.070), (cx + 0.043, cy + 0.066), (cx - 0.043, cy + 0.066)],
                    smooth=False)
    body = cv2.dilate(cv2.erode(body, np.ones((9, 9), np.uint8)), np.ones((9, 9), np.uint8))
    F.paint(body, '#2b2d36', shade='#1a1b21', off=(0.010, 0.004), width=F.lw * 0.9)
    F.paint(F.m_ell(cx - 0.022, cy - 0.050, 0.0090, 0.0090), '#0d0d12', width=F.iw)
    F.paint(F.m_ell(cx - 0.022, cy - 0.029, 0.0062, 0.0062), '#0d0d12', width=F.iw)
    F.ink([(cx + 0.020, cy - 0.058), (cx + 0.032, cy - 0.040)], w=F.iw * 1.2, taper=(2, 2))
    return []


P.HELD['s7_both'] = lambda F, W, ax: phone_back(F, 0.0, W[1] - 0.064)
P.HELD['s7_one'] = lambda F, W, ax: phone_back(F, W[0] - 0.010, W[1] - 0.064)


def buzz_back(F, who):
    F.paint(F.m_poly([(-0.072, -0.830), (-0.078, -0.880), (-0.064, -0.920), (-0.032, -0.938), (0.0, -0.942), (0.032, -0.938),
                      (0.064, -0.920), (0.078, -0.880), (0.072, -0.830)]), who['hair_c'], shade=who['hair_sh'], off=(0.010, 0.006))


def buzz_front(F, who, nod):
    """short crew cut with grey, a receding hairline; a moustache, lines on the forehead"""
    cap = F.m_poly([(-0.070, -0.846), (-0.072, -0.894), (-0.052, -0.926), (0.0, -0.940), (0.052, -0.926), (0.072, -0.894),
                    (0.070, -0.846), (0.060, -0.880), (0.040, -0.904), (0.018, -0.896), (0.0, -0.900), (-0.018, -0.896),
                    (-0.040, -0.904), (-0.060, -0.880)])
    F.paint(cap, who['hair_c'], shade=who['hair_sh'], off=(0.008, 0.004), soft=0.004)
    r = np.random.default_rng(7)
    for _ in range(34):                                                                       # the grey in it
        x = r.uniform(-0.060, 0.060)
        y = -0.930 + 0.028 * (x / 0.06) ** 2 + r.uniform(0.0, 0.020)
        F.ink([(x, y), (x + 0.001, y - 0.006)], w=F.iw * 0.45, taper=(1, 1))
        F.soft(F.m_ell(x + 0.004, y - 0.002, 0.0016, 0.0026), '#a39d9b', 0.001, 0.6)
    F.fy = nod
    F.ink([(-0.026, -0.886), (0.0, -0.889), (0.026, -0.886)], w=F.iw * 0.45, taper=(4, 4))
    for s in (-1, 1):
        F.paint(F.m_poly([(s * 0.001, -0.8035), (s * 0.012, -0.806), (s * 0.026, -0.800), (s * 0.022, -0.797),
                          (s * 0.010, -0.7995), (s * 0.001, -0.799)]), who['hair_c'], width=F.iw * 0.6)
        F.ink([(s * 0.048, -0.820), (s * 0.053, -0.800), (s * 0.048, -0.786)], w=F.iw * 0.4, taper=(3, 3))
    F.fy = 0.0


def seen_from_behind(F, who, arms, legs):
    """over the shoulder: bare shoulders, the tank top's back, the towel"""
    SK, SKS, C = who['skin'], who['skin_sh'], who['colours']
    lower(F, who, legs)
    F.paint(F.m_poly([(-0.028, -0.800), (0.028, -0.800), (0.030, -0.740), (-0.030, -0.740)]), SK, shade=SKS, off=(0.012, 0.004))
    torso = F.m_poly([(-0.032, -0.756), (-0.074, -0.746), (-0.104, -0.732), (-0.114, -0.706), (-0.108, -0.660), (-0.100, -0.560),
                      (-0.100, -0.462), (0.100, -0.462), (0.100, -0.560), (0.108, -0.660), (0.114, -0.706), (0.104, -0.732),
                      (0.074, -0.746), (0.032, -0.756)])
    torso = F.paint(torso, SK, shade=SKS, off=(0.020, 0.0), soft=0.008)
    vest = F.m_poly([(-0.074, -0.750), (-0.044, -0.752), (-0.034, -0.718), (0.0, -0.705), (0.034, -0.718), (0.044, -0.752),
                     (0.074, -0.750), (0.076, -0.700), (0.090, -0.668), (0.102, -0.650), (0.103, -0.460), (-0.103, -0.460),
                     (-0.102, -0.650), (-0.090, -0.668), (-0.076, -0.700)], smooth=False)
    F.paint(vest, C['shirt'], shade=C['shirt_sh'], off=(0.034, 0.0), soft=0.012)
    for s in (-1, 1):
        F.ink([(s * 0.020, -0.690), (s * 0.044, -0.672), (s * 0.052, -0.640)], w=F.iw * 0.5, taper=(5, 5))
    towel = F.m_poly([(-0.092, -0.750), (-0.046, -0.756), (-0.044, -0.640), (-0.086, -0.634), (-0.096, -0.700)])
    F.paint(towel, GREEN, shade=GREEN_SH, off=(0.012, 0.0))
    return torso


def grey_behind(F, who):
    if F.f < 0:                                                                               # only the back of his head
        F.paint(F.m_poly([(-0.066, -0.806), (-0.071, -0.860), (-0.056, -0.912), (0.0, -0.928), (0.050, -0.912), (0.064, -0.860),
                          (0.056, -0.806), (0.028, -0.791), (-0.030, -0.791)]), who['hair_c'], outline=False)     # a crew cut: no combed strands
        r = np.random.default_rng(8)
        for _ in range(26):
            x, y = r.uniform(-0.058, 0.058), r.uniform(-0.915, -0.805)
            F.ink([(x, y), (x + 0.001, y - 0.007)], w=F.iw * 0.5, taper=(1, 1))
            F.soft(F.m_ell(x + 0.004, y - 0.002, 0.0015, 0.0026), '#a39d9b', 0.001, 0.55)


P.COSTUMES['s7_uncle'] = dict(lower=lower, upper=upper, sleeve=None, back=seen_from_behind)
P.HAIRS['s7_buzz'] = dict(back=buzz_back, front=buzz_front, top=grey_behind, ears=True)


# ---------------------------------------------------------------- the street
def stool(c, x, top, floor, colour, shade, w=110, seed=3):
    rng(c, seed)
    c.shade(ell(x, floor + 4, w * 0.75, 12), '#a39a8d', None)
    for dx in (-0.34, 0.34):
        c.shape(kd([(x + dx * w - 11, top + 14), (x + dx * w + 11, top + 14), (x + dx * w * 1.35 + 9, floor),
                    (x + dx * w * 1.35 - 9, floor)]), colour, width=4.5 * S)
    c.shape(rect(x - w / 2, top, x + w / 2, top + 30, 12), colour, shade=(shade, 0, 9 * S), width=5 * S)


def street(c):
    rng(c, 700)
    c.fill(rect(-20, -20, 1940, 1100, 0), '#cfe8ee', slop=0)
    c.shape(kd([(-20, 90), (1940, 90), (1940, 700), (-20, 700)]), '#f1d9a2', width=6 * S)          # the shophouses
    c.shape(kd([(1130, 40), (1940, 40), (1940, 700), (1130, 700)]), '#e9b9a0', width=6 * S)
    rng(c, 701)
    for x0, x1 in ((420, 1040), (1240, 1840)):                                                      # rolled shutters
        c.shape(rect(x0 - 20, 270, x1 + 20, 312, 8), '#8b5a37', width=5 * S)
        c.shape(rect(x0, 310, x1, 696, 4), '#b9c6cc', width=5 * S)
        for y in range(338, 690, 30):
            line(c, [(x0 + 6, y), (x1 - 6, y)], 2.6)
    for x0, x1 in ((560, 720), (780, 940), (1330, 1480), (1580, 1730)):                             # upstairs windows
        c.shape(rect(x0, 110, x1, 230, 6), '#7fa9b8', width=5 * S)
        line(c, [((x0 + x1) / 2, 114), ((x0 + x1) / 2, 226)], 4)
    rng(c, 702)                                                                                     # the awning
    for i in range(12):
        x = 420 + i * 56
        c.shape(kd([(x, 244), (x + 56, 244), (x + 62, 300), (x + 34, 312), (x + 6, 300)]), '#d9594c' if i % 2 else '#fbf3e2',
                width=3.6 * S)
    rng(c, 703)                                                                                     # road, kerb, pavement
    c.fill(rect(-20, 696, 1940, 830, 0), '#8d8a90', slop=0)
    line(c, [(-20, 696), (1940, 696)], 5)
    for x in range(40, 1900, 260):
        c.fill(rect(x, 752, x + 120, 764, 4), '#e9e4d4', slop=0)
    c.shape(kd([(-20, 812), (1940, 812), (1940, 846), (-20, 846)]), '#d8d2c6', width=4 * S)
    c.fill(rect(-20, 846, 1940, 1100, 0), '#c9b7a3', slop=0)
    line(c, [(-20, 846), (1940, 846)], 4)
    for y in (900, 965, 1045):
        line(c, [(-20, y), (1940, y)], 2.2)
    for x in range(-200, 2200, 150):
        line(c, [(960 + (x - 960) * 0.9, 848), (960 + (x - 960) * 1.18, 1085)], 2.2)
    rng(c, 704)                                                                                     # the tree, limewashed
    c.shade(ell(250, 960, 160, 26), '#a8957f', None)
    trunk = [(195, 120), (300, 120), (292, 420), (305, 700), (322, 900), (360, 958), (262, 946), (220, 962), (140, 955),
             (180, 900), (196, 700), (206, 420)]
    c.shape(kd(trunk), '#8a5c3c', shade=('#66411f', 16 * S, 0), width=7 * S)
    c.shape(kd([(203, 560), (240, 548), (268, 562), (298, 550), (305, 700), (322, 900), (360, 958), (262, 946), (220, 962),
                (140, 955), (180, 900), (196, 700)]), '#f5f2ea', shade=('#d2cfc6', 16 * S, 0), width=6 * S)
    for p in ([(225, 180), (232, 260), (226, 330)], [(268, 380), (262, 470)], [(230, 640), (238, 720)], [(280, 800), (286, 870)]):
        line(c, p, 3, smooth=True, taper=(3, 3))
    rng(c, 705)                                                                                     # stools kept for others
    stool(c, 1560, 800, 905, GREEN, GREEN_SH, 120, 706)
    stool(c, 430, 812, 905, BLUE, BLUE_SH, 110, 707)
    rng(c, 708)                                                                                     # the foam ice box
    c.shade(ell(1745, 1000, 150, 18), '#a39a8d', None)
    c.shape(rect(1640, 850, 1850, 995, 12), '#f4f6f8', shade=('#c9d2da', 22 * S, 0), width=7 * S)
    c.shape(rect(1626, 822, 1864, 862, 10), '#ffffff', shade=('#d5dde4', 0, 10 * S), width=7 * S)
    rng(c, 709)                                                                                     # the old flask
    c.shade(ell(1545, 1012, 70, 12), '#a39a8d', None)
    c.shape(rect(1505, 868, 1585, 1008, 22), '#c9453a', shade=('#9e332b', 16 * S, 0), width=6 * S)
    c.shape(rect(1518, 838, 1572, 874, 8), '#c9ccd2', width=5 * S)
    line(c, [(1508, 846), (1545, 812), (1582, 846)], 6, smooth=True)
    for fx, fy in ((1532, 916), (1558, 962)):
        for a in range(5):
            t = a * 1.2566
            c.fill(ell(fx + 9 * np.cos(t), fy + 9 * np.sin(t), 7, 7), '#fbeee6', slop=0)
        c.fill(ell(fx, fy, 5, 5), '#e3b04b', slop=0)


def sign(c):
    """the cardboard sign (its words are written on in the shot)"""
    rng(c, 710)
    c.shape(kd([(1662, 874), (1832, 866), (1838, 966), (1668, 976)]), '#c9a36b', shade=('#a9844f', 0, 10 * S), width=5 * S)


def leaves(c):
    rng(c, 711)
    r = np.random.default_rng(712)
    blobs = [(20, 40, 170, 120), (210, 20, 210, 130), (420, 30, 180, 100), (110, 170, 130, 80), (360, 130, 120, 70),
             (560, -10, 130, 80), (1860, 20, 200, 110), (1680, -20, 150, 80)]
    for i, (x, y, rx, ry) in enumerate(blobs):
        n = 16
        pts = [(x + rx * (1.0 if j % 2 else 0.80) * np.cos(j * np.pi * 2 / n), y + ry * (1.0 if j % 2 else 0.80) * np.sin(j * np.pi * 2 / n))
               for j in range(n)]
        c.shape(k(pts), '#6fa35c' if i % 2 else '#7fb366', shade=('#4f8344', -18 * S, -14 * S), width=6 * S)
        for _ in range(7):
            px, py = x + r.uniform(-0.65, 0.65) * rx, y + r.uniform(-0.55, 0.55) * ry
            line(c, [(px - 14, py + 8), (px, py - 4), (px + 16, py + 6)], 3.4, smooth=True, taper=(2, 2))


def table(c):
    """a low blue plastic table: aluminium tray, iced tea, peanuts, a folded newspaper"""
    rng(c, 720)
    c.shade(ell(1215, 1000, 260, 24), '#a39a8d', None)
    for x0, x1 in ((1050, 1032), (1380, 1398), (1120, 1112), (1310, 1318)):
        c.shape(kd([(x0 - 14, 820), (x0 + 14, 820), (x1 + 11, 996), (x1 - 11, 996)]), BLUE_SH if 1100 < x0 < 1340 else BLUE, width=5 * S)
    c.shape(rect(1000, 792, 1430, 842, 16), BLUE, shade=(BLUE_SH, 0, 12 * S), width=7 * S)
    c.shape(kd([(1028, 758), (1402, 758), (1430, 794), (1000, 794)]), '#5ea0d8', width=6 * S)
    rng(c, 721)
    c.shape(ell(1150, 776, 118, 21), '#cfd3da', shade=('#a3a9b4', 0, 7 * S), width=5 * S)
    for x, h in ((1105, 92), (1180, 78)):
        c.shape(kd([(x - 30, 772 - h), (x + 30, 772 - h), (x + 23, 778), (x - 23, 778)]), '#e8f5f9', width=4.5 * S)
        c.fill(kd([(x - 25, 796 - h), (x + 25, 796 - h), (x + 20, 772), (x - 20, 772)]), '#e2a945', slop=0)
        for dx, dy in ((-10, 24), (8, 36), (-4, 52)):
            c.shape(rect(x + dx - 9, 772 - h + dy, x + dx + 9, 772 - h + dy + 17, 4), '#fdf2cf', width=2.5 * S)
        line(c, [(x - 30, 772 - h), (x + 30, 772 - h)], 4)
    rng(c, 722)
    c.shape(ell(1300, 778, 60, 15), '#ffffff', shade=('#d5dde4', 0, 6 * S), width=4.5 * S)
    for x, y in ((1274, 772), (1292, 766), (1312, 770), (1326, 776), (1298, 778), (1282, 780), (1308, 758)):
        c.shape(ell(x, y, 11, 8), '#b9793f', width=2.6 * S)
    c.shape(kd([(1332, 786), (1412, 774), (1424, 790), (1346, 804)]), '#eee9db', width=3.5 * S)
    for i in range(3):
        line(c, [(1350 + i * 4, 786 + i * 5), (1406 + i * 4, 778 + i * 5)], 2)


def moto(c):
    """a motorbike with its rider, heading right (moved as a whole in the shot)"""
    rng(c, 730)
    for x in (300, 500):
        c.shape(ell(x, 748, 46, 46), '#2b2d36', width=5 * S)
        c.shape(ell(x, 748, 20, 20), '#c9ccd2', width=3 * S)
    c.shape(kd([(262, 722), (280, 680), (400, 682), (430, 716), (470, 660), (512, 650), (522, 700), (540, 730), (470, 728),
                (440, 752), (350, 752), (340, 724)]), '#d9594c', shade=('#a92c26', 0, 12 * S), width=6 * S)
    line(c, [(486, 660), (470, 610), (500, 606)], 9)
    c.shape(kd([(340, 680), (356, 590), (400, 568), (440, 596), (478, 618), (468, 640), (422, 628), (410, 680)]), '#3f86c4',
            shade=('#2c6498', 12 * S, 0), width=6 * S)
    c.shape(kd([(372, 670), (440, 674), (462, 738), (438, 744), (420, 702), (370, 702)]), '#2f4266', width=5 * S)
    c.shape(ell(414, 540, 42, 40), '#f3c49f', width=5 * S)
    c.shape(kd([(368, 540), (372, 506), (412, 488), (452, 506), (462, 532), (420, 528), (392, 546)]), '#e3b04b', width=5 * S)
    c.fill(ell(438, 542, 4.5, 6), '#2b1a14', slop=0)


# ---------------------------------------------------------------- over the shoulder: the phone
def phone_big(c):
    """his left forearm and palm behind, the phone with its blank white screen (the app is written on in the shot)"""
    rng(c, 740)
    c.shape(kd([(520, 812), (640, 790), (760, 850), (930, 960), (1010, 1100), (780, 1100), (660, 1000), (540, 920)]), '#f3c49f',
            shade=('#dea47f', 20 * S, 0), width=8 * S)
    c.shape(rect(556, 70, 1044, 946, 56), '#2b2d36', shade=('#1a1b21', 16 * S, 12 * S), width=9 * S)
    c.fill(rect(580, 112, 1020, 904, 20), '#fbfaf6', slop=0)
    c.shape(rect(748, 82, 852, 100, 9), '#15161b', width=2 * S)


def thumb(c):
    """the thumb on the left edge, the fingertips round the right one"""
    rng(c, 741)
    c.shape(kd([(486, 900), (500, 800), (532, 726), (566, 690), (590, 704), (586, 744), (566, 800), (566, 870), (548, 940)], 20),
            '#f3c49f', shade=('#dea47f', 10 * S, 6 * S), width=7 * S)
    line(c, [(554, 718), (572, 710), (580, 724)], 4, smooth=True)
    for y in (700, 776, 852):
        c.shape(rect(1024, y, 1078, y + 62, 30), '#f3c49f', shade=('#dea47f', 8 * S, 6 * S), width=6 * S)


def finger(c):
    """his right hand, the index out, coming in from the right edge; its tip rests about (925, 600)"""
    rng(c, 742)
    ax = np.array([-1.0, -0.16]); ax = ax / np.linalg.norm(ax)
    h = 2500.0
    W = np.array([0.0, 0.0])
    tip = np.array([925.0, 600.0])
    base = tip - ax * 0.098 * h
    F = fig(c, base[0], base[1], h, 8.5, 5.0)
    F.begin()
    m, lines, fingers = P.hand(F, W, ax, 'point', -1)
    end = np.array([(2040 - base[0]) / h, (820 - base[1]) / h])
    mid = W - ax * 0.10 + np.array([0.01, 0.01])
    m |= F.m_tube([W + ax * 0.006, W - ax * 0.03, mid, end], [0.0175, 0.0190, 0.027, 0.036])
    F.paint(m, '#f3c49f', shade='#dea47f', off=(0.004, 0.003), soft=0.003)
    for fm in fingers:
        F.paint(fm, '#f3c49f', shade='#dea47f', off=(0.002, 0.001), soft=0.002, width=F.lw * 0.8)
    for ln in lines:
        F.ink(ln, w=F.iw * 0.8, taper=(2, 2))
    F.finish()


BGS = {'street': street}
LAYERS = {'sign': sign, 'leaves': leaves, 'table': table, 'moto': moto, 'phone_big': phone_big, 'thumb': thumb, 'finger': finger}
