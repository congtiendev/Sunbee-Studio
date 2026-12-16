"""The electric pole with flyers (D18) and cardboard boxes of belongings (D19). See SHARED.md.
A scene using it: ART_FILES = ['props_art.py'].
  pole(shot, x, k_)         the pole and the old flyers' words; returns the empty spot (x, y, w, h) for a new flyer
  flyer(title, sub)         a new flyer as a picture, to stamp or carry to that spot
  boxes(c)                  a stack of three boxes on the floor (shot.layer)     box_one(c)  one box
  carry_box(shot, actor)    the actor holds box_one against the chest and it moves with them
"""
from PIL import Image, ImageDraw

import kit
from kit import k, kd, rect, ell, rng, line, S
import lib

POLE_X = 1400
SPOT = (POLE_X, 520, 164, 224)               # the bare concrete left for a new flyer: centre x, y, width, height


# ================================================================================================ the pole
def _paper(c, x, y, w, h, col, deg, scribble=True, torn=False):
    import math
    a = math.radians(deg)
    pt = lambda u, v: (x + u * math.cos(a) - v * math.sin(a), y + u * math.sin(a) + v * math.cos(a))
    edge = [pt(-w / 2, -h / 2), pt(w / 2, -h / 2), pt(w / 2, h / 2)]
    if torn:
        edge += [pt(w * 0.2, h * 0.28), pt(0, h / 2), pt(-w * 0.2, h * 0.2)]
    edge += [pt(-w / 2, h / 2)]
    c.shape(kd(edge, 10), col, width=4 * S)
    if scribble:
        for i in range(3):
            v = h * (0.02 + i * 0.13)
            line(c, [pt(-w * 0.36, v), pt(w * (0.30 - 0.08 * i), v)], 3.5)
    for u in (-w / 2, w / 2):
        c.shape(kd([pt(u - 14, -h / 2 - 6), pt(u + 14, -h / 2 - 6), pt(u + 14, -h / 2 + 12), pt(u - 14, -h / 2 + 12)]),
                '#efe3b8', width=2.5 * S)


def pole_draw(c, x=POLE_X, m=1.0, ay=520):
    """the pole at x, sized m about height ay; the wires always reach the frame's edges"""
    X = lambda u: x + u * m
    Y = lambda v: ay + (v - ay) * m
    R = lambda u0, v0, u1, v1, r: rect(X(u0), Y(v0), X(u1), Y(v1), r * m)
    Q = lambda pts: kd([(X(u), Y(v)) for u, v in pts])
    w = lambda px: px * m * S
    rng(c, 4300)
    c.shade(ell(x, Y(988), 170 * m, 24 * m), '#7d6a5a', None)
    c.shape(Q([(-84, -700), (84, -700), (108, 985), (-108, 985)]), '#c4beb3', shade=('#9a948a', w(46), 0), width=w(8))
    c.crayon(c.mask(Q([(-70, 0), (70, 0), (90, 970), (-90, 970)])), '#b0aa9f', pressure=0.35, angle=70)
    for v in (330, 690, 900):
        c.fill(ell(X(-52), Y(v), 8 * m, 12 * m), '#7d766c', slop=0)
    rng(c, 4301)                                                      # crossarm, insulators, wires
    c.shape(R(-210, 74, 210, 108, 8), '#6e6a68', width=w(6))
    for u in (-188, -128, 128, 188):
        c.shape(R(u - 13, 44, u + 13, 76, 8), '#e9f2ee', width=w(4))
    for u, v0, sag, end in ((-188, 48, 150, -60), (-128, 56, 90, -60), (188, 48, 140, 1980), (128, 56, 70, 1980),
                            (-40, 130, 190, -60), (40, 140, 120, 1980)):
        x0, y0 = X(u), Y(v0)
        line(c, [(x0, y0), (x0 + (end - x0) * 0.35, y0 + sag * 0.8), (x0 + (end - x0) * 0.68, y0 + sag * 0.7),
                 (end, y0 + sag * 0.2)], 6 * m, smooth=True)
    for i in range(4):
        line(c, [(X(u), Y(v)) for u, v in ((-96, 150 + i * 14), (-30, 178 + i * 10), (60, 150 + i * 16), (98, 186 + i * 8),
                                           (20, 214 + i * 6), (-78, 196 + i * 9))], 5 * m, smooth=True)
    c.shape(R(-46, 232, 46, 262, 6), '#59606e', width=w(5))
    rng(c, 4302)                                                      # old flyers, above and below the free spot
    for u, v, pw, ph, col, deg, scr, torn in ((-34, 322, 120, 90, '#fff3a8', -6, False, False),
                                             (50, 368, 86, 66, '#ffd0d6', 8, True, True),
                                             (-30, 724, 130, 110, '#cfe6ff', 5, False, False),
                                             (48, 812, 104, 96, '#fdfbf3', -9, True, True),
                                             (-44, 862, 88, 70, '#cfeec2', 10, True, True)):
        _paper(c, X(u), Y(v), pw * m, ph * m, col, deg, scr, torn)


