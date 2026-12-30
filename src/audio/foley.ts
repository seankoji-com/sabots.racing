// The two loops and two sets of one-shots are shared by all voices. Vite
// fingerprints the files and also copies them into the offline builds.
import bow from "./foley/bow.mp3?url";
import diesel from "./foley/diesel.mp3?url";
import gulls from "./foley/gulls.mp3?url";
import timber from "./foley/timber.mp3?url";

const urls = { bow, diesel, gulls, timber };
type Reel = keyof typeof urls;
// Offsets and lengths in seconds, including a short quiet tail on each cut.
export const calls = [[0, .60], [.60, .75], [1.35, 1.25], [2.60, .85], [3.45, 1.20], [4.65, 1.35]] as const;
export const knocks = [[0, .67], [.67, .66]] as const;
export const splash = [1.33, 1.65] as const;
export const splinter = [2.98, 3.22] as const;
// Two pairs of light and heavy wave contacts.
export const waves = [[6.20, 1.04], [7.24, 1.12], [8.36, .83], [9.19, .89]] as const;

export class Foley {
  private readonly buffers: Partial<Record<Reel, AudioBuffer>> = {};
  private readonly loops: { name: Reel; source: AudioBufferSourceNode; offset: number }[] = [];
  private pending = true;

  constructor(private readonly ctx: AudioContext, private readonly shots: Set<AudioScheduledSourceNode>) {}

  /** Start after the first audible frame. A missing or undecodable file
   * leaves that layer's procedural voice in place, including the gull. */
  start() {
    if (!this.pending) return;
    this.pending = false;
    requestAnimationFrame(() => {
      for (const name of Object.keys(urls) as Reel[]) void this.load(name);
    });
  }

  private async load(name: Reel) {
    try {
      const response = await fetch(urls[name]);
      if (!response.ok) return;
      const buffer = await this.ctx.decodeAudioData(await response.arrayBuffer());
      this.buffers[name] = buffer;
      for (const loop of this.loops) if (loop.name === name) {
        loop.source.buffer = buffer;
        loop.source.start(0, loop.offset);
      }
    } catch { /* The browser may be offline or lack an MP3 decoder. */ }
  }

  ready(name: Reel) { return !!this.buffers[name]; }

  loop(name: "bow" | "diesel", out: AudioNode, offset = 0) {
    const source = this.ctx.createBufferSource(), gain = this.ctx.createGain();
    source.loop = true;
    gain.gain.value = 0;
    source.connect(gain).connect(out);
    this.loops.push({ name, source, offset });
    return { level: gain.gain, rate: source.playbackRate };
  }

  play(name: "gulls" | "timber", cut: readonly [number, number], at: number, rate: number, level: number, out: AudioNode) {
    const buffer = this.buffers[name];
    if (!buffer) return false;
    const source = this.ctx.createBufferSource(), gain = this.ctx.createGain();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    gain.gain.value = level;
    source.connect(gain).connect(out);
    this.shots.add(source);
    source.onended = () => {
      this.shots.delete(source);
      source.disconnect();
      gain.disconnect();
    };
    source.start(at, cut[0], cut[1]);
    return true;
  }
}
