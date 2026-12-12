"""Runs one painter script for Sunbee (called by ../paint.ts): JSON request on stdin, JSON answer on stdout.

A painter script is a Python file with `draw(skip: frozenset) -> PIL.Image`: it paints the whole picture with a fixed
seed, leaving out the elements named in `skip`. Request:
    {"script": path, "outDir": path, "fonts": {style: font file}, "layers": [element, ...], "boil": n, "boilShiftPx": px}
Answer: {"ok": true, "full": path, "base": path, "layers": {element: path}, "boxes": {element: box},
"texts": [{"words": text, "box": box}], "boil": {"full": [path], "base": [path], "layers": {element: [path]}}} or
{"ok": false, "error": text}; `boil` (only when asked and the style traces its ink again, `composite(boil=k)`) holds the
n other drawings of every picture — the same painting, its lines traced again (`_Retracer`); `base` is the picture with every layer left out
(the plate they sit on; `full` when no layer is asked). A box is {x, y, w, h} in fractions of the frame: a layer's is its
opaque area, a text's the pixels its one painter call changed (see `_measure_texts`).
Each layer is the element drawn alone on the plate, cut by the difference with the plate (`layers.cut_layer`): whole
even where another element hides it in the full picture.
"""
import importlib.util
import json
import unicodedata
import os
import sys
import traceback

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)


def _painter_modules():
    """Every painter module the script imported (they all live in this folder)."""
    for mod in list(sys.modules.values()):
        path = getattr(mod, '__file__', None) or ''
        if path and os.path.dirname(os.path.abspath(path)) == HERE:
            yield mod


# The painter methods that write words (a style's own `text`, `letter`, `badge`…); their helpers (`text_width`,
# `text_mask`) are not calls that paint.
TEXT_METHODS = {
    'letter', 'letters', 'lettering', 'lettering_art', 'note', 'pencil_note', 'badge', 'badge_art', 'text', 'text_v',
    'write', 'caption', 'sign', 'blade_sign', 'label', 'label_art', 'label_tape', 'title', 'title_vertical', 'view_title',
    'retitle', 'word', 'arc_text', 'neon_text', 'chrome_text', 'satin_text', 'pen_text', 'red_text', 'osd_text',
}
WORD_KWARGS = ('s', 'text', 'label', 'words', 'title')


# How a canvas without `composite()` gives its whole picture (by class name): storybook's finished world with no
# character poses, as its own scripts return it.
PICTURE = {
    'Storybook': lambda canvas: canvas.journey([], t_world=0.0, final=False),
}


def _picture(canvas):
    """The canvas's whole picture as it is now."""
    if hasattr(canvas, 'composite'):
        return canvas.composite()
    return PICTURE[type(canvas).__name__](canvas)


def _pictured(cls):
    return hasattr(cls, 'composite') or any(c.__name__ in PICTURE for c in cls.__mro__)


class _TextRecorder:
    """Records, while the whole picture is drawn, each outermost call of a painter class's text method and the
    arguments its canvas was made with, so each call can be played again alone (`_measure_texts`)."""

    def __init__(self):
        self.on = False
        self.depth = 0
        self.calls = []  # (cls, ctor args, ctor kwargs, method name, args, kwargs)

    def install(self, modules):
        for mod in modules:
            for cls in list(vars(mod).values()):
                if not (isinstance(cls, type) and cls.__module__ == mod.__name__ and _pictured(cls)):
                    continue
                if '__init__' in cls.__dict__:
                    setattr(cls, '__init__', self._wrap_init(cls.__dict__['__init__']))
                for name in TEXT_METHODS & set(cls.__dict__):
                    if callable(cls.__dict__[name]):
                        setattr(cls, name, self._wrap_text(name, cls.__dict__[name]))

    def _wrap_init(self, init):
        def wrapped(obj, *args, **kwargs):
            # The outermost constructor (a subclass calling its parent's) names the canvas.
            if '_sunbee_ctor' not in obj.__dict__:
                obj.__dict__['_sunbee_ctor'] = (type(obj), args, kwargs)
            return init(obj, *args, **kwargs)
        return wrapped

    def _wrap_text(self, name, fn):
        rec = self

        def wrapped(obj, *args, **kwargs):
            outer = rec.on and rec.depth == 0 and '_sunbee_ctor' in obj.__dict__
            if outer:
                cls, cargs, ckw = obj.__dict__['_sunbee_ctor']
                rec.calls.append((cls, cargs, ckw, name, args, kwargs))
            rec.depth += 1
            try:
                return fn(obj, *args, **kwargs)
            finally:
                rec.depth -= 1
        return wrapped


