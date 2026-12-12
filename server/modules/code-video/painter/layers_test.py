"""Tests of Sunbee's additions to the painter: cut-out layers and Vietnamese fonts.

    data/python/Scripts/python.exe server/modules/code-video/painter/layers_test.py
"""
import os
import sys
import unittest

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

FONTS_DIR = os.path.join(HERE, '..', '..', '..', '..', 'data', 'cache', 'cover-fonts')
BANGERS = os.path.join(FONTS_DIR, '7209944749401182777', 'Bangers-Regular.ttf')
READEX = os.path.join(FONTS_DIR, '7267823191416902205', 'ReadexPro-bold.ttf')
# The sign font (comic, vi_sign): its 7 never reads as a 1 under the painter's thick outline (Bangers' did, B4).
ANTON = os.path.join(FONTS_DIR, '6807743423336944142', 'Anton-Regular.ttf')
# The cartoon style's own fonts (its guide: rounded letters + comic Latin; hand-written notes).
COINY = os.path.join(FONTS_DIR, '7203293403990200834', 'Coiny-Regular.ttf')
GRANDSTANDER = os.path.join(FONTS_DIR, '7277873129915945509', 'Grandstander-Regular.ttf')


def paper(seed=3, size=200):
    rng = np.random.default_rng(seed)
    base = np.full((size, size, 3), (236, 226, 205), np.float32)
    return np.clip(base + rng.normal(0, 4, (size, size, 1)), 0, 255).astype(np.uint8)


class CutLayer(unittest.TestCase):
    def test_a_red_disc_is_cut_out_of_grainy_paper(self):
        from layers import cut_layer
        bare = paper()
        full = bare.copy()
        yy, xx = np.mgrid[:200, :200]
        dist = np.hypot(xx - 100, yy - 100)
        full[dist <= 40] = (200, 40, 40)
        out = cut_layer(full, bare)
        self.assertEqual(out.shape, (200, 200, 4))
        alpha = out[..., 3]
        self.assertGreaterEqual(int(alpha[dist <= 36].min()), 250)
        self.assertEqual(int(alpha[dist > 46].max()), 0)

    def test_the_same_render_twice_cuts_nothing(self):
        from layers import cut_layer
        self.assertEqual(int(cut_layer(paper(), paper())[..., 3].max()), 0)


@unittest.skipUnless(os.path.exists(ANTON) and os.path.exists(READEX), 'cover fonts not in data/cache')
class VietnameseFonts(unittest.TestCase):
    def test_cartoon_writes_every_vietnamese_letter(self):
        import cartoon
        import sunbee_fonts
        sunbee_fonts.install(cartoon, {'comic': ANTON, 'vi_sign': ANTON, 'vi_note': READEX, 'rounded': READEX, 'sans': READEX})
        text = 'ĐIỆN THOẠI GIẢM 70% ắằẳẵặ ếềểễệ ốồổỗộ ớờởỡợ ứừửữự đ'
        for style in ('comic', 'vi_sign', 'vi_note'):
            missing = [ch for ch in text if ch != ' ' and not cartoon._has(style, ch)]
            self.assertEqual(missing, [], style)


