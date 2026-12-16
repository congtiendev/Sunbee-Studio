"""Scene 24's drawings: an invented social post (swaddled baby, peach branch, two bánh chưng), its little faces and
calendar pages, a bar chart with the red cross and the marker, and the app screen's extreme close-up. The phone itself
is scene 10's."""
import numpy as np
from layers1 import Cartoon, k, kd, rect, ell, rng, line, S
import shared10_art as app

INK = '#2b1d1a'
RED, RED_SH = '#d9342b', '#a9241f'
GOLD, GOLD_SH = '#f5c64b', '#d59f2a'
SKIN, SKIN_SH = '#fbd9c2', '#efb99a'
CREAM, CREAM_SH = '#fbf3df', '#e8d9b4'


# ================================================================================================ the post
# the card in stage units: x 540..1380, y 30..930; the photo in it x 568..1352, y 150..668
CARD = (540, 30, 1380, 930)
PHOTO = (568, 150, 1352, 668)
HEAD = (852, 356)


def _flower(c, x, y, r, seed):
    g = np.random.default_rng(seed)
    a0 = g.uniform(0, 72)
    for i in range(5):
        a = np.radians(a0 + i * 72)
        c.shape(ell(x + np.cos(a) * r * 0.62, y + np.sin(a) * r * 0.62, r * 0.56, r * 0.56), '#f79bb4',
                shade=('#e4728f', 3 * S, 3 * S), width=3 * S)
    c.shape(ell(x, y, r * 0.34, r * 0.34), '#ffd45a', width=2.5 * S)


def _branch(c):
    """the peach branch reaching in from the top right"""
    rng(c, 201)
    wood = '#7a4a32'
    for pts, w in (([(1346, 210), (1290, 226), (1206, 218), (1126, 248), (1062, 240), (1010, 262)], 20),
                   ([(1206, 220), (1176, 286), (1124, 326), (1100, 372)], 12),
                   ([(1288, 226), (1296, 300), (1330, 356), (1318, 414)], 12),
                   ([(1128, 248), (1092, 196), (1030, 178)], 9)):
        c.line(k(pts), w * S, taper=(2, 26), smooth=True)
    for x, y, r in ((1034, 262, 25), (1122, 236, 30), (1204, 214, 24), (1264, 252, 31), (1098, 372, 26), (1160, 306, 21),
                    (1318, 412, 24), (1306, 320, 29), (1030, 180, 23), (1096, 190, 17)):
        _flower(c, x, y, r, int(x + y))
    for x, y, a in ((1076, 268, 30), (1238, 190, -35), (1150, 344, 60), (1336, 370, -60), (1068, 172, -20)):
        c.shape(ell(x, y, 22, 9, a), '#6fae62', shade=('#4c8a45', 3 * S, 3 * S), width=3 * S)
    for x, y in ((1004, 262), (1180, 264), (1290, 364)):
        c.shape(ell(x, y, 9, 11), '#ee6f92', width=3 * S)


def _banh(c, x, y, w, h, seed):
    """one bánh chưng: a square cake in dong leaves, its side showing, two pale bamboo ties each way"""
    rng(c, seed)
    c.shape(kd([(x, y + 26), (x + 26, y), (x + w + 26, y), (x + w, y + 26)]), '#6e9a4a', width=5 * S)
    c.shape(kd([(x + w, y + 26), (x + w + 26, y), (x + w + 26, y + h - 26), (x + w, y + h)]), '#3f6b33', width=5 * S)
    c.shape(rect(x, y + 26, x + w, y + h, 9), '#57863c', shade=('#46702f', 8 * S, 6 * S), width=6 * S)
    for i in range(4):
        line(c, [(x + 14 + i * w / 4, y + 36), (x + 4 + i * w / 4, y + h - 10)], 2.2)
    for u in (0.34, 0.66):
        c.shape(kd([(x + w * u - 7, y + 27), (x + w * u + 7, y + 27), (x + w * u + 7, y + h - 2), (x + w * u - 7, y + h - 2)]),
                '#e9d692', width=2.6 * S)
        c.shape(kd([(x + w * u - 7, y + 26), (x + w * u + 19, y + 1), (x + w * u + 33, y + 1), (x + w * u + 7, y + 26)]),
                '#e9d692', width=2.6 * S)
    for u in (0.34, 0.66):
        yy = y + 26 + (h - 26) * u
        c.shape(kd([(x + 1, yy - 7), (x + w - 1, yy - 7), (x + w - 1, yy + 7), (x + 1, yy + 7)]), '#e9d692', width=2.6 * S)


