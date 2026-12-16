"""Scene 2, drawn with the cartoon style of the drawing skill (copy of its example's method: far → near, blue-pencil
rough, brush ink, flat colour, cel shade, crayon). Composition: far = wall, window with iron grille, calendar;
middle = low bookshelf, stand fan, tiled floor; subject = the host waist-up at the centre; one accent = the red screen.
  python scene.py out.png [eye=open mouth=flat lx=0 ly=0 brow=0 text=1 empty=1]
"""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.environ.get('SUNBEE_ROOT') or os.path.join(HERE, '..', '..', '..'))
PAINTER = os.path.join(ROOT, 'server', 'modules', 'code-video', 'painter')
FONTS = os.path.join(os.environ.get('SUNBEE_DATA') or os.path.join(ROOT, 'data'), 'cache', 'cover-fonts')
sys.path[:0] = [PAINTER, HERE]
import numpy as np
import cartoon, sunbee_fonts
from cartoon import Cartoon
_coiny = os.path.join(FONTS, '7203293403990200834', 'Coiny-Regular.ttf')
_hand = os.path.join(FONTS, '7277873129915945509', 'Grandstander-Regular.ttf')
sunbee_fonts.install(cartoon, {'comic': _coiny, 'rounded': _coiny, 'hand': _hand})
import sunbee_people as P
import figures

S = 2                      # drawn at twice the film's size, so the close-up stays sharp
from frame import FW, FH
W, H = FW * S, FH * S
FIG_H = 1700               # film px at 1x: figure height (medium shot: waist up)
FIG_X, FIG_Y = FW // 2, FH + 660   # between the feet (off frame)


def k(pts):
    return [(x * S, y * S) for x, y in pts]


def rect(x0, y0, x1, y1, r=6):
    return Cartoon.rrect_pts(x0 * S, y0 * S, x1 * S, y1 * S, r * S)


def ell(cx, cy, rx, ry, *a):
    return Cartoon.ellipse_pts(cx * S, cy * S, rx * S, ry * S, *a)


