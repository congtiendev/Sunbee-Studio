"""Two people, each a layer, and one standing in the plate: the painter says where each layer's head is."""
import numpy as np
from cartoon import Cartoon
from figures import lan

W, H = 640, 360


def draw(skip):
    c = Cartoon(W, H, seed=3)
    c.rng = np.random.default_rng(1)
    c.fill(np.array([(0, 0), (W, 0), (W, H), (0, H)], np.float32), '#dfeee6', slop=0)
    c.rng = np.random.default_rng(2)
    lan(c, 80, 330, s=0.5)
    if 'lan' not in skip:
        c.rng = np.random.default_rng(3)
        lan(c, 240, 330, s=0.6, facing="right")
    if 'hung' not in skip:
        c.rng = np.random.default_rng(4)
        lan(c, 460, 330, s=0.7, facing="left")
    return c.composite()
