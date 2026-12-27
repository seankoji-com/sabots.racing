import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const read = (path) => readFileSync(path, "utf8");

/** Swift source without its comments, read once through: block comments nest, and `//` inside one means nothing. */
function uncomment(swift) {
  let depth = 0;
  let line = false;
  let code = "";
  for (const [token] of swift.matchAll(/\/\*|\*\/|\/\/|[\s\S]/g)) {
    if (token === "\n") line = false;
    if (line) continue;
    if (token === "/*") depth++;
    else if (depth) { if (token === "*/") depth--; }
    else if (token === "//") line = true;
    else code += token;
  }
  return code;
}

// These read the source. How a window really resizes and rotates needs a simulator or an iPad
// (docs/ipad.md); tests/e2e/window-sizes.spec.ts checks the page at those sizes.
describe("iPad window settings", () => {
  const plist = read("ios/App/App/Info.plist");

  it("stays a landscape-only, full-screen app with a launch screen", () => {
    expect(plist).toMatch(/<key>UIRequiresFullScreen<\/key>\s*<true\/>/);
    // An opt-out version would hand the window back to free, continuous resizing.
    expect(plist).not.toContain("UIRequiresFullScreenIgnoredStartingWithVersion");
    expect(plist).not.toContain("UIInterfaceOrientationPortrait");
    expect(plist).toMatch(/<key>UILaunchStoryboardName<\/key>\s*<string>LaunchScreen<\/string>/);
  });

  it("asks for a landscape minimum window, wider than an upright 13-inch iPad as shipped", () => {
    // A commented-out request doesn't count.
    for (const hidden of ["/* b /* c */ minimumSize */", "// minimumSize", "/*\n/* c */\nminimumSize // off */"]) {
      expect(uncomment(`a ${hidden}`).trim()).toBe("a");
    }
    expect(uncomment("a // /*\nminimumSize")).toBe("a \nminimumSize");
    const code = uncomment(read("ios/App/App/SceneDelegate.swift"));
    const size = code.match(/windowScene\.sizeRestrictions\?\.minimumSize = CGSize\(width: (\d+), height: (\d+)\)/);
    const [width, height] = [Number(size?.[1]), Number(size?.[2])];
    expect(width).toBeGreaterThan(1032);
    expect(height).toBeLessThanOrEqual(744); // the iPad mini held sideways
    expect(width).toBeGreaterThan(height);
  });
});

// The script runs on macOS only, but its SDK check is plain Bash, so stand-ins do for Apple's tools.
describe.skipIf(process.platform === "win32")("iPad archive script", () => {
  let bin;
  beforeEach(async () => { bin = await mkdtemp(join(tmpdir(), "tomtom-ios-")); });
  afterEach(() => rm(bin, { recursive: true, force: true }));

  async function archive(sdk, xcrunStatus = 0) {
    await writeFile(join(bin, "xcrun"), `#!/bin/sh\necho '${sdk}'\nexit ${xcrunStatus}\n`);
    // Leaves behind the one file the script looks for in a finished archive.
    await writeFile(join(bin, "xcodebuild"), `#!/bin/sh
echo ran-xcodebuild
while [ "$1" != -archivePath ]; do shift; done
mkdir -p "$2/Products/Applications/App.app" && : > "$2/Products/Applications/App.app/Info.plist"
`);
    for (const tool of ["xcrun", "xcodebuild"]) await chmod(join(bin, tool), 0o755);
    return spawnSync("bash", ["tools/ios-archive.sh", join(bin, "App.xcarchive")], {
      env: { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}` },
      encoding: "utf8",
    });
  }

  it.each(["26.5", "", "unknown"])("refuses to build with SDK '%s'", async (sdk) => {
    const run = await archive(sdk);
    expect(run.status).toBe(1);
    expect(run.stdout).toContain("needs iOS 27 or later");
    expect(run.stdout).not.toContain("ran-xcodebuild");
  });

  it("says why when Apple's tools can't report an SDK", async () => {
    const run = await archive("", 72);
    expect(run.status).toBe(1);
    expect(run.stdout).toContain("needs iOS 27 or later");
  });

  it.each(["27.0", "27.1.1", "28.1"])("builds with SDK %s", async (sdk) => {
    const run = await archive(sdk);
    expect(run.status).toBe(0);
    expect(run.stdout).toContain("ran-xcodebuild");
    expect(run.stdout).toContain(`Building with the iOS ${sdk} SDK.`);
  });
});
