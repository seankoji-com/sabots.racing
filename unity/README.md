# sabots.racing in Unity

For the separate iPad comparison product and its 17-trial rehearsal, see [River Check](RiverCheck/README.md).

[sabots.racing](https://sabots.racing) draws the Lane Cove River with this Unity player in desktop browsers. The rules, menus, sound, coach and saved progress are the same code as before. Only the 3D picture comes from Unity.

The original Three.js player is still part of the website and draws:

* phones and tablets
* Free sail, because Sydney Harbour is not in Unity yet
* connections with Data Saver on, or too slow for the bigger download
* computers with four cores or fewer, or 4 GB of memory or less
* any browser where Unity can't start, including after it fails once in a visit
* the iPad and Windows apps, sabots.racing Studio and the art checks

`src/engine.ts` makes that choice. **Settings → River** switches between New (Unity) and Classic (Three.js) and remembers it. Add `?engine=unity` or `?engine=three` to the address to try one without changing the setting.

The menu works at once, while Unity is fetched behind a still picture of the river. A race started before Unity is ready waits on its first tick and shows how much has arrived. After six seconds it also offers the classic river, for the rest of that visit.

If Unity stops or the graphics card is reset during a race, the page opens again in Three.js and sails the recorded race back to the same moment. It then waits, paused, for the sailor. A two-player game carries on undisturbed.

The native Mac player in `.artifacts/unity-port/sabots.racing.app` is a test build for measurements. It has no sound, lessons, ladder, boat choice, two-player mode, replay or Free sail.

## Sailing

The keys on the website and in the native Mac test build:

| Action | Web | Mac app |
| --- | --- | --- |
| Steer | Left and right arrows or drag the tiller the opposite way | Left and right arrows |
| Centre the rudder | C or release the tiller | C or Space |
| Sheet in or ease | Up or down, or pull the rope down to sheet in | Up or down |
| Move your weight | W, A, S, D or touch controls | W, A, S, D |
| Look around | Q and E | Q and E |
| Pause, restart | Escape, R | Escape, R |
| Graphics | Pause and choose Graphics | G or the pause menu |
| Sound | M | Silent |
| Return to the dock | Pause and choose Home | M |

## How it works

The Unity scene uses the built-in render pipeline. C# draws the shore, boats, rigging, crew, course marks, traffic, wind, waves, reflections, shadows, wakes and spray. A binary asset bake runs the game's existing geometry and paint builders with Canvas and the local 3D models. The Unity importer packs the result into meshes and textures under `unity/Assets/Generated`.

The rules still run at 60 simulation ticks per second. The Web host uses the existing TypeScript simulation, camera, interface and Web Audio code. The Mac host runs a local bundle of the same rules in macOS JavaScriptCore and draws a Unity interface. Both use some Three.js maths and scene data. Unity owns the 3D renderer on both platforms.

`unity/Web/packet.ts` and `unity/Assets/FleetFrame.cs` define the versioned buffer shared by the two hosts. On Web, a C# update reads the buffer from the browser through the WebGL plug-in. On Mac, the game copies a typed array out of JavaScriptCore. A reset flag clears the previous pose after a jump or restart. The packet includes the eight wave components, each helm's local wind and sheet position, the powerboat crossing, the gust field, the gulls, the fish, the jellyfish and the rowing crews.

The sun follows a compressed summer day in Sydney. The player gets a direction and a blend of the morning, afternoon and evening light at each sailing tick. The sky and water use the same direction. A small cached picture supplies the blurred cloud reflections. The lens checks the reflected bank and nearby sails before it draws a flare.

The bow samples the water at the centre of the hull and at both shoulders. The Web Audio mixer and the Unity spray use the same wave height relative to the hull, rate of rise and side of impact. Jumping in a replay clears the previous sample.

While a race is paused, the Web edition stops drawing the 3D scene but still refreshes its instruments every frame.

### Graphics settings

| Setting | Reflections | Other changes |
| --- | --- | --- |
| Balanced, the default | 42% of each scene dimension, refreshed every rendered frame | 4× MSAA, local crew shadows, distance-based crew, rig and yacht detail |
| Full reflections | Full scene dimensions, including small fittings | 4× MSAA, longer detail range |
| Fast | 25% of each dimension, normally refreshed on alternate frames | Coarser wave mesh, no fleet shadows, Unity MSAA disabled |

Balanced keeps about 18% of the full reflection pixels. The main view stays at the selected drawing size. The Web edition chooses its initial scale from the window size and device pixel ratio, with a 1.5 cap and a 0.5 floor. Balanced targets up to 1920 × 1080 pixels, Fast targets 1280 × 720. Menu changes adjust effects. To choose the initial pixel budget as well, load the game with `?preset=balanced`, `?preset=reference` or `?preset=fast`. The measurement harness uses `fixedDpr=1` for equal-size runs.

## Changing the player

GitHub and Vercel have no Unity editor, so the website copies the finished player from `unity/Player`. The build test checks the files listed in `tools/unity/stamp.mjs`, including the Unity sources, packet layout, baker and shared river scenery. Rebuild after changing any other artwork the baker uses, including the hull and crew.

Each build adds about 23 MB to the repository for good. Try changes with `--quick` and commit a finished player once.

You need Node 24, Chrome, `cwebp` and a licensed Unity 6000.3.31f1 editor with Web Build Support. Close any editor holding this project first. The script finds the default macOS Hub installation. Set `UNITY_EDITOR` to use another.

```sh
npm ci
node tools/unity/release.mjs web
npm run build:site
npm run test:site
```

That bakes the artwork, builds with Unity, packs the player into `unity/Player` with fresh pictures for the menu, and builds the website into `.artifacts/unity-port/site`. Packing takes several minutes. To look at a change sooner, run `node tools/unity/release.mjs --quick web`. Before committing, run `node tools/unity/pack.mjs` to pack the same build properly. A test fails until you do.

`npm run test:site` opens the build in `dist` in Chrome. GitHub's checks have no graphics card to run it on, so run it here before merging any change to the player, `src/engine.ts`, `vite.config.ts` or `vercel.json`. `node tools/unity/start.mjs` reports how soon the menu and river appear and how long the page stops while Unity starts. Give it a speed in megabits a second to imitate a slower connection.

`node tools/unity/release.mjs mac` builds the native test player on Apple silicon.

For Play mode, run `node tools/unity/bake.mjs` and `node tools/unity/native.mjs`. Open the `unity` directory in the editor and choose **sabots.racing → Open sailing scene**. On Mac, Play mode uses the native controls. Leave Library, Temp and the generated scene and assets out of source control.

## Verify gameplay

```sh
node --test tools/unity/metrics.test.mjs
python3 -B tools/unity/visual_test.py
node tools/unity/helm-test.mjs
node tools/unity/inspection.mjs
node tools/unity/playtest.mjs --quick
node tools/unity/mac-test.mjs native01
codesign --verify --deep --strict ".artifacts/unity-port/sabots.racing.app"
```

The inspection and playtest use the website build in `.artifacts/unity-port/site`. The inspection checks hard wind, course markers, rendering on pause and resume, Two Players, graphics settings and the default 1440p drawing buffer. The playtest steers by keyboard, drags the tiller and sheet in Chrome touch emulation, completes First sail and checks menus. Without `--quick` it also sails two complete recorded races, checks their finish times and enters review and practice. The Mac test opens a real Metal window and checks five scenes, steering, pause and clean exit. Give each native check a fresh output name.

The separate helm test needs the macOS JavaScriptCore command at `/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc`. It sends Sprint and Full river steering events to the native rules bundle right through the finish. It checks the finish tick, time, place, course progress and return to the dock. The Mac player test covers the actual Unity window and Metal rendering.

## Repeat the measurements

The image checks need Python with NumPy and Pillow, Tesseract 5 with English data, and FFmpeg and FFprobe with H.264 encoding. The tests open one hardware-accelerated Chrome instance or one native player at a time. Run them on a quiet Mac once other builds and graphics workloads finish.

```sh
npm run build:site -- --outDir .artifacts/unity-port/site
node tools/unity/scenario.mjs
node tools/unity/suite.mjs release stills time auto tune gpu motion motion2x
node tools/unity/mac-bench.mjs release measure 1280x720
node tools/unity/compare.mjs release
python3 -B tools/unity/visual.py release
python3 -B tools/unity/visual.py release --motion
node tools/unity/numbers.mjs release
node tools/unity/clips.mjs release
node tools/unity/report.mjs release
node tools/unity/report-test.mjs release
```

Both players are measured in the same website build. [RESULTS.md](RESULTS.md) holds the comparison made before the two were joined.

Open `.artifacts/unity-port/results/release-comparison.html` for an offline report. It includes the original 720p captures, a four-second replay, measurements and trial tables. Use A and B to switch players without changing the race instant. Choose Full river to compare Unity's two reflection settings. Use Reveal players to see which image is which. The last test checks the report offline in Chrome at widths from 320 to 1440 pixels.

For the separate 3840 × 2160 rendering test, run `node tools/unity/suite.mjs release stress` followed by `node tools/unity/compare.mjs release stress` before generating the report. This uses a headless browser with the same 5-second warm-up, 30-second sample and four matched pairs per race. The main results always cover 720p and 1440p.

Unlock the Mac before any native measurement. With its screen locked, the app loads and then waits without drawing, and the runner stops it after 150 seconds.

If the Mac can open a 2560 × 1440 window, repeat the native command with that size before generating the report. Check the window first with `node tools/unity/mac-bench.mjs sizecheck check 2560x1440`. A mismatch between requested and actual pixels fails the test.

Use a fresh label in place of `release` for another suite. The Web runner writes the trial order first. If the host stays busy for 20 minutes, repeat that command with `--resume` before the label. For a native measurement, replace `measure` with `resume`. The runners preserve completed trials and reject mixed builds. A failed partial trial stays available for inspection. Move just that failed directory aside after diagnosing the failure.

### Reading the results

* The fixed-size comparison uses the same two recorded helms at 1280 × 720 and 2560 × 1440. Each cell contains four matched pairs, alternating which player launches first. The players warm up for five simulated seconds before a 30-second sample. A new browser context opens for every trial.
* Each timed launch needs two consecutive three-second samples with at least 70% idle CPU, one-minute load at or below the core count and Apple GPU use at most 20%. A timeout reading the GPU breaks the sequence. The third consecutive timeout stops the suite. The recorded launch checks give the spacing between players. In-run CPU samples stay with each trial. A quiet start cannot rule out interference later.
* The harness checks the game builds, scenario hashes, every sampled boat, interpolated helm position, game frame sequence, render scale and simulation clock. FPS counts new game frames over elapsed browser animation time. The p95 and p99 times include stalls. Display and input latency fall outside the measurement.
* Compare the median of four within-pair percentage changes. A gain or loss needs at least 5% and three pairs in that direction. If both median frame rates reach 59.4 FPS, classify the pair set as display-limited. Four pairs describe this machine and session. They do not establish a population estimate.
* The secondary host activity check drops whole pairs if either trial recorded a CPU sample below 10% idle. It was added after inspecting the first results. It leaves the original verdicts intact. The sample counts matter, particularly on a shared machine.
* Default-settings trials keep the same window sizes and record the mean share of scene pixels drawn. Full reflections versus Balanced isolates the preset change in the 21-boat 1440p test. The separate 15-second GPU query runs can perturb the renderer and depend on the browser and tile-based GPU.
* Startup ends when the scenery is ready, the game has drawn and the dock accepts input. Resource Timing supplies encoded body bytes from the local preview server. It excludes protocol headers. The result depends on the server's compression and the host's warm caches.
* The Mac check uses the same tick-indexed left and right inputs. It verifies every rendered boat's position and heading against the track, then reports the intervals between Unity camera callbacks. VSync, the native HUD and JavaScriptCore differ from Chrome. Keep these results separate.
* For each player, the image analysis compares its own 720p rendering with its own 1440p rendering reduced by a 2 × 2 box average. It measures luma error, structural similarity in non-overlapping 8 × 8 blocks and error on the strongest tenth of reference edges. The fixed centre crop also includes the water around the player's boat. The contrast ratio compares RMS gradient strength with the reference. A blurred frame can score well on error alone.
* For the direct preset check, both Unity views have the same resolution. The results include the share of pixels changing by more than ten luma levels out of 255. This is a descriptive threshold. It has no calibration against human vision.
* The motion sequence covers four seconds of Sprint at exactly two simulation ticks per frame. Temporal error measures how the difference from the higher-resolution reference changes between frames. A picture that changes less also scores lower on it, so the report divides it by how much each player's own reference changes. Use the divided figure to compare players. The clips are for viewing. The scores use original PNGs. OCR counts distinct four-digit roster matches per frame, with no cropping or image cleanup. A sail can be hidden, edge-on or misread. These measures cannot decide which artwork people prefer.