def _glyph(ch):
    """One character as the sign font letters it (thick outline, extruded shadow), cropped to its ink."""
    import numpy as np
    import cartoon
    c = cartoon.Cartoon(400, 300, seed=3)
    before = np.asarray(c.composite(), np.int16)
    c.letter(ch, 150, 220, 120, font='vi_sign')
    ink = np.abs(np.asarray(c.composite(), np.int16) - before).max(2) > 24
    ys, xs = np.nonzero(ink)
    return ink[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


def _alike(p, q):
    """How much two glyphs overlap once scaled to one box (1 = the same shape)."""
    import numpy as np
    from PIL import Image
    h, w = max(p.shape[0], q.shape[0]), max(p.shape[1], q.shape[1])
    fit = lambda g: np.asarray(Image.fromarray(g.astype(np.uint8) * 255).resize((w, h))) > 127
    a, b = fit(p), fit(q)
    return (a & b).sum() / (a | b).sum()


@unittest.skipUnless(os.path.exists(ANTON) and os.path.exists(BANGERS), 'cover fonts not in data/cache')
class SignDigits(unittest.TestCase):
    def test_the_sign_fonts_7_is_not_a_1(self):
        import cartoon
        import sunbee_fonts
        sunbee_fonts.install(cartoon, {'vi_sign': BANGERS})
        self.assertGreater(_alike(_glyph('1'), _glyph('7')), 0.8, 'the measure no longer sees Bangers fail')
        sunbee_fonts.install(cartoon, {'vi_sign': ANTON})
        self.assertLessEqual(_alike(_glyph('1'), _glyph('7')), 0.72)


@unittest.skipUnless(os.path.exists(COINY) and os.path.exists(GRANDSTANDER), 'cartoon fonts not in data/cache')
class CartoonFonts(unittest.TestCase):
    def setUp(self):
        import cartoon
        import sunbee_fonts
        sunbee_fonts.install(cartoon, {'comic': COINY, 'vi_sign': COINY, 'rounded': COINY, 'vi_note': GRANDSTANDER,
                                       'hand': GRANDSTANDER})

    def test_they_write_every_vietnamese_letter(self):
        import cartoon
        text = 'ĐIỆN THOẠI GIẢM 70% ắằẳẵặ ếềểễệ ốồổỗộ ớờởỡợ ứừửữự đ'
        for style in ('comic', 'vi_sign', 'vi_note', 'hand'):
            missing = [ch for ch in text if ch != ' ' and not cartoon._has(style, ch)]
            self.assertEqual(missing, [], style)

    def test_the_sign_fonts_7_is_not_a_1(self):
        # Bangers' 7 read as a 1 at 0.84; Coiny's 1 carries a flag and reads apart at 0.72 (seen 10/12/2026).
        self.assertLessEqual(_alike(_glyph('1'), _glyph('7')), 0.75)


class TextBoxes(unittest.TestCase):
    """Where each text call wrote, measured by playing it again on a bare canvas (paint_runner._measure_texts)."""

    @staticmethod
    def canvas_class(with_composite):
        from PIL import Image

        class Board:
            def __init__(self, w=100, h=60):
                self.px = np.full((h, w, 3), (239, 231, 218), np.uint8)

            def write(self, words, x, y, colour):
                self.px[y:y + 10, x:x + 6 * len(words)] = colour

            def picture(self):
                return Image.fromarray(self.px)

        if with_composite:
            Board.composite = Board.picture
        else:
            Board.__name__ = 'Storybook'
            Board.journey = lambda self, times, t_world=None, final=True: self.picture()
        return Board

    def test_cream_words_on_the_paper_still_get_their_box(self):
        from paint_runner import _measure_texts
        Board = self.canvas_class(True)
        texts = _measure_texts([(Board, (), {}, 'write', ('GIẢM', 10, 20, (255, 244, 207)), {})])
        self.assertEqual([t['words'] for t in texts], ['GIẢM'])
        box = texts[0]['box']
        self.assertAlmostEqual(box['x'], 0.10)
        self.assertAlmostEqual(box['w'], 0.24)

    def test_a_canvas_without_composite_is_pictured_by_its_class(self):
        from paint_runner import _measure_texts, _pictured
        Board = self.canvas_class(False)
        self.assertTrue(_pictured(Board))
        texts = _measure_texts([(Board, (), {}, 'write', ('214', 40, 30, (192, 57, 43)), {})])
        self.assertEqual([t['words'] for t in texts], ['214'])


class PixelFont(unittest.TestCase):
    """pixelart writes every Vietnamese letter with Sunbee's 5x7 font (its own 3x5 one has no marks)."""

    def test_every_letter_of_the_sign_has_ink_and_its_marks(self):
        from sunbee_pixel_font import pixels
        for ch in 'ĐIỆN THOẠI GIẢM 70%':
            self.assertTrue(ch == ' ' or pixels(ch), ch)
        rows = lambda ch: {r for r, _ in pixels(ch)}
        self.assertTrue(min(rows('Ệ')) < 0 and max(rows('Ệ')) > 6)       # circumflex above, dot below
        self.assertTrue(min(rows('Ấ')) < min(rows('Â')))                   # the tone sits over the circumflex
        self.assertEqual(rows('A'), set(range(7)))
        self.assertNotEqual(pixels('Đ'), pixels('D'))
        self.assertNotEqual(pixels('Ả'), pixels('Á'))

    def test_installed_text_draws_the_marks_on_the_canvas(self):
        import pixelart
        import sunbee_fonts
        sunbee_fonts.install(pixelart, {})
        c = pixelart.PixelArt(80, 30, scale=1, seed=1)
        before = np.asarray(c.composite().convert('RGB')).astype(np.int16)
        c.text('Ệ', 10, 10, '#ff0000')
        after = np.asarray(c.composite().convert('RGB')).astype(np.int16)
        ys = np.nonzero(np.abs(after - before).max(axis=2) > 24)[0]
        self.assertLess(ys.min(), 10)                                      # the circumflex, above (x, y)
        self.assertGreater(ys.max(), 16)                                   # the dot, under the letter


if __name__ == '__main__':
    unittest.main()
