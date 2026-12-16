"""Scene 10's drawings: the pavement cafe of the old days (a yellowed photo), the profile app on a phone, the job
interview room, and the four people with their costumes, hair and the thick file."""
import numpy as np, cv2
from kit import k, kd, rect, ell, rng, line, S, P, Cartoon
import layers1 as L

# ================================================================================================ hair
def long_behind(F, who):
    pts = [(-0.080, -0.905), (-0.055, -0.950), (0.0, -0.964), (0.055, -0.950), (0.080, -0.905), (0.090, -0.840),
           (0.092, -0.760), (0.104, -0.690), (0.094, -0.648), (0.060, -0.662), (0.0, -0.680), (-0.060, -0.662),
           (-0.094, -0.648), (-0.104, -0.690), (-0.092, -0.760), (-0.090, -0.840)]
    F.paint(F.m_poly(pts), who['hair_c'], shade=who['hair_sh'], off=(0.014, 0.006), soft=0.008)


def long_front(F, who, nod):
    bang = [(-0.078, -0.838), (-0.082, -0.900), (-0.058, -0.942), (0.0, -0.958), (0.058, -0.942), (0.082, -0.900),
            (0.078, -0.838), (0.066, -0.850), (0.056, -0.884), (0.038, -0.884), (0.022, -0.895), (0.002, -0.884),
            (-0.018, -0.893), (-0.036, -0.882), (-0.056, -0.882), (-0.066, -0.850)]
    for s in (-1, 1):                               # the side locks to the jaw
        lock = [(s * 0.060, -0.900), (s * 0.080, -0.880), (s * 0.084, -0.820), (s * 0.082, -0.760), (s * 0.090, -0.725),
                (s * 0.070, -0.746), (s * 0.067, -0.800), (s * 0.064, -0.850)]
        F.paint(F.m_poly(lock), who['hair_c'], shade=who['hair_sh'], off=(0.008, 0.004), soft=0.005)
    F.paint(F.m_poly(bang), who['hair_c'], shade=who['hair_sh'], off=(0.010, 0.004), soft=0.006)
    for p in ([(0.020, -0.945), (0.012, -0.915), (0.010, -0.894)], [(-0.012, -0.945), (-0.028, -0.915), (-0.030, -0.893)],
              [(0.045, -0.932), (0.048, -0.905), (0.046, -0.888)]):
        F.ink(p, w=F.iw * 0.5, taper=(2, 5))
    F.soft(F.m_ell(-0.012, -0.932, 0.028, 0.006, -0.15), who['hair_hi'], 0.003, 0.75)


def white_bow(F, who):
    cx, cy = 0.062, -0.926
    for s in (-1, 1):
        F.paint(F.m_poly([(cx, cy), (cx + s * 0.034, cy - 0.022), (cx + s * 0.040, cy + 0.004), (cx + s * 0.028, cy + 0.020)]),
                '#ffffff', shade='#d9d4e2', off=(0.004, 0.003), soft=0.002, width=F.lw * 0.7)
    F.paint(F.m_ell(cx, cy, 0.0095, 0.011), '#ffffff', shade='#d9d4e2', off=(0.003, 0.002), width=F.lw * 0.7)


P.HAIRS['s10_long'] = dict(behind=long_behind, back=lambda F, who: None, front=long_front, top=white_bow, ears=False)


def boss_front(F, who, nod):
    """thinning slicked hair greying at the temples, the lines of a grown man, round tortoiseshell glasses"""
    P.hair_slick_front(F, who, nod)
    for s in (-1, 1):
        for dy in (0.0, 0.012):
            F.ink([(s * 0.068, -0.868 + dy), (s * 0.074, -0.884 + dy), (s * 0.072, -0.900 + dy)], w=F.iw * 1.1, taper=(2, 3))
            F.c.fill(F.m_tube([(s * 0.069, -0.866 + dy), (s * 0.075, -0.890 + dy)], [0.0028, 0.0022]).astype(np.float32),
                     '#b9b4b0', slop=0, wander=0, knock=False, kind='fx')
    F.fy = nod
    F.ink([(-0.024, -0.899), (0.0, -0.902), (0.024, -0.899)], w=F.iw * 0.55, taper=(4, 4))
    for s in (-1, 1):
        F.ink([(s * 0.015, -0.806), (s * 0.024, -0.796), (s * 0.026, -0.784)], w=F.iw * 0.55, taper=(3, 4))
    low = who.get('gl') == 'low'
    cy = -0.806 if low else -0.835
    rx, ry = (0.022, 0.0135) if low else (0.025, 0.021)
    for s in (-1, 1):
        cx = s * 0.033
        lens = F.m_ell(cx, cy, rx, ry)
        F.soft(lens, '#d6ecfa', 0.0015, 0.20, kind='fx')
        ring = F.m_ell(cx, cy, rx + 0.0040, ry + 0.0040).astype(bool) & ~lens.astype(bool)
        F.c.fill(ring.astype(np.float32), '#7a4a1e', slop=0, wander=0, drift=0, knock=False, kind='fx')
        F.ink([(s * 0.057, cy - 0.004), (s * 0.072, -0.836)], w=F.lw * 0.8, taper=(1, 1))
    F.ink([(-0.008, cy - 0.004), (0.0, cy - 0.008), (0.008, cy - 0.004)], w=F.lw * 0.8, taper=(1, 1))
    F.fy = 0.0


P.HAIRS['s10_boss'] = dict(back=P.hair_side_part_back, front=boss_front, ears=True)


