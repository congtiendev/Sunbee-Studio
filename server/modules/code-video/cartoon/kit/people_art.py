"""Any character from parameters: lib.person(...) and lib.wear(...) (lib.py's public entry; see GUIDE.md "People").

A person made here is an ordinary `who` dict whose 'px' key says what to draw; every drawing hook below looks at
that key and leaves the older characters (HOST, BO, ME, CON, man(), woman()) exactly as they were."""
from contextlib import contextmanager
import numpy as np, cv2
from kit import P
import art35 as A35
import family_art as fam
import lib_art as art
import figures  # noqa: F401  (registers the presenter's hoodie)

SKIN, SKIN_SH = '#fad9c3', '#f0b99c'
TOPS = dict(tee='#5e9e8f', shirt='#cfe0f5', polo='#d9453a', tank='#f4f3ee', suit='#39404f', waistcoat='#8a5a34',
            cardigan='#8f93a8', jacket='#b59a68', coat='#fbfbfd', aodai='#c2334a', hoodie='#8e929b', dress='#e2736a',
            pyjamas='#c7aae6', apron='#5fa06a')
SHORT = ('tee', 'polo', 'dress', 'apron', 'tank')
HAIR = ('side_part', 'slick', 'bald', 'thinning', 'curly', 'bob', 'shoulder', 'bun', 'long', 'tied', 'ponytail')
GLASSES = ('plain', 'round', 'big', 'sun')
HATS = ('cap', 'non_la', 'cone', 'beanie')


def _dk(c, f=0.78):
    return '#' + ''.join('%02x' % min(255, int(int(c[i:i + 2], 16) * f)) for i in (1, 3, 5))


# ================================================================================================ the public builder
def person(sex='man', age='adult', top=None, colour=None, bottom='trousers', bottom_colour=None, inner=None, sleeve=None,
           hair=None, hair_colour=None, glasses=None, hat=None, hat_colour=None, tie=None, badge=None, scarf=None,
           necklace=False, watch=False, headphones=False, stethoscope=False, moustache=False, beard=False, eye_bags=False,
           blush=False, belly=False, shoe=None, seat=None):
    top = top or ('dress' if sex == 'woman' and age == 'child' else 'tee')
    hair = hair or (dict(man='thinning', woman='bun') if age == 'old' else
                    dict(man='side_part', woman='ponytail' if age == 'child' else 'bob'))[sex]
    for value, allowed, what in ((sex, ('man', 'woman'), 'sex'), (age, ('adult', 'old', 'child'), 'age'), (top, TOPS, 'top'),
                                 (bottom, ('trousers', 'shorts', 'skirt'), 'bottom'), (hair, HAIR, 'hair'),
                                 (glasses or 'plain', GLASSES, 'glasses'), (hat or 'cap', HATS, 'hat'),
                                 (sleeve or 'long', ('short', 'long'), 'sleeve')):
        assert value in allowed, f'{what}={value!r}: one of {" ".join(allowed)}'
    colour = colour or TOPS[top]
    inner = inner or '#fbfbfd'
    hair_c = hair_colour or ('#b9b4b0' if age == 'old' else '#2a1d19')
    low = bottom_colour or ('#f4ede0' if top == 'aodai' else colour if top in ('pyjamas', 'dress') else '#4b505b')
    shoe = shoe or ('#c9453a' if sex == 'woman' else '#5b3b2b')
    seat = seat or ('#5fb3a4' if sex == 'woman' else '#c96f4a')
    tie = '#a8322c' if tie is True or (tie is None and top == 'suit') else tie
    badge = '#2f9e4f' if badge is True else badge
    scarf = '#c9453a' if scarf is True else scarf
    necklace = '#f0c24a' if necklace is True else necklace
    hat_colour = hat_colour or dict(cap='#8a6f4c', non_la='#ecd9a0', cone='#e2596a', beanie='#7b4a6a').get(hat)
    colours = {}
    for name, c in (('shirt', colour), ('inner', inner), ('trousers', low), ('skirt', colour if top == 'dress' else low),
                    ('shoe', shoe), ('seat', seat), ('top', colour)):
        colours[name], colours[name + '_sh'] = c, _dk(c)
    colours['hood_in'] = _dk(colour, 0.88)
    colours['flower'] = '#ffffff'
    px = dict(top=top, bottom='skirt' if top == 'dress' else bottom, sleeve=sleeve or ('short' if top in SHORT else 'long'),
              hair=hair, head=1.17 if age == 'child' else 1.0, old=age == 'old', glasses=None if glasses == 'plain' else glasses,
              hat=hat, hat_c=hat_colour, tie=tie or None, badge=badge or None, scarf=scarf or None,
              necklace=necklace or None, watch=bool(watch), headphones=bool(headphones), stethoscope=bool(stethoscope),
              moustache=bool(moustache), beard=bool(beard), eye_bags=bool(eye_bags), blush=bool(blush), belly=bool(belly))
    who = dict(build='woman' if sex == 'woman' else 'man', skin=SKIN, skin_sh=SKIN_SH, hair='px_' + hair, hair_c=hair_c,
               hair_sh=_dk(hair_c, 0.66 if int(hair_c[1:3], 16) > 150 else 0.6),
               hair_hi=_dk(hair_c, 1.14) if int(hair_c[1:3], 16) > 90 else '#6b5650', glasses=glasses == 'plain',
               blush=0.95 if blush else 0.55 if sex == 'woman' or age == 'child' else 0.33,
               brow='thin' if sex == 'woman' or age == 'child' else 'thick', colours=colours, costume='px_stand', px=px,
               _p=dict(stand='px_stand', stool='px_stool', floor='px_floor'))
    if sex == 'woman':
        who['lashes'] = True
    if age == 'child':
        who['scale'] = 0.72
    return who


def wear(who, hood=None, glasses=None):
    """`who` with something put on for one shot: hood=True (own colour) or '#hex'; glasses='big' 'sun' 'round' over
    the glasses they may already have"""
    assert glasses in (None, 'round', 'big', 'sun'), 'glasses over the face: round big sun'
    px = dict(who.get('px', {}))
    out = dict(who, px=px)
    if hood:
        C = who['colours']
        own = C.get('top', C.get('shirt'))
        colour = own if hood is True else hood
        px['hood'] = colour
        if hood is not True and who['_p'].get('stand') == 'hoodie':       # another colour: the whole hoodie with it
            out['colours'] = dict(C, top=colour, top_sh=_dk(colour), hood_in=_dk(colour, 0.88))
    if glasses:
        px['over'] = glasses
    return out


# ================================================================================================ small helpers
def _poly(F, pts, colour, shade=None, off=(0.012, 0.004), width=None, smooth=False, soft=0.006, **kw):
    return F.paint(F.m_poly(pts, smooth=smooth), colour, shade=shade, off=off, soft=soft, width=width, **kw)


def _mirror(half):
    """a polygon from its right half, listed from top to bottom"""
    return [(x, y) for x, y in half] + [(-x, y) for x, y in reversed(half)]


def _neck(F, who):
    _poly(F, [(-0.022, -0.800), (0.022, -0.800), (0.023, -0.745), (0.0, -0.736), (-0.023, -0.745)], who['skin'], who['skin_sh'],
          smooth=True)


def _torso_pts(who, loose=0.0):
    pts = art.TORSO_W if who['build'] == 'woman' else fam.TORSO_M
    belly = 0.026 if who['px'].get('belly') else 0.0
    out = []
    for x, y in pts:
        w = loose * min(1.0, max(0.0, (y + 0.75) / 0.06)) + belly * max(0.0, 1 - abs(y + 0.545) / 0.13)
        out.append((x + np.sign(x) * w, y))
    return out


