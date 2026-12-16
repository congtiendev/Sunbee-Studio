"""The company office (D4), the colleagues (D10) and the boss in his black swivel chair (D21). See SHARED.md.
A scene using it: ART_FILES = ['set_office_art.py', 'shared18_art.py'].

  office(c)        wide: the open office (water cooler, money tree, glass door to the street)
  desks(c)         the long desk row with low dividers: after seated people   laptop(c): a lit laptop at x=820
  partitions(c)    a tall cubicle wall in front, for heads popping up (peek)
  corner(c)        medium backdrop of one desk;  desk_front(c): that desk's top, after the seated person
  peach(c)         a plastic peach branch with tinsel in a pot (Tet), before people
  KHOA VY TUAN LAN colleagues;  BOSS BOSS_BACK the boss (posture='stool' = swivel chair)
"""
import numpy as np

from kit import k, kd, rect, ell, rng, line, S, P
import art35 as A35
import lib
import shared10_art as a10
import shared18_art as a18

# ------------------------------------------------------------------ where people go
DESK = dict(size='wide', posture='stool', floor=940, h=720)         # behind desks(c)
DESK_X = (420, 820, 1220)
PEEK = dict(size='wide', posture='stand', floor=940, h=700)         # behind partitions(c)
CORNER = dict(size='medium', posture='stool', floor=1090, h=1150)   # behind desk_front(c), x 500..1150
BOSS_AT = dict(x=1340, size='wide', posture='stool', floor=1009, h=900)      # in bg 'office', before shared10_art.desk


# ================================================================================================ the wide office
def _monitor(c, x, base, w=150, h=104, lit=False):
    c.shape(rect(x - 12, base - 26, x + 12, base - 6, 4), '#4a4e5c', width=4 * S)
    c.shape(rect(x - w * 0.24, base - 10, x + w * 0.24, base + 2, 5), '#3a3d48', width=4 * S)
    c.shape(rect(x - w / 2, base - 24 - h, x + w / 2, base - 24, 12), '#4a4e5c', shade=('#30333d', 12 * S, 4 * S), width=6 * S)
    c.shape(ell(x, base - 24 - h / 2, 11, 11), '#8d93a3', width=3 * S)


def _bottle(c, x, floor):
    """the water cooler"""
    rng(c, 4101)
    c.shade(ell(x, floor + 4, 92, 14), '#a58a72', None)
    c.shape(rect(x - 62, floor - 220, x + 62, floor, 12), '#f4f3ee', shade=('#cdd2d6', 16 * S, 0), width=7 * S)
    c.shape(rect(x - 38, floor - 180, x + 38, floor - 110, 8), '#c9ced6', width=4 * S)
    c.shape(rect(x - 24, floor - 160, x - 6, floor - 142, 4), '#d9342b', width=3 * S)
    c.shape(rect(x + 6, floor - 160, x + 24, floor - 142, 4), '#3f86c4', width=3 * S)
    c.shape(rect(x - 20, floor - 245, x + 20, floor - 215, 6), '#9fd0e8', width=4 * S)
    c.shape(rect(x - 54, floor - 385, x + 54, floor - 240, 30), '#a9dcf2', shade=('#79bbdc', 16 * S, 0), width=7 * S)
    for y in (floor - 340, floor - 300):
        line(c, [(x - 52, y), (x + 52, y)], 4)


def _door(c):
    rng(c, 4102)
    c.shape(rect(1520, 130, 1900, 700, 8), '#7d8794', width=8 * S)
    c.fill(rect(1540, 150, 1880, 700, 0), '#bfe0f2', slop=0)
    # an empty street seen through the glass
    for x0, x1, top, col in ((1540, 1640, 320, '#f0c884'), (1640, 1760, 260, '#e9a07e'), (1760, 1880, 350, '#b9d6a2')):
        c.shape(rect(x0, top, x1, 600, 4), col, width=4 * S)
        for yy in (top + 28, top + 108):
            c.shape(rect(x0 + 22, yy, x1 - 22, yy + 52, 6), '#7fa9c9', width=3 * S)
    c.fill(rect(1540, 600, 1880, 700, 0), '#c9c2b4', slop=0)
    line(c, [(1540, 600), (1880, 600)], 4)
    line(c, [(1710, 130), (1710, 700)], 9)
    for x in (1682, 1738):
        c.shape(rect(x - 6, 400, x + 6, 500, 5), '#e3e6ea', width=4 * S)
    for x0 in (1560, 1730):
        line(c, [(x0, 330), (x0 + 110, 170)], 5)


