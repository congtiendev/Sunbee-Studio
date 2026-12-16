"""The bright clinic room (D16). See SHARED.md. A scene using it: ART_FILES = ['set_clinic_art.py'].
  room(c)          white-blue wall, green-cross door, window, calendar, flowers, two empty waiting chairs
  desk(c)          the doctor's desk, after the two people sitting behind it
  seated(who)      the same person, sitting on a clinic chair (posture='stool') instead of a wooden stool
"""
import numpy as np

from kit import k, kd, rect, ell, rng, line, S, P
import layers1 as L
import shared10_art as a10

WAIT = dict(size='wide', posture='stool', floor=940, h=720)          # on a chair, waiting (x 650..1250)
AT_DESK = dict(size='medium', posture='stool', floor=1090, h=1150)   # behind desk(c), x 640 and 1280
BLUE, BLUE_SH = '#5fa8c9', '#417f9e'


def chair(F, colour=BLUE, shade=BLUE_SH):
    """a waiting-room chair: metal legs, a moulded seat and back"""
    for x0, x1 in ((-0.100, -0.112), (0.100, 0.112)):
        F.paint(F.m_tube([(x0, -0.40), (x1, -0.172)], [0.0110, 0.0095]), '#8d93a3', width=F.lw * 0.7)
    F.paint(F.m_tube([(-0.105, -0.26), (0.105, -0.26)], [0.006, 0.006]), '#8d93a3', width=F.lw * 0.6)
    for x in (-0.088, 0.088):
        F.paint(F.m_tube([(x, -0.42), (x, -0.57)], [0.010, 0.010]), '#8d93a3', width=F.lw * 0.6)
    F.paint(F.m_poly([(-0.142, -0.690), (-0.120, -0.718), (0.120, -0.718), (0.142, -0.690), (0.136, -0.545), (0.110, -0.525),
                      (-0.110, -0.525), (-0.136, -0.545)]), colour, shade=shade, off=(0.018, 0.004), soft=0.006)
    F.paint(F.m_poly([(-0.145, -0.432), (0.145, -0.432), (0.142, -0.385), (0.0, -0.376), (-0.142, -0.385)]), colour,
            shade=shade, off=(0.0, -0.012))


def _skirt_lower(F, who, legs):
    C = who['colours']; SK, SKS = who['skin'], who['skin_sh']
    chair(F, C['seat'], C['seat_sh'])
    for s in (-1, 1):
        F.paint(F.m_tube([(s * 0.045, -0.40), (s * 0.050, -0.215)], [0.026, 0.016]), SK, shade=SKS, off=(0.008, 0.0),
                soft=0.005)
        F.paint(F.m_ell(s * 0.056, -0.194, 0.030, 0.021), C['shoe'], shade=C['shoe_sh'], off=(0.005, -0.005))
    skirt = F.m_poly([(-0.064, -0.585), (0.064, -0.585), (0.092, -0.52), (0.122, -0.44), (0.128, -0.365), (0.085, -0.345),
                      (0.0, -0.355), (-0.085, -0.345), (-0.128, -0.365), (-0.122, -0.44), (-0.092, -0.52)])
    F.paint(skirt, C['skirt'], shade=C['skirt_sh'], off=(0.030, -0.008), soft=0.012)


_sit = a10.sit_man(chair)


def seated(who):
    """`who` on a clinic chair: use the result in shot.actor(..., posture='stool')"""
    orig = who['_p'].get('stool') or who['costume']
    base = P.COSTUMES[orig]
    name = 's_clin_' + orig
    skirt = 'skirt' in orig
    P.COSTUMES[name] = dict(lower=_skirt_lower if skirt else _sit, upper=base['upper'], sleeve=base['sleeve'])
    colours = dict(who['colours'], seat=BLUE, seat_sh=BLUE_SH)
    colours.setdefault('skirt', colours.get('trousers'))
    colours.setdefault('skirt_sh', colours.get('trousers_sh'))
    return dict(who, colours=colours, _p=dict(who['_p'], stool=name))


def _empty_chair(c, x, floor, h):
    c.shade(ell(x, floor + 4, 0.17 * h, 0.022 * h), '#8fa9ad', None)
    F = L.fig(c, x, floor + 0.17 * h, h, 6.0, 3.6)
    F.begin()
    chair(F)
    F.finish()


