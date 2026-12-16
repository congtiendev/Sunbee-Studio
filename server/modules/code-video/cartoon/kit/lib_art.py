"""Drawing code behind lib.py (part of every lib scene's drawing cache key): extra faces and walk stances, held things,
plain tops/lowers so that any new character or a standing family member can be drawn, and a few generic rooms' furniture.
Scene files do not edit this; their own new drawings go into {scene}_art.py."""
import numpy as np, cv2
import kit
from kit import k, kd, rect, ell, rng, line, S, P, Cartoon
import art35 as A35
import family_art as fam

# ================================================================================================ walking, rising
_legs_for = P.legs_for


def legs_for(stance):
    if stance in ('step_a', 'step_b'):                      # one foot off the floor, its knee bent
        legs = _legs_for('rest' if stance == 'step_a' else 'rest_l')
        s = -1 if stance == 'step_a' else 1
        legs[s]['ankle'] = legs[s]['ankle'] + np.array([0.0, -0.034])
        legs[s]['knee'] = legs[s]['knee'] + np.array([0.0, -0.016])
        return legs
    return _legs_for(stance)


P.legs_for = legs_for

# ================================================================================================ faces
_mouth, _eyes, _brows = P.mouth, P.eyes, P.brows


def mouth(F, kind):
    if kind == 'l_laugh':                                   # wide open and happy, no teeth
        mm = F.m_poly([(-0.019, -0.800), (0.0, -0.797), (0.019, -0.800), (0.013, -0.786), (0.0, -0.779), (-0.013, -0.786)])
        F.paint(mm, P.MOUTH, width=F.iw * 1.3)
        F.paint(F.m_ell(0.0, -0.781, 0.011, 0.007) & mm, P.TONGUE, outline=False)
    elif kind == 'l_wavy':                                  # a mouth that does not know what to do
        F.ink([(-0.015, -0.789), (-0.008, -0.795), (0.0, -0.790), (0.008, -0.795), (0.015, -0.790)], w=F.iw * 1.15, taper=(2, 2))
    else:
        return _mouth(F, kind)
    F.c.rng = np.random.default_rng(302)


def eyes(F, who, kind, look):
    return _eyes(F, who, 'open' if kind == 'l_angry' else kind, look)


def brows(F, who, kind, brow):
    if kind != 'l_angry':
        return _brows(F, who, kind, brow)
    for s in (-1, 1):
        F.ink([(s * 0.014, -0.857), (s * 0.030, -0.867), (s * 0.047, -0.874)], w=F.iw * 1.9, taper=(2, 3))


P.mouth, P.eyes, P.brows = mouth, eyes, brows


# ================================================================================================ held things
def _anchor(W, ax, up=0.062):
    a = P.unit(ax)
    return W[0] + a[0] * up * 0.6, W[1] + a[1] * up


def _box(F, cx, cy, w, h, colour, shade=None, width=0.9):
    m = F.m_poly([(cx - w, cy - h), (cx + w, cy - h), (cx + w, cy + h), (cx - w, cy + h)], smooth=False)
    F.paint(m, colour, shade=shade, off=(0.006, 0.0), soft=0.003, width=F.lw * width)
    return m


def phone_face(F, W, ax):
    """a phone with its screen to us: the app's red header and rows"""
    cx, cy = _anchor(W, ax, 0.070)
    _box(F, cx, cy, 0.036, 0.062, '#26272e')
    _box(F, cx, cy, 0.030, 0.054, '#fbfaf7', width=0.3)
    _box(F, cx, cy - 0.042, 0.030, 0.012, '#d9342b', width=0.3)
    for i in range(3):
        y = cy - 0.016 + i * 0.022
        F.paint(F.m_ell(cx - 0.018, y, 0.0055, 0.0055), '#d9342b', outline=False)
        F.ink([(cx - 0.006, y), (cx + 0.022, y)], w=F.iw * 1.1, taper=(1, 1))
    return []