def office(c):
    rng(c, 4100)
    c.fill(rect(-20, -20, 1940, 1100, 0), '#e8eef0', slop=0)
    c.crayon(c.mask(rect(-20, -20, 1940, 640, 0)), '#d3dee3', pressure=0.45, angle=26)
    c.fill(rect(-20, 660, 1940, 1100, 0), '#c9b197', slop=0)
    c.crayon(c.mask(rect(-20, 660, 1940, 1100, 0)), '#b69a7e', pressure=0.40, angle=8)
    line(c, [(-20, 660), (1940, 660)], 7)
    for x in range(-200, 2200, 230):
        line(c, [(960 + (x - 960) * 0.8, 662), (960 + (x - 960) * 1.4, 1100)], 2.4)
    rng(c, 4103)                                                     # ceiling lamps
    for x in (480, 1180):
        line(c, [(x - 120, -10), (x - 120, 46)], 4)
        line(c, [(x + 120, -10), (x + 120, 46)], 4)
        c.shape(rect(x - 180, 44, x + 180, 82, 16), '#fffbe0', width=5 * S)
    rng(c, 4104)                                                     # windows
    for x0 in (330, 690):
        c.shape(rect(x0, 160, x0 + 290, 430, 6), '#f7f6f1', width=7 * S)
        c.fill(rect(x0 + 16, 176, x0 + 274, 414, 0), '#bfe0f2', slop=0)
        for i in range(5):
            c.shape(rect(x0 + 14, 180 + i * 26, x0 + 276, 196 + i * 26, 4), '#dfe3ea', width=3 * S)
        line(c, [(x0 + 145, 176), (x0 + 145, 414)], 6)
    rng(c, 4105)                                                     # pin board and clock
    c.shape(rect(1060, 190, 1400, 420, 8), '#c99b66', width=7 * S)
    for x, y, col in ((1085, 215, '#fff3a8'), (1185, 228, '#ffd0d6'), (1290, 212, '#cfeec2'), (1120, 320, '#cfe6ff'),
                      (1240, 312, '#fdfbf3')):
        c.shape(rect(x, y, x + 76, y + 74, 3), col, width=3.5 * S)
        line(c, [(x + 14, y + 28), (x + 60, y + 28)], 3)
        line(c, [(x + 14, y + 48), (x + 50, y + 48)], 3)
    c.shape(ell(1455, 210, 44, 44), '#fbf6ec', width=6 * S)
    line(c, [(1455, 210), (1455, 180)], 5)
    line(c, [(1455, 210), (1478, 222)], 6)
    _door(c)
    # the far row of desks
    rng(c, 4106)
    c.shade(ell(820, 700, 640, 16), '#a58a72', None)
    for x in (390, 600, 810, 1020, 1230):
        _monitor(c, x, 570, 112, 78)
    c.shape(rect(240, 566, 1420, 594, 6), '#d9a870', width=5 * S)
    c.shape(rect(252, 594, 1408, 690, 6), '#9fb6c4', shade=('#86a0b0', 0, 14 * S), width=6 * S)
    for x in (540, 830, 1120):
        line(c, [(x, 594), (x, 690)], 5)
    _bottle(c, 130, 790)
    a10._plant(c, 262, 745)


def desks(c):
    """the near desk row, in front of the people sitting at DESK_X"""
    rng(c, 4110)
    c.shade(ell(820, 975, 690, 22), '#8c705a', None)
    for x in (220, 620, 1020, 1420):                                  # low dividers
        c.shape(rect(x - 16, 624, x + 16, 730, 10), '#6f9db3', shade=('#567f95', 8 * S, 0), width=5 * S)
    c.shape(kd([(196, 710), (1444, 710), (1466, 746), (174, 746)]), '#e0b277', width=7 * S)
    c.shape(rect(186, 746, 1454, 966, 8), '#c08a55', shade=('#a06d3c', 0, 30 * S), width=8 * S)
    for x in (620, 1020):
        line(c, [(x, 748), (x, 964)], 7)
    for x in (420, 820, 1220):
        c.shape(rect(x - 130, 780, x + 130, 920, 8), '#cc9862', width=4 * S)
        c.shape(rect(x - 26, 800, x + 26, 814, 6), '#8f5a29', width=3 * S)
    rng(c, 4111)
    for x in (620, 1020):
        _monitor(c, x, 720, 140, 96)
    for x, col in ((262, '#d9342b'), (1330, '#3f86c4')):                # mugs
        c.shape(rect(x, 670, x + 44, 718, 8), col, width=4 * S)
    c.shape(rect(1350, 696, 1420, 718, 4), '#fbfaf5', width=4 * S)


