"""Puppet frames: one fixed body picture, mouth and eyes swapped from a face sheet (the "puppet" character style).

The face sheet is a 3x2 grid of the same head and shoulders: 1 mouth closed (as on the body), 2 "a", 3 "u", 4 "e",
5 lips pressed, 6 the eyes of the shot (closed for a blink, or a reaction). Each cell is laid over the body by its own
lines (SIFT + affine), the mouth and the eyes are found by what differs from cell 1, and only those patches are pasted on
the body — every other pixel of every frame is the body's own, so nothing in the drawing can boil or jump.

Reads one request as JSON on stdin: {"body": path, "sheet": path, "out": dir}. Answers JSON on stdout:
{"ok": true, "frames": {"m1e0": path, ...}, "checks": {...}} or {"ok": false, "error": "..."}.
m1..m5 are the mouths (cells 1..5), e0 the body's own eyes, e1 the eyes of cell 6. When cell 6 also draws another mouth
(the grimace: bared teeth with wide eyes), m6e1 is that whole face.
"""

import json
import os
import sys

import cv2
import numpy as np

COLS, ROWS = 3, 2
MOUTHS = (2, 3, 4, 5)
EYE_CELL = 6


class Refused(Exception):
    """The sheet can't be laid over this body; the reason goes to the person."""


def read_rgba(path):
    data = np.fromfile(path, dtype=np.uint8)
    img = cv2.imdecode(data, cv2.IMREAD_UNCHANGED)
    if img is None:
        raise Refused("không đọc được ảnh " + os.path.basename(path))
    if img.ndim == 2:
        img = cv2.cvtColor(img, cv2.COLOR_GRAY2BGRA)
    elif img.shape[2] == 3:
        img = cv2.cvtColor(img, cv2.COLOR_BGR2BGRA)
    return img


def write_png(path, img):
    ok, buf = cv2.imencode(".png", img)
    if not ok:
        raise Refused("không ghi được khung")
    buf.tofile(path)


def flat(img):
    a = img[:, :, 3:].astype(np.float32) / 255
    return (img[:, :, :3] * a + 255 * (1 - a)).astype(np.uint8)


def gray(img):
    return cv2.cvtColor(flat(img), cv2.COLOR_BGR2GRAY)


def features(sift, img):
    return sift.detectAndCompute(gray(img), None)


def affine_to(sift, img, kt, dt, ransac):
    """The affine that lays `img` over the picture the keys (kt, dt) were read from, and how well it fits."""
    k, d = features(sift, img)
    if d is None or dt is None or len(k) < 8:
        raise Refused("tấm mặt quá ít nét để khớp")
    pairs = cv2.BFMatcher().knnMatch(d, dt, k=2)
    good = [p[0] for p in pairs if len(p) == 2 and p[0].distance < 0.8 * p[1].distance]
    if len(good) < 8:
        raise Refused("tấm mặt không giống thân (không tìm được điểm khớp)")
    src = np.float32([k[g.queryIdx].pt for g in good])
    dst = np.float32([kt[g.trainIdx].pt for g in good])
    cv2.setRNGSeed(0)
    m, inliers = cv2.estimateAffine2D(src, dst, ransacReprojThreshold=ransac, maxIters=5000, confidence=0.999)
    if m is None:
        raise Refused("tấm mặt không giống thân (không khớp được)")
    keep = inliers[:, 0] == 1
    error = np.linalg.norm(cv2.transform(src[None], m)[0] - dst, axis=1)[keep]
    return m, int(keep.sum()), float(np.median(error))


def affine3(m):
    return np.vstack([m, [0, 0, 1]])


def warp(img, m, size):
    return cv2.warpAffine(img, m[:2], size, flags=cv2.INTER_AREA)


def split(sheet):
    h, w = sheet.shape[0] // ROWS, sheet.shape[1] // COLS
    cells = []
    for r in range(ROWS):
        for c in range(COLS):
            cell = sheet[r * h:(r + 1) * h, c * w:(c + 1) * w].copy()
            # A grid line drawn between the cells is not part of the face.
            edge = max(2, min(h, w) // 100)
            cell[:edge], cell[-edge:], cell[:, :edge], cell[:, -edge:] = 255, 255, 255, 255
            cells.append(cell)
    return cells


def difference(a, b, valid, sigma, slack):
    """Where the two drawings really differ. A line drawn up to `slack` px aside is the same line: the cells of a sheet
    are redrawn by hand-like strokes, and a plain difference lights up every outline of hair, glasses and clothes."""
    x, y = flat(a), flat(b)
    around = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (slack * 2 + 1,) * 2)

    def outside(p, q):  # how far each pixel of p is from every tone q has nearby
        return cv2.max(cv2.subtract(cv2.erode(q, around), p), cv2.subtract(p, cv2.dilate(q, around)))

    d = cv2.max(outside(x, y), outside(y, x)).astype(np.float32).max(axis=2)
    d = cv2.GaussianBlur(d, (0, 0), sigma)
    d[valid == 0] = 0
    return d


