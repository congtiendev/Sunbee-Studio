"""Scene 18's drawings: the close-up of the cork board, the photo cards and the hand that pins them, the four people
(me, the boss, the neighbour with a broom, the high-school friend) and the sunset of their action-film poster."""
import numpy as np, cv2
from kit import k, kd, rect, ell, rng, line, S, P, Cartoon, HOST
import layers1 as L
import study_art as study

SKIN, SKIN_SH = HOST['skin'], HOST['skin_sh']
NAVY, NAVY_SH = '#27355c', '#1a2440'
SILVER = '#c3cad4'


# ================================================================================================ wind in the hair
def locks(F, who, root=(0.034, -0.944), size=1.0):
    """a few tufts blown to the viewer's right; who['gust'] 0..2 is how they flap (absent = no wind, as in the photos)"""
    g = who.get('gust')
    if g is None:
        return
    wave = (-0.010, 0.0, 0.011)[g]
    x, y = root
    for dx, dy, ln, w in ((-0.016, -0.004, 0.070, 0.011), (0.006, 0.010, 0.078, 0.010), (0.018, 0.034, 0.058, 0.009)):
        a = (x + dx, y + dy)
        ln *= size
        tip = (a[0] + ln, a[1] - 0.012 + wave + dy * 0.2)
        mid = (a[0] + ln * 0.55, a[1] - w - 0.008 - wave * 0.6)
        under = (a[0] + ln * 0.5, a[1] + w * 0.5 - wave * 0.4)
        F.paint(F.m_poly([(a[0] - 0.012, a[1] + 0.002), mid, tip, under, (a[0] - 0.004, a[1] + w + 0.004)]), who['hair_c'],
                shade=who['hair_sh'], off=(0.004, 0.003), soft=0.002, width=F.lw * 0.7)


def boss_top(F, who):
    """thin silver glasses (over the eyes), grey at the temples"""
    for s in (-1, 1):
        F.c.fill(F.m_tube([(s * 0.067, -0.868), (s * 0.069, -0.842)], [0.0042, 0.0030]).astype(np.float32), '#b9b6bd', slop=0,
                 wander=0, knock=False, kind='fx')
    cy = P.EYE_Y + 0.001
    for s in (-1, 1):
        cx = s * P.EYE_X
        lens = F.m_ell(cx, cy, 0.0215, 0.0165)
        ring = F.m_ell(cx, cy, 0.0250, 0.0200).astype(bool) & ~lens.astype(bool)
        F.outline_of(ring, F.iw * 0.7)
        F.c.fill(ring.astype(np.float32), SILVER, slop=0, wander=0, drift=0, knock=False, kind='fx')
        F.ink([(s * 0.056, cy - 0.006), (s * 0.071, cy - 0.006)], w=F.iw * 1.1, taper=(1, 1))
    F.ink([(-0.009, cy - 0.007), (0.0, cy - 0.011), (0.009, cy - 0.007)], w=F.iw * 1.3, taper=(1, 1))
    locks(F, who, (0.030, -0.946), 0.8)


def spiky_front(F, who, nod):
    cap = F.m_poly([(-0.074, -0.844), (-0.078, -0.898), (-0.070, -0.930), (-0.048, -0.928), (-0.046, -0.958), (-0.020, -0.944),
                    (-0.006, -0.968), (0.014, -0.946), (0.040, -0.960), (0.046, -0.932), (0.070, -0.932), (0.078, -0.896),
                    (0.074, -0.844), (0.062, -0.878), (0.050, -0.898), (0.030, -0.888), (0.016, -0.902), (-0.004, -0.888),
                    (-0.024, -0.900), (-0.044, -0.886), (-0.062, -0.878)], smooth=False)
    F.paint(cap, who['hair_c'], shade=who['hair_sh'], off=(0.008, 0.004), soft=0.004)


