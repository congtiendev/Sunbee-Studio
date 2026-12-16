"""The scene's figures: the host, written on sunbee_people's own Fig calls (cartoon guide: what the builder lacks —
hoodie, a phone showing its screen, a shut eye, small talking mouths — is added as the existing parts are written)."""
import numpy as np, cv2
import sunbee_people as P

# ------------------------------------------------------------------ hoodie
def hoodie_upper(F, who, arms):
    C = who['colours']; SK, SKS = who['skin'], who['skin_sh']
    # the hood lying behind the neck
    F.paint(F.m_poly([(-0.074, -0.742), (-0.066, -0.782), (-0.030, -0.800), (0.030, -0.800), (0.066, -0.782), (0.074, -0.742)]),
            C['hood_in'], shade=C['top_sh'], off=(0.01, 0.0))
    F.paint(F.m_poly([(-0.022, -0.800), (0.022, -0.800), (0.023, -0.745), (0.0, -0.734), (-0.023, -0.745)]), SK, shade=SKS, off=(0.012, 0.004))
    torso = F.m_poly([(-0.032, -0.756), (-0.074, -0.748), (-0.102, -0.736), (-0.116, -0.708), (-0.117, -0.670), (-0.106, -0.590),
                      (-0.100, -0.500), (-0.098, -0.462), (0.098, -0.462), (0.100, -0.500), (0.106, -0.590), (0.117, -0.670),
                      (0.116, -0.708), (0.102, -0.736), (0.074, -0.748), (0.032, -0.756), (0.0, -0.730)])
    torso = F.paint(torso, C['top'], shade=C['top_sh'], off=(0.040, 0.0), soft=0.012)
    # the collar's two soft rolls
    for s in (-1, 1):
        F.paint(F.m_poly([(s * 0.040, -0.762), (s * 0.024, -0.762), (-s * 0.002, -0.732), (s * 0.006, -0.717), (s * 0.036, -0.738)]),
                C['top'], shade=C['top_sh'], off=(0.006, 0.0), soft=0.003, width=F.lw * 0.8)
    # drawstrings
    for s in (-1, 1):
        F.ink([(s * 0.014, -0.722), (s * 0.019, -0.680), (s * 0.017, -0.634)], w=F.iw * 1.1, taper=(1, 1))
        F.paint(F.m_ell(s * 0.017, -0.629, 0.0036, 0.008), C['top_sh'], width=F.iw * 0.8)
    # kangaroo pocket and the hem band
    F.ink([(-0.052, -0.584), (-0.070, -0.530), (-0.072, -0.494), (0.0, -0.492), (0.072, -0.494), (0.070, -0.530), (0.052, -0.584),
           (0.0, -0.586), (-0.052, -0.584)], w=F.iw * 0.8, taper=(1, 1))
    F.ink([(-0.098, -0.486), (0.0, -0.482), (0.098, -0.486)], w=F.iw * 0.9, taper=(2, 2))
    for k in np.linspace(-0.084, 0.084, 13):
        F.ink([(k, -0.480), (k, -0.466)], w=F.iw * 0.45, taper=(1, 1))
    for s in (-1, 1):
        if arms[s]['raised']:
            F.ink([(s * 0.092, -0.700), (s * 0.072, -0.686), (s * 0.052, -0.676)], w=F.iw * 0.45, taper=(2, 5))
    return torso


def hoodie_sleeve(F, who, k, s, cap):
    C = who['colours']
    S0, E, W = k['S0'], k['E'], k['W']
    fd = P.unit(W - E)
    end = W - fd * 0.036
    sl = F.m_tube([S0, S0 + (E - S0) * 0.45, E, end], [0.0330, 0.0320, 0.0285, 0.0235])
    F.paint(sl, C['top'], shade=C['top_sh'], off=(0.016, 0.004), soft=0.007, hide=cap)
    cuff = F.m_tube([W - fd * 0.046, W - fd * 0.026], [0.0215, 0.0205])
    F.paint(cuff, C['top_sh'], shade=C['top_sh'], off=(0.003, 0.0), soft=0.002, width=F.lw * 0.75)
    if s == 1:                                              # the brown leather watch, left wrist
        nw = np.array([-fd[1], fd[0]]); m0 = W - fd * 0.001
        band = F.m_poly([m0 + nw * 0.021 - fd * 0.0055, m0 + nw * 0.021 + fd * 0.0055, m0 - nw * 0.021 + fd * 0.0055,
                         m0 - nw * 0.021 - fd * 0.0055], smooth=False)
        F.paint(band, '#7a4a2c', shade='#56321c', off=(0.002, 0.0), soft=0.001, width=F.iw * 0.9)
        F.paint(F.m_ell(m0[0], m0[1], 0.0075, 0.0075), '#f1ede2', width=F.iw * 1.0)
        F.ink([(m0[0], m0[1] - 0.004), (m0[0], m0[1]), (m0[0] + 0.003, m0[1])], w=F.iw * 0.5, taper=(1, 1))