def paper(F, W, ax):
    cx, cy = _anchor(W, ax, 0.075)
    _box(F, cx, cy, 0.047, 0.063, '#fdfbf3', '#d8d4c4')
    F.paint(F.m_poly([(cx - 0.032, cy - 0.046), (cx + 0.014, cy - 0.046), (cx + 0.014, cy - 0.034), (cx - 0.032, cy - 0.034)],
                     smooth=False), '#d9342b', outline=False)
    for i in range(5):
        y = cy - 0.018 + i * 0.016
        F.ink([(cx - 0.032, y), (cx + 0.030 - 0.012 * (i % 2), y)], w=F.iw * 0.8, taper=(1, 1))
    return []


def envelope(F, W, ax):
    cx, cy = _anchor(W, ax, 0.058)
    _box(F, cx, cy, 0.056, 0.038, '#c9453a', '#9e332b')
    F.ink([(cx - 0.052, cy - 0.034), (cx, cy + 0.004), (cx + 0.052, cy - 0.034)], w=F.iw, taper=(1, 1))
    F.paint(F.m_ell(cx, cy + 0.006, 0.011, 0.011), '#f3d27a', width=F.iw * 0.8)
    return []


def cup(F, W, ax):
    cx, cy = _anchor(W, ax, 0.050)
    m = F.m_poly([(cx - 0.026, cy - 0.034), (cx + 0.026, cy - 0.034), (cx + 0.019, cy + 0.032), (cx - 0.019, cy + 0.032)], smooth=False)
    F.paint(m, '#cfe6ee', shade='#9fc4d4', off=(0.010, 0.0), soft=0.004, width=F.lw * 0.8)
    F.paint(F.m_poly([(cx - 0.022, cy - 0.012), (cx + 0.022, cy - 0.012), (cx + 0.018, cy + 0.028), (cx - 0.018, cy + 0.028)],
                     smooth=False), '#d59a3c', outline=False)
    F.paint(F.m_ell(cx, cy - 0.034, 0.026, 0.006), '#eef6f9', width=F.iw * 0.9)
    return []


def gift(F, W, ax):
    cx, cy = _anchor(W, ax, 0.065)
    _box(F, cx, cy, 0.052, 0.046, '#e2736a', '#bd5149')
    _box(F, cx, cy, 0.010, 0.046, '#f3d27a', width=0.5)
    for s in (-1, 1):
        F.paint(F.m_ell(cx + s * 0.017, cy - 0.055, 0.017, 0.010, s * 0.5), '#f3d27a', width=F.lw * 0.7)
    return []


def flower(F, W, ax):
    cx, cy = _anchor(W, ax, 0.040)
    F.ink([(W[0], W[1] + 0.02), (cx, cy - 0.01), (cx + 0.004, cy - 0.060)], w=F.lw * 1.4, taper=(1, 1))
    for i in range(5):
        a = i * 2 * np.pi / 5
        F.paint(F.m_ell(cx + 0.004 + 0.017 * np.cos(a), cy - 0.066 + 0.017 * np.sin(a), 0.015, 0.015), '#ef7f9c', width=F.lw * 0.6)
    F.paint(F.m_ell(cx + 0.004, cy - 0.066, 0.009, 0.009), '#f3d27a', width=F.lw * 0.6)
    return []


HELD = dict(phone_face=phone_face, paper=paper, envelope=envelope, cup=cup, gift=gift, flower=flower)
for _n, _f in HELD.items():
    P.HELD['l_' + _n] = _f
    P.HELD_REACH['l_' + _n] = 0.11


# ================================================================================================ clothes
def _neck(F, who):
    F.paint(F.m_poly([(-0.022, -0.800), (0.022, -0.800), (0.023, -0.745), (0.0, -0.736), (-0.023, -0.745)]), who['skin'],
            shade=who['skin_sh'], off=(0.012, 0.004))


