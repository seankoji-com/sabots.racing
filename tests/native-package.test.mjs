import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checkExecutable, stage } from "../native/gdk/stage-pc.mjs";

/** The PE header fields the stager reads, for a windowed AMD64 program unless told otherwise. */
function program({ machine = 0x8664, characteristics = 0x22, subsystem = 2 } = {}) {
  const bytes = Buffer.alloc(256);
  bytes.write("MZ");
  bytes.writeUInt32LE(64, 60);
  bytes.writeUInt32LE(0x4550, 64);
  bytes.writeUInt16LE(machine, 68);
  bytes.writeUInt16LE(characteristics, 86);
  bytes.writeUInt16LE(0x20b, 88);
  bytes.writeUInt16LE(subsystem, 156);
  return bytes;
}

describe("Windows package", () => {
  let dir;
  let input;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "tomtom-stage-"));
    await mkdir(join(dir, "web/assets"), { recursive: true });
    await writeFile(join(dir, "web/index.html"), "<!doctype html>");
    await writeFile(join(dir, "web/assets/game.js"), "1");
    await writeFile(join(dir, "SabotsRacing.exe"), program());
    await writeFile(join(dir, "loader.dll"), "dll");
    await writeFile(join(dir, "licence.txt"), "licence");
    input = {
      executable: join(dir, "SabotsRacing.exe"), loader: join(dir, "loader.dll"), licence: join(dir, "licence.txt"),
      web: join(dir, "web"), output: join(dir, "out"),
    };
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  it("refuses anything but a 64-bit windowed program", () => {
    expect(() => checkExecutable(program())).not.toThrow();
    for (const bad of [{ machine: 0x14c }, { characteristics: 0x2022 }, { subsystem: 3 }])
      expect(() => checkExecutable(program(bad))).toThrow("AMD64 windowed");
    expect(() => checkExecutable(Buffer.from("\x7fELF"))).toThrow("AMD64 windowed");
    const wild = program();
    wild.writeUInt32LE(0xffffffff, 60); // a header offset far past the end of the file
    expect(() => checkExecutable(wild)).toThrow("AMD64 windowed");
  });

  it("stages the game, and only the package layout carries the GDK files", async () => {
    const files = await stage(input);
    expect(Object.keys(files).sort()).toEqual([
      "READ ME.txt", "SabotsRacing.exe", "WebView2Loader.dll", "content/assets/game.js", "content/index.html",
      "licenses/WebView2-LICENSE.txt",
    ]);
    await expect(readFile(join(dir, "out/layout/MicrosoftGame.config"), "utf8")).resolves.toContain("SabotsRacing.exe");
    await expect(readFile(join(dir, "out/SabotsRacing/MicrosoftGame.config"))).rejects.toThrow();
  });

  it("leaves no file from an earlier run behind", async () => {
    await stage(input);
    await rm(join(dir, "web/assets/game.js"));
    await stage(input);
    await expect(readFile(join(dir, "out/SabotsRacing/content/assets/game.js"))).rejects.toThrow();
    await expect(readFile(join(dir, "out/layout/content/assets/game.js"))).rejects.toThrow();
  });

  it("refuses the debugging-port test build", () => {
    const test = Buffer.concat([program(), Buffer.from("--remote-debugging-port=9333", "utf16le")]);
    expect(() => checkExecutable(test)).toThrow("must not be shipped");
  });

  it("deletes nothing when an input is missing or would be emptied", async () => {
    await stage(input);
    const staged = join(dir, "out/SabotsRacing/SabotsRacing.exe");
    await expect(stage({ ...input, executable: staged })).rejects.toThrow("the stager empties");
    await expect(stage({ ...input, loader: join(dir, "missing.dll") })).rejects.toThrow("ENOENT");
    await expect(stage({ ...input, loader: join(dir, "web") })).rejects.toThrow("not a file");
    await writeFile(join(dir, "out/SabotsRacing/a:b"), "dll"); // a legal name here that looks like a drive
    await expect(stage({ ...input, loader: join(dir, "out/SabotsRacing/a:b") })).rejects.toThrow("the stager empties");
    await expect(readFile(staged)).resolves.toEqual(program());
  });

  it("stops when there is no web build", async () => {
    await expect(stage({ ...input, web: resolve(dir, "missing") })).rejects.toThrow("npm run build");
  });
});