# ================================================================================================ sitting
def seat_stool(F, colour, shade):
    """a low plastic stool, four splayed legs"""
    for x0, x1 in ((-0.070, -0.080), (0.070, 0.080)):
        F.paint(F.m_tube([(x0, -0.395), (x1, -0.200)], [0.011, 0.010]), shade, width=F.lw * 0.7)
    for x0, x1 in ((-0.108, -0.138), (0.108, 0.138)):
        F.paint(F.m_tube([(x0, -0.395), (x1, -0.176)], [0.016, 0.014]), colour, shade=shade, off=(0.008, 0.0), width=F.lw * 0.8)
    F.paint(F.m_poly([(-0.142, -0.425), (0.142, -0.425), (0.140, -0.384), (0.0, -0.376), (-0.140, -0.384)]), colour, shade=shade,
            off=(0.0, -0.010))


def seat_chair(F, colour, shade):
    for x in (-0.118, 0.118):
        F.paint(F.m_tube([(x, -0.40), (x, -0.172)], [0.012, 0.010]), shade, width=F.lw * 0.7)
    F.paint(F.m_poly([(-0.140, -0.430), (0.140, -0.430), (0.142, -0.392), (-0.142, -0.392)], smooth=False), colour, shade=shade,
            off=(0.0, -0.010))


def sit_man(seat):
    def lower(F, who, legs):
        C = who['colours']
        seat(F, C['seat'], C['seat_sh'])
        for s in (-1, 1):
            F.paint(F.m_tube([(s * 0.078, -0.405), (s * 0.086, -0.215)], [0.036, 0.030]), C['trousers'], shade=C['trousers_sh'],
                    off=(0.014, 0.0), soft=0.008)
        for s in (-1, 1):
            F.paint(F.m_ell(s * 0.096, -0.194, 0.040, 0.025), C['shoe'], shade=C['shoe_sh'], off=(0.006, -0.006))
            F.ink([(s * 0.066, -0.186), (s * 0.096, -0.181), (s * 0.132, -0.188)], w=F.iw * 0.8, taper=(1, 1))
        F.paint(F.m_poly([(-0.090, -0.50), (0.090, -0.50), (0.092, -0.44), (-0.092, -0.44)]), C['trousers'], shade=C['trousers_sh'],
                off=(0.02, 0.0))
        for s in (-1, 1):
            F.paint(F.m_tube([(s * 0.048, -0.458), (s * 0.078, -0.406)], [0.049, 0.044]), C['trousers'], shade=C['trousers_sh'],
                    off=(0.010, -0.010), soft=0.008)
    return lower


def sit_woman(F, who, legs):
    C = who['colours']; SK, SKS = who['skin'], who['skin_sh']
    seat_stool(F, C['seat'], C['seat_sh'])
    for s in (-1, 1):
        F.paint(F.m_tube([(s * 0.045, -0.40), (s * 0.050, -0.215)], [0.026, 0.016]), SK, shade=SKS, off=(0.008, 0.0), soft=0.005)
    for s in (-1, 1):
        F.paint(F.m_ell(s * 0.056, -0.194, 0.030, 0.021), C['shoe'], shade=C['shoe_sh'], off=(0.005, -0.005))
        F.ink([(s * 0.034, -0.205), (s * 0.056, -0.198), (s * 0.078, -0.205)], w=F.iw * 0.8, taper=(1, 1))
    skirt = F.m_poly([(-0.064, -0.585), (0.064, -0.585), (0.092, -0.52), (0.122, -0.44), (0.128, -0.365), (0.085, -0.345),
                      (0.0, -0.355), (-0.085, -0.345), (-0.128, -0.365), (-0.122, -0.44), (-0.092, -0.52)])
    F.paint(skirt, C['dress'], shade=C['dress_sh'], off=(0.030, -0.008), soft=0.012)
    for a, b in ((-0.028, -0.075), (0.0, 0.0), (0.028, 0.075)):
        F.ink([(a, -0.55), (a * 1.8, -0.46), (b, -0.362)], w=F.iw * 0.7, taper=(5, 2))


def blouse(F, who, arms):
    C = who['colours']; SK, SKS = who['skin'], who['skin_sh']
    F.paint(F.m_poly([(-0.020, -0.800), (0.020, -0.800), (0.021, -0.745), (0.0, -0.738), (-0.021, -0.745)]), SK, shade=SKS, off=(0.012, 0.004))
    torso = F.m_poly([(-0.028, -0.754), (-0.066, -0.746), (-0.094, -0.732), (-0.104, -0.708), (-0.092, -0.680), (-0.074, -0.630),
                      (-0.064, -0.580), (0.064, -0.580), (0.074, -0.630), (0.092, -0.680), (0.104, -0.708), (0.094, -0.732),
                      (0.066, -0.746), (0.028, -0.754)])
    torso = F.paint(torso, C['dress'], shade=C['dress_sh'], off=(0.030, 0.0), soft=0.01)
    F.paint(F.m_poly([(-0.018, -0.758), (0.018, -0.758), (0.0, -0.734)], smooth=False), SK, shade=SKS, off=(0.006, 0.0), outline=False)
    for s in (-1, 1):                                # round white collar
        F.paint(F.m_poly([(s * 0.020, -0.762), (s * 0.052, -0.750), (s * 0.050, -0.722), (s * 0.026, -0.714), (s * 0.002, -0.736)]),
                '#ffffff', shade='#e6e0ee', off=(0.004, 0.0), soft=0.002, width=F.lw * 0.75)
    for y in (-0.700, -0.660, -0.620):
        F.paint(F.m_ell(0.0, y, 0.0045, 0.0045), '#ffffff', width=F.iw * 0.7)
    F.paint(F.m_poly([(-0.066, -0.594), (0.066, -0.594), (0.068, -0.572), (-0.068, -0.572)], smooth=False), C['ribbon'], width=F.lw * 0.75)
    return torso


