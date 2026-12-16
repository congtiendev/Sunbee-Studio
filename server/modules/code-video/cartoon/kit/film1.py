"""Scene 1 moving (four shots on the plan's times), then scenes 1 + 2 joined with the plan's own sounds.
python film1.py"""
import os, sys, subprocess
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont
from multiprocessing import Pool

HERE = os.path.dirname(os.path.abspath(__file__)); os.chdir(HERE)
sys.path.insert(0, HERE)
import layers1 as L

ROOT = os.path.abspath(os.environ.get('SUNBEE_ROOT') or os.path.join(HERE, '..', '..', '..'))
FPS, W, H, S = 30, 1920, 1080, L.S
SW, SH = L.W, L.H
N = int(round(12.038 * FPS))                     # 361
SHOT_B1, SHOT_B2, SHOT_C = 5.418, 6.80, 8.018
FONTS = os.path.join(os.environ.get('SUNBEE_DATA') or os.path.join(ROOT, 'data'), 'cache', 'cover-fonts')
HAND_FONT = os.path.join(FONTS, '7277873129915945509', 'Grandstander-Regular.ttf')
COINY = os.path.join(FONTS, '7203293403990200834', 'Coiny-Regular.ttf')


def ease(u):
    u = min(max(u, 0.0), 1.0)
    return u * u * (3 - 2 * u)


def span(t, a, b):
    return ease((t - a) / (b - a))


# ---------------------------------------------------------------- the host's poses in scene 1
REST = [[0.130, -0.592], [0.118, -0.468], [-0.12, 1.0], 'hang']
RUB = [[0.150, -0.690], [0.050, -0.820], [-0.55, -0.85], 'fist']
REACH = [[0.205, -0.660], [0.318, -0.668], [1.0, -0.05], 'open']


def blend_arm(a, b, u):
    out = [[round(float(x + (y - x) * u), 3) for x, y in zip(a[i], b[i])] for i in range(3)]
    return out + [b[3] if u > 0.4 else a[3]]


def head_pose(eye, mouth):
    return dict(cw=700, ch=700, h=1500, fx=350, fy=1595, eye=eye, mouth=mouth, lx=0.0, br=0.0, tilt=0.0, nod=0.0, slump=0.0,
                lean=0.0, r=REST, l=REST)


HEADS = {'sleep': head_pose('shut', 'flat'), 'half': head_pose('half', 'flat'), 'yawn1': head_pose('shut', 'm2'),
         'yawn': head_pose('shut', 'yawn')}


def head_state(t):
    if t < 4.55:
        return 'sleep'
    if t < 4.85:
        return 'half'
    if t < 5.0 or t >= 5.34:
        return 'yawn1'
    return 'yawn'


def sit_pose(u):
    """u = seconds into the sitting-up shot"""
    def mix(keys):
        i = max(j for j, (k, _) in enumerate(keys) if k <= u)
        (k0, a), (k1, b) = keys[i], keys[min(i + 1, len(keys) - 1)]
        return a, b, ease((u - k0) / max(1e-6, k1 - k0))

    def num(keys):
        a, b, v = mix(keys)
        return round(a + (b - a) * v, 3)
    ra, rb, rv = mix([(0, REST), (0.40, REST), (0.60, RUB), (0.86, RUB), (1.02, REST), (2, REST)])
    la, lb, lv = mix([(0, REST), (0.92, REST), (1.28, REACH), (2, REACH)])
    r, l = blend_arm(ra, rb, rv), blend_arm(la, lb, lv)
    if 0.60 <= u <= 0.86:                          # the fist works at the eye
        r[1][0] = round(r[1][0] + 0.010 * np.sin(u * 40), 3)
    eye = 'shut' if u < 0.20 or 0.52 <= u < 0.94 else 'half' if u < 1.14 else 'open'
    mouth = 'yawn' if 0.50 <= u < 0.80 else 'm2' if 0.80 <= u < 0.92 else 'flat'
    return dict(cw=1100, ch=1080, h=1500, fx=550, fy=1680, eye=eye, mouth=mouth, lx=num([(0, 0.0), (0.95, 0.0), (1.2, 1.0), (2, 1.0)]),
                br=num([(0, 0.0), (0.5, -0.006), (0.9, 0.0), (2, 0.0)]),
                tilt=round(num([(0, 0.0), (0.45, 2.0), (0.65, 9.0), (0.86, 7.0), (1.3, -7.0), (2, -7.0)]), 1),
                nod=num([(0, 0.014), (0.45, 0.0), (2, 0.0)]),
                slump=num([(0, 0.016), (0.45, -0.006), (0.9, 0.004), (1.3, -0.002), (2, -0.002)]),
                lean=num([(0, 0.0), (0.95, 0.0), (1.3, 0.038), (2, 0.040)]), r=r, l=l)