P.HAIRS['s18_me'] = dict(P.HAIRS['slick'], top=locks)
P.HAIRS['s18_boss'] = dict(back=P.hair_side_part_back, front=P.hair_slick_front, top=boss_top, ears=True)
P.HAIRS['s18_nb'] = dict(back=lambda F, who: None, front=spiky_front, top=lambda F, who: locks(F, who, (0.030, -0.940), 0.6), ears=True)
P.HAIRS['s18_fr'] = dict(P.HAIRS['side_part'], top=lambda F, who: locks(F, who, (0.040, -0.938), 0.85))


# ================================================================================================ costumes
def neck(F, who):
    F.paint(F.m_poly([(-0.023, -0.800), (0.023, -0.800), (0.025, -0.742), (0.0, -0.732), (-0.025, -0.742)]), who['skin'],
            shade=who['skin_sh'], off=(0.012, 0.004))


def boss_upper(F, who, arms):
    """white shirt, dark red tie flapping in the wind, a navy jacket open in a V"""
    C = who['colours']
    neck(F, who)
    body = [(-0.030, -0.756), (-0.070, -0.748), (-0.094, -0.738), (-0.108, -0.714), (-0.111, -0.690), (-0.102, -0.600), (-0.096, -0.512),
            (-0.095, -0.455), (0.095, -0.455), (0.096, -0.512), (0.102, -0.600), (0.111, -0.690), (0.108, -0.714), (0.094, -0.738),
            (0.070, -0.748), (0.030, -0.756)]
    shirt = F.paint(F.m_poly([(-0.038, -0.760), (0.038, -0.760), (0.036, -0.580), (-0.036, -0.580)], smooth=False), C['shirt'],
                    shade=C['shirt_sh'], off=(0.006, 0.0), soft=0.004)
    jacket = F.m_poly(body).astype(bool) & ~F.m_poly([(-0.038, -0.772), (0.038, -0.772), (0.0, -0.586)], smooth=False).astype(bool)
    jacket = F.paint(jacket.astype(np.uint8), C['jacket'], shade=C['jacket_sh'], off=(0.035, 0.0), soft=0.01)
    for s in (-1, 1):
        lap = F.m_poly([(s * 0.034, -0.758), (s * 0.062, -0.744), (s * 0.063, -0.710), (s * 0.052, -0.698), (s * 0.056, -0.688),
                        (s * 0.006, -0.588), (s * 0.003, -0.600)], smooth=False)
        F.paint(lap, C['lapel'], shade=C['jacket_sh'], off=(0.008, 0.0), soft=0.003, width=F.lw * 0.75)
    for by in (-0.560, -0.515):
        F.paint(F.m_ell(0.006, by, 0.0048, 0.0048), '#9aa0ad', width=F.iw * 0.7)
    F.ink([(0.003, -0.586), (0.003, -0.458)], w=F.iw * 0.8, taper=(1, 1))
    for s in (-1, 1):
        F.ink([(s * 0.060, -0.520), (s * 0.084, -0.522)], w=F.iw * 0.7, taper=(1, 1))
    fl = {None: 0.0, 0: 0.026, 1: 0.044, 2: 0.062}[who.get('gust')]                        # the tie's end in the wind
    lift = 0.0 if who.get('gust') is None else 0.030 + fl * 0.45
    tie = F.m_poly([(-0.007, -0.737), (0.008, -0.737), (0.012 + fl * 0.35, -0.680 - lift * 0.15),
                    (0.020 + fl, -0.610 - lift), (0.008 + fl * 0.95, -0.588 - lift), (-0.006 + fl * 0.7, -0.602 - lift * 0.7),
                    (-0.008 + fl * 0.25, -0.672 - lift * 0.1)])
    F.paint(tie, '#8f1d2b', shade='#66101c', off=(0.006, 0.0), soft=0.003, width=F.lw * 0.8)
    for s in (-1, 1):
        F.paint(F.m_poly([(s * 0.028, -0.764), (s * 0.006, -0.740), (s * 0.002, -0.752), (s * 0.010, -0.766)]), C['shirt'],
                shade=C['shirt_sh'], off=(0.003, 0.0), soft=0.002, width=F.lw * 0.8)
    F.paint(F.m_poly([(-0.008, -0.744), (0.008, -0.744), (0.010, -0.730), (-0.010, -0.730)], smooth=False), '#a82637',
            width=F.iw * 0.9)
    return jacket | shirt


