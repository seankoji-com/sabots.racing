# Unity and Three.js on Lane Cove

> Measured on 28 December 2026 on an earlier copy of the game, before Unity joined the website. The website's Unity player has since gained the gulls, rowers, jellyfish, fish and new sky, haze and water, and Three.js has changed too.

Unity was faster in 2 of the four fixed-size tests. Both reached the 60 FPS ceiling in 2 tests.

With normal settings both games run near 60 FPS. At 1440p, each game reaches that rate by drawing fewer pixels than the window has. In Sprint, Three.js draws 77% of them and Unity 56%, so Three.js draws 1.4 times as many. In Full river, Three.js draws 29% of them and Unity 56%, so Unity draws 1.9 times as many.

At 1440p, other work left under 10% idle CPU at some point in 3 of the 8 Three.js runs and 0 of the 8 Unity runs, so the full figures may flatter Unity. Without the affected pairs, Sprint 1440p changes by +6.8% (3 / 4 pairs). Without the affected pairs, Full river 1440p changes by +27.3% (2 / 4 pairs).

This compares this Unity version of the game with this Three.js game. It is not a general verdict on the two engines. The two draw the scene differently. On its High setting, Three.js adds wide-range light, glow round bright glints, film grading and sharpening. Unity Balanced draws in ordinary 8-bit colour with reflections at 42% of the scene’s width and height.

The first timing trial began on 28 December 2026 at 7:28 pm AEDT. The test used an Apple M1 with 16 GiB, headless Chrome 159.0.8154.113 and hardware WebGL 2 through Metal. The Web edition ran Unity 6000.3.31f1. The Three.js baseline used 0.187.0.

## Fixed drawing size

| Race | Three.js FPS | Unity FPS | Paired change | Unity wins | Result |
| --- | ---: | ---: | ---: | ---: | --- |
| Sprint 720p | 59.94 | 59.97 | 0.0% | 1 / 4 | At ceiling |
| Full river 720p | 60.00 | 60.00 | 0.0% | 1 / 4 | At ceiling |
| Sprint 1440p | 52.77 | 59.47 | +10.5% | 4 / 4 | Unity faster |
| Full river 1440p | 45.39 | 60.00 | +32.1% | 4 / 4 | Unity faster |

## Player defaults

| Race | Three.js FPS | Unity FPS | Paired change | Unity wins | Result |
| --- | ---: | ---: | ---: | ---: | --- |
| Sprint 720p | 60.00 | 60.00 | −0.002% | 0 / 4 | At ceiling |
| Full river 720p | 60.00 | 60.00 | 0.0% | 1 / 4 | At ceiling |
| Sprint 1440p | 59.27 | 60.00 | +1.2% | 3 / 4 | Unclear |
| Full river 1440p | 59.44 | 60.00 | +1.0% | 3 / 4 | At ceiling |

The default tests allow the internal resolution to change. Median mean pixel shares follow in Three.js and Unity order.

* Sprint 720p drew 100.0% and 100.0% of the window pixels.
* Full river 720p drew 100.0% and 100.0% of the window pixels.
* Sprint 1440p drew 76.8% and 56.3% of the window pixels.
* Full river 1440p drew 29.2% and 56.3% of the window pixels.

At 1440p, other work left under 10% idle CPU at some point in 3 of the 8 Three.js runs and 0 of the 8 Unity runs, so the full figures may flatter Unity. Without the affected pairs, Sprint 1440p changes by +1.2% (4 / 4 pairs). Without the affected pairs, Full river 1440p changes by +0.7% (1 / 4 pairs).

### Change within each pair

| Test | Pair 1 | Pair 2 | Pair 3 | Pair 4 |
| --- | ---: | ---: | ---: | ---: |
| Sprint 720p, fixed | 0.0% | +2.3% | 0.0% | −0.4% |
| Full river 720p, fixed | +0.1% | −11.4% | 0.0% | 0.0% |
| Sprint 1440p, fixed | +3.4% | +14.2% | +50.9% | +6.8% |
| Full river 1440p, fixed | +36.9% | +27.3% | +27.3% | +63.6% |
| Sprint 720p, defaults | −0.002% | −0.002% | −0.1% | 0.0% |
| Full river 720p, defaults | +1.4% | 0.0% | 0.0% | 0.0% |
| Sprint 1440p, defaults | 0.0% | +1.4% | +3.6% | +1.1% |
| Full river 1440p, defaults | +0.7% | +1.2% | +2.7% | −0.002% |
| Sprint 2160p, 4K | +55.6% | +67.6% | +66.5% | +104.7% |
| Full river 2160p, 4K | +57.1% | +87.5% | +69.9% | +86.6% |