def room(c):
    rng(c, 4200)
    c.fill(rect(-20, -20, 1940, 1100, 0), '#eef7f8', slop=0)
    c.crayon(c.mask(rect(-20, -20, 1940, 470, 0)), '#dcedf0', pressure=0.45, angle=26)
    c.fill(rect(-20, 470, 1940, 720, 0), '#c3e3e4', slop=0)
    line(c, [(-20, 470), (1940, 470)], 6)
    c.fill(rect(-20, 720, 1940, 1100, 0), '#d8dfe0', slop=0)
    line(c, [(-20, 720), (1940, 720)], 7)
    for x in range(-200, 2200, 210):
        line(c, [(960 + (x - 960) * 0.8, 722), (960 + (x - 960) * 1.4, 1100)], 2.4)
    for y in (800, 910):
        line(c, [(-20, y), (1940, y)], 2.4)
    rng(c, 4201)                                                      # the door with a green cross
    c.shape(rect(1462, 146, 1798, 724, 8), '#8fb8c2', width=8 * S)
    c.shape(rect(1486, 170, 1774, 720, 6), '#f7f9f8', shade=('#d8e2e3', 20 * S, 0), width=6 * S)
    c.shape(ell(1630, 300, 82, 82), '#ffffff', width=6 * S)
    c.shape(kd([(1608, 244), (1652, 244), (1652, 278), (1686, 278), (1686, 322), (1652, 322), (1652, 356), (1608, 356),
                (1608, 322), (1574, 322), (1574, 278), (1608, 278)]), '#3fa56b', width=5 * S)
    c.shape(rect(1512, 452, 1566, 468, 7), '#8d93a3', width=4 * S)
    rng(c, 4202)                                                      # window with a curtain
    c.shape(rect(230, 130, 640, 430, 8), '#f7f6f1', width=8 * S)
    c.fill(rect(252, 152, 618, 408, 0), '#bfe4f6', slop=0)
    for x, y, r in ((300, 400, 62), (382, 408, 46), (584, 402, 56)):
        c.shape(ell(x, y - 24, r, r * 0.7), '#8fbf7a', width=4 * S)
    line(c, [(435, 152), (435, 408)], 8)
    c.shape(k([(210, 118), (300, 118), (288, 240), (322, 440), (210, 448)]), '#a9d6c4', width=6 * S)
    c.shape(rect(204, 108, 666, 130, 8), '#8d93a3', width=4 * S)
    rng(c, 4203)                                                      # wall calendar
    c.shape(rect(880, 180, 1060, 390, 10), '#ffffff', width=6 * S)
    c.fill(rect(886, 186, 1054, 238, 4), '#3fa56b', slop=0)
    line(c, [(886, 238), (1054, 238)], 4)
    for x in (920, 1020):
        c.shape(ell(x, 180, 8, 14), '#8d93a3', width=3 * S)
    for j in range(4):
        for i in range(5):
            x, y = 898 + i * 31, 254 + j * 31
            c.shape(rect(x, y, x + 21, y + 21, 3), '#ffd0d6' if (i, j) == (2, 1) else '#eef3f4', width=2.4 * S)
    rng(c, 4204)                                                      # side table with flowers
    c.shade(ell(130, 786, 120, 16), '#8fa9ad', None)
    for x in (62, 186):
        c.shape(rect(x, 650, x + 18, 786, 4), '#8d93a3', width=4 * S)
    c.shape(rect(34, 628, 234, 658, 10), '#f7f9f8', width=6 * S)
    for dx, top, col in ((-44, 470, '#f48fb0'), (-6, 440, '#ffd23f'), (38, 480, '#f48fb0'), (16, 510, '#ffffff')):
        line(c, [(134, 580), (134 + dx, top)], 5)
        for i in range(5):
            t = i * 2 * np.pi / 5
            c.shape(ell(134 + dx + 14 * np.cos(t), top + 14 * np.sin(t), 13, 13), col, width=2.8 * S)
        c.fill(ell(134 + dx, top, 8, 8), '#e8862a', slop=0)
    c.shape(k([(108, 560), (160, 560), (154, 580), (176, 604), (166, 628), (102, 628), (92, 604), (114, 580)]), '#8ab7c9',
            width=6 * S)
    rng(c, 4205)
    for x in (340, 510):
        _empty_chair(c, x, 780, 520)


def desk(c):
    """the desk in front of two seated people: top from y=724, a vase of flowers in the middle"""
    rng(c, 4210)
    c.shade(ell(960, 1040, 720, 30), '#8fa9ad', None)
    c.shape(kd([(350, 724), (1570, 724), (1630, 820), (290, 820)]), '#f1ddba', width=8 * S)
    c.shape(rect(300, 820, 1620, 1050, 8), '#d9b98a', shade=('#bd9a6a', 0, 30 * S), width=8 * S)
    c.shape(rect(370, 860, 900, 1010, 8), '#e5c99c', width=4 * S)
    c.shape(rect(1020, 860, 1550, 1010, 8), '#e5c99c', width=4 * S)
    rng(c, 4211)
    c.shade(ell(960, 772, 60, 11), '#cdb289', None)
    for dx, top, col in ((-36, 628, '#f48fb0'), (2, 600, '#ffd23f'), (38, 636, '#ffffff')):
        line(c, [(960, 712), (960 + dx, top)], 5)
        for i in range(5):
            t = i * 2 * np.pi / 5
            c.shape(ell(960 + dx + 12 * np.cos(t), top + 12 * np.sin(t), 11, 11), col, width=2.6 * S)
        c.fill(ell(960 + dx, top, 7, 7), '#e8862a', slop=0)
    c.shape(k([(942, 694), (978, 694), (974, 710), (996, 732), (988, 772), (932, 772), (924, 732), (946, 710)]), '#8ab7c9',
            width=5 * S)
    rng(c, 4212)                                                      # a clipboard and a pen
    c.shape(kd([(690, 748), (834, 744), (852, 804), (684, 810)]), '#8a5a37', width=5 * S)
    c.shape(kd([(704, 754), (822, 751), (836, 798), (698, 803)]), '#fdfbf3', width=4 * S)
    for y in (766, 778, 790):
        line(c, [(720, y), (806, y - 2)], 3)
    line(c, [(866, 760), (892, 800)], 9)