P.COSTUMES['s18_boss'] = dict(lower=P.office_lower, upper=boss_upper, sleeve=P.suit_sleeve)


def nb_lower(F, who, legs):
    """bare shins, sandals, striped shorts"""
    C = who['colours']
    for s in (-1, 1):
        g = legs[s]
        knee, ank = g['knee'], g['ankle']
        F.paint(F.m_tube([(s * 0.050, -0.29), knee, ank], [0.031, 0.027, 0.018]), who['skin'], shade=who['skin_sh'],
                off=(0.012, 0.0), soft=0.006)
        F.paint(F.m_ell(ank[0] + s * 0.008, -0.022, 0.044, 0.022), '#3f86c4', shade='#2c6498', off=(0.008, -0.004))
        F.paint(F.m_ell(ank[0] + s * 0.006, -0.040, 0.028, 0.019), who['skin'], shade=who['skin_sh'], off=(0.006, 0.0))
        F.ink([(ank[0] - 0.022, -0.042), (ank[0] + s * 0.008, -0.028), (ank[0] + 0.030, -0.040)], w=F.iw * 2.2, taper=(1, 1))
    m = F.m_poly([(-0.092, -0.495), (0.092, -0.495), (0.094, -0.43), (0.0, -0.41), (-0.094, -0.43)], smooth=False)
    for s in (-1, 1):
        g = legs[s]
        m |= F.m_tube([g['hip'], (s * 0.052, -0.268)], [0.046, 0.042])
    F.paint(m, C['trousers'], shade=C['trousers_sh'], off=(0.02, 0.0), soft=0.008)
    F.ink([(0.0, -0.45), (0.0, -0.39), (0.0, -0.345)], w=F.iw * 0.9, taper=(1, 3))


def nb_upper(F, who, arms):
    """a white tank top, bare shoulders"""
    C = who['colours']; SK_, SKS = who['skin'], who['skin_sh']
    neck(F, who)
    torso = F.m_poly([(-0.030, -0.756), (-0.072, -0.746), (-0.100, -0.734), (-0.112, -0.708), (-0.108, -0.660), (-0.096, -0.560),
                      (-0.094, -0.482), (0.094, -0.482), (0.096, -0.560), (0.108, -0.660), (0.112, -0.708), (0.100, -0.734),
                      (0.072, -0.746), (0.030, -0.756), (0.0, -0.736)])
    torso = F.paint(torso, SK_, shade=SKS, off=(0.020, 0.0), soft=0.008)
    vest = F.m_poly([(-0.072, -0.750), (-0.042, -0.754), (-0.036, -0.706), (-0.018, -0.682), (0.0, -0.676), (0.018, -0.682),
                     (0.036, -0.706), (0.042, -0.754), (0.072, -0.750), (0.074, -0.700), (0.088, -0.668), (0.099, -0.650),
                     (0.096, -0.560), (0.096, -0.480), (-0.096, -0.480), (-0.096, -0.560), (-0.099, -0.650), (-0.088, -0.668),
                     (-0.074, -0.700)], smooth=False)
    F.paint(vest, C['shirt'], shade=C['shirt_sh'], off=(0.034, 0.0), soft=0.012)
    for x in (-0.058, -0.030, 0.030, 0.058):
        F.ink([(x, -0.645), (x * 1.02, -0.510)], w=F.iw * 0.35, taper=(6, 6))
    F.paint(F.m_poly([(-0.096, -0.500), (0.096, -0.500), (0.095, -0.478), (-0.095, -0.478)], smooth=False), C['trousers_sh'],
            width=F.lw * 0.8)
    return torso