def puff_sleeve(F, who, k_, s, cap):
    C = who['colours']
    S0, E = k_['S0'], k_['E']
    F.paint(F.m_tube([S0, S0 + (E - S0) * 0.22, S0 + (E - S0) * 0.46], [0.030, 0.033, 0.025]), C['dress'], shade=C['dress_sh'],
            off=(0.010, 0.004), soft=0.005, hide=cap)
    u = P.unit(E - S0); n = np.array([-u[1], u[0]]); m0 = S0 + (E - S0) * 0.45
    F.ink([m0 - n * 0.022, m0 + n * 0.022], w=F.iw * 0.8, taper=(2, 2))


def shirt(F, who, arms):
    """an open-necked shirt tucked in; a silver chain when who has `chain`, a tie when who has `tie`"""
    C = who['colours']; SK, SKS = who['skin'], who['skin_sh']
    F.paint(F.m_poly([(-0.022, -0.800), (0.022, -0.800), (0.023, -0.745), (0.0, -0.738), (-0.023, -0.745)]), SK, shade=SKS, off=(0.012, 0.004))
    torso = F.m_poly([(-0.030, -0.754), (-0.070, -0.746), (-0.094, -0.736), (-0.110, -0.710), (-0.108, -0.680), (-0.098, -0.590),
                      (-0.090, -0.515), (-0.090, -0.488), (0.090, -0.488), (0.090, -0.515), (0.098, -0.590), (0.108, -0.680),
                      (0.110, -0.710), (0.094, -0.736), (0.070, -0.746), (0.030, -0.754)])
    torso = F.paint(torso, C['shirt'], shade=C['shirt_sh'], off=(0.035, 0.0), soft=0.01)
    if who.get('tie'):
        F.paint(F.m_poly([(-0.010, -0.748), (0.010, -0.748), (0.008, -0.730), (0.022, -0.560), (0.0, -0.535), (-0.022, -0.560),
                          (-0.008, -0.730)], smooth=False), C['tie'], shade=C['tie_sh'], off=(0.008, 0.0), soft=0.003, width=F.lw * 0.8)
        F.paint(F.m_poly([(-0.012, -0.750), (0.012, -0.750), (0.008, -0.730), (-0.008, -0.730)], smooth=False), C['tie'], width=F.lw * 0.7)
    else:
        F.paint(F.m_poly([(-0.022, -0.754), (0.022, -0.754), (0.0, -0.704)], smooth=False), SK, shade=SKS, off=(0.006, 0.0), outline=False)
        F.ink([(0.0, -0.704), (0.0, -0.500)], w=F.iw * 0.8, taper=(1, 1))
        for y in (-0.680, -0.620, -0.560):
            F.paint(F.m_ell(0.006, y, 0.0035, 0.0035), '#ffffff', width=F.iw * 0.7)
    if who.get('chain'):
        F.ink([(-0.022, -0.756), (-0.014, -0.730), (0.0, -0.718), (0.014, -0.730), (0.022, -0.756)], w=F.lw * 1.1, taper=(1, 1))
        F.c.fill(F.m_tube([(-0.020, -0.750), (-0.012, -0.729), (0.0, -0.719)], [0.0024, 0.0024, 0.0024]).astype(np.float32),
                 '#dfe4ee', slop=0, wander=0, knock=False, kind='fx')
        F.c.fill(F.m_tube([(0.0, -0.719), (0.012, -0.729), (0.020, -0.750)], [0.0024, 0.0024, 0.0024]).astype(np.float32),
                 '#dfe4ee', slop=0, wander=0, knock=False, kind='fx')
        F.paint(F.m_ell(0.0, -0.712, 0.006, 0.008), '#dfe4ee', width=F.iw * 0.8)
    for s in (-1, 1):
        F.paint(F.m_poly([(s * 0.030, -0.764), (s * 0.006, -0.734 if who.get('tie') else -0.722), (s * 0.040, -0.716),
                          (s * 0.046, -0.750)]), C['shirt'], shade=C['shirt_sh'], off=(0.004, 0.0), soft=0.002, width=F.lw * 0.85)
    F.paint(F.m_poly([(-0.091, -0.505), (0.091, -0.505), (0.091, -0.487), (-0.091, -0.487)], smooth=False), C['belt'], width=F.lw * 0.9)
    return torso


def long_sleeve(F, who, k_, s, cap):
    C = who['colours']
    S0, E, W = k_['S0'], k_['E'], k_['W']
    fd = P.unit(W - E); end = W - fd * 0.022
    F.paint(F.m_tube([S0, S0 + (E - S0) * 0.45, E, end], [0.0280, 0.0272, 0.0240, 0.0190]), C['shirt'], shade=C['shirt_sh'],
            off=(0.014, 0.004), soft=0.006, hide=cap)
    F.paint(F.m_tube([W - fd * 0.040, W - fd * 0.020], [0.0198, 0.0190]), C['shirt'], shade=C['shirt_sh'], width=F.lw * 0.7)


