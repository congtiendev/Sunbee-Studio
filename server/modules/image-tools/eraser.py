"""Image tools ("Công cụ ảnh"): an element eraser and a background remover for drawn pictures and sprite sheets.

The app (`image-tools/eraser.ts`) runs it with one JSON object on stdin and reads one JSON object from stdout.

  {"cmd": "regions", "image": ..., "grid": [cols, rows], "frame": 0, "out": "<png>"}
      Splits one frame into the OBJECTS the user can click: what lies inside one closed outline (a hand with its shaded
      skin and finger creases is one; a dark thing — a mic, hair — is one by its thick core), each with its share of
      the lines, so a picked one lights up whole (user 25/11/2026: "nó tô không hết vùng được chọn"). Writes them as a
      picture the size of the frame, each pixel's object number in blue (low byte) and green (high byte), alpha 0
      where nothing can be picked (transparent).
  {"cmd": "propose", "image": ..., "grid": [...], "frame": 0, "parts": [{"box": [l, t, w, h], "point": [x, y]}, ...]}
      The objects that make up each part (from the AI, in parts of the frame 0–1): the one its point is on and those
      of its colour in its box — fingers on a desk, a mic foot, paper on it stay out. Returns object numbers, shown to
      the user to check before anything is erased.
  {"cmd": "erase", "image": ..., "out": ..., "grid": [...], "frame": 0, "ids": [3, 7]}
      Makes those objects of that frame transparent, and the same objects in every other frame of the sheet (same
      colour, about the same place), with their own lines — a line shared with something kept stays as its edge.
  {"cmd": "background", "image": ..., "out": ...}
      Makes the plain background around the subject transparent (white or one flat colour, also the gaps between
      sprite frames), with a clean soft edge.
  {"cmd": "grid", "image": ..., "grid": [...], "frame": 0, "overlay": "<png>"}
      One frame on white with a 0.1 coordinate grid, for the AI to box the parts to erase.
  {"cmd": "locate", "scene": ..., "image": ..., "grid": [...], "frame": 0, "box": [l, t, w, h]}
      Where the picture's frame is in a shot's scene thumbnail (one whole picture of the shot, drawn first): matched by
      its outline at sizes around the AI's box, mirrored too. Returns {found, score, flipped, box}.

Not offered, on purpose (V4 s12/1, 25/11/2026): a straight cut (it took the mic foot and the hand with the desk strip —
user: "cần cắt theo phần tử"), and painting over a thing in front of the subject (what was behind it was never drawn,
so code can only smear).

Paper-style art is flat colour inside brown lines: an object is what one closed outline holds, and its colour patches
(a connected run of one colour once the paper grain is smoothed away) tell its colours apart for the clean-up of
anti-aliased edges and shade lines. The colours are fixed from the first frame, so every frame is split the same way.
Needs opencv-python-headless and numpy (free: Apache 2.0 / BSD).
"""

import json
import sys

import cv2
import numpy as np

K = 14  # colour clusters per picture: paper art has 10–20 flat colours
MIN_PATCH = 0.0008  # of the frame: smaller runs are grain or line bits
INSIDE = 0.6  # a patch this much inside a box belongs to the box
SEED_REACH = 0.03  # of the frame: how far from the AI's point to look for the part's patch
DARK_THING = 0.002  # of the frame: a thick dark core this big is a dark thing (a mic), not two lines crossing
CHILD_SHARE = 0.25  # an object inside another's outline and at most this share of its size is part of it
NEAR_COLOUR = 18.0  # LAB distance under which a colour counts as the part's (a darker shade of the same wood)
PAD = 0.02  # boxes are widened by this much of the frame (the AI's box is a little off)
DARK_L = 110  # LAB lightness under which a pixel is a drawn line
SEARCH = 0.05  # of the frame: how far a part may move between frames of a sheet
MIX_OFF = 10.0  # LAB distance from the part-colour-to-line-colour mix under which a colour is the part's edge

# ---------------------------------------------------------------- reading


def load(path):
    img = cv2.imread(path, cv2.IMREAD_UNCHANGED)
    if img is None:
        raise ValueError(f"cannot read {path}")
    if img.ndim == 2:
        img = cv2.cvtColor(img, cv2.COLOR_GRAY2BGRA)
    elif img.shape[2] == 3:
        img = cv2.cvtColor(img, cv2.COLOR_BGR2BGRA)
    return img


def frames(img, grid):
    cols, rows = grid or [1, 1]
    h, w = img.shape[:2]
    return [
        (round(r * h / rows), round((r + 1) * h / rows), round(c * w / cols), round((c + 1) * w / cols))
        for r in range(rows)
        for c in range(cols)
    ]


def smooth_lab(cell):
    flat = cv2.pyrMeanShiftFiltering(np.ascontiguousarray(cell[:, :, :3]), 7, 16)
    return cv2.cvtColor(flat, cv2.COLOR_BGR2LAB).astype(np.float32)


