"""A painter script for paint.test.ts: a sign and a numbered badge on paper, so the painter reports where words are."""
from cartoon import Cartoon


def draw(skip):
    c = Cartoon(1920, 1080, seed=5)
    c.letter('GIẢM 70%', 400, 300, 60, font='vi_sign')
    if 'badge' not in skip:
        c.badge(900, 200, 40, '7')
    return c.composite()
