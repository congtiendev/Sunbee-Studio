"""A layer above kit: a scene says who does what and when. See GUIDE.md (the only reading a scene writer needs).

    python sceneN.py info          the narration's words with their scene times
    python sceneN.py check         every frame composed without drawing people
    python sceneN.py sheet [t..]   moments -> sceneN_sheet.jpg (captions drawn, to judge the layout)
    python sceneN.py               full render -> parts/clean/sceneN.mp4 (no words burnt in) and sceneN.jpg
"""
import os, sys, json, glob, hashlib, subprocess, time, difflib, math
from multiprocessing import Pool
import kit
import numpy as np, cv2
from PIL import Image, ImageDraw
import family_art as fam
import shared10_art as a10
import shared25_art as a25
import lib_art as art
import people_art as ppl
from kit import S, P, ease
from frame import FW, FH, CX, CY, PORTRAIT

HERE, FPS = kit.HERE, kit.FPS
TR = 0.22                                        # seconds a pose takes to change


# ================================================================================================ the people
def _dk(c, f=0.78):
    return '#' + ''.join('%02x' % int(int(c[i:i + 2], 16) * f) for i in (1, 3, 5))


def _who(base, **postures):
    return dict(base, _p=postures)


HOST = _who(kit.HOST, stand='hoodie', stool='hoodie_sit', floor='hoodie_floor')
HOST_ROLLED = _who(kit.HOST, stand='hoodie_roll', stool='hoodie_sit', floor='hoodie_floor')
BO = _who(fam.BO, floor='f_bo_sit', stand='l_bo_stand', stool='l_bo_stool')
ME = _who(fam.ME, floor='f_me_sit', stand='l_me_stand', stool='l_me_stool')
CON = _who(fam.CON, floor='f_con_sit', stand='l_con_stand', stool='l_con_stool')


def _make(build, shirt, trousers, hair, hair_c, glasses, sleeve, collar, buttons, shoe, seat, skirt, blush, brow):
    colours = dict(shirt=shirt, shirt_sh=_dk(shirt), trousers=trousers, trousers_sh=_dk(trousers), shoe=shoe, shoe_sh=_dk(shoe),
                   seat=seat, seat_sh=_dk(seat), skirt=skirt or trousers, skirt_sh=_dk(skirt or trousers))
    d = dict(build=build, skin='#fad9c3', skin_sh='#f0b99c', hair=hair, hair_c=hair_c, hair_sh=_dk(hair_c, 0.6),
             hair_hi=_dk(hair_c, 1.0) if int(hair_c[1:3], 16) > 150 else '#6b5650', glasses=glasses, blush=blush, brow=brow,
             collar=collar, buttons=buttons, colours=colours, costume=f'l_stand_{sleeve}')
    if build == 'woman':
        d['lashes'] = True
    pre = 'l_skirt_' if skirt else 'l_'
    return _who(d, stand=f'{pre}stand_{sleeve}', stool=f'{pre}stool_{sleeve}', floor=f'l_floor_{sleeve}')


def man(shirt='#5e9e8f', trousers='#4b505b', hair='side_part', hair_c='#2a1d19', glasses=False, sleeve='short', collar='round',
        buttons=False, shoe='#5b3b2b', seat='#c96f4a'):
    """hair: 'side_part' 'slick' 'f_bo' (grey temples, reading glasses) 'f_con' (tousled) 's10_boss' (thinning, glasses)"""
    return _make('man', shirt, trousers, hair, hair_c, glasses, sleeve, collar, buttons, shoe, seat, None, 0.35, 'thick')


def woman(shirt='#e2736a', trousers='#4b505b', hair='bun', hair_c='#3b2621', glasses=False, sleeve='short', collar='v',
          buttons=False, shoe='#c9453a', seat='#5fb3a4', skirt=None):
    """hair: 'bun' 'curly_long' 'f_me' (bob, pearl earrings) 's10_long' (long, white bow); skirt='#hex' instead of trousers"""
    return _make('woman', shirt, trousers, hair, hair_c, glasses, sleeve, collar, buttons, shoe, seat, skirt, 0.6, 'thin')


person, wear = ppl.person, ppl.wear             # any other character from parameters, and a hood / glasses for one shot


# ================================================================================================ arm poses
def A(E, W, ax, hand, hold=None):
    return (tuple(E), tuple(W), tuple(ax), hand, hold)


def _reach(x, y, hand='point', hint=(1.0, 0.4)):
    B = P.BUILDS['man']
    S0 = np.array([B['sh'][0] - B['s0'][0], B['sh'][1] + B['s0'][1]])
    E, W = P.ik(S0, np.array([x, y]), B['LU'], B['LF'], P.unit(np.array(hint)))
    return A(E, W, P.unit(W - E), hand)


IDLE = {'stand': A((0.130, -0.592), (0.118, -0.468), (-0.12, 1.0), 'hang'),
        'stool': A((0.138, -0.552), (0.088, -0.436), (-0.25, 1.0), 'hang'),
        'floor': A((0.134, -0.572), (0.074, -0.462), (-0.55, 0.85), 'rest')}
WAVE = A((0.205, -0.648), (0.238, -0.778), (0.12, -1.0), 'wave')
WAVE_IN = A((0.205, -0.648), (0.205, -0.786), (-0.22, -1.0), 'wave')
SHOW = A((0.165, -0.575), (0.228, -0.620), (0.82, -0.42), 'palm_up')
OPEN = A((0.190, -0.600), (0.190, -0.650), (0.25, -1.0), 'open')
HIP = A((0.178, -0.600), (0.108, -0.512), (-0.45, 0.9), 'fist')
TEMPLE = A((0.180, -0.700), (0.104, -0.812), (-0.62, -0.72), 'point')
SHH = A((0.142, -0.626), (0.020, -0.712), (-0.16, -1.0), 'point')
WAG = A((0.170, -0.588), (0.150, -0.690), (0.0, -1.0), 'point')
WAG_B = A((0.170, -0.588), (0.178, -0.684), (0.30, -1.0), 'point')
FLAT = A((0.150, -0.570), (0.100, -0.600), (-0.55, -0.80), 'flat')
CLAP = A((0.142, -0.566), (0.020, -0.606), (-0.30, -0.95), 'flat')
CLAP_B = A((0.160, -0.575), (0.066, -0.606), (-0.20, -0.95), 'flat')
CHIN = A((0.112, -0.610), (0.014, -0.700), (-0.12, -1.0), 'fist')
UPHIGH = A((0.196, -0.765), (0.208, -0.890), (0.10, -1.0), 'open')
UPHIGH_B = A((0.200, -0.745), (0.232, -0.866), (0.35, -1.0), 'open')
STARTLE = A((0.195, -0.640), (0.200, -0.740), (0.20, -1.0), 'open')
FACEPALM = A((0.158, -0.648), (0.062, -0.778), (-0.62, -0.78), 'flat')
MOUTH_COVER = A((0.150, -0.640), (0.058, -0.772), (-1.0, -0.22), 'flat')
EARS = A((0.176, -0.690), (0.094, -0.796), (-0.14, -1.0), 'flat')
EYES_COVER = A((0.160, -0.660), (0.064, -0.812), (-1.0, -0.40), 'flat')
CHEST = A((0.140, -0.585), (0.060, -0.652), (-1.0, -0.30), 'flat')
SHRUG = A((0.160, -0.602), (0.222, -0.632), (0.90, -0.40), 'palm_up')
OFFER = A((0.170, -0.588), (0.248, -0.612), (0.96, -0.22), 'palm_up')
CROSS = A((0.132, -0.578), (-0.040, -0.622), (-1.0, -0.18), 'flat')
PRAY = A((0.128, -0.582), (0.014, -0.636), (-0.28, -1.0), 'flat')
PHONE = A((0.120, -0.575), (0.030, -0.598), (0.10, -1.0), 'fist', 'phone')
PHONE_B = A((0.120, -0.575), (0.030, -0.606), (0.10, -1.0), 'fist', 'phone')
PHONE_AID = A((0.125, -0.570), (0.040, -0.566), (-0.75, -0.65), 'fist')
SHOWPHONE = A((0.182, -0.588), (0.226, -0.648), (0.08, -1.0), 'fist', 'l_phone_face')
SCRATCH = A((0.182, -0.815), (0.090, -0.892), (-0.80, -0.45), 'claw')
SCRATCH_B = A((0.182, -0.810), (0.080, -0.905), (-0.85, -0.35), 'claw')
POINT = {'left': _reach(0.268, -0.700), 'right': _reach(0.268, -0.700), 'up_left': _reach(0.225, -0.885),
         'up_right': _reach(0.225, -0.885), 'up': _reach(0.140, -0.975), 'down': _reach(0.212, -0.505),
         'camera': A((0.172, -0.582), (0.152, -0.690), (0.0, -1.0), 'point')}

# ------------------------------------------------------------------------------------------------ faces
FACES = {  # eye, mouth, brow right, brow left, extra
    'neutral': ('open', 'flat', 0.0, 0.0, {}), 'smile': ('open', 'smile', 0.0, 0.0, {}), 'happy': ('happy', 'smile', -0.004, -0.004, {}),
    'laugh': ('happy', 'l_laugh', -0.006, -0.006, {}), 'surprised': ('wide', 'o', -0.012, -0.012, {}),
    'shocked': ('wide', 'mo', -0.012, -0.012, {'pale': 0.45}), 'sad': ('half', 'frown', 0.002, 0.002, {}),
    'angry': ('l_angry', 'frown', 0.0, 0.0, {}), 'deadpan': ('half', 'flat', 0.004, 0.004, {}),
    'suspicious': ('f_squint', 'side', -0.012, 0.004, {}), 'smug': ('half', 'side', -0.010, 0.003, {}),
    'worried': ('open', 'l_wavy', -0.008, -0.008, {}), 'sheepish': ('happy', 'l_wavy', -0.006, -0.006, {}),
    'sigh': ('shut', 'sigh', 0.004, 0.004, {}), 'thinking': ('open', 'side', -0.008, 0.003, {'look': (-0.7, -0.8)}),
    'wink': ('wink', 'smile', -0.004, -0.004, {}), 'whistle': ('open', 'f_whistle', -0.008, -0.008, {'look': (0.5, -1.0)}),
    'closed': ('shut', 'flat', 0.0, 0.0, {}), 'wince': ('shut', 'l_wavy', 0.006, 0.006, {}),
}
LOOKS = {'camera': (0.0, 0.0), 'left': (-1.0, 0.0), 'right': (1.0, 0.0), 'up': (0.0, -1.0), 'down': (0.0, 1.0),
         'down_left': (-0.7, 0.9), 'down_right': (0.7, 0.9), 'up_left': (-0.7, -0.8), 'up_right': (0.7, -0.8)}