TORSO_W = [(-0.028, -0.754), (-0.066, -0.746), (-0.092, -0.732), (-0.102, -0.708), (-0.090, -0.680), (-0.076, -0.620),
           (-0.074, -0.560), (-0.088, -0.478), (0.088, -0.478), (0.074, -0.560), (0.076, -0.620), (0.090, -0.680),
           (0.102, -0.708), (0.092, -0.732), (0.066, -0.746), (0.028, -0.754)]


def top(F, who, arms):
    """a plain top; who['collar'] = 'round' | 'shirt' | 'v', who['buttons'] True"""
    C = who['colours']
    _neck(F, who)
    torso = F.paint(F.m_poly(TORSO_W if who['build'] == 'woman' else fam.TORSO_M), C['shirt'], shade=C['shirt_sh'],
                    off=(0.033, 0.0), soft=0.01)
    collar = who.get('collar', 'round')
    if collar == 'round':
        F.paint(F.m_poly([(-0.027, -0.754), (0.027, -0.754), (0.016, -0.734), (0.0, -0.728), (-0.016, -0.734)]), who['skin'],
                shade=who['skin_sh'], off=(0.008, 0.0), width=F.lw * 0.8)
        F.ink([(-0.033, -0.752), (-0.020, -0.728), (0.0, -0.720), (0.020, -0.728), (0.033, -0.752)], w=F.lw * 0.8, taper=(1, 1))
    else:
        F.paint(F.m_poly([(-0.024, -0.756), (0.024, -0.756), (0.0, -0.712)], smooth=False), who['skin'], shade=who['skin_sh'],
                off=(0.006, 0.0), outline=False)
        F.ink([(-0.028, -0.756), (0.0, -0.710), (0.028, -0.756)], w=F.lw, taper=(1, 1))
    if collar == 'shirt':
        for s in (-1, 1):
            F.paint(F.m_poly([(s * 0.030, -0.764), (s * 0.004, -0.716), (s * 0.042, -0.714), (s * 0.048, -0.750)]), C['shirt'],
                    shade=C['shirt_sh'], off=(0.004, 0.0), soft=0.002, width=F.lw * 0.85)
    if who.get('buttons'):
        F.ink([(0.0, -0.710), (0.0, -0.482)], w=F.iw * 0.8, taper=(1, 1))
        for y in (-0.675, -0.620, -0.565, -0.515):
            F.paint(F.m_ell(0.007, y, 0.0040, 0.0040), '#ffffff', width=F.iw * 0.7)
    return torso


def sleeve_long(F, who, k_, s, cap):
    C = who['colours']
    S0, E, W = k_['S0'], k_['E'], k_['W']
    end = W - P.unit(W - E) * 0.016
    r = [0.0265, 0.0252, 0.0215, 0.0180] if who['build'] == 'woman' else [0.0300, 0.0285, 0.0235, 0.0190]
    F.paint(F.m_tube([S0, S0 + (E - S0) * 0.45, E, end], r), C['shirt'], shade=C['shirt_sh'], off=(0.012, 0.004), soft=0.006,
            hide=cap)


def skirt_lower(F, who, legs):
    C = who['colours']; SK, SKS = who['skin'], who['skin_sh']
    for s in (-1, 1):
        g = legs[s]
        F.paint(F.m_tube([(s * 0.042, -0.36), g['ankle']], [0.028, 0.015]), SK, shade=SKS, off=(0.008, 0.0), soft=0.005)
        F.paint(F.m_ell(g['ankle'][0] + s * 0.008, g['ankle'][1] + 0.026, 0.031, 0.022), C['shoe'], shade=C['shoe_sh'],
                off=(0.005, -0.005))
    skirt = F.m_poly([(-0.066, -0.585), (0.066, -0.585), (0.094, -0.50), (0.108, -0.40), (0.118, -0.29), (0.0, -0.275),
                      (-0.118, -0.29), (-0.108, -0.40), (-0.094, -0.50)])
    F.paint(skirt, C['skirt'], shade=C['skirt_sh'], off=(0.030, -0.006), soft=0.012)
    for a, b in ((-0.030, -0.062), (0.030, 0.062)):
        F.ink([(a, -0.54), (a * 1.6, -0.42), (b, -0.292)], w=F.iw * 0.7, taper=(5, 2))