class _Retracer:
    """Keeps the canvas whose picture a `draw(skip)` returned, so its ink can be traced again (`composite(boil=k)`, a
    hand-drawn style's boiling line) without painting it again: the same colour and pencil, the lines moved a pixel or
    two by a field that depends only on the seed and k (the plate and a layer move alike, so a layer still cuts clean)."""

    def __init__(self):
        self.last = None  # (canvas, args, kwargs, picture returned)

    def install(self, modules):
        for mod in modules:
            for cls in list(vars(mod).values()):
                if not (isinstance(cls, type) and cls.__module__ == mod.__name__ and 'composite' in cls.__dict__):
                    continue
                fn = cls.__dict__['composite']
                if 'boil' not in getattr(fn, '__code__', None).co_varnames:
                    continue
                setattr(cls, 'composite', self._wrap(fn))

    def _wrap(self, fn):
        rec = self

        def wrapped(obj, *args, **kwargs):
            picture = fn(obj, *args, **kwargs)
            rec.last = (obj, args, kwargs, picture)
            return picture
        return wrapped

    def draw(self, script, skip, n, shift=0.0):
        """(picture, [n other drawings]) of draw(skip); no other drawings when the picture is not a traced canvas's.
        `shift`: how far, in pixels of the picture, a line may move between two drawings; every drawing (the picture
        too) is traced again with it, whatever the script asked — the camera's push-in enlarges it on screen."""
        self.last = None
        picture = script.draw(skip)
        last = self.last
        others = []
        if n and last and last[3] is picture and getattr(last[0], 'boil', 0):
            canvas, args, kwargs, _ = last
            if shift > 0:
                # The field moves a line by up to 1.25 x its amplitude on each axis (two smooth noises, 0.8 + 0.45).
                canvas.boil = shift / 1.25
                picture = canvas.composite(*args, **{**kwargs, 'boil': 0})
            others = [canvas.composite(*args, **{**kwargs, 'boil': k}).convert('RGB') for k in range(1, n + 1)]
        return picture.convert('RGB'), others


class _HeadRecorder:
    """Every head the figures module's functions return while a `draw(skip)` runs (the figures contract: each character
    function `name(c, x, y, …)` returns (head_x, head_y, head_h) in the canvas's pixels): a layer's people are the heads
    drawn with it alone on the plate and not on the plate itself — the film's camera keeps those heads in frame."""

    def __init__(self):
        self.calls = []

    def install(self, module):
        import inspect
        for name, fn in list(vars(module).items()):
            if name.startswith('_') or not inspect.isfunction(fn) or fn.__module__ != module.__name__:
                continue
            if list(inspect.signature(fn).parameters)[:3] != ['c', 'x', 'y']:
                continue
            setattr(module, name, self._wrap(fn))

    def _wrap(self, fn):
        import numbers

        def wrapped(*args, **kwargs):
            got = fn(*args, **kwargs)
            if isinstance(got, (tuple, list)) and len(got) == 3 and all(isinstance(v, numbers.Real) for v in got):
                self.calls.append(tuple(float(v) for v in got))
            return got
        return wrapped

    def drawn(self, run):
        """The heads `run()` drew, and what it gave."""
        self.calls = []
        got = run()
        return list(self.calls), got