# ------------------------------------------------------------------------------------------------ gestures
def _cyc(u, step, seq):
    return seq[int(u / step) % len(seq)]


def _gesture(name, side, to):
    """channel -> fn(u seconds into the action). Channels: left/right (screen side; None = at rest), head, body, gface, look,
    free (moves the whole drawing: dx dy stage px, rot deg, sx sy)."""
    other = 'left' if side == 'right' else 'right'
    one = lambda pose: {side: lambda u: pose}
    both = lambda pose: {'left': lambda u: pose, 'right': lambda u: pose}
    const = lambda **kw: (lambda u: kw)
    face = lambda n: (lambda u: n)
    if name == 'rest':
        return both(None)
    if name == 'wave':
        return {side: lambda u: _cyc(u, 0.2, [WAVE, WAVE_IN]), 'head': const(tilt=-4 if side == 'right' else 4), 'gface': face('smile')}
    if name == 'explain':
        return {side: lambda u: _cyc(u, 0.9, [SHOW, SHOW, None, None]), other: lambda u: _cyc(u, 0.9, [None, None, SHOW, None])}
    if name == 'open':
        return dict(both(OPEN), body=const(slump=-0.006))
    if name == 'show':
        return one(SHOW)
    if name == 'point':
        to = to or side
        pose = POINT[to]
        s = 'left' if to.endswith('left') else 'right' if to.endswith('right') else side
        look = {'camera': 'camera', 'up': 'up', 'down': 'down'}.get(to, to)
        return {s: lambda u: pose, 'look': lambda u: look}
    if name == 'wag':
        return {side: lambda u: _cyc(u, 0.18, [WAG, WAG_B]), 'head': lambda u: dict(tilt=_cyc(u, 0.18, [-3, 3]))}
    if name == 'shh':
        return dict(one(SHH), head=const(tilt=6))
    if name == 'think':
        return {side: lambda u: CHIN, other: lambda u: HIP, 'head': const(tilt=-6), 'gface': face('thinking')}
    if name == 'temple':
        return dict(one(TEMPLE), head=const(tilt=-7), gface=face('thinking'))
    if name == 'scratch':
        return {side: lambda u: _cyc(u, 0.16, [SCRATCH, SCRATCH_B]), 'head': const(tilt=8), 'gface': face('sheepish')}
    if name == 'facepalm':
        return {side: lambda u: FACEPALM, 'head': const(tilt=-6, nod=0.012), 'body': const(slump=0.018), 'gface': face('wince')}
    if name == 'cover_mouth':
        return dict(one(MOUTH_COVER), gface=face('surprised'))
    if name == 'cover_ears':
        return dict(both(EARS), gface=face('wince'))
    if name == 'cover_eyes':
        return both(EYES_COVER)
    if name == 'chest':
        return {side: lambda u: CHEST, 'gface': face('closed'), 'body': lambda u: dict(slump=0.016 if u > 0.35 else -0.008)}
    if name == 'shrug':
        return dict(both(SHRUG), body=const(slump=-0.012), head=const(tilt=9))
    if name == 'cross':
        return both(CROSS)
    if name == 'hips':
        return both(HIP)
    if name == 'bow':
        return dict(both(PRAY), body=const(slump=0.024, nod=0.016), gface=face('happy'))
    if name == 'clap':
        return {'left': lambda u: _cyc(u, 0.14, [CLAP, CLAP_B]), 'right': lambda u: _cyc(u, 0.14, [CLAP, CLAP_B]), 'gface': face('happy')}
    if name == 'cheer':
        arm = lambda u: _cyc(u, 0.22, [UPHIGH, UPHIGH_B])
        return {'left': arm, 'right': arm, 'gface': face('laugh'),
                'free': lambda u: dict(dy=-34 * abs(math.sin(u * math.pi / 0.44)) if u < 1.32 else 0)}
    if name == 'surprise':
        return {'left': lambda u: STARTLE, 'right': lambda u: STARTLE, 'gface': face('surprised'),
                'body': const(slump=-0.014),
                'free': lambda u: dict(dy=-55 * math.sin(math.pi * u / 0.34) if u < 0.34 else 0,
                                       sy=1 - 0.03 * math.sin(math.pi * (u - 0.34) / 0.2) if 0.34 <= u < 0.54 else 1)}
    if name == 'laugh':
        return {'left': lambda u: A((0.134, -0.590), (0.050, -0.560), (-1.0, 0.15), 'rest'),
                'right': lambda u: A((0.134, -0.590), (0.050, -0.585), (-1.0, 0.15), 'rest'), 'gface': face('laugh'),
                'head': lambda u: dict(tilt=_cyc(u, 0.4, [-5, 4]), hy=-0.004),
                'free': lambda u: dict(dy=-9 * abs(math.sin(u * math.pi * 4)))}
    if name == 'nod':
        return {'head': lambda u: dict(nod=_cyc(u, 0.2, [0.020, 0.0]) if u < 1.2 else 0.0, hy=_cyc(u, 0.2, [0.009, 0.0]) if u < 1.2 else 0.0)}
    if name == 'shake':
        return {'head': lambda u: dict(hx=_cyc(u, 0.13, [0.014, 0.0, -0.014, 0.0]), tilt=_cyc(u, 0.13, [-4, 0, 4, 0]))}
    if name == 'shiver':
        return {'free': lambda u: dict(dx=4 * math.sin(u * 55)), 'gface': face('worried')}
    if name == 'slump':
        return {'body': const(slump=0.026, nod=0.014), 'head': const(tilt=5), 'gface': face('sad')}
    if name == 'lean':
        d = -1 if side == 'left' else 1
        return {'body': const(lean=0.022 * d), 'head': const(tilt=6 * d), 'look': lambda u: side}
    if name == 'phone':
        return {side: lambda u: PHONE, other: lambda u: PHONE_AID, 'head': const(tilt=-4, nod=0.012), 'look': lambda u: 'down'}
    if name == 'scroll':
        return {side: lambda u: _cyc(u, 0.34, [PHONE, PHONE, PHONE_B]), other: lambda u: PHONE_AID, 'head': const(tilt=-5, nod=0.014),
                'look': lambda u: _cyc(u, 0.5, ['down_left', 'down', 'down_right'])}
    if name == 'show_phone':
        return dict(one(SHOWPHONE), head=const(tilt=3 if side == 'right' else -3))
    if name in art.HELD:                                  # 'paper' 'envelope' 'cup' 'gift' 'flower': held up in one hand
        pose = A((0.180, -0.578), (0.232, -0.622), (0.10, -1.0), 'fist', 'l_' + name)
        return one(pose)
    if name in ('offer', 'take'):
        return one(OFFER)
    if name == 'mic':
        return one(A((0.128, -0.600), (0.054, -0.668), (-0.22, -1.0), 'fist', 'mic'))
    raise ValueError('unknown action ' + name)


# ================================================================================================ sizes: (height, floor y)
SIZES = {'stand': dict(wide=(700, 960), full=(880, 1000), medium=(1360, 1520), close=(2100, 2180)),
         'stool': dict(wide=(720, 940), full=(900, 990), medium=(1150, 1012), close=(2100, 1823)),
         'floor': dict(wide=(720, 790), full=(800, 850), medium=(1000, 930), close=(1900, 1340))}
SEAT = {'stand': 0.0, 'stool': 0.17, 'floor': 0.345}      # how far above the `feet` point the floor is, in figure heights
SEATS = {  # where the family sits on the mat: (x, floor, h)
    'living_top': dict(bo=(960, 738, 760), me=(500, 848, 800), con=(1420, 848, 800)),
    'living': dict(bo=(960, 800, 820), me=(470, 900, 880), con=(1450, 900, 880))}


