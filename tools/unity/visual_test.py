"""Run with python3 -B tools/unity/visual_test.py. No image files required."""
import unittest
from copy import deepcopy
import numpy as np
import visual
from visual import aligned, box_reference, metrics, same_size, ssim


class CaptureTest(unittest.TestCase):
    def test_identity(self):
        image = np.arange(256, dtype=np.float32).reshape(16, 16)
        detail = np.repeat(np.repeat(image, 2, axis=0), 2, axis=1)
        target = box_reference(detail)
        np.testing.assert_array_equal(image, target)
        score = metrics(image, target)
        self.assertAlmostEqual(score["ssim"], 1)
        self.assertAlmostEqual(score["contrastRatio"], 1)
        self.assertEqual(score["rmse"], 0)
        self.assertEqual(score["edgeRmse"], 0)

    def test_edges_and_contrast(self):
        image = np.tile([0, 0, 255, 255], (16, 4)).astype(np.float32)
        shifted = np.roll(image, 1, axis=1)
        blurred = .5 * (image + shifted)
        self.assertLess(ssim(shifted, image), .5)
        edge_error = metrics(shifted, image)["edgeRmse"]
        self.assertGreater(edge_error, 150)
        self.assertAlmostEqual(edge_error, metrics(np.roll(image, -1, axis=1), image)["edgeRmse"])
        self.assertLess(metrics(blurred, image)["contrastRatio"], 1)
        self.assertAlmostEqual(metrics(image+3, image)["rmse"], 3)
        self.assertRaises(ValueError, box_reference, image[:-1])
        self.assertRaises(ValueError, metrics, image, image[:-1])

    def test_direct_preset_difference(self):
        a = np.ones((16, 16), dtype=np.float32)
        b = a.copy()
        b[:8] += 10
        b[8:] += 11
        self.assertEqual(same_size(a, a)["ssim"], 1)
        self.assertEqual(same_size(a, b)["meanAbsolute"], 10.5)
        self.assertEqual(same_size(a, b)["over10Pct"], 50)
        self.assertEqual(same_size(a, b), same_size(b, a))
        self.assertRaises(ValueError, same_size, a, b[1:])

    def test_alignment(self):
        meta = dict(replayHash="fixture", gpu="Metal", browser="Chrome", cpu="M1", expected=2)
        frame = dict(tick=120, boats=2, phase=0, leg=0, x=3, z=4, heading=32, camera=40,
                     drawn=dict(x=3, z=4), rivals=[7, 8, 90])
        run = dict(meta=meta, frames=[frame])
        aligned(run, deepcopy(run))
        for field in ["camera", "tick", "x", "z", "heading", "phase", "leg", "boats"]:
            other = deepcopy(run)
            other["frames"][0][field] += .001
            self.assertRaises(ValueError, aligned, run, other)
        for field in meta:
            other = deepcopy(run)
            other["meta"][field] = None
            self.assertRaises(ValueError, aligned, run, other)
        for change in [dict(drawn=dict(x=3, z=3.9)), dict(rivals=[7, 8, 90.1]), dict(rivals=[])]:
            self.assertRaises(ValueError, aligned, run, dict(meta=meta, frames=[{**frame, **change}]))


class MotionTests(unittest.TestCase):
    def test_a_still_picture_cannot_win_on_raw_motion_error_alone(self):
        rng = np.random.default_rng(1)
        lively, calm = [rng.normal(0, k, (16, 16)) for k in (20, 5)]
        zero = np.zeros((16, 16))
        a = visual.movement(.2*lively, zero, lively, zero)
        b = visual.movement(.4*calm, zero, calm, zero)
        self.assertLess(b["changeError"], a["changeError"])
        self.assertAlmostEqual(a["relativeError"], .2)
        self.assertAlmostEqual(b["relativeError"], .4)


if __name__ == "__main__":
    unittest.main()
