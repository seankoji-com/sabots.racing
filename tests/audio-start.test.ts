import { afterEach, describe, expect, it, vi } from "vitest";

const engines: unknown[] = [];
vi.mock("../src/audio/engine", () => ({
  AudioEngine: class {
    context = { state: "running", resume: () => Promise.resolve() };
    constructor() { engines.push(this); }
    setVolume() {}
  },
}));

const { bindAudio } = await import("../src/audio/control");
const { createRace } = await import("../src/sim/race");

describe("starting the sound", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("starts from a bare click, which is all a controller sends", () => {
    const control = () => Object.assign(new EventTarget(), {
      classList: { toggle() {} }, setAttribute() {}, value: "", title: "",
    });
    const window = new EventTarget();
    vi.stubGlobal("window", window);
    vi.stubGlobal("document", Object.assign(new EventTarget(), { hidden: false, querySelector: control }));
    bindAudio("low", () => createRace());
    expect(engines).toHaveLength(0);
    window.dispatchEvent(new Event("click"));
    expect(engines).toHaveLength(1);
  });
});