def palette(img, boxes):
    """The picture's flat colours, from its first frame, so every frame is split the same way."""
    y0, y1, x0, x1 = boxes[0]
    first = img[y0:y1, x0:x1]
    lab = smooth_lab(first)
    samples = lab[first[:, :, 3] > 127]
    if len(samples) == 0:
        raise ValueError("the picture has nothing drawn")
    if len(samples) > 60000:
        samples = samples[np.random.default_rng(7).choice(len(samples), 60000, replace=False)]
    cv2.setRNGSeed(7)
    criteria = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 30, 0.5)
    _, _, centres = cv2.kmeans(samples, min(K, max(2, len(samples) // 50)), None, criteria, 3, cv2.KMEANS_PP_CENTERS)
    return centres


class Frame:
    """One frame split into patches: its colours, patch labels, and which patch has which colour."""

    def __init__(self, cell, centres):
        self.cell = cell
        self.lab = smooth_lab(cell)
        self.clusters = ((self.lab[:, :, None, :] - centres[None, None, :, :]) ** 2).sum(axis=3).argmin(axis=2)
        opaque = cell[:, :, 3] > 127
        h, w = opaque.shape
        self.labels = np.zeros((h, w), np.int32)
        self.cluster_of = {}
        next_id = 1
        for c in range(len(centres)):
            n, comp, stats, _ = cv2.connectedComponentsWithStats(((self.clusters == c) & opaque).astype(np.uint8), connectivity=8)
            for i in range(1, n):
                if stats[i, cv2.CC_STAT_AREA] >= MIN_PATCH * h * w:
                    self.labels[comp == i] = next_id
                    self.cluster_of[next_id] = c
                    next_id += 1
        self.width = max(3, round(0.014 * max(h, w)))
        self.disc = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * self.width + 1, 2 * self.width + 1))
        self.bridge = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (4 * self.width + 1, 4 * self.width + 1))
        # Drawn LINES are thin dark strokes; a thick dark thing (a mic foot, headphones, hair) is content, not a line.
        self.dark = (self.lab[:, :, 0] < DARK_L) & opaque
        depth = cv2.distanceTransform(self.dark.astype(np.uint8), cv2.DIST_L2, 3)
        self.solid = cv2.dilate((depth > 0.75 * self.width).astype(np.uint8), self.disc) > 0
        self.strokes = self.dark & ~self.solid
        # What the user picks is an OBJECT: what lies inside one closed outline, whatever its colours — a hand with its
        # light and shaded skin and its finger creases (open strokes) is one; hand, paper, shirt and desk are apart.
        # Tiny gaps in the outlines are sealed first, or a hand would leak into the shirt.
        # Every dark pixel separates (where two lines cross they merge into a thick dot — taking that for "content"
        # opened a gap and the hand leaked into the desk); dark THINGS (a mic, hair, headphones) are objects of their
        # own, found by their thick core, big enough not to be a crossing of lines.
        sealed = cv2.dilate(self.dark.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
        regions = [opaque & ~sealed]
        core = depth > 0.75 * self.width
        # Apart by colour: a dark brown book held against a desk's darker back edge is two things (V4 s14/2: as one,
        # picking the book lit a band of the desk).
        cores = []
        for c in np.unique(self.clusters[core]).tolist():
            n_core, core_comp, core_stats, _ = cv2.connectedComponentsWithStats((core & (self.clusters == c)).astype(np.uint8), connectivity=8)
            for i in range(1, n_core):
                if core_stats[i, cv2.CC_STAT_AREA] >= DARK_THING * h * w:
                    cores.append(core_comp == i)
        claimed = np.zeros((h, w), bool)
        for one in cores:
            claimed |= one
        for one in cores:
            # Back out to its own edge (a little, along dark pixels only, never into another dark thing's core).
            grown = one
            for _ in range(self.width):
                grown = (cv2.dilate(grown.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0) & self.dark & (~claimed | one)
            regions.append(grown)
        self.objects = np.zeros((h, w), np.int32)
        self.object_cluster = {}
        next_id = 1
        for area in regions:
            n, comp, stats, _ = cv2.connectedComponentsWithStats(area.astype(np.uint8), connectivity=4)
            for i in range(1, n):
                if stats[i, cv2.CC_STAT_AREA] < MIN_PATCH * h * w:
                    continue
                region = (comp == i) & (self.objects == 0)
                if not region.any():
                    continue
                self.objects[region] = next_id
                found, counts = np.unique(self.clusters[region], return_counts=True)
                self.object_cluster[next_id] = int(found[counts.argmax()])
                next_id += 1

    def object_shapes(self):
        """Each object with its share of the lines around it and the crumbs inside it — what lights up when it is
        picked, so a picked hand shows whole (creases and outline too), not as patches with gaps."""
        if getattr(self, "_shapes", None) is not None:
            return self._shapes
        grown = self.objects.astype(np.uint16)
        opaque = self.cell[:, :, 3] > 0
        kernel = np.ones((3, 3), np.uint8)
        for _ in range(self.width + 1):
            spread = cv2.dilate(grown, kernel)
            grown = np.where((grown == 0) & opaque, spread, grown)
        # Bits too small to be objects but shut inside one (a worn corner's sliver, grain between creases) are its.
        ids, sizes = np.unique(self.objects[self.objects > 0], return_counts=True)
        for i in ids[np.argsort(-sizes)].tolist():
            inside = fill_holes(grown == i)
            grown[inside & (grown == 0) & opaque & ~self.dark] = i
        self._shapes = grown
        return grown

    def children(self):
        """The objects lying wholly inside another's outline, and much smaller (a book's worn corner, the eyes in a
        face, a pocket on a shirt): picking the outer one picks them too (user 25/11/2026: a picked book left its worn
        corners unlit). Not something a quarter of its size or more: a book held in front of a hoodie is the book's."""
        h, w = self.objects.shape
        ids, sizes = np.unique(self.objects[self.objects > 0], return_counts=True)
        size_of = dict(zip(ids.tolist(), sizes.tolist()))
        line = self.dark & (self.objects == 0)
        out = {}
        kernel = np.ones((3, 3), np.uint8)
        for a in ids.tolist():
            # The outer one's silhouette: itself and its outline — followed ALONG the lines from where they touch it
            # (a worn corner's outer edge is the book's outline running on past the crease), closed, holes filled.
            own = self.objects == a
            # From the lines near it (a book's page edge lies between its cover and its outer outline).
            followed = (cv2.dilate(own.astype(np.uint8), self.bridge) > 0) & line
            for _ in range(round(2.5 * self.width)):
                followed = (cv2.dilate(followed.astype(np.uint8), kernel) > 0) & line
            outline = cv2.morphologyEx((own | followed).astype(np.uint8), cv2.MORPH_CLOSE, kernel) > 0
            silhouette = fill_holes(outline)
            kids = [
                b
                for b in ids.tolist()
                if b != a and size_of[b] <= CHILD_SHARE * size_of[a] and silhouette[self.objects == b].mean() >= 0.9
            ]
            if kids:
                out[a] = kids
        return out


def fill_holes(mask):
    """The mask with every hole in it filled (what it encloses)."""
    h, w = mask.shape
    padded = np.zeros((h + 2, w + 2), np.uint8)
    padded[1:-1, 1:-1] = mask.astype(np.uint8)
    outside = padded.copy()
    flood = np.zeros((h + 4, w + 4), np.uint8)
    cv2.floodFill(outside, flood, (0, 0), 2)
    return (outside[1:-1, 1:-1] != 2)


def same_hue_darker(lab, mains, min_chroma=16, min_l=DARK_L - 25, max_lighter=15):
    """Pixels of one of the main colours' hue (within 20°), with some colour, from just above line-dark up to a little
    lighter than that colour. (A warm grey — a mic foot — has too little colour to count.)"""
    a, b = lab[..., 1] - 128, lab[..., 2] - 128
    chroma = np.hypot(a, b)
    hue = np.degrees(np.arctan2(b, a))
    out = np.zeros(lab.shape[:-1], bool)
    for m in mains:
        ma, mb = float(m[1]) - 128, float(m[2]) - 128
        if np.hypot(ma, mb) < 10:
            continue  # a grey part: hue says nothing
        diff = np.abs((hue - np.degrees(np.arctan2(mb, ma)) + 180) % 360 - 180)
        out |= (diff < 20) & (chroma >= min_chroma) & (lab[..., 0] >= min_l) & (lab[..., 0] <= float(m[0]) + max_lighter)
    return out


# ---------------------------------------------------------------- choosing the part


def box_mask(shape, box):
    h, w = shape
    l, t, bw, bh = box
    x0, y0 = max(0, int((l - PAD) * w)), max(0, int((t - PAD) * h))
    x1, y1 = min(w, int(np.ceil((l + bw + PAD) * w))), min(h, int(np.ceil((t + bh + PAD) * h)))
    m = np.zeros((h, w), bool)
    m[y0:y1, x0:x1] = True
    return m


def seed_object(f, point):
    """The object the AI's point is on — or, the point being a little off (on a line), the biggest object close to it."""
    h, w = f.objects.shape
    x = min(w - 1, max(0, int(point[0] * w)))
    y = min(h - 1, max(0, int(point[1] * h)))
    if f.objects[y, x] > 0:
        return int(f.objects[y, x])
    r = max(3, round(SEED_REACH * max(h, w)))
    around = f.objects[max(0, y - r) : y + r + 1, max(0, x - r) : x + r + 1]
    found, counts = np.unique(around[around > 0], return_counts=True)
    return int(found[counts.argmax()]) if len(found) else 0


def near_colours(centres, colour):
    """The colours close to one (a darker shade of the same wood). Not widened by hue: the chair back behind a hoodie
    and a hand's outline are warm browns too (V4 s12/1)."""
    return {c for c in range(len(centres)) if float(np.linalg.norm(centres[c] - centres[colour])) < NEAR_COLOUR}


def propose_ids(f, centres, part):
    """The objects of one part: the one the AI's point is ON, and the objects of its colour (or one very close) lying
    in the box — a desk drawn as a top face and a front face is two. The colour comes from the point, not from the
    box's commonest colour (a loose box around a desk strip and the arm resting on it is mostly skin, V4 s26/2); an
    object of another colour in the box — paper, a hand, a mic foot — is never taken."""
    inside = box_mask(f.objects.shape, part["box"])
    seed = seed_object(f, part["point"]) if part.get("point") else 0
    if bool((f.cell[:, :, 3] > 250).mean() > 0.99):
        # A background: a standing thing (a mic: head, clip, stand, base) is every object lying in the box whatever its
        # colour — the wall and desk around it reach far outside the box and stay.
        ids, sizes = np.unique(f.objects[f.objects > 0], return_counts=True)
        in_ids, in_sizes = np.unique(f.objects[(f.objects > 0) & inside], return_counts=True)
        share = dict(zip(in_ids.tolist(), in_sizes.tolist()))
        picked = {i for i, n in zip(ids.tolist(), sizes.tolist()) if share.get(i, 0) >= 0.85 * n}
        if seed and share.get(seed, 0) >= 0.5 * int((f.objects == seed).sum()):
            picked.add(seed)
        return sorted(picked)
    if not seed:
        # No point: the box's main colour, only when one colour clearly is the box (a tight box).
        drawn = (f.objects > 0) & inside
        if not drawn.any():
            return []
        found, counts = np.unique(f.clusters[drawn], return_counts=True)
        if counts.max() < 0.5 * drawn.sum():
            return []
        colour = int(found[counts.argmax()])
    else:
        colour = f.object_cluster[seed]
    near = near_colours(centres, colour)
    ids, sizes = np.unique(f.objects[f.objects > 0], return_counts=True)
    in_ids, in_sizes = np.unique(f.objects[(f.objects > 0) & inside], return_counts=True)
    share = dict(zip(in_ids.tolist(), in_sizes.tolist()))
    picked = {i for i, n in zip(ids.tolist(), sizes.tolist()) if f.object_cluster[i] in near and share.get(i, 0) >= INSIDE * n}
    if seed:
        picked.add(seed)
    if part.get("strip"):
        # A desk strip / desk edge is a long, thin band: anything else is not it (V4 s13/2, 26/11/2026: the desk was
        # already gone, the AI's point fell on the hoodie and half the hoodie was erased as "the desk edge").
        picked = {i for i in picked if is_strip(f.objects == i)}
    return sorted(picked)


STRIP_RATIO = 3.0  # a band at least this many times wider than tall
STRIP_HEIGHT = 0.2  # of the frame: and no taller than this


def is_strip(region):
    """Whether an object is a long, thin band (a desk top, a desk's front edge, a shelf), by its bounds."""
    ys, xs = np.nonzero(region)
    if len(ys) == 0:
        return False
    h, w = region.shape
    bh, bw = ys.max() - ys.min() + 1, xs.max() - xs.min() + 1
    return bw >= STRIP_RATIO * bh and bh <= STRIP_HEIGHT * h


def same_parts(f, ref, ref_ids, centres):
    """In another frame, the objects that are the picked ones: the same colour, about where they were — looked for
    near first, then further (a sheet whose person and desk ride up and down between frames: V4 s14/1's desk sat 10%
    lower from frame 6 on), as long as what is found is about as big as the picked one (not some other thing of that
    colour far away)."""
    out = []
    ids = np.unique(f.objects[f.objects > 0]).tolist()
    size = max(f.objects.shape)
    for rid in ref_ids:
        ref_region = ref.objects == rid
        ref_area = int(ref_region.sum())
        colours = near_colours(centres, ref.object_cluster[rid])
        for share in (SEARCH, 2 * SEARCH, 4 * SEARCH):
            reach = max(3, round(share * size))
            kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * reach + 1, 2 * reach + 1))
            near = cv2.dilate(ref_region.astype(np.uint8), kernel) > 0
            if near.shape != f.objects.shape:
                near = cv2.resize(near.astype(np.uint8), (f.objects.shape[1], f.objects.shape[0]), interpolation=cv2.INTER_NEAREST) > 0
            found = []
            for i in ids:
                if i in out or f.object_cluster[i] not in colours:
                    continue
                region = f.objects == i
                if (region & near).sum() >= 0.5 * region.sum():
                    found.append(i)
            area = int(np.isin(f.objects, found).sum()) if found else 0
            # (Hands cover more of a desk in one frame than another: up to 4× is the same desk.)
            if found and 0.3 * ref_area <= area <= 4 * ref_area:
                out.extend(found)
                break
    return out


