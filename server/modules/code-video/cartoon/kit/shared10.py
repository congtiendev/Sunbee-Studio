"""Scene 10: the chapter card "HEN HO: CV KIEU MOI" over an old photo of a pavement-cafe date, the close-up of her
question, the profile app on a phone, the job interview, the recruiter's nodding close-up."""
import sys
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import kit
import shared10_art as art

INDEX, LEAD, TAIL = 10, 0.4, 0.7
S = 1.25
BGS = {'cafe': art.cafe, 'cafe_close': art.cafe_close, 'table': art.table_white, 'office': art.office,
       'office_close': art.office_close}
LAYERS = {'frame': art.photo_frame, 'phone': art.phone, 'finger': art.finger, 'desk': art.desk}
M = sys.modules[__name__]

# shot starts (scene seconds)
T_HER, T_PHONE, T_ROOM, T_BOSS = 6.14, 7.22, 10.75, 13.86
TALK_HE, TALK_SHE = (5.34, 6.12), (6.22, 7.06)

# ---------------------------------------------------------------- poses
arm, K, SK = kit.arm, kit.K, kit.SK
LAP = arm((0.118, -0.555), (0.030, -0.488), (-0.85, 0.5), 'rest')
TUCK = arm((0.158, -0.650), (0.092, -0.792), (-0.18, -1.0), 'flat')
SCRATCH = arm((0.182, -0.805), (0.092, -0.890), (-0.80, -0.45), 'claw')
HOLD = arm((0.170, -0.560), (0.122, -0.612), (-0.75, -0.66), 'rest')


def S_(**kw):
    return SK(r=kw.pop('r', LAP), l=kw.pop('l', LAP), **kw)


SHE_KEYS = [(0.0, S_(lx=1.0, tilt=3, hx=0.006)), (0.9, S_(lx=1.0, tilt=3, hx=0.006)),
            (1.3, S_(r=TUCK, tilt=8, lx=0.0, ly=0.8, hx=0.004, br=-0.004, bl=-0.004)),
            (2.2, S_(r=TUCK, tilt=7, lx=0.6, ly=0.3, hx=0.006)), (2.65, S_(lx=1.0, tilt=2, hx=0.008)),
            (4.3, S_(lx=1.0, tilt=4, hx=0.012, lean=0.006)), (5.3, S_(lx=1.0, tilt=4, hx=0.012, lean=0.006)),
            (5.7, S_(lx=1.0, tilt=-3, hx=0.010, lean=0.006, br=-0.008, bl=-0.008))]
HE_KEYS = [(0.0, S_(r=kit.KNEE, l=kit.KNEE, lx=-1.0, tilt=-2, hx=-0.006)), (0.55, S_(r=kit.KNEE, l=kit.KNEE, lx=-1.0, tilt=-2, hx=-0.006)),
           (0.95, S_(r=kit.KNEE, l=SCRATCH, lx=-0.2, ly=0.6, tilt=-8, br=-0.005, bl=-0.005)),
           (2.3, S_(r=kit.KNEE, l=SCRATCH, lx=-0.6, ly=0.4, tilt=-7)),
           (2.8, S_(r=kit.KNEE, l=kit.KNEE, lx=-1.0, tilt=-2, hx=-0.008)),
           (4.3, S_(r=kit.KNEE, l=kit.KNEE, lx=-1.0, tilt=-3, hx=-0.014, lean=-0.010)),
           (5.05, S_(r=kit.KNEE, l=kit.KNEE, lx=-1.0, tilt=-3, hx=-0.014, lean=-0.010)),
           (5.45, S_(r=kit.SHOW, l=kit.KNEE, lx=-1.0, tilt=-5, hx=-0.016, lean=-0.012, br=-0.008, bl=-0.008))]
HER_CLOSE = [(0.0, S_(lx=0.9, tilt=2, hx=0.0)), (0.18, S_(lx=1.0, tilt=8, hx=0.014, br=-0.012, bl=-0.003)),
             (0.65, S_(lx=1.0, tilt=10, hx=0.016, br=-0.012, bl=-0.004)), (0.95, S_(lx=0.8, tilt=5, hx=0.010, br=-0.006))]