P.COSTUMES['s18_nb'] = dict(lower=nb_lower, upper=nb_upper, sleeve=None)


def fr_upper(F, who, arms):
    """the school shirt: white, short sleeves, a collar, a little badge on the pocket"""
    C = who['colours']; SK_, SKS = who['skin'], who['skin_sh']
    F.paint(F.m_poly([(-0.034, -0.756), (-0.027, -0.776), (0.027, -0.776), (0.034, -0.756)]), C['shirt_sh'], width=F.lw * 0.8)
    neck(F, who)
    torso = F.m_poly([(-0.030, -0.754), (-0.070, -0.746), (-0.094, -0.736), (-0.108, -0.712), (-0.110, -0.690), (-0.100, -0.600),
                      (-0.092, -0.512), (-0.090, -0.490), (0.090, -0.490), (0.092, -0.512), (0.100, -0.600), (0.110, -0.690),
                      (0.108, -0.712), (0.094, -0.736), (0.070, -0.746), (0.030, -0.754)])
    torso = F.paint(torso, C['shirt'], shade=C['shirt_sh'], off=(0.035, 0.0), soft=0.01)
    F.paint(F.m_poly([(-0.020, -0.752), (0.020, -0.752), (0.0, -0.716)], smooth=False), SK_, shade=SKS, off=(0.006, 0.0),
            outline=False)
    for s in (-1, 1):
        F.paint(F.m_poly([(s * 0.030, -0.764), (s * 0.004, -0.718), (s * 0.040, -0.714), (s * 0.052, -0.744)], smooth=False),
                C['shirt'], shade=C['shirt_sh'], off=(0.004, 0.0), soft=0.002, width=F.lw * 0.85)
    F.ink([(0.0, -0.716), (0.0, -0.495)], w=F.iw * 0.8, taper=(1, 1))
    for by in (-0.690, -0.632, -0.575, -0.525):
        F.paint(F.m_ell(0.006, by, 0.0036, 0.0036), '#c9ced8', width=F.iw * 0.7)
    F.ink([(0.036, -0.680), (0.080, -0.680), (0.079, -0.636), (0.038, -0.636), (0.036, -0.680)], w=F.iw * 0.8, taper=(1, 1))
    F.paint(F.m_poly([(0.046, -0.670), (0.072, -0.670), (0.072, -0.652), (0.059, -0.642), (0.046, -0.652)], smooth=False),
            '#3f86c4', shade='#2c6498', off=(0.003, 0.002), soft=0.001, width=F.iw * 0.8)
    F.paint(F.m_poly([(-0.091, -0.505), (0.091, -0.505), (0.091, -0.487), (-0.091, -0.487)], smooth=False), '#20232e',
            width=F.lw * 0.9)
    return torso


def fr_sleeve(F, who, k_, s, cap):
    C = who['colours']
    S0, E = k_['S0'], k_['E']
    end = S0 + (E - S0) * 0.62
    F.paint(F.m_tube([S0, S0 + (E - S0) * 0.35, end], [0.0300, 0.0295, 0.0265]), C['shirt'], shade=C['shirt_sh'],
            off=(0.014, 0.004), soft=0.006, hide=cap)


P.COSTUMES['s18_fr'] = dict(lower=P.office_lower, upper=fr_upper, sleeve=fr_sleeve)


# ================================================================================================ the broom
STRAW, STRAW_SH, POLE, POLE_SH = '#e2bc62', '#b98f3c', '#b9793f', '#8f5a29'


