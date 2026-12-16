"""Scene 25's drawings: over the child's shoulder onto the phone, and the parents caught, seen from above. The family and
the living room are family_art's."""
import numpy as np, cv2
import family_art as fam
from kit import k, kd, rect, ell, rng, line, S, P, Cartoon


def phones_back(F, who):
    """the white headphones round his neck, from behind"""
    white, grey = '#f7f7f5', '#c9ccd4'
    F.paint(F.m_tube([(-0.060, -0.740), (-0.040, -0.762), (0.0, -0.770), (0.040, -0.762), (0.060, -0.740)], [0.011] * 5), white,
            shade=grey, off=(0.003, -0.008), width=F.lw * 0.8)
    for s in (-1, 1):
        F.paint(F.m_ell(s * 0.068, -0.732, 0.022, 0.031, -s * 0.35), white, shade=grey, off=(0.008, 0.004), soft=0.004)


P.COSTUMES['s25_con_back'] = dict(P.COSTUMES['f_con_sit'], back_over=phones_back)


def crown(F, who):
    """the back of his tousled head: two tufts, the swirl at the crown, ragged ends at the nape"""
    for tuft in ([(-0.040, -0.920), (-0.046, -0.966), (-0.012, -0.940)], [(0.010, -0.938), (0.040, -0.970), (0.046, -0.924)]):
        F.paint(F.m_poly(tuft, smooth=False), who['hair_c'], shade=who['hair_sh'], off=(0.006, 0.004), soft=0.003, width=F.lw * 0.7)
    for p in ([(0.004, -0.916), (-0.016, -0.904), (-0.014, -0.884), (0.008, -0.882), (0.018, -0.896)],
              [(-0.052, -0.880), (-0.058, -0.846), (-0.048, -0.818)], [(0.052, -0.880), (0.060, -0.848), (0.052, -0.820)],
              [(-0.020, -0.860), (-0.028, -0.826), (-0.020, -0.800)], [(0.024, -0.862), (0.030, -0.828), (0.022, -0.802)]):
        F.ink(p, w=F.iw * 1.1, taper=(3, 4))
    F.soft(F.m_ell(0.022, -0.912, 0.030, 0.009, 0.35), who['hair_hi'], 0.004, 0.9)
    for x in (-0.040, -0.016, 0.012, 0.038):
        F.paint(F.m_poly([(x - 0.012, -0.800), (x + 0.012, -0.800), (x + 0.003, -0.774)], smooth=False), who['hair_c'],
                width=F.lw * 0.6)


P.HAIRS['s25_con'] = dict(P.HAIRS['f_con'], top=crown)


def tray_small(c):
    fam.tray_base(c, 960, 905, 255, 74)
    fam.rice_bowl(c, 1010, 862, 42)
    fam.rice_cooker(c, 866, 905, 58)
    fam.greens(c, 1035, 928, 92, 34)
    fam.sauce(c, 934, 946, 28)
    fam.rice_bowl(c, 762, 908, 44)
    fam.rice_bowl(c, 1160, 908, 44)


# ------------------------------------------------------------------ over his shoulder: the phone and his two hands
PX0, PY0, PX1, PY1 = 760, 70, 1260, 1190          # the phone's body, stage px
SKIN, SKIN_SH = fam.CON['skin'], fam.CON['skin_sh']


def palms(c):
    rng(c, 2510)
    for s in (-1, 1):
        X = lambda x: 1010 + s * x
        pts = [(X(200), 800), (X(262), 770), (X(306), 800), (X(340), 880), (X(388), 970), (X(500), 1140), (X(240), 1140),
               (X(232), 930)]
        c.shape(kd(pts, 20), SKIN, shade=(SKIN_SH, 14 * S, 8 * S), width=7 * S)


def phone_body(c):
    rng(c, 2511)
    c.shade(rect(PX0 + 30, PY0 + 24, PX1 + 34, PY1, 80), '#8a6a50', None)
    c.shape(rect(PX0, PY0, PX1, PY1, 76), '#2b2c36', shade=('#16171e', 16 * S, 0), width=10 * S)
    c.fill(rect(PX0 + 22, PY0 + 24, PX1 - 22, PY1 - 30, 56), '#fbfaf7', slop=0)
    c.shape(rect(PX1, 300, PX1 + 16, 440, 6), '#2b2c36', width=4 * S)


def thumbs(c):
    """both thumbs resting on the lower edge of the screen, under the rows that matter"""
    rng(c, 2512)
    for s in (-1, 1):
        X = lambda x: 1010 + s * x
        pts = [(X(196), 898), (X(214), 876), (X(240), 878), (X(268), 912), (X(300), 952), (X(338), 990), (X(372), 1060),
               (X(384), 1140), (X(278), 1140), (X(268), 1040), (X(244), 988), (X(204), 930)]
        c.shape(kd(pts, 18), SKIN, shade=(SKIN_SH, 10 * S, 9 * S), width=7 * S)
        line(c, [(X(204), 904), (X(216), 888), (X(234), 891)], 4, smooth=True)
        line(c, [(X(262), 960), (X(276), 950)], 3.5)


# ------------------------------------------------------------------ the parents, from above
CAUGHT = dict(bo=(822, 884, 960), me=(1134, 884, 925))


def room_caught(c):
    fam.wall(c, 340)
    fam.calendar(c, 1440, 60)
    fam.tiles(c, 340, 200)
    fam.tv_shelf(c, 1770, 420, 300, 0.95)
    fam.mat(c, 250, 1700, 450, -10, 1980, 1140)
    for x, floor, h in CAUGHT.values():
        fam.shadow(c, x, floor, h * 0.25, h * 0.045)


def tray_caught(c):
    fam.tray_base(c, 960, 1018, 470, 165)
    fam.rice_bowl(c, 668, 978, 58)
    fam.greens(c, 906, 988, 150, 68)
    fam.sauce(c, 1108, 978, 46)
    fam.rice_cooker(c, 1318, 1030, 80)
    fam.rice_bowl(c, 1110, 1082, 60)
    fam.rice_bowl(c, 640, 1064, 60)


BGS = {'room_mid': fam.room_mid, 'room_caught': room_caught}
LAYERS = dict(fam.FAN_LAYERS, tray_small=tray_small, palms=palms, phone_body=phone_body, thumbs=thumbs, tray_caught=tray_caught)
