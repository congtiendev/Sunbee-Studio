"""Scenes 3-5 moving (14 shots on the first version's full plan: same narration, same voice files), then the whole film
of scenes 1-5 with one sound mix. python film35.py [sheet]"""
import os, sys, subprocess, time
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont
from multiprocessing import Pool

HERE = os.path.dirname(os.path.abspath(__file__)); os.chdir(HERE)
sys.path.insert(0, HERE)
import layers1 as L
import art35 as A

ROOT = os.path.abspath(os.environ.get('SUNBEE_ROOT') or os.path.join(HERE, '..', '..', '..'))
from frame import FW, FH, CX, CY, PORTRAIT
FPS, W, H = 30, FW, FH
DUR = 46.186
N = int(round(DUR * FPS))                        # 1386
N12 = 522                                        # scenes 1 and 2, already rendered
FONTS = os.path.join(os.environ.get('SUNBEE_DATA') or os.path.join(ROOT, 'data'), 'cache', 'cover-fonts')
HAND_FONT = os.path.join(FONTS, '7277873129915945509', 'Grandstander-Regular.ttf')
COINY = os.path.join(FONTS, '7314592902414340609', 'Montserrat-Black.ttf')
DATA = os.path.join(ROOT, 'data')
TAKES = os.path.join(DATA, 'files', '64f79350-3125-4e07-9d22-33542477b078')


def ease(u):
    u = min(max(u, 0.0), 1.0)
    return u * u * (3 - 2 * u)


def span(t, a, b):
    return ease((t - a) / (b - a))


def pop(t, at, dur=0.2):
    """a calm entrance: 0 before, 0.8 -> 1 after"""
    if t < at:
        return 0.0
    return 0.8 + 0.2 * (1 - (1 - min((t - at) / dur, 1.0)) ** 3)


# ---------------------------------------------------------------- the voice (film time of this block)
VOICE = [(0.120, '680f2a0d-7395-42a3-b4df-e27d055e21b5', 0, 11.237), (11.730, '680f2a0d-7395-42a3-b4df-e27d055e21b5', 11.237, 2.979),
         (15.329, '0396095d-2379-40a1-960a-96a4a8c23d14', 0, 5.818), (21.419, '0396095d-2379-40a1-960a-96a4a8c23d14', 5.818, 2.036),
         (23.704, '0396095d-2379-40a1-960a-96a4a8c23d14', 7.854, 2.527), (26.480, '0396095d-2379-40a1-960a-96a4a8c23d14', 10.381, 2.213),
         (29.080, '0396095d-2379-40a1-960a-96a4a8c23d14', 12.594, 1.690), (32.890, '1232072a-b9e2-485c-a4d1-759e6f63d63c', 0, 12.796)]


def levels():
    pcm = {}
    for _, f, _, _ in VOICE:
        if f not in pcm:
            raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', os.path.join(TAKES, f), '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'],
                                 capture_output=True, check=True).stdout
            pcm[f] = np.frombuffer(raw, np.float32)
    ref = {f: np.percentile([np.sqrt(np.mean(a[i:i + 533] ** 2)) for i in range(0, len(a) - 533, 533)], 92) for f, a in pcm.items()}
    out = np.zeros(N)
    for i in range(N):
        t = (i + 0.5) / FPS
        for at, f, src, dur in VOICE:
            if at <= t < at + dur:
                c = int((src + t - at) * 16000)
                seg = pcm[f][max(0, c - 533):c + 533]
                if len(seg):
                    out[i] = min(1.0, float(np.sqrt(np.mean(seg ** 2))) / ref[f])
    return out


# ---------------------------------------------------------------- acting
def arm(E, W_, ax, hand):
    return [list(E), list(W_), list(ax), hand]


REST = arm((0.130, -0.592), (0.118, -0.468), (-0.12, 1.0), 'hang')
KNEE = arm((0.138, -0.552), (0.088, -0.436), (-0.25, 1.0), 'hang')
WAVE = arm((0.205, -0.648), (0.238, -0.778), (0.12, -1.0), 'wave')
WAVE_IN = arm((0.205, -0.648), (0.205, -0.786), (-0.22, -1.0), 'wave')
SHOW = arm((0.165, -0.575), (0.228, -0.620), (0.82, -0.42), 'palm_up')
POINT_DOWN = arm((0.152, -0.575), (0.150, -0.492), (0.22, 1.0), 'point')
TEMPLE = arm((0.180, -0.700), (0.104, -0.812), (-0.62, -0.72), 'point')
LIPS = arm((0.142, -0.626), (0.020, -0.712), (-0.16, -1.0), 'point')
WAG = arm((0.170, -0.588), (0.150, -0.690), (0.00, -1.0), 'point')
FLAT = arm((0.150, -0.570), (0.100, -0.600), (-0.55, -0.80), 'flat')
OPEN = arm((0.190, -0.600), (0.190, -0.650), (0.25, -1.0), 'open')
CLAP = arm((0.142, -0.566), (0.020, -0.606), (-0.30, -0.95), 'flat')
HIP = arm((0.178, -0.600), (0.108, -0.512), (-0.45, 0.9), 'fist')

NUM = dict(tilt=0.0, nod=0.0, slump=0.0, lean=0.0, hx=0.0, hy=0.0, lx=0.0, ly=0.0, br=0.0, bl=0.0)


def K(r=REST, l=REST, **kw):
    return dict(NUM, r=r, l=l, **kw)


def SK(r=KNEE, l=KNEE, **kw):
    return dict(NUM, r=r, l=l, **kw)


def mix(keys, t):
    i = max([j for j, (k, _) in enumerate(keys) if k <= t] or [0])
    (k0, a), (k1, b) = keys[i], keys[min(i + 1, len(keys) - 1)]
    u = ease((t - k0) / max(1e-6, k1 - k0))
    p = {n: a[n] + (b[n] - a[n]) * u for n in NUM}
    for n in ('r', 'l'):
        p[n] = [[x + (y - x) * u for x, y in zip(a[n][i_], b[n][i_])] for i_ in range(3)] + [b[n][3] if u > 0.4 else a[n][3]]
    return p