def _collar_points(F, who, colour, shade, spread=0.048):
    for s in (-1, 1):
        _poly(F, [(s * 0.030, -0.764), (s * 0.004, -0.718), (s * 0.042, -0.715), (s * spread, -0.750)], colour, shade, (0.004, 0.0),
              F.lw * 0.85, smooth=True, soft=0.002)


def _buttons(F, x, ys, colour='#ffffff', r=0.0042):
    for y in ys:
        F.paint(F.m_ell(x, y, r, r), colour, width=F.iw * 0.7)


def _tie(F, colour, end=-0.565):
    _poly(F, [(-0.012, -0.728), (0.012, -0.728), (0.022, end - 0.022), (0.0, end + 0.008), (-0.022, end - 0.022)], colour, _dk(colour),
          width=F.lw * 0.75)
    _poly(F, [(-0.014, -0.748), (0.014, -0.748), (0.010, -0.724), (-0.010, -0.724)], colour, _dk(colour), width=F.lw * 0.75)


def _v(F, who, depth, colour, shade, half=0.034):
    return _poly(F, [(-half, -0.756), (half, -0.756), (0.0, depth)], colour, shade, (0.006, 0.0), F.lw * 0.75)


def _round_neck(F, who):
    _poly(F, [(-0.027, -0.754), (0.027, -0.754), (0.016, -0.734), (0.0, -0.728), (-0.016, -0.734)], who['skin'], who['skin_sh'],
          (0.008, 0.0), F.lw * 0.8, smooth=True)
    F.ink([(-0.033, -0.752), (-0.020, -0.728), (0.0, -0.720), (0.020, -0.728), (0.033, -0.752)], w=F.lw * 0.8, taper=(1, 1))


def _pose(who):
    return who['costume'].split('_')[1]


def _aodai_panel(F, who):
    C = who['colours']
    wide = who['build'] == 'man'
    w = 0.012 if wide else 0.0
    end, hw = dict(stand=(-0.135, 0.100), stool=(-0.265, 0.108), floor=(-0.362, 0.118))[_pose(who)]
    pts = [(-0.068 - w, -0.575), (0.068 + w, -0.575), (0.086 + w, -0.475), (hw + w, end), (0.0, end + 0.008), (-hw - w, end),
           (-0.086 - w, -0.475)]
    m = F.m_poly(pts, smooth=False)
    F.paint(m, C['shirt'], shade=C['shirt_sh'], off=(0.028, -0.004), soft=0.01)
    for s in (-1, 1):
        F.ink([(s * 0.030, -0.55), (s * 0.044, (-0.55 + end) / 2), (s * 0.052, end - 0.006)], w=F.iw * 0.7, taper=(5, 2))


def _coat_body(F, who):
    C = who['colours']
    end = dict(stand=-0.300, stool=-0.385, floor=-0.375)[_pose(who)]
    body = _torso_pts(who, 0.006)
    right = [(x, y) for x, y in body if x > 0 and y < -0.50]
    right = sorted(right, key=lambda p: p[1]) + [(0.096, -0.51), (0.118, end)]
    return F.paint(F.m_poly(_mirror(right)), C['shirt'], shade=C['shirt_sh'], off=(0.034, 0.0), soft=0.01), end


