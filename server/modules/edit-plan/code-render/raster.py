"""Rasteriser of the code renderer (render.ts starts one per part of the video).

Reads one JSON line per frame on stdin — the pictures and words that frame shows, already worked out by the Timeline's
`frameAt` — draws them over the canvas and writes the raw BGR frame on stdout. No decision is made here: where a picture
goes, how large, how dim and which words are all in the line. (Python + OpenCV + Pillow, like eraser.py.)

usage: raster.py <width> <height>
"""
import json
import math
import sys
from collections import OrderedDict

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

cv2.setNumThreads(2)
sys.stdin.reconfigure(encoding="utf-8")
W, H = int(sys.argv[1]), int(sys.argv[2])
FALLBACK_FONT = "C:/Windows/Fonts/arialbd.ttf" if sys.platform == "win32" else "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
BACKGROUND = (0x20, 0x20, 0x20)

# A picture is kept as contiguous BGR plus its own alpha plane (None: fully opaque), so a frame never re-splits it.
_images: "OrderedDict[str, tuple]" = OrderedDict()
_fonts = {}


def load(path: str):
    got = _images.get(path)
    if got is not None:
        _images.move_to_end(path)
        return got
    raw = cv2.imread(path, cv2.IMREAD_UNCHANGED)
    if raw is None:
        raw = np.array(Image.open(path).convert("RGBA"))[:, :, [2, 1, 0, 3]]
    if raw.ndim == 2:
        raw = cv2.cvtColor(raw, cv2.COLOR_GRAY2BGR)
    alpha = None
    if raw.shape[2] == 4:
        alpha = np.ascontiguousarray(raw[:, :, 3])
        if alpha.min() == 255:
            alpha = None
        raw = np.ascontiguousarray(raw[:, :, :3])
    got = (raw, alpha)
    _images[path] = got
    while len(_images) > 48:
        _images.popitem(last=False)
    return got


def blend(roi: np.ndarray, rgb: np.ndarray, alpha: np.ndarray, opacity: float) -> None:
    """roi = roi·(1−a) + rgb·a on a small part of the canvas (alpha: uint8 plane)."""
    a = (alpha.astype(np.float32) * (opacity / 255.0))[:, :, None]
    roi[:] = (roi * (1.0 - a) + rgb * a).astype(np.uint8)