def post(c):
    x0, y0, x1, y1 = CARD
    rng(c, 210)
    c.fill(rect(x0 + 14, y0 + 18, x1 + 14, y1 + 18, 34), '#3a2620', slop=0)
    c.shape(rect(x0, y0, x1, y1, 34), '#fffdf8', width=9 * S, slop=0)
    # the header: a made-up page
    rng(c, 211)
    c.shape(ell(608, 90, 40, 40), '#8fc7c0', width=5 * S)
    c.shape(ell(608, 80, 14, 14), CREAM, width=3 * S)
    c.shape(ell(608, 116, 24, 17), CREAM, width=3 * S)
    c.fill(rect(668, 104, 800, 118, 7), '#d9d6ce', slop=0)
    for i in range(3):
        c.fill(ell(1288 + i * 24, 90, 7, 7), '#8d8a84', slop=0)
    # the photo: a warm wall, a sedge mat
    px0, py0, px1, py1 = PHOTO
    rng(c, 212)
    c.fill(rect(px0, py0, px1, py1, 6), '#f6d9a8', slop=0)
    c.crayon(c.mask(rect(px0, py0, px1, py1, 6)), '#eebc7e', pressure=0.55, angle=38)
    mat = kd([(px0, 500), (px1, 470), (px1, py1), (px0, py1)])
    c.fill(mat, '#d99b55', slop=0)
    c.crayon(c.mask(mat), '#c07f3c', pressure=0.6, angle=4)
    for i in range(7):
        line(c, [(px0, 514 + i * 24), (px1, 484 + i * 24)], 2.4)
    line(c, [(px0, 500), (px1, 470)], 5)
    _branch(c)
    _banh(c, 1110, 512, 108, 122, 220)
    _banh(c, 1196, 546, 108, 108, 221)
    # the bundle
    rng(c, 230)
    c.shade(ell(860, 640, 190, 30), '#b77833', None)
    body = k([(764, 420), (806, 396), (870, 440), (940, 400), (978, 424), (1006, 494), (1004, 566), (968, 622), (906, 656),
              (840, 660), (784, 634), (740, 580), (732, 500)])
    c.shape(body, RED, shade=(RED_SH, 22 * S, 8 * S), width=8 * S)
    rng(c, 231)
    flap = k([(752, 446), (806, 424), (868, 470), (944, 528), (996, 540), (990, 578), (920, 574), (850, 538), (782, 494)])
    c.shape(flap, '#e8483c', shade=(RED, 4 * S, 10 * S), width=6 * S)
    line(c, [(762, 466), (840, 520), (920, 560), (984, 566)], 5)
    for x, y in ((820, 596), (902, 612), (952, 500), (778, 546), (868, 486)):          # little gold blossoms on the cloth
        for i in range(5):
            a = np.radians(i * 72 - 90)
            c.fill(ell(x + np.cos(a) * 9, y + np.sin(a) * 9, 6.5, 6.5), GOLD, slop=0)
        c.fill(ell(x, y, 4, 4), '#fff3c4', slop=0)
    c.shape(k([(788, 604), (846, 622), (912, 618), (970, 596), (966, 620), (910, 642), (842, 646), (792, 628)]), GOLD,
            shade=(GOLD_SH, 4 * S, 6 * S), width=4.5 * S)
    # the head in its knitted hat
    rng(c, 232)
    hx, hy = HEAD
    for s in (-1, 1):
        c.shape(ell(hx + s * 94, hy + 14, 19, 22), SKIN, shade=(SKIN_SH, 4 * S, 4 * S), width=5 * S)
    c.shape(ell(hx, hy + 6, 100, 90), SKIN, shade=(SKIN_SH, 12 * S, 6 * S), width=7 * S)
    for s in (-1, 1):
        c.fill(ell(hx + s * 58, hy + 38, 22, 13), '#f6a596', slop=0)
    hat = k([(hx - 106, hy - 14), (hx - 100, hy - 66), (hx - 62, hy - 110), (hx, hy - 126), (hx + 62, hy - 110),
             (hx + 100, hy - 66), (hx + 106, hy - 14), (hx + 56, hy - 34), (hx, hy - 40), (hx - 56, hy - 34)])
    c.shape(hat, '#fbeed0', shade=('#e6d2a6', 16 * S, 4 * S), width=7 * S)
    for dx in (-60, -20, 20, 60):
        line(c, [(hx + dx * 0.55, hy - 116), (hx + dx * 0.85, hy - 82), (hx + dx, hy - 54)], 3, smooth=True)
    band = k([(hx - 108, hy - 16), (hx - 100, hy - 52), (hx - 52, hy - 70), (hx, hy - 76), (hx + 52, hy - 70),
              (hx + 100, hy - 52), (hx + 108, hy - 16), (hx + 56, hy - 34), (hx, hy - 40), (hx - 56, hy - 34)])
    c.shape(band, RED, shade=(RED_SH, 10 * S, 4 * S), width=6 * S)
    for i in range(-4, 5):
        line(c, [(hx + i * 20, hy - 68 + i * i * 1.5), (hx + i * 22, hy - 43 + i * i * 1.7)], 2.6)
    c.shape(ell(hx, hy - 138, 28, 26), RED, shade=(RED_SH, 6 * S, 6 * S), width=5 * S)
    for a in range(0, 360, 45):
        ca, sa = np.cos(np.radians(a)), np.sin(np.radians(a))
        line(c, [(hx + ca * 10, hy - 138 + sa * 10), (hx + ca * 21, hy - 138 + sa * 20)], 2.2)
    # the collar of the cloth under the chin, a tiny fist over it
    rng(c, 233)
    c.shape(k([(772, 424), (810, 438), (852, 450), (896, 438), (934, 412), (940, 440), (900, 470), (852, 486), (806, 470),
               (774, 450)]), '#fdf6e6', shade=(CREAM_SH, 4 * S, 6 * S), width=5.5 * S)
    c.shape(ell(914, 468, 27, 23, -20), SKIN, shade=(SKIN_SH, 5 * S, 5 * S), width=5 * S)
    for dx in (-6, 8):
        line(c, [(914 + dx, 452), (918 + dx, 468)], 2.6)
    # the photo's frame, the rule under the caption
    rng(c, 234)
    line(c, [(px0, py0), (px1, py0)], 6)
    line(c, [(px0, py1), (px1, py1)], 6)
    line(c, [(px0, py0), (px0, py1)], 6)
    line(c, [(px1, py0), (px1, py1)], 6)
    c.fill(rect(580, 814, 1340, 818, 1), '#e3dfd5', slop=0)
    c.fill(rect(1150, 858, 1240, 874, 8), '#d9d6ce', slop=0)
    c.fill(rect(1262, 858, 1330, 874, 8), '#d9d6ce', slop=0)