P.COSTUMES['hoodie'] = dict(lower=P.office_lower, upper=hoodie_upper, sleeve=hoodie_sleeve)


# ------------------------------------------------------------------ the phone, its screen to us
def phone_screen(F, W, ax):
    ax = P.unit(ax); nx = np.array([-ax[1], ax[0]])
    c0 = W + ax * 0.072
    q = lambda a, b: c0 + ax * a + nx * b
    body = F.m_poly([q(-0.062, -0.033), q(0.062, -0.033), q(0.062, 0.033), q(-0.062, 0.033)], smooth=False)
    body = cv2.dilate(cv2.erode(body, np.ones((9, 9), np.uint8)), np.ones((9, 9), np.uint8))
    F.paint(body, '#1e1f24', width=F.lw * 0.9)
    scr = F.m_poly([q(-0.054, -0.027), q(0.054, -0.027), q(0.054, 0.027), q(-0.054, 0.027)], smooth=False)
    F.paint(scr, '#d9342b', shade='#b3251e', off=(0.006, 0.004), soft=0.004, outline=False)
    F.paint(F.m_poly([q(0.004, -0.021), q(0.026, -0.021), q(0.026, 0.021), q(0.004, 0.021)], smooth=False), '#ffffff',
            width=F.iw * 0.8)
    for a, half in ((0.019, 0.016), (0.011, 0.012)):
        F.ink([q(a, -half), q(a, half)], w=F.iw * 0.8, taper=(1, 1))
    for a, half in ((-0.010, 0.018), (-0.020, 0.013)):
        F.paint(F.m_poly([q(a - 0.002, -half), q(a + 0.002, -half), q(a + 0.002, half), q(a - 0.002, half)], smooth=False),
                '#ffd7d3', outline=False)
    return [F.m_tube([W + ax * 0.020 + nx * 0.030, W + ax * 0.040 + nx * 0.036, W + ax * 0.058 + nx * 0.033], [0.0095, 0.0083, 0.0072])]


P.HELD['phone_screen'] = phone_screen

# ------------------------------------------------------------------ face: a shut eye and small talking mouths
_eyes, _mouth = P.eyes, P.mouth


def eyes(F, who, kind, look):
    if kind != 'shut':
        return _eyes(F, who, kind, look)
    for s in (-1, 1):
        ex, ey = s * P.EYE_X, P.EYE_Y
        F.ink([(ex - 0.012, ey + 0.001), (ex, ey + 0.004), (ex + 0.012, ey + 0.001)], w=F.iw * 1.25, taper=(2, 2))


def mouth(F, kind):
    size = {'m1': (0.0090, 0.0045), 'm2': (0.0118, 0.0082), 'mo': (0.0082, 0.0092), 'mw': (0.0140, 0.0105), 'yawn': (0.0135, 0.0175)}.get(kind)
    if not size:
        return _mouth(F, kind)
    mm = F.m_ell(0.0, -0.7915, *size)
    F.paint(mm, P.MOUTH, width=F.iw * 1.25)
    if size[1] > 0.005:
        F.paint(F.m_ell(0.0, -0.7915 + size[1] * 0.55, size[0] * 0.65, size[1] * 0.45) & mm, P.TONGUE, outline=False)


def eyes_fixed(F, who, kind, look):
    eyes(F, who, kind, look)
    F.c.rng = np.random.default_rng(301)


def mouth_fixed(F, kind):
    mouth(F, kind)
    F.c.rng = np.random.default_rng(302)


P.eyes, P.mouth = eyes_fixed, mouth_fixed

# the head can move on its own (a bob, a shrug): everything head() draws is shifted by act['head'] = (dx, dy)
_head = P.head


def head_moved(F, who, act):
    dx, dy = act.get('head', (0.0, 0.0))
    x, y = F.x, F.y
    F.x, F.y = x + dx * F.h, y + dy * F.h
    _head(F, who, act)
    F.x, F.y = x, y


P.head = head_moved

HOST = dict(build='man', skin='#fad9c3', skin_sh='#f0b99c', hair='slick', hair_c='#1f1a1c', hair_sh='#0d0a0c',
            hair_hi='#54474c', glasses=True, blush=0.30, brow='thick', costume='hoodie',
            colours=dict(top='#8e929b', top_sh='#6d717b', hood_in='#7b7f89', trousers='#2f4266', trousers_sh='#1f2d49',
                         shoe='#e9e6df', shoe_sh='#c4bfb4'))