# ================================================================================================ tops
def upper(F, who, arms):
    px, C = who['px'], who['colours']
    top = px['top']
    SH, SHS, IN, INS = C['shirt'], C['shirt_sh'], C['inner'], C['inner_sh']
    _neck(F, who)
    if top == 'hoodie':
        torso = P.COSTUMES['hoodie']['upper'](F, who, arms)
    elif top == 'tank':
        torso = F.paint(F.m_poly(_torso_pts(who)), who['skin'], shade=who['skin_sh'], off=(0.020, 0.0), soft=0.01)
        wm = 0.0 if who['build'] == 'man' else -0.012
        half = [(0.038, -0.746), (0.058, -0.742), (0.070 + wm, -0.690), (0.092 + wm, -0.650), (0.092 + wm * 1.5, -0.560),
                (0.092, -0.478)]
        neckline = [(-0.038, -0.746), (-0.024, -0.700), (0.0, -0.690), (0.024, -0.700)]
        pts = neckline + half + [(-x, y) for x, y in reversed(half[1:])]
        if px['belly']:
            pts = [(x + np.sign(x) * (0.022 if -0.62 < y < -0.50 else 0.0), y) for x, y in pts]
        _poly(F, pts, SH, SHS, (0.028, 0.0))
    elif top == 'coat':
        torso, end = _coat_body(F, who)
        _v(F, who, -0.625, IN, INS)
        for s in (-1, 1):
            _poly(F, [(s * 0.032, -0.758), (s * 0.058, -0.744), (s * 0.056, -0.705), (s * 0.044, -0.696), (s * 0.004, -0.622)], SH,
                  SHS, (0.006, 0.0), F.lw * 0.75)
            F.ink([(s * 0.036, -0.470), (s * 0.084, -0.470), (s * 0.084, -0.405), (s * 0.038, -0.405), (s * 0.036, -0.470)],
                  w=F.iw * 0.9, taper=(1, 1))
        F.ink([(0.0, -0.622), (0.0, end + 0.004)], w=F.iw * 0.9, taper=(1, 1))
        _buttons(F, 0.011, (-0.595, -0.530, -0.465), '#c6ccd8', 0.005)
        F.ink([(0.040, -0.660), (0.078, -0.660)], w=F.iw * 0.9, taper=(1, 1))
        _poly(F, [(0.052, -0.682), (0.059, -0.682), (0.059, -0.660), (0.052, -0.660)], '#d9342b', width=F.iw * 0.6)
    else:
        loose = 0.006 if top in ('jacket', 'suit', 'cardigan') else 0.0
        base, base_sh = (IN, INS) if top in ('waistcoat', 'apron') else (SH, SHS)
        torso = F.paint(F.m_poly(_torso_pts(who, loose)), base, shade=base_sh, off=(0.033, 0.0), soft=0.01)
        if top in ('tee', 'dress', 'apron'):
            _round_neck(F, who)
            if top == 'dress':
                F.ink([(-0.070, -0.578), (0.0, -0.566), (0.070, -0.578)], w=F.lw * 0.9, taper=(2, 2))
        if top == 'shirt':
            _v(F, who, -0.712, who['skin'], who['skin_sh'], 0.026)
            F.ink([(0.0, -0.710), (0.0, -0.482)], w=F.iw * 0.8, taper=(1, 1))
            _buttons(F, 0.007, (-0.675, -0.620, -0.565, -0.515))
            if px['tie']:
                _tie(F, px['tie'])
            _collar_points(F, who, SH, SHS)
        if top == 'polo':
            _v(F, who, -0.708, who['skin'], who['skin_sh'], 0.025)
            _poly(F, [(-0.010, -0.712), (0.010, -0.712), (0.010, -0.645), (-0.010, -0.645)], SH, SHS, (0.003, 0.0), F.iw)
            _buttons(F, 0.0, (-0.692, -0.664), r=0.0036)
            _collar_points(F, who, _dk(SH, 0.9), _dk(SH, 0.7), 0.054)
        if top == 'suit':
            _v(F, who, -0.590, IN, INS, 0.036)
            if px['tie']:
                _tie(F, px['tie'], -0.610)
            _collar_points(F, who, IN, INS, 0.036)
            for s in (-1, 1):
                _poly(F, [(s * 0.032, -0.760), (s * 0.062, -0.744), (s * 0.064, -0.712), (s * 0.050, -0.702), (s * 0.056, -0.692),
                          (s * 0.004, -0.588)], _dk(SH, 0.9), SHS, (0.008, 0.0), F.lw * 0.75)
                F.ink([(s * 0.048, -0.530), (s * 0.078, -0.532)], w=F.iw * 0.8, taper=(1, 1))
            _buttons(F, 0.008, (-0.560, -0.515), _dk(SH, 0.55), 0.005)
            F.ink([(0.002, -0.588), (0.002, -0.480)], w=F.iw * 0.9, taper=(1, 1))
        if top == 'jacket':
            _poly(F, [(-0.030, -0.756), (0.030, -0.756), (0.014, -0.482), (-0.014, -0.482)], IN, INS, (0.008, 0.0), F.lw * 0.75)
            for s in (-1, 1):
                _poly(F, [(s * 0.030, -0.766), (s * 0.064, -0.748), (s * 0.070, -0.714), (s * 0.024, -0.690)], _dk(SH, 0.92), SHS,
                      (0.005, 0.0), F.lw * 0.8)
                F.ink([(s * 0.042, -0.585), (s * 0.072, -0.545)], w=F.iw, taper=(1, 1))
                F.ink([(s * 0.030, -0.660), (s * 0.058, -0.660)], w=F.iw * 0.8, taper=(1, 1))
            F.ink([(-0.084, -0.498), (-0.016, -0.498)], w=F.iw * 0.9, taper=(1, 1))
            F.ink([(0.016, -0.498), (0.084, -0.498)], w=F.iw * 0.9, taper=(1, 1))
        if top == 'cardigan':
            _v(F, who, -0.575, IN, INS, 0.040)
            F.ink([(-0.033, -0.754), (-0.018, -0.726), (0.0, -0.718), (0.018, -0.726), (0.033, -0.754)], w=F.iw, taper=(1, 1))
            for s in (-1, 1):
                F.ink([(s * 0.050, -0.752), (s * 0.028, -0.655), (s * 0.008, -0.578)], w=F.lw * 0.9, taper=(1, 1))
                F.ink([(s * 0.038, -0.530), (s * 0.072, -0.530)], w=F.iw, taper=(1, 1))
            F.ink([(0.0, -0.575), (0.0, -0.482)], w=F.iw * 0.9, taper=(1, 1))
            _buttons(F, 0.009, (-0.548, -0.505), _dk(SH, 0.55), 0.005)
            F.ink([(-0.085, -0.496), (0.0, -0.494), (0.085, -0.496)], w=F.iw * 0.8, taper=(2, 2))
        if top == 'waistcoat':
            _v(F, who, -0.712, who['skin'], who['skin_sh'], 0.024)
            if px['tie']:
                _tie(F, px['tie'])
            _collar_points(F, who, IN, INS)
            w = 0.0 if who['build'] == 'man' else -0.014
            half = [(0.050, -0.750), (0.078, -0.741), (0.074 + w / 2, -0.680), (0.096 + w, -0.640), (0.087 + w, -0.550),
                    (0.092 + w, -0.482), (0.020, -0.466), (0.001, -0.482)]
            belly = 0.022 if px['belly'] else 0.0
            half = [(x + (belly if -0.62 < y < -0.49 else 0.0), y) for x, y in half]
            _poly(F, half + [(-0.001, -0.615), (-0.012, -0.640)] + [(-x, y) for x, y in reversed(half[:-1])], SH, SHS, (0.026, 0.0))
            _v(F, who, -0.615, IN, INS, 0.048)
            if px['tie']:
                _tie(F, px['tie'], -0.628)
            _collar_points(F, who, IN, INS)
            F.ink([(0.0, -0.615), (0.0, -0.486)], w=F.iw * 0.9, taper=(1, 1))
            _buttons(F, 0.009, (-0.590, -0.550, -0.510), '#f3d27a', 0.0048)
            for s in (-1, 1):
                F.ink([(s * 0.042, -0.545), (s * 0.072, -0.548)], w=F.iw * 0.8, taper=(1, 1))
        if top == 'pyjamas':
            fam._dots(F, torso, C, ((-0.064, -0.700), (-0.034, -0.650), (0.040, -0.690), (0.064, -0.630), (-0.056, -0.575),
                                    (0.028, -0.580), (-0.022, -0.515), (0.060, -0.520), (-0.070, -0.505), (0.024, -0.500)))
            _v(F, who, -0.708, who['skin'], who['skin_sh'], 0.026)
            for s in (-1, 1):
                _poly(F, [(s * 0.028, -0.762), (s * 0.003, -0.710), (s * 0.034, -0.700), (s * 0.056, -0.742)], '#ffffff', '#e4e2ee',
                      (0.004, 0.0), F.lw * 0.8)
            F.ink([(0.0, -0.710), (0.0, -0.482)], w=F.iw * 0.8, taper=(1, 1))
            _buttons(F, 0.009, (-0.665, -0.610, -0.555, -0.505), '#ffffff', 0.0046)
            F.ink([(0.036, -0.660), (0.074, -0.660), (0.072, -0.622), (0.040, -0.622), (0.036, -0.660)], w=F.iw * 0.8, taper=(1, 1))
        if top == 'aodai':
            _aodai_panel(F, who)
            _poly(F, [(-0.026, -0.778), (0.026, -0.778), (0.032, -0.748), (0.0, -0.740), (-0.032, -0.748)], SH, SHS, (0.004, 0.0),
                  F.lw * 0.8, smooth=True)
            F.ink([(0.0, -0.742), (0.030, -0.722), (0.066, -0.708), (0.082, -0.676)], w=F.lw * 0.8, taper=(1, 2))
            _buttons(F, 0.014, (-0.730,), '#f3d27a', 0.0042)
            _buttons(F, 0.046, (-0.714,), '#f3d27a', 0.0042)
            _buttons(F, 0.077, (-0.690,), '#f3d27a', 0.0042)
        if top == 'apron':
            end = dict(stand=-0.270, stool=-0.385, floor=-0.375)[_pose(who)]
            for s in (-1, 1):
                F.paint(F.m_tube([(s * 0.026, -0.756), (s * 0.046, -0.672)], [0.0062, 0.0062]), SH, shade=SHS, width=F.iw)
            _poly(F, [(-0.050, -0.678), (0.050, -0.678), (0.060, -0.580), (0.095, -0.565), (0.112, end), (-0.112, end),
                      (-0.095, -0.565), (-0.060, -0.580)], SH, SHS, (0.030, -0.004))
            F.ink([(-0.092, -0.565), (0.0, -0.558), (0.092, -0.565)], w=F.lw, taper=(1, 1))
            F.ink([(-0.052, -0.520), (0.052, -0.520), (0.046, -0.455), (-0.046, -0.455), (-0.052, -0.520)], w=F.iw * 0.9, taper=(1, 1))
    if top in ('tee', 'tank', 'dress', 'hoodie') and px['tie']:
        _tie(F, px['tie'])
    _extras_body(F, who)
    for s in (-1, 1):
        if arms[s]['raised'] and top not in ('tank', 'hoodie'):
            F.ink([(s * 0.092, -0.700), (s * 0.072, -0.686), (s * 0.052, -0.676)], w=F.iw * 0.45, taper=(2, 5))
    return torso


