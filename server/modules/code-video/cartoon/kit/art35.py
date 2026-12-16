"""Scenes 3-5's drawings (cartoon style): the host sitting on a stool / sleeves rolled / winking, and the things of the
illustration shots as layers. Importing this adds them to layers1's own tables."""
import os, json, hashlib
import numpy as np, cv2
import layers1 as L
from layers1 import Cartoon, P, figures, S, k, kd, rect, ell, rng, line

_me = open(os.path.abspath(__file__), 'rb').read()
L._src = L._src + _me
DEPTH = 0.17                                   # how far a seated figure's upper body sits lower (units)

# ------------------------------------------------------------------ the host: seated, sleeves rolled, a wink
JEANS, JEANS_SH = '#2f4266', '#1f2d49'
WOOD, WOOD_SH = '#b9793f', '#8f5a29'


def sit_lower(F, who, legs):
    C = who['colours']
    for x0, x1 in ((-0.082, -0.096), (0.082, 0.096), (0.012, 0.014)):            # the stool's legs
        F.paint(F.m_tube([(x0, -0.40), (x1, -0.172)], [0.0095, 0.0085]), WOOD_SH, width=F.lw * 0.7)
    F.paint(F.m_tube([(-0.090, -0.27), (0.090, -0.27)], [0.0055, 0.0055]), WOOD_SH, width=F.lw * 0.6)
    F.paint(F.m_ell(0.0, -0.405, 0.125, 0.030), WOOD, shade=WOOD_SH, off=(0.0, -0.012))
    for s in (-1, 1):                                                            # shins, then thighs coming at us
        F.paint(F.m_tube([(s * 0.086, -0.402), (s * 0.094, -0.222)], [0.036, 0.030]), C['trousers'], shade=C['trousers_sh'],
                off=(0.014, 0.0), soft=0.008)
    for s in (-1, 1):                                                            # sneakers flat on the floor
        F.paint(F.m_ell(s * 0.102, -0.196, 0.040, 0.027), C['shoe'], shade=C['shoe_sh'], off=(0.006, -0.006))
        F.ink([(s * 0.066, -0.186), (s * 0.102, -0.180), (s * 0.140, -0.188)], w=F.iw * 0.8, taper=(1, 1))
    for s in (-1, 1):
        F.paint(F.m_tube([(s * 0.050, -0.462), (s * 0.086, -0.408)], [0.050, 0.046]), C['trousers'], shade=C['trousers_sh'],
                off=(0.010, -0.010), soft=0.008)


def roll_sleeve(F, who, k_, s, cap):
    """the hoodie's sleeve pushed up to the elbow: the upper arm only, a thick roll at its end"""
    C = who['colours']
    S0, E, W = k_['S0'], k_['E'], k_['W']
    u = P.unit(E - S0)
    F.paint(F.m_tube([S0, S0 + (E - S0) * 0.5, E], [0.0330, 0.0315, 0.0290]), C['top'], shade=C['top_sh'], off=(0.016, 0.004),
            soft=0.007, hide=cap)
    F.paint(F.m_tube([E - u * 0.014, E + u * 0.010], [0.0305, 0.0295]), C['top_sh'], shade=C['top_sh'], width=F.lw * 0.8)
    if s == 1:
        fd = P.unit(W - E); n = np.array([-fd[1], fd[0]]); m0 = W - fd * 0.012
        F.paint(F.m_poly([m0 + n * 0.018 - fd * 0.0055, m0 + n * 0.018 + fd * 0.0055, m0 - n * 0.018 + fd * 0.0055,
                          m0 - n * 0.018 - fd * 0.0055], smooth=False), '#7a4a2c', width=F.iw * 0.9)
        F.paint(F.m_ell(m0[0], m0[1], 0.0075, 0.0075), '#f1ede2', width=F.iw)


P.COSTUMES['hoodie_sit'] = dict(lower=sit_lower, upper=figures.hoodie_upper, sleeve=figures.hoodie_sleeve)
P.COSTUMES['hoodie_roll'] = dict(lower=P.office_lower, upper=figures.hoodie_upper, sleeve=roll_sleeve)

_eyes = P.eyes


def eyes(F, who, kind, look):
    if kind != 'wink':
        return _eyes(F, who, kind, look)
    ex, ey = -P.EYE_X, P.EYE_Y + 0.002                                   # the open one, as the painter draws it
    top = ey - 0.0112 * 0.55
    ball = F.m_ell(ex + look[0] * 0.0045, ey, 0.0080, 0.0112, -0.08) & F.m_poly(
        [(ex - 0.03, top), (ex + 0.03, top + 0.0015), (ex + 0.03, ey + 0.03), (ex - 0.03, ey + 0.03)], smooth=False)
    F.paint(ball, P.INK_DARK, outline=False)
    F.ink([(ex + 0.0115, top + 0.0035), (ex + 0.004, top - 0.0004), (ex - 0.006, top - 0.0004), (ex - 0.0125, top + 0.003)],
          w=F.iw * 1.15, taper=(2, 3))
    x = P.EYE_X                                                          # the shut one, curved up
    F.ink([(x - 0.014, ey + 0.004), (x - 0.007, ey - 0.006), (x + 0.007, ey - 0.006), (x + 0.014, ey + 0.004)], w=F.iw * 1.35,
          taper=(2, 2))
    F.c.rng = np.random.default_rng(301)


