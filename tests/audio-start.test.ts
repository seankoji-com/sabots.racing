import { afterEach, describe, expect, it, vi } from "vitest";

const engines: { context: { state: string } }[] = [];
const played: string[] = [];
let allowed = true;
vi.mock("../src/audio/engine", () => ({
  AudioEngine: class {
    context = Object.assign(new EventTarget(), { state: allowed ? "running" : "suspended", resume: () => Promise.resolve() });
    constructor() { engines.push(this); }
    stereo = { update: vi.fn() };
    setVolume() {}
    update(mix: { cues: { name: string }[] }) { played.push(...mix.cues.map(cue => cue.name)); }
  },
}));

const { bindAudio } = await import("../src/audio/control");
const { createRace, stepRace } = await import("../src/sim/race");
const { PerspectiveCamera } = await import("three");

describe("starting the sound", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    engines.length = played.length = 0;
    allowed = true;
  });

  function page(race = createRace()) {
    const control = () => Object.assign(new EventTarget(), {
      classList: { toggle() {} }, setAttribute() {}, value: "", title: "",
    });
    const window = new EventTarget();
    vi.stubGlobal("window", window);
    vi.stubGlobal("document", Object.assign(new EventTarget(), { hidden: false, querySelector: control }));
    return { window, race, sound: bindAudio("low", () => race) };
  }

  it("starts from a bare click, which is all a controller sends", () => {
    const { window } = page();
    expect(engines).toHaveLength(0);
    window.dispatchEvent(new Event("click"));
    expect(engines).toHaveLength(1);
  });

  it("does not replay what passed while the browser was still holding the sound back", () => {
    allowed = false;
    const { window, race, sound } = page();
    window.dispatchEvent(new Event("click"));
    const camera = new PerspectiveCamera();
    while (race.tick < 960) {
      stepRace(race);
      sound.update(camera);
    }
    engines[0]!.context.state = "running";
    sound.update(camera);
    expect(played).toEqual([]);
  });
});