def _extras_body(F, who):
    px = who['px']
    if px['scarf']:
        c = px['scarf']
        _poly(F, [(0.006, -0.740), (0.048, -0.744), (0.064, -0.610), (0.030, -0.600)], c, _dk(c), (0.008, 0.0))
        for x in (0.036, 0.046, 0.056):
            F.ink([(x, -0.604), (x + 0.002, -0.584)], w=F.iw * 1.2, taper=(1, 1))
        _poly(F, [(-0.046, -0.778), (0.0, -0.760), (0.046, -0.778), (0.056, -0.740), (0.0, -0.718), (-0.056, -0.740)], c, _dk(c),
              (0.006, 0.008), smooth=True)
        F.ink([(-0.042, -0.752), (0.0, -0.738), (0.042, -0.752)], w=F.iw * 0.8, taper=(3, 3))
    if px['necklace']:
        pts = [(-0.030, -0.750), (-0.022, -0.724), (0.0, -0.710), (0.022, -0.724), (0.030, -0.750)]
        F.ink(pts, w=F.lw * 1.1, taper=(1, 1))
        for i, (x, y) in enumerate(((-0.026, -0.736), (-0.015, -0.719), (0.0, -0.711), (0.015, -0.719), (0.026, -0.736))):
            F.paint(F.m_ell(x, y, 0.0058, 0.0058), px['necklace'], width=F.iw * 0.7)
        F.paint(F.m_ell(0.0, -0.698, 0.0095, 0.0105), px['necklace'], shade=_dk(px['necklace']), width=F.iw * 0.8)
    if px['badge']:
        c = px['badge']
        for s in (-1, 1):
            F.paint(F.m_tube([(s * 0.028, -0.752), (s * 0.004, -0.630)], [0.0048, 0.0048]), c, width=F.iw)
        _poly(F, [(-0.026, -0.632), (0.026, -0.632), (0.026, -0.568), (-0.026, -0.568)], '#ffffff', '#dfe3ea', (0.006, 0.0), F.lw * 0.8)
        _poly(F, [(-0.025, -0.631), (0.025, -0.631), (0.025, -0.618), (-0.025, -0.618)], c, width=F.iw * 0.5)
        _poly(F, [(-0.018, -0.610), (-0.002, -0.610), (-0.002, -0.588), (-0.018, -0.588)], '#b9c4d4', width=F.iw * 0.5)
        for y, x1 in ((-0.605, 0.019), (-0.594, 0.014), (-0.578, 0.019)):
            F.ink([(0.002 if y < -0.59 else -0.016, y), (x1, y)], w=F.iw * 0.7, taper=(1, 1))
    if px['headphones']:
        white, grey, dark = '#f7f7f5', '#c9ccd4', '#8d919c'
        F.paint(F.m_tube([(-0.052, -0.742), (-0.038, -0.772), (0.0, -0.784), (0.038, -0.772), (0.052, -0.742)], [0.009] * 5), white,
                shade=grey, off=(0.004, 0.003), width=F.lw * 0.8)
        for s in (-1, 1):
            F.paint(F.m_ell(s * 0.052, -0.720, 0.021, 0.029, s * 0.35), white, shade=grey, off=(0.008, 0.004), soft=0.004)
            F.paint(F.m_ell(s * 0.043, -0.719, 0.009, 0.022, s * 0.35), dark, width=F.iw * 0.8)
    if px['stethoscope']:
        for s in (-1, 1):
            F.paint(F.m_tube([(s * 0.026, -0.760), (s * 0.052, -0.700), (s * 0.040, -0.650 if s < 0 else -0.590)], [0.0052] * 3),
                    '#4a4f5c', width=F.iw)
        F.paint(F.m_ell(0.040, -0.580, 0.015, 0.015), '#c9ccd4', shade='#8d919c', width=F.lw * 0.8)
        F.paint(F.m_ell(-0.040, -0.644, 0.0075, 0.0075), '#4a4f5c', width=F.iw)


# ================================================================================================ sleeves
def sleeve(F, who, k_, s, cap):
    px, C = who['px'], who['colours']
    top = px['top']
    key = 'inner' if top in ('waistcoat', 'apron') else 'shirt'
    colour, shade = C[key], C[key + '_sh']
    S0, E, W = k_['S0'], k_['E'], k_['W']
    fd = P.unit(W - E)
    if top == 'tank':
        pass
    elif px['sleeve'] == 'short':
        fam.short_sleeve(F, dict(who, colours=dict(C, shirt=colour, shirt_sh=shade)), k_, s, cap)
    else:
        r = [0.0265, 0.0252, 0.0215, 0.0180] if who['build'] == 'woman' else [0.0300, 0.0285, 0.0235, 0.0190]
        fat = dict(suit=0.0016, jacket=0.0026, coat=0.0024, hoodie=0.0034, cardigan=0.0018).get(top, 0.0)
        r = [v + fat for v in r]
        end = W - fd * (0.032 if top == 'suit' else 0.016)
        if top == 'suit':
            F.paint(F.m_tube([W - fd * 0.040, W - fd * 0.013], [0.0182, 0.0178]), C['inner'], shade=C['inner_sh'], width=F.lw * 0.8)
        F.paint(F.m_tube([S0, S0 + (E - S0) * 0.45, E, end], r), colour, shade=shade, off=(0.012, 0.004), soft=0.006, hide=cap)
        if top in ('hoodie', 'cardigan', 'jacket'):
            F.paint(F.m_tube([W - fd * 0.030, W - fd * 0.012], [r[3] * 1.02, r[3] * 0.98]), shade, shade=shade, width=F.lw * 0.75)
    if px['watch'] and s == 1:
        nw = np.array([-fd[1], fd[0]]); m0 = W - fd * 0.001
        a, b = nw * 0.018, fd * 0.0055
        F.paint(F.m_poly([m0 + a - b, m0 + a + b, m0 - a + b, m0 - a - b], smooth=False), '#7a4a2c', width=F.iw * 0.9)
        F.paint(F.m_ell(m0[0], m0[1], 0.0085, 0.0085), '#f1ede2', width=F.iw)
        F.ink([(m0[0], m0[1] - 0.004), (m0[0], m0[1]), (m0[0] + 0.003, m0[1])], w=F.iw * 0.5, taper=(1, 1))


# ================================================================================================ legs, by posture
def _leg_dots(F, C, tubes):
    for joints, radii, pts in tubes:
        fam._dots(F, F.m_tube(joints, radii), C, pts, 0.0068)


def lower_stand(F, who, legs):
    px, C = who['px'], who['colours']
    if px['bottom'] == 'skirt':
        art.skirt_lower(F, who, legs)
    elif px['bottom'] == 'shorts':
        for s in (-1, 1):
            g = legs[s]
            F.paint(F.m_tube([(s * 0.047, -0.36), g['knee'], g['ankle'] + np.array([0.0, 0.012])], [0.030, 0.023, 0.016]), who['skin'],
                    shade=who['skin_sh'], off=(0.008, 0.0), soft=0.005)
            P.shoe(F, g['ankle'], s, g['turn'], C['shoe'], C['shoe_sh'])
        m = F.m_poly([(-0.090, -0.515), (0.090, -0.515), (0.094, -0.42), (-0.094, -0.42)], smooth=False)
        for s in (-1, 1):
            m |= F.m_tube([(s * 0.047, -0.44), (s * 0.050, -0.285)], [0.045, 0.040])
        F.paint(m, C['trousers'], shade=C['trousers_sh'], off=(0.02, 0.0), soft=0.008)
        F.ink([(0.0, -0.42), (0.0, -0.36)], w=F.iw * 0.9, taper=(1, 2))
    else:
        P.office_lower(F, who, legs)
        if px['top'] == 'pyjamas':
            _leg_dots(F, C, [([legs[s]['hip'], legs[s]['knee'], legs[s]['ankle']], [0.040, 0.035, 0.034],
                              ((s * 0.056, -0.34), (s * 0.040, -0.22), (s * 0.062, -0.12))) for s in (-1, 1)])


def lower_stool(F, who, legs):
    px, C = who['px'], who['colours']
    if px['bottom'] == 'skirt':
        art.sit_skirt(F, who, legs)
    elif px['bottom'] == 'shorts':
        A35.sit_lower(F, dict(who, colours=dict(C, trousers=who['skin'], trousers_sh=who['skin_sh'])), legs)
        for s in (-1, 1):
            F.paint(F.m_tube([(s * 0.050, -0.462), (s * 0.086, -0.408), (s * 0.089, -0.360)], [0.051, 0.047, 0.040]), C['trousers'],
                    shade=C['trousers_sh'], off=(0.010, -0.010), soft=0.008)
    else:
        A35.sit_lower(F, who, legs)
        if px['top'] == 'pyjamas':
            _leg_dots(F, C, [([(s * 0.086, -0.402), (s * 0.094, -0.222)], [0.036, 0.030],
                              ((s * 0.080, -0.345), (s * 0.100, -0.270))) for s in (-1, 1)])


