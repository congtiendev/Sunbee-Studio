"""Shared set for Tết at the grandparents' house (scenes 27, 28, 30, 57) and the relatives.

A scene using it: ART_FILES = ['set_tet_art.py', 'shared24_art.py'].
  room(c)            the whole wall: altar, red couplets (words: couplets(shot)), clock, wooden bench, vase
  blossoms(shot)     pink peach branches in the vase of room() (add right after the shot, before people)
  mat(c), feast(c)   the reed mat (before people) and the round feast tray (after people); TRAY = its centre
  corner(c)          clock + bench + vase seen close, for a blurred backdrop behind one person
  pendulum(shot)     swings the clock of room()
  CO, CHU, DI, BAC, HOST_FLOOR   people for shot.actor(...); posture='floor' round the tray
Seating used in scene 27 (wide): BAC x=215, CHU 540, CO 960, DI 1340 at floor≈900, HOST_FLOOR x=1710 at floor≈1010.
"""
from math import sin, pi, cos

from PIL import Image, ImageDraw

import kit
from kit import k, kd, rect, ell, rng, line, S, P
import lib
import shared24_art as a24

TRAY = (900, 925)

# ------------------------------------------------------------------ the room
def _vase(c, x, y, s=1.0):
    rng(c, 2702)
    c.shade(ell(x, y + 4, 100 * s, 18 * s), '#a9764b', None)
    body = k([(x - 34 * s, y - 225 * s), (x + 34 * s, y - 225 * s), (x + 28 * s, y - 185 * s), (x + 86 * s, y - 120 * s),
              (x + 80 * s, y - 55 * s), (x + 48 * s, y), (x - 48 * s, y), (x - 80 * s, y - 55 * s), (x - 86 * s, y - 120 * s),
              (x - 28 * s, y - 185 * s)])
    c.shape(body, '#3f7f9e', shade=('#2c5f7a', 16 * S, 4 * S), width=7 * S)
    c.shape(ell(x, y - 225 * s, 44 * s, 11 * s), '#57a0bd', width=5 * S)
    c.shape(ell(x, y - 105 * s, 34 * s, 34 * s), '#e9f2ee', width=4 * S)
    for i in range(5):
        a = i * 2 * pi / 5
        c.fill(ell(x + 15 * s * cos(a), y - 105 * s + 15 * s * sin(a), 9 * s, 9 * s), '#e88aa6', slop=0)


def _scroll(c, x, y0=110, y1=520):
    rng(c, 2703 + int(x))
    c.shape(rect(x - 52, y0, x + 52, y1, 8), '#c8332b', shade=('#a4251f', 10 * S, 3 * S), width=6 * S)
    c.shape(rect(x - 62, y0 - 16, x + 62, y0 + 6, 9), '#e8b23c', width=5 * S)
    c.shape(rect(x - 62, y1 - 6, x + 62, y1 + 16, 9), '#e8b23c', width=5 * S)
    line(c, [(x - 40, y0 + 18), (x - 40, y1 - 18)], 4)
    line(c, [(x + 40, y0 + 18), (x + 40, y1 - 18)], 4)


def _candle(c, x, y):
    rng(c, 2704 + int(x))
    c.shape(rect(x - 20, y - 14, x + 20, y, 6), '#e8b23c', width=4 * S)
    c.shape(rect(x - 11, y - 88, x + 11, y - 12, 6), '#d8473b', width=4 * S)
    c.shape(k([(x, y - 124), (x + 11, y - 102), (x, y - 90), (x - 11, y - 102)]), '#ffc93c', width=3 * S)


