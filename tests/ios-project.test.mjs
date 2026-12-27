import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const read = (path) => readFileSync(path, "utf8");

describe("iPad window rules", () => {
  const plist = read("ios/App/App/Info.plist");

  it("stays a landscape-only, full-screen app with a launch screen", () => {
    expect(plist).toMatch(/<key>UIRequiresFullScreen<\/key>\s*<true\/>/);
    // An opt-out version would hand the window back to free, continuous resizing.
    expect(plist).not.toContain("UIRequiresFullScreenIgnoredStartingWithVersion");
    expect(plist).not.toContain("UIInterfaceOrientationPortrait");
    expect(plist).toMatch(/<key>UILaunchStoryboardName<\/key>\s*<string>LaunchScreen<\/string>/);
  });

  it("keeps a resized window landscape and no narrower than an upright iPad", () => {
    const size = read("ios/App/App/SceneDelegate.swift").match(/minimumSize = CGSize\(width: (\d+), height: (\d+)\)/);
    const [width, height] = [Number(size?.[1]), Number(size?.[2])];
    expect(width).toBeGreaterThan(1032); // the 13-inch iPad held upright
    expect(height).toBeLessThanOrEqual(744); // the iPad mini held sideways
    expect(width).toBeGreaterThan(height);
  });
});

// The script runs on macOS only, but its SDK check is plain Bash, so stand-ins do for Apple's tools.
describe.skipIf(process.platform === "win32")("iPad archive script", () => {
  let bin;
  beforeEach(async () => { bin = await mkdtemp(join(tmpdir(), "tomtom-ios-")); });
  afterEach(() => rm(bin, { recursive: true, force: true }));

  async function archive(sdk) {
    await writeFile(join(bin, "xcrun"), `#!/bin/sh\necho '${sdk}'\n`);
    await writeFile(join(bin, "xcodebuild"), "#!/bin/sh\necho ran-xcodebuild\n");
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

  it.each(["27.0", "28.1"])("builds with SDK %s", async (sdk) => {
    const run = await archive(sdk);
    expect(run.stdout).toContain("ran-xcodebuild");
    expect(run.stdout).toContain(`Building with the iOS ${sdk} SDK.`);
  });
});
