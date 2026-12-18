"""Prepares a character picture for the paper dancer (public/paper-dancer/), BEFORE it is cut into parts that move.

Local models only (the app's image tools: SAM vit_b, LaMa big-lama, both on CPU, from data/models):
  1. the background comes off (server/modules/image-tools/eraser.py `background`: flat colour = flood + grabCut, anything else = SAM);
  2. pockets of background left inside the figure (between an arm and the body, between the legs) and stray bits go;
  3. the body behind the arms is painted in by LaMa, so that when an arm lifts away the torso is whole, not a thin slab.

Serves the page on http://127.0.0.1:4410 (POST /prep with the picture's bytes; GET /health):
    data/python/bin/python scripts/paper-dancer-prep.py            (start the server)
    data/python/bin/python scripts/paper-dancer-prep.py in.png out_dir     (one picture, writes figure.png + underlay.png + info.json)
"""
import base64
import time
import json
import os
import sys
import tempfile

import cv2
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "server", "modules", "image-tools"))
import eraser  # noqa: E402  (the app's own tools: background, SAM, LaMa)

MAX_H = 900


def keep_main(alpha):
    """The figure and any big piece of it; specks and stray bits go."""
    n, lab, stats, _ = cv2.connectedComponentsWithStats((alpha > 128).astype(np.uint8), connectivity=4)
    if n <= 1:
        return alpha
    big = stats[1:, cv2.CC_STAT_AREA].max()
    keep = np.zeros(n, bool)
    for i in range(1, n):
        keep[i] = stats[i, cv2.CC_STAT_AREA] >= big * 0.06
    out = alpha.copy()
    out[~keep[lab]] = 0
    return out


def drop_pockets(bgr, alpha, bg_lab):
    """Background colour left INSIDE the figure (not reached from the border): sizeable pockets are taken out."""
    lab = cv2.cvtColor(cv2.pyrMeanShiftFiltering(np.ascontiguousarray(bgr), 5, 12), cv2.COLOR_BGR2LAB).astype(np.float32)
    near = (np.linalg.norm(lab - bg_lab, axis=2) < 14) & (alpha > 128)
    n, lab_cc, stats, _ = cv2.connectedComponentsWithStats(near.astype(np.uint8), connectivity=4)
    h, w = alpha.shape
    out = alpha.copy()
    removed = 0
    for i in range(1, n):
        area = stats[i, cv2.CC_STAT_AREA]
        if 0.0015 * h * w < area < 0.08 * h * w:
            out[lab_cc == i] = 0
            removed += int(area)
    return out, removed


def guess_cuts(alpha):
    """neck, hip, body half-width, centre (px) from the silhouette: the same reading as public/paper-dancer/convert.js `guessCuts`."""
    h, w = alpha.shape
    op = alpha > 128
    xs = np.arange(w)
    rows = [np.nonzero(op[y])[0] for y in range(h)]
    width = np.array([len(r) and r[-1] - r[0] + 1 for r in rows], float)
    band = op[int(h * 0.15):int(h * 0.55)]
    cx = float((band * xs).sum() / max(1, band.sum()))
    win = max(2, round(w * 0.02))
    hip, run = -1, 0
    for y in range(int(h * 0.42), int(h * 0.92)):
        r = rows[y]
        gap = not op[y, int(cx - win):int(cx + win) + 1].any()
        sides = len(r) and r[0] < cx - win * 2 and r[-1] > cx + win * 2
        if gap and len(r) and sides:
            run += 1
            if run >= h * 0.03 and hip < 0:
                hip = y - run
        else:
            run = 0
    legs_gap = hip > 0
    if not legs_gap:
        hip = int(h * 0.58)
    lo, hi = int(h * 0.12), min(int(h * 0.42), hip - int(h * 0.1))
    best, neck = 1e18, int(h * 0.24)
    for y in range(lo, max(lo + 1, hi)):
        s = width[max(0, y - 3):y + 4].sum()
        if s < best:
            best, neck = s, y
    tw = w * 0.2
    if legs_gap:
        y = min(h - 1, hip + int(h * 0.06))
        if len(rows[y]):
            tw = min(w * 0.45, max(w * 0.12, (rows[y][-1] - rows[y][0]) / 2))
    # better: the slit between each arm and the body, where one shows (columns that are clear down the torso)
    slit = False
    r0, r1 = int(neck + 0.12 * h), int(hip - 0.06 * h)
    if r1 > r0 + 4:
        clear = (~op[r0:r1]).mean(axis=0) > 0.8
        found = []
        for step in (-1, 1):
            x = int(cx)
            while 0 <= x < w:
                if clear[x]:
                    d = abs(x - cx)
                    if 0.08 * w < d < 0.48 * w:
                        found.append(d)
                    break
                x += step
        if found:
            tw, slit = float(np.mean(found)) - 1, True
    return {"cx": cx, "neck": neck, "hip": hip, "tw": tw, "legs_gap": legs_gap, "slit": slit}