def mixed_with_line(lab, colours, line_colour):
    """Colours between one of the part's colours and the drawing's line colour (the part's anti-aliased edge, its
    darker shade lines): on the straight mix from that colour to the line colour, not the line itself. A hoodie's edge
    mixes green with the line, skin is lighter than the wood, a mic foot is grey: none of them lies on the wood's mix."""
    out = np.zeros(lab.shape[:-1], bool)
    for c in colours:
        d = line_colour - c
        span = float(d @ d)
        if span < 1:
            continue
        t = np.clip(((lab - c) @ d) / span, 0, 1)
        off = np.linalg.norm(lab - (c + t[..., None] * d), axis=-1)
        # The wood's half of the mix only: further along, a warm grey (a mic foot) comes close to it by chance.
        out |= (off < MIX_OFF) & (t <= 0.55)
    return out


def erase_mask(f, centres, ids, strip=False):
    """The picked objects, their own lines (a line that also borders what stays is its edge now, and stays whole), and
    the scraps of their colours around them (a shade line under a desk, a bit shut in under a mic foot's outline, the
    anti-aliased mix of wood and line along an edge)."""
    part = np.isin(f.objects, ids)
    if not part.any():
        return part
    # The object's crumbs between its own creases go with it.
    shapes = f.object_shapes()
    # Never a dark pixel: lines are settled by the rule below (a line shared with what stays is its edge).
    part |= np.isin(shapes, ids) & ~f.dark & (f.objects == 0) & (f.cell[:, :, 3] > 0)
    opaque = f.cell[:, :, 3] > 0
    zone = cv2.dilate(part.astype(np.uint8), f.bridge) > 0
    found, counts = np.unique(f.clusters[part], return_counts=True)
    colours = {int(c) for c, n in zip(found.tolist(), counts.tolist()) if n >= 0.1 * part.sum()}
    mains = [centres[c] for c in colours]
    line_colour = np.median(f.lab[f.strokes], axis=0) if f.strokes.any() else np.array([60.0, 135.0, 140.0], np.float32)
    # Patches of the part's mixes (a darker wood stripe, the wood-to-line edge) are the part, not something kept.
    mix = mixed_with_line(f.lab, mains, line_colour)
    # …and so are THIN strips of the part's hue a little lighter (a desk top's highlight edge): thin, because a
    # fingertip resting on the desk is warm too, but a round blob.
    family = same_hue_darker(f.lab, mains, max_lighter=28)
    touching = cv2.dilate(part.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    for i in np.unique(f.labels[zone & (f.labels > 0) & ~part]).tolist():
        patch = f.labels == i
        # A solid dark thing (a mic foot, headphones) is content, whatever its colour.
        if f.solid[patch].mean() >= 0.5:
            continue
        # Only what lies against the part and around it: a shirt's placket line running up from the desk, or a sleeve's
        # shade behind the hem line, is warm and thin too but the subject's (V4 s26/2).
        if zone[patch].mean() < 0.8 or not (touching & patch).any():
            continue
        thin = cv2.distanceTransform(patch.astype(np.uint8), cv2.DIST_L2, 3).max() <= 0.8 * f.width
        # Never a drawn line itself: the line along the desk's top is also the paper's and the shirt's bottom edge.
        light = float(f.lab[:, :, 0][patch].mean()) >= DARK_L
        if light and (mix[patch].mean() > 0.6 or (thin and family[patch].mean() > 0.6)):
            part |= patch
    kept_patches = (f.labels > 0) & ~part
    kept = (kept_patches & ~f.strokes) | (f.solid & f.dark & ~part)
    # A line touching what stays is its outline — kept across its whole width (the fingertips' bottom edge on the
    # desk), grown along the stroke from where it touches.
    held = cv2.dilate(kept.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
    held &= f.strokes
    if strip:
        # A desk strip: its top line is also the person's bottom edge — kept only where the person is (its thickness),
        # not followed along the stroke past the body (V4 s13/2: a thin ledge stuck out on both sides of the hoodie).
        held = f.strokes & (cv2.dilate(kept.astype(np.uint8), f.disc) > 0)
    for _ in range(0 if strip else 2 * f.width):
        held = (cv2.dilate(held.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0) & f.strokes
    near_kept = (cv2.dilate(kept.astype(np.uint8), f.disc) > 0) | held
    near_part = cv2.dilate(part.astype(np.uint8), f.disc) > 0
    line = (f.strokes | (f.labels == 0)) & opaque
    mask = part | (line & near_part & ~near_kept)
    loose = ~kept_patches & opaque & zone & ~held
    mask |= loose & ~f.dark & np.isin(f.clusters, list(colours))
    mask |= loose & same_hue_darker(f.lab, mains) & ~near_kept
    mask |= loose & mix & ~held
    return mask


def fill_mask(f, ids, boxes=None):
    """What to paint over in an OPAQUE picture (a background) for a standing thing (a mic: head, stand, base, cable).
    The area is the AI's box (it knows the base is the mic's), else the picked objects' bounds. In there, everything
    goes but the things that reach well OUTSIDE it, and the outlines of the small ones among those (a book, a plant):
    the surround (wall, desk) loses its edge under the thing, which the fill draws on. A cable running out of the area
    across the desk goes too (an inner line: desk on both sides), followed from the thing."""
    h, w = f.objects.shape
    part = np.isin(f.objects, ids)
    region = np.zeros((h, w), bool)
    if boxes:
        for box in boxes:
            region |= box_mask((h, w), box)
    elif part.any():
        ys, xs = np.nonzero(part)
        pad = 2 * f.width
        region[max(0, ys.min() - pad) : ys.max() + pad + 1, max(0, xs.min() - pad) : xs.max() + pad + 1] = True
    else:
        return region
    obj_ids, sizes = np.unique(f.objects[f.objects > 0], return_counts=True)
    in_ids, in_sizes = np.unique(f.objects[(f.objects > 0) & region], return_counts=True)
    inside_of = dict(zip(in_ids.tolist(), in_sizes.tolist()))
    kept = [i for i, n in zip(obj_ids.tolist(), sizes.tolist()) if i not in ids and inside_of.get(i, 0) < 0.85 * n]
    # The surround: kept things covering much of the area's rim (wall, desk); the others are small things to protect.
    rim = region & ~cv2.erode(region.astype(np.uint8), np.ones((9, 9), np.uint8)).astype(bool)
    rim_ids, rim_sizes = np.unique(f.objects[rim & (f.objects > 0)], return_counts=True)
    surround = {i for i, n in zip(rim_ids.tolist(), rim_sizes.tolist()) if i in kept and n >= 0.12 * rim.sum()}
    small = [i for i in kept if i not in surround]
    lines = (f.objects == 0) & (f.cell[:, :, 3] > 0)
    # A small thing's own outline only (about a line's width around it): a base or cable passing behind a book goes.
    own = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * (f.width + 1) + 1, 2 * (f.width + 1) + 1))
    # Only its drawn STROKES: a grey base lying against a book is not the book's outline (V4 s14/2).
    protected = lines & f.strokes & (cv2.dilate(np.isin(f.objects, small).astype(np.uint8), own) > 0)
    mask = region & ~np.isin(f.objects, kept) & ~protected
    # A cable out of the area: a dark line with the same surround thing on both sides, followed from the thing.
    others = np.where(np.isin(f.objects, kept), f.objects, 0)
    r = f.width + 2
    lo = cv2.erode(np.where(others > 0, others, 65535).astype(np.uint16), np.ones((2 * r + 1, 2 * r + 1), np.uint8))
    hi = cv2.dilate(others.astype(np.uint16), np.ones((2 * r + 1, 2 * r + 1), np.uint8))
    inner = f.dark & lines & (lo == hi) & ~protected
    grown = (cv2.dilate(mask.astype(np.uint8), f.disc) > 0) & inner
    kernel = np.ones((3, 3), np.uint8)
    for _ in range(max(h, w)):
        nxt = (cv2.dilate(grown.astype(np.uint8), kernel) > 0) & inner
        if (nxt == grown).all():
            break
        grown = nxt
    mask |= grown
    # Its soft edge (anti-aliased pixels) too, so no dark ring is left — never into a small thing's outline.
    soft = cv2.dilate(mask.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))) > 0
    f.fill_surround = surround
    f.fill_small = small
    return soft & ~protected & ~np.isin(f.objects, small)