def fan_head(F, cx, y0, y1, w, flap=0.0):
    """a straw broom's head from the binding at y0 to the loose ends at y1"""
    d = 1 if y1 > y0 else -1
    pts = [(cx - 0.014, y0), (cx + 0.014, y0), (cx + w * 0.75 + flap, y0 + (y1 - y0) * 0.6), (cx + w + flap, y1),
           (cx + w * 0.5 + flap, y1 - d * 0.012), (cx + flap, y1 + d * 0.004), (cx - w * 0.5 + flap, y1 - d * 0.012),
           (cx - w + flap, y1), (cx - w * 0.75, y0 + (y1 - y0) * 0.6)]
    F.paint(F.m_poly(pts, smooth=False), STRAW, shade=STRAW_SH, off=(0.008, 0.0), soft=0.004, width=F.lw * 0.85)
    for u in (-0.62, -0.25, 0.12, 0.5):
        F.ink([(cx + u * 0.012, y0 + d * 0.010), (cx + u * w * 0.95 + flap, y1 - d * 0.010)], w=F.iw * 0.6, taper=(2, 4))
    F.paint(F.m_tube([(cx - 0.018, y0 + d * 0.008), (cx + 0.018, y0 + d * 0.008)], [0.008, 0.008]), '#c9453a', width=F.iw * 0.9)


def pole(F, x, y0, y1):
    ys = np.linspace(y0, y1, 9)                  # short pieces: a long one would come out as beads
    F.paint(F.m_tube([(x, y) for y in ys], [0.0095] * 9), POLE, shade=POLE_SH, off=(0.005, 0.0), width=F.lw * 0.8)


def broom_floor(F, W, ax):
    """held upright, the head on the floor"""
    x = W[0] + P.unit(ax)[0] * 0.022
    pole(F, x, W[1] - 0.230, -0.120)
    fan_head(F, x, -0.128, -0.004, 0.058)
    return []


def broom_up(F, W, ax):
    """the photo: shouldered beside his head, straw on top"""
    x = W[0]
    pole(F, x, W[1] + 0.100, -0.885)
    fan_head(F, x, -0.878, -0.962, 0.040)
    return []


P.HELD['s18_broom'] = broom_floor
P.HELD['s18_broom_up'] = broom_up


# ================================================================================================ the four
ME = dict(HOST, hair='s18_me')
BOSS = dict(build='man', skin='#f2c6a4', skin_sh='#dca883', hair='s18_boss', hair_c='#2e2a33', hair_sh='#17141b',
            hair_hi='#5d5763', glasses=False, blush=0.22, brow='thick', costume='s18_boss',
            colours=dict(jacket=NAVY, jacket_sh=NAVY_SH, lapel='#31426e', shirt='#f7f6f1', shirt_sh='#d3d6dd', trousers=NAVY,
                         trousers_sh=NAVY_SH, shoe='#2b2228', shoe_sh='#171115'))
NB = dict(build='man', skin='#e8b08a', skin_sh='#cc9270', hair='s18_nb', hair_c='#2a2024', hair_sh='#140f12', hair_hi='#54474c',
          glasses=False, blush=0.28, brow='thick', costume='s18_nb',
          colours=dict(shirt='#fbfaf6', shirt_sh='#d3d4d6', trousers='#4f8f9d', trousers_sh='#37707c'))
FR = dict(build='man', skin='#fad9c3', skin_sh='#f0b99c', hair='s18_fr', hair_c='#5a3826', hair_sh='#3a2216', hair_hi='#8a6248',
          glasses=False, blush=0.42, brow='thin', costume='s18_fr',
          colours=dict(shirt='#ffffff', shirt_sh='#d6dbe6', trousers='#2b3a5e', trousers_sh='#1c2845', shoe='#f4f2ee',
                       shoe_sh='#c9c5bc'))
WHOS = (ME, BOSS, NB, FR)


