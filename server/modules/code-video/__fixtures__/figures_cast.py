"""A figures module in the contract of plan 2026-12-11 task 3: one function per character with facing and pose, each
returning its head (centre x, centre y, height), plus the cast sheet's canvas and picture."""
import numpy as np
from cartoon import Cartoon

E = Cartoon.ellipse_pts
UNIT = 420 / 330


def sheet_canvas(w, h):
    return Cartoon(w, h)


def sheet_image(c):
    return c.composite()


def lan(c, x, y, s=1.0, mood="smile", facing="front", pose="stand"):
    u = s * UNIT
    sit = 60 * u if pose == "sit" else 0
    hy = y - 280 * u + sit + (18 * u if pose == "bow" else 0)
    c.shape(E(x, y - 150 * u + sit, 40 * u, 110 * u), '#f2f2ec', width=4)
    hd = E(x + (8 * u if facing == "right" else -8 * u if facing == "left" else 0), hy, 36 * u, 38 * u)
    c.fill(hd, '#2e2420' if facing == "back" else '#f2c39a')
    c.outline(hd, 5, 0.35)
    if facing != "back":
        c.face(x, hy + 8 * u, 46 * u, mood, width=3.6)
    if pose == "hold":
        c.shape(E(x + 30 * u, y - 190 * u, 14 * u, 22 * u), '#333333', width=3)
    return (x, hy, 76 * u)


def bad(c, x, y, s=1.0, mood="smile", facing="front", pose="stand"):
    c.fill(E(x, y - 100, 30, 30), '#000000')