LAMA = None


def lama_model():
    """LaMa (big-lama, Apache 2.0): the object-removal model that paints what is behind — loaded once per run from
    `models_dir()`."""
    global LAMA
    if LAMA is None:
        import os

        import torch

        path = os.path.join(models_dir(), "big-lama.pt")
        if not os.path.exists(path):
            raise RuntimeError(f"missing LaMa model {path}")
        torch.set_num_threads(max(1, (os.cpu_count() or 2) - 1))
        LAMA = torch.jit.load(path, map_location="cpu").eval()
    return LAMA


def fill(f, mask):
    """Paints the mask over with what is behind, by LaMa — on a crop around the hole with room for context (the whole
    picture took 19 s on a laptop CPU; a crop takes a few), then pasted back only inside the hole. Hand-made fills
    (row copies, flat colour + grain) left stripes, smears and broken desk edges (user 25/11/2026: "lộ vết xoá")."""
    import torch

    cell = f.cell
    if not mask.any():
        return
    h, w = mask.shape
    hole = cv2.dilate(mask.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    ys, xs = np.nonzero(hole)
    bh, bw = ys.max() - ys.min() + 1, xs.max() - xs.min() + 1
    margin = max(64, int(0.5 * max(bh, bw)))
    y0, y1 = max(0, ys.min() - margin), min(h, ys.max() + margin + 1)
    x0, x1 = max(0, xs.min() - margin), min(w, xs.max() + margin + 1)
    crop = cv2.cvtColor(np.ascontiguousarray(cell[y0:y1, x0:x1, :3]), cv2.COLOR_BGR2RGB)
    m = hole[y0:y1, x0:x1].astype(np.float32)
    ch, cw = crop.shape[:2]
    # Big crops are worked on at most ~1000 px on a side, then scaled back (LaMa keeps the look at that size).
    scale = min(1.0, 768 / max(ch, cw))
    if scale < 1.0:
        crop_s = cv2.resize(crop, (max(8, int(cw * scale)), max(8, int(ch * scale))), interpolation=cv2.INTER_AREA)
        m_s = (cv2.resize(m, (crop_s.shape[1], crop_s.shape[0]), interpolation=cv2.INTER_NEAREST) > 0).astype(np.float32)
    else:
        crop_s, m_s = crop, m
    sh, sw = crop_s.shape[:2]
    ph, pw = (8 - sh % 8) % 8, (8 - sw % 8) % 8
    im = np.pad(crop_s, ((0, ph), (0, pw), (0, 0)), mode="reflect").astype(np.float32) / 255
    mk = np.pad(m_s, ((0, ph), (0, pw)), mode="reflect")
    with torch.no_grad():
        out = lama_model()(torch.from_numpy(im).permute(2, 0, 1)[None], torch.from_numpy(mk)[None, None])
    res = (out[0].permute(1, 2, 0).numpy()[:sh, :sw] * 255).clip(0, 255).astype(np.uint8)
    if scale < 1.0:
        res = cv2.resize(res, (cw, ch), interpolation=cv2.INTER_CUBIC)
    res = cv2.cvtColor(res, cv2.COLOR_RGB2BGR)
    region = cell[y0:y1, x0:x1, :3]
    inside = hole[y0:y1, x0:x1]
    region[inside] = res[inside]


def clear(cell, mask):
    """Makes the mask transparent, then the bits of the part left loose around it (a 1–2 px touch doesn't hold them on;
    the subject's own thin lines there stay, being part of a big shape)."""
    if not mask.any():
        return
    cell[mask, 3] = 0
    opaque = cell[:, :, 3] > 0
    solid = cv2.erode((cell[:, :, 3] > 127).astype(np.uint8), np.ones((3, 3), np.uint8))
    n, comp, stats, _ = cv2.connectedComponentsWithStats(solid, connectivity=8)
    big = np.zeros(mask.shape, bool)
    for i in range(1, n):
        if stats[i, cv2.CC_STAT_AREA] >= 0.01 * mask.size:
            big |= comp == i
    held = cv2.dilate(big.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
    zone = cv2.dilate(mask.astype(np.uint8), np.ones((15, 15), np.uint8)) > 0
    cell[opaque & ~held & zone, 3] = 0


# ---------------------------------------------------------------- whole pictures (backgrounds, photos): SAM + LaMa


def models_dir():
    """The models (LaMa, SAM) and SAM's cache: `SUNBEE_MODELS_DIR`, else `data/models` in the app's folder — all of
    Sunbee's data in one place on the project's drive (user 25/11/2026: "ổ C dễ bị đầy", "lưu 1 nơi thôi"). Not under
    SUNBEE_DATA_DIR: a scratch copy of the data uses the same models."""
    import os

    return os.environ.get("SUNBEE_MODELS_DIR") or os.path.join(
        os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))), "data", "models"
    )