def components(mask):
    count, labels, stats, centres = cv2.connectedComponentsWithStats(mask.astype(np.uint8), 8)
    found = []
    for i in range(1, count):
        x, y, w, h, area = stats[i]
        found.append({"mask": labels == i, "area": int(area), "x": int(x), "y": int(y), "w": int(w), "h": int(h),
                      "cx": float(centres[i][0]), "cy": float(centres[i][1])})
    return sorted(found, key=lambda c: -c["area"])


def hull_of(mask, grow):
    points = cv2.findNonZero(mask.astype(np.uint8))
    out = np.zeros(mask.shape, np.uint8)
    cv2.fillConvexPoly(out, cv2.convexHull(points), 1)
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (grow * 2 + 1, grow * 2 + 1))
    return cv2.dilate(out, k)


def nudge(base_gray, src, mask, reach):
    """Small shift that lays a cell's surroundings of a part exactly over the body's (the part itself left out)."""
    ys, xs = np.nonzero(mask)
    h, w = base_gray.shape
    y0, y1 = max(0, ys.min() - reach), min(h, ys.max() + reach)
    x0, x1 = max(0, xs.min() - reach), min(w, xs.max() + reach)
    a = base_gray[y0:y1, x0:x1].astype(np.float32)
    b = gray(src)[y0:y1, x0:x1].astype(np.float32)
    around = (cv2.dilate(mask, np.ones((3, 3)))[y0:y1, x0:x1] == 0).astype(np.uint8)
    m = np.eye(2, 3, dtype=np.float32)
    try:
        _, m = cv2.findTransformECC(a, b, m, cv2.MOTION_TRANSLATION,
                                    (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 100, 1e-5), around, 5)
    except cv2.error:
        return 0.0, 0.0
    dx, dy = float(m[0, 2]), float(m[1, 2])
    return (dx, dy) if abs(dx) <= reach / 3 and abs(dy) <= reach / 3 else (0.0, 0.0)


def shifted(img, dx, dy):
    size = (img.shape[1], img.shape[0])
    return cv2.warpAffine(img, np.float32([[1, 0, -dx], [0, 1, -dy]]), size, flags=cv2.INTER_LANCZOS4)


def paste(dst, src, mask, feather):
    """`src` inside `mask` on `dst`, its tone matched on the rim; answers the picture and how far the rim still differs."""
    k = max(3, int(round(feather * 2)) | 1)
    ring = (cv2.dilate(mask, np.ones((k, k))) - cv2.erode(mask, np.ones((k + 4, k + 4)))) > 0
    g = dst[:, :, :3].astype(np.float32).mean(axis=2)
    gs = src[:, :, :3].astype(np.float32).mean(axis=2)
    plain = ring & (g > 90) & (np.abs(g - gs) < 40) & (dst[:, :, 3] > 200)
    tone = np.zeros(3, np.float32)
    if plain.sum() > 30:
        tone = np.median(dst[plain][:, :3].astype(np.float32), 0) - np.median(src[plain][:, :3].astype(np.float32), 0)
    matched = src[:, :, :3].astype(np.float32) + np.clip(tone, -30, 30)
    soft = cv2.GaussianBlur(mask.astype(np.float32), (0, 0), feather)[..., None]
    soft[dst[:, :, 3] < 128] = 0
    out = dst.copy()
    out[:, :, :3] = np.clip(dst[:, :, :3] * (1 - soft) + matched * soft, 0, 255).astype(np.uint8)
    rim = plain & (g > 140)
    seam = 0.0
    if rim.sum() > 30:
        seam = float(np.percentile(np.abs(out[rim][:, :3].astype(np.float32) - dst[rim][:, :3].astype(np.float32)).mean(1), 95))
    return out, seam


def white_mask(img):
    """Where a drawing is near-white (teeth, the whites of the eyes; skin and the inside of a mouth are never that pale)."""
    hsv = cv2.cvtColor(flat(img), cv2.COLOR_BGR2HSV)
    return (hsv[..., 1] < 50) & (hsv[..., 2] > 215)


def whites(img, mask):
    """How many pixels of `mask` are drawn near-white."""
    return int((white_mask(img) & (mask > 0)).sum())