def sit_time(f):
    return max(0.0, (f - f % 2) / FPS - SHOT_B1)


# ---------------------------------------------------------------- layers
def rd(name):
    return cv2.imread(L.path(name), cv2.IMREAD_UNCHANGED).astype(np.float32)


def over(img, layer, M=None, at=(0, 0)):
    """premultiplied layer onto img; M moves it (stage-canvas pixels), `at` places a smaller canvas"""
    if M is not None:
        layer = cv2.warpAffine(layer, np.float32(M), (SW, SH), flags=cv2.INTER_LINEAR)
    else:
        if at != (0, 0) or layer.shape[:2] != (SH, SW):
            layer = cv2.warpAffine(layer, np.float32([[1, 0, at[0]], [0, 1, at[1]]]), (SW, SH), flags=cv2.INTER_LINEAR)
    a = layer[..., 3]
    ys, xs = np.nonzero(a.max(1))[0], np.nonzero(a.max(0))[0]
    if not len(ys):
        return img
    r = slice(ys[0], ys[-1] + 1), slice(xs[0], xs[-1] + 1)
    img[r] = layer[r][..., :3] + img[r] * (1 - layer[r][..., 3:4] / 255.0)
    return img


def moved(dx=0.0, dy=0.0, k=1.0, about=(0, 0), deg=0.0):
    """scale/turn about a stage point, then shift (all in stage pixels)"""
    cx, cy = about[0] * S, about[1] * S
    a, b = k * np.cos(np.radians(deg)), k * np.sin(np.radians(deg))
    return [[a, -b, cx - a * cx + b * cy + dx * S], [b, a, cy - b * cx - a * cy + dy * S]]