def lower_floor(F, who, legs):
    px, C = who['px'], who['colours']
    if px['bottom'] == 'skirt':
        fam.crossed(shorts=True)(F, who, legs)
        _poly(F, [(-0.090, -0.515), (0.090, -0.515), (0.165, -0.450), (0.232, -0.400), (0.175, -0.355), (0.0, -0.335),
                  (-0.175, -0.355), (-0.232, -0.400), (-0.165, -0.450)], C['skirt'], C['skirt_sh'], (0.018, -0.012), smooth=True)
        for s in (-1, 1):
            F.ink([(s * 0.030, -0.47), (s * 0.085, -0.40), (s * 0.110, -0.355)], w=F.iw * 0.7, taper=(5, 2))
    else:
        fam.crossed(shorts=px['bottom'] == 'shorts', flowers=px['top'] == 'pyjamas')(F, who, legs)


# ================================================================================================ seen from behind
LOWER = dict(stand=lower_stand, stool=lower_stool, floor=lower_floor)


def back(F, who, arms, legs):
    px, C = who['px'], who['colours']
    top = px['top']
    SH, SHS = C['shirt'], C['shirt_sh']
    LOWER[_pose(who)](F, who, legs)
    _neck(F, who)
    if top == 'coat':
        torso, end = _coat_body(F, who)
        F.ink([(0.0, -0.60), (0.0, end + 0.004)], w=F.iw * 0.8, taper=(3, 1))
        F.ink([(-0.050, -0.560), (0.050, -0.560)], w=F.lw, taper=(1, 1))
    else:
        base, base_sh = (who['skin'], who['skin_sh']) if top == 'tank' else (C['inner'], C['inner_sh']) if top == 'apron' else (SH, SHS)
        torso = F.paint(F.m_poly(_torso_pts(who)), base, shade=base_sh, off=(0.030, 0.0), soft=0.01)
    if top == 'tank':
        _poly(F, [(-0.058, -0.742), (-0.036, -0.744), (0.0, -0.715), (0.036, -0.744), (0.058, -0.742), (0.072, -0.690),
                  (0.092, -0.650), (0.092, -0.478), (-0.092, -0.478), (-0.092, -0.650), (-0.072, -0.690)], SH, SHS, (0.028, 0.0))
    elif top == 'aodai':
        _aodai_panel(F, who)
    elif top == 'apron':
        for s in (-1, 1):
            F.paint(F.m_tube([(s * 0.028, -0.756), (-s * 0.070, -0.568)], [0.0065, 0.0065]), SH, shade=SHS, width=F.iw)
        F.paint(F.m_tube([(-0.082, -0.562), (0.082, -0.562)], [0.010, 0.010]), SH, shade=SHS, width=F.iw)
        for s in (-1, 1):
            F.paint(F.m_ell(s * 0.022, -0.555, 0.020, 0.010, s * 0.4), SH, width=F.iw)
            F.paint(F.m_tube([(0.0, -0.560), (s * 0.020, -0.500)], [0.0055, 0.0055]), SH, width=F.iw)
    elif top == 'hoodie' and not px.get('hood'):
        _poly(F, [(-0.064, -0.752), (0.064, -0.752), (0.052, -0.680), (0.0, -0.650), (-0.052, -0.680)], _dk(SH, 0.92), SHS,
              (0.008, 0.008), smooth=True)
    elif top in ('suit', 'jacket'):
        F.ink([(0.0, -0.66), (0.0, -0.482)], w=F.iw * 0.7, taper=(3, 1))
    elif top == 'dress':
        F.ink([(0.0, -0.735), (0.0, -0.575)], w=F.iw * 0.9, taper=(1, 1))
        F.ink([(-0.070, -0.578), (0.070, -0.578)], w=F.lw * 0.9, taper=(2, 2))
    if top == 'aodai':
        _poly(F, [(-0.026, -0.778), (0.026, -0.778), (0.028, -0.750), (-0.028, -0.750)], SH, SHS, (0.004, 0.0), F.lw * 0.8)
    elif top not in ('tank', 'hoodie', 'apron'):
        F.ink([(-0.036, -0.752), (0.0, -0.738), (0.036, -0.752)], w=F.lw, taper=(1, 1))
    if px['scarf']:
        F.paint(F.m_tube([(-0.038, -0.756), (0.0, -0.744), (0.038, -0.756)], [0.016] * 3), px['scarf'], shade=_dk(px['scarf']))
    if px['badge']:
        F.ink([(-0.028, -0.754), (0.0, -0.744), (0.028, -0.754)], w=F.lw * 1.6, taper=(1, 1))
    return torso


for _pose_name, _lower in LOWER.items():
    P.COSTUMES['px_' + _pose_name] = dict(lower=_lower, upper=upper, sleeve=sleeve, back=back)
# the presenter cross-legged on the floor, in the hoodie
P.COSTUMES['hoodie_floor'] = dict(lower=fam.crossed(), upper=P.COSTUMES['hoodie']['upper'], sleeve=P.COSTUMES['hoodie']['sleeve'])


# ================================================================================================ hair
def _is_back(F):
    return F.f < 0                                  # P.draw mirrors the figure to show its back


@contextmanager
def _head_size(F, who):
    """a child's head is bigger on the same neck"""
    k = (who.get('px') or {}).get('head', 1.0)
    x, y, h = F.x, F.y, F.h
    if k != 1.0:
        F.h, F.y = h * k, y + 0.76 * h * (k - 1)
    try:
        yield
    finally:
        F.x, F.y, F.h = x, y, h


def _hp(F, who, pts, off=(0.012, 0.006), **kw):
    kw.setdefault('smooth', True)
    return F.paint(F.m_poly(pts, **kw), who['hair_c'], shade=who['hair_sh'], off=off, soft=0.006)


def _shine(F, who, x, y, rx, ang=0.0, k=0.7):
    F.soft(F.m_ell(x, y, rx, 0.0062, ang), who['hair_hi'], 0.003, k)


def _fringe(F, who):
    """a light fringe over the forehead"""
    pts = [(-0.072, -0.862), (-0.072, -0.918), (-0.040, -0.944), (0.0, -0.950), (0.040, -0.944), (0.072, -0.918), (0.072, -0.862),
           (0.058, -0.882), (0.046, -0.874), (0.032, -0.890), (0.016, -0.876), (0.002, -0.892), (-0.014, -0.877), (-0.030, -0.892),
           (-0.046, -0.874), (-0.058, -0.884)]
    _hp(F, who, pts, off=(0.010, 0.004), smooth=False)


def _side_locks(F, who, outer, end):
    for s in (-1, 1):
        lock = [(s * 0.050, -0.920), (s * 0.064, -0.880), (s * 0.068, -0.830), (s * 0.060, end + 0.006), (s * 0.072, end + 0.016),
                (s * outer, end - 0.004), (s * (outer + 0.002), -0.860), (s * 0.072, -0.915)]
        _hp(F, who, lock, off=(0.008, 0.004))
        F.ink([(s * 0.064, -0.905), (s * 0.077, -0.850), (s * 0.074, end + 0.02)], w=F.iw * 0.55, taper=(3, 5))


def _curls_at(F, who, spots):
    m = F.blank()
    for x, y, r in spots:
        m |= F.m_ell(x, y, r, r)
    F.paint(m, who['hair_c'], shade=who['hair_sh'], off=(0.012, 0.006), soft=0.006)
    for x, y, r in spots[1::2]:
        F.ink([(x - r * 0.45, y + r * 0.05), (x - r * 0.1, y - r * 0.45), (x + r * 0.4, y - r * 0.15), (x + r * 0.15, y + r * 0.25)],
              w=F.iw * 0.6, taper=(2, 3))