def _heads_of(alone, base, size):
    """The heads drawn with a layer (alone on the plate) and not on the plate, as {x, y, h} fractions of the picture."""
    w, h = size
    left = [tuple(round(v, 3) for v in c) for c in base]
    mine = []
    for c in alone:
        key = tuple(round(v, 3) for v in c)
        if key in left:
            left.remove(key)
        else:
            mine.append({'x': c[0] / w, 'y': c[1] / h, 'h': c[2] / h})
    return mine


def _words_of(args, kwargs):
    """The words a text call writes: its first string argument that is not a colour, else a words keyword."""
    for a in args:
        if isinstance(a, str) and not a.startswith('#'):
            return unicodedata.normalize('NFC', a)
    for k in WORD_KWARGS:
        if isinstance(kwargs.get(k), str):
            return unicodedata.normalize('NFC', kwargs[k])
    return None


def _box_of(mask):
    """{x, y, w, h} in fractions of the frame of a boolean mask's true pixels, or None."""
    import numpy as np
    ys, xs = np.nonzero(mask)
    if not len(xs):
        return None
    h, w = mask.shape
    return {'x': float(xs.min()) / w, 'y': float(ys.min()) / h,
            'w': float(xs.max() + 1 - xs.min()) / w, 'h': float(ys.max() + 1 - ys.min()) / h}


def _measure_texts(calls):
    """Where each recorded text call wrote: the calls played again in order on a fresh canvas made with the same
    arguments (one per canvas), each call's box the pixels its composite changed from the one before. A call that can't
    be played again, changed nothing, or changed most of the frame (a style whose paper moves with each call) is left
    out."""
    import numpy as np
    canvases = {}
    texts = []
    for cls, cargs, ckw, name, args, kwargs in calls:
        words = _words_of(args, kwargs)
        if not words or not words.strip():
            continue
        try:
            key = (cls, repr(cargs), repr(sorted(ckw.items())))
            if key not in canvases:
                canvas = cls(*cargs, **ckw)
                canvases[key] = [canvas, np.asarray(_picture(canvas).convert('RGB')).astype(np.int16)]
            canvas, before = canvases[key]
            getattr(canvas, name)(*args, **kwargs)
            after = np.asarray(_picture(canvas).convert('RGB')).astype(np.int16)
        except Exception:
            canvases.pop(key, None)
            continue
        canvases[key][1] = after
        if after.shape != before.shape:
            continue
        diff = np.abs(after - before).max(axis=2)
        changed = diff > 24
        if not changed.any():
            # Words close to the paper's colour (cream on a sign drawn in the picture, not on this bare canvas): only
            # this call drew here, so a smaller change is still its ink.
            changed = diff > 6
        if changed.mean() > 0.6:
            continue
        box = _box_of(changed)
        if box:
            texts.append({'words': words, 'box': box})
    return texts


