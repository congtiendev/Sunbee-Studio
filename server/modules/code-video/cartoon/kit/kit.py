"""The shared frame of scenes 6-10: timing from the voice, drawings (layers, people), acting, camera, captions, render,
and the joining of the whole film. A scene is two files: sceneN_art.py (drawing code, part of the cache key) and
sceneN.py (timing, shots, captions, sounds). See BRIEF.md.

    python sceneN.py                 full render -> parts/sceneN_v.mp4 and sceneN.jpg
    python sceneN.py sheet 0.5 3.2   only those moments (scene seconds) -> sceneN_sheet.jpg, drawn one at a time
    python sceneN.py check           every frame composed without drawing people (errors, forgotten drawings)
    python kit.py join20             canh1-10.mp4 + scenes 11..20 -> canh1-20.mp4
"""
import os, sys, json, hashlib, subprocess, time, importlib
from multiprocessing import Pool

HERE = os.path.dirname(os.path.abspath(__file__)); os.chdir(HERE)
sys.path.insert(0, HERE)
import fast                                                      # the faster painter, same pixels
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont
import layers1 as L
import art35 as A
import film35 as F
from layers1 import Cartoon, P, figures, S, k, kd, rect, ell, rng, line
from film35 import (ease, span, pop, blit, stamp_on, words, card, bubble, camera, F_BIG, F_TXT, arm, mix, K, SK, NUM, REST, KNEE,
                    WAVE, WAVE_IN, SHOW, POINT_DOWN, TEMPLE, LIPS, WAG, FLAT, OPEN, CLAP, HIP, SIT, SIT_LEFT, CLOSE, STAND, BACK)

from frame import FW, FH, CX, CY, TAG
FPS, W, H = 30, FW, FH
HOST = A.HOST                                                    # the presenter; add dict(HOST, costume=...) to draw
PARTS = os.path.join(HERE, 'parts', 'k')
os.makedirs(PARTS, exist_ok=True)
_BASE = [os.path.join(HERE, n) for n in ('figures.py', 'art35.py')] + [os.path.join(fast.PAINTER, 'sunbee_people.py')]


# ---------------------------------------------------------------- timing
class Timing:
    """scene time runs from 0; the voice starts at .lead; .dur is the scene's length"""

    def __init__(self, m):
        self.index, self.lead, self.tail = m.INDEX, m.LEAD, m.TAIL
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', voice_path(m.INDEX), '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'],
                             capture_output=True, check=True).stdout
        pcm = np.frombuffer(raw, np.float32)
        self.voice = len(pcm) / 16000
        self.n = int(round((self.lead + self.voice + self.tail) * FPS))
        self.dur = self.n / FPS
        ref = np.percentile([np.sqrt(np.mean(pcm[i:i + 533] ** 2)) for i in range(0, len(pcm) - 533, 533)], 92)
        lv = np.zeros(self.n)
        for i in range(self.n):
            t = (i + 0.5) / FPS - self.lead
            if 0 <= t < self.voice:
                c = int(t * 16000)
                seg = pcm[max(0, c - 533):c + 533]
                lv[i] = min(1.0, float(np.sqrt(np.mean(seg ** 2))) / ref)
        self.levels = lv

    def level(self, f):
        """the voice's loudness 0..1 over the pair of frames f is drawn on"""
        f2 = min(f - f % 2, self.n - 1)
        return float(max(self.levels[f2], self.levels[min(f2 + 1, self.n - 1)]))


def voice_path(i):
    return os.path.join(HERE, 'voice', f'scene{i}.wav')


def q(v, step=0.004):
    return round(round(v / step) * step, 4)