def sit_skirt(F, who, legs):
    C = who['colours']; SK, SKS = who['skin'], who['skin_sh']
    A35_stool(F, C)
    for s in (-1, 1):
        F.paint(F.m_tube([(s * 0.045, -0.40), (s * 0.050, -0.215)], [0.026, 0.016]), SK, shade=SKS, off=(0.008, 0.0), soft=0.005)
        F.paint(F.m_ell(s * 0.056, -0.194, 0.030, 0.021), C['shoe'], shade=C['shoe_sh'], off=(0.005, -0.005))
    skirt = F.m_poly([(-0.064, -0.585), (0.064, -0.585), (0.092, -0.52), (0.122, -0.44), (0.128, -0.365), (0.085, -0.345),
                      (0.0, -0.355), (-0.085, -0.345), (-0.128, -0.365), (-0.122, -0.44), (-0.092, -0.52)])
    F.paint(skirt, C['skirt'], shade=C['skirt_sh'], off=(0.030, -0.008), soft=0.012)


def A35_stool(F, C):
    for x0, x1 in ((-0.082, -0.096), (0.082, 0.096), (0.012, 0.014)):
        F.paint(F.m_tube([(x0, -0.40), (x1, -0.172)], [0.0095, 0.0085]), A35.WOOD_SH, width=F.lw * 0.7)
    F.paint(F.m_ell(0.0, -0.405, 0.125, 0.030), A35.WOOD, shade=A35.WOOD_SH, off=(0.0, -0.012))


for _sl, _sleeve in (('short', fam.short_sleeve), ('long', sleeve_long)):
    P.COSTUMES[f'l_stand_{_sl}'] = dict(lower=P.office_lower, upper=top, sleeve=_sleeve)
    P.COSTUMES[f'l_stool_{_sl}'] = dict(lower=A35.sit_lower, upper=top, sleeve=_sleeve)
    P.COSTUMES[f'l_floor_{_sl}'] = dict(lower=fam.crossed(), upper=top, sleeve=_sleeve)
    P.COSTUMES[f'l_skirt_stand_{_sl}'] = dict(lower=skirt_lower, upper=top, sleeve=_sleeve)
    P.COSTUMES[f'l_skirt_stool_{_sl}'] = dict(lower=sit_skirt, upper=top, sleeve=_sleeve)
# the family on their feet or on a stool, in their own clothes
for _n, _up, _sl in (('bo', fam.bo_upper, fam.short_sleeve), ('me', fam.me_upper, fam.me_sleeve), ('con', fam.con_upper, fam.short_sleeve)):
    P.COSTUMES[f'l_{_n}_stand'] = dict(lower=P.office_lower, upper=_up, sleeve=_sl)
    P.COSTUMES[f'l_{_n}_stool'] = dict(lower=A35.sit_lower, upper=_up, sleeve=_sl)


# ================================================================================================ plain rooms and furniture
def room_shell(c, wall='#f3e3b0', wall_dark='#e6cc8a', floor='#d9a866', floor_dark='#b9854a', floor_y=760, boards=True):
    """a wall and a floor, the floor line at floor_y"""
    rng(c, 900)
    c.fill(rect(-20, -20, 1940, 1100, 0), wall, slop=0)
    c.crayon(c.mask(rect(-20, -20, 1940, floor_y, 0)), wall_dark, pressure=0.45, angle=28)
    c.fill(rect(-20, floor_y, 1940, 1100, 0), floor, slop=0)
    c.crayon(c.mask(rect(-20, floor_y, 1940, 1100, 0)), floor_dark, pressure=0.40, angle=8)
    line(c, [(-20, floor_y), (1940, floor_y)], 7)
    if boards:
        for x in range(-200, 2200, 230):
            line(c, [(960 + (x - 960) * 0.72, floor_y), (960 + (x - 960) * 1.45, 1100)], 3)