def boss_lower(F, who, legs):
    C = who['colours']
    F.paint(F.m_poly([(-0.090, -0.50), (0.090, -0.50), (0.11, -0.36), (-0.11, -0.36)]), C['trousers'], shade=C['trousers_sh'], off=(0.02, 0.0))


P.COSTUMES['s10_she'] = dict(lower=sit_woman, upper=blouse, sleeve=puff_sleeve)
P.COSTUMES['s10_he'] = dict(lower=sit_man(seat_stool), upper=shirt, sleeve=P.office_sleeve)
P.COSTUMES['s10_cand'] = dict(lower=sit_man(seat_chair), upper=shirt, sleeve=long_sleeve)
P.COSTUMES['s10_boss'] = dict(lower=boss_lower, upper=shirt, sleeve=long_sleeve)


# ================================================================================================ the thick file
def file_prop(flip):
    def draw(F, who, arms):
        Wr, Wl = arms[-1]['W'], arms[1]['W']
        cx, cy = (Wr[0] + Wl[0]) / 2, -0.632
        blue, blue_sh = '#3f6f8f', '#2c5169'
        for s in (-1, 1):                            # the fat block of pages showing above each cover
            pages = F.m_poly([(cx, cy - 0.082), (cx + s * 0.140, cy - 0.100), (cx + s * 0.146, cy + 0.070), (cx, cy + 0.086)], smooth=False)
            F.paint(pages, '#fbf7ea', shade='#ddd6c0', off=(0.006, 0.0), soft=0.003, width=F.lw * 0.8)
            for d in (0.008, 0.015):
                F.ink([(cx + s * 0.004, cy - 0.082 + d), (cx + s * 0.141, cy - 0.100 + d)], w=F.iw * 0.45, taper=(1, 1))
        for i, (col, dy) in enumerate((('#e2483c', -0.066), ('#f2c14e', -0.032), ('#6fae62', 0.002), ('#e2483c', 0.034))):
            F.paint(F.m_poly([(cx + 0.138, cy + dy), (cx + 0.166, cy + dy), (cx + 0.166, cy + dy + 0.022), (cx + 0.138, cy + dy + 0.022)],
                             smooth=False), col, width=F.iw)
        for s in (-1, 1):
            cover = F.m_poly([(cx, cy - 0.058), (cx + s * 0.140, cy - 0.076), (cx + s * 0.140, cy + 0.062), (cx, cy + 0.078)], smooth=False)
            F.paint(cover, blue, shade=blue_sh, off=(0.010, 0.004), soft=0.006)
        F.ink([(cx, cy - 0.058), (cx, cy + 0.078)], w=F.lw * 0.8, taper=(1, 1))
        lab = F.m_poly([(cx - 0.112, cy - 0.030), (cx - 0.030, cy - 0.021), (cx - 0.030, cy + 0.020), (cx - 0.112, cy + 0.011)], smooth=False)
        F.paint(lab, '#fbf7ea', width=F.iw)
        for d in (-0.010, 0.004):
            F.ink([(cx - 0.100, cy + d - 0.004), (cx - 0.042, cy + d + 0.003)], w=F.iw * 0.8, taper=(1, 1))
        if flip:                                     # one page going over
            pts = {1: [(0.0, -0.066), (0.092, -0.128), (0.118, -0.084), (0.0, -0.040)],
                   2: [(-0.004, -0.060), (-0.012, -0.158), (0.040, -0.150), (0.010, -0.052)],
                   3: [(0.0, -0.066), (-0.092, -0.128), (-0.118, -0.084), (0.0, -0.040)]}[flip]
            F.paint(F.m_poly([(cx + x, cy + y) for x, y in pts], smooth=False), '#ffffff', shade='#dfe3ea', off=(0.006, 0.002),
                    soft=0.003, width=F.lw * 0.85)
        for s in (-1, 1):                            # fingers wrapped over the outer edges
            for i in range(4):
                y = cy - 0.004 + i * 0.0145
                F.paint(F.m_tube([(cx + s * 0.150, y), (cx + s * 0.120, y + 0.002)], [0.0076, 0.0070]), who['skin'],
                        shade=who['skin_sh'], off=(0.003, 0.002), soft=0.002, width=F.lw * 0.65)
    return draw


for _i in range(4):
    P.PROPS['s10_file%d' % _i] = file_prop(_i)


# ================================================================================================ the people
_SKIN = dict(skin='#fad9c3', skin_sh='#f0b99c')
SHE = dict(_SKIN, build='woman', hair='s10_long', hair_c='#3b2621', hair_sh='#24160f', hair_hi='#6b4a3e', glasses=False,
           blush=0.72, brow='thin', lashes=True, costume='s10_she',
           colours=dict(dress='#f8c4d4', dress_sh='#e9a0b8', ribbon='#ec8fae', shoe='#c9453a', shoe_sh='#9e332b',
                        seat='#3f7fbf', seat_sh='#2c5f94', shirt='#f8c4d4', shirt_sh='#e9a0b8'))
HE = dict(_SKIN, build='man', hair='side_part', hair_c='#2a1d19', hair_sh='#160e0b', hair_hi='#6a5048', glasses=False,
          blush=0.45, brow='thick', chain=True, costume='s10_he',
          colours=dict(shirt='#fbfbfd', shirt_sh='#d5dbe8', trousers='#4b505b', trousers_sh='#363a43', shoe='#5b3b2b',
                       shoe_sh='#3e271c', belt='#2e2e33', seat='#3f7fbf', seat_sh='#2c5f94'))