## Additional 4K rendering test

This separate workload forces both games to draw 3840 × 2160 pixels in headless Chrome. The four primary comparisons above keep their original decision rule and results.

At 4K, other work left under 10% idle CPU at some point in 2 of the 8 Three.js runs and 1 of the 8 Unity runs. Without the affected pairs, Sprint 2160p changes by +67.6% (3 / 4 pairs). Without the affected pairs, Full river 2160p changes by +86.6% (3 / 4 pairs).

| Race | Three.js FPS | Unity FPS | Paired change | Unity wins | Result |
| --- | ---: | ---: | ---: | ---: | --- |
| Sprint 2160p | 30.30 | 50.65 | +67.1% | 4 / 4 | Unity faster |
| Full river 2160p | 26.03 | 44.99 | +78.2% | 4 / 4 | Unity faster |

## Other work on the Mac

The lowest preflight idle share was 70.1%. The highest preflight GPU reading was 17%. During the runs, the median idle share per trial ranged from 0.0% to 88.9%. 13 of the 88 trials had at least one CPU sample under 10% idle. The two launch checks in a pair were 71 seconds apart at the median and 2096 seconds apart at most. The 4K runs are counted separately, above.

Dropping every pair where either run had such a sample leaves these fixed-size results.

* Sprint 720p changed by 0.0% over all pairs. 3 / 4 pairs remained, with a change of 0.0%.
* Full river 720p changed by 0.0% over all pairs. 3 / 4 pairs remained, with a change of 0.0%.
* Sprint 1440p changed by +10.5% over all pairs. 3 / 4 pairs remained, with a change of +6.8%.
* Full river 1440p changed by +32.1% over all pairs. 2 / 4 pairs remained, with a change of +27.3%.

## GPU time

These separate 720p runs read the browser’s GPU timer. They are noisy on this hardware and do not enter the comparison.

* Sprint 720p took a mean of 8.58 ms in Three.js and 9.27 ms in Unity.
* Full river 720p took a mean of 10.72 ms in Three.js and 10.06 ms in Unity.

## Cost and tuning

Over 16 fixed-size starts each, the median time to an interactive dock was 1.01 s for Three.js and 1.27 s for Unity. Median encoded response bodies totalled 3.83 MB and 23.07 MB respectively over localhost.

In Full river at 1440p, the Unity full-reflection preset delivered 60.00 FPS and Balanced delivered 60.00 FPS. The paired change was 0.0%. Balanced won 1 of four pairs.

## Image checks

These checks do not show an overall improvement in picture quality. Unity scored better on one of the five. Strong edge error was 7.4% lower in Unity. Whole-frame structural similarity was 0.9531 in Unity and 0.9704 in Three.js. Motion error for each unit of picture change was 21.9% higher in Unity. The raw motion error was 10.7% lower in Unity, but its picture also changes less between frames. The text reader found 5 exact sail numbers in Unity and 6 in Three.js at 720p, and 3 and 5 at 1440p.

| Median | Three.js | Unity Web |
| --- | ---: | ---: |
| Luma RMSE | 5.7736 | 5.7239 |
| Strong edge RMSE | 14.0473 | 13.0106 |
| Block SSIM | 0.9704 | 0.9531 |
| Contrast ratio | 0.9325 | 1.0080 |
| Motion RMSE, raw | 6.5957 | 5.8893 |
| Picture change per frame | 20.9255 | 14.8897 |
| Motion RMSE for each unit of change | 0.3173 | 0.3868 |

These scores compare each renderer with its own 2× linear-resolution reference. They describe sampling consistency. No human preference score was collected.

## Native Mac

There are no frame timings for the Mac app. The test Mac was locked when they were due, and the app stopped before its first frame.

## iPad

There is no iPad result yet. [River Check](RiverCheck/README.md) is the separate app for that test.

See [the build and measurement guide](README.md) for the workload, decision rule, limits and reproduction steps.