def segment_arms(bgr, alpha, cuts):
    """Each arm outlined by SAM (a point on it, 'keep' points on the body so it stays off the torso): arms that lie over the body
    are found whole, not by a column. Returns (mask of both arms, the body's half-width = the arms' inner edge) or (None, None)."""
    h, w = alpha.shape
    cx, neck, hip = cuts["cx"], cuts["neck"], cuts["hip"]
    y = int(neck + 0.2 * h)
    row = np.nonzero(alpha[y] > 128)[0]
    if not len(row):
        return None, None
    white = bgr.copy()
    white[alpha <= 128] = 255
    pred = eraser.sam_predictor(white)
    arm = np.zeros((h, w), bool)
    inner = []
    for side in (-1, 1):
        x = row[0] + 0.035 * w if side < 0 else row[-1] - 0.035 * w
        part = {"point": [x / w, y / h], "keep": [[cx / w, y / h], [cx / w, neck * 0.5 / h], [cx / w, (hip + 0.15 * h) / h]]}
        m = eraser.sam_mask(pred, (h, w), [part]) & (alpha > 128)
        ys, xs = np.nonzero(m)
        if len(ys):   # the hand is often its own shape: a second point just past the sleeve's end
            low = ys.max()
            hx, hy = int(np.mean(xs[ys >= low - 4])), int(min(h - 1, low + 0.03 * h))
            if alpha[hy, hx] > 128:
                hand = eraser.sam_mask(pred, (h, w), [{"point": [hx / w, hy / h], "keep": part["keep"]}]) & (alpha > 128)
                if 0 < hand.sum() < 0.08 * (alpha > 128).sum() and (np.mean(np.nonzero(hand)[1]) < cx) == (side < 0):
                    m |= hand
            ys, xs = np.nonzero(m)
        share = m.sum() / max(1, (alpha > 128).sum())
        if not len(xs) or not (0.004 < share < 0.25) or (np.mean(xs) < cx) != (side < 0):   # not an arm on that side: leave it to the column rule
            continue
        arm |= m
        inner.append(float(np.min(np.abs(xs - cx))))
    if not arm.any():
        return None, None
    k = max(5, int(round(0.014 * max(h, w))) | 1)   # take the drawn outline round the arm too, or it stays on the body as a ghost
    arm = cv2.dilate(arm.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))) > 0
    return arm & (alpha > 8), (float(np.mean(inner)) - 1 if inner else None)


def torso_underlay(bgr, alpha, cuts, arm_seg=None):
    """The torso with the arms taken off and the body behind them painted in (LaMa): returns (bgra, extra half-width in px)."""
    h, w = alpha.shape
    cx, neck, hip, tw = cuts["cx"], cuts["neck"], cuts["hip"], cuts["tw"]
    if cuts.get("slit"):   # the arms stand clear of the body (a slit shows): the torso is whole already, nothing to paint in
        return None, 0
    shoulder = int(neck + 0.05 * h)
    yy, xx = np.mgrid[0:h, 0:w]
    outside = np.abs(xx - cx) > tw
    arm = arm_seg if arm_seg is not None else (alpha > 128) & outside & (yy >= shoulder) & (yy < hip + 0.08 * h)
    if arm.sum() < 0.01 * (alpha > 128).sum():
        return None, 0
    dt = cv2.distanceTransform(arm.astype(np.uint8), cv2.DIST_L2, 3)
    thick = 2 * float(np.percentile(dt[dt > 0], 90)) if (dt > 0).any() else 0
    ext = float(np.clip(0.5 * thick, 0.02 * w, 0.15 * w))
    band = (np.abs(xx - cx) <= tw + ext) & (yy >= shoulder - 0.02 * h) & (yy < hip)
    hole = arm & band                                         # what the arm covers of the body
    ctx = bgr.copy()
    for y in range(max(0, shoulder - int(0.02 * h)), hip):    # context outside the figure = the torso's own edge colour, row by row
        for sgn in (-1, 1):
            edge = int(round(cx + sgn * max(1, tw - 0.03 * w)))   # a column safely inside the body, past any outline
            if 0 <= edge < w:
                col = ctx[y, edge].copy()
                a, b = (edge + 1, w) if sgn > 0 else (0, edge)
                seg = ((alpha[y, a:b] <= 128) | arm[y, a:b])
                ctx[y, a:b][seg] = col
    cell = np.dstack([ctx, np.full((h, w), 255, np.uint8)])

    class Whole:
        pass

    Whole.cell = cell
    eraser.fill(Whole, hole)
    arm_all = arm if arm_seg is not None else (alpha > 128) & outside & (yy >= neck) & (yy < hip + 0.08 * h)   # every bit of the arms, shoulder stubs too
    under_alpha = (((alpha > 128) & ~arm_all) | hole).astype(np.uint8) * 255
    out = np.dstack([cell[:, :, :3], under_alpha])
    return out, ext



# ---- pose: DWPose (dw-ll_ucoco_384, COCO-WholeBody 133 points: body 0-16, feet 17-22, face 23-90, hands 91-132) on CPU ----------
POSE = None


def pose_model():
    global POSE
    if POSE is None:
        import onnxruntime as ort

        path = os.path.join(eraser.models_dir(), "dwpose", "dw-ll_ucoco_384.onnx")
        if not os.path.exists(path):
            raise RuntimeError(f"missing pose model {path}")
        POSE = ort.InferenceSession(path, providers=["CPUExecutionProvider"])
    return POSE