# ---------------------------------------------------------------- acting (for any character)
def acting(f, u, keys, level=0.0, face='flat', speaking=True, phase=0.0, eye='open'):
    """the act dict of P.draw for frame f, u seconds into the shot: eased key poses `keys` [(u, K(...)/SK(...)), ...],
    breathing, the head on the loud syllables, blinks, and the mouth by the voice when this character is the one speaking.
    Drawn on twos and rounded so frames that look alike share one drawing."""
    f2 = f - f % 2
    t = f2 / FPS
    p = mix(keys, max(0.0, u - (f % 2) / FPS))
    lv = level if speaking else 0.0
    p['slump'] += 0.0035 * round(np.sin(2 * np.pi * (t / 2.3 + phase)))
    p['hy'] += 0.008 * q(lv, 0.33)
    p['tilt'] += 1.6 * q(lv, 0.5) * (1 if int(t * 2.1) % 2 else -1)
    if eye == 'open' and (t + 1.4 + phase * 2.9) % 2.9 < 0.13:
        eye = 'shut'
    mouth = face
    if lv >= 0.16:
        mouth = 'm1' if lv < 0.45 else ('mo' if (f2 // 4) % 3 == 1 else 'm2')

    def one(a):
        return dict(like='hang2', E=[q(x) for x in a[0]], W=[q(x) for x in a[1]], ax=[q(x, 0.05) for x in a[2]], hand=a[3])
    return dict(eye=eye, mouth=mouth, look=(q(p['lx']), q(p['ly'])), brow=(q(p['br']), q(p['bl'])), tilt=round(q(p['tilt'], 0.5), 1),
                nod=q(p['nod']), slump=q(p['slump']), lean=q(p['lean']), head=(q(p['hx']), q(p['hy'])), stance='even',
                r=one(p['r']), l=one(p['l']))


def person(who, act, h, box, feet, s=1.25):
    """the spec of one character drawing: `who` a P.draw character dict, `act` its pose, `h` the figure's height (stage px),
    `box` (x0, y0, x1, y1) the stage area drawn (keep the whole figure's visible part inside), `feet` stage point, `s` the
    working scale of the shot (1.25 wide/medium, 2.0 close)."""
    return dict(who=who, act=act, h=h, box=list(box), feet=list(feet), s=s)


# ---------------------------------------------------------------- the drawings
_keys = {}


def _key(m):
    if m.__name__ not in _keys:
        name = m.INDEX
        files = _BASE + [os.path.join(HERE, f'scene{name}_art.py')] + [os.path.join(HERE, x) for x in getattr(m, 'ART_FILES', [])]
        _keys[m.__name__] = hashlib.md5(TAG.encode() + b''.join(open(p, 'rb').read() for p in files)).hexdigest()
    return _keys[m.__name__]


def _scene(name):
    return importlib.import_module(name)


def layer_path(m, name):
    return os.path.join(PARTS, f's{m.INDEX}-{name}-{_key(m)[:8]}.png')


def person_path(m, spec):
    h = hashlib.md5((_key(m) + json.dumps(spec, sort_keys=True)).encode()).hexdigest()[:16]
    return os.path.join(PARTS, f's{m.INDEX}-p-{h}.png')


def _canvas(w, h, fill, fn):
    c = Cartoon(w, h, seed=12)
    if fill:
        c.fill(Cartoon.rrect_pts(-30, -30, w + 30, h + 30, 1), fill, slop=0)
    if fn:
        fn(c)
    return fast.bgr(c).astype(np.float32)


def make_layer(m, name):
    """a background (m.BGS: BGR) or a see-through layer (m.LAYERS: premultiplied BGRA), both the whole stage at S = 1.25"""
    out = layer_path(m, name)
    if os.path.exists(out):
        return out
    cw, ch = int(W * S), int(H * S)
    if name in m.BGS:
        cv2.imwrite(out + '.tmp.png', _canvas(cw, ch, None, m.BGS[name]).astype(np.uint8), [cv2.IMWRITE_PNG_COMPRESSION, 1])
    else:
        white, black = _canvas(cw, ch, '#ffffff', m.LAYERS[name]), _canvas(cw, ch, '#000000', m.LAYERS[name])
        bw, bk = _canvas(cw, ch, '#ffffff', None), _canvas(cw, ch, '#000000', None)
        a = np.clip(1 - (white - black).mean(2) / np.maximum((bw - bk).mean(2), 1), 0, 1)
        a[a < 0.02] = 0
        colour = np.clip(black - bk * (1 - a[..., None]), 0, 255)
        colour[a == 0] = 0
        cv2.imwrite(out + '.tmp.png', np.dstack([colour, a * 255]).astype(np.uint8), [cv2.IMWRITE_PNG_COMPRESSION, 1])
    os.replace(out + '.tmp.png', out)
    return out


def make_person(m, spec):
    out = person_path(m, spec)
    if os.path.exists(out):
        return out
    s = spec['s']
    x0, y0, x1, y1 = spec['box']
    cw, ch = int((x1 - x0) * s), int((y1 - y0) * s)
    c = Cartoon(cw, ch, seed=12)
    c.fill(Cartoon.rrect_pts(-30, -30, cw + 30, ch + 30, 1), '#f3e0ad', slop=0)
    c.rng = np.random.default_rng(100)
    act = dict(spec['act'])
    sil = P.draw(c, (spec['feet'][0] - x0) * s, (spec['feet'][1] - y0) * s, spec['h'] * s, spec['who'], act)
    im = fast.bgr(c)
    a = cv2.GaussianBlur(sil.astype(np.uint8) * 255, (0, 0), 0.8).astype(np.float32) / 255
    cv2.imwrite(out + '.tmp.png', np.dstack([im * a[..., None], a * 255]).astype(np.uint8), [cv2.IMWRITE_PNG_COMPRESSION, 1])
    os.replace(out + '.tmp.png', out)
    return out


_cache = {}


def _load(path):
    if path not in _cache:
        _cache[path] = cv2.imread(path, cv2.IMREAD_UNCHANGED).astype(np.float32)
        while len(_cache) > 1 and sum(a.nbytes for a in _cache.values()) > 350e6:
            _cache.pop(next(iter(_cache)))
    return _cache[path]


def bg(m, name, soft=0.0):
    """a background as a float image you may draw on (soft = blur sigma for medium/close shots)"""
    img = _load(make_layer(m, name))
    return cv2.GaussianBlur(img, (0, 0), soft) if soft else img.copy()


def layer(img, m, name, dx=0.0, dy=0.0, k_=1.0, deg=0.0, about=(CX, CY), s=1.25, alpha=1.0):
    """lay a layer on img (a working canvas at scale s), scaled/turned about a stage point, shifted in stage px"""
    lay = _load(make_layer(m, name))
    mat = cv2.getRotationMatrix2D((about[0] * S, about[1] * S), -deg, k_)
    mat[0, 2] += dx * S; mat[1, 2] += dy * S
    mat = mat * (s / S)
    return blit(img, lay * alpha if alpha < 1 else lay, mat)


def put(img, m, spec, s=None, dx=0.0, dy=0.0, soft=0.0, flip=False):
    """lay a character drawing on img (a working canvas at scale s, the spec's own by default)"""
    if _CHECK is not None:
        assert person_path(m, spec) in _CHECK, 'frame() asks for a drawing that poses() did not list'
        return img
    s = s or spec['s']
    lay = _load(make_person(m, spec))
    if flip:
        lay = lay[:, ::-1].copy()
    if soft:
        lay = cv2.GaussianBlur(lay, (0, 0), soft)
    kk = s / spec['s']
    return blit(img, lay, [[kk, 0, (spec['box'][0] + dx) * s], [0, kk, (spec['box'][1] + dy) * s]])


_room = {}


def room(f, kind):
    """the presenter's room behind him, fan turning: 'medium' (working scale 1.25) or 'close' (2.0), already soft"""
    if not _room:
        _room.update(F.room_backgrounds())
    return _room[kind, (f // 2) % 3].astype(np.float32)


HAND_FONT = F.HAND_FONT


# ---------------------------------------------------------------- render
def _one(job):
    cv2.setNumThreads(1)
    name, kind, what = job
    m = _scene(name)
    make_layer(m, what) if kind == 'layer' else make_person(m, what)


_CHECK = None
_timings = {}


def _timing(name):
    if name not in _timings:
        _timings[name] = Timing(_scene(name))
    return _timings[name]


def _frame(job):
    """one finished frame, captions on (frame() must depend only on f and T)"""
    name, f = job
    m, T = _scene(name), _timing(name)
    out = m.frame(f, T)
    for c0, c1, text in m.captions(T):
        if c0 <= f / FPS < c1:
            out = F.caption(out, text)
    return out


class _Lock:
    """one full render at a time on this machine"""
    path = os.path.join(HERE, 'parts', 'render.lock')

    def __enter__(self):
        while True:
            try:
                os.close(os.open(self.path, os.O_CREAT | os.O_EXCL))
                return
            except FileExistsError:
                time.sleep(5)

    def __exit__(self, *a):
        os.remove(self.path)


def check(m):
    """every frame composed without drawing people: errors and drawings poses() forgot show up in a minute or two"""
    global _CHECK
    T = Timing(m)
    for n in list(m.BGS) + list(m.LAYERS):
        make_layer(m, n)
    _CHECK = {person_path(m, s) for s in m.poses(T)}
    for f in range(T.n):
        try:
            m.frame(f, T)
        except Exception:
            print('failed at frame', f, 'second %.2f' % (f / FPS))
            raise
    print('check ok: frames', T.n, 'seconds %.2f' % T.dur, 'drawings', len(_CHECK))


def render(m):
    name = f'scene{m.INDEX}'
    if 'check' in sys.argv:
        return check(m)
    T = Timing(m)
    captions = m.captions(T)
    sheet = 'sheet' in sys.argv
    if sheet:
        rest = [float(x) for x in sys.argv[sys.argv.index('sheet') + 1:]] or [T.dur * (i + 0.5) / 12 for i in range(12)]
        pics = []
        for f in [min(T.n - 1, int(round(x * FPS))) for x in rest]:
            out = m.frame(f, T)
            for c0, c1, text in captions:
                if c0 <= f / FPS < c1:
                    out = F.caption(out, text)
            pics.append(_thumb(out, f))
        _save_sheet(pics, f'{name}_sheet.jpg')
        print('done sheet', name)
        return
    with _Lock():
        jobs = [(name, 'layer', n) for n in list(m.BGS) + list(m.LAYERS)]
        specs = {person_path(m, s): s for s in m.poses(T)}
        jobs += [(name, 'person', s) for p, s in specs.items() if not os.path.exists(p)]
        print(name, 'frames', T.n, 'seconds %.2f' % T.dur, 'drawings', len(specs), 'jobs', len(jobs), time.strftime('%H:%M:%S'), flush=True)
        keep = {int((i + 0.5) * T.n / 12) for i in range(12)}
        pics = []
        with Pool(int(os.environ.get('KIT_POOL', '4'))) as pool:
            for i, _ in enumerate(pool.imap_unordered(_one, jobs), 1):
                if i % 50 == 0:
                    print('drawn', i, time.strftime('%H:%M:%S'), flush=True)
            enc = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', str(FPS),
                                    '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p',
                                    f'parts/{name}_v.mp4'], stdin=subprocess.PIPE)
            for f, out in enumerate(pool.imap(_frame, [(name, f) for f in range(T.n)], chunksize=3)):
                enc.stdin.write(out.tobytes())
                if f in keep:
                    pics.append(_thumb(out, f))
            enc.stdin.close()
            assert enc.wait() == 0
        _save_sheet(pics, f'{name}.jpg')
    print('done', name, '%.2f s' % T.dur, time.strftime('%H:%M:%S'))


def _thumb(out, f):
    pic = cv2.resize(out, (270, 480) if FH > FW else (480, 270), interpolation=cv2.INTER_AREA)
    cv2.putText(pic, '%.2f' % (f / FPS), (6, 20), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0, 0, 255), 2)
    return pic


def _save_sheet(pics, path):
    cols = 5 if FH > FW else 3
    pics = pics + [np.zeros_like(pics[0])] * (-len(pics) % cols)
    cv2.imwrite(path, np.vstack([np.hstack(pics[i:i + cols]) for i in range(0, len(pics), cols)]), [cv2.IMWRITE_JPEG_QUALITY, 90])


# ---------------------------------------------------------------- the whole film
SOUNDS = os.path.join(F.DATA, 'system-sounds')


def sound_file(name):
    for base, _, files in os.walk(SOUNDS):
        if name in files:
            return os.path.join(base, name)
    raise FileNotFoundError(name)


def join(scenes=(6, 7, 8, 9, 10), out='canh1-10.mp4', base='canh1-5.mp4'):
    """the film so far (picture and sound as they are) then the new scenes: voice, effects, the place's ambience"""
    head = probe(base)
    inputs, parts, names = [base], ['[1:a]aformat=sample_rates=48000:channel_layouts=stereo[base]'], ['[base]']

    def clip(path, at, a=0.0, b=None, vol=1.0, fin=0.015, fout=0.015, loop=False):
        inputs.append(('-stream_loop', '-1', path) if loop else path)
        i, n = len(inputs), f'c{len(names)}'
        trim = f'atrim={a:.3f}' + (f':{b:.3f}' if b is not None else '')
        tail = f',afade=t=out:st={max(0, b - a - fout):.3f}:d={fout}' if b is not None else ''
        ms = int(at * 1000)
        parts.append(f'[{i}:a]{trim},asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo,'
                     f'afade=t=in:d={fin}{tail},adelay={ms}|{ms},volume={vol}[{n}]')
        names.append(f'[{n}]')

    videos = ['base_v.mp4']
    at = head
    for i in scenes:
        m = _scene(f'scene{i}')
        T = Timing(m)
        clip(voice_path(i), at + T.lead, vol=1.303)
        for t, name, vol, *span_ in m.SFX(T):
            a, b = span_ if span_ else (0.0, min(3.0, probe(sound_file(name))))
            clip(sound_file(name), at + t, a, b, vol, fout=0.12)
        for name, vol in m.AMBIENCE:
            clip(sound_file(name), at, 0.0, T.dur, vol, 0.4, 0.4, loop=True)
        videos.append(f'scene{i}_v.mp4')
        at += T.dur
    total = at
    graph = ';'.join(parts) + ';' + ''.join(names) + (f'amix=inputs={len(names)}:normalize=0:duration=longest,'
                                                      f'alimiter=limit=0.89:level=false,apad,atrim=0:{total:.3f}[a]')
    open('parts/graph10.txt', 'w').write(graph)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', base, '-an', '-c', 'copy', 'parts/base_v.mp4'], check=True)
    open('parts/list10.txt', 'w').write(''.join(f"file '{v}'\n" for v in videos))
    cmd = ['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', 'parts/list10.txt']
    for p in inputs:
        cmd += [*p[:-1], '-i', p[-1]] if isinstance(p, tuple) else ['-i', p]
    cmd += ['-/filter_complex', 'parts/graph10.txt', '-map', '0:v', '-map', '[a]', '-map_chapters', '-1', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k',
            '-t', f'{total:.3f}', out]
    subprocess.run(cmd, check=True)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', out, '-c:v', 'copy', '-c:a', 'libmp3lame', '-b:a', '192k',
                    out.replace('.mp4', '_vscode.mp4')], check=True)
    print('joined', out, '%.2f s' % total)


def probe(path):
    return float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path],
                                capture_output=True, text=True, check=True).stdout)


if __name__ == '__main__':
    if sys.argv[1:] == ['join']:
        join()
    elif sys.argv[1:] == ['join20']:
        join(range(11, 21), 'canh1-20.mp4', 'canh1-10.mp4')
    elif sys.argv[1:] == ['join25']:
        join(range(21, 26), 'canh1-25.mp4', 'canh1-20.mp4')
