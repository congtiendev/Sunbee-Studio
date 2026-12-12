"""Tests of Sunbee's people builder for the cartoon painter (`sunbee_people`).

    data/python/Scripts/python.exe server/modules/code-video/painter/sunbee_people_test.py
"""
import os
import sys
import unittest

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from cartoon import Cartoon  # noqa: E402
import guard  # noqa: E402

W, H = 640, 480


def canvas():
    return Cartoon(W, H, seed=1, boil=0)


class Draw(unittest.TestCase):
    def test_every_build_costume_and_hair_draws_a_figure(self):
        import sunbee_people as P
        for name, who in P.CHARACTERS.items():
            sil = P.draw(canvas(), 320, 440, 380, who, P.ACTIONS['đứng'])
            self.assertEqual(sil.shape, (H, W), name)
            ys, xs = np.nonzero(sil)
            self.assertGreater(len(ys), 0, name)
            # feet on the ground, the hair near the top of the height asked for
            self.assertAlmostEqual(ys.max(), 440, delta=12, msg=name)
            self.assertAlmostEqual(ys.min(), 440 - 380, delta=25, msg=name)

    def test_an_action_is_only_parameters(self):
        import sunbee_people as P
        act = dict(eye='wide', mouth='o', stance='wide', r={'reach': (0.25, -0.86), 'hand': 'open'}, l='hip',
                   look_at=(0.4, -0.9), tilt=-4)
        sil = P.draw(canvas(), 320, 440, 380, P.CHARACTERS['Bạn'], act)
        self.assertTrue(sil.any())


class FigureContract(unittest.TestCase):
    """the figures module's contract (paint-figures): (c, x, y, s, mood, facing, pose) → (head_x, head_y, head_h)"""

    def test_figure_returns_the_head(self):
        import sunbee_people as P
        hx, hy, hh = P.figure(canvas(), 320, 460, 1.0, P.CHARACTERS['Cô dâu'])
        h = P.ADULT_PX
        self.assertAlmostEqual(hx, 320, delta=h * 0.05)
        self.assertTrue(460 - h < hy < 460 - h * 0.7)
        self.assertTrue(h * 0.15 < hh < h * 0.3)

    def test_every_mood_facing_and_pose_of_the_contract_is_drawn(self):
        import sunbee_people as P
        who = P.CHARACTERS['Chú rể']
        for mood in ('smile', 'sad', 'surprised', 'angry', 'sleep'):
            P.figure(canvas(), 320, 460, 0.9, who, mood=mood)
        for facing in ('front', 'left', 'right', 'back'):
            P.figure(canvas(), 320, 460, 0.9, who, facing=facing)
        for pose in ('stand', 'bow', 'hold', 'sit'):
            P.figure(canvas(), 320, 460, 0.9, who, pose=pose)

    def test_extra_action_parameters_go_through(self):
        import sunbee_people as P
        a = canvas()
        P.figure(a, 320, 460, 0.9, P.CHARACTERS['Bạn'], r='wave')
        b = canvas()
        P.figure(b, 320, 460, 0.9, P.CHARACTERS['Bạn'])
        self.assertFalse(np.array_equal(np.asarray(a.composite()), np.asarray(b.composite())))


def rgb(c):
    return np.asarray(c.composite().convert('RGB')).astype(int)


def hexrgb(h):
    return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)])