def main():
    req = json.loads(sys.stdin.read())
    import numpy as np
    from PIL import Image
    import sunbee_fonts
    from layers import cut_layer

    # Nothing the AI wrote runs before the guard has read it: the script and every module beside it (its figures).
    import guard
    folder = os.path.dirname(os.path.abspath(req['script']))
    local = {f[:-3] for f in os.listdir(folder) if f.endswith('.py') and f[:-3].isidentifier()}
    found = []
    for f in sorted(os.listdir(folder)):
        if f.endswith('.py'):
            with open(os.path.join(folder, f), encoding='utf-8') as src:
                found += [f'{f} {p}' for p in guard.check(src.read(), local)]
    if found:
        raise ValueError('script vẽ bị chặn: ' + '; '.join(found[:12]))
    sys.path.insert(0, folder)

    # The figures module beside the script is read first and its character functions wrapped, so the script's own
    # `from figures import lan` gets the wrapped ones.
    heads_rec = _HeadRecorder()
    if os.path.exists(os.path.join(folder, 'figures.py')):
        heads_rec.install(importlib.import_module('figures'))

    spec = importlib.util.spec_from_file_location('sunbee_painter_script', req['script'])
    script = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(script)
    if not hasattr(script, 'draw'):
        raise ValueError('the painter script has no draw(skip) function')
    for mod in _painter_modules():
        sunbee_fonts.install(mod, req.get('fonts') or {})
    recorder = _TextRecorder()
    recorder.install(list(_painter_modules()))
    retracer = _Retracer()
    retracer.install(list(_painter_modules()))
    n_boil = int(req.get('boil') or 0)
    shift = float(req.get('boilShiftPx') or 0)

    out_dir = req['outDir']
    os.makedirs(out_dir, exist_ok=True)
    recorder.on = True
    try:
        _, (full, full_others) = heads_rec.drawn(lambda: retracer.draw(script, frozenset(), n_boil, shift))
    finally:
        recorder.on = False
    full_path = os.path.join(out_dir, 'full.png')
    full.save(full_path)
    boiling = len(full_others) > 0

    def save_others(pictures, stem):
        paths = []
        for k, picture in enumerate(pictures, 1):
            path = os.path.join(out_dir, f'{stem}.b{k}.png')
            picture.save(path)
            paths.append(path)
        return paths

    boil = {'full': save_others(full_others, 'full'), 'base': [], 'layers': {}}
    names = list(req.get('layers') or [])
    layers = {}
    boxes = {}
    heads = {}
    base_path = full_path
    if names:
        # The plate the layers sit on: the picture with all of them left out (a layer moved by the camera leaves no copy).
        base_heads, (base, base_others) = heads_rec.drawn(
            lambda: retracer.draw(script, frozenset(names), n_boil if boiling else 0, shift))
        base_path = os.path.join(out_dir, 'base.png')
        base.save(base_path)
        base_px = np.asarray(base)
        boil['base'] = save_others(base_others, 'base')
        for name in names:
            # Each element alone on the plate: a layer drawn behind another is whole, not holed where the front one was
            # (the bouquet thrown away left the lawn showing through the bride). The plan's layer order stacks them.
            alone_heads, (alone_picture, alone_others) = heads_rec.drawn(
                lambda: retracer.draw(script, frozenset(n for n in names if n != name), n_boil if boiling else 0, shift))
            mine = _heads_of(alone_heads, base_heads, full.size)
            if mine:
                heads[name] = mine
            alone = np.asarray(alone_picture)
            rgba = cut_layer(alone, base_px)
            if int(rgba[..., 3].max()) == 0:
                raise ValueError(f'layer {name!r}: leaving it out changed nothing (is it named in draw()?)')
            path = os.path.join(out_dir, f'{name}.png')
            Image.fromarray(rgba, 'RGBA').save(path)
            layers[name] = path
            # Its other drawings, each cut from the plate traced the same way.
            if boiling and len(alone_others) == len(base_others):
                boil['layers'][name] = []
                for k, (a, b) in enumerate(zip(alone_others, base_others), 1):
                    other = os.path.join(out_dir, f'{name}.b{k}.png')
                    Image.fromarray(cut_layer(np.asarray(a), np.asarray(b)), 'RGBA').save(other)
                    boil['layers'][name].append(other)
            # The element itself, not the cut's grown and feathered edge.
            boxes[name] = _box_of(np.abs(alone.astype(np.int16) - base_px.astype(np.int16)).max(axis=2) > 10)
    texts = _measure_texts(recorder.calls)
    answer = {'ok': True, 'full': full_path, 'base': base_path, 'layers': layers, 'boxes': boxes, 'heads': heads,
              'texts': texts}
    if boiling:
        if not names:
            boil['base'] = boil['full']
        answer['boil'] = boil
    return answer


if __name__ == '__main__':
    try:
        answer = main()
    except Exception as e:  # the caller shows the reason
        answer = {'ok': False, 'error': f'{e}', 'trace': traceback.format_exc()[-1500:]}
    sys.stdout.write(json.dumps(answer))
