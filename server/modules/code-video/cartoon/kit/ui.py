"""Shared screen pictures and cards (PIL) for scenes 28-60. See SHARED.md (D1, D5, D7, D9). Nothing here is a cached
drawing, so a scene does not list ui.py in ART_FILES."""
import datetime
import math

from PIL import Image, ImageDraw, ImageFilter

import kit
import lib
from kit import S

INK = '#3a2620'
RED = '#d9342b'
_keep = {}


def _F(px):
    return kit.F_BIG(int(round(px)))


def _wrap(d, text, font, width):
    out = []
    for part in text.split('\n'):
        line = ''
        for w in part.split():
            if line and d.textlength(line + ' ' + w, font=font) > width:
                out.append(line)
                line = w
            else:
                line = (line + ' ' + w).strip()
        out.append(line)
    return out


# ================================================================================================ faces
def face_pic(kind='man', n=200, blur=0.0):
    """a small round portrait: 'man' 'woman' 'uncle_shades' (bald, sunglasses) 'granny' 'anon'"""
    key = ('face', kind, n, blur)
    if key in _keep:
        return _keep[key]
    m = 300
    im = Image.new('RGBA', (m, m), {'man': '#a9c9e6', 'woman': '#f3cdd4', 'uncle_shades': '#f4dc9a',
                                    'granny': '#cfe3c4', 'anon': '#d5d8de'}[kind])
    d = ImageDraw.Draw(im)
    skin = '#aab0bb' if kind == 'anon' else '#f4c9a8'
    shirt = dict(man='#2f5e9e', woman='#e2736a', uncle_shades='#5e8a5a', granny='#8a5a9a', anon='#8b919d')[kind]
    if kind == 'woman':
        d.ellipse([70, 45, 230, 250], fill='#3b2621')
    d.ellipse([45, 215, 255, 420], fill=shirt, outline=INK, width=7)
    d.ellipse([92, 62, 208, 205], fill=skin, outline=INK, width=7)
    if kind in ('man', 'woman', 'granny'):
        hair = '#b9b4b0' if kind == 'granny' else '#2b2423'
        d.pieslice([88, 52, 212, 165], 180, 360, fill=hair)
        if kind == 'granny':
            d.ellipse([125, 28, 175, 74], fill=hair, outline=INK, width=6)
    if kind == 'uncle_shades':
        d.line([(120, 72), (138, 62)], fill='#ffffff', width=9)
        for x in (96, 156):
            d.rounded_rectangle([x, 112, x + 48, 142], radius=12, fill='#1f2028', outline=INK, width=5)
        d.line([(142, 120), (158, 120)], fill='#1f2028', width=7)
        d.arc([122, 140, 178, 178], 20, 160, fill=INK, width=8)
    elif kind != 'anon':
        for x in (127, 173):
            d.ellipse([x - 7, 120, x + 7, 136], fill=INK)
        d.arc([128, 138, 172, 176], 25, 155, fill=INK, width=7)
    im = im.resize((n, n), Image.LANCZOS)
    if blur:
        im = im.filter(ImageFilter.GaussianBlur(blur * n / 150))
    mask = Image.new('L', (n * 4, n * 4), 0)
    ImageDraw.Draw(mask).ellipse([0, 0, n * 4 - 1, n * 4 - 1], fill=255)
    im.putalpha(mask.resize((n, n), Image.LANCZOS))
    ImageDraw.Draw(im).ellipse([0, 0, n - 1, n - 1], outline='#2b2b34', width=max(3, n // 30))
    _keep[key] = im
    return im


# ================================================================================================ D1 the app
def _date(i):
    """newest first, one every three weeks or so"""
    return (datetime.date(2026, 11, 28) - datetime.timedelta(days=i * 23 + i * 7 % 9)).strftime('%d/%m/%Y')


def app(name, rows=(), highlight=None, shown=None, scroll=0.0, avatar='man', empty='Chưa có dòng nào', k=1.0, frame=False,
        section='Lịch sử'):
    """the app "HỒ SƠ": red bar, open lock, blurred round photo, name, "Lịch sử". rows: [] (empty state), up to 4 strings
    or (string, red tag), or more / a number (a long list, scrolled by `scroll` rows). Picture 456x1010 stage px times k."""
    many = isinstance(rows, int) or len(rows) > 4
    rows = rows if isinstance(rows, int) else tuple(rows)
    n_shown = 99 if shown is None else shown
    key = ('app', name, rows, highlight, n_shown, round(scroll * 8), avatar, empty, k, frame, section)
    if key in _keep:
        return _keep[key]
    w, h = 456, 1010
    im = lib.app_screen(name, [] if many else list(rows), highlight, section=section, shown=n_shown, k=k).copy()
    d = ImageDraw.Draw(im)
    face = face_pic(avatar, int(154 * k), 5.0) if isinstance(avatar, str) else avatar.resize((int(154 * k),) * 2, Image.LANCZOS)
    im.alpha_composite(face, (int(32 * k), int(176 * k)))
    if many:
        n = rows if isinstance(rows, int) else len(rows)
        step, top = 82, 442
        area = Image.new('RGBA', (int(w * k), int((h - top - 30) * k)), (0, 0, 0, 0))
        a = ImageDraw.Draw(area)
        for i in range(int(scroll), min(n, int(scroll) + 9)):
            y = ((i - scroll) * step + 44) * k
            if i == highlight:
                a.rounded_rectangle([14 * k, y - 36 * k, (w - 34) * k, y + 38 * k], radius=20 * k, fill='#ffe9a3',
                                    outline='#e0a92c', width=int(5 * k))
            a.ellipse([30 * k, y - 13 * k, 56 * k, y + 13 * k], fill=RED)
            text = _date(i) if isinstance(rows, int) else (rows[i] if isinstance(rows[i], str) else rows[i][0])
            a.text((74 * k, y), text, font=_F(36 * k), anchor='lm', fill='#2b1a14')
            if isinstance(rows, int):
                a.rounded_rectangle([296 * k, y - 9 * k, (412 - (i * 37) % 70) * k, y + 9 * k], radius=8 * k, fill='#d5d8de')
            a.line([(24 * k, y + 41 * k), ((w - 36) * k, y + 41 * k)], fill='#e3e1db', width=int(3 * k))
        im.alpha_composite(area, (0, int(top * k)))
        d.rounded_rectangle([(w - 22) * k, 450 * k, (w - 12) * k, (h - 46) * k], radius=5 * k, fill='#e3e1db')
        y = 450 + min(1.0, scroll / max(1, n - 7)) * (h - 46 - 450 - 40)
        d.rounded_rectangle([(w - 25) * k, y * k, (w - 9) * k, (y + 40) * k], radius=8 * k, fill='#7d808c')
    elif not rows:
        cx = w / 2
        d.ellipse([(cx - 70) * k, 520 * k, (cx + 70) * k, 660 * k], fill='#eceae4', outline='#b9bcc4', width=int(6 * k))
        for i, x in enumerate((-32, 0, 32)):
            d.ellipse([(cx + x - 9) * k, 581 * k, (cx + x + 9) * k, 599 * k], fill='#8f939d')
        for i, t in enumerate(_wrap(d, empty, _F(38 * k), (w - 60) * k)):
            d.text((cx * k, (720 + i * 52) * k), t, font=_F(38 * k), anchor='mm', fill='#6d6b72')
    if frame:
        im = phone(im, k)
    _keep[key] = im
    return im


def phone(pic, k=1.0):
    """a dark phone body round a screen picture"""
    b = int(18 * k)
    im = Image.new('RGBA', (pic.width + 2 * b, pic.height + 2 * b), (0, 0, 0, 0))
    ImageDraw.Draw(im).rounded_rectangle([0, 0, im.width - 1, im.height - 1], radius=int(72 * k), fill='#2b2c36',
                                         outline=INK, width=int(7 * k))
    im.alpha_composite(pic, (b, b))
    return im


def phone_shot(sc, t0, screen, bg='living'):
    """lib.phone_shot with any screen: two hands holding the phone; screen(t) -> a picture 456x1010 at k=S (ui.S),
    e.g. lambda t: ui.app('Bố', 120, scroll=(t - 2) * 6, k=ui.S)"""
    import shared25_art as a25
    shot = sc.shot(t0, bg, 'medium', soft=5.0, fan=False)
    px0, py0 = a25.PX0 + 22, a25.PY0 + 24
    sway = lambda t: dict(dy=3 * math.sin(t * 3.1))
    shot.layer(a25.palms, anim=sway).layer(a25.phone_body, anim=sway)

    def draw(img, t, s):
        kit.stamp_on(img, screen(t), (px0 + 228) * s, (py0 + sway(t)['dy'] + 505) * s, 1.0, 0)
    shot.draw(draw).layer(a25.thumbs, anim=sway)
    shot.camera((1.02, 1.08), (1010, 560))
    return shot


# ================================================================================================ D5 notification
def _bell(k, swing):
    b = Image.new('RGBA', (int(130 * k), int(130 * k)), (0, 0, 0, 0))
    d = ImageDraw.Draw(b)
    gold, w = '#ffd63f', int(5 * k)
    d.ellipse([51 * k, 92 * k, 79 * k, 120 * k], fill=gold, outline=INK, width=w)
    d.pieslice([29 * k, 20 * k, 101 * k, 108 * k], 180, 360, fill=gold, outline=INK, width=w)
    d.rectangle([29 * k, 62 * k, 101 * k, 90 * k], fill=gold)
    d.line([(29 * k, 62 * k), (29 * k, 86 * k)], fill=INK, width=w)
    d.line([(101 * k, 62 * k), (101 * k, 86 * k)], fill=INK, width=w)
    d.rounded_rectangle([15 * k, 82 * k, 115 * k, 100 * k], radius=8 * k, fill=gold, outline=INK, width=w)
    d.ellipse([57 * k, 6 * k, 73 * k, 24 * k], fill=gold, outline=INK, width=w)
    return b.rotate(swing, resample=Image.BICUBIC, center=(65 * k, 15 * k))


def notice(text, colour='red', k=1.0, swing=0.0, size=40, w=520):
    """the notification card: red (or 'green', soft) with a white edge and a yellow bell; text wraps, '\\n' breaks"""
    key = ('notice', text, colour, k, round(swing), size, w)
    if key in _keep:
        return _keep[key]
    fill = {'red': '#e5352b', 'green': '#5aa878'}[colour]
    d0 = ImageDraw.Draw(Image.new('RGBA', (8, 8)))
    lines = _wrap(d0, text, _F(size), w - 70)
    width = w - 70
    while width > 200 and len(_wrap(d0, text, _F(size), width - 16)) == len(lines):      # even lines, no lone word
        width -= 16
        lines = _wrap(d0, text, _F(size), width)
    h = int(190 + len(lines) * size * 1.38 + 30)
    im = Image.new('RGBA', (int((w + 28) * k), int((h + 30) * k)), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([20 * k, 24 * k, (w + 20) * k, (h + 24) * k], radius=46 * k, fill=(60, 30, 20, 90))
    d.rounded_rectangle([8 * k, 8 * k, (w + 8) * k, (h + 8) * k], radius=46 * k, fill=fill, outline='#ffffff', width=int(9 * k))
    cx = 8 + w / 2
    im.alpha_composite(_bell(k, swing), (int((cx - 65) * k), int(36 * k)))
    for i, t in enumerate(lines):
        d.text((cx * k, (210 + i * size * 1.38) * k), t, font=_F(size * k), anchor='mm', fill='#ffffff')
    _keep[key] = im
    return im


def notify(shot, text, t, at=(960, 430), colour='red', until=999.0, k=1.0, size=40, w=520, sfx='ding'):
    """the card pops in at t on the screen (not zoomed), its bell swinging; centre `at`"""
    if sfx:
        shot.sc.sound(t, sfx)

    def draw(img, m, f, T):
        now = f / kit.FPS
        if t <= now < until:
            age = now - t
            swing = 16 * math.sin(age * 26) * max(0.0, 1 - age / 0.9)
            kit.stamp_on(img, notice(text, colour, 1.0, swing, size, w), at[0], at[1], k * kit.pop(now, t, 0.22), 0)
        return img
    shot.over.append(draw)
    return shot


# ================================================================================================ D7 the stock board
STOCKS = (('PHỞ BÒ', None), ('TRÀ ĐÁ', 'up'), ('XE ÔM', None), ('BÁNH MÌ', None), ('THÁM TỬ', 'down'))


def stock_board(t, rows=None, extra=None, k=1.0, w=900, title='BẢNG GIÁ'):
    """a wooden-framed board of invented prices; numbers change twice and a bit a second. rows = [(name, 'up' | 'down' |
    None = jumps either way)], extra = one more line in a yellow strip at the bottom"""
    rows = tuple(rows or STOCKS)
    step = int(t * 2.5)
    key = ('board', step, rows, extra, k, w, title)
    if key in _keep:
        return _keep[key]
    h = 130 + 78 * len(rows) + (90 if extra else 0) + 26
    im = Image.new('RGBA', (int((w + 20) * k), int((h + 20) * k)), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    R = lambda box, r, **kw: d.rounded_rectangle([v * k for v in box], radius=r * k,
                                                 **{n: (int(v * k) if n == 'width' else v) for n, v in kw.items()})
    R((16, 18, w + 16, h + 16), 30, fill=(60, 30, 20, 90))
    R((4, 4, w + 4, h + 4), 30, fill='#a96a38', outline=INK, width=8)
    R((30, 30, w - 22, h - 22), 14, fill='#1f2a33', outline=INK, width=6)
    d.text(((w / 2 + 4) * k, 82 * k), title, font=_F(50 * k), anchor='mm', fill='#ffd766')
    d.line([(56 * k, 122 * k), ((w - 48) * k, 122 * k)], fill='#56636e', width=int(4 * k))
    for i, (name, trend) in enumerate(rows):
        y = 165 + i * 78
        seed = (step * 7 + i * 13) * 2654435761 % 1000
        up = trend == 'up' or (trend is None and ((step + i * 3) // 2 * 5 + i) % 3 != 0)
        col = '#4fd07a' if up else '#ff6a5c'
        d.text((64 * k, y * k), name, font=_F(40 * k), anchor='lm', fill='#f1f4f6')
        pts, v = [], 0.0
        for j in range(8):
            v += (-1 if up else 1) * 4 + ((seed >> (j % 6)) % 5 - 2) * 4
            pts.append(((w * 0.42 + j * 26) * k, (y + max(-26, min(26, v + (16 if up else -16)))) * k))
        d.line(pts, fill=col, width=int(6 * k), joint='curve')
        x = w * 0.70
        tri = [(x, y + 14), (x + 36, y + 14), (x + 18, y - 18)] if up else [(x, y - 14), (x + 36, y - 14), (x + 18, y + 18)]
        d.polygon([(a * k, b * k) for a, b in tri], fill=col)
        d.text(((w - 50) * k, y * k), ('+' if up else '-') + '%d%%' % (3 + seed % 40), font=_F(40 * k), anchor='rm', fill=col)
    if extra:
        y = 130 + 78 * len(rows) + 6
        R((48, y, w - 40, y + 76), 16, fill='#ffd766')
        size = 42
        while d.textlength(extra, font=_F(size * k)) > (w - 130) * k and size > 24:
            size -= 2
        d.text(((w / 2 + 4) * k, (y + 38) * k), extra, font=_F(size * k), anchor='mm', fill='#2b1a14')
    if len(_keep) > 400:
        _keep.clear()
    _keep[key] = im
    return im


def board(shot, at=(1300, 450), t0=None, rows=None, extra=None, extra_at=None, k=1.0, until=999.0, sfx=None):
    """the live board in the world (moves with the camera), centre `at`; `extra` appears at extra_at"""
    t0 = shot.t0 if t0 is None else t0
    if sfx:
        shot.sc.sound(t0, sfx)

    def draw(img, t, s):
        if not t0 <= t < until:
            return
        more = extra if extra and t >= (t0 if extra_at is None else extra_at) else None
        grow = kit.pop(t, t0, 0.2) if t0 > shot.t0 else 1.0
        kit.stamp_on(img, stock_board(t, rows, more, k=s), at[0] * s, at[1] * s, k * grow, 0)
    shot.draw(draw)
    return shot


# ================================================================================================ D9 comment card
def post_box(name, text, hearts=0, avatar='man', w=720, k=1.0, lit=False, size=40):
    """a comment / message card: round portrait, name, the text (wraps), a heart with its count"""
    key = ('post', name, text, hearts, avatar, w, k, lit, size)
    if key in _keep:
        return _keep[key]
    d0 = ImageDraw.Draw(Image.new('RGBA', (8, 8)))
    lines = _wrap(d0, text, _F(size), w - 190)
    h = int(104 + len(lines) * size * 1.34 + 84)
    im = Image.new('RGBA', (int((w + 24) * k), int((h + 24) * k)), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([18 * k, 20 * k, (w + 18) * k, (h + 20) * k], radius=36 * k, fill=(60, 30, 20, 80))
    d.rounded_rectangle([6 * k, 6 * k, (w + 6) * k, (h + 6) * k], radius=36 * k, fill='#fff3c4' if lit else '#fffdf8',
                        outline=INK, width=int(6 * k))
    face = face_pic(avatar, int(108 * k)) if isinstance(avatar, str) else avatar.resize((int(108 * k),) * 2, Image.LANCZOS)
    im.alpha_composite(face, (int(32 * k), int(34 * k)))
    d.text((166 * k, 64 * k), name, font=_F(36 * k), anchor='lm', fill='#2f5e9e')
    for i, t in enumerate(lines):
        d.text((166 * k, (122 + i * size * 1.34) * k), t, font=_F(size * k), anchor='lm', fill='#2b1a14')
    y = h - 40
    hx, r = 184, 17
    d.ellipse([(hx - r) * k, (y - r) * k, (hx + 2) * k, (y + 3) * k], fill=RED)
    d.ellipse([(hx - 2) * k, (y - r) * k, (hx + r) * k, (y + 3) * k], fill=RED)
    d.polygon([((hx - r) * k, (y - 5) * k), ((hx + r) * k, (y - 5) * k), (hx * k, (y + 20) * k)], fill=RED)
    d.text((216 * k, y * k), f'{hearts:,}'.replace(',', '.') if isinstance(hearts, int) else hearts, font=_F(32 * k),
           anchor='lm', fill='#5b5a60')
    d.text(((w - 36) * k, y * k), 'Trả lời', font=_F(30 * k), anchor='rm', fill='#8f8a84')
    _keep[key] = im
    return im