def run_pose(bgr, alpha):
    """133 keypoints (x, y, score) in the figure's pixels. The figure is already cut out, so its box is the person's box."""
    h, w = alpha.shape
    white = bgr.copy()
    white[alpha <= 128] = 255
    iw, ih = 288, 384
    cx, cy, bw, bh = w / 2, h / 2, w * 1.25, h * 1.25
    if bw / bh > iw / ih:
        bh = bw * ih / iw
    else:
        bw = bh * iw / ih
    src = np.float32([[cx - bw / 2, cy - bh / 2], [cx + bw / 2, cy - bh / 2], [cx - bw / 2, cy + bh / 2]])
    dst = np.float32([[0, 0], [iw, 0], [0, ih]])
    M = cv2.getAffineTransform(src, dst)
    crop = cv2.warpAffine(white, M, (iw, ih), flags=cv2.INTER_LINEAR, borderValue=(255, 255, 255))
    rgb = cv2.cvtColor(crop, cv2.COLOR_BGR2RGB).astype(np.float32)
    rgb = (rgb - np.array([123.675, 116.28, 103.53], np.float32)) / np.array([58.395, 57.12, 57.375], np.float32)
    sx, sy = pose_model().run(None, {"input": rgb.transpose(2, 0, 1)[None]})
    x = sx[0].argmax(axis=1) / 2.0
    y = sy[0].argmax(axis=1) / 2.0
    score = np.minimum(sx[0].max(axis=1), sy[0].max(axis=1))
    Mi = cv2.invertAffineTransform(M)
    pts = np.stack([x, y, np.ones_like(x)], 1) @ Mi.T
    kp = np.concatenate([pts, score[:, None]], 1)
    return split_merged_pairs(kp, sx[0], sy[0], Mi)


def _peaks(v, n):
    """Top n true local maxima of a 1-D simcc row (index, value), at least 30 bins apart (a broad peak counts once)."""
    from scipy.signal import find_peaks
    sm = np.convolve(v, np.ones(7) / 7, mode="same")
    idx, _ = find_peaks(sm, distance=30)
    if len(idx) == 0:
        idx = np.array([int(sm.argmax())])
    idx = idx[np.argsort(-sm[idx])][:n]
    return [(int(i), float(sm[i])) for i in idx]


def split_merged_pairs(kp, sx, sy, Mi):
    """On drawn figures the model often puts BOTH elbows (or wrists, knees, ankles) on one spot: the left and right channels
    agree on a single limb. The other limb still shows as a second peak in the channels, so a merged pair is split again by
    picking two distinct candidates from the summed channels, each within a bone's reach of its own parent joint."""
    kp = kp.copy()
    sw = np.linalg.norm(kp[5, :2] - kp[6, :2]) + 1e-6
    to_img = lambda xm, ym: (np.array([xm / 2.0, ym / 2.0, 1.0]) @ Mi.T)
    chains = [((7, 8), (5, 6), 1.6), ((9, 10), (7, 8), 1.4), ((13, 14), (11, 12), 1.8), ((15, 16), (13, 14), 1.8)]
    for (a, b), (pa, pb), reach in chains:
        if np.linalg.norm(kp[a, :2] - kp[b, :2]) >= 0.35 * sw:
            continue
        vx, vy = sx[a] + sx[b], sy[a] + sy[b]
        cands = [(to_img(px, py), sxv + syv) for px, sxv in _peaks(vx, 4) for py, syv in _peaks(vy, 2)]
        best, best_cost = None, None
        for ca, sa in cands:
            for cb, sb in cands:
                if np.linalg.norm(ca - cb) < 0.35 * sw:
                    continue
                cost = -(sa + sb)
                for c, par in ((ca, pa), (cb, pb)):
                    d = np.linalg.norm(c - kp[par, :2]) / sw
                    cost += 5.0 * max(0.0, d - reach) + 0.05 * d
                if best_cost is None or cost < best_cost:
                    best, best_cost = (ca, cb), cost
        if best is not None:
            kp[a, :2], kp[b, :2] = best
            kp[[a, b], 2] = np.maximum(kp[[a, b], 2], 0.05)
    return kp