def _altar(c):
    rng(c, 2705)
    c.shade(ell(960, 735, 270, 24), '#b98553', None)
    c.shape(rect(730, 440, 1190, 730, 10), '#7a3f27', shade=('#5c2d1b', 22 * S, 6 * S), width=8 * S)
    c.shape(rect(708, 410, 1212, 450, 10), '#93502f', width=7 * S)
    for x0 in (756, 975):
        c.shape(rect(x0, 478, x0 + 190, 690, 8), '#8c4a2e', width=5 * S)
        c.shape(ell(x0 + 95, 584, 46, 46), '#d9a441', width=4 * S)
        c.shape(ell(x0 + 95, 584, 22, 22), '#7a3f27', width=3 * S)
    # five fruits
    rng(c, 2706)
    c.shape(kd([(770, 395), (900, 395), (880, 412), (790, 412)]), '#c8332b', width=5 * S)
    for x, y, rx, ry, col in ((797, 375, 27, 25, '#f08a2c'), (873, 376, 27, 24, '#f2c230'), (835, 368, 36, 30, '#8fb84a'),
                              (815, 340, 24, 23, '#d8473b'), (856, 342, 24, 22, '#f08a2c')):
        c.shape(ell(x, y, rx, ry), col, width=4 * S)
    for dx in (-22, 0, 22):
        c.shape(k([(835 + dx - 9, 320), (835 + dx * 1.7, 296), (835 + dx + 9, 320), (835 + dx, 328)]), '#f2cf3a',
                width=3 * S)
    # two banh chung, stacked
    a24._banh(c, 1035, 352, 100, 62, 2707)
    a24._banh(c, 1045, 296, 82, 54, 2708)
    # incense pot
    rng(c, 2709)
    for x in (944, 960, 976):
        line(c, [(960, 385), (x, 300)], 4)
    c.shape(k([(925, 372), (995, 372), (988, 408), (960, 412), (932, 408)]), '#d9a441', width=5 * S)
    _candle(c, 738, 412)
    _candle(c, 1185, 412)


def _clock(c, x=1590, y=200, s=1.0):
    rng(c, 2710)
    c.shape(rect(x - 70 * s, y - 120 * s, x + 70 * s, y + 215 * s, 22 * s), '#8a4a2b', shade=('#69341d', 12 * S, 4 * S),
            width=7 * S)
    c.shape(k([(x - 82 * s, y - 112 * s), (x, y - 168 * s), (x + 82 * s, y - 112 * s), (x, y - 104 * s)]), '#9b5833',
            width=6 * S)
    c.shape(ell(x, y - 45 * s, 52 * s, 52 * s), '#fdf3da', width=6 * S)
    line(c, [(x, y - 45 * s), (x, y - 82 * s)], 6)
    line(c, [(x, y - 45 * s), (x + 24 * s, y - 36 * s)], 7)
    c.shape(rect(x - 44 * s, y + 30 * s, x + 44 * s, y + 190 * s, 14 * s), '#f4d58d', width=5 * S)


def _pend(c, x, y, s):
    rng(c, 2711)
    line(c, [(x, y + 36 * s), (x, y + 140 * s)], 6)
    c.shape(ell(x, y + 148 * s, 24 * s, 24 * s), '#e8b23c', width=5 * S)