def _dome(F, who):
    """a bare crown: skin over the top of the face's outline"""
    m = F.m_poly([(-0.069, -0.856), (-0.066, -0.900), (-0.046, -0.933), (0.0, -0.948), (0.046, -0.933), (0.066, -0.900),
                  (0.069, -0.856)])
    hide = F.m_poly([(-0.09, -0.882), (0.09, -0.882), (0.09, -0.80), (-0.09, -0.80)], smooth=False)
    F.paint(m, who['skin'], shade=who['skin_sh'], off=(0.012, 0.004), soft=0.008, hide=hide)
    F.soft(F.m_ell(-0.022, -0.920, 0.017, 0.008, -0.4), '#ffffff', 0.004, 0.55, kind='fx')


CURL_BEHIND = [(-0.072, -0.800, 0.026), (-0.092, -0.838, 0.028), (-0.092, -0.888, 0.030), (-0.068, -0.935, 0.032),
               (-0.026, -0.958, 0.033), (0.026, -0.958, 0.033), (0.068, -0.935, 0.032), (0.092, -0.888, 0.030),
               (0.092, -0.838, 0.028), (0.072, -0.800, 0.026), (0.0, -0.920, 0.050)]


def hair_back(F, who):
    """behind the face (front view)"""
    style = who['px']['hair']
    if style in ('side_part', 'slick'):
        P.hair_side_part_back(F, who)
    elif style == 'curly':
        _curls_at(F, who, CURL_BEHIND)
    elif style == 'bun':
        P.hair_bun_back(F, who)
    elif style in ('bob', 'shoulder', 'long', 'tied', 'ponytail'):
        _hp(F, who, [(-0.078, -0.845), (-0.082, -0.905), (-0.052, -0.942), (0.0, -0.952), (0.052, -0.942), (0.082, -0.905),
                     (0.078, -0.845), (0.066, -0.80), (-0.066, -0.80)])


def hair_front(F, who, nod):
    style = who['px']['hair']
    if style == 'side_part':
        P.hair_side_part_front(F, who, nod)
    elif style == 'slick':
        P.hair_slick_front(F, who, nod)
    elif style in ('bald', 'thinning'):
        _dome(F, who)
        for s in (-1, 1):
            _hp(F, who, [(s * 0.056, -0.900), (s * 0.074, -0.893), (s * 0.082, -0.862), (s * 0.079, -0.828), (s * 0.070, -0.818),
                         (s * 0.066, -0.850), (s * 0.058, -0.872)], off=(0.006, 0.004))
        if style == 'thinning':
            for x0, x1, y in ((0.060, -0.040, -0.934), (0.062, -0.022, -0.922), (0.052, -0.048, -0.942)):
                F.ink([(x0, y + 0.020), ((x0 + x1) / 2, y - 0.008), (x1, y + 0.006)], w=F.iw * 0.9, taper=(2, 6))
    elif style == 'curly':
        _curls_at(F, who, [(-0.060, -0.900, 0.021), (-0.038, -0.924, 0.024), (-0.008, -0.932, 0.025), (0.024, -0.928, 0.025),
                           (0.050, -0.913, 0.023), (0.066, -0.890, 0.018), (-0.070, -0.874, 0.016)])
    elif style == 'bun':
        P.hair_bun_front(F, who, nod)
    elif style in ('bob', 'shoulder'):
        _side_locks(F, who, 0.089, -0.782 if style == 'bob' else -0.730)
        _fringe(F, who)
        _shine(F, who, -0.026, -0.926, 0.024, -0.3)
    elif style in ('long', 'tied'):
        for s in (-1, 1):
            end = -0.705 if style == 'long' else -0.790
            out = 0.090 if style == 'long' else 0.080
            _hp(F, who, [(0.0, -0.946), (s * 0.004, -0.912), (s * 0.036, -0.896), (s * 0.058, -0.872), (s * 0.068, -0.832),
                         (s * 0.067, -0.790), (s * 0.072, end), (s * (out + 0.004), end + 0.004), (s * out, -0.830),
                         (s * 0.082, -0.900), (s * 0.052, -0.940)], off=(0.008, 0.004))
            F.ink([(s * 0.016, -0.928), (s * 0.052, -0.906), (s * 0.076, -0.852)], w=F.iw * 0.55, taper=(2, 5))
            _shine(F, who, s * 0.040, -0.922, 0.018, s * 0.45)
    elif style == 'ponytail':
        _hp(F, who, [(0.0, -0.952), (-0.048, -0.942), (-0.074, -0.912), (-0.078, -0.850), (-0.068, -0.846), (-0.060, -0.884),
                     (-0.024, -0.893), (0.014, -0.910), (0.040, -0.894), (0.062, -0.878), (0.069, -0.846), (0.078, -0.850),
                     (0.074, -0.912), (0.048, -0.942)], off=(0.010, 0.004))
        for p in ([(-0.040, -0.905), (0.0, -0.934), (0.036, -0.942)], [(0.046, -0.900), (0.052, -0.922), (0.046, -0.940)]):
            F.ink(p, w=F.iw * 0.55, taper=(2, 5))
        F.paint(F.m_ell(0.050, -0.945, 0.016, 0.011, 0.6), '#e2596a', width=F.iw)
    _face_marks(F, who, nod)


def _face_marks(F, who, nod):
    """age, tiredness, blush, moustache and beard: on the face, under the eyes and mouth"""
    px = who['px']
    F.fy = nod
    line = lambda pts, w=0.55: F.ink(pts, w=F.iw * w, taper=(2, 3))
    if px['old']:
        line([(-0.026, -0.884), (0.0, -0.887), (0.026, -0.884)])
        line([(-0.018, -0.874), (0.0, -0.876), (0.018, -0.874)])
        for s in (-1, 1):
            line([(s * 0.014, -0.808), (s * 0.026, -0.796), (s * 0.028, -0.783)], 0.65)
            line([(s * 0.050, -0.838), (s * 0.058, -0.840)])
            line([(s * 0.050, -0.831), (s * 0.057, -0.827)])
            line([(s * 0.020, -0.817), (s * 0.033, -0.815), (s * 0.045, -0.819)])
    if px['eye_bags']:
        for s in (-1, 1):
            F.soft(F.m_ell(s * 0.031, -0.817, 0.017, 0.0075), '#6d5a86', 0.0025, 0.75)
            line([(s * 0.016, -0.816), (s * 0.031, -0.810), (s * 0.046, -0.817)], 0.8)
    if px['blush']:
        for s in (-1, 1):
            F.soft(F.m_ell(s * 0.046, -0.803, 0.019, 0.010), '#e8605c', 0.005, 0.6)
            for d in (-0.008, 0.001, 0.010):
                F.ink([(s * 0.046 + d - 0.003, -0.799), (s * 0.046 + d + 0.003, -0.808)], w=F.iw * 0.6, taper=(1, 1))
    if px['beard']:
        _hp(F, who, [(-0.067, -0.818), (-0.052, -0.792), (-0.032, -0.781), (-0.018, -0.774), (0.0, -0.772), (0.018, -0.774),
                     (0.032, -0.781), (0.052, -0.792), (0.067, -0.818), (0.063, -0.778), (0.040, -0.749), (0.0, -0.736),
                     (-0.040, -0.749), (-0.063, -0.778)], off=(0.008, 0.006))
        for x in (-0.028, -0.010, 0.010, 0.028):
            line([(x, -0.762), (x * 1.1, -0.747)], 0.6)
    if px['moustache']:
        for s in (-1, 1):
            F.paint(F.m_poly([(0.0, -0.806), (s * 0.014, -0.8055), (s * 0.030, -0.793), (s * 0.015, -0.7975), (0.0, -0.7985)]),
                    who['hair_c'], width=F.iw * 0.9)
    F.fy = 0.0