def room(c, spin=0):
    WALL, WALL_D = '#f6dfa4', '#e7c57e'
    c.rng = np.random.default_rng(1)
    c.fill(rect(-20, -20, 1940, 1100, 0), WALL, slop=0)
    c.crayon(c.mask(rect(-20, -20, 1940, 760, 0)), WALL_D, pressure=np.clip(c.YY / (760 * S), 0, 1) * 0.30, angle=25)
    # floor: the flower tiles of a town house
    c.rng = np.random.default_rng(2)
    c.fill(rect(-20, 900, 1940, 1100, 0), '#d8a27a', slop=0)
    c.line(k([(-10, 900), (1930, 900)]), 5 * S, taper=(0, 0))
    for y in (950, 1012):
        c.line(k([(-10, y), (1930, y)]), 2.4 * S, taper=(0, 0))
    for x in range(-200, 2200, 190):
        c.line(k([(x + 80, 902), (x, 1085)]), 2.4 * S, taper=(0, 0))
    # window with a flower grille, left of the host
    c.rng = np.random.default_rng(3)
    c.shape(rect(100, 80, 480, 480), '#8b5a37', shade=('#66401f', 8 * S, 8 * S), width=7 * S)
    c.fill(rect(122, 102, 458, 458, 2), '#bfe3ee', slop=1)
    c.crayon(c.mask(rect(122, 102, 458, 458, 2)), '#8cc6de', pressure=0.45, angle=20)
    for x in (206, 290, 374):
        c.line(k([(x, 104), (x, 456)]), 7 * S, taper=(0, 0), smooth=False)
    for y in (220, 340):
        c.line(k([(124, y), (456, y)]), 6 * S, taper=(0, 0), smooth=False)
        for x in (164, 248, 332, 416):
            c.line(ell(x, y, 24, 24), 4 * S, taper=(0, 0))
    # block calendar on the right
    c.rng = np.random.default_rng(4)
    c.line(k([(1610, 120), (1668, 88), (1726, 120)]), 4 * S, taper=(2, 2), smooth=False)
    c.shape(rect(1578, 118, 1758, 372, 8), '#c9453a', shade=('#9e332b', 8 * S, 8 * S), width=6 * S)
    c.shape(rect(1596, 178, 1740, 356, 4), '#fbf6ec', shade=('#ded6c8', 0, 8 * S), width=4 * S)
    c.letter('12', 1668 * S, 300 * S, 92 * S, '#c9453a', anchor='m')
    for y in (320, 336):
        c.line(k([(1622, y), (1714, y)]), 3 * S, taper=(2, 2))
    # low wooden bookshelf behind the host
    c.rng = np.random.default_rng(5)
    c.shape(rect(1190, 600, 1800, 905, 10), '#b9793f', shade=('#8f5a29', 12 * S, 10 * S), width=7 * S)
    for y0, y1 in ((622, 750), (766, 886)):
        c.fill(rect(1212, y0, 1778, y1, 4), '#6d4520', slop=1, knock=False)
        x = 1226
        rb = np.random.default_rng(y0)
        cols = ['#4f8fb0', '#e3b04b', '#c9453a', '#6aa56b', '#f1ead8', '#8d6bb0']
        while x < 1740:
            w = rb.uniform(24, 44); h = rb.uniform(84, y1 - y0 - 10)
            if rb.random() < 0.14:
                x += w; continue
            c.shape(rect(x, y1 - h, x + w, y1 - 2, 3), cols[int(rb.integers(len(cols)))], width=3.4 * S, slop=1)
            x += w + 3
    # a small pot plant on top
    c.rng = np.random.default_rng(6)
    for a in (-62, -28, 6, 38, 70):
        t = np.deg2rad(90 + a)
        tip = (1300 + np.cos(t) * 92, 556 - np.sin(t) * 92)
        leaf = [(1300, 560), ((1300 + tip[0]) / 2 - 18, (560 + tip[1]) / 2), tip, ((1300 + tip[0]) / 2 + 18, (560 + tip[1]) / 2 + 6)]
        c.shape(k(leaf), '#5f9e55', width=3.6 * S, slop=1)
    c.shape(k([(1262, 556), (1338, 556), (1326, 602), (1274, 602)]), '#d0764a', shade=('#a85733', 8 * S, 4 * S), width=5 * S)
    # stand fan, left
    c.rng = np.random.default_rng(7)
    fx = 62                                  # the fan stands a little right of the window's middle
    c.shade(ell(360 + fx, 934, 128, 20), '#b5805b', None)
    c.shape(rect(350 + fx, 660, 374 + fx, 920, 8), '#9fb8c2', shade=('#7a96a2', 6 * S, 0), width=5 * S)
    c.shape(ell(362 + fx, 920, 100, 24), '#9fb8c2', shade=('#7a96a2', 0, 8 * S), width=6 * S)
    c.shape(ell(362 + fx, 612, 150, 150), '#e8f2f4', shade=('#c4d8de', 14 * S, 12 * S), width=6 * S)
    for a in (90 + spin, 210 + spin, 330 + spin):
        t = np.deg2rad(a)
        blade = ell(362 + fx + np.cos(t) * 66, 612 - np.sin(t) * 66, 70, 40, a)
        c.shape(blade, '#7fc0c9', shade=('#5a9ea8', 8 * S, 6 * S), width=4 * S)
    c.rng = np.random.default_rng(8)
    for r in (62, 108, 150):
        c.line(ell(362 + fx, 612, r, r), 2.6 * S, taper=(0, 0))
    for a in range(0, 360, 30):
        t = np.deg2rad(a)
        c.line(k([(362 + fx, 612), (362 + fx + np.cos(t) * 150, 612 - np.sin(t) * 150)]), 1.8 * S, taper=(0, 0), smooth=False)
    c.shape(ell(362 + fx, 612, 28, 28), '#5a9ea8', width=5 * S)


def build(out, eye='open', mouth_='flat', lx=0.0, ly=0.0, brow=0.0, text=False, empty=False, spin=0):
    c = Cartoon(W, H, seed=12)
    room(c, spin)
    sil = None
    if not empty:
        c.rng = np.random.default_rng(100)
        sil = P.draw(c, FIG_X * S, FIG_Y * S, FIG_H * S, figures.HOST,
               dict(eye=eye, mouth=mouth_, look=(lx, ly), brow=(0.0, brow), stance='even', r='hang2',
                    l=dict(like='phone', E=(0.138, -0.566), W=(0.022, -0.592), hold='phone_screen', ax=(0.06, -1.0))))
    if text:
        c.rng = np.random.default_rng(200)
        c.pop_lines(1330 * S, 196 * S, 36 * S, 66 * S, [20, 46, 72], width=6 * S)
        c.letter('WTF!!!!?', 1292 * S, 318 * S, 84 * S, '#ffd23f', depth=(6 * S, 7 * S), depth_colour='#b3342a', anchor='m', rot=8)
    c.save(out)
    return sil


if __name__ == '__main__':
    a = dict(x.split('=') for x in sys.argv[2:])
    build(sys.argv[1], a.get('eye', 'open'), a.get('mouth', 'flat'), float(a.get('lx', 0)), float(a.get('ly', 0)),
          float(a.get('brow', 0)), a.get('text') == '1', a.get('empty') == '1')
