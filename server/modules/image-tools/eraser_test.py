"""Run: python server/modules/image-tools/eraser_test.py

The eraser on a drawn test picture made here (no user data): a person (green body, skin hand) resting a hand on a
wooden desk strip, all with brown outlines, as a 2×1 sprite sheet. Erasing the desk must take the desk and its own
lines and keep the hand — with its outline — and the body whole, in both frames.
"""

import os
import sys
import tempfile
import unittest

import cv2
import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
import eraser as E  # noqa: E402

LINE = (40, 55, 85)  # BGR dark brown
WOOD = (70, 130, 200)
BODY = (60, 120, 90)
SKIN = (170, 200, 245)


def frame():
    img = np.zeros((300, 300, 4), np.uint8)

    def shape(draw, colour):
        layer = np.zeros((300, 300), np.uint8)
        draw(layer, 255)
        img[layer > 0, :3] = colour
        img[layer > 0, 3] = 255
        # Lines as thick as the paper style's (~1.3% of the frame): much thicker ones read as dark content, not lines.
        outline = cv2.morphologyEx(layer, cv2.MORPH_GRADIENT, np.ones((5, 5), np.uint8))
        img[outline > 0, :3] = LINE
        img[outline > 0, 3] = 255

    shape(lambda m, v: cv2.rectangle(m, (90, 80), (210, 250), v, -1), BODY)  # the body, down to the desk
    shape(lambda m, v: cv2.rectangle(m, (20, 245), (280, 285), v, -1), WOOD)  # the desk strip, in front
    shape(lambda m, v: cv2.ellipse(m, (200, 240), (30, 18), 0, 0, 360, v, -1), SKIN)  # a hand resting on the desk
    noise = np.random.default_rng(3).normal(0, 3, img[:, :, :3].shape)
    img[:, :, :3] = np.clip(img[:, :, :3] + noise * (img[:, :, 3:4] > 0), 0, 255).astype(np.uint8)
    return img


class EraserTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.src = os.path.join(self.dir, "sheet.png")
        cv2.imwrite(self.src, np.hstack([frame(), frame()]))

    def test_desk_goes_hand_and_body_stay(self):
        ids = E.cmd_propose({"image": self.src, "grid": [2, 1], "frame": 0, "parts": [{"box": [0.05, 0.8, 0.9, 0.17], "point": [0.2, 0.88]}]})["ids"]
        self.assertTrue(ids, "the AI's point and box find the desk's patches")
        # A loose box around the desk AND the body and hand resting on it still picks only the desk (V4 s26/2).
        loose = E.cmd_propose({"image": self.src, "grid": [2, 1], "frame": 0, "parts": [{"box": [0.0, 0.2, 1.0, 0.8], "point": [0.2, 0.88]}]})["ids"]
        self.assertEqual(sorted(loose), sorted(ids), "a loose box doesn't pick the body or the hand")
        out = os.path.join(self.dir, "out.png")
        E.cmd_erase({"image": self.src, "out": out, "grid": [2, 1], "frame": 0, "ids": ids})
        result = cv2.imread(out, cv2.IMREAD_UNCHANGED)
        for x0 in (0, 300):
            f = result[:, x0 : x0 + 300]
            # The desk's far ends (nothing in front of them) are gone.
            self.assertEqual(int(f[265, 40, 3]), 0, "desk left end erased")
            self.assertEqual(int(f[265, 270, 3]), 0, "desk right end erased")
            self.assertEqual(int(f[280, 120, 3]), 0, "desk under the body erased")
            # The hand stays, with the bottom of its outline.
            self.assertEqual(int(f[240, 200, 3]), 255, "hand kept")
            self.assertEqual(int(f[255, 200, 3]), 255, "hand's lower part kept")
            self.assertTrue((f[256:262, 200, 3] == 255).any(), "hand's bottom outline kept")
            # The body stays down to where the desk was.
            self.assertEqual(int(f[200, 150, 3]), 255, "body kept")
            self.assertEqual(int(f[240, 120, 3]), 255, "body's lower part kept")

    def test_background_goes_inside_stays(self):
        on_white = frame()
        a = on_white[:, :, 3:4] / 255.0
        flat = (on_white[:, :, :3] * a + 255 * (1 - a)).astype(np.uint8)
        src = os.path.join(self.dir, "white.png")
        cv2.imwrite(src, flat)
        out = os.path.join(self.dir, "bg.png")
        E.cmd_background({"image": src, "out": out})
        result = cv2.imread(out, cv2.IMREAD_UNCHANGED)
        self.assertEqual(int(result[10, 10, 3]), 0, "corner is background")
        self.assertEqual(int(result[150, 40, 3]), 0, "beside the body is background")
        self.assertEqual(int(result[150, 150, 3]), 255, "body kept")
        self.assertEqual(int(result[265, 150, 3]), 255, "desk kept")

    def test_locate_finds_a_layer_in_the_scene_thumbnail(self):
        # A "scene thumbnail": a room (paper colour, a window, a floor line) with the person drawn in it MIRRORED, at
        # 240 px wide from (800, 300) of a 1280×720 frame. The AI's box is off by ~5% and 10% too small.
        scene = np.full((720, 1280, 3), (200, 225, 240), np.uint8)
        cv2.rectangle(scene, (100, 80), (420, 330), (230, 200, 150), -1)
        cv2.rectangle(scene, (100, 80), (420, 330), LINE, 6)
        cv2.line(scene, (0, 600), (1280, 600), LINE, 5)
        person = cv2.resize(cv2.flip(frame(), 1), (240, 240), interpolation=cv2.INTER_AREA)
        alpha = person[:, :, 3:4].astype(np.float32) / 255
        spot = scene[300:540, 800:1040].astype(np.float32)
        scene[300:540, 800:1040] = (person[:, :, :3] * alpha + spot * (1 - alpha)).astype(np.uint8)
        path = os.path.join(self.dir, "thumb.png")
        cv2.imwrite(path, scene)
        found = E.cmd_locate({"scene": path, "image": self.src, "grid": [2, 1], "frame": 0, "box": [0.58, 0.36, 0.17, 0.3]})
        self.assertTrue(found["found"])
        self.assertTrue(found["flipped"], "the mirrored person is found mirrored")
        l, t, w, h = found["box"]
        self.assertAlmostEqual(l, 800 / 1280, delta=0.02)
        self.assertAlmostEqual(t, 300 / 720, delta=0.02)
        self.assertAlmostEqual(w, 240 / 1280, delta=0.02)
        self.assertGreater(found["score"], 0.6)


if __name__ == "__main__":
    unittest.main()