def hair_behind(F, who):
    """what hangs behind the body: from behind it is drawn last, over the back"""
    px = who['px']
    style, seen_back = px['hair'], _is_back(F)
    if px.get('hood') or (px['hat'] == 'non_la' and seen_back and style == 'ponytail'):
        return
    with _head_size(F, who):
        if style in ('bob', 'shoulder'):
            end = -0.775 if style == 'bob' else -0.722
            if not seen_back:                       # seen from behind, head_back draws it
                _hp(F, who, [(0.0, -0.952), (0.056, -0.940), (0.086, -0.895), (0.092, -0.83), (0.096, end), (0.060, end + 0.012),
                             (0.0, end - 0.01), (-0.060, end + 0.012), (-0.096, end), (-0.092, -0.83), (-0.086, -0.895),
                             (-0.056, -0.940)])
        elif style == 'long':
            _hp(F, who, [(0.0, -0.956), (0.058, -0.944), (0.088, -0.898), (0.096, -0.80), (0.108, -0.70), (0.098, -0.625),
                         (0.050, -0.640), (0.0, -0.622), (-0.050, -0.640), (-0.098, -0.625), (-0.108, -0.70), (-0.096, -0.80),
                         (-0.088, -0.898), (-0.058, -0.944)], off=(0.014, 0.006))
            if seen_back:
                for x in (-0.05, -0.018, 0.02, 0.052):
                    F.ink([(x * 0.5, -0.92), (x, -0.80), (x * 1.3, -0.65)], w=F.iw * 0.6, taper=(3, 4))
                _shine(F, who, 0.026, -0.918, 0.028, 0.35)
        elif style == 'tied':
            if seen_back:
                _hp(F, who, [(-0.034, -0.800), (0.034, -0.800), (0.024, -0.755), (0.050, -0.690), (0.030, -0.625), (0.0, -0.640),
                             (-0.034, -0.622), (-0.048, -0.690), (-0.022, -0.755)])
                F.paint(F.m_ell(0.0, -0.758, 0.028, 0.012), '#e2596a', width=F.iw)
            else:
                _hp(F, who, [(0.040, -0.815), (0.078, -0.790), (0.098, -0.735), (0.112, -0.660), (0.092, -0.625), (0.072, -0.650),
                             (0.064, -0.735), (0.040, -0.770)])
        elif style == 'ponytail':
            if seen_back:
                _hp(F, who, [(-0.022, -0.935), (0.022, -0.935), (0.050, -0.870), (0.046, -0.790), (0.016, -0.725), (0.004, -0.770),
                             (-0.028, -0.745), (-0.046, -0.830), (-0.040, -0.900)])
                F.paint(F.m_ell(0.0, -0.928, 0.028, 0.012), '#e2596a', width=F.iw)
                for x in (-0.018, 0.012):
                    F.ink([(x * 0.4, -0.915), (x * 1.4, -0.85), (x, -0.77)], w=F.iw * 0.6, taper=(3, 4))
            else:
                s = -1 if px['hat'] else 1
                pts = [(0.030, -0.945), (0.070, -0.990), (0.122, -0.975), (0.140, -0.905), (0.132, -0.815), (0.104, -0.748),
                       (0.110, -0.825), (0.092, -0.880), (0.060, -0.905)]
                _hp(F, who, [(s * x, y) for x, y in pts])
                F.ink([(s * 0.070, -0.968), (s * 0.114, -0.930), (s * 0.118, -0.82)], w=F.iw * 0.6, taper=(3, 5))


for _h in HAIR:
    _d = dict(back=hair_back, front=hair_front, ears=_h not in ('bun', 'curly', 'long', 'bob', 'shoulder'))
    if _h in ('bob', 'shoulder', 'long', 'tied', 'ponytail'):
        _d['behind'] = hair_behind
    P.HAIRS['px_' + _h] = _d


# ================================================================================================ over the head
def _glasses(F, kind):
    ey = P.EYE_Y + 0.001
    for s in (-1, 1):
        cx = s * P.EYE_X
        if kind == 'round':
            m = F.m_ell(cx, ey, 0.0245, 0.0225)
        elif kind == 'big':
            cx = s * 0.0345
            m = F.m_poly([(cx - 0.031, ey - 0.026), (cx + 0.031, ey - 0.026), (cx + 0.033, ey + 0.010), (cx + 0.020, ey + 0.028),
                          (cx - 0.020, ey + 0.028), (cx - 0.033, ey + 0.010)])
        else:
            cx = s * 0.0345
            m = F.m_poly([(cx - 0.031, ey - 0.020), (cx + 0.031, ey - 0.020), (cx + 0.030, ey + 0.006), (cx + 0.017, ey + 0.023),
                          (cx - 0.017, ey + 0.023), (cx - 0.030, ey + 0.006)])
        if kind == 'sun':
            F.paint(m, '#22242c', shade='#0d0e12', off=(0.006, 0.006), soft=0.004, width=F.lw * 1.1)
            F.c.fill(F.m_poly([(cx - 0.018, ey + 0.006), (cx - 0.008, ey - 0.013), (cx - 0.001, ey - 0.013), (cx - 0.011, ey + 0.006)],
                              smooth=False).astype(np.float32) * 0.5, '#ffffff', slop=0, wander=0, knock=False, kind='fx')
        else:
            F.soft(m, '#d6ecfa', 0.0015, 0.22, kind='fx')
            F.outline_of(m.astype(bool), F.lw * (1.5 if kind == 'big' else 0.95))
        F.ink([(s * (0.055 if kind == 'round' else 0.064), ey - 0.010), (s * 0.075, ey - 0.006)], w=F.lw * (1.3 if kind == 'big' else 0.9),
              taper=(1, 1))
    F.ink([(-0.008, ey - 0.010), (0.0, ey - 0.013), (0.008, ey - 0.010)], w=F.lw * (1.3 if kind == 'big' else 0.9), taper=(1, 1))