CAND = dict(_SKIN, build='man', hair='slick', hair_c='#1f1a1c', hair_sh='#0d0a0c', hair_hi='#54474c', glasses=False,
            blush=0.35, brow='thick', costume='s10_cand',
            colours=dict(shirt='#c4e0f4', shirt_sh='#94c0e2', trousers='#34394a', trousers_sh='#232733', shoe='#2b2b30',
                         shoe_sh='#141418', belt='#2e2e33', seat='#b9793f', seat_sh='#8f5a29'))
BOSS = dict(_SKIN, build='man', hair='s10_boss', hair_c='#332b2a', hair_sh='#1c1716', hair_hi='#8d8582', glasses=False,
            blush=0.25, brow='thick', tie=True, costume='s10_boss',
            colours=dict(shirt='#fbfbfd', shirt_sh='#d5dbe8', trousers='#33343c', trousers_sh='#22232a', belt='#2e2e33',
                         tie='#5d7a3c', tie_sh='#43592a'))


# ================================================================================================ the cafe
def _leaves(c, cx, cy, rx, ry, n, seed):
    r = np.random.default_rng(seed)
    for _ in range(n):
        x, y = cx + r.uniform(-rx, rx), cy + r.uniform(-ry, ry)
        c.shape(ell(x, y, r.uniform(22, 36), r.uniform(15, 24), r.uniform(-50, 50)), '#6f9a52', width=3 * S)
    for _ in range(int(n * 1.1)):
        x, y = cx + r.uniform(-rx, rx), cy + r.uniform(-ry, ry)
        for a in range(3):
            t = a * 2.094 + r.uniform(0, 1)
            c.shape(ell(x + 9 * np.cos(t), y + 9 * np.sin(t), 11, 11), '#ec6fa0', width=2.2 * S)
        c.fill(ell(x, y, 4, 4), '#fbe6a0', slop=0)


def _bike(c, x, y, colour, seed):
    rng(c, seed)
    for dx in (-92, 92):
        c.shape(ell(x + dx, y, 46, 46), '#2e2e33', width=5 * S)
        c.shape(ell(x + dx, y, 20, 20), '#c3c9d2', width=3 * S)
    c.shape(kd([(x - 110, y - 40), (x - 60, y - 80), (x + 20, y - 74), (x + 56, y - 30), (x + 88, y - 118), (x + 112, y - 114),
                (x + 96, y - 20), (x + 30, y + 6), (x - 60, y - 8)]), colour, width=6 * S)
    c.shape(rect(x - 90, y - 100, x + 8, y - 76, 12), '#2e2e33', width=4 * S)
    line(c, [(x + 96, y - 112), (x + 84, y - 150), (x + 56, y - 152)], 8)
    c.shape(ell(x + 108, y - 108, 14, 18), '#f8e7a0', width=3 * S)


def _ground(c, top):
    rng(c, 3)
    c.fill(rect(-20, top, 1940, 1100, 0), '#c5745a', slop=0)
    line(c, [(-20, top), (1940, top)], 6)
    ys = [top + 34, top + 80, top + 138, top + 210, top + 300]
    for i, y in enumerate(ys):
        line(c, [(-20, y), (1940, y)], 2.2)
        y0 = ys[i - 1] if i else top
        for x in range(-100 + (i % 2) * 70, 2050, 140 + i * 16):
            line(c, [(x, y0), (960 + (x - 960) * (1.0 + 0.04), y)], 2.0)


