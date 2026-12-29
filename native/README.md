# sabots.racing for Windows

A small native program (`src/main.cpp`) that plays the web build from a `content` folder beside it, using the Microsoft Edge WebView2 Runtime that ships with Windows 11. The game loads nothing from the network, keeps saves in `%LOCALAPPDATA%\TomTom` and sends no analytics. The Credits link and other web links open in the default browser, Credits on sabots.racing.

## Why WebView2

sabots.racing draws with Three.js (WebGL 2) and lays out its menus and HUD in HTML, so the host is the web engine already in Windows rather than a renderer of its own. It is a CMake C++ program cross-built with LLVM-MinGW, with a `--smoke` check and a GDK sample config and stager for `makepkg`.

## Build

You need Node 24, `unzip` and `zip`, CMake 3.26 or later, and [LLVM-MinGW 20261202 UCRT](https://github.com/mstorsjo/llvm-mingw/releases/tag/20261202). From the repository root on Linux:

```sh
npm ci
npm run build
node native/prepare.mjs
cmake -S native -B .artifacts/sabots-racing-native/build -DCMAKE_TOOLCHAIN_FILE="$PWD/native/llvm-mingw.cmake" -DLLVM_MINGW=/path/to/llvm-mingw -DCMAKE_BUILD_TYPE=Release
cmake --build .artifacts/sabots-racing-native/build
node native/gdk/stage-pc.mjs .artifacts/sabots-racing-native/build/SabotsRacing.exe
```

`prepare.mjs` downloads the pinned WebView2 SDK and checks its hash. Behind a proxy, set `NODE_USE_ENV_PROXY=1`.

The stager writes to `.artifacts/pc-local/`:

- `SabotsRacing-windows-x64.zip`: what a friend gets. Unzip it and run `SabotsRacing.exe`; `READ ME.txt` inside says how.
- `layout/`: the same game with `MicrosoftGame.config` and the shell images, for the GDK.

The shell images and icon in `gdk/logos/` come from `python3 tools/windows-art.py`.

## GDK package (optional)

On a Windows machine with the public GDK, from the folder holding `layout/`:

```text
makepkg genmap /f PackageLayout.xml /d layout
mkdir packages
makepkg pack /f PackageLayout.xml /d layout /pc /pd packages
```

The identity in `gdk/MicrosoftGame.config.pc-test` is for local testing. Installing this package needs Developer Mode, so give friends the zip.

## Test

`npm test` covers the stager. On Windows, `SabotsRacing.exe --smoke` opens the game, waits until it is drawing and exits 0, or 1 if it fails and 2 without WebView2:

```powershell
(Start-Process SabotsRacing.exe -ArgumentList '--smoke' -Wait -PassThru).ExitCode
```

Over SSH, two things stop it. An administrator login with nobody signed in never creates the game view, so run it through `runas /trustlevel:0x20000`. That process still ignores WebView2's environment variables. To drive the game from a script, configure a second build directory with `-DTOMTOM_DEBUG_PORT=ON`, which mutes it and opens a browser debugging port on 9333. Never ship that build.

## Xbox

This host is for PC only. Microsoft's GDK has no WebView2 for console games ([WebView2 feedback discussion](https://github.com/MicrosoftEdge/WebView2Feedback/discussions/4149)). WebView2 does run on Xbox inside a [UWP app with WinUI 2](https://learn.microsoft.com/en-us/microsoft-edge/webview2/get-started/winui2), so an Xbox version needs that separate wrapper or a native renderer. Decide which after publisher verification clears.