# ================================================================================================ an actor
class Actor:
    def __init__(self, shot, who, x, size, floor, h, posture, face, flip, speaks, back, soft, shadow):
        self.shot, self.who, self.x, self.flip, self.back, self.soft = shot, who, x, flip, back, soft
        self.size, self.base_face = size, face
        self.posture0 = posture
        sh, sf = SIZES[posture][size]
        self.h = h or sh
        self.floor = floor if floor is not None else sf
        k = who.get('scale', 1.0)                         # a child: smaller on the same floor (a close-up stays framed)
        if h is None and k != 1.0:
            self.h = self.h * k
            if floor is None and size == 'close':
                self.floor -= (1 - k) * sh * 0.66
        self.shadow = shadow if shadow is not None else size in ('wide', 'full')
        self.segs = []                                    # (channel, t0, t1, fn, priority)
        self.talk = [(shot.t0, 999.0)] if speaks else []
        self.walks, self.jumps, self.postures = [], [], [(shot.t0, posture)]
        self.visible = [shot.t0 - 1, 999.0]
        self.phase = (x % 977) / 977.0
        self._box = None

    # ---------------------------------------------------------- what the actor does
    def do(self, name, t0=None, t1=999.0, side='right', to=None):
        t0 = self.shot.t0 if t0 is None else t0
        for ch, fn in _gesture(name, side, to).items():
            self.segs.append((ch, t0, t1, fn, 1))
        return self

    def face(self, name, t0=None, t1=999.0):
        assert name in FACES, 'unknown face ' + name
        self.segs.append(('face', self.shot.t0 if t0 is None else t0, t1, lambda u: name, 1))
        return self

    def look(self, where, t0=None, t1=999.0):
        self.segs.append(('look', self.shot.t0 if t0 is None else t0, t1, lambda u: where, 1))
        return self

    def say(self, t0=None, t1=999.0, hands=False, side='right'):
        t0 = self.shot.t0 if t0 is None else t0
        self.talk.append((t0, t1))
        if hands:
            for ch, fn in _gesture('explain', side, None).items():
                self.segs.append((ch, t0, t1, fn, 0))      # any action overrides it
        return self

    def walk(self, t0, t1, from_x=None, to_x=None):
        self.walks.append((t0, t1, self.x if from_x is None else from_x, self.x if to_x is None else to_x))
        return self

    def walk_in(self, t0, dur=1.2, side='left'):
        self.visible[0] = t0
        return self.walk(t0, t0 + dur, from_x=-0.22 * self.h if side == 'left' else FW + 0.22 * self.h)

    def walk_out(self, t0, dur=1.2, side='right'):
        self.visible[1] = t0 + dur
        return self.walk(t0, t0 + dur, to_x=-0.22 * self.h if side == 'left' else FW + 0.22 * self.h)

    def jump(self, t0, height=60, dur=0.42):
        self.jumps.append((t0, height, dur))
        return self

    def sit(self, t0, posture='stool'):
        if posture == 'floor' and self.who['_p'].get('floor') == 'hoodie_floor':
            self.shot.sc._art.add('people_art.py')
        self.postures.append((t0, posture))
        return self

    def stand_up(self, t0):
        return self.sit(t0, 'stand')

    def only(self, t0, t1=999.0):
        self.visible = [t0, t1]
        return self

    # ---------------------------------------------------------- state at a moment
    def posture(self, t):
        return ([p for a, p in self._seats() if a <= t + 1e-6] or [self.posture0])[-1]

    def _seats(self):
        return sorted(self.postures, key=lambda p: p[0])      # stable: a sit() at the same time comes after

    def _raw(self, ch, t, default):
        hit = None
        for c, a, b, fn, pr in self.segs:
            if c == ch and a <= t + 1e-6 < b and (hit is None or (pr, a) >= hit[0]):
                hit = ((pr, a), fn)
        if hit is None:
            return default
        v = hit[1](max(0.0, t - hit[0][1]))
        return default if v is None else v

    def _blend(self, ch, t):
        """(before, after, u): the value moving from what it was before the last change"""
        cuts = [c for s in self.segs if s[0] == ch for c in (s[1], s[2]) if self.shot.t0 + 0.02 < c <= t + 1e-6]
        if not cuts or t - max(cuts) >= TR:
            return None, 1.0
        tc = max(cuts)
        return tc - 0.002, ease((math.floor((t - tc) / TR * 3) + 1) / 4.0)

    def _arm(self, side, t):
        idle = IDLE[self.posture(t)]
        now = self._raw(side, t, idle)
        walking = self._walking(t)
        if walking:
            swing = 1 if int((t - walking[0]) / 0.17) % 4 < 2 else -1
            sgn = 1 if side == 'right' else -1
            if now == idle:
                now = A(idle[0], (idle[1][0] + 0.022 * swing * sgn, idle[1][1] - 0.008), idle[2], idle[3])
        tb, u = self._blend(side, t)
        if tb is None:
            return now
        was = self._raw(side, tb, idle)
        mixv = lambda a, b: tuple(x + (y - x) * u for x, y in zip(a, b))
        last = now if u >= 0.5 else was
        return A(mixv(was[0], now[0]), mixv(was[1], now[1]), mixv(was[2], now[2]), last[3], last[4])

    def _nums(self, ch, t, keys):
        now = self._raw(ch, t, {})
        tb, u = self._blend(ch, t)
        was = self._raw(ch, tb, {}) if tb is not None else now
        return {n: was.get(n, 0.0) + (now.get(n, 0.0) - was.get(n, 0.0)) * u for n in keys}

    def _walking(self, t):
        for a, b, x0, x1 in self.walks:
            if a <= t < b:
                return a, b, x0, x1
        return None

    def x_at(self, t):
        x = self.x
        for a, b, x0, x1 in sorted(self.walks):
            if t < a:
                return x0 if a == min(w[0] for w in self.walks) else x
            x = x0 + (x1 - x0) * min(1.0, (t - a) / (b - a))
        return x

    def speaking(self, t):
        return any(a <= t < b for a, b in self.talk)

    def shown(self, t):
        return self.visible[0] <= t < self.visible[1]

    def pose(self, f, T):
        """(the act dict, costume) of frame f: drawn on twos, rounded so that frames that look alike share a drawing"""
        t = (f - f % 2) / FPS
        t = max(t, self.shot.t0)
        head = self._nums('head', t, ('tilt', 'nod', 'hx', 'hy'))
        body = self._nums('body', t, ('slump', 'lean', 'nod'))
        name = self._raw('face', t, None) or self._raw('gface', t, None) or self.base_face
        eye, mouth, br, bl, extra = FACES[name]
        look = self._raw('look', t, None)
        look = LOOKS[look] if isinstance(look, str) else look or extra.get('look', (0.0, 0.0))
        walking = self._walking(t)
        if walking:
            look = (1.0 if walking[3] > walking[2] else -1.0, 0.0)
        tilt, hy = head['tilt'], head['hy']
        lv = T.level(f) if self.speaking(t) else 0.0
        if lv >= 0.16:
            mouth = 'm1' if lv < 0.45 else ('mo' if ((f - f % 2) // 4) % 3 == 1 else 'm2')
            hy += 0.003 if lv < 0.45 else 0.006
        if self.speaking(t):
            tilt += 1.5 if (t + self.phase) % 2.8 < 1.4 else -1.5
        if eye == 'open' and lv < 0.16 and (t + self.phase * 3.1) % 3.1 < 0.13:
            eye = 'shut'
        posture = self.posture(t)
        stance = 'even'
        if walking and posture == 'stand':
            stance = ['step_a', 'even', 'step_b', 'even'][int((t - walking[0]) / 0.17) % 4]

        def arm(side):
            E, W, ax, hand, hold = self._arm(side, t)
            d = dict(like='hang2', E=[kit.q(v) for v in E], W=[kit.q(v) for v in W], ax=[kit.q(v, 0.05) for v in ax], hand=hand)
            if hold:
                d['hold'] = hold
            return d
        r, l = arm('right' if self.flip else 'left'), arm('left' if self.flip else 'right')
        sgn = -1.0 if self.flip else 1.0
        act = dict(eye=eye, mouth=mouth, look=[kit.q(look[0] * sgn, 0.1), kit.q(look[1], 0.1)], brow=[br, bl],
                   tilt=round(kit.q(tilt * sgn, 0.5), 1), nod=kit.q(head['nod'] + body['nod']), slump=kit.q(body['slump']),
                   lean=kit.q(body['lean'] * sgn), head=[kit.q(head['hx'] * sgn), kit.q(hy)], stance=stance, r=r, l=l)
        if extra.get('pale'):
            act['pale'] = extra['pale']
        if self.back:
            act['back'] = True
        return act, self.who['_p'][posture]

    def _half(self):
        """half the width of the stage box drawn round the figure, in heights: wide enough for every pose used"""
        if self._box is None:
            reach = 0.0
            for c, a, b, fn, pr in self.segs:
                if c in ('left', 'right'):
                    for i in range(8):
                        v = fn(i * 0.2)
                        if v:
                            reach = max(reach, abs(v[1][0]))
            self._box = max(0.27 if self.size == 'close' else 0.31, reach + 0.085)
        return self._box

    def spec(self, f, T):
        act, costume = self.pose(f, T)
        t = max((f - f % 2) / FPS, self.shot.t0)
        h = self.h
        feet_y = self.floor + SEAT[self.posture(t)] * h
        half = self._half() * h
        x0, x1 = self.x - half, self.x + half
        if not self.walks:
            x0, x1 = max(x0, -60), min(x1, 1980)
        box = [int(x0), int(max(-60, feet_y - 1.09 * h)), int(x1), int(min(1180, feet_y + 0.05 * h))]
        who = {k: v for k, v in self.who.items() if k != '_p'}
        who['costume'] = costume
        return kit.person(who, act, h, box, (self.x, round(feet_y, 1)), self.shot.s)

    def free(self, f):
        """how the whole drawing moves this frame (no new drawing): breathing, bobbing, jumps, walking, rising"""
        t = f / FPS
        dx = dy = rot = 0.0
        sx = sy = 1.0
        b = math.sin(2 * math.pi * (t / 2.7 + self.phase))
        sy *= 1 + 0.0045 * b
        sx *= 1 - 0.0018 * b
        rot += 0.22 * math.sin(2 * math.pi * (t / 4.6 + self.phase))
        for c, a, z, fn, pr in self.segs:
            if c == 'free' and a <= t < z:
                v = fn(t - a)
                dx += v.get('dx', 0); dy += v.get('dy', 0); rot += v.get('rot', 0); sx *= v.get('sx', 1); sy *= v.get('sy', 1)
        for a, height, dur in self.jumps:
            if a <= t < a + dur:
                dy -= height * math.sin(math.pi * (t - a) / dur)
            elif a + dur <= t < a + dur + 0.2:
                sy *= 1 - 0.028 * math.sin(math.pi * (t - a - dur) / 0.2)
        walking = self._walking(t)
        dx += self.x_at(t) - self.x
        if walking:
            dy -= 11 * abs(math.sin(math.pi * (t - walking[0]) / 0.34))
        seats = self._seats()
        for (_, prev), (a, p) in zip(seats, seats[1:]):              # rising from a seat / settling into it
            if a <= self.shot.t0 + 0.05:
                continue
            if a <= t < a + 0.3:
                dy += (SEAT[prev] - SEAT[p]) * self.h * 0.55 * (1 - ease((t - a) / 0.3)) * (1 if SEAT[prev] > SEAT[p] else 0.5)
            elif a - 0.15 <= t < a:
                sy *= 1 - 0.03 * ease((t - a + 0.15) / 0.15)
        return dx, dy, rot, sx, sy

    # ---------------------------------------------------------- places on the figure (stage px)
    def head(self, t=None):
        t = self.shot.t0 if t is None else t
        feet_y = self.floor + SEAT[self.posture(t)] * self.h
        return self.x_at(t), feet_y - 0.84 * self.h

    def hand(self, side, t):
        """the wrist on the viewer's `side` at time t"""
        E, W, ax, hand, hold = self._arm(side, t)
        s = 1 if side == 'right' else -1
        spec = dict(like='hang2', E=list(E), W=list(W), ax=list(ax), hand=hand)
        w = P.arm_joints(P.BUILDS[self.who['build']], spec, s)['W']
        dx, dy, rot, sx, sy = self.free(int(t * FPS))
        feet_y = self.floor + SEAT[self.posture(t)] * self.h
        return self.x + float(w[0]) * self.h + dx, feet_y + float(w[1]) * self.h + dy

    def draw(self, img, m, f, T):
        t = f / FPS
        if not self.shown(t):
            return img
        spec, shot = self.spec(f, T), self.shot
        if kit._CHECK is not None:
            assert kit.person_path(m, spec) in kit._CHECK, 'frame() asks for a drawing that poses() did not list'
            return img
        dx, dy, rot, sx, sy = self.free(f)
        fx, fy = spec['feet']
        if self.shadow:
            s = shot.s
            over = img.copy()
            cv2.ellipse(over, (int((fx + dx) * s), int((self.floor + 4) * s)), (int(0.17 * self.h * s), int(0.026 * self.h * s)), 0, 0,
                        360, (40, 50, 80), -1, cv2.LINE_AA)
            cv2.addWeighted(over, 0.22, img, 0.78, 0, dst=img)
        lay = kit._load(kit.make_person(m, spec))
        if self.soft:
            lay = cv2.GaussianBlur(lay, (0, 0), self.soft)
        ss = spec['s']
        bx, by = spec['box'][0], spec['box'][1]
        to_stage = np.array([[1 / ss, 0, bx], [0, 1 / ss, by], [0, 0, 1.0]])
        if self.flip:
            to_stage = np.array([[-1, 0, 2 * fx], [0, 1, 0], [0, 0, 1.0]]) @ to_stage
        c, s_ = math.cos(math.radians(rot)), math.sin(math.radians(rot))
        move = (np.array([[1, 0, fx + dx], [0, 1, fy + dy], [0, 0, 1.0]]) @ np.array([[c, -s_, 0], [s_, c, 0], [0, 0, 1.0]])
                @ np.diag([sx, sy, 1.0]) @ np.array([[1, 0, -fx], [0, 1, -fy], [0, 0, 1.0]]))
        M = np.diag([shot.s, shot.s, 1.0]) @ move @ to_stage
        return kit.blit(img, lay, M[:2])


# ================================================================================================ pictures for overlays
_keep = {}


def _cached(key, fn):
    if key not in _keep:
        _keep[key] = fn()
    return _keep[key]


INK = '#3a2620'


def item(kind, size=120):
    """a small thing as a picture (PIL RGBA): phone envelope paper gift cup heart lock star bulb check cross money cake"""
    def make():
        n = 400
        im = Image.new('RGBA', (n, n), (0, 0, 0, 0))
        d = ImageDraw.Draw(im)
        box = lambda xy, fill, r=24, w=14: d.rounded_rectangle(xy, radius=r, fill=fill, outline=INK, width=w)
        poly = lambda pts, fill, w=14: (d.polygon(pts, fill=fill), d.line(pts + pts[:2], fill=INK, width=w, joint='curve'))
        if kind == 'phone':
            box([110, 30, 290, 370], '#2b2c36', 36); box([130, 62, 270, 334], '#fbfaf7', 10, 4)
            d.rectangle([132, 64, 268, 110], fill='#d9342b')
            for y in (150, 205, 260):
                d.ellipse([146, y, 170, y + 24], fill='#d9342b'); d.rectangle([182, y + 6, 254, y + 18], fill='#c5c8cf')
        elif kind == 'envelope':
            box([30, 100, 370, 300], '#c9453a'); d.line([(40, 110), (200, 220), (360, 110)], fill=INK, width=12)
            d.ellipse([168, 188, 232, 252], fill='#f3d27a', outline=INK, width=8)
        elif kind == 'paper':
            box([90, 30, 310, 370], '#fdfbf3', 10); d.rectangle([122, 70, 240, 100], fill='#d9342b')
            for y in range(140, 330, 42):
                d.line([(122, y), (278, y)], fill='#8f8a84', width=12)
        elif kind == 'gift':
            box([60, 150, 340, 370], '#e2736a'); box([45, 110, 355, 175], '#e2736a', 16); d.rectangle([180, 112, 220, 366], fill='#f3d27a')
            d.ellipse([105, 40, 200, 115], fill='#f3d27a', outline=INK, width=12); d.ellipse([200, 40, 295, 115], fill='#f3d27a', outline=INK, width=12)
        elif kind == 'cup':
            poly([(100, 80), (300, 80), (270, 360), (130, 360)], '#cfe6ee'); d.polygon([(115, 160), (285, 160), (265, 345), (135, 345)], fill='#d59a3c')
        elif kind == 'heart':
            poly([(200, 360), (50, 200), (40, 130), (80, 72), (140, 62), (200, 120), (260, 62), (320, 72), (360, 130), (350, 200)], '#e8535f')
        elif kind == 'lock':
            d.arc([110, 40, 290, 240], 180, 340, fill=INK, width=46); box([80, 170, 320, 370], '#f2c14e', 30)
            d.ellipse([176, 232, 224, 280], fill=INK); d.rectangle([190, 270, 210, 320], fill=INK)
        elif kind == 'star':
            poly([(200 + r * math.cos(a), 205 + r * math.sin(a)) for r, a in
                  [(180 if i % 2 == 0 else 78, -math.pi / 2 + i * math.pi / 5) for i in range(10)]], '#ffd23f')
        elif kind == 'bulb':
            d.ellipse([90, 40, 310, 260], fill='#ffd23f', outline=INK, width=14); box([150, 250, 250, 350], '#c9ccd2', 14)
        elif kind == 'check':
            d.ellipse([30, 30, 370, 370], fill='#5e9e5a', outline=INK, width=16); d.line([(105, 205), (175, 275), (300, 135)], fill='white', width=50, joint='curve')
        elif kind == 'cross':
            d.ellipse([30, 30, 370, 370], fill='#d9342b', outline=INK, width=16)
            d.line([(128, 128), (272, 272)], fill='white', width=50); d.line([(272, 128), (128, 272)], fill='white', width=50)
        elif kind == 'money':
            for y in (130, 100, 70):
                box([40, y + 40, 360, y + 200], '#9fce8a', 12, 10)
            d.ellipse([150, 140, 250, 240], fill='#e8f4dd', outline=INK, width=8)
        elif kind == 'cake':
            box([60, 190, 340, 360], '#f6c6d3'); box([60, 160, 340, 220], '#fdfbf5', 26)
            d.rectangle([188, 70, 212, 160], fill='#7aa6d8', outline=INK, width=6); d.ellipse([180, 30, 220, 82], fill='#ffb13d', outline=INK, width=6)
        else:
            raise ValueError('unknown item ' + kind)
        return im
    return _cached(('item', kind, size), lambda: _cached(('raw', kind), make).resize((size, size), Image.LANCZOS))


def app_screen(name, rows, highlight=None, title='HỒ SƠ', section='Lịch sử', shown=99, w=456, h=1010, k=S):
    """the film's phone app as a picture (w×h stage px drawn at scale k): red header with the open lock, a blurred face, the
    name, rows of dates; `highlight` = row index lit yellow; `shown` rows visible"""
    def make():
        im = Image.new('RGBA', (int(w * k), int(h * k)), (0, 0, 0, 0))
        d = ImageDraw.Draw(im)
        F = lambda px: kit.F_BIG(px * k)
        R = lambda box, **kw: d.rounded_rectangle([v * k for v in box], **{n: v if n in ('fill', 'outline') else int(v * k) for n, v in kw.items()})
        R((0, 0, w - 1, h - 1), radius=56, fill='#fbfaf7')
        R((0, 0, w - 1, 150), radius=56, fill='#d9342b')
        d.rectangle([0, 90 * k, im.width - 1, 150 * k], fill='#d9342b')
        lockim = Image.new('RGBA', (int(150 * a10.S), int(150 * a10.S)), (0, 0, 0, 0))
        import shared10 as s10
        s10.lock(ImageDraw.Draw(lockim), 75, 78, 0.9, '#ffffff', '#d9342b')
        im.alpha_composite(lockim.resize((int(150 * k), int(150 * k)), Image.LANCZOS), (int(2 * k), int(8 * k)))
        d.text((144 * k, 90 * k), title, font=F(52), anchor='lm', fill='#ffffff')
        d.ellipse([34 * k, 178 * k, 184 * k, 328 * k], fill='#8fc0ea', outline='#2b2b34', width=int(6 * k))
        d.ellipse([78 * k, 206 * k, 140 * k, 268 * k], fill='#f2c6a8')
        d.pieslice([76 * k, 198 * k, 142 * k, 256 * k], 180, 360, fill='#2b2423')
        d.pieslice([62 * k, 270 * k, 156 * k, 368 * k], 230, 310, fill='#2f5e9e')
        size = 80
        while d.textlength(name, font=F(size)) > (w - 232) * k and size > 30:
            size -= 4
        d.text((208 * k, 252 * k), name, font=F(size), anchor='lm', fill='#2b1a14')
        d.text((34 * k, 390 * k), section, font=F(46), anchor='lm', fill='#2b2b34')
        d.line([(24 * k, 432 * k), ((w - 24) * k, 432 * k)], fill='#d9342b', width=int(5 * k))
        for i, row in enumerate(rows[:shown]):
            y = 500 + i * 126
            lit = i == highlight
            if lit:
                R((14, y - 56, w - 14, y + 62), radius=26, fill='#ffe9a3', outline='#e0a92c', width=6)
            text, sub = (row, None) if isinstance(row, str) else row
            d.ellipse([34 * k, (y - 24) * k, 62 * k, (y + 4) * k], fill='#d9342b')
            size = 40
            while d.textlength(text, font=F(size)) > (w - 108) * k and size > 22:
                size -= 2
            d.text((82 * k, (y - 10) * k), text, font=F(size), anchor='lm', fill='#2b1a14' if lit else '#5b5a60')
            if sub:
                R((82, y + 18, 82 + 30 + d.textlength(sub, font=F(28)) / k, y + 56), radius=19, fill='#d9342b')
                d.text((97 * k, (y + 37) * k), sub, font=F(28), anchor='lm', fill='#ffffff')
            else:
                R((82, y + 22, 82 + 190 + (i * 67) % 130, y + 38), radius=8, fill='#d5d8de')
        return im
    return _cached(('app', name, tuple(rows), highlight, title, section, shown, w, h, k), make)


def _text_card(text, size, ink, fill, edge, pad=30, radius=30):
    def make():
        font = kit.F_BIG(size)
        lines = text.split('\n')
        d = ImageDraw.Draw(Image.new('RGBA', (8, 8)))
        wd = int(max(d.textlength(t, font=font) for t in lines) + pad * 2)
        hh = int(len(lines) * size * 1.3 + pad * 1.4)
        im = Image.new('RGBA', (wd + 24, hh + 24), (0, 0, 0, 0))
        d = ImageDraw.Draw(im)
        d.rounded_rectangle([18, 20, wd + 18, hh + 20], radius=radius, fill=(60, 30, 20, 90))
        d.rounded_rectangle([6, 6, wd + 6, hh + 6], radius=radius, fill=fill, outline=edge, width=8)
        for i, t in enumerate(lines):
            d.text((wd / 2 + 6, 6 + pad * 0.7 + size * 1.3 * (i + 0.5)), t, font=font, anchor='mm', fill=ink)
        return im
    return _cached(('card', text, size, ink, fill, edge, pad, radius), make)


def _bubble(text, size, tail):
    """(picture, the point of it that is its centre): a white speech bubble, its tail toward `tail` ((dx, dy) from the centre)"""
    def make():
        font = kit.F_BIG(size)
        lines = text.split('\n')
        d = ImageDraw.Draw(Image.new('RGBA', (8, 8)))
        wd = int(max(d.textlength(t, font=font) for t in lines) + size * 1.6)
        hh = int(len(lines) * size * 1.3 + size * 1.1)
        tx, ty = tail if tail else (0, hh * 0.5 + size * 1.4)
        W2, H2 = int(max(wd / 2, abs(tx)) + 20), int(max(hh / 2, abs(ty)) + 20)
        im = Image.new('RGBA', (W2 * 2, H2 * 2), (0, 0, 0, 0))
        d = ImageDraw.Draw(im)
        ang = math.atan2(ty, tx)
        base = [(W2 + math.cos(ang + s) * wd * 0.20, H2 + math.sin(ang + s) * hh * 0.34) for s in (-0.9, 0.9)]
        tip = (W2 + tx, H2 + ty)
        d.polygon([base[0], tip, base[1]], fill='white')
        d.line([base[0], tip, base[1]], fill=INK, width=8, joint='curve')
        d.rounded_rectangle([W2 - wd / 2, H2 - hh / 2, W2 + wd / 2, H2 + hh / 2], radius=min(hh / 2, size * 1.2), fill='white',
                            outline=INK, width=8)
        d.polygon([(base[0][0], base[0][1]), (W2 + tx * 0.62, H2 + ty * 0.62), (base[1][0], base[1][1])], fill='white')
        for i, t in enumerate(lines):
            d.text((W2, H2 - hh / 2 + size * 0.55 + size * 1.3 * (i + 0.5)), t, font=font, anchor='mm', fill=INK)
        return im
    return _cached(('bubble', text, size, tail), make)


def _fade_stamp(img, im, x, y, k, deg, alpha):
    if alpha < 0.999:
        im = im.copy()
        im.putalpha(im.getchannel('A').point(lambda v: int(v * alpha)))
    kit.stamp_on(img, im, x, y, k, deg)


def _emote(img, kind, x, y, u, s, k):
    """the little signs over a head, drawn at working scale s; (x, y) stage, u seconds since it came, k size"""
    z = s * k * kit.pop(u + 0.0, 0.0, 0.16)
    X, Y = x * s, y * s
    dark, white = (20, 26, 43), (240, 250, 255)
    pt = lambda dx, dy: (int(X + dx * z), int(Y + dy * z))

    def ln(a, b, col, w):
        cv2.line(img, pt(*a), pt(*b), white, int((w + 9) * z), cv2.LINE_AA)
        cv2.line(img, pt(*a), pt(*b), col, int(w * z), cv2.LINE_AA)
    if kind in ('?', '!', '?!', '...', 'zzz', '!!'):
        colour = {'?': '#3f6fb8', '!': '#c9453a', '?!': '#c9453a', '...': '#3a2620', 'zzz': '#3f6fb8', '!!': '#c9453a'}[kind]
        im = _cached(('em', kind), lambda: kit.words(kind, kit.F_BIG(150), colour, '#fff6dc', 14))
        kit.stamp_on(img, im, X, Y - 6 * s * math.sin(u * 5), z / 1.0 * 0.9, -8 + 4 * math.sin(u * 6))
    elif kind == 'sweat':
        dy = 30 * ease(min(u / 1.2, 1))
        pts = np.int32([pt(0, -34 + dy), pt(15, -4 + dy), pt(12, 12 + dy), pt(0, 18 + dy), pt(-12, 12 + dy), pt(-15, -4 + dy)])
        cv2.fillPoly(img, [pts], (245, 226, 190), cv2.LINE_AA)
        cv2.polylines(img, [pts], True, dark, int(5 * z), cv2.LINE_AA)
    elif kind == 'anger':
        p = 1 + 0.15 * math.sin(u * 14)
        for a, b in (((-34, -8), (-8, -8)), ((-8, -34), (-8, -8)), ((34, -8), (8, -8)), ((8, -34), (8, -8)), ((-34, 8), (-8, 8)),
                     ((-8, 34), (-8, 8)), ((34, 8), (8, 8)), ((8, 34), (8, 8))):
            ln((a[0] * p, a[1] * p), (b[0] * p, b[1] * p), (50, 60, 210), 10)
    elif kind == 'shock':
        for a in (-150, -120, -90, -60, -30):
            r = math.radians(a)
            ln((70 * math.cos(r), 70 * math.sin(r)), ((112 + 14 * math.sin(u * 20)) * math.cos(r), (112 + 14 * math.sin(u * 20)) * math.sin(r)), dark, 9)
    elif kind in ('hearts', 'notes', 'sparkle', 'stars'):
        for i in range(3):
            g = (u * 0.7 + i / 3.0) % 1.0
            px, py = (i - 1) * 62 + 14 * math.sin(g * 8 + i), 30 - 120 * g
            a = min(1.0, 3 * (1 - g))
            if kind in ('hearts', 'stars'):
                kit.stamp_on(img, item('heart' if kind == 'hearts' else 'star', int(52 * a) + 8), *pt(px, py), z, 10 * math.sin(u * 4 + i))
            elif kind == 'notes':
                cv2.ellipse(img, pt(px, py), (int(13 * z), int(10 * z)), -20, 0, 360, dark, -1, cv2.LINE_AA)
                ln((px + 11, py - 2), (px + 11, py - 48), dark, 6)
                ln((px + 11, py - 48), (px + 28, py - 34), dark, 6)
            else:
                r = 24 * math.sin(math.pi * g)
                ln((px - r, py), (px + r, py), (60, 190, 255), 7)
                ln((px, py - r), (px, py + r), (60, 190, 255), 7)
    elif kind == 'tears':
        for i in range(4):
            g = (u * 1.3 + i / 4.0) % 1.0
            side = -1 if i % 2 else 1
            cv2.ellipse(img, pt(side * (38 + 60 * g), 20 + 110 * g * g), (int(9 * z), int(14 * z)), -side * 30, 0, 360, (240, 200, 130), -1, cv2.LINE_AA)
    else:
        raise ValueError('unknown emote ' + kind)


# ================================================================================================ a shot
ART_BG = {'study': ('study_art', 'room'), 'cafe': ('shared10_art', 'cafe'), 'cafe_close': ('shared10_art', 'cafe_close'),
          'office': ('shared10_art', 'office'), 'office_close': ('shared10_art', 'office_close'), 'street': ('shared7_art', 'street'),
          'alley': ('shared8_art', 'alley')}
FANS = {'living': (170, 440, 0.82), 'living_top': (215, 430, 0.95)}
AIM = {'wide': (CX, CY + 20), 'full': (CX, CY + 20), 'medium': (CX, CY - 20), 'close': (CX, CY - 70)}


def room(*items, **colours):
    """a plain room of your own: room((fn, x, y, ...), ..., wall='#..', floor='#..', floor_y=760). fn draws with c first."""
    def bg_room(c):
        art.room_shell(c, **colours)
        for fn, *args in items:
            fn(c, *args)
    bg_room.__name__ = 'room_' + hashlib.md5(repr(([(f.__name__, a) for f, *a in items], colours)).encode()).hexdigest()[:6]
    return bg_room


class Shot:
    def __init__(self, sc, t0, bg, framing, soft, fan, focus):
        self.sc, self.t0, self.framing, self.focus = sc, t0, framing, focus
        self.kind = bg if isinstance(bg, str) else None
        self.t1 = sc.dur
        self.s = 2.0 if framing == 'close' else 1.25
        self.items, self.over, self.actors = [], [], []
        self.zoom, self.aim = (1.0, 1.05), (AIM[framing], AIM[framing])
        self.punches, self.shakes = [], []
        self.studio = bg == 'studio'
        self.flat = None
        self.soft = soft if soft is not None else {'wide': 0.0, 'full': 0.0, 'medium': 1.2, 'close': 4.5}[framing]
        self.bgname = None
        if isinstance(bg, str) and bg.startswith('#'):
            self.flat = tuple(int(bg[i:i + 2], 16) for i in (5, 3, 1))
        elif not self.studio:
            if bg in ('living', 'living_top'):
                self.bgname = sc._bg(fam.room_mid if bg == 'living' else fam.room_wide)
            elif isinstance(bg, str):
                mod, fn = ART_BG[bg]
                sc._art.add(mod + '.py')
                self.bgname = sc._bg(getattr(__import__(mod), fn))
            else:
                self.bgname = sc._bg(bg)
            if fan is None:
                fan = FANS.get(bg)
        if fan:
            self.fan(*fan)

    # ---------------------------------------------------------- people and things, drawn in the order added
    def actor(self, who, x=CX, size=None, floor=None, h=None, posture=None, face='neutral', flip=False, speaks=False, back=False,
              soft=0.0, shadow=None):
        posture = posture or ('floor' if self.kind in FANS and who['_p'].get('floor', '').startswith('f_') else 'stand')
        if 'px' in who or back or (posture == 'floor' and who['_p'].get('floor') == 'hoodie_floor'):
            self.sc._art.add('people_art.py')             # editing it redraws these people
        a = Actor(self, who, x, size or self.framing, floor, h, posture, face, flip, speaks, back, soft, shadow)
        self.actors.append(a)
        self.items.append(lambda img, m, f, T: a.draw(img, m, f, T))
        return a

    def family(self, who, seat, **kw):
        """a member of the family on their place at the mat (bg 'living' or 'living_top'); seat 'bo' 'me' 'con'"""
        table = SEATS['living_top' if self.kind == 'living_top' else 'living']
        x, floor, h = table[seat]
        kw.setdefault('h', h)
        kw.setdefault('floor', floor)
        return self.actor(who, x, posture='floor', **kw)

    def layer(self, fn, dx=0.0, dy=0.0, k=1.0, deg=0.0, about=(CX, CY), t0=None, t1=999.0, anim=None):
        """a see-through drawing fn(c) over what was added before; anim(t) -> dict(dx, dy, k, deg) moves it"""
        name = self.sc._layer(fn)

        def draw(img, m, f, T):
            t = f / FPS
            if (t0 is None or t >= t0) and t < t1:
                v = dict(dx=dx, dy=dy, k=k, deg=deg)
                if anim:
                    v.update(anim(t))
                kit.layer(img, m, name, dx=v['dx'], dy=v['dy'], k_=v['k'], deg=v['deg'], about=about, s=self.s)
            return img
        self.items.append(draw)
        return self

    def draw(self, fn):
        """anything of your own on the working canvas: fn(img, t, s) with s = working px per stage px"""
        def d(img, m, f, T):
            out = fn(img, f / FPS, self.s)
            return img if out is None else out
        self.items.append(d)
        return self

    def fan(self, x, y, k=1.0):
        for n, fn in fam.FAN_LAYERS.items():
            self.sc.LAYERS[n] = fn

        def draw(img, m, f, T):
            fam.fan(img, m, f, x, y, k, s=self.s)
            return img
        self.items.append(draw)
        return self

    def steam(self, x, y, k=1.0):
        return self.draw(lambda img, t, s: fam.steam(img, x, y, t, s=s, k_=k))

    def stamp(self, pic, x, y, t=None, until=999.0, deg=0.0, k=1.0, sfx=None, over=False, float_=0.0):
        """a PIL picture centred at (x, y); it comes in at t. over=True: on the screen, above the camera"""
        t = self.t0 if t is None else t
        if sfx:
            self.sc.sound(t, sfx)

        def draw(img, m, f, T):
            now = f / FPS
            if t <= now < until:
                sc_ = 1.0 if over else self.s
                p = kit.pop(now, t, 0.2) if t > self.t0 else 1.0
                a = min(1.0, (now - t) / 0.12) if t > self.t0 else 1.0
                yy = y + float_ * math.sin((now - t) * 3.2)
                _fade_stamp(img, pic, x * sc_, yy * sc_, k * p * (1 if over else self.s), deg, a)
            return img
        (self.over if over else self.items).append(draw)
        return self

    def carry(self, pic, actor, side='right', t0=None, t1=999.0, dx=0.0, dy=-0.04):
        """a picture that follows the actor's hand; dx, dy in figure heights from the wrist"""
        def draw(img, m, f, T):
            now = f / FPS
            if (t0 is None or now >= t0) and now < t1 and actor.shown(now):
                x, y = actor.hand(side, (f - f % 2) / FPS)
                kit.stamp_on(img, pic, (x + dx * actor.h) * self.s, (y + dy * actor.h) * self.s, self.s, 0)
            return img
        self.items.append(draw)
        return self

    def hand_over(self, pic, giver, taker, t, dur=0.45):
        """the giver holds it out, at t it crosses to the taker's hand; both reach toward each other"""
        g = 'right' if taker.x > giver.x else 'left'
        r = 'left' if g == 'right' else 'right'
        giver.do('offer', max(self.t0, t - 0.55), t + dur + 0.25, side=g)
        taker.do('take', max(self.t0, t - 0.15), side=r)

        def draw(img, m, f, T):
            now = f / FPS
            u = ease((now - t) / dur)
            t2 = (f - f % 2) / FPS
            ax, ay = giver.hand(g, t2)
            bx, by = taker.hand(r, t2)
            x = ax + (bx - ax) * u
            y = ay + (by - ay) * u - 90 * math.sin(math.pi * u) - 0.035 * giver.h
            kit.stamp_on(img, pic, x * self.s, y * self.s, self.s, 12 * math.sin(math.pi * u))
            return img
        self.items.append(draw)
        return self

    def emote(self, kind, t, at=None, until=None, size=1.0, sfx=None):
        """'?' '!' '?!' '!!' '...' 'zzz' 'sweat' 'anger' 'shock' 'hearts' 'notes' 'sparkle' 'stars' 'tears'.
        at = an actor (over its head) or (x, y)"""
        until = until or t + 1.4
        if sfx:
            self.sc.sound(t, sfx)

        def draw(img, m, f, T):
            now = f / FPS
            if t <= now < until:
                if isinstance(at, Actor):
                    hx, hy = at.head(now)
                    off = dict(sweat=(0.095, -0.03), anger=(0.09, -0.11), shock=(0, -0.05), tears=(0, -0.01))
                    ox, oy = off.get(kind, (0.11, -0.13))
                    x, y = hx + ox * at.h, max(90, hy + oy * at.h)
                    k = size * min(1.6, at.h / 900)
                else:
                    x, y = at or (960, 200)
                    k = size
                _emote(img, kind, x, y, now - t, self.s, k)
            return img
        self.items.append(draw)
        return self

    # ---------------------------------------------------------- words on the screen (not zoomed by the camera)
    def title(self, text, t, at=(1500, 330), size=100, colour='#ffd23f', edge='#6b3a1c', deg=4, until=999.0, sfx='pop'):
        pic = _cached(('title', text, size, colour, edge), lambda: kit.words(text, kit.F_BIG(size), colour, edge, max(8, size // 8)))
        return self.stamp(pic, at[0], at[1], t, until, deg, sfx=sfx, over=True, float_=4)

    def card(self, text, t, at=(1500, 330), size=54, deg=-3, until=999.0, ink='#a8402c', fill='#fbf1d8', sfx='pop'):
        return self.stamp(_text_card(text, size, ink, fill, '#a8402c'), at[0], at[1], t, until, deg, sfx=sfx, over=True, float_=4)

    def bubble(self, text, t, at, tail=None, size=50, until=999.0, sfx='pop'):
        """a speech bubble centred at `at`; tail = the screen point it points to (the speaker's mouth side)"""
        rel = (int(tail[0] - at[0]), int(tail[1] - at[1])) if tail else None
        return self.stamp(_bubble(text, size, rel), at[0], at[1], t, until, 0, sfx=sfx, over=True)

    def chapter(self, text, t=None, until=999.0, sfx='whoosh'):
        """the small chapter card, top left ('\\n' for two lines)"""
        t = self.t0 + 0.15 if t is None else t
        pic = _text_card(text, 34, '#ffffff', '#a8402c', '#fff6dc', 26, 18)
        if sfx:
            self.sc.sound(t, sfx)

        def draw(img, m, f, T):
            now = f / FPS
            if t <= now < until:
                u = ease((now - t) / 0.3)
                kit.stamp_on(img, pic, 30 + pic.width / 2 - (pic.width + 60) * (1 - u), 34 + pic.height / 2, 1.0, 0)
            return img
        self.over.append(draw)
        return self

    def bar(self, label, t0, t1, at=(1400, 300), to=0.99, colour='#3f9e5a', until=999.0, sfx=None):
        """a loading bar filling from t0 to t1, its percent beside the label"""
        if sfx:
            self.sc.sound(t0, sfx)

        def draw(img, m, f, T):
            now = f / FPS
            if t0 <= now < until:
                p = to * ease((now - t0) / max(0.01, t1 - t0))
                im = Image.new('RGBA', (640, 170), (0, 0, 0, 0))
                d = ImageDraw.Draw(im)
                d.rounded_rectangle([6, 6, 634, 164], radius=30, fill='#fdfbf5', outline=INK, width=8)
                d.text((320, 52), f'{label} {int(p * 100)}%', font=kit.F_BIG(32), anchor='mm', fill=INK)
                d.rounded_rectangle([40, 96, 600, 132], radius=18, fill='#e3e1db', outline=INK, width=5)
                d.rounded_rectangle([45, 101, 45 + max(26, 550 * p), 127], radius=13, fill=colour)
                kit.stamp_on(img, im, at[0], at[1], kit.pop(now, t0), 0)
            return img
        self.over.append(draw)
        return self

    # ---------------------------------------------------------- the camera
    def camera(self, zoom=(1.0, 1.05), aim=None, to=None):
        """zoom (start, end) over the shot; aim = stage point kept in view, `to` = where it pans to"""
        self.zoom = zoom if isinstance(zoom, tuple) else (zoom, zoom)
        aim = aim or AIM[self.framing]
        self.aim = (aim, to or aim)
        return self

    def punch(self, t, amount=0.14, aim=None, sfx=None):
        self.punches.append((t, amount, aim))
        if sfx:
            self.sc.sound(t, sfx)
        return self

    def shake(self, t, amp=12, dur=0.25, sfx=None):
        self.shakes.append((t, amp, dur))
        if sfx:
            self.sc.sound(t, sfx)
        return self

    # ---------------------------------------------------------- composing
    def _background(self, m, f):
        if self.studio:
            return kit.room(f, 'close' if self.s == 2.0 else 'medium')
        if self.flat:
            return np.full((int(FH * self.s), int(FW * self.s), 3), self.flat, np.float32)
        key = ('bg', m.__name__, self.bgname, self.s, self.soft, self.focus)
        if key not in _keep:
            img = kit.bg(m, self.bgname)
            if self.s == 2.0:                                  # an area of the room round `focus`, out of focus
                wd = min(1300, FW)
                x0 = min(max(self.focus[0] - wd / 2, 0), FW - wd)
                y0 = min(max(self.focus[1] - wd * FH / FW / 2, 0), FH - wd * FH / FW)
                hw = FW // 2
                M = np.float32([[hw / (wd * S), 0, -x0 * hw / wd], [0, hw / (wd * S), -y0 * hw / wd]])
                small = cv2.warpAffine(img, M, (hw, FH // 2), borderMode=cv2.BORDER_REFLECT)
                img = cv2.resize(cv2.GaussianBlur(small, (0, 0), self.soft / 2), (FW * 2, FH * 2), interpolation=cv2.INTER_LINEAR)
            elif self.soft:
                img = cv2.GaussianBlur(img, (0, 0), self.soft)
            _keep[key] = img
        return _keep[key].copy()

    def compose(self, m, f, T):
        t = f / FPS
        img = self._background(m, f)
        for draw in self.items:
            img = draw(img, m, f, T)
        u = ease((t - self.t0) / max(0.1, self.t1 - self.t0))
        lin = min(1.0, (t - self.t0) / max(0.1, self.t1 - self.t0))
        z = self.zoom[0] + (self.zoom[1] - self.zoom[0]) * (0.35 * u + 0.65 * lin)
        (ax, ay), (bx, by) = self.aim
        cx, cy = ax + (bx - ax) * u, ay + (by - ay) * u
        for at, amount, aim in self.punches:
            if t >= at:
                v = ease((t - at) / 0.18)
                z += amount * v
                if aim:
                    cx, cy = cx + (aim[0] - cx) * v, cy + (aim[1] - cy) * v
        for at, amp, dur in self.shakes:
            if at <= t < at + dur:
                z = max(z, 1.03)
                cx += amp * math.sin((t - at) * 62) * (1 - (t - at) / dur)
        out = kit.camera(img, z, (cx, cy), self.s)
        for draw in self.over:
            out = draw(out, m, f, T)
        return out


# ================================================================================================ sounds
SOUNDS = {'pop': ('pop.mp3', 0.4, 0.09, 0.33), 'pop_big': ('mi-pop-sfx.mp3', 0.6, 0.0, 0.7), 'click': ('mouse-click-sound-effect.mp3', 0.4, 0.0, 0.3),
          'whoosh': ('whoosh.mp3', 0.35, 0.13, 0.5), 'ding': ('mi-ding.mp3', 0.35, 0.0, 1.2), 'yes': ('mi-ding-yes.mp3', 0.35, 0.0, 1.5),
          'boom': ('mi-vine-boom.mp3', 0.35, 0.07, 1.2), 'hit': ('hollow-hit-01.mp3', 0.7, 0.04, 1.3), 'silence': ('mi-de-keu-im-lang.mp3', 0.3, 0.0, 2.04),
          'huh': ('comical-question-mark.mp3', 0.4, 0.0, 0.8), 'stop': ('mi-dj-stop.mp3', 0.45, 0.0, 0.8), 'awkward': ('awkward-spring-pluck.mp3', 0.45, 0.0, 1.2),
          'bonk': ('funny-bonk.mp3', 0.25, 0.0, 0.6), 'boing': ('mi-lo-xo-boing.mp3', 0.35, 0.0, 1.0), 'type': ('keyboard-typing.mp3', 0.3, 0.0, 1.5),
          'shutter': ('camera-shutter.mp3', 0.45, 0.0, 0.8), 'tada': ('mi-ta-da.mp3', 0.35, 0.0, 1.6), 'sad': ('mi-ken-buon-sad-trombone.mp3', 0.3, 0.0, 2.5),
          'laughs': ('mi-khan-gia-cuoi.mp3', 0.25, 0.0, 2.0), 'applause': ('mi-tieng-vo-tay.mp3', 0.3, 0.0, 2.0), 'bruh': ('mi-bruh.mp3', 0.3, 0.0, 1.0),
          'dundun': ('mi-dun-dun-dunnn.mp3', 0.3, 0.0, 2.0), 'paper': ('waving-paper.mp3', 0.4, 0.0, 0.9)}
AMBIENCES = {'studio': ('room-tone-quiet-house-night.mp3', 0.35), 'living_night': ('room-tone-living-room-evening.mp3', 0.5),
             'living_day': ('room-tone-phong-khach-ban-ngay-quat-cay.mp3', 0.4), 'birds': ('birds-in-the-morning-24147.mp3', 0.25)}


# ================================================================================================ the words of the narration
def _norm(w):
    return ''.join(ch for ch in w.lower() if ch.isalnum())


def narration(i):
    for path in sorted(glob.glob(os.path.join(HERE, 'scenes*.json')), key=lambda p: (p.endswith('1-60.json'), p)):
        for s in json.load(open(path, encoding='utf-8')):
            if s.get('index') == i and s.get('narration'):
                return s['narration']
    raise SystemExit(f'no narration for scene {i} in scenes*.json')


def heard(i):
    """[(word, t0, t1)] in voice-file seconds, from words*.txt (made by hear.py when the scene is in none)"""
    for attempt in (0, 1):
        for path in glob.glob(os.path.join(HERE, 'words*.txt')):
            lines = open(path, encoding='utf-8-sig').read().splitlines()
            for n, ln in enumerate(lines[:-1]):
                if ln.startswith(f'scene{i}:'):
                    out = []
                    for tok in lines[n + 1].split():
                        w, _, rest = tok.rpartition('[')
                        a, b = rest.rstrip(']').split('-')
                        out.append((w, float(a), float(b)))
                    return out
        if attempt == 0:
            r = subprocess.run([sys.executable, os.path.join(HERE, 'hear.py'), str(i)], capture_output=True, check=True,
                               env=dict(os.environ, PYTHONIOENCODING='utf-8'))
            open(os.path.join(HERE, f'words_{i}.txt'), 'wb').write(r.stdout.replace(b'\r\n', b'\n'))
    raise SystemExit(f'no word times for scene {i}')


def timed_words(i):
    """the narration's own words with the heard times: [(word, t0, t1)] in voice seconds"""
    mine = narration(i).split()
    theirs = heard(i)
    times = [None] * len(mine)
    sm = difflib.SequenceMatcher(a=[_norm(w) for w in mine], b=[_norm(w[0]) for w in theirs], autojunk=False)
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == 'equal' or (tag == 'replace' and i2 - i1 == j2 - j1):
            for d in range(i2 - i1):
                times[i1 + d] = theirs[j1 + d][1:]
        elif tag == 'replace':                                # "hai chiều" heard as "2 triều": share the span
            a, b = theirs[j1][1], theirs[j2 - 1][2]
            step = (b - a) / (i2 - i1)
            for d in range(i2 - i1):
                times[i1 + d] = (a + d * step, a + (d + 1) * step)
    for n in range(len(mine)):
        if times[n] is None:
            prev = times[n - 1][1] if n else 0.0
            nxt = next((t[0] for t in times[n + 1:] if t), prev + 0.3)
            times[n] = (prev, max(prev + 0.1, min(prev + 0.3, nxt)))
    return [(w, a, b) for w, (a, b) in zip(mine, times)]


def _pieces(words, limit=22 if PORTRAIT else 38):
    """the narration cut into caption pieces at its marks, then by length"""
    clauses, cur = [], []
    for w in words:
        cur.append(w)
        if w[0][-1] in '.?!,:;…"':
            clauses.append(cur)
            cur = []
    if cur:
        clauses.append(cur)
    length = lambda c: len(' '.join(w[0] for w in c))
    out = []
    for c in clauses:
        n = math.ceil(length(c) / limit)
        while n > 1:
            target, part = length(c) / n, []
            while c and (not part or length(part + c[:1]) <= min(limit + 2, target + 4)):
                part.append(c.pop(0))
            out.append(part)
            n -= 1
        if out and length(out[-1] + c) <= limit and out[-1][-1][0][-1] not in '.?!':
            out[-1] += c
        elif c:
            out.append(c)
    return out


# ================================================================================================ a scene
class Scene:
    def __init__(self, index, lead=0.4, tail=0.6):
        self.INDEX, self.LEAD, self.TAIL = index, lead, tail
        T = kit.Timing(self)
        self.dur, self.voice = T.dur, T.voice
        self.shots, self.BGS, self.LAYERS, self._sfx, self._amb, self._caps = [], {}, {}, [], [], None
        self._art = {'lib_art.py', 'family_art.py', 'shared10_art.py', 'shared25_art.py'}
        self._words = None

    def words(self):
        if self._words is None:
            self._words = [(w, a + self.LEAD, b + self.LEAD) for w, a, b in timed_words(self.INDEX)]
        return self._words

    def cue(self, phrase, nth=1, end=False):
        """the scene second at which the nth `phrase` of the narration starts (end=True: ends)"""
        want = [_norm(w) for w in phrase.split()]
        ws = self.words()
        seen = 0
        for n in range(len(ws) - len(want) + 1):
            if [_norm(w[0]) for w in ws[n:n + len(want)]] == want:
                seen += 1
                if seen == nth:
                    return round(ws[n + len(want) - 1][2] if end else ws[n][1], 3)
        raise ValueError(f'"{phrase}" (#{nth}) is not in the narration')

    def _name(self, table, fn):
        name = fn.__name__.replace('<lambda>', 'fn')
        n = 2
        while name in table and table[name] is not fn:
            name = f'{fn.__name__}{n}'
            n += 1
        table[name] = fn
        return name

    def _bg(self, fn):
        return self._name(self.BGS, fn)

    def _layer(self, fn):
        return self._name(self.LAYERS, fn)

    def shot(self, t0, bg='studio', framing='medium', soft=None, fan=None, focus=(CX, CY - 60)):
        """a shot from t0 to the next one. bg: 'studio' 'living' 'living_top' 'study' 'cafe' 'office' 'street' 'alley' …,
        a '#rrggbb', a room(...), or your own fn(c). framing: 'wide' 'full' 'medium' 'close'."""
        s = Shot(self, t0, bg, framing, soft, fan, focus)
        self.shots.append(s)
        self.shots.sort(key=lambda x: x.t0)
        for a, b in zip(self.shots, self.shots[1:]):
            a.t1 = b.t0
        return s

    def phone_shot(self, t0, name, rows, highlight=None, lit_at=None, bg='living', section='Lịch sử', title='HỒ SƠ', rows_at=None):
        """over the shoulder: two hands and the app filling the screen; rows slide in from rows_at, the highlight lights
        at lit_at and the camera pushes to it"""
        shot = self.shot(t0, bg, 'medium', soft=5.0, fan=False)
        px0, py0 = a25.PX0 + 22, a25.PY0 + 24
        lit_at = t0 + 0.6 if lit_at is None else lit_at
        rows_at = t0 + 0.1 if rows_at is None else rows_at
        sway = lambda t: dict(dy=3 * math.sin(t * 3.1))
        shot.layer(a25.palms, anim=sway).layer(a25.phone_body, anim=sway)

        def screen(img, t, s):
            shown = max(0, int((t - rows_at) / 0.13) + 1)
            lit = highlight if t >= lit_at else None
            pic = app_screen(name, rows, lit, title, section, min(shown, len(rows)))
            y = py0 + sway(t)['dy']
            kit.stamp_on(img, pic, (px0 + 228) * s, (y + 505) * s, 1.0, 0)
            if highlight is not None and t >= lit_at:
                g = ((t - lit_at) % 0.8) / 0.8
                over = img.copy()
                cv2.circle(over, (int((px0 + 48) * s), int((y + 490 + highlight * 126) * s)), int((20 + 50 * g) * s), (60, 60, 230),
                           int(7 * s), cv2.LINE_AA)
                cv2.addWeighted(over, 1 - g, img, g, 0, dst=img)
        shot.draw(screen).layer(a25.thumbs, anim=sway)
        shot.camera((1.02, 1.08), (1010, 560))
        if highlight is not None:
            shot.punch(lit_at + 0.1, 0.18, (1010, py0 + 500 + highlight * 126))
        return shot

    # ---------------------------------------------------------- sound and words
    def sound(self, t, name, vol=None, a=None, b=None):
        """a name of SOUNDS or a file of data/system-sounds"""
        if name in SOUNDS:
            file, v, a0, b0 = SOUNDS[name]
        else:
            file, v, a0, b0 = name, 0.4, None, None
        kit.sound_file(file)
        a, b = a0 if a is None else a, b0 if b is None else b
        self._sfx.append((round(t, 3), file, v if vol is None else vol) + (() if a is None else (a, b)))
        return self

    def ambience(self, name, vol=None):
        file, v = AMBIENCES.get(name, (name, 0.35))
        kit.sound_file(file)
        self._amb.append((file, v if vol is None else vol))
        return self

    def set_captions(self, lines):
        """your own [(t0, t1, text)] in scene seconds instead of the automatic ones"""
        self._caps = lines
        return self

    def captions(self, T=None):
        if self._caps is not None:
            return self._caps
        ws = self.words()
        groups = _pieces(list(ws))
        out = []
        for n, g in enumerate(groups):
            a = g[0][1] - 0.05
            end = g[-1][2] + 0.35
            if n + 1 < len(groups):
                nxt = groups[n + 1][0][1] - 0.05
                end = nxt if nxt - g[-1][2] < 0.6 else end
            out.append((round(a, 2), round(min(end, self.dur), 2), ' '.join(w[0] for w in g)))
        return out

    # ---------------------------------------------------------- what kit and clean.py need
    def shot_at(self, t):
        return [s for s in self.shots if s.t0 <= t + 1e-6][-1]

    def poses(self, T):
        out = []
        for f in range(T.n):
            t = f / FPS
            out.extend(a.spec(f, T) for a in self.shot_at(t).actors if a.shown(t))
        return out


def export(g, sc):
    """last line of a scene file: lib.export(globals(), sc) — gives the module what kit and clean.py ask for"""
    assert sc.shots and sc.shots[0].t0 == 0, 'the first shot starts at 0'
    name = g['__name__']
    stem = os.path.splitext(os.path.basename(g['__file__']))[0]
    own = f'{stem}_art.py'
    files = sorted(sc._art) + ([own] if os.path.exists(os.path.join(HERE, own)) else [])
    if not sc._amb:
        sc.ambience('studio')
    g.update(INDEX=sc.INDEX, LEAD=sc.LEAD, TAIL=sc.TAIL, BGS=sc.BGS, LAYERS=sc.LAYERS, ART_FILES=files, AMBIENCE=sc._amb,
             SFX=lambda T: sorted(sc._sfx), captions=sc.captions, poses=sc.poses,
             frame=lambda f, T: sc.shot_at(f / FPS).compose(sys.modules[name], f, T), SCENE=sc, STEM=stem)
    kit._keys[name] = hashlib.md5(b''.join(open(p, 'rb').read() for p in kit._BASE + [os.path.join(HERE, x) for x in files])).hexdigest()


# ================================================================================================ render
def _clean(job):
    name, f = job
    m, T = kit._scene(name), kit._timing(name)
    return m.frame(f, T)


def _jobs(m, specs=None):
    jobs = [(m.STEM, 'layer', n) for n in list(m.BGS) + list(m.LAYERS) if not os.path.exists(kit.layer_path(m, n))]
    return jobs + [(m.STEM, 'person', s) for p, s in specs.items() if not os.path.exists(p)]


def info(sc, stem):
    print(f'{stem}: scene {sc.INDEX}, {sc.dur:.2f} s (voice {sc.LEAD:.2f} .. {sc.LEAD + sc.voice:.2f})')
    print(' '.join(f'{w}@{a:.2f}' for w, a, b in sc.words()))
    for a, b, text in sc.captions():
        print(f'  {a:6.2f} {b:6.2f}  {text}')


def render(m):
    stem, sc = m.STEM, m.SCENE
    T = kit.Timing(m)
    captions = m.captions(T)
    if 'info' in sys.argv:
        return info(sc, stem)
    for i, s in enumerate(sc.shots):
        assert s.t0 < T.dur, f'shot {i} starts at {s.t0}, after the scene ends ({T.dur:.2f})'
    if 'check' in sys.argv:
        kit.check(m)
        n = len({kit.person_path(m, s) for s in m.poses(T)})
        if n > 150:
            print(f'warning: {n} drawings (aim under 150): hold poses longer, fewer action changes')
        for a, b, text in captions:
            if len(text) > 42:
                print('warning: long caption', text)
        return
    if 'sheet' in sys.argv:
        times = [float(x) for x in sys.argv[sys.argv.index('sheet') + 1:]]
        if not times:
            for i, s in enumerate(sc.shots):
                n = max(2, min(5, int((s.t1 - s.t0) / 1.0) + 1))
                times += [s.t0 + (s.t1 - s.t0) * (j + 0.6) / n for j in range(n)]
        frames = [min(T.n - 1, int(round(x * FPS))) for x in times]
        specs = {}
        for f in frames:
            for a in sc.shot_at(f / FPS).actors:
                if a.shown(f / FPS):
                    s = a.spec(f, T)
                    specs[kit.person_path(m, s)] = s
        jobs = _jobs(m, specs)
        if jobs:
            with Pool(3) as pool:
                list(pool.imap_unordered(kit._one, jobs))
        pics = []
        for f in frames:
            out = m.frame(f, T)
            for c0, c1, text in captions:
                if c0 <= f / FPS < c1:
                    out = kit.F.caption(out, text)
            pics.append(kit._thumb(out, f))
        kit._save_sheet(pics, f'{stem}_sheet.jpg')
        print('done sheet', f'{stem}_sheet.jpg', 'moments', len(pics), 'drawings in the whole scene',
              len({kit.person_path(m, s) for s in m.poses(T)}))
        return
    out = f'parts/clean/{stem}.mp4'
    os.makedirs('parts/clean', exist_ok=True)
    with kit._Lock():
        specs = {kit.person_path(m, s): s for s in m.poses(T)}
        jobs = _jobs(m, specs)
        print(stem, 'frames', T.n, 'drawings', len(specs), 'to draw', len(jobs), time.strftime('%H:%M:%S'), flush=True)
        keep = {int((i + 0.5) * T.n / 12) for i in range(12)}
        pics = []
        with Pool(int(os.environ.get('KIT_POOL', '4'))) as pool:
            list(pool.imap_unordered(kit._one, jobs))
            tmp = out + '.tmp.mp4'
            enc = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{FW}x{FH}', '-r', str(FPS),
                                    '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', tmp],
                                   stdin=subprocess.PIPE)
            for f, pic in enumerate(pool.imap(_clean, [(stem, f) for f in range(T.n)], chunksize=3)):
                enc.stdin.write(pic.tobytes())
                if f in keep:
                    pics.append(kit._thumb(pic, f))
            enc.stdin.close()
            assert enc.wait() == 0
        os.replace(tmp, out)
        kit._save_sheet(pics, f'{stem}.jpg')
    print('done', out, '%.2f s' % T.dur, time.strftime('%H:%M:%S'))


if __name__ == '__main__':                               # python lib.py info 27: the words before a scene file exists
    assert sys.argv[1] == 'info', 'python lib.py info N'
    info(Scene(int(sys.argv[2])), f'scene{sys.argv[2]}')