def cafe(c):
    rng(c, 1)
    c.fill(rect(-20, -20, 1940, 1100, 0), '#f2d9a4', slop=0)
    c.crayon(c.mask(rect(-20, -20, 1940, 760, 0)), '#e7b978', pressure=0.5, angle=30)
    rng(c, 2)                                                     # the shop window and door
    c.shape(rect(90, 330, 520, 700, 8), '#8b5a37', shade=('#66401f', 8 * S, 8 * S), width=7 * S)
    c.fill(rect(112, 352, 498, 678, 2), '#8fb4c4', slop=1)
    line(c, [(305, 352), (305, 678)], 7)
    line(c, [(112, 480), (498, 480)], 5)
    for x, y in ((160, 420), (360, 440)):
        line(c, [(x, y + 40), (x + 60, y - 30)], 4)
    c.shape(rect(1400, 310, 1640, 760, 8), '#7ba08a', shade=('#5c7f6b', 12 * S, 0), width=7 * S)
    c.shape(rect(1430, 345, 1610, 520, 6), '#a9c8d4', width=4 * S)
    c.shape(ell(1610, 570, 11, 11), '#e3b04b', width=3 * S)
    _ground(c, 760)
    rng(c, 4)                                                     # the blue awning
    aw = [(20, 170), (1900, 170), (1900, 262)]
    for i in range(20):
        x = 1900 - i * 94
        aw += [(x - 47, 296), (x - 94, 262)]
    c.shape(kd(aw), '#4f86b5', shade=('#3a6890', 0, 14 * S), width=7 * S)
    for x in range(115, 1900, 188):
        line(c, [(x, 174), (x, 262)], 3)
    rng(c, 5)
    _leaves(c, 110, 280, 100, 80, 24, 51)
    _leaves(c, 40, 420, 45, 80, 9, 52)
    _leaves(c, 1820, 280, 100, 75, 24, 53)
    rng(c, 6)                                                     # the chalk board
    c.shape(kd([(1700, 520), (1868, 520), (1886, 860), (1682, 860)]), '#a86a37', width=7 * S)
    c.shape(rect(1716, 540, 1852, 800, 4), '#34483f', width=4 * S)
    for i, (y, w) in enumerate(((650, 96), (688, 80), (726, 100), (764, 70))):
        c.fill(rect(1732, y, 1732 + w, y + 7, 3), '#e8efe6', slop=0)
    c.fill(kd([(1756, 576), (1808, 576), (1798, 622), (1766, 622)], 8), '#e8efe6', slop=0)
    for x in (1768, 1790):
        line(c, [(x, 570), (x + 6, 558), (x, 548)], 2.0, smooth=True)
    _bike(c, 190, 800, '#c9453a', 7)
    rng(c, 8)
    for x in (560, 1380):
        c.shade(ell(x, 986, 170, 22), '#9c5542', None)
    c.shade(ell(968, 992, 220, 26), '#9c5542', None)
    rng(c, 9)                                                     # the umbrella
    c.shape(rect(956, 160, 980, 750, 6), '#c3c9d2', width=4 * S)
    canopy = [(560, 232), (640, 150), (790, 96), (968, 72), (1146, 96), (1296, 150), (1376, 232)]
    for i in range(8):
        x = 1376 - i * 102
        canopy += [(x - 51, 214), (x - 102, 232)]
    c.shape(kd(canopy[:-1]), '#f6ecd0', shade=('#dccfa6', 0, 16 * S), width=7 * S)
    for x in (764, 968, 1172):
        line(c, [(968, 76), (x, 222)], 3)
    c.shape(ell(1070, 158, 34, 34), '#d99a86', width=3 * S)
    c.shape(ell(1070, 158, 18, 18), '#f6ecd0', width=2 * S)
    rng(c, 10)                                                    # the low plastic table
    for a, b in ((820, 800), (1100, 1124)):
        c.shape(kd([(a - 13, 760), (a + 13, 760), (b + 11, 988), (b - 11, 988)]), '#dfe3ea', width=5 * S)
    c.shape(kd([(792, 730), (1132, 730), (1156, 764), (768, 764)]), '#fbfaf5', width=6 * S)
    c.shape(rect(768, 764, 1156, 788, 6), '#e3e6ec', width=5 * S)
    for x in (828, 1092):                                         # two iced milk coffees
        c.shape(kd([(x - 30, 640), (x + 30, 640), (x + 23, 748), (x - 23, 748)]), '#d7ecf0', width=5 * S)
        c.fill(kd([(x - 25, 668), (x + 25, 668), (x + 20, 742), (x - 20, 742)]), '#8a5130', slop=0)
        c.fill(kd([(x - 21, 726), (x + 21, 726), (x + 20, 742), (x - 20, 742)]), '#f3e2bd', slop=0)
        for dx, dy in ((-12, 674), (9, 682)):
            c.shape(rect(x + dx - 10, dy - 9, x + dx + 10, dy + 9, 4), '#e9f7fa', width=2.5 * S)
        line(c, [(x + 8, 690), (x + 30 if x < 960 else x - 26, 606)], 7)
    c.shape(kd([(928, 690), (996, 690), (986, 706), (938, 706)]), '#c3c9d2', shade=('#9aa2ae', 10 * S, 0), width=4 * S)   # the phin
    c.shape(rect(940, 660, 984, 690, 6), '#c3c9d2', shade=('#9aa2ae', 10 * S, 0), width=4 * S)
    c.shape(rect(936, 650, 988, 662, 5), '#dfe3ea', width=3 * S)
    c.shape(kd([(940, 706), (984, 706), (978, 750), (946, 750)]), '#d7ecf0', width=4 * S)
    c.fill(kd([(945, 728), (979, 728), (976, 746), (948, 746)]), '#8a5130', slop=0)


def cafe_close(c):
    rng(c, 20)
    c.fill(rect(-20, -20, 1940, 1100, 0), '#f2d9a4', slop=0)
    c.shape(rect(1220, 260, 1760, 700, 8), '#8b5a37', width=9 * S)
    c.fill(rect(1250, 290, 1730, 670, 2), '#8fb4c4', slop=1)
    line(c, [(1490, 290), (1490, 670)], 9)
    _ground(c, 760)
    aw = [(-20, -20), (1940, -20), (1940, 130)]
    for i in range(15):
        x = 1940 - i * 134
        aw += [(x - 67, 180), (x - 134, 130)]
    c.shape(kd(aw), '#4f86b5', shade=('#3a6890', 0, 16 * S), width=8 * S)
    _leaves(c, 90, 300, 190, 150, 34, 61)
    _leaves(c, 1850, 180, 130, 100, 20, 62)
    _bike(c, 300, 790, '#c9453a', 21)
    _bike(c, 1600, 800, '#3f7fbf', 22)