BOSS_KEYS = [(0.0, K(r=HOLD, l=HOLD, ly=1.0, nod=0.006, tilt=-2)), (0.55, K(r=HOLD, l=HOLD, ly=1.0, nod=0.006, tilt=-2)),
             (0.75, K(r=HOLD, l=HOLD, ly=1.0, nod=0.016, hy=0.008, tilt=-2)),
             (1.0, K(r=HOLD, l=HOLD, ly=1.0, nod=0.004, tilt=-2)),
             (1.55, K(r=HOLD, l=HOLD, ly=1.0, nod=0.006, tilt=3)), (1.75, K(r=HOLD, l=HOLD, ly=1.0, nod=0.016, hy=0.008, tilt=3)),
             (2.0, K(r=HOLD, l=HOLD, ly=0.0, lx=-1.0, nod=0.0, tilt=3, br=-0.008, bl=-0.008)),
             (2.7, K(r=HOLD, l=HOLD, ly=0.0, lx=-1.0, nod=0.0, tilt=3, br=-0.008, bl=-0.008)),
             (2.95, K(r=HOLD, l=HOLD, ly=1.0, nod=0.012, hy=0.006, tilt=0))]
CAND_KEYS = [(0.0, SK(lx=1.0, tilt=2)), (0.6, SK(lx=1.0, tilt=2)), (0.95, SK(lx=1.0, ly=0.3, tilt=-4, slump=0.008)),
             (1.55, SK(lx=1.0, ly=0.3, tilt=-4, slump=0.008)), (1.8, SK(lx=0.0, ly=0.9, tilt=3, slump=0.016, br=-0.006, bl=-0.006)),
             (2.25, SK(lx=1.0, tilt=4, slump=0.008, br=-0.006, bl=-0.006)),
             (2.55, SK(l=SCRATCH, lx=0.8, tilt=8, br=-0.008, bl=-0.008)), (3.2, SK(l=SCRATCH, lx=0.8, tilt=8, br=-0.008, bl=-0.008))]


def _boss_close():
    keys = [(0.0, K(r=HOLD, l=HOLD, lx=0.0, ly=0.9, nod=0.006)), (0.22, K(r=HOLD, l=HOLD, lx=0.0, ly=0.9, nod=0.006)),
            (0.42, K(r=HOLD, l=HOLD, lx=-1.0, ly=-0.5, nod=0.0, br=-0.009, bl=-0.002, tilt=-3))]
    for t0 in (0.55, 1.05, 1.55):                          # "gat gu"
        keys += [(t0, K(r=HOLD, l=HOLD, lx=-1.0, ly=-0.5, br=-0.009, bl=-0.002, tilt=-3)),
                 (t0 + 0.2, K(r=HOLD, l=HOLD, lx=-1.0, ly=-0.7, nod=0.016, hy=0.014, br=-0.009, bl=-0.003, tilt=-3)),
                 (t0 + 0.44, K(r=HOLD, l=HOLD, lx=-1.0, ly=-0.5, br=-0.009, bl=-0.002, tilt=-3))]
    return keys


BOSS_CLOSE = _boss_close()
FLIPS = (11.55, 12.80, 13.98)


def flip_of(t):
    for at in FLIPS:
        if at <= t < at + 0.36:
            return 1 + int((t - at) / 0.12)
    return 0


def speaking(t, span):
    return span[0] <= t < span[1]