# the framings: a canvas round the figure (stage px), where the feet are, the height, the working scale
SIT = dict(costume='hoodie_sit', s=1.25, h=1150, box=(540, 60, 1380, 1080), feet=(960, 1208))
SIT_LEFT = dict(SIT, box=(100, 60, 940, 1080), feet=(520, 1208))
CLOSE = dict(costume='hoodie', s=2.0, h=2300, box=(360, 0, 1560, 1080), feet=(960, 2390))
STAND = dict(costume='hoodie_roll', s=1.25, h=1080, box=(560, 20, 1360, 1080), feet=(960, 1060))
BACK = dict(costume='hoodie', s=1.25, h=1400, box=(1180, 420, 1920, 1080), feet=(1620, 1990), back=True)

# every shot with the host: (from, to, framing, keys in seconds into the shot, base face)
ACTS = {
    'hello': (0.0, 4.048, SIT, [(0.0, SK()), (0.10, SK()), (0.42, SK(r=WAVE, tilt=-4, br=-0.006, bl=-0.006)),
                               (0.62, SK(r=WAVE_IN, tilt=-4)), (0.82, SK(r=WAVE, tilt=-3)), (1.02, SK(r=WAVE_IN, tilt=-3)),
                               (1.30, SK(tilt=2)), (1.90, SK(tilt=-2)), (2.45, SK(r=SHOW, l=SHOW, tilt=3, br=-0.008, bl=-0.008, lean=0.006)),
                               (3.30, SK(r=SHOW, l=SHOW, tilt=2, lean=0.004)), (4.0, SK(tilt=0))], 'smile'),
    'cards': (9.330, 11.730, SIT_LEFT, [(0.0, SK(tilt=-3, lx=0.6)), (0.45, SK(l=WAG, tilt=4, lx=1.0, br=-0.008)),
                                        (0.90, SK(l=SHOW, tilt=2, lx=1.0)), (1.30, SK(l=SHOW, r=SHOW, tilt=-4, br=-0.010, bl=-0.010)),
                                        (2.0, SK(tilt=0, lx=0.0)), (2.4, SK())], 'flat'),
    'wink': (13.35, 15.209, CLOSE, [(0.0, K(tilt=0)), (0.25, K(tilt=0)), (0.55, K(l=LIPS, tilt=7, hy=0.006, br=-0.006)),
                                    (1.86, K(l=LIPS, tilt=10, hy=0.006, br=-0.006))], 'flat'),
    'temple': (15.209, 18.0, CLOSE, [(0.0, K(ly=-0.8, tilt=-2)), (0.30, K(r=TEMPLE, tilt=-7, lx=-0.5, ly=-0.9, br=-0.008)),
                                     (1.15, K(r=TEMPLE, tilt=-8, br=-0.006)), (1.80, K(r=SHOW, tilt=2, br=-0.004)),
                                     (2.8, K(r=SHOW, tilt=4))], 'flat'),
    'point': (23.704, 26.480, SIT, [(0.0, SK(tilt=-2)), (0.45, SK(r=SHOW, tilt=5, br=-0.008, bl=-0.008)),
                                    (1.35, SK(r=SHOW, tilt=3)), (1.75, SK(r=POINT_DOWN, l=KNEE, tilt=-6, hy=0.006, ly=0.9, lean=-0.012)),
                                    (2.78, SK(r=POINT_DOWN, tilt=-7, hy=0.008, ly=1.0, lean=-0.014))], 'smile'),
    'wrong': (26.480, 29.080, CLOSE, [(0.0, K(tilt=3)), (0.35, K(r=SHOW, l=SHOW, tilt=8, slump=-0.010, hy=0.010, br=-0.012, bl=-0.004)),
                                      (1.30, K(r=SHOW, l=SHOW, tilt=6, slump=-0.006, hy=0.006, br=-0.008)),
                                      (1.80, K(l=WAG, tilt=-4, br=-0.004)), (2.6, K(l=WAG, tilt=-5))], 'flat'),
    'deadpan': (31.550, 32.770, CLOSE, [(0.0, K(hx=0.0)), (0.25, K(hx=-0.012, tilt=-4)), (0.55, K(hx=0.012, tilt=4)),
                                        (0.85, K(hx=-0.010, tilt=-3)), (1.15, K(hx=0.0, br=0.004, bl=0.004)),
                                        (1.55, K(br=0.004, bl=0.004))], 'flat'),
    'serious': (32.770, 34.636, SIT, [(0.0, SK()), (0.35, SK(slump=-0.008, br=0.003, bl=0.003)), (1.0, SK(slump=-0.008, tilt=1)),
                                      (1.87, SK(slump=-0.006))], 'flat'),
    'speak': (34.636, 39.709, CLOSE, [(0.0, K(br=0.002, bl=0.002)), (0.9, K(tilt=-3)), (1.6, K(r=FLAT, tilt=2, br=-0.005, bl=-0.005)),
                                      (2.5, K(r=FLAT, tilt=3, hy=0.004)), (3.1, K(tilt=-2, lx=0.0)),
                                      (3.7, K(l=SHOW, tilt=4, br=-0.004)), (4.5, K(l=SHOW, tilt=2)), (5.07, K(tilt=0))], 'flat'),
    'nojudge': (39.709, 42.55, SIT, [(0.0, SK()), (0.25, SK(r=WAG, tilt=-4, br=0.003)), (0.50, SK(r=WAG, tilt=4)),
                                     (0.95, SK(r=WAG, l=WAG, tilt=-4)), (1.25, SK(r=WAG, l=WAG, tilt=4)),
                                     (1.75, SK(r=FLAT, l=FLAT, tilt=0, slump=0.006)), (2.30, SK(r=FLAT, l=FLAT, tilt=-3)),
                                     (2.84, SK(r=OPEN, l=OPEN, tilt=0, br=-0.008, bl=-0.008))], 'flat'),
    'clap': (42.55, 44.55, SIT, [(0.0, SK(r=OPEN, l=OPEN, br=-0.008, bl=-0.008)), (0.26, SK(r=OPEN, l=OPEN, br=-0.010, bl=-0.010)),
                                 (0.34, SK(r=CLAP, l=CLAP, slump=0.008, br=-0.012, bl=-0.012)),
                                 (0.95, SK(r=CLAP, l=CLAP, tilt=4, br=-0.010, bl=-0.010)),
                                 (1.45, SK(r=OPEN, l=OPEN, tilt=-3, slump=-0.010, br=-0.010, bl=-0.010)),
                                 (2.0, SK(r=OPEN, l=OPEN, slump=-0.018, br=-0.010, bl=-0.010))], 'smile'),
    'go': (44.55, DUR, STAND, [(0.0, K(slump=0.022, hy=0.006, br=-0.006, bl=-0.006)), (0.22, K(r=HIP, l=HIP, slump=-0.012, br=-0.010, bl=-0.010)),
                               (0.45, K(r=HIP, l=HIP, tilt=4)), (1.0, K(r=HIP, l=HIP, tilt=-4, hy=0.006)), (1.64, K(r=HIP, l=HIP, tilt=2))],
           'smile'),
}
MUTE_FACE = {'wink': (13.35 + 0.55, 13.35 + 1.86)}