def photo_frame(c):
    """the yellowed paper border of an old photo, its worn edge, tape on the four corners"""
    rng(c, 30)
    paper, paper_sh = '#ead9ab', '#cdb57c'
    r = np.random.default_rng(31)

    def edge(a, b, n, ax):
        out = []
        for i in range(n + 1):
            x, y = a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n
            j = r.uniform(-5, 5)
            out.append((x + (j if ax else 0), y + (0 if ax else j)))
        return out
    for pts in (edge((-20, 46), (1940, 46), 40, 0) + [(1940, -20), (-20, -20)],
                [(-20, 1100), (-20, 1032)] + edge((-20, 1032), (1940, 1032), 40, 0) + [(1940, 1100)],
                [(-20, -20), (54, -20)] + edge((54, -20), (54, 1100), 24, 1) + [(-20, 1100)],
                [(1866, -20), (1940, -20), (1940, 1100)] + edge((1866, 1100), (1866, -20), 24, 1)):
        c.fill(kd(pts, 24), paper, slop=0, wander=0.4)
        c.crayon(c.mask(kd(pts, 24)), paper_sh, pressure=0.45, angle=20)
    line(c, edge((56, 48), (1864, 48), 40, 0), 4)
    line(c, edge((56, 1030), (1864, 1030), 40, 0), 4)
    line(c, edge((55, 48), (55, 1030), 24, 1), 4)
    line(c, edge((1865, 48), (1865, 1030), 24, 1), 4)
    for cx, cy, a in ((60, 52, 45), (1860, 52, -45), (60, 1026, -45), (1860, 1026, 45)):
        ca, sa = np.cos(np.radians(a)), np.sin(np.radians(a))
        pts = [(cx + u * ca + v * sa, cy - u * sa + v * ca) for u, v in ((-86, -26), (86, -26), (78, 0), (86, 26), (-86, 26), (-78, 0))]
        c.shape(kd(pts), '#d9bd7a', width=3 * S)


# ================================================================================================ the phone
def table_white(c):
    rng(c, 40)
    c.fill(rect(-20, -20, 1940, 1100, 0), '#dcd8cf', slop=0)
    c.crayon(c.mask(rect(-20, -20, 1940, 1100, 0)), '#c3beb4', pressure=0.45, angle=18)
    rng(c, 41)
    c.shade(ell(300, 260, 150, 120), '#c3beb4', None)
    c.shape(ell(270, 240, 130, 130), '#d7ecf0', width=8 * S)       # the iced coffee from above
    c.shape(ell(270, 240, 104, 104), '#8a5130', width=5 * S)
    for x, y in ((238, 210), (300, 262), (250, 286)):
        c.shape(rect(x - 24, y - 22, x + 24, y + 22, 8), '#e9f7fa', width=3 * S)
    line(c, [(270, 240), (420, 90)], 16)
    c.shape(rect(1560, 720, 1800, 900, 20), '#c9453a', shade=('#9e332b', 14 * S, 10 * S), width=8 * S)   # tissue box
    c.shape(kd([(1610, 742), (1650, 660), (1700, 720), (1740, 690), (1746, 748)]), '#fbfaf5', width=5 * S)


def phone(c):
    rng(c, 42)
    c.shade(rect(596, 76, 1404, 1180, 100), '#a39e96', None)
    c.shape(rect(560, 40, 1360, 1180, 96), '#2a2b32', shade=('#16171c', 16 * S, 0), width=10 * S)
    c.fill(rect(590, 70, 1330, 1150, 70), '#f7f5f0', slop=0)
    c.shape(rect(1360, 300, 1376, 440, 6), '#2a2b32', width=4 * S)


def finger(c):
    """a hand coming from the lower right, the index out: its tip at stage (960, 540)"""
    rng(c, 43)
    ax = P.unit(np.array([-0.52, -0.85])); n = np.array([-ax[1], ax[0]])
    if n[1] < 0:
        n = -n
    h = 3000
    tip = ax * 0.076 * 1.22 - n * 0.008 * 1.22 + ax * 0.007
    F = L.fig(c, 960 - tip[0] * h, 540 - tip[1] * h, h, 9, 5.5)
    F.begin()
    W = np.array([0.0, 0.0])
    m, lines, fingers = P.hand(F, W, ax, 'point', 1)
    m |= F.m_tube([W - ax * 0.040, W + ax * 0.006], [0.022, 0.020])
    F.paint(m, L.SKIN, shade=L.SKIN_SH, off=(0.004, 0.002), soft=0.003)
    for fm in fingers:
        F.paint(fm, L.SKIN, shade=L.SKIN_SH, off=(0.002, 0.001), soft=0.002, width=F.lw * 0.8)
    for ln in lines:
        F.ink(ln, w=F.iw * 0.8, taper=(2, 2))
    F.paint(F.m_tube([W - ax * 0.42, W - ax * 0.030], [0.052, 0.029]), '#8fb4d8', shade='#6a90b8', off=(0.003, 0.006), soft=0.003)
    F.paint(F.m_tube([W - ax * 0.050, W - ax * 0.028], [0.0315, 0.030]), '#8fb4d8', shade='#6a90b8', width=F.lw * 0.8)
    F.finish()


# ================================================================================================ the interview room
def _blinds(c, x0, y0, x1, y1, n):
    c.shape(rect(x0 - 18, y0 - 18, x1 + 18, y1 + 18, 6), '#b9793f', width=7 * S)
    c.fill(rect(x0, y0, x1, y1, 2), '#a9c4e8', slop=1)
    w = (x1 - x0) / n
    for i in range(n):
        c.shape(rect(x0 + i * w + 5, y0 + 6, x0 + i * w + w - 9, y1 - 6 - (i % 2) * 8, 4), '#c9ccd2', shade=('#a9adb6', 8 * S, 0),
                width=3.5 * S)
    c.shape(rect(x0 - 8, y0 - 6, x1 + 8, y0 + 22, 4), '#dfe3ea', width=4 * S)