def sam_predictor(img):
    """SAM (Segment Anything vit_b, Apache 2.0) ready on this picture. Reading a picture takes ~10 s on a laptop CPU,
    so what it read is kept next to the models, by the picture's content: the next click on it takes ~1–2 s."""
    import hashlib
    import os
    import warnings

    import torch
    from segment_anything import SamPredictor, sam_model_registry

    folder = models_dir()
    weights = os.path.join(folder, "sam_vit_b_01ec64.pth")
    if not os.path.exists(weights):
        raise RuntimeError(f"missing SAM model {weights}")
    torch.set_num_threads(max(1, (os.cpu_count() or 2) - 1))
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        predictor = SamPredictor(sam_model_registry["vit_b"](checkpoint=weights).eval())
    rgb = cv2.cvtColor(np.ascontiguousarray(img[:, :, :3]), cv2.COLOR_BGR2RGB)
    key = hashlib.sha1(rgb.tobytes()).hexdigest()[:20]
    cache = os.path.join(folder, "sam-cache")
    os.makedirs(cache, exist_ok=True)
    path = os.path.join(cache, key + ".pt")
    if os.path.exists(path):
        saved = torch.load(path, map_location="cpu")
        predictor.reset_image()
        predictor.original_size = tuple(saved["original_size"])
        predictor.input_size = tuple(saved["input_size"])
        predictor.features = saved["features"]
        predictor.is_image_set = True
    else:
        with torch.no_grad():
            predictor.set_image(rgb)
        torch.save(
            {"features": predictor.features, "original_size": predictor.original_size, "input_size": predictor.input_size},
            path,
        )
    return predictor


def sam_mask(predictor, shape, parts):
    """The union of SAM's masks for the parts: each a point on the thing (x, y in 0–1), with a box around it when the
    AI gave one, and points on neighbours to KEEP (SAM steers away from them). Of SAM's answer only what touches the
    point stays: a box drawn too wide took a chair standing beside the mic (V4 s14/1, 25/11/2026)."""
    h, w = shape
    out = np.zeros((h, w), bool)
    for part in parts:
        if not part.get("point"):
            continue
        x, y = part["point"]
        coords = [[x * w, y * h]]
        labels = [1]
        for kx, ky in part.get("keep") or []:
            coords.append([kx * w, ky * h])
            labels.append(0)
        kwargs = {"point_coords": np.array(coords), "point_labels": np.array(labels)}
        if part.get("box"):
            l, t, bw, bh = part["box"]
            kwargs["box"] = np.array([l * w, t * h, (l + bw) * w, (t + bh) * h])
        masks, scores, _ = predictor.predict(multimask_output=True, **kwargs)
        # The answers that hold the point, best first.
        px, py = min(w - 1, int(x * w)), min(h - 1, int(y * h))
        order = sorted(range(len(masks)), key=lambda i: -scores[i])
        holding = [i for i in order if masks[i][max(0, py - 3) : py + 4, max(0, px - 3) : px + 4].any()]
        pick = (holding or order)[0]
        # Not an answer far bigger than the thing the AI boxed (V4 s12/1, 26/11/2026: the mic's best-scoring answer was
        # "mic + the whole desk top", and LaMa painted the desk, the books, the keyboard and the chair legs over).
        if part.get("box") and holding:
            box_area = max(1.0, part["box"][2] * w * part["box"][3] * h)
            fitting = [i for i in holding if masks[i].sum() <= 2.5 * box_area]
            if fitting:
                pick = fitting[0]
        mask = masks[pick]
        # Only the pieces touching the point's piece (a mic's head, stand and base touch; a chair beside it doesn't).
        n, comp = cv2.connectedComponents(mask.astype(np.uint8), connectivity=8)
        if n > 2:
            near = comp[max(0, py - 3) : py + 4, max(0, px - 3) : px + 4]
            seeds = set(np.unique(near[near > 0]).tolist())
            if not seeds:
                # The point fell on a line between pieces: the piece nearest to it.
                ys, xs = np.nonzero(mask)
                k = int(np.argmin((ys - py) ** 2 + (xs - px) ** 2))
                seeds = {int(comp[ys[k], xs[k]])}
            keep = np.isin(comp, list(seeds))
            reach = cv2.dilate(keep.astype(np.uint8), np.ones((9, 9), np.uint8)) > 0
            for i in range(1, n):
                if i not in seeds and (reach & (comp == i)).any():
                    keep |= comp == i
            mask = keep
        out |= mask
    return out