# ================================================================================================ the close-up board
def cork(c):
    """one corner of the shared board, close: a strip of the night wall and the wooden frame at the top and the left"""
    rng(c, 1800)
    c.fill(rect(-20, -20, 1940, 1100, 0), study.CORK, slop=0)
    c.crayon(c.mask(rect(-20, -20, 700, 1100, 0)), '#b98b57', pressure=0.42, angle=28)
    r = np.random.default_rng(1801)
    for _ in range(620):
        x, y, q = r.uniform(70, 1910), r.uniform(120, 1070), r.uniform(3.0, 8.0)
        c.fill(ell(x, y, q, q * 0.8), study.CORK_D if r.uniform() < 0.8 else '#e2c091', slop=0)
    for x, y in ((180, 190), (505, 830), (960, 190), (1420, 850), (1790, 260), (940, 930), (1415, 210)):
        c.fill(ell(x, y, 7, 7), '#6e4b2a', slop=0)
    rng(c, 1802)
    c.fill(rect(-20, -20, 1940, 46, 0), study.WALL, slop=0)
    c.fill(rect(-20, -20, 26, 1100, 0), study.WALL, slop=0)
    c.shape(kd([(26, 46), (1940, 46), (1940, 104), (78, 104)]), '#7a5030', width=7 * S)
    c.shape(kd([(26, 46), (78, 104), (78, 1100), (26, 1100)]), '#6a4328', width=7 * S)


# ================================================================================================ the photo cards
# the card is drawn at the stage's centre and cut out; these are its places there
CARD = (770, 300, 1150, 780)
CUT = (750, 270, 1170, 800)
WINDOW = (795, 326, 1125, 682)
PIN = (960, 308)


def card(c, window='#cfe0ea'):
    rng(c, 1810)
    c.shade(rect(CARD[0] + 14, CARD[1] + 18, CARD[2] + 14, CARD[3] + 18, 10), '#8a6438', None)
    c.shape(rect(*CARD, 10), '#fdf8ec', width=5 * S)
    c.shape(rect(*WINDOW, 6), window, width=3.5 * S)
    c.shape(ell(PIN[0], PIN[1], 23, 23), study.RED, shade=('#a3201a', 5 * S, 5 * S), width=4.5 * S)
    c.fill(ell(PIN[0] - 7, PIN[1] - 8, 6, 6), '#f7a19a', slop=0)


def card_plain(c):
    card(c)


def card_who(c):
    """the unknown one: a dark head and shoulders (the red ? is written on in the shot)"""
    card(c, '#8c87a0')
    rng(c, 1811)
    c.shape(kd([(838, 682), (862, 596), (912, 566), (1008, 566), (1058, 596), (1082, 682)]), '#3d384f', width=4 * S)
    c.shape(ell(960, 482, 84, 96), '#3d384f', width=4 * S)


def hand(c):
    """his hand from above, the forefinger on the pin (tip at PIN); the hoodie's sleeve runs off the top"""
    rng(c, 1820)
    ax = np.array([0.20, 1.0]); ax = ax / np.linalg.norm(ax)
    h = 1900.0
    tip = np.array([PIN[0] - 2.0, PIN[1] - 14.0])
    W = np.array([0.0, 0.0])
    base = tip - ax * 0.096 * h
    F = L.fig(c, base[0], base[1], h, 7.5, 4.5)
    F.begin()
    m, lines, fingers = P.hand(F, W, ax, 'point', 1)
    m |= F.m_tube([W + ax * 0.006, W - ax * 0.030], [0.0180, 0.0185])
    F.paint(m, SKIN, shade=SKIN_SH, off=(0.004, 0.002), soft=0.003)
    for fm in fingers:
        F.paint(fm, SKIN, shade=SKIN_SH, off=(0.002, 0.001), soft=0.002, width=F.lw * 0.8)
    for ln in lines:
        F.ink(ln, w=F.iw * 0.8, taper=(2, 2))
    far = W - ax * 0.30
    F.paint(F.m_tube([W - ax * 0.022, far], [0.0255, 0.0370]), '#8e929b', shade='#6d717b', off=(0.008, 0.0), soft=0.004)
    F.paint(F.m_tube([W - ax * 0.018, W - ax * 0.033], [0.0262, 0.0270]), '#6d717b', width=F.lw * 0.8)
    F.finish()