def laptop(c):
    """a laptop with its back to us, standing on desks(c) at x=820 (move with dx)"""
    rng(c, 4112)
    c.shade(ell(820, 726, 126, 12), '#a87a48', None)
    c.shape(kd([(724, 614), (916, 614), (930, 716), (710, 716)]), '#8d93a3', shade=('#6d7382', 16 * S, 4 * S), width=6 * S)
    c.shape(ell(820, 664, 16, 16), '#e9ecf2', width=3 * S)
    c.shape(rect(704, 712, 936, 730, 7), '#c3c8d2', width=5 * S)


def partitions(c):
    """a cubicle wall close to us, its top at y=520; people stand behind it (PEEK) and pop up"""
    rng(c, 4120)
    for i, (x0, x1) in enumerate(((150, 610), (616, 1020), (1026, 1430), (1436, 1850))):
        top = 526 if i % 2 else 516
        c.shape(rect(x0, top, x1, 1130, 14), '#86abbd' if i % 2 else '#7fa3b6', shade=('#6a8fa3', 22 * S, 0), width=8 * S)
        c.shape(rect(x0 - 2, top - 12, x1 + 2, top + 16, 10), '#d5dbe1', width=6 * S)
    rng(c, 4121)
    for x, y, col in ((230, 620, '#fff3a8'), (330, 700, '#ffd0d6'), (760, 640, '#cfeec2'), (1180, 610, '#cfe6ff'),
                      (1260, 720, '#fff3a8'), (1600, 660, '#fdfbf3')):
        c.shape(rect(x, y, x + 84, y + 84, 3), col, width=4 * S)
        line(c, [(x + 16, y + 32), (x + 68, y + 32)], 3.5)
        line(c, [(x + 16, y + 56), (x + 56, y + 56)], 3.5)
        c.fill(ell(x + 42, y + 8, 7, 7), '#d9342b', slop=0)


def peek(actor, t, down=None, up=25, hidden=300):
    """an actor behind partitions(c) stays hidden, pops up at t (and ducks again at `down`)"""
    lerp = lambda a, b, u: a + (b - a) * lib.ease(min(1.0, max(0.0, u)))
    actor.segs.append(('free', actor.shot.t0, t, lambda u: dict(dy=hidden), 1))
    actor.segs.append(('free', t, down or 999.0, lambda u: dict(dy=lerp(hidden, up, u / 0.25)), 1))
    if down:
        actor.segs.append(('free', down, 999.0, lambda u: dict(dy=lerp(up, hidden, u / 0.2)), 1))
    return actor


def peach(c):
    """a plastic peach branch with gold tinsel, its pot standing at (1560, 800)"""
    rng(c, 4130)
    x, y = 1560, 800
    c.shade(ell(x, y + 4, 74, 12), '#a58a72', None)
    stems = ([(x, y - 90), (x - 30, y - 190), (x - 92, y - 270)], [(x, y - 90), (x + 8, y - 230), (x - 8, y - 340)],
             [(x, y - 90), (x + 40, y - 180), (x + 92, y - 250)])
    for p in stems:
        line(c, p, 10, smooth=True)
    r = np.random.default_rng(4131)
    for p in stems:
        for a, b in zip(p, p[1:]):
            for u in (0.35, 0.7, 1.0):
                px, py = a[0] + (b[0] - a[0]) * u + r.uniform(-20, 20), a[1] + (b[1] - a[1]) * u + r.uniform(-14, 14)
                for i in range(5):
                    t = i * 2 * np.pi / 5
                    c.shape(ell(px + 11 * np.cos(t), py + 11 * np.sin(t), 11, 11), '#f48fb0', width=2.4 * S)
                c.fill(ell(px, py, 5, 5), '#ffe58a', slop=0)
    line(c, [(x - 80, y - 250), (x - 40, y - 200), (x + 6, y - 232), (x + 44, y - 188), (x + 84, y - 230)], 5, smooth=True)
    for px, py, col in ((x - 46, y - 190, '#d9342b'), (x + 46, y - 172, '#f2b23a')):
        line(c, [(px, py - 14), (px, py + 12)], 3)
        c.shape(rect(px - 14, py + 10, px + 14, py + 50, 4), col, width=3.5 * S)
    c.shape(kd([(x - 58, y - 96), (x + 58, y - 96), (x + 42, y), (x - 42, y)]), '#3f7f9e', shade=('#2c5f7a', 12 * S, 0),
            width=7 * S)
    c.shape(rect(x - 66, y - 110, x + 66, y - 88, 8), '#57a0bd', width=5 * S)