def q(v, step=0.004):
    return round(round(v / step) * step, 4)


def spec(name, f, lv):
    """the drawing for frame f (drawn on twos) of a shot with the host"""
    t0, t1, fr, keys, face = ACTS[name]
    f2 = f - f % 2
    t = f2 / FPS
    u = max(0.0, t - t0)
    p = mix(keys, u)
    level = float(max(lv[min(f2, N - 1)], lv[min(f2 + 1, N - 1)]))
    breath = round(np.sin(2 * np.pi * t / 2.3))              # three breathing levels
    p['slump'] += 0.0035 * breath
    p['hy'] += 0.008 * q(level, 0.33)                        # the head dips on the loud syllables
    p['tilt'] += 1.6 * q(level, 0.5) * (1 if int(t * 2.1) % 2 else -1)
    eye = 'open'
    if (u + 1.4) % 2.9 < 0.13:
        eye = 'shut'
    mouth = face
    if level >= 0.16:
        mouth = 'm1' if level < 0.45 else ('mo' if (f2 // 4) % 3 == 1 else 'm2')
    if name == 'wink' and 13.35 + 0.95 <= t < 13.35 + 1.55:
        eye = 'wink'
    if name == 'wink' and t >= 13.35 + 0.45:
        mouth = 'flat'                                       # the finger is over the lips
    if name == 'temple' and 0.35 <= u < 1.15:                # tapping the temple
        p['r'][1][0] += 0.008 * (1 if int(u * 7) % 2 else 0)
    if name == 'deadpan':
        eye, mouth = ('half', 'flat')
    if name == 'go':
        mouth = 'smile' if level < 0.16 else mouth
    x0, y0, x1, y1 = fr['box']
    out = dict(costume=fr['costume'], s=fr['s'], h=fr['h'], cw=x1 - x0, ch=y1 - y0, fx=fr['feet'][0] - x0, fy=fr['feet'][1] - y0,
               eye=eye, mouth=mouth)
    if fr.get('back'):
        out['back'] = True
    for n in NUM:
        out[n] = round(q(p[n], 0.5), 1) if n == 'tilt' else q(p[n])
    for n in ('r', 'l'):
        out[n] = [[q(x) for x in p[n][0]], [q(x) for x in p[n][1]], [q(x, 0.05) for x in p[n][2]], p[n][3]]
    return out


def back_spec(f):
    """the host's shoulder and head from behind, watching the laptop: a slow nod and the mouse arm"""
    t = (f - f % 2) / FPS
    x0, y0, x1, y1 = BACK['box']
    return dict(costume='hoodie', s=1.25, h=BACK['h'], cw=x1 - x0, ch=y1 - y0, fx=BACK['feet'][0] - x0, fy=BACK['feet'][1] - y0,
                eye='open', mouth='flat', back=True, tilt=q(5 * np.sin(2 * np.pi * t / 2.4), 1.0),
                nod=0.0, slump=q(0.006 * np.sin(2 * np.pi * t / 1.7)), lean=q(0.006 * np.sin(2 * np.pi * t / 2.4)), hx=0.0, hy=0.0,
                lx=0.0, ly=0.0, br=0.0, bl=0.0, r=REST, l=REST)


SHOTS = [('hello', 0.0, 4.048), ('server', 4.048, 6.95), ('globe', 6.95, 9.330), ('cards', 9.330, 11.730), ('detail', 11.730, 13.35),
         ('wink', 13.35, 15.209), ('temple', 15.209, 18.0), ('laptop', 18.0, 21.419), ('micro', 21.419, 23.704),
         ('point', 23.704, 26.480), ('wrong', 26.480, 29.080), ('envelope', 29.080, 31.550), ('deadpan', 31.550, 32.770),
         ('serious', 32.770, 34.636), ('speak', 34.636, 39.709), ('nojudge', 39.709, 42.55), ('clap', 42.55, 44.55), ('go', 44.55, DUR)]


def shot_of(f):
    t = f / FPS
    for name, a, b in SHOTS:
        if a <= t < b:
            return name, a, b
    return SHOTS[-1]


def plan_specs(lv):
    out = {}
    for f in range(N):
        name = shot_of(f)[0]
        if name in ACTS:
            out[f] = spec(name, f, lv)
        elif name == 'laptop':
            out[f] = back_spec(f)
    return out


# ---------------------------------------------------------------- drawing helpers
def rgba(path):
    return cv2.imread(path, cv2.IMREAD_UNCHANGED).astype(np.float32)


_cache = {}


def layer(name):
    if name not in _cache:
        _cache[name] = rgba(L.path(name))
    return _cache[name]


def blit(img, lay, M):
    """premultiplied layer onto img through the 2x3 matrix M (layer px -> img px)"""
    M = np.float32(M)
    h, w = lay.shape[:2]
    pts = np.float32([[0, 0], [w, 0], [0, h], [w, h]]) @ M[:, :2].T + M[:, 2]
    x0, y0 = np.floor(pts.min(0)).astype(int); x1, y1 = np.ceil(pts.max(0)).astype(int)
    x0, y0 = max(x0, 0), max(y0, 0); x1, y1 = min(x1, img.shape[1]), min(y1, img.shape[0])
    if x1 <= x0 or y1 <= y0:
        return img
    M2 = M.copy(); M2[:, 2] -= (x0, y0)
    out = cv2.warpAffine(lay, M2, (int(x1 - x0), int(y1 - y0)), flags=cv2.INTER_LINEAR)
    img[y0:y1, x0:x1] = out[..., :3] + img[y0:y1, x0:x1] * (1 - out[..., 3:4] / 255.0)
    return img


def place(img, name, dx=0.0, dy=0.0, k=1.0, deg=0.0, about=(CX, CY), S=1.25):
    """a full-stage layer: scaled and turned about a stage point, then shifted (stage px)"""
    m = cv2.getRotationMatrix2D((about[0] * S, about[1] * S), -deg, k)
    m[0, 2] += dx * S; m[1, 2] += dy * S
    return blit(img, layer(name), m)


def host(img, p, fr, S, dy=0.0, soft=0.0):
    lay = rgba(A.pose_path(p))
    if soft:
        lay = cv2.GaussianBlur(lay, (0, 0), soft)
    k = S / p['s']
    return blit(img, lay, [[k, 0, fr['box'][0] * S], [0, k, (fr['box'][1] + dy) * S]])


def room_backgrounds():
    """scene 2's room (its three fan positions), at the two working scales the host shots use"""
    out = {}
    empties = [cv2.imread(f'parts/empty{s}.png', cv2.IMREAD_COLOR) for s in (0, 40, 80)]
    yy, xx = np.mgrid[0:2160, 0:3840]
    disk = cv2.GaussianBlur((((xx - 848) ** 2 + (yy - 1224) ** 2) < 302 ** 2).astype(np.float32), (0, 0), 1.0)[..., None]
    for i, e in enumerate(empties):
        e = (empties[0] * (1 - disk) + e * disk).astype(np.uint8)
        out['medium', i] = cv2.GaussianBlur(cv2.resize(e, (2400, 1350), interpolation=cv2.INTER_AREA), (0, 0), 1.3)
        out['close', i] = cv2.GaussianBlur(e, (0, 0), 9.0)
    return out


F_BIG = lambda px: ImageFont.truetype(COINY, int(px))
F_TXT = lambda px: ImageFont.truetype(HAND_FONT, int(px))


def stamp_on(img, im, cx, cy, k=1.0, deg=0.0):
    """a PIL RGBA picture, centred at (cx, cy) working px, scaled and turned"""
    a = np.array(im).astype(np.float32)
    lay = np.dstack([a[..., 2::-1] * a[..., 3:4] / 255.0, a[..., 3]]).astype(np.float32)
    m = cv2.getRotationMatrix2D((im.width / 2, im.height / 2), deg, k)
    m[0, 2] += cx - im.width / 2; m[1, 2] += cy - im.height / 2
    return blit(img, lay, m)


def words(text, font, fill, edge, edge_w, gap=1.15):
    lines = text.split('\n')
    d = ImageDraw.Draw(Image.new('RGBA', (8, 8)))
    wd = max(d.textlength(t, font=font) for t in lines) + edge_w * 4
    lh = font.size * gap
    im = Image.new('RGBA', (int(wd), int(lh * len(lines) + font.size * 0.6 + edge_w * 2)), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    for i, t in enumerate(lines):
        d.text((wd / 2, edge_w + font.size + i * lh), t, font=font, anchor='ms', fill=fill, stroke_width=edge_w, stroke_fill=edge)
    return im


def card(text, font, w, h, fill='#fbf1d8', edge='#a8402c', ink='#a8402c', radius=34):
    im = Image.new('RGBA', (w + 24, h + 24), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([18, 20, w + 18, h + 20], radius=radius, fill=(60, 30, 20, 90))
    d.rounded_rectangle([6, 6, w + 6, h + 6], radius=radius, fill=fill, outline=edge, width=10)
    d.text((w / 2 + 6, h / 2 + 6), text, font=font, anchor='mm', fill=ink)
    return im


def bubble(text, w=200):
    im = Image.new('RGBA', (w, int(w * 0.82)), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.polygon([(w * 0.26, w * 0.56), (w * 0.20, w * 0.80), (w * 0.48, w * 0.58)], fill='white', outline='#3a2620')
    d.rounded_rectangle([4, 4, w - 4, w * 0.62], radius=w * 0.22, fill='white', outline='#3a2620', width=8)
    d.polygon([(w * 0.29, w * 0.57), (w * 0.24, w * 0.74), (w * 0.44, w * 0.57)], fill='white')
    d.text((w / 2, w * 0.33), text, font=F_BIG(w * 0.26), anchor='mm', fill='#3a2620')
    return im


# ---------------------------------------------------------------- the shots
class Film:
    def __init__(self, specs):
        self.p = specs
        self.room = room_backgrounds()
        self.dark = cv2.imread(L.path('bg_dark'), cv2.IMREAD_COLOR).astype(np.float32)
        self.desk = cv2.imread(L.path('bg_desk'), cv2.IMREAD_COLOR).astype(np.float32)
        self.desk_far = cv2.GaussianBlur(self.desk, (0, 0), 3.0)

    def back(self, f, kind):
        return self.room[kind, (f // 2) % 3].astype(np.float32)

    # ---- shots with the host
    def hello(self, f, t, u):
        img = self.back(f, 'medium')
        host(img, self.p[f], SIT, 1.25)
        if t >= 2.608:                                   # the title of the experiment, on its words
            im = words('THÍ NGHIỆM\nTƯỞNG TƯỢNG', F_BIG(74 * 1.25), '#a8402c', '#fff6dc', 11)
            stamp_on(img, im, 1500 * 1.25, 470 * 1.25, pop(t, 2.608, 0.25), 4)
        return img, 1.0 + 0.05 * ease(u / 4.0), (1000, 560), 1.25

    def cards(self, f, t, u):
        img = self.back(f, 'medium')
        host(img, self.p[f], SIT_LEFT, 1.25)
        for text, at, cx, cy, size, deg in (('AI', 9.878, 1010, 250, 96, 4), ('VỚI AI', 10.128, 1240, 470, 92, -3),
                                            ('BAO NHIÊU LẦN', 10.378, 1420, 700, 74, 3)):
            k = pop(t, at)
            if k:
                wd = int((150 + len(text) * size * 0.6) * 1.25)
                stamp_on(img, card(text, F_BIG(size * 1.25), wd, int(170 * 1.25)), cx * 1.25, cy * 1.25, k, deg)
        return img, 1.0 + 0.05 * ease(u / 2.4), (1000, 520), 1.25

    def close_shot(self, f, u, dur, push=0.10):
        img = self.back(f, 'close')
        host(img, self.p[f], CLOSE, 2.0)
        return img, 1.0 + push * ease(u / dur), (960, 470), 2.0

    def wink(self, f, t, u):
        img, z, c, S = self.close_shot(f, u, 1.86, 0.14)
        if 13.35 + 0.95 <= t < 13.35 + 1.55:
            a = (t - 14.30) / 0.6
            x, y, r = 1215 * S, 300 * S, (26 + 18 * a) * S
            for dx, dy in ((r, 0), (0, r)):
                cv2.line(img, (int(x - dx), int(y - dy)), (int(x + dx), int(y + dy)), (60, 180, 255), int(9 * S), cv2.LINE_AA)
        return img, z, c, S

    def temple(self, f, t, u):
        img, z, c, S = self.close_shot(f, u, 2.8)
        k = pop(t, 15.6)
        if k and t < 17.0:                               # an idea of one's own
            cx, cy = 560 * S, 250 * S
            cv2.circle(img, (int(cx), int(cy)), int(62 * S * k), (80, 214, 255), -1, cv2.LINE_AA)
            cv2.circle(img, (int(cx), int(cy)), int(62 * S * k), (36, 30, 40), int(7 * S), cv2.LINE_AA)
            cv2.rectangle(img, (int(cx - 24 * S), int(cy + 52 * S)), (int(cx + 24 * S), int(cy + 88 * S)), (170, 160, 150), -1)
            for i in range(7):
                a = np.pi * (1 + i / 6)
                cv2.line(img, (int(cx + 84 * S * np.cos(a)), int(cy + 84 * S * np.sin(a))),
                         (int(cx + 112 * S * np.cos(a)), int(cy + 112 * S * np.sin(a))), (36, 30, 40), int(7 * S), cv2.LINE_AA)
        return img, z, c, S

    def point(self, f, t, u):
        img = self.back(f, 'medium')
        host(img, self.p[f], SIT, 1.25)
        k = pop(t, 25.45)
        if k:
            bob = 8 * np.sin(2 * np.pi * (t - 25.45) * 1.6)
            stamp_on(img, bubble('…', 260), 540 * 1.25, (800 + bob) * 1.25, k)
            stamp_on(img, bubble('?!', 200), 1360 * 1.25, (860 - bob) * 1.25, pop(t, 25.75))
        return img, 1.0 + 0.06 * ease(u / 2.8), (960, 620), 1.25

    def wrong(self, f, t, u):
        img, z, c, S = self.close_shot(f, u, 2.6)
        k = pop(t, 26.50)
        if k:
            stamp_on(img, bubble('SAI!', 440), 1380 * S * 0.98, 300 * S, k, -5)
        return img, z, c, S

    def deadpan(self, f, t, u):
        return self.close_shot(f, u, 1.55, 0.16)

    def serious(self, f, t, u):
        img = self.back(f, 'medium')
        host(img, self.p[f], SIT, 1.25)
        k = pop(t, 33.02, 0.25)
        if k:
            stamp_on(img, words('LƯU Ý', F_BIG(150 * 1.25), '#ffd23f', '#6b3a1c', 14), 470 * 1.25, 330 * 1.25, k, 3)
        return img, 1.0 + 0.07 * ease(u / 1.9), (940, 520), 1.25

    def speak(self, f, t, u):
        return self.close_shot(f, u, 5.07, 0.14)

    def nojudge(self, f, t, u):
        img = self.back(f, 'medium')
        host(img, self.p[f], SIT, 1.25)
        for text, at, x, y in (('Không soi', 39.75, 430, 280), ('Không phán xét', 40.60, 1480, 380), ('Không làm trò', 41.55, 420, 650)):
            k = pop(t, at)
            if k:
                wd = int((120 + len(text) * 34) * 1.25)
                stamp_on(img, card(text, F_TXT(56 * 1.25), wd, int(120 * 1.25)), x * 1.25, y * 1.25, k, -3 if x < 900 else 3)
        return img, 1.0 + 0.05 * ease(u / 2.8), (960, 520), 1.25

    def clap(self, f, t, u):
        img = self.back(f, 'medium')
        host(img, self.p[f], SIT, 1.25)
        since = t - 42.884
        if 0 <= since < 0.35:                            # the clap's sound lines
            x, y = 960 * 1.25, 520 * 1.25
            for a in (-2.6, -2.0, -1.1, -0.5, 0.45, 2.7):
                r0, r1 = (120 + 160 * since) * 1.25, (175 + 160 * since) * 1.25
                cv2.line(img, (int(x + r0 * np.cos(a)), int(y + r0 * np.sin(a))), (int(x + r1 * np.cos(a)), int(y + r1 * np.sin(a))),
                         (36, 30, 40), int(9 * 1.25), cv2.LINE_AA)
        shake = 6 * np.sin(since * 60) if 0 <= since < 0.2 else 0
        return img, 1.02 + 0.05 * ease(u / 2.0), (960 + shake, 540), 1.25

    def go(self, f, t, u):
        img = self.back(f, 'medium')
        hop = -26 * np.sin(np.pi * min(max((u - 0.05) / 0.35, 0.0), 1.0))
        host(img, self.p[f], STAND, 1.25, dy=hop)
        k = pop(t, 44.90)
        if k:
            stamp_on(img, words('VÀO VIỆC!', F_BIG(110 * 1.25), '#ffd23f', '#6b3a1c', 13), 1500 * 1.25, 360 * 1.25, k, 6)
        return img, 1.0 + 0.09 * ease(u / 1.6), (960, 470), 1.25

    # ---- illustrations
    def waves(self, img, t, x, y, r0, step, count, spread, strength):
        over_ = img.copy()
        for i in range(count):
            r = r0 + ((t * 240 + i * step) % (step * count))
            a = max(0.0, 1 - (r - r0) / (step * count))
            over_[:] = img
            cv2.ellipse(over_, (int(x * 1.25), int(y * 1.25)), (int(r * 1.25), int(r * 1.25)), 0, -spread, spread, (70, 72, 240),
                        int(13 * 1.25), cv2.LINE_AA)
            cv2.addWeighted(over_, a * strength, img, 1 - a * strength, 0, dst=img)
        return img

    def server(self, f, t, u):
        img = self.dark.copy()
        rise = 40 * (1 - span(u, 0.0, 0.4))
        place(img, 'server', dy=rise)
        place(img, 'globe', dy=10 * np.sin(2 * np.pi * t / 2.6), deg=3 * np.sin(2 * np.pi * t / 5), about=(1400, 540))
        if t >= 4.778:                                    # it wakes: the lights run, the waves go out
            for row in range(6):
                for i, x in enumerate((290, 334, 378)):
                    if (int(t * 9) + row * 2 + i) % 4 < 2:
                        c = (int(x * 1.25), int((405 + row * 90 + rise) * 1.25))
                        cv2.circle(img, c, int(13 * 1.25), (60, 70, 255), -1, cv2.LINE_AA)
                        cv2.circle(img, c, int(5 * 1.25), (190, 200, 255), -1, cv2.LINE_AA)
            self.waves(img, t - 4.778, 640, 540, 60, 130, 5, 30, 0.95)
        return img, 1.0 + 0.10 * ease(u / 2.9), (1000, 540), 1.25

    def globe(self, f, t, u):
        img = self.dark.copy()
        place(img, 'globe_big', deg=7 * np.sin(2 * np.pi * t / 6), about=(960, 560))
        self.waves(img, t, 960, 560, 470, 110, 3, 180, 0.8)
        spots = [(700, 380), (1190, 330), (860, 640), (1220, 640), (1010, 450), (660, 660), (1050, 800), (880, 250)]
        for i, (x, y) in enumerate(spots):
            at = 7.05 + i * 0.22
            if t >= at:
                k = 0.62 * min(1.0, 0.6 + (t - at) * 2.5)
                lift = 24 * max(0.0, 1 - (t - at) / 0.25)
                place(img, 'lock_open', dx=x - 960, dy=y - 560 - lift, k=k, about=(960, 560), deg=6 * np.sin(t * 5 + i))
        return img, 1.04 + 0.11 * ease(u / 2.4), (960, 540), 1.25

    def detail(self, f, t, u):
        img = self.back(f, 'medium')
        img = cv2.GaussianBlur(img, (0, 0), 8)
        k = pop(t, 11.75, 0.25)
        S = 1.25
        if k:
            stamp_on(img, card('Chi tiết', F_BIG(190 * S), int(1000 * S), int(520 * S), ink='#3a2620', radius=56), 960 * S, 540 * S, k, -2)
        come = span(t, 12.86, 13.05)
        if t >= 12.86:                                   # the black tape slaps over the word
            tape = Image.new('RGBA', (int(1120 * S), int(190 * S)), (24, 22, 26, 255))
            d = ImageDraw.Draw(tape)
            for x in range(0, tape.width, int(34 * S)):
                d.polygon([(x, 0), (x + 17 * S, 9 * S), (x + 34 * S, 0)], fill=(0, 0, 0, 0))
                d.polygon([(x, tape.height), (x + 17 * S, tape.height - 9 * S), (x + 34 * S, tape.height)], fill=(0, 0, 0, 0))
            d.line([(30, 40 * S), (tape.width - 30, 34 * S)], fill=(80, 78, 88, 255), width=int(10 * S))
            stamp_on(img, tape, (960 - 500 * (1 - come)) * S, (545 - 260 * (1 - come)) * S, 1.25 - 0.25 * come, -14)
        shake = 9 * np.sin((t - 13.05) * 70) * max(0.0, 1 - (t - 13.05) / 0.22) if t >= 13.05 else 0.0
        return img, 1.0 + 0.08 * ease(u / 1.6), (960 + shake, 540), S

    def laptop(self, f, t, u):
        S = 1.25
        img = self.desk_far.copy()
        place(img, 'laptop')
        scr = Image.new('RGBA', (int(900 * S), int(522 * S)), (219, 234, 242, 255))
        d = ImageDraw.Draw(scr)
        box = lambda x, y, w, h, fill: d.rounded_rectangle([x * S, y * S, (x + w) * S, (y + h) * S], radius=16 * S, fill=fill,
                                                           outline='#3a4252', width=int(4 * S))

        def comment(x, y, text, colour):
            w = 90 + len(text) * 19
            box(x, y, w, 76, '#ffffff')
            d.ellipse([(x + 12) * S, (y + 17) * S, (x + 54) * S, (y + 59) * S], fill=colour, outline='#3a4252', width=int(3 * S))
            d.text(((x + 68) * S, (y + 38) * S), text, font=F_TXT(34 * S), anchor='lm', fill='#2b2b34')
        fx, fy = 690, 350                                # the folder
        d.polygon([(fx * S, (fy + 18) * S), ((fx + 60) * S, (fy + 18) * S), ((fx + 80) * S, (fy + 40) * S), ((fx + 170) * S, (fy + 40) * S),
                   ((fx + 170) * S, (fy + 130) * S), (fx * S, (fy + 130) * S)], fill='#f2c14e', outline='#3a4252')
        d.text(((fx + 85) * S, (fy + 156) * S), 'Hệ quả', font=F_BIG(34 * S), anchor='mm', fill='#2b2b34')
        for x, y, text, colour in ((300, 30, 'Sai bét rồi!', '#e2736a'), (560, 150, 'Ơ hay??', '#7aa6d8'), (40, 420, 'Đúng quá còn gì', '#8fbf7a'),
                                   (610, 40, 'Cãi tiếp đi', '#c89bd6')):
            comment(x + 6 * np.sin(t * 3 + x), y + 6 * np.cos(t * 4 + y), text, colour)
        cursor = (520.0, 300.0)
        for i, (x, y, text, colour, at) in enumerate(((40, 60, 'Tôi phản đối!', '#e3b04b', 18.25), (60, 190, 'Bạn nhầm rồi', '#7aa6d8', 19.35),
                                                      (90, 310, 'Nói thế mà nghe được', '#e2736a', 20.40))):
            go_ = span(t, at + 0.25, at + 0.90)
            if go_ >= 1:
                continue
            cx = x + (fx + 30 - x) * go_
            cy = y + (fy + 40 - y) * go_
            if go_ > 0.75:
                w = 90 + len(text) * 19
                part = Image.new('RGBA', scr.size, (0, 0, 0, 0))
                keep, d = d, ImageDraw.Draw(part)
                comment(cx, cy, text, colour)
                d = keep
                k = max(0.05, 1 - (go_ - 0.75) * 4)
                piece = part.crop((int(cx * S), int(cy * S), int((cx + w) * S) + 6, int((cy + 76) * S) + 6))
                piece = piece.resize((max(1, int(piece.width * k)), max(1, int(piece.height * k))))
                scr.alpha_composite(piece, (int(cx * S), int(cy * S)))
            else:
                comment(cx, cy, text, colour)
            if at <= t < at + 1.0:
                start = span(t, at, at + 0.22)
                cursor = (520 + (cx + 110 - 520) * start, 300 + (cy + 40 - 300) * start)
        x, y = cursor[0] * S, cursor[1] * S
        d.polygon([(x, y), (x, y + 62 * S), (x + 16 * S, y + 46 * S), (x + 30 * S, y + 74 * S), (x + 44 * S, y + 66 * S),
                   (x + 30 * S, y + 40 * S), (x + 52 * S, y + 40 * S)], fill='#ffffff', outline='#201a1e', width=int(5 * S))
        stamp_on(img, scr, 930 * S, 389 * S)
        host(img, self.p[f], BACK, S, soft=2.0)          # over the shoulder, a little out of focus
        return img, 1.0 + 0.13 * ease(u / 3.4), (900, 430), S

    def micro(self, f, t, u):
        img = self.desk.copy()
        push = span(t, 22.20, 23.10)
        hx = -700 + 720 * span(t, 21.55, 22.20) + 560 * push
        off = 560 * push
        place(img, 'coat', dx=off * 1.05, dy=6 * np.sin(t * 34) * push * (1 - push) * 4, deg=7 * push, about=(1430, 650))
        place(img, 'scope', dx=off * 0.95, deg=13 * np.sin(np.pi * push) + 3 * np.sin(t * 30) * push * (1 - push) * 4, about=(1000, 850))
        place(img, 'hand_grey', dx=hx, dy=40 + 8 * np.sin(2 * np.pi * t / 1.3))
        return img, 1.05 + 0.06 * ease(u / 2.3), (1000, 600), 1.25

    def envelope(self, f, t, u):
        S = 1.25
        img = self.desk.copy()
        hit = 30.87
        jump = 14 * max(0.0, 1 - (t - hit) / 0.25) if t >= hit else 0.0
        place(img, 'envelope', dy=60 * (1 - span(u, 0.0, 0.45)) - jump)
        dy = 60 * (1 - span(u, 0.0, 0.45)) - jump
        stamp_on(img, words('Gửi Liên Hợp Quốc', F_TXT(92 * S), '#23355e', '#23355e', 0), 900 * S, (660 + dy) * S, 1.0, 2)
        if t >= hit:
            im = Image.new('RGBA', (int(440 * S), int(440 * S)), (0, 0, 0, 0))
            d = ImageDraw.Draw(im)
            for r, w in ((212, 16), (178, 7)):
                d.ellipse([(220 - r) * S, (220 - r) * S, (220 + r) * S, (220 + r) * S], outline=(214, 44, 38, 235), width=int(w * S))
            d.text((220 * S, 222 * S), 'KHÔNG', font=F_BIG(82 * S), anchor='mm', fill=(214, 44, 38, 240))
            stamp_on(img, im, 1000 * S, (450 + dy) * S, 0.92, 14)
        away = span(t, hit + 0.06, hit + 0.30)
        down = span(t, 30.45, hit) if t < hit else 1 - away
        if 30.0 <= t:
            enter = span(t, 30.0, 30.4)
            place(img, 'stamp', dx=40 + 500 * (1 - enter) + 760 * away, dy=-440 + 330 * down - 300 * (1 - enter), k=2.1 - 0.5 * down, about=(960, 620))
        shake = 12 * np.sin((t - hit) * 68) * max(0.0, 1 - (t - hit) / 0.3) if t >= hit else 0.0
        return img, 1.0 + 0.07 * ease(u / 2.1) + (0.05 if t >= hit else 0.0), (960 + shake, 560), S


def camera(img, z, centre, S):
    vw, vh = W / z, H / z
    x = min(max(centre[0] - vw / 2, 0), W - vw)
    y = min(max(centre[1] - vh / 2, 0), H - vh)
    k = z / S * 2
    M = np.float32([[k, 0, -x * S * k], [0, k, -y * S * k]])
    out = cv2.warpAffine(np.clip(img, 0, 255).astype(np.uint8), M, (W * 2, H * 2), flags=cv2.INTER_LINEAR)
    return cv2.resize(out, (W, H), interpolation=cv2.INTER_AREA)


CAPTIONS = [(0.12, 0.82, 'Chào các bạn.'), (0.82, 2.15, 'Hôm nay tôi với anh em mình'), (2.15, 3.82, 'sẽ làm một thí nghiệm tưởng tượng.'),
            (3.82, 5.54, 'Giả sử có một cái hệ thống thần bí'), (5.54, 7.31, 'nào đấy công khai toàn bộ chuyện ấy'),
            (7.31, 9.08, 'của tất cả mọi người trên Trái Đất.'), (11.18, 14.71, 'Còn chi tiết thì thôi, hệ thống cũng biết giữ ý.'),
            (15.33, 17.20, 'Video này tổng hợp những hệ quả mà'), (17.20, 19.63, 'tôi nghĩ ra được, cộng với mấy cuộc cãi nhau'),
            (19.63, 21.07, 'mà tôi cóp nhặt trên mạng.'), (21.07, 23.36, 'Không có nghiên cứu khoa học nào ở đây cả.'),
            (23.36, 26.14, 'Ai nghĩ ra hệ quả hay hơn thì comment nhé.'), (26.14, 28.50, 'Ai thấy tôi sai thì cũng comment,'),
            (28.50, 30.77, 'đừng gửi thư lên Liên Hợp Quốc.'), (32.89, 34.46, 'Lưu ý nghiêm túc một tí.'),
            (34.46, 36.27, 'Đây là chuyện giả tưởng thôi.'), (36.27, 37.78, 'Đời thật thì chuyện riêng tư'),
            (37.78, 39.51, 'của người khác là chuyện của họ.'), (39.51, 42.88, 'Không soi, không phán xét, không đem ra làm trò.'),
            (42.88, 44.88, 'Ok, nghiêm túc xong rồi.'), (44.88, 45.69, 'Vào việc.')]
cap_font = ImageFont.truetype(HAND_FONT, 56 if PORTRAIT else 62)


def caption(img, text):
    im = Image.fromarray(cv2.cvtColor(img, cv2.COLOR_BGR2RGB))
    ImageDraw.Draw(im).text((W / 2, int(H * 0.78) if PORTRAIT else H - 70), text, font=cap_font, anchor='ms', fill=(255, 255, 255), stroke_width=7,
                            stroke_fill=(30, 22, 24))
    return cv2.cvtColor(np.array(im), cv2.COLOR_RGB2BGR)


def frame(film, f):
    name, a, b = shot_of(f)
    t = f / FPS
    img, z, centre, S = getattr(film, name)(f, t, t - a)
    out = camera(img, z, centre, S)
    for c0, c1, text in CAPTIONS:
        if c0 <= t < c1:
            out = caption(out, text)
    return out


# ---------------------------------------------------------------- sound of the whole film
def sound(out):
    lib = os.path.join(DATA, 'system-sounds')
    take = lambda f: os.path.join(TAKES, f)
    inputs, parts, names = [], [], []

    def clip(path, a, b, at, vol, fin=0.015, fout=0.015):
        inputs.append(path)
        i, n = len(inputs), f'c{len(names)}'
        parts.append(f'[{i}:a]atrim={a:.3f}:{b:.3f},asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo,'
                     f'afade=t=in:d={fin},afade=t=out:st={max(0, b - a - fout):.3f}:d={fout},adelay={int(at)}|{int(at)},volume={vol}[{n}]')
        names.append(f'[{n}]')
    two, three = 12033, 17400
    total = (N12 + N) / FPS
    v1, v2 = take('9c14b5c6-fa18-47fa-9085-267792262ddf'), take('2bfd63c5-3c6b-40b6-85cb-5b6dad1ceeb6')
    ui = lambda n: os.path.join(lib, 'ui', n)
    com = lambda n: os.path.join(lib, 'comedy', n)
    clip(v1, 0, 3.078, 2120, 1.289); clip(v1, 3.078, 4.315, 5418, 1.289); clip(v1, 4.315, 7.835, 8018, 1.289)
    clip(ui('dien-thoai-rung-tren-mat-go.mp3'), 0.05, 3.20, 2579, 0.861, fout=0.3)
    clip(ui('dien-thoai-rung-tren-mat-go.mp3'), 0.05, 2.65, 5418, 0.861, fout=0.3)
    clip(ui('mi-tin-nhan-moi.mp3'), 0.01, 0.34, 8018, 0.537, fout=0.11)
    birds = os.path.join(lib, 'nature', 'buoi-sang-co-ga-gay-va-chim-hot.mp3')
    clip(birds, 0, 12.038, 0, 0.222, 1.5, 1.5); clip(birds, 0, 3.0, 0, 0.624, 0.1, 1.5)
    clip(v2, 0, 2.308, two + 120, 1.303); clip(v2, 2.308, 2.78, two + 2755, 1.303)
    clip(com('mi-vine-boom.mp3'), 0.03, 0.78, two + 3104, 0.216, fout=0.25)
    clip(os.path.join(lib, 'nature', 'room-tone-phong-khach-ban-ngay-quat-cay.mp3'), 0, total - two / 1000, two, 2.399, 1.5, 1.5)
    for at, f, src, dur in VOICE:
        clip(take(f), src, src + dur, three + at * 1000, 1.303)
    found = {}
    for base, _, files in os.walk(lib):
        for n in files:
            found[n] = os.path.join(base, n)
    for at, name, a, dur, vol, fout in ((4.778, 'mi-tieng-bip-bao-khoi.mp3', 0.03, 0.41, 0.422, 0.136),
                                        (13.053, 'mi-bip-kiem-duyet.mp3', 0, 0.30, 0.184, 0.10),
                                        (21.419, 'apple-mouse-click.mp3', 0, 0.29, 0.842, 0.096),
                                        (23.555, 'mi-bip-kiem-duyet.mp3', 0, 0.30, 0.184, 0.10),
                                        (26.480, 'pop.mp3', 0.09, 0.33, 0.422, 0.11),
                                        (30.870, 'stupid-gag-02.mp3', 0.01, 0.65, 2.426, 0.216),
                                        (42.884, 'slap-sound-effect-free.mp3', 0.09, 0.43, 0.205, 0.143)):
        clip(found[name], a, a + dur, three + at * 1000, vol, fout=fout)
    graph = ';'.join(parts) + ';' + ''.join(names) + (f'amix=inputs={len(names)}:normalize=0:duration=longest,'
                                                      f'alimiter=limit=0.89:level=false,apad,atrim=0:{total:.3f}[a]')
    open('parts/graph.txt', 'w').write(graph)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', 'canh1-2.mp4', '-an', '-c', 'copy', 'parts/canh12_v.mp4'], check=True)
    open('parts/list35.txt', 'w').write("file 'canh12_v.mp4'\nfile 'scene35_v.mp4'\n")
    cmd = ['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', 'parts/list35.txt']
    for p in inputs:
        cmd += ['-i', p]
    cmd += ['-/filter_complex', 'parts/graph.txt', '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k',
            '-t', f'{total:.3f}', out]
    subprocess.run(cmd, check=True)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', out, '-c:v', 'copy', '-c:a', 'libmp3lame', '-b:a', '192k',
                    out.replace('.mp4', '_vscode.mp4')], check=True)


def one(p):
    return A.draw_pose(p)


def render():
    lv = levels()
    specs = plan_specs(lv)
    keep = [int(round(x * FPS)) for x in (0.7, 3.4, 5.9, 8.6, 11.2, 13.2, 14.5, 16.0, 19.6, 22.6, 25.8, 27.3, 31.0, 32.0, 34.0, 36.5,
                                          38.0, 41.8, 42.95, 45.6)]
    if 'sheet' in sys.argv:                                  # only the key frames, to look before drawing everything
        if len(sys.argv) > 2:
            keep = [int(round(float(x) * FPS)) for x in sys.argv[2:]]
        specs = {f: specs[f] for f in keep if f in specs}
    uniq = {A.pose_path(p): p for p in specs.values()}
    todo = [p for path, p in uniq.items() if not os.path.exists(path)]
    print('frames', N, 'drawings', len(uniq), 'to draw', len(todo), flush=True)
    with Pool(8) as pool:
        list(pool.imap_unordered(L.make, A.MINE))
        for i, _ in enumerate(pool.imap_unordered(one, todo), 1):
            if i % 25 == 0:
                print('drawn', i, time.strftime('%H:%M:%S'), flush=True)
    film = Film(specs)
    if 'sheet' in sys.argv:
        frames = keep
    else:
        frames = range(N)
        enc = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', str(FPS),
                                '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p',
                                'parts/scene35_v.mp4'], stdin=subprocess.PIPE)
    pics = []
    for f in frames:
        out = frame(film, f)
        if 'sheet' not in sys.argv:
            enc.stdin.write(out.tobytes())
            if f % 300 == 0:
                print('frame', f, flush=True)
        if f in keep:
            pics.append(cv2.resize(out, (480, 270), interpolation=cv2.INTER_AREA))
    pics += [np.zeros_like(pics[0])] * (-len(pics) % 4)
    big = len(sys.argv) > 2
    cv2.imwrite('sheet35b.jpg' if big else 'sheet35.jpg', np.vstack([np.hstack(pics[i:i + 4]) for i in range(0, len(pics), 4)]),
                [cv2.IMWRITE_JPEG_QUALITY, 92])
    if 'sheet' not in sys.argv:
        enc.stdin.close()
        assert enc.wait() == 0
        sound('canh1-5.mp4')
        print('done', flush=True)


if __name__ == '__main__':
    render()
