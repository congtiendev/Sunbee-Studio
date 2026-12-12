"""Tests of the painter-script guard (run: data/python/Scripts/python.exe -I server/modules/code-video/painter/guard_test.py)."""
import os
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import guard  # noqa: E402

FIXTURES = os.path.join(HERE, '..', '__fixtures__')
LOCAL = {'figures'}


def problems(source):
    return guard.check(source, LOCAL)


class GuardTest(unittest.TestCase):
    def test_a_real_world_script_and_its_figures_pass(self):
        for name in ('world_ok.py', 'figures.py', 'overlap.py', 'sun-on-paper.py'):
            with open(os.path.join(FIXTURES, name), encoding='utf-8') as f:
                self.assertEqual(guard.check(f.read(), LOCAL), [], name)

    def test_refuses_what_reaches_outside_the_picture(self):
        bad = {
            'import os': 'os',
            'import sys': 'sys',
            'from subprocess import run': 'subprocess',
            'import random': 'random',
            'import requests': 'requests',
            'import numpy.ctypeslib': 'ctypeslib',
            'open("x")': 'open',
            '__import__("os")': '__import__',
            'exec("1")': 'exec',
            'eval("1")': 'eval',
            'compile("1", "x", "exec")': 'compile',
            'x = ().__class__.__bases__': '__class__',
            'getattr(c, "__dict__")': 'getattr',
            'g = globals()': 'globals',
            'import numpy as np\nnp.save("x.npy", 1)': 'save',
            'import numpy as np\nnp.fromfile("x")': 'fromfile',
            'from PIL import Image\nImage.new("RGB", (1, 1)).save("C:/x.png")': 'save',
            'from PIL import Image\nImage.open("C:/x.png")': 'open',
            'from PIL import ImageGrab': 'ImageGrab',
            's = "{0.__globals__}"': '__',
        }
        for source, word in bad.items():
            found = problems(source)
            self.assertTrue(found, f'not refused: {source!r}')
            self.assertTrue(any(word in p for p in found), f'{source!r}: {found}')
            self.assertTrue(all(p.startswith('line ') for p in found), found)

    def test_allows_the_painters_and_the_maths(self):
        ok = 'import math\nimport numpy as np\nfrom PIL import Image, ImageDraw, ImageFilter\nimport cartoon\nfrom cartoon import Cartoon\nfrom figures import person\n'
        self.assertEqual(problems(ok), [])

    def test_a_syntax_error_is_a_problem_not_a_crash(self):
        found = problems('def draw(skip:\n')
        self.assertEqual(len(found), 1)
        self.assertIn('line 1', found[0])


if __name__ == '__main__':
    unittest.main()