# ================================================================================================ one desk, medium
def corner(c):
    rng(c, 4140)
    c.fill(rect(-20, -20, 1940, 1100, 0), '#e8eef0', slop=0)
    c.crayon(c.mask(rect(-20, -20, 1940, 560, 0)), '#d3dee3', pressure=0.45, angle=26)
    rng(c, 4141)                                                      # window
    c.shape(rect(90, 90, 520, 470, 8), '#f7f6f1', width=8 * S)
    c.fill(rect(112, 112, 498, 448, 0), '#bfe0f2', slop=0)
    for i in range(6):
        c.shape(rect(108, 118 + i * 38, 502, 140 + i * 38, 5), '#dfe3ea', width=3.5 * S)
    line(c, [(305, 112), (305, 448)], 8)
    rng(c, 4142)                                                      # shelf of binders
    c.shape(rect(1420, 250, 1860, 274, 6), '#9a5f30', width=6 * S)
    x = 1450
    for i, col in enumerate(('#3f7fbf', '#c9453a', '#e3b04b', '#6fae62', '#59606e', '#3f7fbf', '#e3b04b')):
        c.shape(rect(x, 130 + (i % 3) * 10, x + 44, 250, 5), col, width=4 * S)
        x += 50
    rng(c, 4143)                                                      # the cubicle panel behind
    c.shape(rect(-30, 560, 1950, 1130, 10), '#7fa3b6', shade=('#6a8fa3', 0, 26 * S), width=8 * S)
    c.shape(rect(-30, 544, 1950, 578, 8), '#d5dbe1', width=6 * S)
    for x in (480, 1440):
        line(c, [(x, 580), (x, 1100)], 7)
    for x, y, col in ((140, 620, '#fff3a8'), (250, 640, '#ffd0d6'), (1540, 610, '#cfeec2'), (1700, 640, '#cfe6ff')):
        c.shape(rect(x, y, x + 76, y + 76, 3), col, width=4 * S)
        line(c, [(x + 14, y + 30), (x + 62, y + 30)], 3.5)
        line(c, [(x + 14, y + 52), (x + 50, y + 52)], 3.5)


