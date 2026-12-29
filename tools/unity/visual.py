"""Measure a renderer against its own two-times-linear-resolution captures.

This reads the unmodified player screenshots. No alignment, denoising or colour
matching is performed. The output is a local JSON file of measurement results.
"""
import argparse
import json
import math
from pathlib import Path
from statistics import median

import numpy as np
from PIL import Image

ROOT = Path(".artifacts/unity-port/results")
SIZES = ("1280x720", "2560x1440")
CROPS = {"full": (0, 0, 1280, 720), "centre": (448, 112, 896, 608)}
TICKS = (240, 1080, 1720, 2400, 3600)


def check(condition, message):
    if not condition:
        raise ValueError(message)


def luma(path, dimensions):
    with Image.open(path) as image:
        check(image.size == dimensions, f"Wrong resolution at {path}")
        pixels = np.asarray(image.convert("RGB"), dtype=np.float32)
    return pixels[:, :, 0] * .2126 + pixels[:, :, 1] * .7152 + pixels[:, :, 2] * .0722


def box_reference(x):
    h, w = x.shape
    check(h % 2 == 0 and w % 2 == 0, "Expected a 2× capture")
    return x.reshape(h // 2, 2, w // 2, 2).mean(axis=(1, 3))


def rms(x):
    return float(np.sqrt(np.mean(x * x, dtype=np.float64)))


def ssim(a, b):
    """Mean structural similarity of disjoint 8 by 8 blocks, population moments."""
    def blocks(x):
        h, w = x.shape
        return x.astype(np.float64).reshape(h//8, 8, w//8, 8)

    x, y = blocks(a), blocks(b)
    axes = (1, 3)
    mx, my = x.mean(axis=axes, keepdims=True), y.mean(axis=axes, keepdims=True)
    dx, dy = x-mx, y-my
    c1, c2 = (.01*255)**2, (.03*255)**2
    light = (2*mx*my + c1)/(mx*mx + my*my + c1)
    structure = (2*(dx*dy).mean(axis=axes) + c2)/((dx*dx + dy*dy).mean(axis=axes) + c2)
    return float((light[:, 0, :, 0]*structure).mean())


def gradient(x):
    # Give both pixels beside a transition the same share of its energy. A
    # one-sided mask misses a shift in one direction and penalises its reverse.
    dx = np.diff(x, axis=1)**2
    dy = np.diff(x, axis=0)**2
    energy = np.zeros_like(x, dtype=np.float32)
    energy[:, :-1] += dx
    energy[:, 1:] += dx
    energy[:-1, :] += dy
    energy[1:, :] += dy
    return np.sqrt(.5 * energy)


def metrics(current, target):
    check(current.shape == target.shape, "Resolution mismatch")
    error = current-target
    g, ref = gradient(current), gradient(target)
    # Select the strongest 10% of edges using only the supersampled image.
    edges = ref >= np.quantile(ref, .90)
    return {
        "rmse": rms(error),
        "ssim": ssim(current, target),
        "edgeRmse": rms(error[edges]),
        "gradient": rms(g),
        "referenceGradient": rms(ref),
        "contrastRatio": rms(g)/max(1e-6, rms(ref)),
    }


def frames(prefix, mode, engine, course, size):
    name = f"{prefix}_{mode}"
    quality = "reference" if engine == "full" else "balanced"
    if engine == "full":
        engine = "unity"
        name += "_full"
    folder = ROOT / f"{name}-{engine}-{course}-{size}"
    run = json.loads((folder/"run.json").read_text())
    m = run["meta"]
    check(m["runtime"] == engine and m["id"] == course and m["action"] == "stills", str(folder))
    check(m["ratio"] == m["dpr"] == 1 and [m["width"], m["height"]] == m["requested"], str(folder))
    check(f'{m["width"]}x{m["height"]}' == size, "Unexpected drawing buffer size")
    check(any(r["samples"] == 4 and r["width"] == m["width"] and r["height"] == m["height"]
              for r in m["renderbuffers"]), f"Missing full-size 4× MSAA buffer in {folder}")
    if engine == "unity":
        check(m["config"]["preset"] == quality, f"Wrong preset in {folder}")
    for f in run["frames"]:
        check(f["ratio"] == 1 and f["boats"] == m["expected"], f"Incomplete fleet in {folder}")
        if engine == "unity":
            info = f["info"]
            check((info["width"], info["height"], info["tick"], info["boats"], info["samples"])
                  == (m["width"], m["height"], f["tick"], f["boats"], 4), "Stale Unity frame")
        else:
            check(f["info"]["triangles"] > 0 and f["info"]["calls"] > 0, "Empty Three.js frame")
    return folder, run


def aligned(a, b):
    for key in ("replayHash", "gpu", "browser", "cpu", "expected"):
        check(a["meta"][key] == b["meta"][key], f"Different {key}")
    check(len(a["frames"]) == len(b["frames"]), "Missing stills")
    for x, y in zip(a["frames"], b["frames"]):
        for key in ("tick", "boats", "phase", "leg", "x", "z", "heading", "camera"):
            check(math.isclose(x[key], y[key], rel_tol=0, abs_tol=1e-5), f"Different {key} at {x['tick']}")
        for key in ("x", "z"):
            check(abs(x["drawn"][key]-y["drawn"][key]) < 1e-5, "Different interpolated positions")
        check(len(x["rivals"]) == len(y["rivals"]) == 3*(x["boats"]-1) and
              np.allclose(x["rivals"], y["rivals"], atol=1e-5, rtol=0), "Different rival poses")


def same_size(a, b):
    """Direct preset difference at a common resolution, with no downsampling."""
    check(a.shape == b.shape, "Resolution mismatch")
    change = np.abs(a-b)
    return {
        "rmse": rms(change),
        "ssim": ssim(a, b),
        "meanAbsolute": float(np.mean(change, dtype=np.float64)),
        "over10Pct": float(100*np.mean(change > 10)),
    }


def presets(prefix):
    rows = []
    for size in SIZES:
        balanced, a = frames(prefix, "photos", "unity", "fleet", size)
        full, b = frames(prefix, "photos", "full", "fleet", size)
        aligned(a, b)
        check(a["meta"]["buildHash"] == b["meta"]["buildHash"], "Mixed builds")
        check([r["tick"] for r in a["frames"]] == list(TICKS), "Unexpected preset frames")
        dimensions = tuple(map(int, size.split("x")))
        for tick in TICKS:
            x = luma(balanced/f"{tick}.png", dimensions)
            y = luma(full/f"{tick}.png", dimensions)
            rows.append({"tick": tick, "size": size, **same_size(x, y)})
    return rows


def movement(error, before, target, previous):
    """Change in sampling error between frames, raw and against the change in the picture."""
    change, reference = rms(error-before), rms(target-previous)
    return {"changeError": change, "referenceChange": reference, "relativeError": change/max(1e-6, reference)}


def analyse(prefix, motion=False):
    mode = "motion" if motion else "photos"
    results, hashes = [], {}
    for course in (["sprint"] if motion else ["sprint", "fleet"]):
        anchor = None
        for engine in (["three", "unity"] if course == "sprint" else ["three", "unity", "full"]):
            (small, low), (large, high) = [frames(prefix, mode, engine, course, size) for size in SIZES]
            aligned(low, high)
            if anchor:
                aligned(low, anchor)
            else:
                anchor = low
            tag = low["meta"]["engine"]
            hashes.setdefault(tag, low["meta"]["buildHash"])
            check(hashes[tag] == low["meta"]["buildHash"] == high["meta"]["buildHash"], "Mixed builds")
            ticks = [f["tick"] for f in low["frames"]]
            check(ticks == (list(range(1580,1820,2)) if motion else list(TICKS)), "Unexpected captures")
            before = None
            for tick in ticks:
                current = luma(small/f"{tick}.png",(1280,720))
                target = box_reference(luma(large/f"{tick}.png",(2560,1440)))
                row = {"course":course, "engine":engine, "tick":tick}
                for name, (x0,y0,x1,y1) in CROPS.items():
                    roi = np.s_[y0:y1, x0:x1]
                    if motion:
                        if before is not None:
                            row[name] = movement((current-target)[roi],before[0][roi],target[roi],before[1][roi])
                    else:
                        row[name] = metrics(current[roi],target[roi])
                if not motion or before is not None:
                    results.append(row)
                before = (current-target, target)
    summary = {}
    for engine in dict.fromkeys(r["engine"] for r in results):
        subset = [r for r in results if r["engine"] == engine]
        summary[engine] = {
            region: {key:median(row[region][key] for row in subset) for key in subset[0][region]}
            for region in CROPS
        }
    report = {"hashes":hashes,"regions":CROPS,"summary":summary,"rows":results}
    if not motion:
        report["presets"] = presets(prefix)
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("prefix")
    parser.add_argument("--motion",action="store_true")
    args = parser.parse_args()
    check(args.prefix.replace("_","").isalnum(), "Invalid suite label")
    report = analyse(args.prefix,args.motion)
    dest = ROOT / (args.prefix + ("-motion.json" if args.motion else "-visual.json"))
    dest.write_text(json.dumps(report,indent=2,allow_nan=False)+"\n")
    for tag, scores in report["summary"].items():
        print(tag, {region:{k:round(v,4) for k,v in stats.items()} for region,stats in scores.items()})