P.eyes = eyes

HOST = dict(figures.HOST, colours=dict(figures.HOST['colours'], shirt=figures.HOST['colours']['top'],
                                       shirt_sh=figures.HOST['colours']['top_sh']))


def pose_path(p):
    return os.path.join(L.DIR, 'p35-' + hashlib.md5(L._src + json.dumps(p, sort_keys=True).encode()).hexdigest()[:16] + '.png')


def draw_pose(p):
    """one drawing of the host on a canvas of its own, at the scale p['s'] the shot works at"""
    cv2.setNumThreads(2)
    out = pose_path(p)
    if os.path.exists(out):
        return out
    s = p['s']
    c = Cartoon(int(p['cw'] * s), int(p['ch'] * s), seed=12)
    c.fill(Cartoon.rrect_pts(-30, -30, p['cw'] * s + 30, p['ch'] * s + 30, 1), '#f3e0ad', slop=0)
    c.rng = np.random.default_rng(100)

    def arm(a):
        return dict(like='hang2', E=a[0], W=a[1], ax=a[2], hand=a[3])
    act = dict(eye=p['eye'], mouth=p['mouth'], look=(p['lx'], p['ly']), brow=(p['br'], p['bl']), tilt=p['tilt'], nod=p['nod'],
               slump=p['slump'], lean=p['lean'], head=(p['hx'], p['hy']), stance='even', r=arm(p['r']), l=arm(p['l']))
    if p.get('back'):
        act['back'] = True
    sil = P.draw(c, p['fx'] * s, p['fy'] * s, p['h'] * s, dict(HOST, costume=p['costume']), act)
    tmp = out + '.tmp.png'
    c.save(tmp)
    im = cv2.imread(tmp, cv2.IMREAD_COLOR)
    os.remove(tmp)
    a = cv2.GaussianBlur(sil.astype(np.uint8) * 255, (0, 0), 0.8).astype(np.float32) / 255
    cv2.imwrite(out, np.dstack([im * a[..., None], a * 255]).astype(np.uint8), [cv2.IMWRITE_PNG_COMPRESSION, 1])
    return out


# ------------------------------------------------------------------ the mysterious system and the earth
def bg_dark(c):
    rng(c, 50)
    c.fill(rect(-20, -20, 1940, 1100, 0), '#34305e', slop=0)
    c.crayon(c.mask(rect(-20, -20, 1940, 1100, 0)), '#4a4584', pressure=0.55, angle=28)
    r = np.random.default_rng(51)
    for _ in range(46):
        x, y, q = r.uniform(30, 1890), r.uniform(30, 1050), r.uniform(2.5, 6)
        c.fill(ell(x, y, q, q), '#d9d6ff', slop=0)


def server(c):
    rng(c, 52)
    c.shade(ell(420, 950, 280, 34), '#1f1c3e', None)
    c.shape(rect(210, 150, 630, 940, 36), '#9aa2ae', shade=('#6f7886', 36 * S, 0), width=9 * S)
    c.shape(rect(246, 190, 594, 330, 16), '#59606e', width=5 * S)
    for i in range(6):
        y = 372 + i * 90
        c.shape(rect(252, y, 588, y + 66, 12), '#c3c9d2', shade=('#9aa2ae', 0, 8 * S), width=4 * S)
        for x in (290, 334, 378):
            c.shape(ell(x, y + 33, 13, 13), '#6b2b30', width=3 * S)
        for x in (440, 476, 512, 548):
            line(c, [(x, y + 20), (x, y + 46)], 5)
    for x in (260, 540):
        c.shape(rect(x, 938, x + 40, 976, 8), '#59606e', width=5 * S)
    line(c, [(330, 150), (300, 70)], 7)
    c.shape(ell(300, 66, 16, 16), '#e23a30', width=4 * S)


