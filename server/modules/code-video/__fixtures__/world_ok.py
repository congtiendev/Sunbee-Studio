"""B6 trial, scenes 2-4: a suburban morning wedding (6:40 a.m.): flower arch "LỄ THÀNH HÔN", a low stage, guests on
the lawn. Layers: groom, bride, bridesmaid (with the ring tray), bouquet (in the bride's hands), phone (a big phone card
on the right, its screen plain for the words laid over it)."""
import numpy as np
import cartoon
from cartoon import Cartoon, WHITE, YELLOW
from figures import person, phone

W, H = 1920, 1080
E, R, P = Cartoon.ellipse_pts, Cartoon.rrect_pts, Cartoon.place
SKY, LAWN, LAWN_D, HEDGE, HEDGE_D = '#cfe9f2', '#9fd18a', '#7db56a', '#5fa35a', '#468a45'
WOOD, WOOD_D, CARPET, CARPET_D = '#e9c99a', '#c9a476', '#d94a4a', '#a83636'
PINK, ROSE, CREAM = '#f7a8c4', '#e5678f', '#fff4e2'
STAGE = 860


def draw(skip):
    c = Cartoon(W, H, seed=11, boil=2.0)
    # ------------------------------------------------ morning sky, lawn, hedges
    c.rng = np.random.default_rng(301)
    sky = np.array([(-20, -20), (W + 20, -20), (W + 20, 700), (-20, 700)], np.float32)
    Fs = c.fill(sky, SKY, slop=0)
    c.crayon(sky, '#fff6d8', pressure=np.clip(1 - np.hypot(c.XX - 260, c.YY - 120) / 800, 0.05, 0.8), angle=25, clip=Fs)
    c.shape(E(260, 130, 54, 54), '#ffe27a', shade=('#f4c64a', 8, 8), width=5, slop=1.5)
    lawn = np.array([(-20, 640), (W + 20, 620), (W + 20, H + 20), (-20, H + 20)], np.float32)
    Fl = c.fill(lawn, LAWN, slop=0)
    c.crayon(lawn, LAWN_D, pressure=0.25, angle=8, clip=Fl)
    for x0 in range(-40, W, 230):
        hedge = Cartoon.densify(E(x0 + 115, 640, 140, 60), 8)
        c.shape(hedge, HEDGE, shade=(HEDGE_D, 10, 10), width=5, slop=1.5)
        for k in range(4):
            c.shape(E(x0 + 60 + k * 36, 612 + (k % 2) * 18, 9, 9), [PINK, WHITE, YELLOW, ROSE][k], width=2.5, slop=0)
    # ------------------------------------------------ the flower arch and its sign
    c.rng = np.random.default_rng(302)
    for px in (560, 1240):
        c.shape(R(px - 18, 250, px + 18, STAGE, 6), WHITE, shade=('#dcd8cc', 6, 0), width=5, slop=1)
    arch = [(560 + 340 + np.cos(np.deg2rad(a)) * 340, 290 - np.sin(np.deg2rad(a)) * 150) for a in np.linspace(0, 180, 40)]
    c.line(arch, 26, (4, 4))
    for i, (ax, ay) in enumerate(arch[::2]):
        c.shape(E(ax, ay, 26, 22), [PINK, WHITE, ROSE, CREAM][i % 4], shade=(cartoon.darker([PINK, WHITE, ROSE, CREAM][i % 4], 0.85), 4, 4), width=3.5, slop=0.5)
    sign = R(700, 210, 1100, 290, 14)
    c.shape(sign, CREAM, shade=('#ecdcbf', 0, 8), width=5, slop=1)
    c.letter('LỄ THÀNH HÔN', 900, 268, 50, ROSE, depth=(3, 4), depth_colour='#a83e5f', font='vi_sign', anchor='m', kind='flat')
    for bx, col in [(470, PINK), (430, '#9ad0f0'), (1330, PINK), (1372, YELLOW)]:   # balloons
        c.line([(bx, 330), (bx + 8, 520)], 2.2, (1, 2))
        c.shape(E(bx, 300, 34, 40), col, shade=(cartoon.darker(col), 8, 8), width=4, slop=0.5)
    # ------------------------------------------------ the stage and the red carpet
    c.rng = np.random.default_rng(303)
    stage = np.array([(330, STAGE - 40), (1470, STAGE - 40), (1520, STAGE + 50), (280, STAGE + 50)], np.float32)
    stage = Cartoon.densify(stage, 8)            # a 4-point polygon is smoothed into an oval unless densified
    c.shape(stage, WOOD, shade=(WOOD_D, 0, 14), width=6, slop=1)
    for x in range(380, 1460, 90):
        c.line([(x, STAGE - 34), (x - 14, STAGE + 44)], 2.0, (2, 2), jitter=0.5)
    carpet = np.array([(820, STAGE - 40), (980, STAGE - 40), (1060, H + 20), (740, H + 20)], np.float32)
    carpet = Cartoon.densify(carpet, 8)
    c.shape(carpet, CARPET, shade=(CARPET_D, 10, 0), width=5, slop=1)
    # ------------------------------------------------ guests on the lawn, small, clapping
    c.rng = np.random.default_rng(304)
    for gx, top, mood in [(120, '#9b8bd6', 'happy'), (230, '#f5b34a', 'smile'), (1650, '#6fb3e0', 'happy'), (1770, '#ef7f6a', 'wow')]:
        person(c, gx, 1000, 0.72, top=top, mood=mood, hair='crop' if gx % 2 else 'swept', hands=[(-14, 130), (14, 130)])
    # ------------------------------------------------ the couple and the bridesmaid on the stage
    if 'groom' not in skip:
        c.rng = np.random.default_rng(311)
        person(c, 700, STAGE, 1.05, top='#2f3446', bottom='#2f3446', mood='smile', hair='swept', suit=True,
               hands=[(-56, 150), (40, 160)])
    if 'bride' not in skip:
        c.rng = np.random.default_rng(312)
        person(c, 900, STAGE, 1.0, dress='#fbf9f4', mood='happy', hair='long', veil=True, hands=[(-18, 168), (18, 168)])
    if 'bridesmaid' not in skip:
        c.rng = np.random.default_rng(313)
        bx, (hx, hy) = 1120, person(c, 1120, STAGE, 0.98, dress='#f7b6c8', mood='smile', hair='long', bun=True,
                                     hands=[(-40, 120), (40, 120)])
        tray = E(bx, hy + 124, 70, 16)
        c.shape(tray, '#e8d9b0', shade=('#c9b583', 0, 6), width=4.5, slop=0.5)
        for dx in (-18, 18):
            c.shape(E(bx + dx, hy + 112, 12, 9), YELLOW, shade=('#e0a92a', 3, 3), width=3, slop=0)
            c.fill(E(bx + dx, hy + 112, 6, 4), '#fff6c8', slop=0, knock=False)
    if 'bouquet' not in skip:
        c.rng = np.random.default_rng(314)
        bq = (900, STAGE - 290 + 185)
        c.shape(np.array([(bq[0] - 14, bq[1] + 10), (bq[0] + 14, bq[1] + 10), (bq[0] + 6, bq[1] + 70), (bq[0] - 6, bq[1] + 70)], np.float32), '#7db56a', width=4, slop=0)
        for k, (dx, dy) in enumerate([(-24, -6), (0, -16), (24, -6), (-12, 10), (12, 10)]):
            c.shape(E(bq[0] + dx, bq[1] + dy, 17, 15), [ROSE, PINK, WHITE, PINK, ROSE][k], shade=(cartoon.darker([ROSE, PINK, WHITE, PINK, ROSE][k], 0.85), 3, 3), width=3.5, slop=0)
    if 'phone' not in skip:
        c.rng = np.random.default_rng(315)
        phone(c, 1580, 520, 440, 820, rot=-4)
    return c.composite()