def complete_mask(img, mask):
    """What SAM leaves of the thing: a cable's end running on across the desk (a dark thin line with the same surface
    on both sides, followed from the mask), the thing's cast shadow (pixels just around it darker than the surface a
    little further out), and its anti-aliased rim."""
    if not mask.any():
        return mask
    h, w = mask.shape
    lab = cv2.cvtColor(np.ascontiguousarray(img[:, :, :3]), cv2.COLOR_BGR2LAB).astype(np.float32)
    L = lab[:, :, 0]
    width = max(3, round(0.014 * max(h, w)))
    kernel = np.ones((3, 3), np.uint8)
    # A cable: dark, thin, and with one surface on both sides (its two sides look alike).
    dark = L < DARK_L
    thin = dark & (cv2.distanceTransform(dark.astype(np.uint8), cv2.DIST_L2, 3) <= 0.6 * width)
    side = 2 * width
    up, down = np.roll(lab, side, axis=0), np.roll(lab, -side, axis=0)
    left, right = np.roll(lab, side, axis=1), np.roll(lab, -side, axis=1)
    alike = (np.linalg.norm(up - down, axis=2) < 14) | (np.linalg.norm(left - right, axis=2) < 14)
    cable = thin & alike
    grown = (cv2.dilate(mask.astype(np.uint8), kernel) > 0) & cable
    for _ in range(4 * max(h, w)):
        nxt = (cv2.dilate(grown.astype(np.uint8), kernel) > 0) & cable
        if (nxt == grown).all():
            break
        grown = nxt
    mask = mask | (cv2.dilate(grown.astype(np.uint8), kernel) > 0)
    # Its shadow: just around it, darker than the surface a little further out (same hue, lower lightness).
    near = (cv2.dilate(mask.astype(np.uint8), np.ones((2 * side + 1, 2 * side + 1), np.uint8)) > 0) & ~mask
    ring = (cv2.dilate(mask.astype(np.uint8), np.ones((6 * side + 1, 6 * side + 1), np.uint8)) > 0) & ~near & ~mask
    surface = cv2.cvtColor(cv2.medianBlur(np.ascontiguousarray(img[:, :, :3]), 2 * (width // 2) + 1), cv2.COLOR_BGR2LAB).astype(np.float32)
    valid = ring & ~dark
    if valid.any():
        num = cv2.GaussianBlur(surface * valid[:, :, None], (0, 0), 2 * side)
        den = cv2.GaussianBlur(valid.astype(np.float32), (0, 0), 2 * side)[:, :, None]
        around = num / np.maximum(den, 1e-3)
        shadow = near & ~dark & (surface[:, :, 0] < around[:, :, 0] - 8) & (np.abs(surface[:, :, 1] - around[:, :, 1]) < 10)
        mask = mask | shadow
    return cv2.dilate(mask.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))) > 0


def within_boxes(mask, parts, shape):
    """The mask kept near what the AI boxed (each box grown by a quarter of its size, at least 3% of the frame): what
    completing the mask follows beyond — a desk's edge taken for a cable, the keyboard's and the mouse's outlines, the
    chair's legs (V4 s12/1, 26/11/2026) — is left alone. Without boxes (the user's own clicks) the mask stays as it is."""
    boxes = [p["box"] for p in parts if p.get("box")]
    if not boxes:
        return mask
    h, w = shape
    zone = np.zeros((h, w), bool)
    for l, t, bw, bh in boxes:
        mx = max(0.25 * bw, 0.03)
        my = max(0.25 * bh, 0.03)
        x0, y0 = max(0, int((l - mx) * w)), max(0, int((t - my) * h))
        x1, y1 = min(w, int((l + bw + mx) * w) + 1), min(h, int((t + bh + my) * h) + 1)
        zone[y0:y1, x0:x1] = True
    return mask & zone


def thing_mask(img, parts):
    """What goes from a whole picture: SAM's outline of the parts, completed (cable, shadow, rim), near the AI's boxes."""
    return within_boxes(complete_mask(img, sam_mask(sam_predictor(img), img.shape[:2], parts)), parts, img.shape[:2])


def cmd_sam(req):
    """The mask SAM gives for the parts (points the user clicked, or the AI's boxes and points), completed — written
    as a picture for the editor to light (white = what goes)."""
    img = load(req["image"])
    mask = thing_mask(img, req["parts"])
    cv2.imwrite(req["out"], (mask * 255).astype(np.uint8))
    return {"share": round(float(mask.mean()), 4)}


def cmd_whole(req):
    """Whether the picture is whole (no real transparency: a background, a photo)."""
    img = load(req["image"])
    return {"whole": bool((img[:, :, 3] > 250).mean() > 0.99)}


def cmd_fill(req):
    """Removes the parts from a whole picture (a background, a photo): SAM finds them, LaMa paints what is behind."""
    img = load(req["image"])
    mask = thing_mask(img, req["parts"])
    out = img.copy()

    class Whole:
        cell = out

    fill(Whole, mask)
    cv2.imwrite(req["out"], out)
    return {"erased": [round(float(mask.mean()), 4)]}


# ---------------------------------------------------------------- commands


def cmd_regions(req):
    img = load(req["image"])
    boxes = frames(img, req.get("grid"))
    centres = palette(img, boxes)
    y0, y1, x0, x1 = boxes[req.get("frame", 0)]
    f = Frame(img[y0:y1, x0:x1], centres)
    # Each object with the crumbs inside it; the drawn LINES apart (alpha 128): a line is shared by the objects on both
    # sides, so the editor lights every line next to a picked object — a hand's fingertip outline that is also the
    # paper's edge lights up with the hand (user 25/11/2026: "đầu ngón tay tô thiếu viền").
    shapes = f.object_shapes()
    # (A dark THING — a mic, hair — is an object, not a line: its own pixels stay its own.)
    inside = np.where(f.dark & (f.objects == 0), 0, shapes).astype(np.uint16)
    line = (f.cell[:, :, 3] > 0) & (inside == 0)
    out = np.zeros((*shapes.shape, 4), np.uint8)
    out[:, :, 0] = (inside & 0xFF).astype(np.uint8)
    out[:, :, 1] = ((inside >> 8) & 0xFF).astype(np.uint8)
    out[:, :, 3] = np.where(inside > 0, 255, np.where(line, 128, 0)).astype(np.uint8)
    cv2.imwrite(req["out"], out)
    return {
        "frames": len(boxes),
        "width": int(x1 - x0),
        "height": int(y1 - y0),
        "count": int(f.objects.max()),
        # How far from a picked object its outline reaches (a line's width and a little).
        "lineReach": int(f.width + 3),
        # The objects inside each one's outline, picked with it (a book's worn corners).
        "children": {str(a): kids for a, kids in f.children().items()},
    }


def cmd_propose(req):
    img = load(req["image"])
    boxes = frames(img, req.get("grid"))
    centres = palette(img, boxes)
    y0, y1, x0, x1 = boxes[req.get("frame", 0)]
    f = Frame(img[y0:y1, x0:x1], centres)
    ids = set()
    for part in req["parts"]:
        ids.update(propose_ids(f, centres, part))
    # With the small objects inside their outlines (a desk's knot, a book's worn corner), as a click picks them.
    kids = f.children()
    for i in list(ids):
        ids.update(kids.get(i, []))
    return {"ids": sorted(ids)}


def cmd_erase(req):
    img = load(req["image"])
    boxes = frames(img, req.get("grid"))
    centres = palette(img, boxes)
    ref_index = req.get("frame", 0)
    y0, y1, x0, x1 = boxes[ref_index]
    ref = Frame(img[y0:y1, x0:x1].copy(), centres)
    ref_ids = [i for i in req["ids"] if i in ref.object_cluster]
    out = img.copy()
    report = [0.0] * len(boxes)
    # Every picked object a long thin band: a desk strip (its top line is the person's bottom edge).
    strip = bool(ref_ids) and all(is_strip(ref.objects == i) for i in ref_ids)
    # A picture with no transparency (a background) is painted over, never made see-through.
    opaque = bool((img[:, :, 3] > 250).mean() > 0.99)
    # Frame by frame from the picked one, each matched against its NEIGHBOUR already done (a sprite changes a little
    # from frame to frame, while frame 12 can be far from frame 1 — V4 s14/1's desk rode down by 10% halfway); the
    # first frame matched against the picked one is never further than one step.
    order = [ref_index] + list(range(ref_index + 1, len(boxes))) + list(range(ref_index - 1, -1, -1))
    matched = {}
    for index in order:
        fy0, fy1, fx0, fx1 = boxes[index]
        cell = out[fy0:fy1, fx0:fx1]
        if index == ref_index:
            f, ids = ref, ref_ids
        else:
            f = Frame(cell.copy(), centres)
            neighbour = index - 1 if index > ref_index else index + 1
            prev_f, prev_ids = matched.get(neighbour, (ref, ref_ids))
            ids = same_parts(f, prev_f, prev_ids, centres) if prev_ids else []
            if not ids and prev_f is not ref:
                ids = same_parts(f, ref, ref_ids, centres)
        matched[index] = (f, ids)
        f.cell = cell
        if opaque:
            # A background: nothing may become a hole — the part is painted over with what is around it.
            mask = fill_mask(f, ids, req.get("boxes"))
            fill(f, mask)
        else:
            mask = erase_mask(f, centres, ids, strip=strip)
            clear(cell, mask)
        report[index] = round(float(mask.sum()) / mask.size, 4)
    cv2.imwrite(req["out"], out)
    return {"erased": report}


def photo_subject(img):
    """The subject of a product photo: SAM asked for what lies inside a box almost as big as the picture, so the answer
    is the product (a cable plugged into a phone is one piece), not the backdrop. The best-scoring answer that is
    neither a speck nor nearly the whole picture; its small holes are filled and its specks dropped."""
    h, w = img.shape[:2]
    predictor = sam_predictor(img)
    box = np.array([w * 0.02, h * 0.02, w * 0.98, h * 0.98])
    # The product is in the middle and the backdrop at the edges: SAM is told both, and of its answers the one that
    # touches the picture's border least is the product (a whole-picture box otherwise gets the backdrop).
    coords = np.array([[w * 0.5, h * 0.5], [w * 0.03, h * 0.03], [w * 0.97, h * 0.03], [w * 0.03, h * 0.97], [w * 0.97, h * 0.97]])
    labels = np.array([1, 0, 0, 0, 0])
    masks, scores, _ = predictor.predict(point_coords=coords, point_labels=labels, box=box, multimask_output=True)

    def touch(m):
        return float(np.concatenate([m[0], m[-1], m[:, 0], m[:, -1]]).mean())

    order = sorted(range(len(masks)), key=lambda i: (touch(masks[i]) > 0.5, -scores[i]))
    fitting = [i for i in order if 0.02 < masks[i].mean() < 0.9]
    if not fitting:
        raise RuntimeError("no subject found")
    mask = masks[fitting[0]].astype(np.uint8)
    n, comp, stats, _ = cv2.connectedComponentsWithStats(mask, connectivity=8)
    biggest = max((stats[i, cv2.CC_STAT_AREA] for i in range(1, n)), default=0)
    keep = np.zeros_like(mask)
    for i in range(1, n):
        if stats[i, cv2.CC_STAT_AREA] >= 0.05 * biggest:
            keep[comp == i] = 1
    # Holes smaller than a quarter of a percent of the picture are SAM's gaps, not the product's (a loop of cable stays).
    holes = 1 - keep
    n, comp, stats, _ = cv2.connectedComponentsWithStats(holes, connectivity=4)
    for i in range(1, n):
        if stats[i, cv2.CC_STAT_AREA] < 0.0025 * h * w:
            keep[comp == i] = 1
    subject = keep > 0
    # SAM's edge is coarse and leaves bits of backdrop: grabCut settles the band around it by colour.
    try:
        k = max(3, int(min(h, w) * 0.01)) | 1
        kernel = np.ones((k, k), np.uint8)
        gc = np.full((h, w), cv2.GC_PR_BGD, np.uint8)
        gc[cv2.dilate(keep, kernel, iterations=2) == 0] = cv2.GC_BGD
        gc[subject] = cv2.GC_PR_FGD
        gc[cv2.erode(keep, kernel, iterations=2) > 0] = cv2.GC_FGD
        cv2.grabCut(np.ascontiguousarray(img[:, :, :3]), gc, None, np.zeros((1, 65), np.float64), np.zeros((1, 65), np.float64), 3, cv2.GC_INIT_WITH_MASK)
        refined = (gc == cv2.GC_FGD) | (gc == cv2.GC_PR_FGD)
        # Only a refinement: if it threw most of SAM's answer away, SAM's stands.
        if refined.sum() > 0.8 * subject.sum():
            subject = refined
    except cv2.error:
        pass
    return drop_backdrop_left_in(img, subject)


def drop_backdrop_left_in(img, subject):
    """What SAM and grabCut still hold of the backdrop: a piece of the subject that reaches the picture's border and is
    the colour of the backdrop next to it (the grey above a phone's corner). The backdrop's colour is read from what
    lies outside the subject, blurred over the picture so a gradient is followed."""
    h, w = subject.shape
    outside = ~cv2.dilate(subject.astype(np.uint8), np.ones((9, 9), np.uint8)).astype(bool)
    if outside.sum() < 0.02 * h * w:
        return subject
    lab = cv2.cvtColor(np.ascontiguousarray(img[:, :, :3]), cv2.COLOR_BGR2LAB).astype(np.float32)
    weight = outside.astype(np.float32)
    sigma = max(h, w) * 0.06
    field = cv2.GaussianBlur(lab * weight[:, :, None], (0, 0), sigma)
    mass = cv2.GaussianBlur(weight, (0, 0), sigma)
    known = mass > 0.02
    field = field / np.maximum(mass, 1e-3)[:, :, None]
    like = subject & known & (np.linalg.norm(cv2.GaussianBlur(lab, (0, 0), 1.5) - field, axis=2) < 14)
    n, comp, stats, _ = cv2.connectedComponentsWithStats(like.astype(np.uint8), connectivity=4)
    out = subject.copy()
    for i in range(1, n):
        x, y, bw, bh, area = stats[i]
        touches = x == 0 or y == 0 or x + bw == w or y + bh == h
        if touches and area > 0.002 * h * w:
            out[comp == i] = False
    return out


def write_subject(req, img, subject):
    alpha = cv2.GaussianBlur((subject * 255).astype(np.uint8), (5, 5), 0)
    out = img.copy()
    out[:, :, 3] = np.minimum(out[:, :, 3], alpha)
    cv2.imwrite(req["out"], out)
    return {"removed": round(float((alpha < 128).mean()), 4), "already": False, "by": "sam"}


def cmd_background(req):
    img = load(req["image"])
    h, w = img.shape[:2]
    if (img[:, :, 3] < 128).mean() > 0.05 and (img[[0, -1], :, 3] < 128).mean() > 0.9:
        cv2.imwrite(req["out"], img)
        return {"removed": 0.0, "already": True}
    lab = cv2.cvtColor(cv2.pyrMeanShiftFiltering(np.ascontiguousarray(img[:, :, :3]), 5, 12), cv2.COLOR_BGR2LAB).astype(np.float32)
    # The background's colour: what the border mostly is.
    border = np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])
    colour = np.median(border, axis=0)
    # A photo whose backdrop is not one flat colour (lit, graded, shadowed, the product running off the edge) is torn by
    # a flood from the border (cable on grey, 15/12/2026): the product is cut out by SAM, the flood below being the
    # fallback. A white or flat backdrop keeps the flood: its edge is cleaner.
    flat = float((np.linalg.norm(border - colour, axis=1) < 10).mean()) >= 0.8
    if req.get("photo") and not flat:
        try:
            return write_subject(req, img, photo_subject(img))
        except Exception as err:  # SAM or its model missing
            print(f"photo subject failed: {err}", file=sys.stderr)
    close = np.linalg.norm(lab - colour, axis=2) < 14
    # Background = the close-coloured area reaching the border (also the gaps between frames of a sheet).
    n, comp = cv2.connectedComponents(close.astype(np.uint8), connectivity=4)
    edge_ids = set(np.unique(np.concatenate([comp[0], comp[-1], comp[:, 0], comp[:, -1]])).tolist()) - {0}
    back = np.isin(comp, list(edge_ids))
    # Refine the edge with grabCut: sure background where flooded, probable subject elsewhere.
    gc = np.where(back, cv2.GC_BGD, cv2.GC_PR_FGD).astype(np.uint8)
    inner = cv2.erode((~back).astype(np.uint8), np.ones((7, 7), np.uint8)) > 0
    gc[inner] = cv2.GC_FGD
    try:
        cv2.grabCut(np.ascontiguousarray(img[:, :, :3]), gc, None, np.zeros((1, 65), np.float64), np.zeros((1, 65), np.float64), 2, cv2.GC_INIT_WITH_MASK)
        subject = (gc == cv2.GC_FGD) | (gc == cv2.GC_PR_FGD)
    except cv2.error:
        subject = ~back
    alpha = (subject * 255).astype(np.uint8)
    alpha = cv2.GaussianBlur(alpha, (3, 3), 0)
    out = img.copy()
    out[:, :, 3] = np.minimum(out[:, :, 3], alpha)
    cv2.imwrite(req["out"], out)
    return {"removed": round(float((alpha < 128).mean()), 4), "already": False}