def put(canvas: np.ndarray, layer: dict) -> None:
    """One picture on the canvas at its exact place and size, in fractions of a pixel: rounded to whole pixels, the size
    and the corner of a slow zoom step at different frames and the picture trembles (each layer at its own beat)."""
    bgr, alpha = load(layer["p"])
    sh, sw = bgr.shape[:2]
    fit = layer["fit"]
    base = max(W / sw, H / sh) if fit == "cover" else min(W / sw, H / sh) if fit == "contain" else 1.0
    k = base * layer["scale"]
    dw, dh = max(2.0, sw * k), max(2.0, sh * k)
    if k < 1:  # Shrunk by area first (a warp alone would skip pixels); the warp then does the last fraction.
        size = (max(2, math.ceil(dw)), max(2, math.ceil(dh)))
        bgr = cv2.resize(bgr, size, interpolation=cv2.INTER_AREA)
        alpha = cv2.resize(alpha, size, interpolation=cv2.INTER_AREA) if alpha is not None else None
    ih, iw = bgr.shape[:2]
    # Source pixel → canvas pixel: centred on the layer's place, scaled, mirrored, turned.
    turn = math.radians(layer["rot"])
    cos, sin = math.cos(turn), math.sin(turn)
    ax, ay = (-dw if layer["fh"] else dw) / iw, dh / ih
    m = np.array([[cos * ax, -sin * ay, 0.0], [sin * ax, cos * ay, 0.0]])
    centre = np.array([(layer["x"] + 1) / 2 * W, (layer["y"] + 1) / 2 * H])
    m[:, 2] = centre - m[:, :2] @ np.array([iw / 2, ih / 2])
    corners = m[:, :2] @ np.array([[0, iw, 0, iw], [0, 0, ih, ih]]) + m[:, 2:]
    left, top = corners.min(axis=1)
    right, bottom = corners.max(axis=1)
    cx0, cy0 = max(0, math.floor(left + 1e-6)), max(0, math.floor(top + 1e-6))
    cx1, cy1 = min(W, math.ceil(right - 1e-6)), min(H, math.ceil(bottom - 1e-6))
    if cx1 <= cx0 or cy1 <= cy0:
        return
    # The same map between pixel centres, from the corner of the visible patch.
    m[:, 2] += m[:, :2] @ np.array([0.5, 0.5]) - 0.5 - np.array([cx0, cy0])
    out = (cx1 - cx0, cy1 - cy0)
    part = cv2.warpAffine(bgr, m, out, flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    # An upright picture reaching past every side of its patch covers it whole: no coverage plane to work out.
    covers = not layer["rot"] and left <= cx0 + 1e-3 and top <= cy0 + 1e-3 and right >= cx1 - 1e-3 and bottom >= cy1 - 1e-3
    plane = None
    if alpha is not None or not covers:
        source = alpha if alpha is not None else np.full((ih, iw), 255, np.uint8)
        plane = cv2.warpAffine(source, m, out, flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
    roi = canvas[cy0:cy1, cx0:cx1]
    dim = layer["dim"]
    if dim:
        part = np.clip(part.astype(np.float32) * max(0.0, 1.0 + dim), 0, 255).astype(np.uint8)
    if plane is None and layer["op"] >= 0.999:
        roi[:] = part
        return
    blend(roi, part, plane if plane is not None else np.full(part.shape[:2], 255, np.uint8), layer["op"])


def font(size: int, file) -> ImageFont.FreeTypeFont:
    key = (size, file)
    f = _fonts.get(key)
    if f is None:
        try:
            f = ImageFont.truetype(file or FALLBACK_FONT, size)
        except OSError:
            f = ImageFont.truetype(FALLBACK_FONT, size)
        _fonts[key] = f
    return f


def rgb(value: str):
    value = value.lstrip("#")
    if len(value) == 3:
        value = "".join(c * 2 for c in value)
    return tuple(int(value[i : i + 2], 16) for i in (0, 2, 4))


def words(canvas: np.ndarray, items: list) -> None:
    """Each item is lines of runs (a run = a stretch in one colour/size/font), centred on the item's place, with an
    optional hard or soft shadow. Only a band round the item is drawn (an RGBA picture of its own), then blended."""
    for it in items:
        lines = [ln for ln in it["lines"] if any(r["text"].strip() for r in ln)]
        if not lines:
            continue
        shadow = it.get("shadow")
        height = max(r["size"] for ln in lines for r in ln)
        pad = max(r["strokeW"] for ln in lines for r in ln) + 4
        if shadow:
            pad += int(abs(shadow["dx"]) + abs(shadow["dy"]) + 3 * shadow["blur"]) + 1
        rows = []
        for i, line in enumerate(lines):
            fonts = [font(r["size"], r["font"]) for r in line]
            widths = [f.getlength(r["text"]) for f, r in zip(fonts, line)]
            cx = (it["x"] + 1) / 2 * W
            cy = (it["y"] + 1) / 2 * H + (i - (len(lines) - 1) / 2) * height * 1.25
            rows.append((fonts, widths, cx - sum(widths) / 2, cy, line))
        left = max(0, int(min(r[2] for r in rows)) - pad)
        right = min(W, int(max(r[2] + sum(r[1]) for r in rows)) + pad)
        top = max(0, int(min(r[3] for r in rows) - height) - pad)
        bottom = min(H, int(max(r[3] for r in rows) + height) + pad)
        if right <= left or bottom <= top:
            continue
        size = (right - left, bottom - top)

        def draw_all(draw, dx, dy, colour=None):
            for fonts, widths, x, y, line in rows:
                for f, r, w in zip(fonts, line, widths):
                    fill = rgb(colour or r["color"])
                    edge = rgb(colour or r["stroke"])
                    draw.text((x - left + dx, y - top + dy), r["text"], font=f, fill=(*fill, 255), anchor="lm",
                              stroke_width=r["strokeW"], stroke_fill=(*edge, 255))
                    x += w

        layer = Image.new("RGBA", size, (0, 0, 0, 0))
        if shadow:
            under = Image.new("RGBA", size, (0, 0, 0, 0))
            draw_all(ImageDraw.Draw(under), shadow["dx"], shadow["dy"], shadow["color"])
            if shadow["blur"] > 0.3:
                under = under.filter(ImageFilter.GaussianBlur(shadow["blur"]))
            if shadow["alpha"] < 1:
                faded = np.asarray(under).copy()
                faded[:, :, 3] = (faded[:, :, 3] * shadow["alpha"]).astype(np.uint8)
                under = Image.fromarray(faded, "RGBA")
            layer = Image.alpha_composite(layer, under)
        top_layer = Image.new("RGBA", size, (0, 0, 0, 0))
        draw_all(ImageDraw.Draw(top_layer), 0, 0)
        layer = Image.alpha_composite(layer, top_layer)
        rgba = np.asarray(layer)
        blend(canvas[top:bottom, left:right], rgba[:, :, 2::-1], np.ascontiguousarray(rgba[:, :, 3]), it["op"])


def main() -> None:
    out = sys.stdout.buffer
    canvas = np.empty((H, W, 3), np.uint8)
    for line in sys.stdin:
        frame = json.loads(line)
        canvas[:] = BACKGROUND
        for layer in frame["layers"]:
            put(canvas, layer)
        words(canvas, frame["words"])
        out.write(memoryview(canvas))
    out.flush()


main()