def door(c, x, floor, w=230, h=520, colour='#b9793f', shade='#8f5a29'):
    rng(c, 901 + int(x))
    c.shape(rect(x - w / 2 - 18, floor - h - 18, x + w / 2 + 18, floor, 6), '#8b5a37', width=7 * S)
    c.shape(rect(x - w / 2, floor - h, x + w / 2, floor, 4), colour, shade=(shade, 14 * S, 0), width=6 * S)
    for y0, y1 in ((floor - h + 40, floor - h * 0.55), (floor - h * 0.45, floor - 40)):
        c.shape(rect(x - w / 2 + 34, y0, x + w / 2 - 34, y1, 6), colour, width=4 * S)
    c.shape(ell(x + w / 2 - 30, floor - h * 0.48, 12, 12), '#f3d27a', width=3 * S)


def window_day(c, x, y, w=340, h=300, sky='#a9d4f0'):
    """(x, y) its centre"""
    rng(c, 902 + int(x))
    x0, y0, x1, y1 = x - w / 2, y - h / 2, x + w / 2, y + h / 2
    c.shape(rect(x0, y0, x1, y1, 8), '#8b5a37', shade=('#66401f', 8 * S, 8 * S), width=7 * S)
    c.fill(rect(x0 + 18, y0 + 18, x1 - 18, y1 - 18, 2), sky, slop=1)
    c.fill(ell(x0 + w * 0.3, y0 + h * 0.3, 46, 24), '#ffffff', slop=0)
    c.fill(ell(x0 + w * 0.4, y0 + h * 0.34, 40, 22), '#ffffff', slop=0)
    line(c, [(x, y0 + 18), (x, y1 - 18)], 6)
    line(c, [(x0 + 18, y), (x1 - 18, y)], 6)
    c.shape(rect(x0 - 16, y1 - 4, x1 + 16, y1 + 20, 5), '#b9793f', width=5 * S)


def plant(c, x, floor, k_=1.0, pot='#c96f4a', pot_sh='#a5512f'):
    rng(c, 903 + int(x))
    c.shade(ell(x, floor + 4, 80 * k_, 14), '#9a745c', None)
    for i, (dx, dy, a) in enumerate(((-54, -190, -0.7), (0, -240, 0.0), (56, -186, 0.7), (-30, -140, -1.0), (34, -136, 1.0))):
        line(c, [(x, floor - 70 * k_), (x + dx * k_, floor + dy * k_)], 6)
        c.shape(Cartoon.ellipse_pts((x + dx * k_) * S, (floor + dy * k_) * S, 30 * k_ * S, 60 * k_ * S, -np.degrees(a)),
                '#5e9e5a', shade=('#457c46', 8 * S, 6 * S), width=4 * S)
    c.shape(kd([(x - 62 * k_, floor - 92 * k_), (x + 62 * k_, floor - 92 * k_), (x + 44 * k_, floor), (x - 44 * k_, floor)]), pot,
            shade=(pot_sh, 12 * S, 0), width=6 * S)


