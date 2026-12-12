"""Rasteriser of the code renderer (render.ts starts one per part of the video).

Reads one JSON line per frame on stdin — the pictures and words that frame shows, already worked out by the Timeline's
`frameAt` — draws them over the canvas and writes the raw BGR frame on stdout. No decision is made here: where a picture
goes, how large, how dim and which words are all in the line. (Python + OpenCV + Pillow, like eraser.py.)

usage: raster.py <width> <height>
"""
import json
import sys
from collections import OrderedDict

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

cv2.setNumThreads(2)
sys.stdin.reconfigure(encoding="utf-8")
W, H = int(sys.argv[1]), int(sys.argv[2])
FALLBACK_FONT = "C:/Windows/Fonts/arialbd.ttf"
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
    bgr, alpha = load(layer["p"])
    sh, sw = bgr.shape[:2]
    fit = layer["fit"]
    base = max(W / sw, H / sh) if fit == "cover" else min(W / sw, H / sh) if fit == "contain" else 1.0
    k = base * layer["scale"]
    w, h = max(2, round(sw * k)), max(2, round(sh * k))
    mode = cv2.INTER_AREA if k < 1 else cv2.INTER_LINEAR
    img = cv2.resize(bgr, (w, h), interpolation=mode)
    a = cv2.resize(alpha, (w, h), interpolation=mode) if alpha is not None else None
    if layer["fh"]:
        img = cv2.flip(img, 1)
        a = cv2.flip(a, 1) if a is not None else None
    if layer["rot"]:
        full = a if a is not None else np.full((h, w), 255, np.uint8)
        m = cv2.getRotationMatrix2D((w / 2, h / 2), -layer["rot"], 1.0)
        c, s = abs(m[0, 0]), abs(m[0, 1])
        nw, nh = int(h * s + w * c), int(h * c + w * s)
        m[0, 2] += nw / 2 - w / 2
        m[1, 2] += nh / 2 - h / 2
        img = cv2.warpAffine(img, m, (nw, nh), flags=cv2.INTER_LINEAR)
        a = cv2.warpAffine(full, m, (nw, nh), flags=cv2.INTER_LINEAR)
        h, w = img.shape[:2]
    x0 = round((layer["x"] + 1) / 2 * W - w / 2)
    y0 = round((layer["y"] + 1) / 2 * H - h / 2)
    cx0, cy0, cx1, cy1 = max(0, x0), max(0, y0), min(W, x0 + w), min(H, y0 + h)
    if cx1 <= cx0 or cy1 <= cy0:
        return
    sx, sy = cx0 - x0, cy0 - y0
    part = img[sy : sy + (cy1 - cy0), sx : sx + (cx1 - cx0)]
    roi = canvas[cy0:cy1, cx0:cx1]
    dim = layer["dim"]
    if dim:
        part = np.clip(part.astype(np.float32) * max(0.0, 1.0 + dim), 0, 255).astype(np.uint8)
    if a is None and layer["op"] >= 0.999:
        roi[:] = part
        return
    plane = a[sy : sy + (cy1 - cy0), sx : sx + (cx1 - cx0)] if a is not None else np.full(part.shape[:2], 255, np.uint8)
    blend(roi, part, plane, layer["op"])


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