def _eye_open(c, x, y):
    c.fill(ell(x, y, 13, 16), INK, slop=0)
    c.fill(ell(x - 4, y - 6, 4.5, 4.5), '#ffffff', slop=0)


def _arc(c, x, y, w, h, w_line):
    """a closed eye: h > 0 the bow upward (^), h < 0 a sleeping curve"""
    line(c, [(x - w, y), (x - w * 0.5, y - h * 0.75), (x, y - h), (x + w * 0.5, y - h * 0.75), (x + w, y)], w_line, smooth=True)


def face_open(c):
    rng(c, 240)
    hx, hy = HEAD
    for s in (-1, 1):
        _eye_open(c, hx + s * 38, hy + 12)
        _arc(c, hx + s * 38, hy - 18, 14, 5, 3.4)
    _arc(c, hx, hy + 50, 17, -10, 4.6)


def face_blink(c):
    rng(c, 241)
    hx, hy = HEAD
    for s in (-1, 1):
        _arc(c, hx + s * 38, hy + 12, 18, -8, 5)
        _arc(c, hx + s * 38, hy - 18, 14, 5, 3.4)
    _arc(c, hx, hy + 50, 17, -10, 4.6)


def face_joy(c):
    rng(c, 242)
    hx, hy = HEAD
    for s in (-1, 1):
        _arc(c, hx + s * 38, hy + 14, 19, 12, 5.6)
        _arc(c, hx + s * 38, hy - 22, 14, 6, 3.4)
    c.shape(k([(hx - 27, hy + 42), (hx, hy + 45), (hx + 27, hy + 42), (hx + 18, hy + 66), (hx, hy + 72), (hx - 18, hy + 66)]),
            '#8a2f36', width=4.5 * S)
    c.fill(ell(hx, hy + 63, 12, 6), '#f28b8b', slop=0)