def desk_front(c):
    """the desk in front of the person in corner(c): its top from y=722"""
    rng(c, 4150)
    c.shape(kd([(60, 722), (1860, 722), (1960, 850), (-40, 850)]), '#e0b277', width=8 * S)
    c.shape(rect(-40, 850, 1960, 1140, 8), '#c08a55', shade=('#a06d3c', 0, 34 * S), width=8 * S)
    c.shape(rect(120, 890, 620, 1100, 8), '#cc9862', width=4 * S)
    c.shape(rect(1300, 890, 1800, 1100, 8), '#cc9862', width=4 * S)
    rng(c, 4151)                                                      # keyboard
    c.shade(ell(830, 806, 210, 20), '#b98552', None)
    c.shape(kd([(680, 750), (980, 750), (1006, 804), (654, 804)]), '#e4e7ec', width=6 * S)
    for j, y in enumerate((761, 775, 789)):
        for i in range(10):
            x = 690 - j * 7 + i * (29 + j * 1.4)
            c.fill(rect(x, y, x + 20, y + 8, 2), '#9aa1ad', slop=0)
    rng(c, 4152)                                                      # monitor, its back to us
    c.shade(ell(1540, 806, 140, 18), '#b98552', None)
    c.shape(rect(1516, 720, 1564, 788, 6), '#4a4e5c', width=5 * S)
    c.shape(rect(1456, 778, 1624, 804, 10), '#3a3d48', width=5 * S)
    c.shape(rect(1360, 500, 1720, 738, 18), '#4a4e5c', shade=('#30333d', 22 * S, 8 * S), width=8 * S)
    c.shape(ell(1540, 618, 22, 22), '#8d93a3', width=4 * S)
    rng(c, 4153)                                                      # mug
    c.shade(ell(420, 812, 56, 12), '#b98552', None)
    line(c, [(452, 748), (478, 754), (478, 782), (450, 790)], 8, smooth=True)
    c.shape(rect(388, 732, 456, 812, 10), '#d9342b', shade=('#a8281f', 10 * S, 0), width=6 * S)
    c.shape(ell(422, 734, 33, 9), '#7a4a2a', width=4 * S)
    rng(c, 4154)                                                      # a small money plant
    c.shade(ell(200, 816, 70, 13), '#b98552', None)
    for dx, dy in ((-52, -112), (-24, -150), (8, -122), (38, -158), (56, -106), (-6, -92), (24, -94)):
        line(c, [(200, 762), (200 + dx, 762 + dy)], 5)
        c.shape(ell(200 + dx, 762 + dy, 25, 16, dx), '#5e9c55', width=3.5 * S)
    c.shape(kd([(152, 752), (248, 752), (232, 814), (168, 814)]), '#c9653f', shade=('#a04c2c', 10 * S, 0), width=6 * S)
    rng(c, 4155)                                                      # papers
    c.shade(ell(1180, 808, 100, 12), '#b98552', None)
    for i, col in enumerate(('#e3b04b', '#fbfaf5', '#cfe6ff', '#fbfaf5')):
        c.shape(kd([(1102 + i * 4, 798 - i * 14), (1250 + i * 3, 796 - i * 14), (1254 + i * 3, 812 - i * 14),
                    (1100 + i * 4, 814 - i * 14)]), col, width=4 * S)


# ================================================================================================ D10 the colleagues
def _pony_back(F, who):
    tail = F.m_tube([(0.030, -0.945), (0.088, -0.962), (0.122, -0.915), (0.120, -0.820), (0.100, -0.748)],
                    [0.020, 0.030, 0.032, 0.022, 0.006])
    F.paint(tail, who['hair_c'], shade=who['hair_sh'], off=(0.012, 0.004), soft=0.006)
    F.paint(F.m_poly([(-0.079, -0.86), (-0.083, -0.90), (-0.058, -0.936), (0.0, -0.946), (0.058, -0.936), (0.083, -0.90),
                      (0.079, -0.86), (0.072, -0.815), (-0.072, -0.815)]), who['hair_c'], shade=who['hair_sh'],
            off=(0.012, 0.006))


def _pony_front(F, who, nod):
    fringe = [(-0.078, -0.838), (-0.084, -0.900), (-0.058, -0.942), (0.0, -0.958), (0.058, -0.942), (0.083, -0.900),
              (0.078, -0.838), (0.064, -0.882), (0.040, -0.902), (0.012, -0.906), (-0.022, -0.884), (-0.050, -0.874),
              (-0.068, -0.858)]
    F.paint(F.m_poly(fringe), who['hair_c'], shade=who['hair_sh'], off=(0.010, 0.004), soft=0.006)
    F.ink([(0.026, -0.944), (-0.006, -0.920), (-0.040, -0.894)], w=F.iw * 0.55, taper=(2, 5))
    F.soft(F.m_ell(-0.012, -0.934, 0.026, 0.006, -0.2), who['hair_hi'], 0.003, 0.7)
    F.paint(F.m_ell(0.050, -0.950, 0.017, 0.013, 0.5), '#e8535f', width=F.iw * 0.9)


P.HAIRS['s_off_pony'] = dict(back=_pony_back, front=_pony_front, ears=True)

P.COSTUMES['s_off_tie_stand'] = dict(lower=P.office_lower, upper=a10.shirt, sleeve=a10.long_sleeve)
P.COSTUMES['s_off_tie_stool'] = dict(lower=A35.sit_lower, upper=a10.shirt, sleeve=a10.long_sleeve)

