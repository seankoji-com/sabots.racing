# Unity and Three.js on Lane Cove

Unity was faster in 2 of the four fixed-size tests. Both reached the 60 FPS ceiling in 2 tests.

The first timing trial began on 28 December 2026 at 7:28 pm AEDT. The test used an Apple M1 with 16 GiB, Chrome 159.0.8154.113 and hardware WebGL 2 through Metal. The Web edition ran Unity 6000.3.31f1. The Three.js baseline used 0.187.0.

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

## Additional 4K rendering test

This separate workload forces both games to draw 3840 × 2160 pixels in headless Chrome. The four primary comparisons above keep their original decision rule and results.

| Race | Three.js FPS | Unity FPS | Paired change | Unity wins | Result |
| --- | ---: | ---: | ---: | ---: | --- |
| Sprint 2160p | 30.30 | 50.65 | +67.1% | 4 / 4 | Unity faster |
| Full river 2160p | 26.03 | 44.99 | +78.2% | 4 / 4 | Unity faster |

## Other work on the Mac

The lowest preflight idle share was 70.1%. The highest preflight GPU reading was 17%. During the runs, the median idle share per trial ranged from 0.0% to 88.9%. 13 of the 88 trials had at least one CPU sample under 10% idle. The two launch checks in a pair were 71 seconds apart at the median and 2096 seconds apart at most.

Dropping every pair where either run had such a sample leaves these fixed-size results.

* Sprint 720p changed by 0.0% over all pairs. 3 / 4 pairs remained, with a change of 0.0%.
* Full river 720p changed by 0.0% over all pairs. 3 / 4 pairs remained, with a change of 0.0%.
* Sprint 1440p changed by +10.5% over all pairs. 3 / 4 pairs remained, with a change of +6.8%.
* Full river 1440p changed by +32.1% over all pairs. 2 / 4 pairs remained, with a change of +27.3%.

## Cost and tuning

Over 16 fixed-size starts each, the median time to an interactive dock was 1.01 s for Three.js and 1.27 s for Unity. Median encoded response bodies totalled 3.83 MB and 23.07 MB respectively over localhost.

In Full river at 1440p, the Unity full-reflection preset delivered 60.00 FPS and Balanced delivered 60.00 FPS. The paired change was 0.0%. Balanced won 1 of four pairs.

## Image checks

Strong edge error was 7.4% lower in Unity. Whole-frame structural similarity was 0.9531 in Unity and 0.9704 in Three.js. Motion error was 10.7% lower in Unity. At 720p, the text reader found 5 exact sail numbers in Unity and 6 in Three.js.

| Median | Three.js | Unity Web |
| --- | ---: | ---: |
| Luma RMSE | 5.7736 | 5.7239 |
| Strong edge RMSE | 14.0473 | 13.0106 |
| Block SSIM | 0.9704 | 0.9531 |
| Contrast ratio | 0.9325 | 1.0080 |
| Motion RMSE | 6.5957 | 5.8893 |

These scores compare each renderer with its own 2× linear-resolution reference. They describe sampling consistency. No human preference score was collected.

## Native Mac

There are no frame timings for the Mac app. The test Mac was locked when they were due, and the app stopped before its first frame.

See [the build and measurement guide](README.md) for the workload, decision rule, limits and reproduction steps.