YY, XX = np.mgrid[0:SH // 4, 0:SW // 4].astype(np.float32) * 4 / S


def glow(img, x, y, sigma, strength, colour=(60, 60, 255)):
    g = strength * np.exp(-(((XX - x) ** 2 + (YY - y) ** 2) / (2 * sigma ** 2)))
    g = cv2.resize(g.astype(np.float32), (SW, SH))[..., None]
    img += (np.array(colour, np.float32) - img) * g
    return img


def buzz_lines(img, x, y, rx, ry, phase):
    for s in (-1, 1):
        for i in (0, 1):
            r = (rx + 22 * i + 5 * (phase % 2), ry + 14 * i)
            cv2.ellipse(img, (int(x * S), int(y * S)), (int(r[0] * S), int(r[1] * S)), 0, (180 if s < 0 else 0) - 28,
                        (180 if s < 0 else 0) + 28, (28, 24, 34), int(5 * S), cv2.LINE_AA)


def buzzing(t):
    return 2.58 <= t < 3.45 or 3.75 <= t < 4.55 or 4.85 <= t < 8.0


# ---------------------------------------------------------------- the screen's words
f_time = ImageFont.truetype(COINY, int(132 * S))
f_text = ImageFont.truetype(HAND_FONT, int(48 * S))
f_key = ImageFont.truetype(COINY, int(72 * S))
LINES = [['Lịch', 'sử', 'chuyện', 'ấy'], ['của', 'bạn', 'đã', 'được'], ['công', 'khai.']]
WORD_AT = [9.16, 9.36, 9.58, 9.86, 10.08, 10.26, 10.44, 10.62, 10.88, 11.14]


def screen_overlay(t):
    im = Image.new('RGBA', (SW, SH), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.text((960 * S, 232 * S), '6:00', font=f_time, anchor='ms', fill=(255, 255, 255, 255))
    since = t - (SHOT_C + 0.06)
    if since >= 0:
        k = 0.85 + 0.15 * (1 - (1 - min(since / 0.22, 1.0)) ** 3)
        card = Image.new('RGBA', (SW, SH), (0, 0, 0, 0))
        c = ImageDraw.Draw(card)
        c.rounded_rectangle([722 * S, 330 * S, 1198 * S, 780 * S], radius=44 * S, fill=(229, 53, 43, 255), outline=(255, 255, 255, 255),
                            width=int(7 * S))
        swing = 16 * np.sin(since * 26) * max(0.0, 1 - since / 0.9)
        bell = Image.new('RGBA', (int(120 * S), int(120 * S)), (0, 0, 0, 0))
        b = ImageDraw.Draw(bell)
        b.pieslice([26 * S, 18 * S, 94 * S, 100 * S], 180, 360, fill=(255, 214, 63, 255))
        b.rectangle([26 * S, 58 * S, 94 * S, 82 * S], fill=(255, 214, 63, 255))
        b.rounded_rectangle([14 * S, 78 * S, 106 * S, 92 * S], radius=6 * S, fill=(255, 214, 63, 255))
        b.ellipse([48 * S, 90 * S, 72 * S, 112 * S], fill=(255, 214, 63, 255))
        card.alpha_composite(bell.rotate(swing, resample=Image.BICUBIC, center=(60 * S, 20 * S)), (int(900 * S), int(350 * S)))
        if t < WORD_AT[0]:
            for y, w in ((530, 340), (596, 280), (662, 200)):
                c.rounded_rectangle([(960 - w / 2) * S, y * S, (960 + w / 2) * S, (y + 24) * S], radius=12 * S, fill=(255, 190, 184, 255))
        else:
            n = 0
            for li, words in enumerate(LINES):
                font = f_key if li == 2 else f_text
                y = (546, 622, 724)[li] * S
                widths = [c.textlength(w + ' ', font=font) for w in words]
                x = 960 * S - (sum(widths) - c.textlength(' ', font=font)) / 2
                for w, wd in zip(words, widths):
                    age = t - WORD_AT[n]
                    if age >= 0:
                        lift = (1 - min(age / 0.14, 1.0)) * 14 * S
                        alpha = int(255 * min(1.0, 0.3 + age / 0.1))
                        c.text((x, y + lift), w, font=font, anchor='ls', fill=(255, 224, 80, alpha) if li == 2 else (255, 255, 255, alpha),
                               stroke_width=int(4 * S) if li == 2 else 0, stroke_fill=(110, 16, 14, alpha))
                    x += wd
                    n += 1
        if k < 0.999:
            cx, cy = 960 * S, 555 * S
            card = card.transform(card.size, Image.AFFINE, (1 / k, 0, cx - cx / k, 0, 1 / k, cy - cy / k), resample=Image.BICUBIC)
        im.alpha_composite(card)
    a = np.array(im).astype(np.float32)
    return np.dstack([a[..., 2::-1] * a[..., 3:4] / 255.0, a[..., 3]]).astype(np.float32)


# ---------------------------------------------------------------- shots
class Stage:
    def __init__(self):
        for n in ('curtain_a', 'blanket_covered', 'blanket_open', 'phone_a', 'phone_a_lit', 'blanket_b', 'phone_b', 'phone_c',
                  'hand_open', 'hand_grip', 'palm_d', 'phone_d', 'front_d'):
            setattr(self, n, rd(n))
        self.bg_a, self.bg_b, self.bg_c = (rd(n)[..., :3] for n in ('bg_a', 'bg_b', 'bg_c'))
        self.bg_b = cv2.GaussianBlur(self.bg_b, (0, 0), 2.2)
        self.bg_near = cv2.GaussianBlur(self.bg_c, (0, 0), 3.0)
        dim = cv2.GaussianBlur(self.bg_c, (0, 0), 14)
        self.bg_d = dim * 0.45 + np.array((34, 24, 60), np.float32) * 0.35
        self.heads = {k: rd_pose(p) for k, p in HEADS.items()}

    def a(self, f, t):
        img = self.bg_a.copy()
        cv2.line(img, (int(250 * S), int(190 * S)),
                 (int((250 + 66 * np.sin(t * 2 * np.pi / 60 * 6)) * S), int((190 - 66 * np.cos(t * 2 * np.pi / 60 * 6)) * S)),
                 (50, 60, 200), int(3.5 * S), cv2.LINE_AA)
        shear = 12 * np.sin(2 * np.pi * t / 3.1) / 460                  # the curtain: still at the rod, moving at the hem
        over(img, self.curtain_a, [[1, shear, -shear * 60 * S], [0, 1, 0]])
        breath = 1 + 0.016 * np.sin(2 * np.pi * t / 2.6)
        stir = 14 * np.sin((t - 3.0) * 13) * span(t, 3.0, 3.2) * (1 - span(t, 3.7, 3.95))
        if t < 4.0:
            M = [[1, 0, stir * S], [0, breath, (1 - breath) * 1095 * S]]
            over(img, self.blanket_covered, M)
        else:
            up = span(t, 4.0, 4.45)
            # the head on the pillow, turning as it wakes
            turn = -14 + 10 * span(t, 4.4, 4.9) - 8 * span(t, 4.95, 5.2)
            head = self.heads[head_state(t)]
            m = cv2.getRotationMatrix2D((350 * S, 350 * S), -turn, 1.0)
            m[0, 2] += (665 - 350) * S
            m[1, 2] += (560 - 350 + 90 * (1 - up) - 10 * span(t, 4.95, 5.2)) * S
            over(img, head, m)
            sy = 1 + 0.010 * np.sin(2 * np.pi * t / 2.6)
            over(img, self.blanket_open, [[1, 0, 0], [0, sy, (1 - sy) * 1095 * S + 14 * (1 - up) * S]])
        lit = buzzing(t)
        jx = (6 if (f // 2) % 2 else -6) if lit else 0
        over(img, self.phone_a_lit if t >= 2.58 else self.phone_a, moved(jx, -2 if lit and f % 2 else 0))
        if t >= 2.58:
            pulse = 0.75 + 0.25 * np.sin(2 * np.pi * t * 2.2)
            glow(img, 1610, 668, 150, 0.34 * pulse * min(1.0, (t - 2.58) * 6))
            glow(img, 1610, -40, 300, 0.20 * pulse * min(1.0, (t - 2.58) * 3))
        if lit:
            buzz_lines(img, 1610, 668, 74, 50, f // 2)
        z = 1.0 + 0.13 * ease(t / SHOT_B1)
        return img, z, (1010, 640)

    def b1(self, f, t):
        u = sit_time(f)
        img = self.bg_b.copy()
        lit = buzzing(t)
        over(img, self.phone_b, moved((5 if (f // 2) % 2 else -5) if lit else 0, 0))
        glow(img, 1722, 722, 170, 0.30 * (0.75 + 0.25 * np.sin(2 * np.pi * t * 2.2)))
        rise = (1 - span(t - SHOT_B1, 0.0, 0.48)) * 230
        over(img, self.pose[L.pose_path(sit_pose(u))], at=(int((960 - 550) * S), int(rise * S)))
        over(img, self.blanket_b)
        if lit:
            buzz_lines(img, 1722, 722, 96, 40, f // 2)
        return img, 1.0 + 0.06 * ease((t - SHOT_B1) / (SHOT_B2 - SHOT_B1)), (1060, 560)

    def b2(self, f, t):
        img = self.bg_near.copy()
        come = span(t, 6.82, 7.34)
        grab = t >= 7.34
        lift = span(t, 7.48, 8.0)
        jx = (8 if (f // 2) % 2 else -8) if not grab else 0
        k = 1 + 0.72 * lift
        group = dict(dx=(960 - 988) * lift + jx, dy=(560 - 690) * lift, k=k, about=(988, 690))
        glow(img, 988 + (960 - 988) * lift, 690 - 130 * lift, 280 + 100 * lift, 0.26)
        over(img, self.phone_c, moved(**group))
        if not grab:
            over(img, self.hand_open, moved(dx=70 * (1 - come), dy=640 * (1 - come), deg=8 * (1 - come), about=(985, 970)))
            buzz_lines(img, 988, 690, 250, 190, f // 2)
        else:
            squeeze = 18 * (1 - span(t, 7.34, 7.46))
            g = dict(group); g['dy'] += -squeeze
            over(img, self.hand_grip, moved(**g))
        return img, 1.0 + 0.04 * ease((t - SHOT_B2) / (SHOT_C - SHOT_B2)), (960, 600)

    def c(self, f, t):
        img = self.bg_d.copy()
        settle = 1 - span(t, SHOT_C, SHOT_C + 0.35)
        shake = 3.5 * np.sin(t * 43) * span(t, 11.1, 11.3)          # the hand trembles once it has been read
        dx = shake
        dy = 60 * settle + 6 * np.sin(2 * np.pi * t / 2.4)
        glow(img, 960 + dx, 520 + dy, 420, 0.22 + 0.08 * np.sin(2 * np.pi * t * 1.6))
        M = moved(dx=dx, dy=dy)
        over(img, self.palm_d, M)
        over(img, self.phone_d, M)
        over(img, screen_overlay(t), M)
        tap = 12 * np.sin(np.pi * min(max((t - 8.75) / 0.34, 0.0), 1.0))
        over(img, self.front_d, moved(dx=dx + tap * 0.6, dy=dy - tap))
        return img, 1.0 + 0.11 * ease((t - SHOT_C) / (12.038 - SHOT_C)), (960, 500)


def rd_pose(p):
    return cv2.imread(L.pose_path(p), cv2.IMREAD_UNCHANGED).astype(np.float32)


# ---------------------------------------------------------------- captions, frames, sound
cap_font = ImageFont.truetype(HAND_FONT, 62)
CAPTIONS = [(2.12, 3.497, 'Các bạn tưởng tượng thế này.'), (3.572, 5.093, 'Sáng mai các bạn ngủ dậy,'),
            (5.418, 6.655, 'với lấy điện thoại,'), (8.018, 9.033, 'thấy một thông báo:')]


def caption(img, words):
    im = Image.fromarray(cv2.cvtColor(img, cv2.COLOR_BGR2RGB))
    ImageDraw.Draw(im).text((W / 2, H - 92), words, font=cap_font, anchor='ms', fill=(255, 255, 255), stroke_width=7,
                            stroke_fill=(30, 22, 24))
    return cv2.cvtColor(np.array(im), cv2.COLOR_RGB2BGR)


def camera(img, z, centre):
    vw, vh = W / z, H / z
    x = min(max(centre[0] - vw / 2, 0), W - vw)
    y = min(max(centre[1] - vh / 2, 0), H - vh)
    k = z / S * 2
    M = np.float32([[k, 0, -x * S * k], [0, k, -y * S * k]])
    out = cv2.warpAffine(np.clip(img, 0, 255).astype(np.uint8), M, (W * 2, H * 2), flags=cv2.INTER_LINEAR)
    return cv2.resize(out, (W, H), interpolation=cv2.INTER_AREA)


def video_args(out):
    return ['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
            '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', out]


def sound(out):
    """the two video parts joined, with the saved plan's own sounds on its own times"""
    data = os.path.join(ROOT, 'data')
    takes = os.path.join(data, 'files', '64f79350-3125-4e07-9d22-33542477b078')
    lib = os.path.join(data, 'system-sounds')
    inputs = [os.path.join(takes, '9c14b5c6-fa18-47fa-9085-267792262ddf'), os.path.join(takes, '2bfd63c5-3c6b-40b6-85cb-5b6dad1ceeb6'),
              os.path.join(lib, 'ui', 'dien-thoai-rung-tren-mat-go.mp3'), os.path.join(lib, 'ui', 'mi-tin-nhan-moi.mp3'),
              os.path.join(lib, 'nature', 'buoi-sang-co-ga-gay-va-chim-hot.mp3'), os.path.join(lib, 'comedy', 'mi-vine-boom.mp3'),
              os.path.join(lib, 'nature', 'room-tone-phong-khach-ban-ngay-quat-cay.mp3')]
    two = int(round(N / FPS * 1000))                # where scene 2 starts, on the frame
    parts, names = [], []

    def clip(i, a, b, at, vol, fin=0.015, fout=0.015):
        n = f'c{len(names)}'
        parts.append(f'[{i}:a]atrim={a}:{b},asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo,'
                     f'afade=t=in:d={fin},afade=t=out:st={max(0, b - a - fout):.3f}:d={fout},adelay={at}|{at},volume={vol}[{n}]')
        names.append(f'[{n}]')
    clip(1, 0, 3.078, 2120, 1.289); clip(1, 3.078, 4.315, 5418, 1.289); clip(1, 4.315, 7.835, 8018, 1.289)
    clip(3, 0.05, 3.20, 2579, 0.861, fout=0.3); clip(3, 0.05, 2.65, 5418, 0.861, fout=0.3)
    clip(4, 0.01, 0.34, 8018, 0.537, fout=0.11)
    clip(5, 0, 12.038, 0, 0.222, 1.5, 1.5); clip(5, 0, 3.0, 0, 0.624, 0.1, 1.5)
    clip(2, 0, 2.308, two + 120, 1.303); clip(2, 2.308, 2.78, two + 2755, 1.303)
    clip(6, 0.03, 0.78, two + 3104, 0.216, fout=0.25)
    clip(7, 0, 5.355, two, 2.399, 1.5, 1.5)
    total = (N + 161) / FPS
    graph = ';'.join(parts) + ';' + ''.join(names) + (f'amix=inputs={len(names)}:normalize=0:duration=longest,'
                                                      f'alimiter=limit=0.89:level=false,apad,atrim=0:{total:.3f}[a]')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', 'canh2.mp4', '-an', '-c', 'copy', 'parts/canh2_v.mp4'], check=True)
    open('parts/list.txt', 'w').write("file 'scene1_v.mp4'\nfile 'canh2_v.mp4'\n")
    cmd = ['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', 'parts/list.txt']
    for p in inputs:
        cmd += ['-i', p]
    cmd += ['-filter_complex', graph, '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k',
            '-t', f'{total:.3f}', out]
    subprocess.run(cmd, check=True)


def film():
    poses = {L.pose_path(p): p for p in [sit_pose(sit_time(f)) for f in range(N) if SHOT_B1 <= f / FPS < SHOT_B2]}
    todo = list(poses.values()) + list(HEADS.values())
    print('poses', len(todo), flush=True)
    with Pool(5) as pool:
        for i, _ in enumerate(pool.imap_unordered(L.draw_pose, todo), 1):
            if i % 5 == 0:
                print('drawn', i, flush=True)
    st = Stage()
    st.pose = {k: rd_pose(p) for k, p in poses.items()}
    enc = subprocess.Popen(video_args('parts/scene1_v.mp4'), stdin=subprocess.PIPE)
    keep = {int(round(x * FPS)) for x in (1.0, 3.1, 4.2, 5.15, 5.7, 6.0, 6.6, 7.1, 7.45, 7.9, 8.5, 10.0, 11.6)}
    for f in range(N):
        t = f / FPS
        shot = st.a if t < SHOT_B1 else st.b1 if t < SHOT_B2 else st.b2 if t < SHOT_C else st.c
        img, z, centre = shot(f, t)
        out = camera(img, z, centre)
        for a, b, words in CAPTIONS:
            if a <= t < b:
                out = caption(out, words)
        enc.stdin.write(out.tobytes())
        if f in keep:
            cv2.imwrite(f'parts/one{f:03d}.jpg', out, [cv2.IMWRITE_JPEG_QUALITY, 92])
    enc.stdin.close()
    assert enc.wait() == 0
    sound('canh1-2.mp4')
    pics = [cv2.resize(cv2.imread(f'parts/one{f:03d}.jpg'), (640, 360), interpolation=cv2.INTER_AREA) for f in sorted(keep)]
    pics += [np.zeros((360, 640, 3), np.uint8)] * (-len(pics) % 4)
    cv2.imwrite('sheet1.jpg', np.vstack([np.hstack(pics[i:i + 4]) for i in range(0, len(pics), 4)]), [cv2.IMWRITE_JPEG_QUALITY, 90])


if __name__ == '__main__':
    film()