def act(f, t0, keys, level, face, talk, phase, eye='open'):
    """kit.acting with coarser steps, so that fewer drawings are needed: moves on fours (on twos while speaking, for the
    lips), small values rounded"""
    step = 2 if talk else 4
    fq = f - f % step
    a = kit.acting(fq, max(0.0, fq / kit.FPS - t0), keys, level if talk else 0.0, face, talk, phase, eye)

    def r(v, s):
        return round(round(v / s) * s, 4)
    a['slump'], a['lean'], a['nod'] = r(a['slump'], 0.008), r(a['lean'], 0.006), r(a['nod'], 0.004)
    a['head'] = (r(a['head'][0], 0.006), r(a['head'][1], 0.006))
    a['look'] = (r(a['look'][0], 0.5), r(a['look'][1], 0.45))
    a['brow'] = (r(a['brow'][0], 0.004), r(a['brow'][1], 0.004))
    a['tilt'] = r(a['tilt'], 1.5)
    for side in ('r', 'l'):
        for n in ('E', 'W'):
            a[side][n] = [r(x, 0.008) for x in a[side][n]]
        a[side]['ax'] = [r(x, 0.2) for x in a[side]['ax']]
    return a


def specs(f, T):
    """the character drawings of frame f, by name"""
    t = f / kit.FPS                                     # the same clock frame() picks the shot with
    lv = T.level(f)
    out = {}
    if t < T_HER:
        eye = 'happy' if 1.45 <= t < 2.15 else 'open'
        out['she'] = kit.person(art.SHE, act(f, 0.0, SHE_KEYS, lv, 'smile', speaking(t, TALK_SHE), 0.3, eye), 940,
                                (270, 170, 850, 1040), (560, 1147))
        out['he'] = kit.person(art.HE, act(f, 0.0, HE_KEYS, lv, 'smile', speaking(t, TALK_HE), 0.0), 960,
                               (1090, 130, 1670, 1040), (1380, 1150))
    elif t < T_PHONE:
        out['close'] = kit.person(art.SHE, act(f, T_HER, HER_CLOSE, lv, 'smile', speaking(t, TALK_SHE), 0.2), 2100,
                                  (300, 0, 1220, 1080), (760, 2255), 2.0)
    elif T_ROOM <= t < T_BOSS:
        u = t - T_ROOM
        a = act(f, T_ROOM, BOSS_KEYS, 0.0, 'side', False, 0.6)
        a['prop'] = 's10_file%d' % flip_of(t)
        out['boss'] = kit.person(art.BOSS, a, 900, (1070, 270, 1610, 1000), (1340, 1190))
        eye = 'wide' if 1.8 <= u < 2.25 else 'open'
        face = 'smile' if u < 0.9 else ('flat' if u < 1.8 else ('o' if u < 2.25 else 'smile'))
        out['cand'] = kit.person(art.CAND, act(f, T_ROOM, CAND_KEYS, 0.0, face, False, 0.1, eye), 880,
                                 (240, 190, 780, 1000), (500, 1112))
    elif t >= T_BOSS:
        a = act(f, T_BOSS, BOSS_CLOSE, 0.0, 'side', False, 0.15)
        a['prop'] = 's10_file%d' % flip_of(t)
        out['bossc'] = kit.person(dict(art.BOSS, gl='low'), a, 1900, (620, 0, 1580, 1080), (1100, 2030), 2.0)
    return out


def poses(T):
    return [s for f in range(T.n) for s in specs(f, T).values()]


# ---------------------------------------------------------------- lettering
F_PHONE = lambda px: ImageFont.truetype(kit.HAND_FONT, int(px * S))
F_B = lambda px: kit.F_BIG(px * S)


