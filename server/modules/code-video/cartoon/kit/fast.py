"""the painter made faster from outside (server/modules/code-video/painter is not edited), same pixels:
the box blur through OpenCV, the paper of a canvas size made once per process, the drawing taken straight from memory.
import this before drawing."""
import os, sys
from collections import OrderedDict
import numpy as np, cv2

ROOT = os.path.abspath(os.environ.get('SUNBEE_ROOT') or os.path.join(os.path.dirname(__file__), '..', '..', '..'))
PAINTER = os.path.join(ROOT, 'server', 'modules', 'code-video', 'painter')
if PAINTER not in sys.path:
    sys.path.insert(0, PAINTER)
import core
import cartoon as C


def blur(a, sigma):
    if sigma <= 0:
        return a.copy()
    out = a.astype(np.float32)
    w = int(np.sqrt(12 * sigma * sigma / 3 + 1))
    w += (w % 2 == 0)
    for _ in range(3):
        out = cv2.blur(out, (w, w), borderType=cv2.BORDER_REPLICATE)
    return out


core.blur = blur
if hasattr(C, 'blur'):
    C.blur = blur

PAPER_PARTS = ('YY', 'XX', 'tooth', '_bump', '_mott', '_var', '_wob', 'paperc', 'grain')
_orig_init = C.Cartoon.__init__
_paper = OrderedDict()                       # the last two canvas sizes


def _init(self, W=None, H=None, seed=0, boil=1.8, slop=3.5, rough=True, light=(-0.55, -0.83)):
    from frame import FW, FH
    W, H = W or FW, H or FH
    key = (W, H, seed, tuple(light))
    kept = _paper.get(key)
    if kept is None:
        _orig_init(self, W, H, seed, boil, slop, rough, light)
        _paper[key] = {n: getattr(self, n) for n in PAPER_PARTS}
        while len(_paper) > 2:
            _paper.popitem(last=False)
        return
    _paper.move_to_end(key)
    self.W, self.H = W, H
    self.seed = seed
    self.rng = np.random.default_rng(seed)
    self.boil, self.slop, self.auto_rough = boil, slop, rough
    l = np.asarray(light, np.float32)
    self.light = l / np.linalg.norm(l)
    for n, v in kept.items():
        setattr(self, n, v)
    self.paint, self.ink, self.pencil, self.cover = {}, {}, {}, {}
    self.created = []
    self._all, self._map = None, {}
    self.stages = []


C.Cartoon.__init__ = _init

_orig_field = C.Cartoon._field
_fields = OrderedDict()


def _field(self, k, amp):
    key = (self.W, self.H, self.seed, k, amp)
    if key not in _fields:
        _fields[key] = _orig_field(self, k, amp)
        while len(_fields) > 2:
            _fields.popitem(last=False)
    return _fields[key]


C.Cartoon._field = _field


def bgr(c):
    """the finished drawing as a BGR array (no PNG written and read back)"""
    return np.asarray(c.composite())[..., ::-1].copy()