def _emoji(i, kind):
    def fn(c):
        rng(c, 250 + i)
        x, y = 610 + i * 82, 866
        c.shape(ell(x, y, 33, 33), '#ffd23f', shade=('#eaa92a', 8 * S, 6 * S), width=4.5 * S)
        if kind == 'laugh':
            for s in (-1, 1):
                line(c, [(x + s * 19, y - 16), (x + s * 7, y - 9), (x + s * 19, y - 3)], 4)
            c.shape(k([(x - 18, y + 4), (x, y + 6), (x + 18, y + 4), (x + 12, y + 19), (x, y + 23), (x - 12, y + 19)]), '#7c2a30',
                    width=3.5 * S)
            for s in (-1, 1):
                c.shape(ell(x + s * 27, y + 3, 6.5, 9, s * 35), '#8fd0f0', width=2.5 * S)
        else:
            for s in (-1, 1):
                _arc(c, x + s * 12, y - 6, 8, 7, 4)
            _arc(c, x, y + 10, 15, -10, 4.5)
            for s in (-1, 1):
                c.fill(ell(x + s * 20, y + 6, 8, 5), '#f58a6a', slop=0)
    return fn


def calendar(c):
    """a blank tear-off calendar page, centred on stage (960, 540)"""
    rng(c, 260)
    c.fill(rect(872, 452, 1064, 652, 18), '#3a2620', slop=0)
    c.shape(rect(862, 440, 1058, 640, 18), '#fffaf0', width=7 * S)
    c.shape(rect(862, 440, 1058, 496, (18 * S) / S), RED, width=7 * S)
    for x in (906, 1014):
        c.shape(rect(x - 8, 422, x + 8, 464, 8), '#c9ccd2', width=4 * S)
    line(c, [(878, 622), (1042, 622)], 2.6)


# ================================================================================================ the chart
# the sheet x 1150..1830, y 120..800; the bars stand on y 690
BARS = [(1262, 470), (1392, 350), (1522, 260), (1652, 410)]
BASE = 690


def chart(c):
    rng(c, 270)
    c.fill(rect(1166, 138, 1846, 818, 26), '#1d1210', slop=0)
    c.shape(rect(1150, 120, 1830, 800, 26), '#fbf6e9', width=9 * S)
    for y in (330, 450, 570):
        c.fill(rect(1212, y, 1780, y + 4, 1), '#e2d8c0', slop=0)
    line(c, [(1210, 230), (1210, BASE), (1788, BASE)], 9)
    line(c, [(1196, 252), (1210, 226), (1224, 252)], 7)
    line(c, [(1766, BASE - 14), (1792, BASE), (1766, BASE + 14)], 7)
    c.shape(ell(1490, 122, 20, 20), RED, shade=(RED_SH, 5 * S, 5 * S), width=5 * S)          # the pin