def compose(request):
    body = read_rgba(request["body"])
    body[..., 3][body[..., 3] >= 250] = 255
    h, w = body.shape[:2]
    cells = split(read_rgba(request["sheet"]))
    sift = cv2.SIFT_create(contrastThreshold=0.008)

    kb, db = features(sift, body)
    to_body, inliers, error = affine_to(sift, cells[0], kb, db, max(3.0, h / 250))
    sx, sy = float(np.linalg.norm(to_body[:, 0])), float(np.linalg.norm(to_body[:, 1]))
    turn = float(np.degrees(np.arctan2(to_body[1, 0], to_body[0, 0])))
    if inliers < 10 or error > max(4.0, h / 200) or abs(sx / sy - 1) > 0.12 or abs(turn) > 12:
        raise Refused(f"tấm mặt không khớp thân (khớp {inliers} điểm, lệch {error:.1f}px, xoay {turn:.0f}°)")

    k1, d1 = features(sift, cells[0])
    laid = []
    for i, cell in enumerate(cells):
        rel = np.float32([[1, 0, 0], [0, 1, 0]])
        if i:
            rel, _, _ = affine_to(sift, cell, k1, d1, 3.0)
        laid.append(warp(cell, affine3(to_body) @ affine3(rel), (w, h)))

    # Where a cell has a drawing at all, well inside the body's own.
    cell_h, cell_w = cells[0].shape[:2]
    inside = warp(np.full((cell_h, cell_w), 255, np.uint8), affine3(to_body), (w, h))
    valid = ((inside > 250) & (body[..., 3] > 200)).astype(np.uint8)
    valid = cv2.erode(valid, np.ones((7, 7)))

    face = cell_w * (sx + sy) / 2  # the sheet cell's width on the body: every size below is a share of it
    sigma = max(1.5, face / 400)
    slack = max(2, int(round(face * 0.006)))
    differs = {k: difference(laid[k - 1], laid[0], valid, sigma, slack) for k in (*MOUTHS, EYE_CELL)}

    # The mouth: what cells 2..5 change, averaged, so a line drawn a hair off in one cell doesn't count. Only a patch
    # no bigger than a mouth can be one: a hoodie or a hairline redrawn elsewhere is often the larger difference.
    mean = sum(differs[k] for k in MOUTHS) / len(MOUTHS)
    changes = [p for p in components(mean > 22) if p["area"] > (face * 0.02) ** 2]
    parts = [p for p in changes if p["w"] <= face * 0.45 and p["h"] <= face * 0.35]
    if not parts:
        raise Refused("phần khác nhau giữa các ô không chỉ ở miệng (cả mặt bị vẽ lại)" if changes
                      else "không thấy miệng khác nhau giữa các ô của tấm mặt")
    lead = max(parts, key=lambda p: float(mean[p["mask"]].sum()))
    mouth_seed = lead["mask"].astype(np.uint8)
    for k in MOUTHS:  # a wide mouth of one cell reaches further than the average
        for p in components(differs[k] > 34):
            if (p["mask"] & lead["mask"]).any() and p["w"] < face * 0.45 and p["h"] < face * 0.35:
                mouth_seed |= p["mask"].astype(np.uint8)
    mouth = hull_of(mouth_seed, max(2, int(face * 0.012))) & valid

    # The eyes of cell 6: what it changes above the mouth, no wider than a face.
    eye_diff = differs[EYE_CELL]
    eyes = np.zeros((h, w), np.uint8)
    changed = cv2.morphologyEx((eye_diff > 22).astype(np.uint8), cv2.MORPH_CLOSE,
                               cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(face * 0.02) | 1,) * 2))
    above = [p for p in components(changed)
             if p["cy"] < lead["cy"] - lead["h"] / 2 and lead["cy"] - p["cy"] < face * 0.5
             and abs(p["cx"] - lead["cx"]) < face * 0.3 and p["w"] < face * 0.4 and p["h"] < face * 0.25
             and p["area"] > (face * 0.012) ** 2]
    for p in above[:4]:
        if p["area"] >= above[0]["area"] * 0.15:
            eyes |= hull_of(p["mask"], max(3, int(face * 0.018)))
    if eyes.any():
        # The glasses stay the body's own: a sheet redraws their frame a few px off, and pasted with the eyes it came
        # out doubled and smeared. A thick dark stroke wider than any eye is the frame, on either drawing (thick: an
        # eye's thin outline often touches it, and is not the frame); with that left out, the patch can reach further,
        # so nothing of the body's own eyes is left around the new ones.
        def round_of(r):
            return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (r * 2 + 1,) * 2)

        held = np.zeros((h, w), np.uint8)
        for drawing in (body, laid[EYE_CELL - 1]):
            dark = ((gray(drawing) < 80) & (body[..., 3] > 200)).astype(np.uint8)
            for p in components(cv2.morphologyEx(dark, cv2.MORPH_OPEN, round_of(max(1, int(round(face * 0.003)))))):
                if p["w"] > face * 0.2:
                    held |= p["mask"].astype(np.uint8)
        # All of both drawings' eye whites and the lines around them: a patch that stopped where the change was
        # strongest left a white crescent of the open eye above a closed one.
        near = cv2.dilate(eyes, round_of(max(3, int(face * 0.04))))
        for drawing in (body, laid[EYE_CELL - 1]):
            for p in components(white_mask(drawing) & (near > 0) & (held == 0)):
                if p["area"] > (face * 0.008) ** 2:
                    eyes |= cv2.dilate(p["mask"].astype(np.uint8), round_of(max(3, int(face * 0.022))))
        eyes &= 1 - cv2.dilate(held, round_of(1))
    eyes &= valid & (1 - cv2.dilate(mouth, np.ones((5, 5))))

    # A mouth of cell 6's own (teeth with the wide eyes): what it changes around the talking mouths.
    other = np.zeros((h, w), np.uint8)
    for p in components(changed):
        if (abs(p["cx"] - lead["cx"]) < face * 0.15 and abs(p["cy"] - lead["cy"]) < face * 0.1
                and p["w"] < face * 0.45 and p["h"] < face * 0.3 and p["area"] > (face * 0.03) ** 2):
            other |= p["mask"].astype(np.uint8)
    if other.any():
        other = hull_of(other | (mouth_seed & (eye_diff > 22)), max(2, int(face * 0.012))) & valid & (1 - eyes)

    base_gray = gray(body)
    reach = max(12, int(face * 0.08))
    feather = max(1.5, face / 260)
    os.makedirs(request["out"], exist_ok=True)

    patches = {1: None}
    seams = []
    for k in MOUTHS:
        dx, dy = nudge(base_gray, laid[k - 1], mouth, reach)
        patches[k] = shifted(laid[k - 1], dx, dy)
    eye_patch = None
    if eyes.any():
        dx, dy = nudge(base_gray, laid[EYE_CELL - 1], eyes, reach)
        eye_patch = shifted(laid[EYE_CELL - 1], dx, dy)

    # A talking mouth never shows teeth, whatever the sheet drew: such a cell borrows another one's mouth.
    bare = whites(body, mouth)
    shown = {k: whites(patches[k], mouth) - bare for k in MOUTHS}
    toothed = [k for k in MOUTHS if shown[k] > (face * 0.015) ** 2]
    for k in toothed:
        patches[k] = next((patches[other] for other in (2, 4, 3, 5) if other not in toothed), None)

    frames = {}
    for k in (1, *MOUTHS):
        img = body
        if patches[k] is not None:
            img, seam = paste(body, patches[k], mouth, feather)
            seams.append(seam)
        for e in (0, 1):
            if e and eye_patch is None:
                continue
            out = img
            if e:
                out, seam = paste(img, eye_patch, eyes, feather * 0.6)
                seams.append(seam)
            path = os.path.join(request["out"], f"m{k}e{e}.png")
            write_png(path, out)
            frames[f"m{k}e{e}"] = path

    if other.any():
        dx, dy = nudge(base_gray, laid[EYE_CELL - 1], other, reach)
        out, seam = paste(body, shifted(laid[EYE_CELL - 1], dx, dy), other, feather)
        seams.append(seam)
        if eye_patch is not None:
            out, seam = paste(out, eye_patch, eyes, feather * 0.6)
            seams.append(seam)
        path = os.path.join(request["out"], "m6e1.png")
        write_png(path, out)
        frames["m6e1"] = path

    def box(mask):
        ys, xs = np.nonzero(mask)
        return [round(int(xs.min()) / w, 4), round(int(ys.min()) / h, 4),
                round(int(xs.max() - xs.min()) / w, 4), round(int(ys.max() - ys.min()) / h, 4)]

    return {"frames": frames, "checks": {
        "inliers": inliers, "errorPx": round(error, 2), "scale": round((sx + sy) / 2, 3),
        "seamP95": round(max(seams), 1) if seams else 0,
        "mouth": box(mouth), "eyes": box(eyes) if eyes.any() else None,
        "teethCells": toothed, "teethPixels": shown, "teethLimit": round((face * 0.015) ** 2),
    }}


def main():
    try:
        request = json.loads(sys.stdin.buffer.read().decode("utf-8"))
        answer = {"ok": True, **compose(request)}
    except Refused as error:
        answer = {"ok": False, "error": str(error)}
    except Exception as error:  # the caller shows it; a half-answer would look like success
        answer = {"ok": False, "error": f"{type(error).__name__}: {error}"}
    sys.stdout.buffer.write(json.dumps(answer, ensure_ascii=False).encode("utf-8"))


if __name__ == "__main__":
    main()