class BackView(unittest.TestCase):
    """facing='back': seen from behind — the back of the head where the face was, the arms behind the body"""

    def test_the_back_shows_the_back_of_the_head_not_the_face(self):
        import sunbee_people as P
        who = P.CHARACTERS['Cô dâu']
        h, x, y = 420, 320, 460
        ex, ey = x, int(y - 0.85 * h)                         # the forehead's middle, between the eyes
        front, back = canvas(), canvas()
        P.figure(front, x, y, 1.0, who, facing='front')
        P.figure(back, x, y, 1.0, who, facing='back')
        skin = hexrgb(who['skin'])
        patch = lambda img: np.abs(img[ey - 3:ey + 4, ex - 3:ex + 4].reshape(-1, 3) - skin).sum(1)
        # from the front the forehead is skin; from behind no skin shows there (hair, the veil over it)
        self.assertLess(patch(rgb(front)).min(), 40)
        self.assertGreater(patch(rgb(back)).min(), 60)

    def test_the_characters_right_arm_is_on_the_viewers_right_from_behind(self):
        import sunbee_people as P
        who = P.CHARACTERS['Cô dâu']
        c = canvas()
        sil = P.draw(c, 320, 460, 420, who, dict(back=True, r='up', l='hang'))
        top = np.nonzero(sil[: int(460 - 0.70 * 420)])         # what rises above the shoulders besides the head
        xs = top[1][np.abs(top[1] - 320) > 0.11 * 420]
        self.assertGreater(len(xs), 0)
        self.assertGreater(np.median(xs), 320)                 # her raised right hand: the viewer's right

    def test_a_turned_head_shows_a_cheek_on_the_side_she_turns_to(self):
        import sunbee_people as P
        who = P.CHARACTERS['Cô dâu']
        skin = hexrgb(who['skin'])
        def cheek(turn):
            img = rgb(_draw_back(P, who, turn))
            region = img[int(460 - 0.88 * 420):int(460 - 0.77 * 420), 320 + int(0.04 * 420):320 + int(0.10 * 420)]
            return (np.abs(region.reshape(-1, 3) - skin).sum(1) < 40).sum()
        self.assertGreater(cheek(1.0), cheek(0.0) + 30)

    def test_every_character_has_a_back(self):
        import sunbee_people as P
        for name, who in P.CHARACTERS.items():
            sil = P.draw(canvas(), 320, 440, 380, who, dict(back=True))
            self.assertAlmostEqual(np.nonzero(sil)[0].max(), 440, delta=12, msg=name)


def _draw_back(P, who, turn):
    c = canvas()
    P.draw(c, 320, 460, 420, who, dict(back=True, turn=turn))
    return c


class OffFrame(unittest.TestCase):
    def test_a_figure_wholly_outside_the_frame_draws_nothing_and_does_not_fail(self):
        import sunbee_people as P
        for back in (False, True):
            sil = P.draw(canvas(), -900, 440, 380, P.CHARACTERS['Bạn'], dict(P.ACTIONS['đứng'], back=back))
            self.assertEqual(sil.shape, (H, W))
            self.assertFalse(sil.any())


class Cost(unittest.TestCase):
    def test_a_figure_costs_about_its_own_size_not_the_frames(self):
        """a world draws its whole picture once per layer: a figure on a full frame may not cost far more than on a small
        canvas (the work is done where the figure is)"""
        import time
        import sunbee_people as P

        def cost(w, h):
            best = 1e9
            for _ in range(2):
                c = Cartoon(w, h, seed=1, boil=0)
                t = time.perf_counter()
                P.draw(c, 320, 440, 380, P.CHARACTERS['Cô dâu'], P.ACTIONS['đứng'])
                best = min(best, time.perf_counter() - t)
            return best
        small, full = cost(640, 480), cost(1920, 1080)
        self.assertLess(full, small * 2.0, f'{full:.2f} s on 1920×1080 against {small:.2f} s on 640×480')


class Guard(unittest.TestCase):
    def test_a_figures_module_may_import_the_builder(self):
        src = ('import sunbee_people as P\nfrom cartoon import Cartoon\n'
               'def lan(c, x, y, s=1.0, mood="smile", facing="front", pose="stand"):\n'
               '    return P.figure(c, x, y, s, P.CHARACTERS["Cô dâu"], mood=mood, facing=facing, pose=pose)\n')
        self.assertEqual(guard.check(src), [])

    def test_the_builder_does_not_reach_outside(self):
        with open(os.path.join(HERE, 'sunbee_people.py'), encoding='utf-8') as f:
            src = f.read()
        self.assertNotIn('sys.path', src)


if __name__ == '__main__':
    unittest.main()
