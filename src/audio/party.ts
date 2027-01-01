import type { Vector3 } from "three";
import type { Point } from "../sim/math";
import { partyPass } from "../sim/party";
import type { Pass } from "../sim/wash";

export interface PartyScene {
  moored?: readonly Point[];
  sailing?: readonly Point[];
}

// One audible stereo, even in a crowded bay. Three's -Z is chart north.
export function nearestParty(scene: PartyScene, pass: Pass | null | undefined, eye: Vector3, right: Vector3) {
  let best = 90 * 90, pan = 0;
  function consider(p: Point) {
    const dx = p.x-eye.x, dz = -p.z-eye.z;
    const d2 = dx*dx + dz*dz + eye.y*eye.y;
    if (d2 >= best) return;
    best = d2;
    pan = .85*(dx*right.x + dz*right.z)/Math.max(1, Math.sqrt(best));
  }
  if (pass && partyPass(pass)) consider(pass);
  if (scene.moored) for (const boat of scene.moored) consider(boat);
  if (scene.sailing) for (const boat of scene.sailing) consider(boat);
  if (best >= 90*90) return;
  const distance = Math.sqrt(best);
  return {pan, level: .78*Math.min(1,(90-distance)/35)/(1+best/625),
    cutoff: 580 + 13500/(1+best/460)};
}

export class DeckStereo {
  private buffer?: AudioBuffer;
  private requested = false;
  private voice?: { source: AudioBufferSourceNode; gain: GainNode; side: StereoPannerNode; tone: BiquadFilterNode };

  constructor(private ctx: AudioContext, private bus: AudioNode) {}

  update(note: ReturnType<typeof nearestParty>, time: number) {
    const ctx = this.ctx, now = ctx.currentTime;
    if (!note) {
      if (this.voice) {
        const {source,gain} = this.voice;
        gain.gain.setTargetAtTime(0,now,.045);
        source.stop(now+.25);
        this.voice = undefined;
      }
      return;
    }
    if (!this.buffer) {
      if (!this.requested) {
        this.requested = true;
        void fetch("deck-party.mp3").then(response => {
          if (!response.ok) throw Error("Deck audio unavailable");
          return response.arrayBuffer();
        }).then(bytes => ctx.decodeAudioData(bytes)).then(buffer => { this.buffer = buffer; })
          .catch(() => { /* Leave the sailing mix intact when offline. */ });
      }
      return;
    }
    if (!this.voice) {
      const source = ctx.createBufferSource(), gain = ctx.createGain();
      const side = ctx.createStereoPanner(), tone = ctx.createBiquadFilter();
      source.buffer = this.buffer;
      source.loop = true;
      gain.gain.value = 0;
      tone.type = "lowpass";
      source.connect(tone).connect(gain).connect(side).connect(this.bus);
      source.start(now, Math.max(0,time) % this.buffer.duration);
      this.voice = {source,gain,side,tone};
    }
    const {gain,side,tone} = this.voice;
    gain.gain.setTargetAtTime(note.level,now,.08);
    side.pan.setTargetAtTime(note.pan,now,.08);
    tone.frequency.setTargetAtTime(note.cutoff,now,.09);
  }
}
