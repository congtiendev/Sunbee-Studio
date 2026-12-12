"""B6 trial: one function draws a standing person in the cartoon style, so a character looks the same in every scene.
(feet at (x, y), s = scale: a person is ~330 px tall at s = 1)."""
import numpy as np
import cartoon
from cartoon import Cartoon, WHITE

E, R, P = Cartoon.ellipse_pts, Cartoon.rrect_pts, Cartoon.place
SKIN, SKIN_D, HAIR = '#f2c39a', '#d99b6f', '#2e2420'


def person(c, x, y, s=1.0, top='#f2f2ec', bottom='#3b4a6b', mood='smile', hair='fringe', dress=None, suit=False,
           hands=None, tie='#c8323a', veil=False, bun=False):
    """hands: [(dx, dy), (dx, dy)] where each hand ends, relative to (x, y - 330 s); default: hanging down."""
    u = s
    head_y = y - 290 * u
    shoulder_y = y - 225 * u
    if dress:                                                            # a long dress to the ground
        skirt = np.array([(x - 38 * u, y - 150 * u), (x + 38 * u, y - 150 * u), (x + 74 * u, y - 4 * u), (x - 74 * u, y - 4 * u)], np.float32)
        c.shape(Cartoon.densify(skirt, 6), dress, shade=(cartoon.darker(dress, 0.88), 10, 4), width=5, slop=1.2)
    else:
        for sx in (-1, 1):
            c.shape(R(x + sx * 17 * u - 13 * u, y - 118 * u, x + sx * 17 * u + 13 * u, y, 5), bottom, width=4.5, slop=1)
            c.shape(E(x + sx * 20 * u, y - 2 * u, 17 * u, 8 * u), '#2d2a2c', width=3, slop=0)
    body = top if not dress else dress
    torso = R(x - 38 * u, shoulder_y, x + 38 * u, y - 108 * u if not dress else y - 140 * u, (22, 22, 8, 8))
    if hands is None:
        hands = [(-52, 150), (52, 150)]
    for sx, (hx, hy) in zip((-1, 1), hands):
        c.arm((x + sx * 32 * u, shoulder_y + 14 * u), (x + hx * u, head_y + hy * u), bend=0.2 * sx, width=5.5, hand=17 * u,
              thumb=sx)
    c.shape(torso, body, shade=(cartoon.darker(body), 12, 6), width=5.5, slop=1.5)
    if suit:                                                             # white shirt and a tie in the open jacket
        c.fill(np.array([(x - 14 * u, shoulder_y + 2), (x + 14 * u, shoulder_y + 2), (x, shoulder_y + 70 * u)], np.float32), WHITE, slop=0, knock=False)
        c.shape(np.array([(x - 6 * u, shoulder_y + 8 * u), (x + 6 * u, shoulder_y + 8 * u), (x + 4 * u, shoulder_y + 56 * u), (x, shoulder_y + 64 * u), (x - 4 * u, shoulder_y + 56 * u)], np.float32), tie, width=3, slop=0)
    if hair == 'long':
        c.shape(R(x - 42 * u, head_y - 38 * u, x + 42 * u, head_y + 56 * u, 22), HAIR, width=4.5, slop=1)
    if veil:
        c.shape(E(x, head_y + 30 * u, 50 * u, 82 * u), '#f6f3ff', shade=('#dcd7ee', 8, 6), width=3.5, slop=1)
    hd = E(x, head_y, 36 * u, 38 * u)
    F = c.fill(hd, SKIN)
    c.shade(hd, SKIN_D, (10, 8), clip=F)
    c.outline(hd, 5, 0.35)
    topc = [(x + np.cos(np.deg2rad(a)) * 39 * u, head_y - 4 * u - np.sin(np.deg2rad(a)) * 40 * u) for a in np.linspace(-4, 184, 28)]
    if hair == 'crop':
        h = np.array(topc[3:-3] + [(x - 30 * u, head_y - 22 * u), (x + 30 * u, head_y - 22 * u)], np.float32)
    elif hair == 'swept':
        h = np.array(topc + [(x - 36 * u, head_y - 2 * u), (x - 10 * u, head_y - 22 * u), (x + 30 * u, head_y - 12 * u)], np.float32)
    else:
        h = np.array(topc + [(x - 34 * u, head_y - 14 * u), (x + 34 * u, head_y - 14 * u)], np.float32)
    c.shape(h, HAIR, width=4.5, slop=1)
    if bun:
        c.shape(E(x + 4 * u, head_y - 50 * u, 16 * u, 14 * u), HAIR, width=4, slop=0)
    if veil:                                                             # a little crown of flowers
        for k in range(5):
            c.shape(E(x - 28 * u + k * 14 * u, head_y - 38 * u + abs(k - 2) * 3, 7 * u, 7 * u), '#f7a8c4', width=2.5, slop=0)
    c.face(x, head_y + 8 * u, 46 * u, mood, width=3.6)
    return (x, head_y)


def phone(c, cx, cy, w, h, rot=0.0, screen='#bfe8ff'):
    """a phone seen from the front, (cx, cy) its centre; the screen is left plain for words laid over it."""
    c.shape(P(R(-w / 2, -h / 2, w / 2, h / 2, 26), cx, cy, 1, rot), '#2b2d38', width=6, slop=0.5)
    c.fill(P(R(-w / 2 + 16, -h / 2 + 34, w / 2 - 16, h / 2 - 30, 10), cx, cy, 1, rot), screen, slop=0, knock=False)
    c.fill(P(R(-30, -h / 2 + 14, 30, -h / 2 + 22, 4), cx, cy, 1, rot), '#565a6a', slop=0, knock=False)