def _bench(c, x0, x1, seat=650):
    rng(c, 2712 + int(x0))
    c.shade(ell((x0 + x1) / 2, seat + 118, (x1 - x0) / 2, 22), '#b98553', None)
    for x in (x0 + 30, x1 - 62):
        c.shape(rect(x, seat + 20, x + 32, seat + 112, 8), '#6b3420', width=5 * S)
    c.shape(rect(x0 + 16, seat - 180, x1 - 16, seat - 148, 14), '#93502f', width=6 * S)
    n = max(3, int((x1 - x0 - 60) // 62))
    w = (x1 - x0 - 60) / n
    for i in range(n):
        xa = x0 + 30 + i * w
        c.shape(rect(xa + 10, seat - 152, xa + w - 10, seat - 6, 10), '#8c4a2e', width=4 * S)
    for x in (x0, x1 - 34):
        c.shape(rect(x, seat - 110, x + 34, seat + 40, 14), '#93502f', width=6 * S)
    c.shape(rect(x0, seat - 12, x1, seat + 34, 14), '#a65a34', shade=('#7a3f27', 10 * S, 4 * S), width=7 * S)


def _teaset(c, x, y):
    rng(c, 2713)
    c.shape(ell(x, y, 92, 16), '#c8332b', width=5 * S)
    c.shape(k([(x - 44, y - 46), (x - 20, y - 68), (x + 14, y - 66), (x + 36, y - 40), (x + 24, y - 6), (x - 30, y - 6)]),
            '#e9f2ee', width=5 * S)
    line(c, [(x + 32, y - 36), (x + 62, y - 56)], 9)
    c.shape(ell(x - 4, y - 70, 14, 9), '#3f7f9e', width=4 * S)
    for dx in (-68, 66):
        c.shape(kd([(x + dx - 14, y - 26), (x + dx + 14, y - 26), (x + dx + 9, y - 6), (x + dx - 9, y - 6)]), '#e9f2ee',
                width=4 * S)


def room(c):
    rng(c, 2700)
    c.fill(rect(-20, -20, 1940, 1100, 0), '#f6d98f', slop=0)
    c.fill(rect(-20, 560, 1940, 1100, 0), '#eec574', slop=0)
    line(c, [(-20, 560), (1940, 560)], 5)
    c.fill(rect(-20, 735, 1940, 1100, 0), '#c98c58', slop=0)
    line(c, [(-20, 735), (1940, 735)], 7)
    for i in range(-2, 12):
        line(c, [(i * 200 + 60, 740), (i * 250 - 300, 1100)], 3)
    line(c, [(-20, 850), (1940, 850)], 3)
    # warm lamp high on the wall
    rng(c, 2701)
    line(c, [(420, -10), (420, 60)], 5)
    c.shape(k([(375, 105), (392, 66), (448, 66), (465, 105), (420, 116)]), '#e8b23c', width=5 * S)
    c.shape(ell(420, 122, 20, 16), '#fff0b0', width=4 * S)
    _scroll(c, 640)
    _scroll(c, 1280)
    _clock(c)
    _bench(c, 1380, 1885)
    _teaset(c, 1795, 632)
    _altar(c)
    _bench(c, 350, 640)
    _vase(c, 195, 750, 1.05)


def pendulum(shot, x=1590, y=200, s=1.0):
    """The swinging weight of the clock drawn by room() / corner()."""
    def fn(c):
        _pend(c, x, y, s)
    # a layer's picture is kept under its function's name, so the name carries the place
    fn.__name__ = fn.__qualname__ = 'tet_pendulum_%d_%d_%d' % (x, y, s * 100)
    shot.layer(fn, about=(x, y + 30 * s), anim=lambda t: dict(deg=9 * sin(t * pi * 1.4)))


def blossoms(shot, x=195, y=525, k_=1.0):
    """Peach branches standing in the vase (shared24_art._branch, whose stem ends at 1340, 210)."""
    for deg, kk in ((100, 0.86), (138, 1.0), (172, 0.72), (62, 0.6)):
        shot.layer(a24._branch, dx=x - 1340, dy=y - 210, k=kk * k_, deg=deg, about=(1340, 210))


def _word(text, px, fill='#ffd766'):
    f = kit.F_BIG(px)
    im = Image.new('RGBA', (int(px * 4.5), int(px * 1.8)), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.text((im.width / 2, im.height / 2), text, font=f, fill=fill, anchor='mm', stroke_width=max(2, px // 14),
           stroke_fill='#7a1a14')
    return im


_COUPLET = None


def couplets(shot, z=1.0, about=(960, 540)):
    """Gold words on the two red scrolls; z/about match a scaled room layer."""
    global _COUPLET
    if _COUPLET is None:
        _COUPLET = [(x, 172 + 90 * i, _word(w, 32)) for x, words in ((640, ('AN', 'KHANG', 'PHÚC')),
                                                                     (1280, ('VẠN', 'SỰ', 'LỘC')))
                    for i, w in enumerate(words)]

    def fn(img, t, s):
        for x, y, pic in _COUPLET:
            px = about[0] + (x - about[0]) * z
            py = about[1] + (y - about[1]) * z
            kit.stamp_on(img, pic, px * s, py * s, z, 0)
    shot.draw(fn)


# ------------------------------------------------------------------ mat and feast
def mat(c):
    rng(c, 2720)
    path = kd([(130, 790), (1790, 790), (1930, 1100), (-10, 1100)])
    c.shape(path, '#dcb768', width=7 * S)
    for i in range(1, 9):
        y = 790 + i * 34
        line(c, [(128 - i * 17, y), (1792 + i * 17, y)], 2.5)
    line(c, [(165, 812), (1755, 812)], 9)


def _bowl(c, x, y, s=1.0):
    c.shape(k([(x - 40 * s, y - 16 * s), (x + 40 * s, y - 16 * s), (x + 26 * s, y + 22 * s), (x, y + 27 * s),
               (x - 26 * s, y + 22 * s)]), '#f4f1ea', width=4 * S)
    c.shape(ell(x, y - 16 * s, 40 * s, 11 * s), '#ffffff', width=4 * S)


def _plate(c, x, y, rx, ry):
    c.shape(ell(x, y, rx, ry), '#f4f1ea', shade=('#cfd6da', 8 * S, 3 * S), width=5 * S)
    line(c, [(x - rx * 0.62, y + ry * 0.55), (x + rx * 0.62, y + ry * 0.55)], 4)


def _chicken(c, x, y):
    rng(c, 2722)
    _plate(c, x, y, 150, 48)
    c.shape(k([(x - 96, y - 20), (x - 66, y - 76), (x + 6, y - 92), (x + 72, y - 66), (x + 102, y - 24), (x + 68, y + 8),
               (x - 60, y + 10)]), '#f2b93f', shade=('#d79322', 14 * S, 6 * S), width=6 * S)
    c.shape(k([(x - 78, y - 50), (x - 98, y - 108), (x - 72, y - 134), (x - 46, y - 112), (x - 52, y - 66)]), '#f2b93f',
            width=5 * S)
    c.shape(ell(x - 74, y - 138, 17, 12), '#d8473b', width=3 * S)
    c.shape(kd([(x - 94, y - 118), (x - 128, y - 108), (x - 94, y - 100)]), '#e8862a', width=3 * S)
    c.fill(ell(x - 76, y - 115, 5, 5), '#2a1d19', slop=0)
    c.shape(k([(x + 6, y - 40), (x + 56, y - 46), (x + 82, y - 14), (x + 40, y - 2), (x + 4, y - 16)]), '#e6a62f',
            width=4 * S)


def _gio(c, x, y):
    rng(c, 2723)
    _plate(c, x, y, 118, 40)
    for i, (dx, dy) in enumerate(((-62, -8), (-20, -18), (24, -14), (64, -4), (-34, 8), (12, 10))):
        c.shape(ell(x + dx, y + dy, 36, 20), '#f3cbbd', width=4 * S)
        c.fill(ell(x + dx - 8, y + dy - 3, 4, 3), '#c98f86', slop=0)
        c.fill(ell(x + dx + 10, y + dy + 4, 3, 3), '#c98f86', slop=0)


def _cut_banh(c, x, y):
    rng(c, 2724)
    _plate(c, x, y, 112, 38)
    for dx, dy in ((-62, -28), (4, -38), (-30, -8), (38, -14)):
        c.shape(rect(x + dx - 4, y + dy - 6, x + dx + 56, y + dy + 30, 9), '#4f7f3a', width=4 * S)
        c.shape(rect(x + dx + 5, y + dy + 1, x + dx + 47, y + dy + 22, 6), '#eef0c2', width=3 * S)
        c.fill(ell(x + dx + 26, y + dy + 12, 11, 6), '#e9c053', slop=0)


def _pickles(c, x, y):
    rng(c, 2725)
    c.shape(ell(x, y, 76, 28), '#8ab7c9', width=5 * S)
    for dx, dy in ((-36, -6), (-8, -14), (22, -8), (44, 0), (-18, 6), (12, 8)):
        c.shape(ell(x + dx, y + dy, 17, 12), '#fbf4f0', width=3 * S)
        line(c, [(x + dx - 5, y + dy - 4), (x + dx + 5, y + dy + 4)], 3)


def feast(c):
    x, y = TRAY
    rng(c, 2721)
    c.shade(ell(x + 10, y + 70, 590, 110), '#b08c48', None)
    c.shape(ell(x, y + 24, 570, 122), '#8c4a2e', width=8 * S)
    c.shape(ell(x, y, 570, 120), '#c4773f', width=8 * S)
    c.shape(ell(x, y, 525, 100), '#d8975a', width=4 * S)
    for dx, dy in ((-400, -40), (-190, -72), (170, -70), (390, -46), (-455, 24), (455, 20)):
        _bowl(c, x + dx, y + dy, 0.95)
    for dx in (-355, 345):
        line(c, [(x + dx, y - 14), (x + dx + 92, y - 40)], 6)
        line(c, [(x + dx + 6, y + 2), (x + dx + 98, y - 26)], 6)
    _cut_banh(c, x - 30, y - 42)
    _chicken(c, x - 250, y + 30)
    _gio(c, x + 230, y + 26)
    _pickles(c, x + 20, y + 50)
    for dx in (-90, 112, 415):
        rng(c, 2726 + dx)
        c.shape(kd([(x + dx - 14, y + 40), (x + dx + 14, y + 40), (x + dx + 9, y + 66), (x + dx - 9, y + 66)]), '#eaf4f6',
                width=4 * S)


# ------------------------------------------------------------------ the corner (blurred backdrop)
def corner(c):
    rng(c, 2730)
    c.fill(rect(-20, -20, 1940, 1100, 0), '#f6d98f', slop=0)
    c.fill(rect(-20, 700, 1940, 1100, 0), '#eabd6b', slop=0)
    line(c, [(-20, 700), (1940, 700)], 8)
    _clock(c, 330, 280, 1.35)
    _pend(c, 330, 280, 1.35)
    _bench(c, 560, 1420, 830)
    _teaset(c, 900, 810)
    rng(c, 2731)
    c.shape(ell(1140, 790, 110, 26), '#c8332b', width=5 * S)
    for i, col in enumerate(('#f08a2c', '#8fb84a', '#e88aa6', '#f2c230', '#d8473b', '#8fb84a')):
        c.shape(ell(1070 + i * 28, 770 - (i % 2) * 18, 24, 17), col, width=3 * S)
    _vase(c, 1640, 900, 1.8)


# ------------------------------------------------------------------ people
def _hex(rgb):
    return '#%02x%02x%02x' % rgb


def _curls(fig, pts, colour):
    m = None
    for u, v, r in pts:
        e = fig.m_ell(u, v, r, r)
        m = e if m is None else (m | e)
    fig.paint(m, colour)


def _curly_back(fig, who):
    pts = [(0.082 * cos(a * pi / 180), -0.862 + 0.074 * sin(a * pi / 180), 0.031) for a in range(150, 391, 24)]
    pts += [(0, -0.875, 0.082), (-0.06, -0.805, 0.026), (0.06, -0.805, 0.026)]
    _curls(fig, pts, who['hair_c'])


def _curly_front(fig, who, t):
    pts = [(-0.066, -0.908, 0.027), (-0.034, -0.928, 0.028), (0.0, -0.934, 0.028), (0.034, -0.928, 0.028),
           (0.066, -0.908, 0.027)]
    _curls(fig, pts, who['hair_c'])
    for side in (-1, 1):
        _curls(fig, [(side * 0.082, -0.885, 0.022), (side * 0.086, -0.853, 0.02), (side * 0.083, -0.823, 0.019)],
               who['hair_c'])
    for u, v in ((-0.04, -0.93), (0.012, -0.938), (0.052, -0.915)):
        fig.paint(fig.m_ell(u, v, 0.009, 0.006), who['hair_hi'])


P.HAIRS['s27_curly'] = {'back': _curly_back, 'front': _curly_front, 'top': lambda fig, who: None, 'ears': False}


def _neck(arms):
    a, b = arms[-1]['S'], arms[1]['S']
    return float(a[0] + b[0]) / 2, float(a[1] + b[1]) / 2 - 0.012


def _aodai_upper(fig, who, arms):
    torso = P.COSTUMES['l_floor_long']['upper'](fig, who, arms)     # the sleeves are clipped against this mask
    u, v = _neck(arms)
    fig.paint(fig.m_poly([(u - 0.034, v - 0.022), (u + 0.034, v - 0.022), (u + 0.04, v + 0.006), (u, v + 0.02),
                          (u - 0.04, v + 0.006)]), who['colours']['shirt_sh'])
    fig.ink([(u, v + 0.02), (u + 0.035, v + 0.05), (u + 0.07, v + 0.095)])
    for i in range(3):
        fig.paint(fig.m_ell(u + 0.018 + i * 0.022, v + 0.036 + i * 0.027, 0.006, 0.006), '#f2c23a')
    if who.get('gold'):
        for i in range(9):
            a = (i / 8 - 0.5) * 2
            fig.paint(fig.m_ell(u + a * 0.05, v + 0.012 + (1 - a * a) * 0.048, 0.01, 0.01), '#f7c531')
        fig.paint(fig.m_ell(u, v + 0.078, 0.017, 0.019), '#f7c531')
    return torso


def _aodai(lower):
    base = P.COSTUMES[lower]
    return {'lower': base['lower'], 'upper': _aodai_upper, 'sleeve': P.COSTUMES['l_floor_long']['sleeve']}


P.COSTUMES['s27_aodai_floor'] = _aodai('l_floor_long')
P.COSTUMES['s27_aodai_stand'] = _aodai('l_skirt_stand_long')
P.COSTUMES['s27_aodai_stool'] = _aodai('l_skirt_stool_long')
_AODAI = {'floor': 's27_aodai_floor', 'stand': 's27_aodai_stand', 'stool': 's27_aodai_stool'}


def _aodai_person(colour, shade, hair, hair_c, gold=False, glasses=False, legs='#efe4d2', legs_sh='#cfc1a8'):
    who = lib.woman(shirt=colour, trousers=legs, hair='bun', hair_c=hair_c, sleeve='long', glasses=glasses, skirt=colour)
    who = dict(who)
    who['colours'] = dict(who['colours'], shirt_sh=shade, skirt=colour, skirt_sh=shade, trousers_sh=legs_sh,
                          seat=colour, seat_sh=shade)
    who.update(hair=hair, gold=gold, costume=_AODAI['stand'], _p=dict(_AODAI))
    return who


CO = _aodai_person('#8e1f33', '#6c1426', 's27_curly', '#8a3324', gold=True)
CO.update(hair_sh='#5e2015', hair_hi='#b9553c')
DI = _aodai_person('#2f7f9b', '#225f76', 'bun', '#2f211d')
CHU = lib.man(shirt='#9a6a45', trousers='#4b505b', hair='side_part', sleeve='long', collar='round')
BAC = lib.man(shirt='#6f8356', trousers='#55504a', hair='slick', hair_c='#c4c0bb', glasses=True, sleeve='long',
              collar='shirt', buttons=True)

P.COSTUMES['s27_host_floor'] = {'lower': P.COSTUMES['l_floor_long']['lower'], 'upper': P.COSTUMES['hoodie']['upper'],
                                'sleeve': P.COSTUMES['hoodie']['sleeve']}
HOST_FLOOR = dict(lib.HOST)
HOST_FLOOR['colours'] = dict(lib.HOST['colours'], seat='#c96f4a', seat_sh='#9c5639', skirt='#2f4266',
                             skirt_sh='#1f2d49')
HOST_FLOOR['_p'] = dict(lib.HOST['_p'], floor='s27_host_floor')