def _words(text, px, fill, deg):
    f = kit.F_BIG(px)
    lines = text.split('\n')
    im = Image.new('RGBA', (px * 7, int(px * 1.35 * len(lines)) + 8), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    for i, t in enumerate(lines):
        d.text((im.width / 2, 4 + px * 1.35 * (i + 0.5)), t, font=f, anchor='mm', fill=fill)
    return im.rotate(-deg, resample=Image.BICUBIC, expand=True)


_OLD = [None]
_DRAWS = {}


def pole(shot, x=POLE_X, k_=1.0):
    """the pole at x, sized k_. k_ <= 1 keeps its foot on the floor (y 985); k_ > 1 (a close look) grows it round the
    free spot. Returns (x, y, w, h) of the bare concrete left for a new flyer."""
    ay = 520 if k_ > 1 else 985
    name = 'pole_%d_%d' % (x, round(k_ * 100))
    if name not in _DRAWS:
        def fn(c):
            pole_draw(c, x, k_, ay)
        fn.__name__ = fn.__qualname__ = name
        _DRAWS[name] = fn
    shot.layer(_DRAWS[name])
    if _OLD[0] is None:
        _OLD[0] = [(-34, 322, _words('GIA SƯ\nTOÁN LÝ', 22, '#7a1a14', -6)),
                   (-30, 724, _words('CHO THUÊ\nPHÒNG TRỌ', 19, '#24406e', 5))]

    def words(img, t, s):
        for u, v, pic in _OLD[0]:
            kit.stamp_on(img, pic, (x + u * k_) * s, (ay + (v - ay) * k_) * s, k_ * s, 0)
    shot.draw(words)
    return (x, ay + (SPOT[1] - ay) * k_, SPOT[2] * k_, SPOT[3] * k_)


def flyer(title='TÌM CHÓ MÈO\nLẠC', sub='GIÁ RẺ', w=164, h=224, fill='#fffdf2'):
    """a hand-made flyer, taped at the corners; w x h stage px (the pole's free spot by default)"""
    im = Image.new('RGBA', ((w + 20) * 3, (h + 20) * 3), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    s = 3
    d.rectangle([10 * s, 10 * s, (w + 10) * s, (h + 10) * s], fill=fill, outline='#3a2620', width=4 * s)

    def fit(text, size, y, ink):
        while max(d.textlength(t, font=kit.F_BIG(size * s)) for t in text.split('\n')) > (w - 18) * s and size > 10:
            size -= 1
        for i, t in enumerate(text.split('\n')):
            d.text(((w / 2 + 10) * s, (y + i * size * 1.35) * s), t, font=kit.F_BIG(size * s), anchor='mm', fill=ink)
        return size
    n = len(title.split('\n'))
    size = fit(title, 30, h * 0.18 + 10, '#c9342b')
    y = h * 0.18 + 10 + n * size * 1.35
    d.ellipse([(w / 2 - 14) * s, (y + 8) * s, (w / 2 + 34) * s, (y + 56) * s], fill='#f2b86a', outline='#3a2620', width=3 * s)
    for dx in (-8, 28):
        d.polygon([((w / 2 + dx - 6) * s, (y + 22) * s), ((w / 2 + dx + 2) * s, (y + 2) * s),
                   ((w / 2 + dx + 12) * s, (y + 16) * s)], fill='#f2b86a', outline='#3a2620')
    for dx in (2, 20):
        d.ellipse([(w / 2 + dx - 3) * s, (y + 26) * s, (w / 2 + dx + 3) * s, (y + 34) * s], fill='#3a2620')
    fit(sub, 28, h - 22, '#24406e')
    for x in (10, w + 10):
        for y in (10, h + 10):
            d.rectangle([(x - 12) * s, (y - 8) * s, (x + 12) * s, (y + 8) * s], fill=(236, 224, 176, 220))
    return im.resize((w + 20, h + 20), Image.LANCZOS)


# ================================================================================================ cardboard boxes
CARD, CARD_SH, CARD_IN = '#c79660', '#a87a48', '#8a623a'


def _box(c, x, y1, w, h):
    """a closed-front carton standing at y1, its flaps open"""
    y0 = y1 - h
    c.shape(kd([(x - w / 2 + 10, y0 - 22), (x + w / 2 - 10, y0 - 22), (x + w / 2, y0 + 4), (x - w / 2, y0 + 4)]), CARD_IN,
            width=5 * S)
    c.shape(rect(x - w / 2, y0, x + w / 2, y1, 8), CARD, shade=(CARD_SH, 18 * S, 4 * S), width=7 * S)
    for s in (-1, 1):
        c.shape(kd([(x + s * w / 2, y0 + 4), (x + s * (w / 2 + 40), y0 - 26), (x + s * (w / 2 + 8), y0 - 44),
                    (x + s * (w / 2 - 22), y0 - 14)]), '#d8aa72', width=5 * S)
    c.fill(rect(x - 16, y0 + 4, x + 16, y0 + h * 0.52, 2), '#e6d2a0', slop=0)
    c.shape(rect(x + w * 0.14, y1 - h * 0.34, x + w * 0.40, y1 - h * 0.14, 3), '#f3ead6', width=3 * S)


def _things(c, x, y, seed=0):
    """what sticks out of an open box whose rim is at y"""
    rng(c, 4400 + seed)
    line(c, [(x - 96, y + 10), (x - 104, y - 70)], 9)                  # desk lamp
    c.shape(kd([(x - 142, y - 64), (x - 66, y - 64), (x - 82, y - 116), (x - 124, y - 116)]), '#e8b23c', width=5 * S)
    c.shape(rect(x - 62, y - 88, x - 30, y + 6, 4), '#3f7fbf', width=4.5 * S)          # files
    c.shape(rect(x - 28, y - 72, x + 2, y + 6, 4), '#c9453a', width=4.5 * S)
    c.shape(rect(x + 6, y - 78, x + 70, y + 6, 5), '#a86a37', width=5 * S)             # a framed picture
    c.shape(rect(x + 15, y - 68, x + 61, y - 14, 3), '#cfe0ea', width=3 * S)
    c.shape(ell(x + 38, y - 48, 11, 11), '#f2c6a8', width=3 * S)
    for dx, dy, deg in ((84, -70, -30), (106, -96, 5), (126, -66, 35)):                 # a little plant
        line(c, [(x + 104, y + 4), (x + dx, y + dy)], 5)
        c.shape(ell(x + dx, y + dy, 17, 28, deg), '#5e9c55', width=3.5 * S)


def boxes(c):
    """three boxes, the floor at y=985, centred at x=960"""
    rng(c, 4401)
    c.shade(ell(985, 988, 320, 26), '#7d6a5a', None)
    _box(c, 860, 985, 290, 200)
    _things(c, 1145, 830, 2)
    _box(c, 1150, 985, 230, 150)
    _things(c, 850, 612, 1)
    _box(c, 850, 764, 240, 144)


def box_one(c):
    """one box of things, centred at (960, 540): 300 wide, things up to y=330"""
    rng(c, 4402)
    _things(c, 955, 446, 3)
    _box(c, 960, 640, 300, 190)


def carry_box(shot, actor, t0=None, t1=999.0):
    """both hands on a box at the chest; it walks with the actor. Call after shot.actor()."""
    t0 = shot.t0 if t0 is None else t0
    hold = lib.A((0.152, -0.572), (0.122, -0.505), (-0.8, 0.55), 'flat')
    for side in ('left', 'right'):
        actor.segs.append((side, t0, t1, lambda u: hold, 1))
    size = 0.205 * actor.h / 300

    def at(t):
        dx, dy, rot, sx, sy = actor.free(int(t * kit.FPS))
        return dict(dx=actor.x + dx - 960, dy=actor.floor - 0.545 * actor.h + dy - 540, k=size)
    shot.layer(box_one, t0=t0, t1=t1, anim=at)
    return shot
