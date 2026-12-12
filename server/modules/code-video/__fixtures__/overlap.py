"""A painter script for paint.test.ts: a blue disc behind a red square that hides its middle."""
from PIL import Image, ImageDraw


def draw(skip):
    img = Image.new('RGB', (200, 200), (236, 226, 205))
    d = ImageDraw.Draw(img)
    if 'disc' not in skip:
        d.ellipse((40, 40, 160, 160), fill=(40, 60, 200))
    if 'square' not in skip:
        d.rectangle((80, 80, 120, 120), fill=(200, 40, 40))
    return img