def _globe(c, cx, cy, r, seed):
    rng(c, seed)
    c.shape(ell(cx, cy, r, r), '#4f8fb0', shade=('#3a6f8e', r * 0.14 * S, r * 0.10 * S), width=8 * S)
    lands = [[(-0.62, -0.34), (-0.36, -0.62), (-0.08, -0.55), (-0.14, -0.30), (-0.34, -0.22), (-0.30, -0.02), (-0.52, -0.08)],
             [(-0.30, 0.10), (-0.08, 0.14), (-0.02, 0.36), (-0.18, 0.66), (-0.28, 0.42)],
             [(0.10, -0.52), (0.42, -0.60), (0.70, -0.34), (0.62, -0.10), (0.34, -0.16), (0.20, -0.30)],
             [(0.12, -0.04), (0.42, 0.00), (0.50, 0.24), (0.30, 0.52), (0.18, 0.28)],
             [(0.56, 0.36), (0.74, 0.30), (0.72, 0.48), (0.58, 0.50)]]
    for pts in lands:
        c.shape(kd([(cx + u * r, cy + v * r) for u, v in pts], 10), '#7ba05b', width=4.5 * S)
    for f in (0.42, 0.78):
        line(c, [(p[0] / S, p[1] / S) for p in ell(cx, cy, r * f, r * 0.985)], 2.0)
    for v in (-0.45, 0.0, 0.45):
        w = np.sqrt(1 - v * v)
        line(c, [(cx - r * w, cy + v * r), (cx, cy + v * r + r * 0.08), (cx + r * w, cy + v * r)], 2.0, smooth=True)


def globe(c):
    _globe(c, 1400, 540, 290, 53)


def globe_big(c):
    _globe(c, 960, 560, 455, 54)


def lock_open(c):
    rng(c, 55)
    line(c, [(930, 540), (928, 480), (960, 450), (994, 468), (1004, 500)], 30, smooth=True)
    line(c, [(930, 540), (928, 480), (960, 450), (994, 468), (1004, 500)], 15, smooth=True)
    c.shape(rect(890, 532, 1030, 646, 22), '#e2483c', shade=('#b3251e', 12 * S, 8 * S), width=8 * S)
    c.shape(ell(960, 578, 17, 17), '#2a1a1c', width=2 * S)
    c.shape(kd([(952, 586), (968, 586), (974, 618), (946, 618)], 6), '#2a1a1c', width=2 * S)


# ------------------------------------------------------------------ the desk shots
def bg_desk(c):
    rng(c, 60)
    c.fill(rect(-20, -20, 1940, 1100, 0), '#c08348', slop=0)
    c.crayon(c.mask(rect(-20, -20, 1940, 1100, 0)), '#a96f38', pressure=0.45, angle=4)
    r = np.random.default_rng(61)
    for y in range(20, 1080, 60):
        line(c, [(x, y + r.uniform(-12, 12)) for x in np.linspace(-20, 1940, 9)], 2.4, smooth=True, taper=(2, 2))
    for y in (250, 660, 930):
        line(c, [(-20, y), (1940, y - 8)], 5)


def laptop(c):
    rng(c, 62)
    c.shade(ell(930, 900, 640, 60), '#a06a35', None)
    c.shape(rect(440, 90, 1420, 690, 30), '#4a4e58', shade=('#363a44', 14 * S, 10 * S), width=9 * S)
    c.fill(rect(480, 128, 1380, 650, 8), '#dbeaf2', slop=0)
    c.shape(kd([(440, 690), (1420, 690), (1540, 880), (320, 880)]), '#a9afba', shade=('#858c99', 0, 12 * S), width=9 * S)
    for row, y in enumerate((716, 750, 784)):
        for i in range(14):
            x = 480 + i * 66 - row * 9
            c.shape(rect(x, y, x + 52, y + 24, 5), '#e5e8ee', width=2.5 * S)
    c.shape(rect(820, 826, 1040, 866, 8), '#c3c8d2', width=3 * S)
    c.shape(rect(1590, 770, 1680, 900, 40), '#e5e8ee', shade=('#b7bdc8', 10 * S, 8 * S), width=6 * S)
    line(c, [(1635, 778), (1635, 820)], 4)


def scope(c):
    rng(c, 63)
    c.shade(ell(1000, 850, 190, 40), '#a06a35', None)
    c.shape(rect(870, 780, 1130, 850, 30), '#3f7fbf', shade=('#2c5f94', 12 * S, 10 * S), width=8 * S)
    c.shape(kd([(1066, 792), (1112, 780), (1110, 520), (1040, 420), (996, 450), (1062, 560)]), '#e3b04b',
            shade=('#c18f2e', 10 * S, 6 * S), width=8 * S)
    c.shape(rect(900, 650, 1040, 684, 10), '#59606e', width=6 * S)
    c.shape(kd([(946, 452), (1012, 390), (1076, 448), (1012, 612), (956, 586)]), '#e9e4d8', shade=('#c9c2b2', 10 * S, 0), width=8 * S)
    c.shape(kd([(994, 410), (940, 320), (992, 292), (1048, 392)]), '#3f7fbf', width=7 * S)
    c.shape(ell(1090, 628, 34, 34), '#c9453a', width=6 * S)