def find_hands(bgr, alpha, J, sw, info):
    """The pose model rarely sees a drawn fist (it lands on the chest). A bare hand is the face's skin colour: each side takes
    the skin blob (not the head) nearest its elbow within an arm's reach; the blob's middle becomes the hand and its point
    nearest the elbow the wrist. Gloved or hidden hands keep the model's points."""
    h, w = alpha.shape
    hc = J["headc"]
    r = max(4, int(0.18 * sw))
    y0, y1, x0, x1 = int(max(0, hc[1] - r)), int(min(h, hc[1] + r)), int(max(0, hc[0] - r)), int(min(w, hc[0] + r))
    lab = cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB).astype(np.float32)
    patch = lab[y0:y1, x0:x1][alpha[y0:y1, x0:x1] > 128]
    patch = patch[patch[:, 0] > 90]  # skin, not ink or pupils
    if len(patch) < 30:
        return
    skin = np.median(patch, 0)
    near = (np.linalg.norm(lab - skin, axis=2) < 16) & (alpha > 128)
    near = cv2.morphologyEx(near.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    n, cc, st, cen = cv2.connectedComponentsWithStats(near, connectivity=8)
    used = set()
    found = {}
    for s in "LR":
        upper = np.linalg.norm(J["elb" + s] - J["sho" + s])
        best = None
        for i in range(1, n):
            area = st[i, cv2.CC_STAT_AREA]
            c = cen[i]
            if i in used or area < 0.004 * sw * sw or area > 0.25 * sw * sw:
                continue
            if c[1] < J["neck"][1] - 0.05 * sw and np.linalg.norm(c - hc) < 0.6 * sw:
                continue  # the face
            d = np.linalg.norm(c - J["elb" + s])
            if d > 1.6 * upper or d < 0.25 * upper:
                continue
            if best is None or d < best[0]:
                best = (d, i)
        if best is None:
            continue
        i = best[1]
        used.add(i)
        by, bx = np.nonzero(cc == i)
        Q = np.stack([bx, by], 1).astype(np.float64)
        J["hand" + s] = cen[i].astype(np.float64)
        J["wri" + s] = Q[np.argmin(np.linalg.norm(Q - J["elb" + s], axis=1))]
        J["handr" + s] = float(np.sqrt(st[i, cv2.CC_STAT_AREA] / np.pi))
        found[s] = [round(float(v)) for v in J["hand" + s]]
    info["hands_by_skin"] = found


def seg_dist(P, a, b):
    ab = b - a
    t = np.clip(((P - a) @ ab) / (ab @ ab + 1e-9), 0, 1)
    return np.linalg.norm(P - (a + t[:, None] * ab), axis=1)


def build_rig(bgr, alpha, kp, info, tick=lambda k: None):
    """The figure cut along its bones into a paper doll: torso, head, upper arms, forearms (+ hands), thighs, shins (+ feet).
    Arms come from SAM (whole, even lying over the chest), the chest under them is painted in by LaMa, every joint keeps a cap
    of the parent behind the child so a turn never opens a hole, and eyes + mouth (face points) become separate pieces."""
    h, w = alpha.shape
    P = lambda i: kp[i, :2].astype(np.float64)
    need = list(range(5, 17))
    # drawn characters score low (0.1-0.3) even when every point is right: judge by the mean, and by the points making a body
    if kp[need, 2].mean() < 0.15 or kp[need, 2].min() < 0.03:
        raise RuntimeError(f"pose too unsure (mean {kp[need, 2].mean():.2f}, min {kp[need, 2].min():.2f})")
    if kp[[11, 12], 1].mean() <= kp[[5, 6], 1].mean() or kp[[15, 16], 1].mean() <= kp[[11, 12], 1].mean():
        raise RuntimeError("pose upside down or not a standing figure")
    # sides by where they are on screen: L = left of the picture
    sides = {}
    for name, (a, b) in {"sho": (5, 6), "elb": (7, 8), "wri": (9, 10), "hip": (11, 12), "kne": (13, 14), "ank": (15, 16)}.items():
        pair = [P(a), P(b)]
        flip = pair[0][0] > pair[1][0] if name in ("sho", "hip") else None
        sides[name] = pair
    arm_flip = P(5)[0] > P(6)[0]
    leg_flip = P(11)[0] > P(12)[0]
    J = {}
    for s_i, s in enumerate("LR"):
        ai = (1 - s_i) if arm_flip else s_i
        li = (1 - s_i) if leg_flip else s_i
        J["sho" + s], J["elb" + s], J["wri" + s] = P(5 + ai), P(7 + ai), P(9 + ai)
        J["hip" + s], J["kne" + s], J["ank" + s] = P(11 + li), P(13 + li), P(15 + li)
        hand = kp[91 + 21 * ai:112 + 21 * ai]
        good = hand[hand[:, 2] > 0.3]
        J["hand" + s] = good[:, :2].mean(0) if len(good) >= 4 else J["wri" + s] + (J["wri" + s] - J["elb" + s]) * 0.35
        foot = kp[[17 + 3 * li, 18 + 3 * li, 19 + 3 * li]]
        goodf = foot[foot[:, 2] > 0.3]
        J["foot" + s] = goodf[:, :2].mean(0) if len(goodf) else J["ank" + s] + np.array([0, 0.04 * h])
    J["neck"] = (J["shoL"] + J["shoR"]) / 2
    J["pelvis"] = (J["hipL"] + J["hipR"]) / 2
    headpts = kp[0:5]
    goodh = headpts[headpts[:, 2] > 0.3]
    J["headc"] = goodh[:, :2].mean(0) if len(goodh) else J["neck"] + np.array([0, -0.12 * h])
    J["headtop"] = J["headc"] + (J["headc"] - J["neck"]) * 1.0
    sw = np.linalg.norm(J["shoL"] - J["shoR"])
    find_hands(bgr, alpha, J, sw, info)
    ys, xs = np.nonzero(alpha > 128)
    Pix = np.stack([xs, ys], 1).astype(np.float64)
    # torso: the shoulder-hip quad, a little wider; distance 0 inside
    c = (J["neck"] + J["pelvis"]) / 2
    quad = np.array([J["shoL"], J["shoR"], J["hipR"], J["hipL"]])
    quad = c + (quad - c) * 1.12
    tm = np.zeros((h, w), np.uint8)
    cv2.fillPoly(tm, [quad.round().astype(np.int32)], 1)
    torso_d = cv2.distanceTransform((1 - tm).astype(np.uint8), cv2.DIST_L2, 3)[ys, xs]
    D = {
        "torso": torso_d,
        "head": seg_dist(Pix, J["neck"] + (J["headc"] - J["neck"]) * 0.35, J["headtop"]),
    }
    for s in "LR":
        D["upperarm" + s] = seg_dist(Pix, J["sho" + s], J["elb" + s])
        D["forearm" + s] = np.minimum(seg_dist(Pix, J["elb" + s], J["wri" + s]), seg_dist(Pix, J["wri" + s], J["hand" + s]))
        D["thigh" + s] = seg_dist(Pix, J["hip" + s], J["kne" + s])
        D["shin" + s] = np.minimum(seg_dist(Pix, J["kne" + s], J["ank" + s]), seg_dist(Pix, J["ank" + s], J["foot" + s]))
    names = list(D)
    owner = np.array(names)[np.argmin(np.stack([D[n] for n in names]), 0)]
    lab = {n: np.zeros((h, w), bool) for n in names}
    for n in names:
        sel = owner == n
        lab[n][ys[sel], xs[sel]] = True
    # arms as tubes round their bones: the tube's radius is the arm's own half-width, measured where the arm is clear of the
    # body (the thinnest readings along the bone), plus a round fist at the hand. Clean edges like a paper doll's limb, whole
    # even where the arm lies over the chest (SAM's outline was ragged there and left shards).
    dt_all = cv2.distanceTransform((alpha > 128).astype(np.uint8), cv2.DIST_L2, 5)

    def half_width(a, b, default):
        # only where the bone is clear of the body: over the chest the reading would be the chest's width
        vals = []
        for t in np.linspace(0.1, 0.9, 17):
            q = a + (b - a) * t
            qx, qy = int(np.clip(q[0], 0, w - 1)), int(np.clip(q[1], 0, h - 1))
            if not tm[qy, qx] and dt_all[qy, qx] > 1:
                vals.append(dt_all[qy, qx])
        return float(np.median(vals)) if len(vals) >= 3 else default

    info["arms"] = "tubes"
    for s_ in "LR":
        ru = min(half_width(J["sho" + s_], J["elb" + s_], 0.12 * sw), 0.22 * sw) * 1.12
        rf = min(half_width(J["elb" + s_], J["wri" + s_], 0.1 * sw), 0.2 * sw) * 1.12
        rh = min(rf * 1.5, 0.28 * sw)
        if "handr" + s_ in J:  # the fist seen by its skin, plus its ink outline
            rh = min(J["handr" + s_] * 1.3 + 2, 0.3 * sw)
        du = seg_dist(Pix, J["sho" + s_], J["elb" + s_])
        df = seg_dist(Pix, J["elb" + s_], J["wri" + s_])
        dh = np.linalg.norm(Pix - J["hand" + s_], axis=1)
        up_sel, fo_sel = du <= ru, (df <= rf) | (dh <= rh)
        up_m, fo_m = np.zeros((h, w), bool), np.zeros((h, w), bool)
        up_m[ys[up_sel], xs[up_sel]] = True
        fo_m[ys[fo_sel], xs[fo_sel]] = True
        both = up_m & fo_m
        if both.any():
            by, bx = np.nonzero(both)
            Q = np.stack([bx, by], 1).astype(np.float64)
            to_up = seg_dist(Q, J["sho" + s_], J["elb" + s_]) < np.minimum(seg_dist(Q, J["elb" + s_], J["wri" + s_]), np.linalg.norm(Q - J["hand" + s_], axis=1))
            fo_m[by[to_up], bx[to_up]] = False
            up_m[by[~to_up], bx[~to_up]] = False
        arm = up_m | fo_m
        for n in names:
            if n not in ("upperarm" + s_, "forearm" + s_):
                lab[n] &= ~arm
        # what the nearest-bone pass gave the arm outside the tubes goes back to the body
        lab["torso"] |= (lab["upperarm" + s_] | lab["forearm" + s_]) & ~arm
        lab["upperarm" + s_], lab["forearm" + s_] = up_m, fo_m
        info.setdefault("arm_radius", {})[s_] = [round(ru, 1), round(rf, 1), round(rh, 1)]
    tick("arms")
    # the chest behind the arms: painted in by LaMa, given to the torso
    arms = np.zeros((h, w), bool)
    for s in "LR":
        arms |= lab["upperarm" + s] | lab["forearm" + s]
    # what the torso got outside its own outline (an elbow's end left out of a tube, the chin's rim) is not body: it goes to
    # the nearest other part, else it would stay still while that part moves
    far = cv2.distanceTransform((1 - tm).astype(np.uint8), cv2.DIST_L2, 3) > 0.1 * sw
    stray_t = lab["torso"] & far
    if stray_t.any():
        sy_, sx_ = np.nonzero(stray_t)
        Q = np.stack([sx_, sy_], 1).astype(np.float64)
        others = [n for n in names if n != "torso"]
        dist = []
        for n in others:
            m_ = lab[n]
            dd = cv2.distanceTransform((~m_).astype(np.uint8), cv2.DIST_L2, 3)
            dist.append(dd[sy_, sx_])
        pick = np.argmin(np.stack(dist), 0)
        for k, n in enumerate(others):
            sel = pick == k
            lab[n][sy_[sel], sx_[sel]] = True
        lab["torso"] &= ~stray_t
        info["torso_outside_px"] = int(stray_t.sum())
        arms = np.zeros((h, w), bool)
        for s in "LR":
            arms |= lab["upperarm" + s] | lab["forearm" + s]
    # a fist's ink outline is a few pixels past its skin: fill a little wider so no ghost of the hand stays on the chest
    hidden = (cv2.dilate(arms.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0) & (tm > 0) & (alpha > 128)
    hidden &= ~lab["head"]
    canvas = np.dstack([bgr.copy(), np.full((h, w), 255, np.uint8)])
    # outside the figure the picture is blank: give it the chest's own colour, else the fill pulls white into the chest
    body_px = bgr[lab["torso"] & ~hidden & (alpha > 128)]
    if len(body_px):
        canvas[alpha <= 128, :3] = np.median(body_px, 0).astype(np.uint8)
    if hidden.sum() > 30:
        info["chest_painted"] = [int(hidden.sum()), paint_in(canvas, hidden)]
    tick("chest_lama")
    filled = canvas[:, :, :3]
    # each limb keeps its one solid piece: specks and stray bits go back to the body (else they fly off when the limb turns)
    def solid(mask):
        mask = cv2.morphologyEx(mask.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)) > 0
        n, cc, st, _ = cv2.connectedComponentsWithStats(mask.astype(np.uint8), connectivity=4)
        if n <= 1:
            return mask
        big = st[1:, cv2.CC_STAT_AREA].max()
        keep = np.zeros(n, bool)
        keep[1:] = st[1:, cv2.CC_STAT_AREA] >= big * 0.25
        out = keep[cc]
        out = cv2.morphologyEx(out.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)) > 0
        return out & (alpha > 8)
    stray = np.zeros((h, w), bool)
    for n in [k for k in lab if k != "torso"]:
        before = lab[n]
        lab[n] = solid(before)
        stray |= before & ~lab[n]
    for n in [k for k in lab if k != "torso"]:
        stray &= ~lab[n]
    info["stray_px_to_body"] = int(stray.sum())
    torso_mask = lab["torso"] | hidden | stray
    # joint caps: the parent keeps a round piece of the child at the joint, behind it, so a turn never opens a hole
    dt = cv2.distanceTransform((alpha > 128).astype(np.uint8), cv2.DIST_L2, 3)
    yy, xx = np.mgrid[0:h, 0:w]

    def cap(parent_mask, child_mask, j):
        r = max(4.0, float(dt[int(np.clip(j[1], 0, h - 1)), int(np.clip(j[0], 0, w - 1))]) * 1.1)
        disc = (xx - j[0]) ** 2 + (yy - j[1]) ** 2 <= r * r
        return parent_mask | (child_mask & disc)

    head_mask = lab["head"]
    torso_mask = cap(torso_mask, head_mask, J["neck"])
    for s in "LR":
        torso_mask = cap(torso_mask, lab["upperarm" + s], J["sho" + s])
        torso_mask = cap(torso_mask, lab["thigh" + s], J["hip" + s])
        lab["upperarm" + s] = cap(lab["upperarm" + s], lab["forearm" + s], J["elb" + s])
        lab["thigh" + s] = cap(lab["thigh" + s], lab["shin" + s], J["kne" + s])
    tick("caps")
    # eyes and mouth from the face points: cut out, painted out of the head (LaMa), returned as their own pieces
    face = {}
    fk = kp[23:91]
    head_img = bgr.copy()
    if fk[36:48, 2].mean() > 0.35:
        hole = np.zeros((h, w), bool)
        for name, idx in (("eyeA", range(36, 42)), ("eyeB", range(42, 48)), ("mouth", range(48, 60))):
            pts = fk[list(idx), :2]
            if fk[list(idx), 2].mean() < 0.3:
                continue
            ctr = pts.mean(0)
            span = np.ptp(pts[:, 0])
            poly = ctr + (pts - ctr) * (1.6 if name != "mouth" else 1.35)
            m = np.zeros((h, w), np.uint8)
            cv2.fillPoly(m, [poly.round().astype(np.int32)], 1)
            m = (cv2.dilate(m, np.ones((3, 3), np.uint8)) > 0) & head_mask & (alpha > 128)
            if m.sum() < 12 or span < 3:
                continue
            fy, fx = np.nonzero(m)
            x0, y0, x1, y1 = fx.min(), fy.min(), fx.max() + 1, fy.max() + 1
            piece = np.dstack([bgr[y0:y1, x0:x1], (m[y0:y1, x0:x1] * 255).astype(np.uint8)])
            g = bgr[y0:y1, x0:x1][m[y0:y1, x0:x1]]
            dark = g[g.mean(1) < 110]
            ink = (dark if len(dark) else g).mean(0)[::-1].tolist()
            face[name] = {"img": piece, "x0": int(x0), "y0": int(y0), "w": int(x1 - x0), "h": int(y1 - y0), "ink": ink}
            hole |= m
        if hole.any():
            cell = np.dstack([head_img, np.full((h, w), 255, np.uint8)])
            info["face_painted"] = paint_in(cell, cv2.dilate(hole.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0)
            head_img = cell[:, :, :3]
    tick("face")
    eyes = [face[k] for k in ("eyeA", "eyeB") if k in face]
    eyes.sort(key=lambda e: e["x0"])

    def part(name, mask, img, joint, parent, z):
        mask = mask & (alpha > 8)
        yy2, xx2 = np.nonzero(mask)
        if len(yy2) < 30:
            return None
        x0, y0, x1, y1 = xx2.min(), yy2.min(), xx2.max() + 1, yy2.max() + 1
        a = np.where(mask[y0:y1, x0:x1], np.maximum(alpha[y0:y1, x0:x1], 0), 0).astype(np.uint8)
        a[mask[y0:y1, x0:x1] & ~(cap_from_alpha := alpha[y0:y1, x0:x1] > 8)] = 0
        return {"name": name, "img": np.dstack([img[y0:y1, x0:x1], a]), "x0": int(x0), "y0": int(y0), "w": int(x1 - x0), "h": int(y1 - y0),
                "joint": [float(joint[0]), float(joint[1])], "parent": parent, "z": z}

    parts = [part("torso", torso_mask, filled, J["pelvis"], None, 0.0), part("head", head_mask, head_img, J["neck"], "torso", 0.1)]
    for s in "LR":
        parts += [part("thigh" + s, lab["thigh" + s], bgr, J["hip" + s], None, -0.1), part("shin" + s, lab["shin" + s], bgr, J["kne" + s], "thigh" + s, 0.03),
                  part("upperarm" + s, lab["upperarm" + s], bgr, J["sho" + s], "torso", 0.15), part("forearm" + s, lab["forearm" + s], bgr, J["elb" + s], "upperarm" + s, 0.03)]
    parts = [p for p in parts if p]
    info["parts"] = [p["name"] for p in parts]
    skeleton = {k: [float(v[0]), float(v[1])] for k, v in J.items() if not np.isscalar(v)}
    return {"parts": parts, "eyes": eyes, "mouth": face.get("mouth"), "skeleton": skeleton, "size": [w, h]}


def paint_in(cell, hole):
    """Paint what is behind the hole: LaMa for a big hole (it keeps folds, stripes and shading), OpenCV's fast inpaint for a
    small one (an eye, a mouth, a sliver of chest: LaMa costs ~20 s on this CPU whatever the size)."""
    if hole.sum() < 0.004 * hole.size:
        bgr = np.ascontiguousarray(cell[:, :, :3])
        cell[:, :, :3] = cv2.inpaint(bgr, hole.astype(np.uint8) * 255, 5, cv2.INPAINT_TELEA)
        return "opencv"

    class Whole:
        pass

    Whole.cell = cell
    eraser.fill(Whole, hole)
    return "lama"


def png(img):
    ok, buf = cv2.imencode(".png", img)
    return buf.tobytes()


def prep(data, holes=True, under=True):
    arr = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_UNCHANGED)
    if arr is None:
        raise ValueError("không đọc được ảnh")
    if arr.ndim == 2:
        arr = cv2.cvtColor(arr, cv2.COLOR_GRAY2BGRA)
    elif arr.shape[2] == 3:
        arr = np.dstack([arr, np.full(arr.shape[:2], 255, np.uint8)])
    if arr.shape[0] > MAX_H:
        s = MAX_H / arr.shape[0]
        arr = cv2.resize(arr, (max(8, round(arr.shape[1] * s)), MAX_H), interpolation=cv2.INTER_AREA)
    info = {"t": {}}
    t0 = time.perf_counter()
    tick = lambda k: info["t"].__setitem__(k, round(time.perf_counter() - t0, 1))
    with tempfile.TemporaryDirectory() as tmp:
        src, dst = os.path.join(tmp, "in.png"), os.path.join(tmp, "out.png")
        cv2.imwrite(src, arr)
        info["background"] = eraser.cmd_background({"image": src, "out": dst, "photo": True})
        img = eraser.load(dst)
    bgr, alpha = img[:, :, :3], img[:, :, 3].copy()
    if holes and not info["background"].get("already"):
        border = np.concatenate([arr[0, :, :3], arr[-1, :, :3], arr[:, 0, :3], arr[:, -1, :3]])
        bg = cv2.cvtColor(np.median(border, axis=0).astype(np.uint8).reshape(1, 1, 3), cv2.COLOR_BGR2LAB).astype(np.float32).reshape(3)
        tick("background")
        alpha, info["pockets_px"] = drop_pockets(arr[:, :, :3], alpha, bg)
        tick("pockets")
    alpha = keep_main(alpha)
    ys, xs = np.nonzero(alpha > 8)
    if not len(ys):
        raise ValueError("không tách được nhân vật")
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    bgr, alpha = np.ascontiguousarray(bgr[y0:y1, x0:x1]), np.ascontiguousarray(alpha[y0:y1, x0:x1])
    figure = np.dstack([bgr, alpha])
    result = {"figure": figure, "underlay": None, "ext": 0.0, "rig": None}
    try:
        kp = run_pose(bgr, alpha)
        tick("pose")
        info["pose_score"] = round(float(kp[5:17, 2].mean()), 3)
        result["rig"] = build_rig(bgr, alpha, kp, info, tick)
        tick("rig")
        result["info"] = info
        return result
    except Exception as err:   # no pose model, or a pose too unsure: the old cut by rows and columns
        info["rig_error"] = f"{type(err).__name__}: {err}"

    if under:
        cuts = guess_cuts(alpha)
        info["cuts"] = {k: (float(v) if not isinstance(v, bool) else v) for k, v in cuts.items()}
        try:
            arm = None
            if not cuts["slit"]:
                try:
                    arm, inner = segment_arms(bgr, alpha, cuts)
                    if arm is not None and inner:
                        cuts["tw"] = inner
                        info["arms"] = "SAM"
                except Exception as err:  # SAM missing or failed: arms by the column rule
                    info["sam_error"] = f"{type(err).__name__}: {err}"
                    arm = None
            u, ext = torso_underlay(bgr, alpha, cuts, arm)
            result["underlay"], result["ext"] = u, ext / alpha.shape[1]
            result["armmask"] = (arm.astype(np.uint8) * 255) if arm is not None else None
            result["tw"] = cuts["tw"] / alpha.shape[1]
        except Exception as err:  # LaMa missing: the page cuts the figure as it is
            info["underlay_error"] = f"{type(err).__name__}: {err}"
    result["info"] = info
    return result


