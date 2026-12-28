# River Check

River Check is a separate test app for one iPad. Its bundle identifier is
`com.seankoji.rivercheck.b26122801`. It packages the Unity Metal scene and the
Three.js player in the same app. It never opens the shipping iOS project.
It has no installer, account, upload, shared app group or access to another
app’s saves.

## Running the test

Only start the app during the reserved iPad session. Leave the iPad plugged
in and unlocked, with the app in front. It starts by itself. Plan for 15–20
minutes. The label counts through 17 trials. A final screen says when all 17
have been saved. A different message explains a failure. An interruption
invalidates the session.

The app requests an awake screen for this run. It restores its previous
idle timer and battery monitoring state when the session ends. It never
changes the iPad’s Auto-Lock setting. Leave the test app installed until its
results have been copied and checked.

## What runs

Each trial starts a fresh Sprint with four boats using the same recorded
steering. The inputs come from the Lane Cove reference simulator. They
contain no saved race from the iPad. Three.js runs in a fresh, non-persistent
WebKit view with files served from the app bundle. Unity uses the same
local JavaScriptCore rules bundle as the Mac app. Its native Unity camera
stops drawing for WebKit. On iPad the Unity player loop pauses too.

The first eight trials run Three.js then Unity. The middle trial runs the
original adaptive High setting for 90 measured seconds. The last eight
reverse the paired order. The engines alternate throughout.

| Setting | Scene pixels | Three.js | Unity |
| --- | --- | --- | --- |
| Low | One per screen point in each dimension | Low without MSAA | Fast without MSAA |
| High | One per screen point in each dimension | High with 4× MSAA | Balanced with 4× MSAA |
| Adaptive High | Chosen by the original scaler | High with the normal scaler | No paired score |

Each fixed trial warms up for five seconds and measures 40 seconds. Four
pairs per tier give 16 fixed trials. The adaptive run also warms up for
five seconds. Total replay time is 815 seconds, plus loading and transitions.

The fixed tests require identical main scene dimensions and sample counts.
Lighting, reflection budgets, geometry, post-processing and interface costs
still differ. Three.js runs the browser game interface. The native test uses
a minimal status display. Frame callbacks measure rendered work inside each
player. They do not measure the display’s physical scanout. The adaptive
run provides context for the previous iPad test, which used different
steering and a different build. It does not enter either paired score.

## Build and rehearse on Apple silicon

Run these commands from the source root after the asset bake and native
rules build in [the main guide](../README.md). Use the editor version pinned
in the project. The iPad export needs Unity iOS Build Support and Xcode.
The rehearsal uses the same host code with AppKit in place of UIKit.

```sh
node --test tools/unity/ipad/plan.test.mjs
python3 -B tools/unity/ipad/app_test.py
node tools/unity/ipad/build.mjs mac --quick
node tools/unity/ipad/rehearse.mjs check01 --quick
node tools/unity/ipad/build.mjs mac
node tools/unity/ipad/rehearse.mjs full01
node tools/unity/ipad/build.mjs ipad
python3 -B tools/unity/ipad/export.py
```

A quick rehearsal uses two seconds of warm-up and six measured seconds per
trial. It captures both renderers at both settings after sampling. Unlock
the Mac first. With its screen locked, the player loads and then waits
without drawing until the runner stops it. The
full rehearsal uses the complete schedule. The analysis labels all Mac
results as rehearsals. Each rehearsal needs a fresh output name.

The build tools stage temporary Unity projects under
`.artifacts/unity-port/river-check/` and build against a generic iOS
destination. iPad textures use ASTC 4×4, because Unity will not write the
desktop DXT5 format to an iOS player. Both use eight bits per pixel. The
export script makes one unsigned archive and saves it in two forms.
`River-Check-Unsigned.xcarchive.zip` is for `xcodebuild -exportArchive`.
`River-Check-For-MacBook.zip` is the other. That package contains an
unsigned app, a manifest and a local signing tool. It checks the app identity, device family,
replay, embedded frameworks and file hashes. Signing requires an existing
Apple Development identity and a current profile covering the intended
device and test bundle. It does not create a profile or install anything.

## Logs and analysis

One launch writes one directory under `Documents/RiverCheck/` inside this
app’s own container. Save the entire directory. It contains the plan, system
information, 17 numbered result files and a completion record. Every trial
includes thermal and battery samples. Each row contains elapsed clock time
in milliseconds, simulation tick, frame number, scene width, scene height,
MSAA sample count and four sets of x, z and heading. The clocks have different
origins. Compute frame intervals from successive timestamps within a trial.

Pass the copied directory to `node tools/unity/ipad/analyse.mjs` as its first
argument. The optional second argument is the directory with the archived
reference track. The analysis checks the schedule, time windows, fleet
positions, sample count and resolution. A complete run produces
`summary.json`. A failed launch has a failure record and receives no score.