def bubble(text, tail):
    """a speech bubble in working px, its tail down to the left or right"""
    f = F_B(46)
    d = ImageDraw.Draw(Image.new('RGBA', (8, 8)))
    w, h = int(d.textlength(text, font=f) + 80 * S), int(130 * S)
    im = Image.new('RGBA', (w + 16, h + int(70 * S)), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    x = (lambda v: v) if tail == 'l' else (lambda v: w + 16 - v)
    tri = [(x(w * 0.20), h - 30), (x(w * 0.09), h + 58 * S), (x(w * 0.38), h - 20)]
    d.polygon(tri, fill='white', outline='#5a3418', width=8)
    d.rounded_rectangle([8, 8, w + 8, h], radius=int(58 * S), fill='white', outline='#5a3418', width=8)
    d.polygon([(x(w * 0.22), h - 16), (x(w * 0.12), h + 38 * S), (x(w * 0.35), h - 16)], fill='white')
    d.text(((w + 16) / 2, (h + 8) / 2), text, font=f, anchor='mm', fill='#4a2a14')
    return im


def stage_stamp(img, im, x, y, k=1.0, deg=0.0, s=S):
    """a picture made at working scale S, centred at stage (x, y) on a canvas at scale s"""
    return kit.stamp_on(img, im, x * s, y * s, k * s / S, deg)


def chapter(img, im, x, y, k, deg=0.0):
    """stamp on the finished 1920x1080 frame (im made at 1:1)"""
    f = img.astype(np.float32)
    kit.stamp_on(f, im, x, y, k, deg)
    return np.clip(f, 0, 255).astype(np.uint8)


CARD = kit.card('HẸN HÒ: CV KIỂU MỚI', kit.F_BIG(38), 540, 82, edge='#7a4a24', ink='#5a3418', radius=20)
OLD = kit.words('Ngày xưa…', ImageFont.truetype(kit.HAND_FONT, 72), '#5a3418', '#fbf1d8', 8)
NOW = kit.card('BÂY GIỜ', kit.F_BIG(62), 360, 120, radius=26)


# ---------------------------------------------------------------- the old photo
_frame = []


def aged(out, f):
    """sepia, a projector's flicker, a scratch and dust, then the paper border"""
    o = out.astype(np.float32)
    g = o @ np.array([0.11, 0.59, 0.30], np.float32)
    o = o * 0.62 + np.dstack([g * 0.76, g * 0.93, g * 1.08]).astype(np.float32) * 0.38
    r = np.random.default_rng(1000 + f // 2)
    o *= 1.0 + r.uniform(-0.028, 0.028)
    for _ in range(int(r.integers(0, 3))):
        x = int(r.uniform(80, 1840)); y0 = int(r.uniform(0, 600))
        over = o.copy()
        cv2.line(over, (x, y0), (x + int(r.uniform(-4, 4)), y0 + int(r.uniform(200, 800))), (215, 232, 240), 1, cv2.LINE_AA)
        cv2.addWeighted(over, 0.55, o, 0.45, 0, dst=o)
    for _ in range(int(r.integers(2, 7))):
        cv2.circle(o, (int(r.uniform(70, 1850)), int(r.uniform(60, 1020))), int(r.uniform(2, 4)), (40, 60, 90), -1, cv2.LINE_AA)
    if not _frame:
        lay = kit._load(kit.make_layer(M, 'frame'))
        _frame.append(cv2.resize(lay, (1920, 1080), interpolation=cv2.INTER_AREA))
    lay = _frame[0]
    o = lay[..., :3] + o * (1 - lay[..., 3:4] / 255.0)
    return np.clip(o, 0, 255).astype(np.uint8)


def petals(img, t, s):
    for i in range(9):
        x = (130 + i * 217 + 40 * np.sin(t * 1.7 + i * 2.1) + t * 26) % 1900
        y = 280 + (t * (70 + i % 3 * 18) + i * 137) % 640
        a = t * 90 + i * 40
        cv2.ellipse(img, (int(x * s), int(y * s)), (int(11 * s), int(7 * s)), a, 0, 360, (160, 112, 236), -1, cv2.LINE_AA)
        cv2.ellipse(img, (int(x * s), int(y * s)), (int(11 * s), int(7 * s)), a, 0, 360, (60, 40, 80), max(1, int(2 * s)), cv2.LINE_AA)


# ---------------------------------------------------------------- the phone's screen
def lock(d, cx, cy, k, body, hole):
    """an open padlock, stage-local units"""
    d.arc([(cx - 40 * k) * S, (cy - 58 * k) * S, (cx + 8 * k) * S, (cy - 4 * k) * S], 170, 355, fill=body, width=int(10 * k * S))
    d.line([((cx - 35 * k) * S, (cy - 32 * k) * S), ((cx - 35 * k) * S, (cy) * S)], fill=body, width=int(10 * k * S))
    d.rounded_rectangle([(cx - 24 * k) * S, (cy - 8 * k) * S, (cx + 40 * k) * S, (cy + 46 * k) * S], radius=10 * k * S, fill=body)
    d.ellipse([(cx + 1 * k) * S, (cy + 8 * k) * S, (cx + 15 * k) * S, (cy + 22 * k) * S], fill=hole)
    d.rectangle([(cx + 5 * k) * S, (cy + 18 * k) * S, (cx + 11 * k) * S, (cy + 34 * k) * S], fill=hole)


def _screen_base(colour):
    im = Image.new('RGBA', (int(740 * S), int(1080 * S)), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([0, 0, im.width - 1, im.height - 1], radius=70 * S, fill=colour)
    return im, d


def _status(d, ink):
    d.text((78 * S, 30 * S), '20:15', font=F_PHONE(30), anchor='lm', fill=ink)
    d.rounded_rectangle([606 * S, 19 * S, 668 * S, 43 * S], radius=6 * S, outline=ink, width=int(3 * S))
    d.rectangle([612 * S, 24 * S, 650 * S, 38 * S], fill=ink)


def home(t):
    im, d = _screen_base('#bfd9ea')
    _status(d, '#2b2b34')
    cols = ['#f2c14e', '#6fae62', '#7aa6d8', '#c89bd6', '#f08a4b', '#59606e', '#e2736a', '#4f8fb0', '#8fbf7a', '#e3b04b', '#9aa2ae']
    n = 0
    for row in range(4):
        for col in range(3):
            x, y = 80 + col * 215, 120 + row * 225
            app = row == 1 and col == 1
            k = 1.0 - (0.10 if app and 9.0 <= t < 9.12 else 0.0)
            box = [(x + 75 - 75 * k) * S, (y + 75 - 75 * k) * S, (x + 75 + 75 * k) * S, (y + 75 + 75 * k) * S]
            d.rounded_rectangle(box, radius=36 * S, fill='#d9342b' if app else cols[n % len(cols)], outline='#2b2b34', width=int(5 * S))
            if app:
                lock(d, x + 75, y + 76, 1.05, '#ffffff', '#d9342b')
                d.text(((x + 75) * S, (y + 182) * S), 'Hồ sơ', font=F_B(32), anchor='mm', fill='#2b2b34')
            else:
                c = (x + 75, y + 75)
                if n % 3 == 0:
                    d.ellipse([(c[0] - 34) * S, (c[1] - 34) * S, (c[0] + 34) * S, (c[1] + 34) * S], outline='white', width=int(12 * S))
                elif n % 3 == 1:
                    for dy in (-30, 0, 30):
                        d.line([((c[0] - 36) * S, (c[1] + dy) * S), ((c[0] + 36) * S, (c[1] + dy) * S)], fill='white', width=int(12 * S))
                else:
                    d.polygon([((c[0] - 24) * S, (c[1] - 38) * S), ((c[0] + 38) * S, c[1] * S), ((c[0] - 24) * S, (c[1] + 38) * S)], fill='white')
                d.rounded_rectangle([(x + 30) * S, (y + 172) * S, (x + 120) * S, (y + 190) * S], radius=8 * S, fill='#7f97a8')
                n += 1
    return im


_avatar = []


def avatar():
    if not _avatar:
        n = int(230 * S)
        a = Image.new('RGBA', (n, n), (150, 176, 196, 255))
        d = ImageDraw.Draw(a)
        d.ellipse([n * 0.30, n * 0.16, n * 0.70, n * 0.60], fill='#f2c6a8')
        d.pieslice([n * 0.28, n * 0.10, n * 0.72, n * 0.50], 180, 360, fill='#3b2621')
        d.ellipse([n * 0.12, n * 0.62, n * 0.88, n * 1.30], fill='#e2736a')
        a = a.filter(ImageFilter.GaussianBlur(15 * S))
        mask = Image.new('L', (n, n), 0)
        ImageDraw.Draw(mask).ellipse([0, 0, n - 1, n - 1], fill=255)
        a.putalpha(mask)
        ImageDraw.Draw(a).ellipse([2, 2, n - 3, n - 3], outline='#2b2b34', width=int(6 * S))
        _avatar.append(a)
    return _avatar[0]


DATES = ['14/02/2019', '03/07/2020', '24/12/2020', '08/03/2022', '20/10/2023', '01/04/2025', '19/08/2026']


def profile(t):
    im, d = _screen_base('#fbfaf7')
    scroll = 36 * kit.ease((t - 10.25) / 0.5)
    im.alpha_composite(avatar(), (int(255 * S), int((192 - scroll) * S)))
    for x0, x1, y, h, col in ((220, 520, 446, 34, '#c5c8cf'), (280, 460, 498, 20, '#dcdfe4')):
        d.rounded_rectangle([x0 * S, (y - scroll) * S, x1 * S, (y + h - scroll) * S], radius=10 * S, fill=col)
    if t >= 9.42:
        d.text((54 * S, (582 - scroll) * S), 'Lịch sử', font=F_B(52), anchor='lm', fill='#2b2b34')
        d.line([(40 * S, (626 - scroll) * S), (700 * S, (626 - scroll) * S)], fill='#d9342b', width=int(5 * S))
    for i, date in enumerate(DATES):
        at = 9.55 + i * 0.16
        if t < at:
            continue
        y = 670 + i * 66 - scroll
        dx = 90 * (1 - kit.ease((t - at) / 0.18))
        d.ellipse([(60 + dx) * S, (y - 12) * S, (84 + dx) * S, (y + 12) * S], fill='#d9342b')
        d.text(((112 + dx) * S, y * S), date, font=F_PHONE(38), anchor='lm', fill='#2b2b34')
        d.rounded_rectangle([(380 + dx) * S, (y - 9) * S, (620 + dx - (i * 37) % 110) * S, (y + 9) * S], radius=8 * S, fill='#c5c8cf')
        d.line([(50 * S, (y + 33) * S), (690 * S, (y + 33) * S)], fill='#e3e1db', width=int(3 * S))
    # the red title bar stays on top
    d.rectangle([0, 54 * S, 740 * S, 172 * S], fill='#d9342b')
    d.rectangle([0, 0, 740 * S, 54 * S], fill=(0, 0, 0, 0))
    d.rounded_rectangle([0, 0, 740 * S - 1, 140 * S], radius=70 * S, fill='#d9342b')
    _status(d, '#ffffff')
    lock(d, 108, 108, 0.95, '#ffffff', '#d9342b')
    d.text((190 * S, 114 * S), 'HỒ SƠ', font=F_B(56), anchor='lm', fill='#ffffff')
    return im


def path(t, keys):
    """eased path through [(t, x, y), ...]"""
    if t <= keys[0][0]:
        return keys[0][1], keys[0][2]
    for (a, x0, y0), (b, x1, y1) in zip(keys, keys[1:]):
        if t < b:
            u = kit.ease((t - a) / (b - a))
            return x0 + (x1 - x0) * u, y0 + (y1 - y0) * u
    return keys[-1][1], keys[-1][2]


FINGER = [(7.45, 1600, 1250), (8.35, 1070, 630), (8.75, 1050, 615), (9.0, 972, 520), (9.14, 972, 520), (9.3, 1060, 640),
          (9.85, 1750, 1300)]


def phone_shot(f, t):
    img = kit.bg(M, 'table', 2.0)
    kit.layer(img, M, 'phone')
    scr = home(t)
    if t >= 9.08:
        u = kit.ease((t - 9.08) / 0.24)
        pr = profile(t)
        if u < 1:
            k = 0.2 + 0.8 * u
            small = pr.resize((int(pr.width * k), int(pr.height * k)), Image.BILINEAR)
            icon = (370 * S, 420 * S)
            x = int(icon[0] + (0 - icon[0]) * u) if u > 0 else int(icon[0])
            y = int(icon[1] + (0 - icon[1]) * u)
            x = int(icon[0] * (1 - k)); y = int(icon[1] * (1 - k))
            scr.alpha_composite(small, (x, y))
        else:
            scr = pr
    stage_stamp(img, scr, 960, 610)
    if 9.0 <= t < 9.3:
        a = (t - 9.0) / 0.3
        over = img.copy()
        cv2.circle(over, (int(972 * S), int(520 * S)), int((30 + 130 * a) * S), (60, 70, 230), int(10 * S), cv2.LINE_AA)
        cv2.addWeighted(over, 1 - a, img, a, 0, dst=img)
    if 7.45 <= t < 9.85:
        x, y = path(t, FINGER)
        kit.layer(img, M, 'finger', dx=x - 960, dy=y - 540 + 4 * np.sin(t * 9))
    push = kit.ease((t - 9.45) / 1.2)
    z = 1.0 + 0.03 * kit.ease((t - T_PHONE) / 2.0) + 0.09 * push
    out = kit.camera(img, z, (960, 540 + 18 * push), S)
    k = kit.pop(t, T_PHONE + 0.1)
    if k:
        out = chapter(out, NOW, 285, 500, k, 5)
    if t < T_PHONE + 0.09:                                # the smash cut's flash
        out = cv2.addWeighted(out, 0.45, np.full_like(out, 255), 0.55, 0)
    return out


# ---------------------------------------------------------------- the frames
def frame(f, T):
    t = f / kit.FPS
    sp = specs(f, T)
    if t < T_HER:
        img = kit.bg(M, 'cafe')
        kit.put(img, M, sp['she'])
        kit.put(img, M, sp['he'])
        petals(img, t, S)
        a = (t * 1.3) % 1.0                                # the phin drips
        cv2.ellipse(img, (int(962 * S), int((708 + 34 * a) * S)), (int(4 * S), int(6 * S)), 0, 0, 360, (48, 81, 138), -1, cv2.LINE_AA)
        k = kit.pop(t, 5.30)
        if k:
            stage_stamp(img, bubble('Em thích ăn gì?', 'l'), 1540, 195 + 4 * np.sin(t * 5), k, 3)
        push = kit.ease((t - 3.9) / 1.6)
        z = 1.07 - 0.06 * kit.ease(t / 0.6) + 0.025 * kit.ease(t / 4.0) + 0.09 * push
        out = aged(kit.camera(img, z, (960 + 40 * push, 540 - 20 * push), S), f)
        k = kit.pop(t, 0.35, 0.25)
        if k:
            out = chapter(out, CARD, 390, 128, k, -2)
        k = kit.pop(t, 3.03)
        if k:
            out = chapter(out, OLD, 290, 915, k, 4)
        return out
    if t < T_PHONE:
        img = cv2.resize(kit.bg(M, 'cafe_close', 4.0), (3840, 2160), interpolation=cv2.INTER_LINEAR)
        petals(img, t, 2.0)
        kit.put(img, M, sp['close'])
        k = kit.pop(t, 6.20)
        if k:
            stage_stamp(img, bubble('Anh làm nghề gì?', 'l'), 1340, 300 + 4 * np.sin(t * 5), 1.12 * k, -3, 2.0)
        return aged(kit.camera(img, 1.02 + 0.07 * kit.ease((t - T_HER) / 1.1), (900, 480), 2.0), f)
    if t < T_ROOM:
        return phone_shot(f, t)
    if t < T_BOSS:
        u = t - T_ROOM
        img = kit.bg(M, 'office')
        a = -np.pi / 2 + 2 * np.pi * (int(t * 2) / 60.0) * 6            # the clock's quick hand
        for ang, ln, w in ((a, 50, 4), (-0.5, 34, 7)):
            cv2.line(img, (int(300 * S), int(190 * S)), (int((300 + ln * np.cos(ang)) * S), int((190 + ln * np.sin(ang)) * S)),
                     (28, 26, 30), int(w * S), cv2.LINE_AA)
        kit.put(img, M, sp['boss'])
        kit.layer(img, M, 'desk')
        kit.put(img, M, sp['cand'])
        for i in range(2):                                             # tea steam
            pts = np.array([((972 + (i * 22 - 11) + 8 * np.sin(j * 0.9 - t * 5 + i * 2)) * S, (648 - j * 9) * S) for j in range(8)], np.int32)
            cv2.polylines(img, [pts], False, (170, 170, 170), int(4 * S), cv2.LINE_AA)
        if u > 0.7:                                                    # the candidate's sweat drop
            d = ((u - 0.7) / 1.4) % 1.0
            x, y = 585, 300 + 62 * d
            pts = np.array([(x, y - 22), (x + 9, y - 5), (x + 11, y + 4), (x + 6, y + 11), (x, y + 13), (x - 6, y + 11),
                            (x - 11, y + 4), (x - 9, y - 5)]) * S
            cv2.fillPoly(img, [pts.astype(np.int32)], (246, 228, 190), cv2.LINE_AA)
            cv2.polylines(img, [pts.astype(np.int32)], True, (90, 60, 40), int(4 * S), cv2.LINE_AA)
        push = kit.ease(u / 3.1)
        return kit.camera(img, 1.0 + 0.13 * push, (960 + 180 * push, 540 + 50 * push), S)
    img = cv2.resize(kit.bg(M, 'office_close', 4.0), (3840, 2160), interpolation=cv2.INTER_LINEAR)
    kit.put(img, M, sp['bossc'])
    u = t - T_BOSS
    return kit.camera(img, 1.0 + 0.10 * kit.ease(u / 2.2), (1100, 500), 2.0)


def captions(T):
    return [(0.40, 1.85, 'Thứ thay đổi đầu tiên chắc chắn'), (1.85, 2.90, 'là chuyện hẹn hò.'),
            (3.03, 5.28, 'Ngày xưa đi hẹn hò, hai người hỏi nhau:'), (5.30, 6.14, '"Em thích ăn gì?'),
            (6.22, 7.20, 'Anh làm nghề gì?"'), (7.26, 8.75, 'Bây giờ không cần hỏi nữa.'),
            (8.84, 10.72, 'Mở điện thoại ra là có hồ sơ.'), (10.93, 12.35, 'Giống đi phỏng vấn mà nhà tuyển dụng'),
            (12.35, 14.05, 'đọc hết kinh nghiệm làm việc rồi,'), (14.36, 15.75, 'chỉ ngồi gật gù.')]


SFX = lambda T: ([(0.02, 'camera-shutter-1.mp3', 0.4), (0.30, 'page-turn.mp3', 0.3, 0.15, 0.65)]
                 + [(0.25 + i * 0.2, 'dial-clicks.mp3', 0.09) for i in range(34)]        # the old projector
                 + [(0.0, 'birds-in-the-morning-24147.mp3', 0.2, 12.0, 19.2),
                    (5.30, 'pop.mp3', 0.45, 0.2, 0.45), (6.20, 'pop.mp3', 0.45, 0.2, 0.45),
                    (7.18, 'whoosh.mp3', 0.35, 0.1, 0.7),
                    (9.00, 'apple-mouse-click.mp3', 0.8), (9.08, 'bell-ding.mp3', 0.45, 0.74, 1.75)]
                 + [(9.55 + i * 0.16, 'dial-clicks.mp3', 0.2) for i in range(7)]
                 + [(FLIPS[0], 'page-flip-04.mp3', 0.45, 0.0, 0.9), (FLIPS[1], 'page-flip-04.mp3', 0.45, 0.0, 0.9),
                    (FLIPS[2], 'page-flip-04.mp3', 0.3, 0.0, 0.8), (14.45, 'awkward-spring-pluck.mp3', 0.22)])
AMBIENCE = [('room-tone-phong-khach-ban-ngay-quat-cay.mp3', 0.4)]

if __name__ == '__main__':
    kit.render(M)