def as_json(r):
    b64 = lambda im: "data:image/png;base64," + base64.b64encode(png(im)).decode()
    if r.get("rig"):
        g = r["rig"]
        piece = lambda p: {**{k: v for k, v in p.items() if k != "img"}, "png": b64(p["img"])}
        return {"ok": True, "figure": b64(r["figure"]), "rig": {"parts": [piece(p) for p in g["parts"]], "eyes": [piece(e) for e in g["eyes"]],
                "mouth": piece(g["mouth"]) if g["mouth"] else None, "skeleton": g["skeleton"], "size": g["size"]}, "info": r["info"]}
    return {"ok": True, "figure": b64(r["figure"]), "underlay": b64(r["underlay"]) if r["underlay"] is not None else None, "ext": r["ext"],
            "armmask": b64(r["armmask"]) if r.get("armmask") is not None else None, "tw": r.get("tw"), "info": r["info"]}


def serve(port=4410):
    from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
    from urllib.parse import parse_qs, urlparse

    class H(BaseHTTPRequestHandler):
        def _send(self, code, obj):
            body = json.dumps(obj).encode()
            self.send_response(code)
            for k, v in (("Content-Type", "application/json"), ("Access-Control-Allow-Origin", "*"), ("Access-Control-Allow-Headers", "*"), ("Content-Length", str(len(body)))):
                self.send_header(k, v)
            self.end_headers()
            self.wfile.write(body)

        def do_OPTIONS(self):
            self._send(204, {})

        def do_GET(self):
            self._send(200, {"ok": True, "tool": "paper-dancer-prep"})

        def do_POST(self):
            q = parse_qs(urlparse(self.path).query)
            data = self.rfile.read(int(self.headers.get("Content-Length", 0)))
            try:
                self._send(200, as_json(prep(data, holes=q.get("holes", ["1"])[0] == "1", under=q.get("under", ["1"])[0] == "1")))
            except Exception as err:
                self._send(200, {"ok": False, "error": f"{type(err).__name__}: {err}"})

        def log_message(self, *a):
            pass

    print(f"paper-dancer-prep on http://127.0.0.1:{port}", flush=True)
    ThreadingHTTPServer(("127.0.0.1", port), H).serve_forever()