KHOA = lib.man(shirt='#f7f6f1', trousers='#39404f', hair='side_part', sleeve='long')
KHOA = dict(KHOA, tie=True, costume='s_off_tie_stand',
            colours=dict(KHOA['colours'], tie='#3f8f52', tie_sh='#2c6a3b', belt='#2b2228'),
            _p=dict(stand='s_off_tie_stand', stool='s_off_tie_stool', floor='s_off_tie_stool'))
VY = lib.woman(shirt='#e3cba2', trousers='#4b505b', hair='bun', hair_c='#2f211d', sleeve='long')
VY = dict(VY, hair='s_off_pony')
TUAN = lib.man(shirt='#5e86b8', trousers='#4b505b', hair='f_con', glasses=True, sleeve='short', collar='shirt', buttons=True)
LAN = lib.woman(shirt='#b79ad1', trousers='#3f4658', hair='curly_long', hair_c='#4a2c20', sleeve='short')


# ================================================================================================ D21 the boss
def _backrest(F, colour, shade, top=-0.845):
    F.paint(F.m_poly([(-0.150, top + 0.05), (-0.118, top), (0.0, top - 0.008), (0.118, top), (0.150, top + 0.05),
                      (0.142, -0.60), (0.130, -0.42), (-0.130, -0.42), (-0.142, -0.60)]), colour, shade=shade,
            off=(0.030, 0.0), soft=0.008)


def swivel(F, colour, shade):
    """a black swivel chair: tall back, arm rests, a column on a five-star foot"""
    _backrest(F, colour, shade)
    F.ink([(-0.110, -0.815), (-0.118, -0.62), (-0.108, -0.45)], w=F.iw * 1.1, taper=(3, 3))
    F.ink([(0.110, -0.815), (0.118, -0.62), (0.108, -0.45)], w=F.iw * 1.1, taper=(3, 3))
    F.paint(F.m_tube([(0.0, -0.40), (0.0, -0.215)], [0.018, 0.015]), '#8d93a3', width=F.lw * 0.7)
    for x, y in ((-0.135, -0.188), (0.135, -0.188), (-0.066, -0.172), (0.066, -0.172)):
        F.paint(F.m_tube([(0.0, -0.228), (x, y - 0.012)], [0.014, 0.010]), shade, width=F.lw * 0.7)
        F.paint(F.m_ell(x, y, 0.017, 0.015), '#3b3d47', width=F.lw * 0.7)
    F.paint(F.m_poly([(-0.155, -0.435), (0.155, -0.435), (0.150, -0.385), (0.0, -0.375), (-0.150, -0.385)]), colour,
            shade=shade, off=(0.0, -0.012))
    for s in (-1, 1):
        F.paint(F.m_tube([(s * 0.155, -0.42), (s * 0.168, -0.525)], [0.012, 0.012]), shade, width=F.lw * 0.7)
        F.paint(F.m_tube([(s * 0.140, -0.530), (s * 0.188, -0.530)], [0.017, 0.017]), colour, width=F.lw * 0.8)


_boss_sit = a10.sit_man(swivel)


def _boss_back(F, who, arms, legs):
    """from behind: the chair's back hides his back"""
    _boss_sit(F, who, legs)
    torso = a18.boss_upper(F, who, arms)
    C = who['colours']
    F.paint(torso, C['jacket'], shade=C['jacket_sh'], off=(0.03, 0.0), soft=0.01)
    _backrest(F, C['seat'], C['seat_sh'], -0.740)
    for y in (-0.66, -0.55):
        F.ink([(-0.10, y), (0.0, y + 0.012), (0.10, y)], w=F.iw * 1.1, taper=(3, 3))
    return torso


P.COSTUMES['s_off_boss_chair'] = dict(lower=_boss_sit, upper=a18.boss_upper, sleeve=P.suit_sleeve, back=_boss_back)
BOSS = dict(a18.BOSS, colours=dict(a18.BOSS['colours'], seat='#2c2d36', seat_sh='#17181e'),
            _p=dict(stand='s18_boss', stool='s_off_boss_chair', floor='s_off_boss_chair'))
# from behind (actor(..., back=True)): a hair without his glasses on top
BOSS_BACK = dict(BOSS, hair='side_part')