def shelf(c, x, floor, w=300, h=460, seed=5):
    """a bookcase"""
    rng(c, 904 + int(x))
    r = np.random.default_rng(seed)
    c.shape(rect(x - w / 2, floor - h, x + w / 2, floor, 8), '#a86a37', shade=('#7f4b22', 14 * S, 0), width=7 * S)
    rows = max(2, int(h // 140))
    rh = (h - 30) / rows
    for i in range(rows):
        top_, base = floor - h + 18 + i * rh, floor - h + 18 + (i + 1) * rh - 12
        c.fill(rect(x - w / 2 + 18, top_, x + w / 2 - 18, base, 3), '#5f3a1c', slop=0)
        bx = x - w / 2 + 26
        while bx < x + w / 2 - 56:
            bw, bh = r.uniform(22, 40), r.uniform((base - top_) * 0.55, (base - top_) * 0.92)
            col = ['#e2736a', '#7aa6d8', '#8fbf7a', '#e3b04b', '#c89bd6', '#f4efe2'][r.integers(6)]
            c.shape(rect(bx, base - bh, bx + bw, base, 3), col, width=3 * S)
            bx += bw + r.uniform(2, 10)


def table(c, x, top_y, w=520, floor=None, colour='#b9793f', shade='#8f5a29'):
    """a table seen a little from above; top_y the middle of its top"""
    rng(c, 905 + int(x))
    floor = floor or min(1100, top_y + 230)
    for dx in (-w * 0.42, w * 0.42):
        c.shape(rect(x + dx - 16, top_y + 20, x + dx + 16, floor, 5), shade, width=5 * S)
    c.shape(kd([(x - w * 0.46, top_y - 42), (x + w * 0.46, top_y - 42), (x + w / 2, top_y + 14), (x - w / 2, top_y + 14)]), colour,
            width=7 * S)
    c.shape(rect(x - w / 2, top_y + 14, x + w / 2, top_y + 48, 6), shade, width=6 * S)


def sofa(c, x, floor, w=720, colour='#7aa6d8', shade='#557fb0'):
    rng(c, 906 + int(x))
    c.shade(ell(x, floor + 4, w * 0.56, 22), '#9a745c', None)
    c.shape(rect(x - w / 2, floor - 320, x + w / 2, floor - 90, 50), colour, shade=(shade, 0, 14 * S), width=8 * S)
    c.shape(rect(x - w / 2 + 40, floor - 150, x + w / 2 - 40, floor - 34, 26), colour, shade=(shade, 0, 16 * S), width=7 * S)
    for s in (-1, 1):
        c.shape(rect(x + s * w / 2 - 55, floor - 210, x + s * w / 2 + 55, floor - 24, 40), colour, shade=(shade, 14 * S, 0), width=7 * S)
        c.shape(rect(x + s * w * 0.42 - 16, floor - 30, x + s * w * 0.42 + 16, floor + 4, 4), '#5f3a1c', width=4 * S)
    line(c, [(x, floor - 146), (x, floor - 40)], 4)


def bed(c, x, floor, w=760, cover='#e2736a', cover_sh='#bd5149'):
    """a bed from its foot end: headboard, two pillows, the blanket"""
    rng(c, 907 + int(x))
    c.shade(ell(x, floor + 4, w * 0.55, 24), '#8a7a70', None)
    c.shape(rect(x - w * 0.44, floor - 420, x + w * 0.44, floor - 150, 60), '#a86a37', shade=('#7f4b22', 0, 14 * S), width=8 * S)
    for s in (-1, 1):
        c.shape(rect(x + s * w * 0.20 - 120, floor - 270, x + s * w * 0.20 + 120, floor - 180, 44), '#fdfbf5',
                shade=('#dcd6e2', 0, 10 * S), width=6 * S)
    c.shape(kd([(x - w * 0.43, floor - 200), (x + w * 0.43, floor - 200), (x + w / 2, floor - 40), (x - w / 2, floor - 40)]), cover,
            width=8 * S)
    c.shape(rect(x - w / 2, floor - 40, x + w / 2, floor, 10), cover_sh, width=6 * S)


def frame_picture(c, x, y, w=180, h=130):
    fam.family_photo(c, x, y)


def clock_wall(c, x, y, r=64):
    rng(c, 908 + int(x))
    c.shape(ell(x, y, r, r), '#fdfbf5', width=8 * S)
    for i in range(12):
        a = i * np.pi / 6
        line(c, [(x + 0.76 * r * np.cos(a), y + 0.76 * r * np.sin(a)), (x + 0.86 * r * np.cos(a), y + 0.86 * r * np.sin(a))], 3)
    line(c, [(x, y), (x, y - r * 0.55)], 6)
    line(c, [(x, y), (x + r * 0.38, y + r * 0.10)], 6)
