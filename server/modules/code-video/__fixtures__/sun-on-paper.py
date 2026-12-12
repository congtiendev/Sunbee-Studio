"""A tiny painter script for paint.test.ts: grainy paper, a red sun and a word with Vietnamese marks."""
import numpy as np
from PIL import Image, ImageDraw

import cartoon


def draw(skip):
    rng = np.random.default_rng(7)
    px = np.clip(np.full((240, 320, 3), (236, 226, 205), np.float32) + rng.normal(0, 4, (240, 320, 1)), 0, 255)
    img = Image.fromarray(px.astype(np.uint8))
    d = ImageDraw.Draw(img)
    if 'sun' not in skip:
        d.ellipse((60, 40, 140, 120), fill=(200, 40, 40))
    if 'sign' not in skip:
        d.text((170, 160), 'GIẢM 70%', fill=(20, 20, 20), font=cartoon._font('vi_sign', 36))
    return img