def cmd_grid(req):
    img = load(req["image"])
    boxes = frames(img, req.get("grid"))
    y0, y1, x0, x1 = boxes[req.get("frame", 0)]
    cell = img[y0:y1, x0:x1]
    h, w = cell.shape[:2]
    scale = max(1.0, 900 / max(h, w))
    alpha = cell[:, :, 3:4].astype(np.float32) / 255
    base = (cell[:, :, :3].astype(np.float32) * alpha + 255 * (1 - alpha)).astype(np.uint8)
    base = cv2.resize(base, (round(w * scale), round(h * scale)), interpolation=cv2.INTER_CUBIC)
    bh, bw = base.shape[:2]
    for i in range(1, 10):
        x, y = round(bw * i / 10), round(bh * i / 10)
        cv2.line(base, (x, 0), (x, bh), (230, 160, 0), 1)
        cv2.line(base, (0, y), (bw, y), (230, 160, 0), 1)
        for text, org in ((f"{i / 10:.1f}", (x + 2, 14)), (f"{i / 10:.1f}", (2, y - 3))):
            cv2.putText(base, text, org, cv2.FONT_HERSHEY_SIMPLEX, 0.42, (255, 255, 255), 3, cv2.LINE_AA)
            cv2.putText(base, text, org, cv2.FONT_HERSHEY_SIMPLEX, 0.42, (200, 90, 0), 1, cv2.LINE_AA)
    cv2.imwrite(req["overlay"], base)
    return {"frames": len(boxes), "width": int(bw), "height": int(bh)}