def _hat(F, who, seen_back=False):
    px = who['px']
    kind, c = px['hat'], px['hat_c']
    sh = _dk(c)
    if kind == 'cap':
        _poly(F, [(-0.094, -0.886), (-0.102, -0.935), (-0.074, -0.978), (-0.020, -0.997), (0.040, -0.993), (0.088, -0.964),
                  (0.104, -0.915), (0.094, -0.884), (0.040, -0.897), (-0.040, -0.897)], c, sh, (0.020, 0.006), smooth=True)
        F.ink([(-0.070, -0.950), (0.0, -0.975), (0.066, -0.955)], w=F.iw * 0.8, taper=(3, 3))
        if seen_back:
            F.ink([(-0.092, -0.900), (0.0, -0.908), (0.092, -0.900)], w=F.lw, taper=(2, 2))
        else:
            _poly(F, [(-0.084, -0.894), (-0.034, -0.912), (0.034, -0.912), (0.084, -0.894), (0.062, -0.874), (0.0, -0.868),
                      (-0.062, -0.874)], _dk(c, 0.82), _dk(c, 0.6), (0.006, 0.006), smooth=True)
    elif kind == 'beanie':
        _poly(F, [(-0.088, -0.884), (-0.090, -0.945), (-0.056, -0.988), (0.0, -1.002), (0.056, -0.988), (0.090, -0.945),
                  (0.088, -0.884)], c, sh, (0.018, 0.006), smooth=True)
        _poly(F, [(-0.092, -0.910), (0.0, -0.920), (0.092, -0.910), (0.090, -0.880), (0.0, -0.891), (-0.090, -0.880)], _dk(c, 0.88), sh,
              (0.006, 0.004), smooth=True)
        for x in np.linspace(-0.07, 0.07, 7):
            F.ink([(x, -0.912), (x, -0.892)], w=F.iw * 0.7, taper=(1, 1))
        F.paint(F.m_ell(0.0, -1.010, 0.022, 0.020), _dk(c, 1.2), shade=sh, width=F.lw * 0.8)
    elif kind == 'non_la':
        if not seen_back:
            for s in (-1, 1):
                F.ink([(s * 0.068, -0.890), (s * 0.068, -0.815), (s * 0.048, -0.772), (0.0, -0.752)], w=F.lw * 0.8, taper=(1, 1))
        _poly(F, [(0.0, -1.062), (0.030, -1.040), (0.196, -0.906), (0.120, -0.892), (0.0, -0.888), (-0.120, -0.892), (-0.196, -0.906),
                  (-0.030, -1.040)], c, sh, (0.030, 0.004))
        for y, w in ((-1.020, 0.054), (-0.975, 0.108), (-0.930, 0.162)):
            F.ink([(-w, y), (0.0, y + 0.014), (w, y)], w=F.iw * 0.8, taper=(3, 3))
    elif kind == 'cone':
        _poly(F, [(0.0, -1.082), (0.056, -0.938), (0.0, -0.926), (-0.056, -0.938)], c, sh, (0.014, 0.004))
        for y, w in ((-1.020, 0.024), (-0.975, 0.041)):
            F.ink([(-w, y - 0.006), (0.0, y + 0.006), (w, y - 0.006)], w=F.lw * 1.8, taper=(1, 1))
        F.paint(F.m_ell(0.0, -1.086, 0.015, 0.015), '#ffe066', width=F.lw * 0.8)


def _hood(F, who, seen_back=False):
    c = who['px']['hood']
    sh = _dk(c)
    if seen_back:
        _poly(F, [(0.0, -1.014), (0.062, -0.996), (0.102, -0.945), (0.114, -0.862), (0.104, -0.782), (0.076, -0.732),
                  (0.0, -0.700), (-0.076, -0.732), (-0.104, -0.782), (-0.114, -0.862), (-0.102, -0.945), (-0.062, -0.996)], c, sh,
              (0.024, 0.008), smooth=True)
        F.ink([(0.0, -1.008), (0.006, -0.90), (0.0, -0.73)], w=F.iw * 0.9, taper=(3, 4))
        return
    rim = [(0.040, -0.752), (0.067, -0.792), (0.074, -0.838), (0.066, -0.874), (0.042, -0.890), (0.0, -0.896), (-0.042, -0.890),
           (-0.066, -0.874), (-0.074, -0.838), (-0.067, -0.792), (-0.040, -0.752)]
    outer = [(-0.080, -0.728), (-0.106, -0.775), (-0.115, -0.862), (-0.102, -0.946), (-0.062, -0.996), (0.0, -1.014),
             (0.062, -0.996), (0.102, -0.946), (0.115, -0.862), (0.106, -0.775), (0.080, -0.728), (0.030, -0.726)]
    _poly(F, outer + rim + [(-0.030, -0.726)], c, sh, (0.020, 0.006), smooth=True)
    F.ink([(x * 1.13, -0.838 + (y + 0.838) * 1.16) for x, y in rim[1:-1]], w=F.iw * 0.9, taper=(3, 3))
    F.ink([(0.0, -1.008), (0.0, -0.910)], w=F.iw * 0.8, taper=(3, 4))


_head, _head_back, _draw_back = P.head, P.head_back, P.draw_back


def head(F, who, act):
    px = who.get('px')
    if not px:
        return _head(F, who, act)
    with _head_size(F, who):
        _head(F, who, act)
        dx, dy = act.get('head', (0.0, 0.0))
        x, y = F.x, F.y
        F.x, F.y = x + dx * F.h, y + dy * F.h
        F.fy = act.get('nod', 0.0)
        if px.get('glasses'):
            _glasses(F, px['glasses'])
        if px.get('over'):
            _glasses(F, px['over'])
        F.fy = 0.0
        if px.get('hood'):
            _hood(F, who)
        elif px.get('hat'):
            _hat(F, who)
        F.x, F.y = x, y


def head_back(F, who, act):
    px = who.get('px')
    if not px:
        return _head_back(F, who, act)
    with _head_size(F, who):
        style = px.get('hair')
        _head_back(F, who, act)
        if style in ('bald', 'thinning'):
            _poly(F, [(-0.082, -0.850), (-0.083, -0.905), (-0.056, -0.938), (0.0, -0.950), (0.056, -0.938), (0.083, -0.905),
                      (0.082, -0.850), (0.060, -0.800), (0.0, -0.783), (-0.060, -0.800)], who['skin'], who['skin_sh'], (0.014, 0.004),
                  smooth=True)
            _hp(F, who, [(-0.085, -0.896), (-0.064, -0.868), (-0.040, -0.838), (0.0, -0.828), (0.040, -0.838), (0.064, -0.868),
                         (0.085, -0.896), (0.082, -0.840), (0.062, -0.798), (0.030, -0.785), (0.0, -0.782), (-0.030, -0.785),
                         (-0.062, -0.798), (-0.082, -0.840)])
            for x in (-0.04, -0.013, 0.014, 0.041):
                F.ink([(x * 1.2, -0.792), (x, -0.822)], w=F.iw * 0.6, taper=(2, 4))
            F.soft(F.m_ell(-0.026, -0.918, 0.022, 0.010, -0.4), '#ffffff', 0.004, 0.55, kind='fx')
        elif style == 'curly':
            _curls_at(F, who, CURL_BEHIND + [(-0.040, -0.800, 0.030), (0.0, -0.792, 0.030), (0.040, -0.800, 0.030),
                                             (0.0, -0.860, 0.060)])
        elif style in ('bob', 'shoulder'):
            end = -0.772 if style == 'bob' else -0.715
            _hp(F, who, [(0.0, -0.952), (0.056, -0.940), (0.086, -0.895), (0.092, -0.83), (0.098, end), (0.050, end + 0.014),
                         (0.0, end + 0.006), (-0.050, end + 0.014), (-0.098, end), (-0.092, -0.83), (-0.086, -0.895),
                         (-0.056, -0.940)])
            for x in (-0.05, -0.018, 0.02, 0.052):
                F.ink([(x * 0.5, -0.925), (x, -0.85), (x * 1.3, end - 0.006)], w=F.iw * 0.6, taper=(3, 4))
            _shine(F, who, 0.026, -0.915, 0.026, 0.35)
        elif style == 'bun':
            _hp(F, who, [(-0.046, -0.928), (-0.056, -0.975), (-0.030, -1.002), (0.030, -1.002), (0.056, -0.975), (0.046, -0.928)])
            F.ink([(-0.030, -0.982), (-0.004, -0.992), (0.028, -0.982)], w=F.iw * 0.7, taper=(3, 3))
        if px.get('hood'):
            _hood(F, who, True)
        elif px.get('hat'):
            _hat(F, who, True)
        if px.get('over') or px.get('glasses') or who.get('glasses'):      # the arms of the glasses by the ears
            if not px.get('hood'):
                for s in (-1, 1):
                    F.ink([(s * 0.066, -0.838), (s * 0.084, -0.836)], w=F.lw * 0.9, taper=(1, 1))


def draw_back(F, B, cos, who, act, arms, legs, hair):
    C = who['colours']
    if not cos.get('back') and 'top' in C and not any(k in C for k in ('jacket', 'dress', 'shirt')):    # a hoodie (HOST)
        who = dict(who, colours=dict(C, shirt=C['top'], shirt_sh=C['top_sh']))
    return _draw_back(F, B, cos, who, act, arms, legs, hair)


P.head, P.head_back, P.draw_back = head, head_back, draw_back