def _plant(c, x, y):
    """a money tree in a pot, its base at (x, y)"""
    r = np.random.default_rng(71)
    for dx, top in ((-52, -250), (-14, -330), (30, -290), (58, -200)):
        line(c, [(x + dx * 0.2, y - 100), (x + dx * 0.7, y + top * 0.65), (x + dx, y + top)], 9, smooth=True)
        for i in range(5):
            u = 0.38 + i * 0.15
            px, py = x + dx * u, y - 100 + (top + 100) * u
            for s in (-1, 1):
                c.shape(ell(px + s * 25, py - 6 + r.uniform(-5, 5), 25, 13, s * 25), '#4f8a4a', width=3 * S)
        c.shape(ell(x + dx, y + top - 14, 14, 22), '#5e9c55', width=3 * S)
    c.shape(kd([(x - 72, y - 110), (x + 72, y - 110), (x + 54, y), (x - 54, y)]), '#c9653f', shade=('#a04c2c', 14 * S, 0), width=7 * S)
    c.shape(rect(x - 82, y - 124, x + 82, y - 98, 8), '#d97a50', width=6 * S)


def office(c):
    rng(c, 70)
    c.fill(rect(-20, -20, 1940, 1100, 0), '#efe7d2', slop=0)
    c.crayon(c.mask(rect(-20, -20, 1940, 620, 0)), '#e2d6bc', pressure=0.45, angle=26)
    c.fill(rect(-20, 850, 1940, 1100, 0), '#c29a80', slop=0)
    line(c, [(-20, 850), (1940, 850)], 6)
    for y in (905, 985):
        line(c, [(-20, y), (1940, y)], 2.4)
    for x in range(-200, 2200, 220):
        line(c, [(960 + (x - 960) * 0.9, 852), (960 + (x - 960) * 1.15, 1085)], 2.4)
    rng(c, 71)
    _blinds(c, 700, 130, 1140, 620, 8)
    rng(c, 72)                                                    # the clock
    c.shape(ell(300, 190, 76, 76), '#8b5a37', width=6 * S)
    c.shape(ell(300, 190, 60, 60), '#fbf6ec', width=4 * S)
    for i in range(12):
        t = i * np.pi / 6
        line(c, [(300 + 48 * np.sin(t), 190 - 48 * np.cos(t)), (300 + 54 * np.sin(t), 190 - 54 * np.cos(t))], 3)
    rng(c, 73)                                                    # a shelf of binders
    c.shape(rect(40, 470, 236, 880, 8), '#9a5f30', shade=('#74431d', 14 * S, 0), width=7 * S)
    for row in (500, 628, 756):
        x = 58
        for i, col in enumerate(('#3f7fbf', '#c9453a', '#e3b04b', '#6fae62', '#59606e')):
            c.shape(rect(x, row + (i % 3) * 6, x + 30, row + 108, 4), col, width=3.5 * S)
            x += 33
    _plant(c, 1810, 930)
    rng(c, 74)                                                    # the two chairs' backs
    c.shade(ell(500, 960, 190, 24), '#9a745c', None)
    for x in (386, 614):
        c.shape(rect(x - 11, 520, x + 11, 770, 8), '#a86a37', width=5 * S)
    for y in (520, 590):
        c.shape(rect(382, y, 618, y + 44, 14), '#b9793f', shade=('#8f5a29', 0, 8 * S), width=6 * S)
    c.shape(rect(1190, 320, 1490, 760, 90), '#3a3d48', shade=('#272932', 20 * S, 0), width=8 * S)
    c.shape(rect(1216, 346, 1464, 730, 70), '#4a4e5c', width=4 * S)


def desk(c):
    rng(c, 75)
    c.shade(ell(1350, 996, 500, 30), '#9a745c', None)
    c.shape(rect(890, 756, 1810, 990, 8), '#c08a55', shade=('#a06d3c', 24 * S, 0), width=8 * S)
    c.shape(rect(940, 800, 1300, 950, 8), '#cc9862', width=4 * S)
    c.shape(rect(1360, 800, 1760, 950, 8), '#cc9862', width=4 * S)
    c.shape(kd([(900, 712), (1800, 712), (1836, 760), (864, 760)]), '#d9a870', width=8 * S)
    c.shade(ell(990, 742, 54, 12), '#b98552', None)
    line(c, [(992, 668), (1004, 668), (1016, 682), (1004, 706), (990, 708)], 6, smooth=True)
    c.shape(kd([(944, 662), (1000, 662), (990, 740), (954, 740)]), '#fbfaf5', shade=('#d3d8e2', 10 * S, 0), width=5 * S)
    c.shape(ell(972, 662, 28, 8), '#a8763a', width=3.5 * S)
    c.shape(kd([(1080, 730), (1180, 718), (1184, 728), (1084, 741)], 8), '#2f6fd1', width=3.5 * S)
    c.shape(rect(1600, 686, 1730, 736, 6), '#fbfaf5', width=4 * S)      # a short pile of other files
    c.shape(rect(1590, 716, 1740, 740, 6), '#e3b04b', width=4 * S)


def office_close(c):
    rng(c, 76)
    c.fill(rect(-20, -20, 1940, 1100, 0), '#efe7d2', slop=0)
    c.crayon(c.mask(rect(-20, -20, 1940, 700, 0)), '#e2d6bc', pressure=0.45, angle=26)
    _blinds(c, 260, -10, 940, 720, 9)
    _plant(c, 1720, 1020)
    c.shape(rect(760, 520, 1440, 1200, 150), '#3a3d48', shade=('#272932', 30 * S, 0), width=10 * S)