def _bar(i, colour, shade):
    def fn(c):
        rng(c, 280 + i)
        x, top = BARS[i]
        pts = kd([(x - 44, top), (x + 44, top), (x + 44, BASE), (x - 44, BASE)])
        c.shape(pts, colour, shade=(shade, 16 * S, 0), width=7 * S)
        c.crayon(c.mask(pts), shade, pressure=0.3, angle=55)
    return fn


X1 = [(1222, 244), (1330, 340), (1470, 452), (1610, 574), (1762, 700)]
X2 = [(1760, 236), (1640, 356), (1502, 462), (1356, 590), (1226, 706)]


def _stroke(pts, seed):
    def fn(c):
        rng(c, seed)
        xs = []
        for (ax, ay), (bx, by) in zip(pts, pts[1:]):
            xs += [(ax + (bx - ax) * i / 8, ay + (by - ay) * i / 8) for i in range(8)]
        xs.append(pts[-1])
        for w, col, d in ((21, '#b51d18', 3), (17, '#e8352a', -1)):
            for (x, y) in xs:
                c.fill(ell(x + d * 0.6, y + d, w, w), col, slop=0)
            for (ax, ay), (bx, by) in zip(xs, xs[1:]):
                dx, dy = bx - ax, by - ay
                n = np.hypot(dx, dy) or 1
                nx, ny = -dy / n * w, dx / n * w
                c.fill(kd([(ax + nx + d * 0.6, ay + ny + d), (bx + nx + d * 0.6, by + ny + d), (bx - nx + d * 0.6, by - ny + d),
                           (ax - nx + d * 0.6, ay - ny + d)]), col, slop=0)
    return fn


def marker(c):
    """a fat red marker, tip at stage (960, 540), lying up and to the right"""
    rng(c, 290)
    u = np.array([0.55, -0.835])
    n = np.array([-u[1], u[0]])

    def pt(a, b):
        p = np.array([960.0, 540.0]) + u * a + n * b
        return (float(p[0]), float(p[1]))
    c.shape(kd([pt(0, -6), pt(30, -16), pt(30, 16), pt(0, 6)]), '#e8352a', width=4.5 * S)
    c.shape(kd([pt(28, -18), pt(70, -34), pt(70, 34), pt(28, 18)]), '#d8d4cc', width=5 * S)
    c.shape(kd([pt(68, -40), pt(270, -40), pt(270, 40), pt(68, 40)]), '#e8352a', width=6.5 * S)
    c.shape(kd([pt(120, -40), pt(214, -40), pt(214, 40), pt(120, 40)]), '#fbf3df', width=4 * S)
    c.shape(kd([pt(268, -42), pt(330, -42), pt(330, 42), pt(268, 42)]), '#3a2e2c', width=6.5 * S)


# ================================================================================================ the app, very close
def screen_close(c):
    """the phone's screen filling the frame: the dark edges of the phone, the app's white page, its red bar"""
    rng(c, 300)
    c.fill(rect(-20, -20, 1940, 1100, 1), '#8d877c', slop=0)
    c.crayon(c.mask(rect(-20, -20, 1940, 1100, 1)), '#7a746a', pressure=0.5, angle=20)
    c.shape(rect(52, -90, 1868, 1190, 120), '#2a2b32', width=10 * S)
    c.fill(rect(98, -40, 1822, 1140, 80), '#fbfaf7', slop=0)
    c.fill(rect(98, -40, 1822, 188, 4), RED, slop=0)
    c.crayon(c.mask(rect(98, -40, 1822, 188, 4)), RED_SH, pressure=0.3, angle=28)
    line(c, [(98, 188), (1822, 188)], 6)
    c.fill(rect(150, 322, 1770, 330, 2), RED, slop=0)


phone = app.phone