def coat(c):
    rng(c, 64)
    c.shade(ell(1430, 800, 270, 70), '#a06a35', None)
    body = [(1230, 500), (1330, 440), (1420, 500), (1510, 436), (1630, 505), (1660, 780), (1560, 815), (1240, 805), (1200, 700)]
    c.shape(kd(body), '#f6f7fa', shade=('#d3d8e2', 18 * S, 12 * S), width=8 * S)
    for pts in ([(1330, 440), (1420, 640), (1352, 600), (1296, 488)], [(1510, 436), (1420, 640), (1494, 596), (1552, 486)]):
        c.shape(kd(pts), '#ffffff', shade=('#d3d8e2', 8 * S, 6 * S), width=6 * S)
    line(c, [(1420, 640), (1426, 806)], 4)
    for y in (680, 730, 780):
        c.shape(ell(1448, y, 10, 10), '#c3c9d2', width=3 * S)
    line(c, [(1500, 690), (1600, 684), (1598, 750), (1506, 754)], 4)


def hand_grey(c):
    """the host's left hand and hoodie sleeve, coming in from the left edge"""
    rng(c, 65)
    F = L.fig(c, 640, 640, 3400, 9, 5.5)
    F.begin()
    ax = np.array([1.0, 0.04])
    m, lines, fingers = P.hand(F, np.array([0.0, 0.0]), ax, 'flat', -1)
    m |= F.m_tube([(-0.030, -0.002), (0.004, 0.0)], [0.0215, 0.0205])
    F.paint(m, L.SKIN, shade=L.SKIN_SH, off=(0.004, 0.002), soft=0.003)
    for fm in fingers:
        F.paint(fm, L.SKIN, shade=L.SKIN_SH, off=(0.002, 0.001), soft=0.002, width=F.lw * 0.8)
    for ln in lines:
        F.ink(ln, w=F.iw * 0.8, taper=(2, 2))
    F.paint(F.m_tube([(-0.240, -0.010), (-0.028, -0.002)], [0.046, 0.027]), '#8e929b', shade='#6d717b', off=(0.001, 0.006),
            soft=0.003)
    F.paint(F.m_tube([(-0.036, -0.0025), (-0.022, -0.0018)], [0.0285, 0.0272]), '#6d717b', width=F.lw * 0.8)
    F.paint(F.m_poly([(-0.011, -0.024), (-0.004, -0.024), (-0.004, 0.022), (-0.011, 0.022)], smooth=False), '#7a4a2c', width=F.iw)
    F.paint(F.m_ell(-0.0075, -0.001, 0.008, 0.008), '#f1ede2', width=F.iw)
    F.finish()


def envelope(c):
    rng(c, 66)
    c.shade(rect(470, 290, 1490, 900, 30), '#8c5a2c', None)
    c.shape(rect(440, 250, 1460, 860, 18), '#fbfaf5', shade=('#e3ded0', 14 * S, 14 * S), width=8 * S)
    line(c, [(448, 258), (950, 520), (1452, 258)], 5)
    c.shape(rect(1270, 292, 1420, 462, 4), '#f3ead2', width=5 * S)
    c.shape(rect(1290, 312, 1400, 442, 2), '#4f8fb0', width=3 * S)
    c.shape(ell(1345, 366, 30, 30), '#e3b04b', width=3 * S)
    c.shape(kd([(1292, 440), (1330, 394), (1356, 420), (1376, 402), (1398, 440)]), '#7ba05b', width=3 * S)
    for i in range(4):
        line(c, [(1188 + 14 * i, 320 + 20 * i), (1268 + 14 * i, 302 + 20 * i)], 3, smooth=True)


def stamp(c):
    rng(c, 67)
    c.shape(rect(850, 600, 1070, 650, 12), '#9e332b', width=8 * S)
    c.shape(rect(866, 520, 1054, 606, 20), '#b9793f', shade=('#8f5a29', 14 * S, 0), width=8 * S)
    c.shape(rect(928, 380, 992, 530, 18), '#b9793f', shade=('#8f5a29', 14 * S, 0), width=8 * S)
    c.shape(ell(960, 368, 80, 62), '#c9453a', shade=('#9e332b', 16 * S, 10 * S), width=8 * S)


L.BGS.update({'bg_dark': bg_dark, 'bg_desk': bg_desk})
L.LAYERS.update({'server': server, 'globe': globe, 'globe_big': globe_big, 'lock_open': lock_open, 'laptop': laptop,
                 'scope': scope, 'coat': coat, 'hand_grey': hand_grey, 'envelope': envelope, 'stamp': stamp})
MINE = ['bg_dark', 'bg_desk', 'server', 'globe', 'globe_big', 'lock_open', 'laptop', 'scope', 'coat', 'hand_grey', 'envelope', 'stamp']
