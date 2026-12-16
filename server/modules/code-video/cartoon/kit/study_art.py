"""The set shared by scenes 16-20 ("phòng sơ đồ"): the dark study, the cork board on its wall, a pinned photo, a red
string. Stage coordinates 1920x1080. Use these so every scene's room and board look the same; list 'study_art.py' in
your scene's ART_FILES."""
import numpy as np
from layers1 import Cartoon, S, k, kd, rect, ell, rng, line

BOARD = (520, 140, 1400, 720)                  # the cork board's frame on the wall (x0, y0, x1, y1)
FLOOR = 900                                    # where feet stand
WALL, WALL_D = '#3b3552', '#2b2740'
CORK, CORK_D = '#c99a62', '#a97c49'
RED = '#d9342b'


def room(c):
    """background: night wall, the window, the floor, the desk with its folding lamp throwing warm light"""
    rng(c, 160)
    c.fill(rect(-20, -20, 1940, 1100, 0), WALL, slop=0)
    c.crayon(c.mask(rect(-20, -20, 1940, 900, 0)), WALL_D, pressure=0.5, angle=28)
    c.shape(rect(80, 130, 420, 520), '#5a4632', width=8 * S)                      # the window, night outside
    c.fill(rect(100, 150, 400, 500, 2), '#171c38', slop=0)
    c.fill(ell(320, 220, 34, 34), '#f4ecc4', slop=0)
    r = np.random.default_rng(161)
    for _ in range(18):
        c.fill(ell(r.uniform(115, 385), r.uniform(165, 480), 3, 3), '#dfe3ff', slop=0)
    line(c, [(250, 150), (250, 500)], 7)
    line(c, [(100, 325), (400, 325)], 7)
    c.fill(rect(-20, FLOOR - 60, 1940, 1100, 0), '#4a3428', slop=0)
    line(c, [(-10, FLOOR - 60), (1930, FLOOR - 60)], 6)
    for x in range(-60, 1980, 190):
        line(c, [(x + 70, FLOOR - 60), (x, 1100)], 3)
    c.fill(ell(1650, 640, 260, 230), '#6b5a55', slop=0, knock=False)              # the lamp's pool of light on the wall
    c.fill(ell(1660, 660, 160, 140), '#8c7258', slop=0, knock=False)
    c.shape(rect(1500, 780, 1940, 820, 8), '#8a5a33', width=6 * S)                # desk
    for x in (1530, 1880):
        c.shape(rect(x, 818, x + 26, 1010), '#6e4526', width=5 * S)
    c.shape(rect(1700, 752, 1810, 782, 8), '#2c2a30', width=5 * S)                # lamp: foot, two arms, shade
    line(c, [(1752, 755), (1800, 640), (1700, 565)], 12)
    c.shape(kd([(1640, 530), (1730, 540), (1700, 635), (1575, 605)]), '#3f7a68', width=6 * S)
    c.fill(ell(1636, 618, 56, 16), '#ffe9a8', slop=0)


def board(c):
    """see-through layer: the empty cork board with its wooden frame"""
    rng(c, 162)
    x0, y0, x1, y1 = BOARD
    c.shape(rect(x0, y0, x1, y1, 14), '#7a5030', width=8 * S)
    c.shape(rect(x0 + 24, y0 + 24, x1 - 24, y1 - 24, 6), CORK, width=4 * S)
    r = np.random.default_rng(163)
    for _ in range(160):
        c.fill(ell(r.uniform(x0 + 36, x1 - 36), r.uniform(y0 + 36, y1 - 36), 3.5, 3), CORK_D, slop=0)


def photo(c, x, y, size=110, shirt='#8e929b', hair='#1f1a1c', skin='#fad9c3', long_hair=False, seed=0):
    """a square avatar photo pinned with a red pin, centred at (x, y)"""
    rng(c, 170 + seed)
    h = size / 2
    c.shape(rect(x - h, y - h, x + h, y + h * 1.16, 6), '#fdf8ec', width=4 * S)
    c.fill(rect(x - h * 0.82, y - h * 0.82, x + h * 0.82, y + h * 0.78, 3), '#cfe0ea', slop=0)
    if long_hair:
        c.shape(ell(x, y - h * 0.02, h * 0.46, h * 0.58), hair, width=2.5 * S)
    c.shape(kd([(x - h * 0.55, y + h * 0.78), (x - h * 0.36, y + h * 0.34), (x + h * 0.36, y + h * 0.34),
                (x + h * 0.55, y + h * 0.78)], 8), shirt, width=2.5 * S)
    c.shape(ell(x, y - h * 0.10, h * 0.33, h * 0.38), skin, width=2.5 * S)
    c.shape(ell(x, y - h * 0.40, h * 0.36, h * 0.17), hair, width=2.5 * S)
    for dx in (-0.12, 0.12):
        c.fill(ell(x + dx * h * 1.1, y - h * 0.08, h * 0.035, h * 0.045), '#2a2024', slop=0)
    c.shape(ell(x, y - h * 1.0, size * 0.075, size * 0.075), RED, width=3 * S)


def string(c, a, b, width=5.0, sag=14):
    """a red string from a to b, sagging a little"""
    a, b = np.array(a, float), np.array(b, float)
    m = (a + b) / 2 + (0, sag)
    t = np.linspace(0, 1, 40)[:, None]
    p = (1 - t) ** 2 * a + 2 * t * (1 - t) * m + t ** 2 * b
    d = np.gradient(p, axis=0)
    n = np.stack([-d[:, 1], d[:, 0]], 1) / (np.linalg.norm(d, axis=1, keepdims=True) + 1e-6) * width / 2
    c.fill(k([tuple(q) for q in np.vstack([p + n, (p - n)[::-1]])]), RED, slop=0, wander=0, drift=0)