def cmd_size(req):
    """A picture's size in pixels (the scene thumbnail's, to lay it over the frame the way a background is)."""
    h, w = load(req["image"]).shape[:2]
    return {"found": False, "size": [int(w), int(h)]}


LOCATE_WIDTH = 640  # the scene thumbnail's width while searching (px)
LOCATE_SCALES = [0.7 + 0.05 * i for i in range(14)]  # sizes tried, around the AI's box (0.7–1.35 of its width)


def cmd_locate(req):
    """Where a layer's picture is in the shot's SCENE THUMBNAIL (one whole picture of the shot drawn before its layers,
    28/11/2026): its frame (a sprite sheet: frame `frame`) matched against the thumbnail by its own outline (the alpha is
    the mask), at sizes around the AI's box and in a window around it, mirrored too. Returns the best box (0–1 of the
    thumbnail), its score (correlation, 0–1) and whether the mirrored picture matched better."""
    scene = load(req["scene"])
    h0, w0 = scene.shape[:2]
    s = LOCATE_WIDTH / w0
    scene = cv2.resize(scene, (LOCATE_WIDTH, max(1, round(h0 * s))), interpolation=cv2.INTER_AREA)
    sh, sw = scene.shape[:2]
    base = cv2.cvtColor(scene[:, :, :3], cv2.COLOR_BGR2GRAY)
    img = load(req["image"])
    boxes = frames(img, req.get("grid"))
    # frame "all" (2/12/2026): every frame of a sheet is tried — the thumbnail may draw the pose of any of them.
    wanted = range(len(boxes)) if req.get("frame") == "all" else [req.get("frame", 0)]
    cells = []
    for index in wanted:
        y0, y1, x0, x1 = boxes[index]
        cell = img[y0:y1, x0:x1]
        # trim (2/12/2026, "ghép đúng như ảnh mẫu"): the frame cut to what is drawn in it, so the box measured is the
        # drawing's own box (the builder lays its frames by that box), not the sheet cell's with its empty margin.
        if req.get("trim"):
            ys, xs = np.nonzero(cell[:, :, 3] > 8)  # the builder's own "drawn" threshold (sprites.ts DRAWN)
            if not len(xs):
                continue
            cell = cell[ys.min() : ys.max() + 1, xs.min() : xs.max() + 1]
        cells.append((index, cell))
    # edge: a picture may run past the thumbnail's edges (a hand coming in from below): the thumbnail is padded with its
    # own edge pixels by this share of its size, so a template that leaves the frame can still be matched.
    edge = float(req.get("edge", 0))
    ex, ey = round(edge * sw), round(edge * sh)
    if ex or ey:
        base = cv2.copyMakeBorder(base, ey, ey, ex, ex, cv2.BORDER_REPLICATE)
    ph, pw = base.shape[:2]
    l, t, bw, bh = req["box"]
    pad = req.get("pad", 0.15)
    scales = req.get("scales") or LOCATE_SCALES
    best = None
    for (index, cell), flipped in ((c, f) for c in cells for f in (False, True)):
        tpl_full = cv2.flip(cell, 1) if flipped else cell
        for k in scales:
            tw = max(8, round(bw * sw * k))
            th = max(8, round(tw * tpl_full.shape[0] / max(1, tpl_full.shape[1])))
            if tw >= pw or th >= ph:
                continue
            tpl = cv2.resize(tpl_full, (tw, th), interpolation=cv2.INTER_AREA)
            mask = (tpl[:, :, 3] > 127).astype(np.uint8) * 255
            if mask.sum() < 255 * 30:
                continue
            gray = cv2.cvtColor(tpl[:, :, :3], cv2.COLOR_BGR2GRAY)
            # The window: the AI's box grown by `pad` of the frame on each side, never smaller than the template.
            wx0 = max(0, round((l - pad) * sw) + ex)
            wy0 = max(0, round((t - pad) * sh) + ey)
            wx1 = min(pw, max(wx0 + tw + 1, round((l + bw + pad) * sw) + ex))
            wy1 = min(ph, max(wy0 + th + 1, round((t + bh + pad) * sh) + ey))
            window = base[wy0:wy1, wx0:wx1]
            if window.shape[0] < th or window.shape[1] < tw:
                continue
            res = cv2.matchTemplate(window, gray, cv2.TM_CCOEFF_NORMED, mask=mask)
            res = np.nan_to_num(res, nan=-1.0, posinf=-1.0, neginf=-1.0)
            _, score, _, (mx, my) = cv2.minMaxLoc(res)
            if best is None or score > best[0]:
                best = (float(score), flipped, (wx0 + mx - ex) / sw, (wy0 + my - ey) / sh, tw / sw, th / sh, index)
    if best is None:
        return {"found": False, "size": [int(w0), int(h0)]}
    score, flipped, bl, bt, bwid, bhei, index = best
    return {"found": True, "score": score, "flipped": flipped, "box": [bl, bt, bwid, bhei], "frame": int(index), "size": [int(w0), int(h0)]}


COMMANDS = {
    "locate": cmd_locate,
    "size": cmd_size,
    "regions": cmd_regions,
    "propose": cmd_propose,
    "erase": cmd_erase,
    "background": cmd_background,
    "grid": cmd_grid,
    "sam": cmd_sam,
    "fill": cmd_fill,
    "whole": cmd_whole,
}


def main():
    req = json.loads(sys.stdin.read())
    try:
        result = COMMANDS[req["cmd"]](req)
        sys.stdout.write(json.dumps({"ok": True, **result}))
    except Exception as err:  # the app shows the reason
        sys.stdout.write(json.dumps({"ok": False, "error": f"{type(err).__name__}: {err}"}))


if __name__ == "__main__":
    main()