# ================================================================================================ the poster
def sky(c):
    rng(c, 1830)
    bands = ((-20, 190, '#9c2f33'), (170, 330, '#bd4232'), (310, 470, '#d85a34'), (450, 600, '#e9773a'), (580, 720, '#f49a43'),
             (700, 1100, '#f9bd55'))
    for y0, y1, col in bands:
        c.fill(kd([(-20, y0), (1940, y0 - 8), (1940, y1), (-20, y1 + 8)], 60), col, slop=2, knock=False)
    c.crayon(c.mask(rect(-20, -20, 1940, 330, 0)), '#7d2130', pressure=0.40, angle=24)
    c.crayon(c.mask(rect(-20, 450, 1940, 760, 0)), '#f6ad4e', pressure=0.40, angle=14)
    c.fill(ell(960, 690, 390, 390), '#fbc75c', slop=0, knock=False)
    c.shape(ell(960, 690, 320, 320), '#ffdc74', width=5 * S)
    c.fill(ell(960, 690, 236, 236), '#ffeaa0', slop=0, knock=False)


def clouds(c):
    """torn clouds streaking across"""
    rng(c, 1831)
    for x, y, w, h, col in ((60, 250, 520, 46, '#7f2535'), (420, 330, 300, 30, '#a93a35'), (1300, 215, 600, 52, '#7f2535'),
                            (1180, 300, 330, 28, '#a93a35'), (-60, 520, 380, 34, '#c95436'), (1600, 500, 420, 38, '#c95436')):
        c.shape(k([(x, y), (x + w * 0.2, y - h * 0.55), (x + w * 0.34, y - h * 0.2), (x + w * 0.55, y - h * 0.8),
                   (x + w * 0.72, y - h * 0.25), (x + w, y - h * 0.1), (x + w * 0.76, y + h * 0.15), (x + w * 0.86, y + h * 0.5),
                   (x + w * 0.5, y + h * 0.3), (x + w * 0.3, y + h * 0.55), (x + w * 0.2, y + h * 0.15)]), col, width=4.5 * S)


def mound(c):
    """the bare ground they stand on, rocks, far roofs behind it"""
    rng(c, 1832)
    x = -20
    r = np.random.default_rng(1833)
    while x < 1940:
        w, h = r.uniform(70, 150), r.uniform(20, 95)
        c.fill(kd([(x, 900), (x, 850 - h), (x + w, 850 - h), (x + w, 900)]), '#8e3b30', slop=0)
        x += w - 4
    rng(c, 1834)
    top = [(-20, 868), (180, 850), (420, 862), (700, 838), (960, 846), (1240, 836), (1500, 860), (1740, 846), (1940, 864)]
    c.shape(kd(top + [(1940, 1100), (-20, 1100)]), '#6a3629', shade=('#4a231d', 0, -34 * S), width=7 * S)
    for x, y, w in ((120, 990, 90), (560, 1030, 60), (1420, 1010, 110), (1800, 960, 70), (940, 1050, 80)):
        c.shape(kd([(x - w / 2, y), (x - w * 0.3, y - w * 0.34), (x + w * 0.2, y - w * 0.42), (x + w / 2, y)]), '#8a4b37',
                shade=('#5c2c22', 10 * S, 6 * S), width=4.5 * S)
    for p in ([(300, 900), (360, 940), (340, 1000)], [(1120, 890), (1090, 950), (1150, 1010)], [(1640, 905), (1600, 955)],
              [(760, 920), (810, 960), (800, 1020)]):
        line(c, p, 5, taper=(3, 8))


BGS = {'cork': cork, 'sky': sky}
LAYERS = {'card': card_plain, 'card_who': card_who, 'hand': hand, 'clouds': clouds, 'mound': mound}