if __name__ == "__main__":
    if len(sys.argv) >= 3:
        r = prep(open(sys.argv[1], "rb").read())
        os.makedirs(sys.argv[2], exist_ok=True)
        cv2.imwrite(os.path.join(sys.argv[2], "figure.png"), r["figure"])
        if r.get("rig"):
            for p in r["rig"]["parts"]:
                cv2.imwrite(os.path.join(sys.argv[2], f"part-{p['name']}.png"), p["img"])
            for i, e in enumerate(r["rig"]["eyes"]):
                cv2.imwrite(os.path.join(sys.argv[2], f"eye{i}.png"), e["img"])
            if r["rig"]["mouth"]:
                cv2.imwrite(os.path.join(sys.argv[2], "mouth.png"), r["rig"]["mouth"]["img"])
            r["info"]["skeleton"] = r["rig"]["skeleton"]
        if r["underlay"] is not None:
            cv2.imwrite(os.path.join(sys.argv[2], "underlay.png"), r["underlay"])
        if r.get("armmask") is not None:
            cv2.imwrite(os.path.join(sys.argv[2], "armmask.png"), r["armmask"])
        json.dump({"ext": r["ext"], "info": r["info"]}, open(os.path.join(sys.argv[2], "info.json"), "w"), indent=1)
        print(json.dumps({"ext": r["ext"], "info": r["info"]}, indent=1))
    else:
        serve()
