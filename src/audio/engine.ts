import { DeckStereo } from "./party";
import { calls, Foley, knocks, splash, splinter, waves } from "./foley";
import type { EngineNote } from "./harbour";
import type { Cue, Mix } from "./mix";

interface Voice {
  level: AudioParam;
  hz: AudioParam;
  rate?: AudioParam;
}

// Keep the wind and water down through both beeps or the whole blast.
const warningDuration: Partial<Record<Cue["name"], number>> = {
  "speedboat-horn": 0.56, "cruiser-horn": 1.05, "rivercat-horn": 2.3, "rowers-shout": 0.62,
};

export class WarningDucker {
  private until = 0;

  constructor(private gain: AudioParam) {}

  hear(cue: Cue, now: number) {
    const duration = warningDuration[cue.name];
    // Distant warnings for other boats should leave the mix alone.
    if (!duration || cue.strength < 0.65 || now + duration <= this.until) return;
    this.until = now + duration;
    this.gain.cancelScheduledValues(now);
    this.gain.setTargetAtTime(0.56, now, 0.025);
    this.gain.setTargetAtTime(1, this.until, 0.16);
  }

  reset(now: number) {
    this.until = 0;
    this.gain.cancelScheduledValues(now);
    this.gain.setTargetAtTime(1, now, 0.036);
  }
}

/** Permanent voices share a noise buffer, read from different offsets. */
export class AudioEngine {
  readonly context = new AudioContext({ latencyHint: "interactive" });
  private readonly master = this.context.createGain();
  private readonly ambience = this.context.createGain();
  readonly stereo = new DeckStereo(this.context, this.ambience);
  private readonly warnings = new WarningDucker(this.ambience.gain);
  private readonly stern = this.context.createStereoPanner();
  private readonly spray = this.context.createStereoPanner();
  /** The wind is panned to the side it blows from. */
  private readonly windSide = this.context.createStereoPanner();
  private readonly noise: AudioBuffer;
  private readonly voices: Record<Exclude<keyof Mix["levels"], "motor" | "bow">, Voice>;
  private readonly bow: ReturnType<Foley["loop"]>;
  private readonly runoff: ReturnType<Foley["loop"]>;
  private readonly motors: ReturnType<AudioEngine["motor"]>[];
  private caller?: { bird: number; side: StereoPannerNode; until: number };
  private readonly rivals: { wash: Voice; luff: Voice; pan: AudioParam }[];
  private readonly targets = new WeakMap<AudioParam, number>();
  private readonly shots = new Set<AudioScheduledSourceNode>();
  private readonly foley = new Foley(this.context, this.shots);

  constructor(low: boolean) {
    const ctx = this.context;
    this.master.gain.value = 0;
    // Leave ordinary sailing linear. Round off peaks when horns, slaps and impacts coincide.
    const safety = ctx.createWaveShaper();
    safety.curve = Float32Array.from({ length: 4097 }, (_, i) => {
      const x = (i / 2048 - 1) * 4;
      return Math.abs(x) <= 0.55 ? x : Math.sign(x) * (0.55 + 0.4 * Math.tanh((Math.abs(x) - 0.55) / 0.4));
    });
    // Map four times full scale into the shaper's domain so the curve flattens before its endpoints.
    const headroom = ctx.createGain();
    headroom.gain.value = 0.25;
    this.master.connect(headroom).connect(safety).connect(ctx.destination);
    this.output = safety;
    this.ambience.connect(this.master);
    this.spray.connect(this.ambience);
    this.stern.connect(this.ambience);
    this.windSide.connect(this.ambience);
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    // Mix octave bands into white noise to give the low water and hull
    // resonances some body without a separate sample or bass oscillator.
    const data = this.noise.getChannelData(0);
    let slow = 0, fast = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      slow = slow * 0.987 + white * 0.058;
      fast = fast * 0.89 + white * 0.19;
      data[i] = 0.55 * white + slow + fast;
    }
    this.bow = this.foley.loop("bow", this.spray);
    this.runoff = this.foley.loop("bow", this.stern, 3.72);
    this.motors = [this.motor(0), this.motor(2.73)];
    this.voices = {
      wind: this.voice(850, 0.74, 0.31, 0.12, this.windSide),
      wash: this.voice(2200, 0.86, 0, 0, this.spray),
      ripples: this.ripples(low),
      lap: this.voice(440, 0.8, 0.43, 0.75, this.ambience),
      wake: this.voice(270, 1.6, 0, 0, this.stern),
      luff: this.voice(1300, 0.72, 8.5, 0.97),
      rope: this.voice(2000, 1.15, 24, 0.46),
      creak: this.voice(340, 7.2, 19, 0.90),
      hum: this.voice(115, 9, 31, 0.5, this.stern),
      gust: this.voice(520, 0.7, 2.3, 0.3, this.windSide),
    };
    this.rivals = Array.from({ length: low ? 1 : 3 }, (_, i) => {
      const panner = ctx.createStereoPanner();
      panner.connect(this.master);
      return {
        wash: this.voice(1800, 0.7, 0, 0, panner),
        luff: this.voice(1250, 0.8, 7.9 + i, 0.92, panner), pan: panner.pan,
      };
    });
  }

  private readonly output: WaveShaperNode;

  // Bake two independent fields of short, rising bubble resonances. Clusters form
  // little surges along each rail, even when the simulation clock stops at the dock.
  private ripples(low: boolean): Voice {
    const ctx = this.context;
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    gain.gain.value = 0;
    filter.connect(gain).connect(this.ambience);
    // Start the wind and hull immediately. Bake the water after the unlock gesture.
    window.setTimeout(() => this.startRipples(filter, low), 0);
    return { level: gain.gain, hz: filter.frequency };
  }

  private startRipples(filter: BiquadFilterNode, low: boolean) {
    const ctx = this.context;
    const rate = 22050;
    // Reuse a bank of pitches instead of evaluating millions of sines per launch.
    const drops = Array.from({ length: 48 }, (_, i) => {
      const hz = 310 * 9 ** (i / 48);
      const length = Math.floor(rate * (0.014 + 14 / hz));
      return Float32Array.from({ length }, (_, j) => {
        const t = j / length;
        const phase = 2 * Math.PI * hz * j / rate * (1 + 0.09 * t);
        return Math.sin(phase) * Math.sin(Math.PI * t) * (1 - t) ** 3;
      });
    });
    const buffer = ctx.createBuffer(2, rate * (low ? 9 : 17), rate);
    for (let channel = 0; channel < 2; channel++) {
      const samples = buffer.getChannelData(channel);
      for (let group = 0; group < buffer.duration * 4; group++) {
        const start = Math.random() * samples.length;
        const strength = 0.04 + 0.13 * Math.random();
        for (let drop = 0; drop < 22; drop++) {
          const offset = Math.floor(start + Math.random() ** 2 * rate * 0.38);
          const grain = drops[Math.floor(Math.random() * drops.length)];
          const level = strength * Math.random();
          for (let j = 0; j < grain.length; j++) {
            samples[(offset + j) % samples.length] += level * grain[j];
          }
        }
      }
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(filter);
    source.start();
  }

  private noiseSource() {
    const source = this.context.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    return source;
  }

  private voice(hz: number, q: number, rate: number, depth: number, out: AudioNode = this.master): Voice {
    const ctx = this.context;
    const source = this.noiseSource();
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = hz;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    filter.connect(gain).connect(out);
    const voice: Voice = { level: gain.gain, hz: filter.frequency };
    if (depth > 0) {
      const envelope = ctx.createGain();
      envelope.gain.value = 1 - depth / 2;
      const lfo = ctx.createOscillator();
      const amount = ctx.createGain();
      lfo.frequency.value = rate;
      amount.gain.value = depth / 2;
      lfo.connect(amount).connect(envelope.gain);
      source.connect(envelope).connect(filter);
      lfo.start();
      voice.rate = lfo.frequency;
    } else source.connect(filter);
    source.start(0, Math.random() * this.noise.duration);
    return voice;
  }

  /** One engine bed per hull. The propeller beats below the exhaust
   * note. Upper harmonics keep the rumble audible on small speakers. */
  private motor(offset: number) {
    const ctx = this.context;
    const side = ctx.createStereoPanner(), filter = ctx.createBiquadFilter();
    const level = ctx.createGain(), harmonic = ctx.createGain();
    level.gain.value = harmonic.gain.value = 0;
    filter.type = "lowpass";
    filter.Q.value = .5;
    filter.connect(level).connect(side).connect(this.ambience);
    const diesel = this.foley.loop("diesel", filter, offset);
    const prop = ctx.createOscillator();
    const partials = new Float32Array([0, .61, .38, .23, .14, .09, .075, .022, .036, .013]);
    prop.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(partials.length), partials));
    prop.connect(harmonic).connect(filter);
    prop.start();
    const churn = this.voice(680, .68, 0, 0, filter);
    let vessel: EngineNote["pass"] | undefined, silentAt = 0;
    return {
      owns: (note: EngineNote) => vessel === note.pass,
      update: (note: EngineNote | undefined, now: number) => {
        if (vessel && vessel !== note?.pass) {
          this.target(level.gain, 0, now);
          silentAt ||= now + .13;
          if (now < silentAt) return;
          vessel = undefined;
        }
        if (!note) return;
        vessel = note.pass;
        silentAt = 0;
        const { hz, near, revs, pan } = note;
        const fast = vessel.kind === "Speedboat", large = vessel.stern > 20;
        const sample = this.foley.ready("diesel");
        this.target(side.pan, pan * (large ? .85 : 1), now, .01);
        this.target(level.gain, note.level, now);
        this.target(prop.frequency, hz, now, .07);
        this.target(harmonic.gain, fast ? .67 : sample ? .27 : .68, now);
        this.target(diesel.rate, Math.max(.55, hz / (large ? 53 : fast ? 80 : 60)), now, .002);
        this.target(diesel.level, sample ? fast ? 1.12 : large ? 2.55 : 2.05 : 0, now);
        this.target(churn.level, .57 * revs * near, now);
        this.target(churn.hz, 290 + 540 * revs, now, 6);
        this.target(filter.frequency, 220 + near * (fast ? 1850 : 1250), now, 8);
      },
    };
  }

  private target(param: AudioParam, value: number, now: number, tolerance = 0.001) {
    const last = this.targets.get(param);
    if (last !== undefined && Math.abs(last - value) < tolerance && (value !== 0 || last === 0)) return;
    this.targets.set(param, value);
    param.setTargetAtTime(value, now, 0.036);
  }

  setVolume(volume: number) { this.target(this.master.gain, volume, this.context.currentTime); }

  /** Attach a recorder only when a listening capture is requested. */
  capture() {
    const tap = this.context.createMediaStreamDestination();
    this.output.connect(tap);
    return { stream: tap.stream, release: () => {
      this.output.disconnect(tap);
      tap.stream.getTracks().forEach(track => track.stop());
    } };
  }

  update(mix: Mix) {
    const now = this.context.currentTime;
    this.foley.start();
    const v = this.voices;
    const wet = this.foley.ready("bow");
    for (const key in v) {
      const layer = key as keyof typeof v;
      // Leave space for the bubbles at the bow. Bring the synthetic wash
      // back up if the recording is still loading or failed to decode.
      const makeup = layer === "wash" ? (wet ? .19 : .83)
        : layer === "wind" ? .74 : layer === "wake" && wet ? .64 : 1;
      this.target(v[layer].level, mix.levels[layer] * makeup, now);
    }
    this.target(this.bow.level, wet ? mix.levels.bow : 0, now);
    this.target(this.bow.rate, mix.bowRate, now, .004);
    // At the transom the wake trails the turn. Let the water hiss die
    // away behind the bow and run at its own pace, even on a steady reach.
    this.target(this.runoff.level, wet ? .8 * mix.levels.wake : 0, now);
    this.target(this.runoff.rate, .5 + .0013 * mix.wakeHz, now, .004);
    this.target(v.wind.hz, mix.windHz, now, 3);
    this.target(v.wash.hz, mix.washHz, now, 4);
    this.target(v.ripples.hz, mix.washHz + 550, now, 4);
    this.target(this.spray.pan, mix.lowRail * 0.55, now, 0.01);
    this.target(v.wake.hz, mix.wakeHz, now, 1);
    this.target(this.stern.pan, mix.sternPan, now, 0.01);
    this.target(this.windSide.pan, mix.windPan, now, 0.01);
    this.target(v.luff.hz, mix.clothHz, now, 2);
    this.target(v.luff.rate!, mix.flutterHz, now, 0.04);
    this.target(v.creak.hz, mix.creakHz, now, 1);
    // Keep the same two voices when the two ferries exchange places.
    const [a, b] = mix.motors, [first, second] = this.motors;
    const swap = (a && second.owns(a)) || (b && first.owns(b));
    first.update(swap ? b : a, now);
    second.update(swap ? a : b, now);
    if (this.caller) {
      const bird = mix.birds[this.caller.bird];
      if (now >= this.caller.until) this.caller = undefined;
      else if (bird) this.target(this.caller.side.pan, bird.pan * .92, now, .01);
    }
    // A few rival voices go to the nearest boats; the fleet can be larger than the voice count.
    const nearest = [...mix.rivals].sort((a, b) => a.distance - b.distance);
    this.rivals.forEach((voice, i) => {
      const r = nearest[i] ?? { pan: 0, wash: 0, luff: 0 };
      this.target(voice.pan, r.pan, now, 0.01);
      this.target(voice.wash.level, r.wash, now);
      this.target(voice.luff.level, r.luff, now);
    });
    const startHorn = mix.cues.find((cue) => cue.name === "start-horn");
    for (const cue of mix.cues) {
      this.warnings.hear(cue, now);
      const afterStart = cue.name === "recall-horn" && startHorn?.tick === cue.tick;
      this.play(cue, now + (afterStart ? 1.15 : 0));
    }
  }

  stopShots() {
    this.stereo.update(undefined, 0);
    this.warnings.reset(this.context.currentTime);
    this.caller = undefined;
    for (const source of this.shots) source.stop();
  }

  // A resonant noise burst models the attack. Sweeping its resonant frequency
  // downwards gives a hollow hull knock or a splash falling back into the river.
  private play(cue: Cue, now: number) {
    const out = cue.name === "hull-slap" ? this.bus(cue.pan, 1.45) :
      cue.name === "wreck-crash" ? this.bus(cue.pan, 4.2) :
      cue.name === "hull-impact" || cue.name === "buoy-impact" || cue.name === "swimmer-splash" ? this.bus(cue.pan, 2.1) : this.master;
    const burst = (from: number, to: number, q: number, duration: number, level: number, attack = 0.004) => {
      const source = this.noiseSource();
      const filter = this.context.createBiquadFilter();
      filter.type = "bandpass";
      filter.Q.value = q;
      filter.frequency.setValueAtTime(from, now);
      filter.frequency.exponentialRampToValueAtTime(to, now + duration);
      source.connect(filter);
      this.envelope(source, filter, now, duration, attack, level * cue.strength, 0, out);
    };
    const tone = (type: OscillatorType, from: number, to: number, duration: number, level: number, horn = false) => {
      const osc = this.context.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(from, now);
      osc.frequency.exponentialRampToValueAtTime(to, now + (horn ? 0.08 : duration));
      this.envelope(osc, osc, now, duration, horn ? 0.05 : 0.009, level * cue.strength, horn ? duration - 0.17 : 0, out);
    };
    // A struck bell: the note, its octave and a faint twelfth, each dying away faster than the one below.
    const bell = (hz: number, after: number, duration: number, level: number, type: OscillatorType = "sine") => {
      for (const [partial, share, length] of [[1, 1, 1], [2, 0.3, 0.6], [3.01, 0.1, 0.35]]) {
        const osc = this.context.createOscillator();
        osc.type = type;
        osc.frequency.value = hz * partial;
        this.envelope(osc, osc, now + after, duration * length, 0.006, level * share * cue.strength);
      }
    };
    switch (cue.name) {
      case "countdown-pip": tone("sine", 630, 640, 0.17, 0.18); break;
      // A rising fifth for a mark rounded; a quick sparkle up the chord for a star.
      case "mark-chime":
        bell(783.99, 0, 0.55, 0.12);
        bell(1174.66, 0.11, 0.8, 0.12);
        break;
      case "star-chime":
        bell(1318.51, 0, 0.3, 0.075);
        bell(1567.98, 0.07, 0.3, 0.075);
        bell(2093, 0.14, 0.7, 0.085);
        break;
      // After the finish horn has sounded: up the chord to the octave for a win, a shorter rise otherwise.
      case "fanfare-win":
        bell(523.25, 0.95, 0.22, 0.13, "triangle");
        bell(659.25, 1.09, 0.22, 0.13, "triangle");
        bell(783.99, 1.23, 0.22, 0.13, "triangle");
        bell(1046.5, 1.37, 1.3, 0.14, "triangle");
        bell(783.99, 1.37, 1.3, 0.07, "triangle");
        bell(659.25, 1.37, 1.3, 0.06, "triangle");
        break;
      case "fanfare":
        bell(392, 0.95, 0.22, 0.12, "triangle");
        bell(523.25, 1.09, 0.22, 0.12, "triangle");
        bell(659.25, 1.23, 0.95, 0.13, "triangle");
        break;
      case "gull": this.gull(now, cue); break;
      case "rival-pip": tone("triangle", 510, 495, 0.25, 0.13); break;
      case "warning-horn":
      case "preparatory-horn":
      case "one-minute-horn":
      case "recall-horn":
      case "start-horn":
      case "finish-horn": {
        const finish = cue.name === "finish-horn";
        const pitch = finish ? 316 : cue.name === "recall-horn" ? 288 : 254;
        const length = finish ? 0.83 : cue.name === "one-minute-horn" ? 1.5 : cue.name === "start-horn" ? 1.1 : 0.53;
        tone("triangle", pitch * 0.94, pitch, length, 0.24, true);
        tone("sine", pitch * 1.46, pitch * 1.50, length, 0.095, true);
        burst(1500, 900, 0.8, 0.16, 0.18);
        break;
      }
      case "hull-impact": {
        const force = cue.strength, rate = 1.19 - .31 * force;
        const hit = this.foley.play("timber", knocks[cue.tick % 2], now, rate, .98 * force, out);
        burst(3300, 620, .9, .12, hit ? .48 : 1.12, .001);
        tone("triangle", 185 * rate, 82, .32, .27);
        tone("sine", 103, 50, .59, .32);
        burst(1500, 270, .65, .68, .85, .05);
        // On a hard hit the rig kicks back against the hull before the
        // displaced water lands. Leave a glancing contact dry and short.
        if (force > .55) {
          const kick = (force - .55) / .45;
          this.foley.play("timber", knocks[1 - cue.tick % 2], now + .085, .72, .38 * kick, out);
          this.foley.play("timber", splash, now + .13, rate, .57 * kick, out);
        }
        break;
      }
      case "buoy-impact":
        burst(850, 170, 0.8, 0.29, 1.05);
        tone("sine", 265, 79, 0.41, 0.42);
        burst(2200, 280, 0.7, 0.48, 0.74, 0.035);
        break;
      case "hull-slap": {
        const size = .77 + .45 * cue.strength;
        const variant = cue.tick % 11 < 5 ? 0 : 2;
        const cut = waves[variant + (cue.strength > .65 ? 1 : 0)];
        const wet = this.foley.play("timber", cut, now, (1.03 + (cue.tick % 9) * .019) / size, .68 * cue.strength, out);
        burst(1150 / size, 185, .85, .22 * size, wet ? .25 : .72, .012);
        tone("sine", 148 / size, 78, .10 * size, .12);
        burst(3600, 730, .85, .42 * size, wet ? .095 : .26, .065);
        break;
      }
      case "cloth-rustle": burst(2300, 850, 0.9, 0.15, 0.21, 0.028); break;
      // A full sail taking the wind: a soft thump of cloth with a little snap on top.
      case "sail-fill":
        burst(620, 170, 0.9, 0.2, 0.5, 0.012);
        burst(2600, 900, 1.2, 0.07, 0.28, 0.003);
        break;
      case "boom-crack":
        burst(2700, 430, 0.65, 0.16, 0.95);
        tone("triangle", 195, 110, 0.086, 0.14);
        break;
      case "block-click": burst(3800, 1400, 2, 0.038, 0.8, 0.001); break;
      case "board-clunk":
        burst(780, 210, 1.2, 0.13, 0.72);
        tone("triangle", 155, 88, 0.14, 0.23);
        break;
      case "tiller-creak": burst(340, 500, 6, 0.18, 0.48, 0.023); break;
      case "capsize-splash":
        this.foley.play("timber", splash, now, .83, .89, out);
        burst(3100, 180, 0.55, 1.05, 1.42, 0.055);
        break;
      case "afloat-splash": burst(1600, 330, 0.75, 0.43, 0.8, 0.028); break;
      // A powerboat warning a Sabot in her path, each with a horn her size: two quick beeps from the speedboat's
      // little electric horn, a brassy chord from the cruiser's air horn, the ferry's one long, deep blast.
      case "speedboat-horn": {
        const out = this.bus(cue.pan, 0.62);
        this.blast(now, 0.2, [415, 523], "square", 2600 * (0.6 + 0.4 * cue.strength), 0.06 * cue.strength, 0.012, out);
        this.blast(now + 0.3, 0.26, [415, 523], "square", 2600 * (0.6 + 0.4 * cue.strength), 0.06 * cue.strength, 0.012, out);
        break;
      }
      case "cruiser-horn":
        this.blast(now, 1.05, [233, 294, 349], "sawtooth", 1700 * (0.6 + 0.4 * cue.strength), 0.23 * cue.strength, 0.04,
          this.bus(cue.pan, 1.1), 0.03);
        break;
      case "rivercat-horn":
        this.blast(now, 2.3, [92, 138], "sawtooth", 820 * (0.7 + 0.3 * cue.strength), 0.46 * cue.strength, 0.2,
          this.bus(cue.pan, 2.35), 0.05);
        break;
      case "rowers-shout": this.shout(now, cue.strength, this.bus(cue.pan, 0.62)); break;
      // Run down by a powerboat: a splintering crunch, a deep thump, the mast going and a big splash.
      case "wreck-crash": {
        this.foley.play("timber", splinter, now, .86, .99 * cue.strength, out);
        this.foley.play("timber", knocks[1], now + .035, .69, .48 * cue.strength, out);
        burst(4200, 700, .7, .35, 1.02, .001);
        tone("triangle", 140, 48, .6, .37);
        tone("sine", 83, 36, 1.18, .54);
        burst(2600, 520, 1.4, .5, .9, .18);
        burst(3100, 180, .55, 1.04, 1.16, .29);
        break;
      }
      case "hull-landing":
        this.foley.play("timber", splash, now, .83, .86, out);
        tone("sine", 116, 53, .47, .31);
        burst(2900, 225, .58, 1.1, 1.35, .038);
        break;
      case "swimmer-splash":
        this.foley.play("timber", waves[cue.strength < .75 ? 0 : 1], now, 1.72 - cue.strength, .68 * cue.strength, out);
        burst(3550, 360, .68, .58, .99, .018);
        tone("sine", 174, 82, .21, .17);
        break;
    }
  }

  /** A stereo bus placed at `pan` for one sound lasting `seconds`, taken down once it has played. */
  private bus(pan: number | undefined, seconds: number) {
    const ctx = this.context;
    const side = ctx.createStereoPanner();
    side.pan.value = pan ?? 0;
    side.connect(this.master);
    const timer = ctx.createConstantSource();
    timer.onended = () => { side.disconnect(); this.shots.delete(timer); };
    this.shots.add(timer);
    timer.start();
    timer.stop(ctx.currentTime + seconds + 0.1);
    return side;
  }

  /**
   * One horn blast: the horn's notes in a reedy wave through a resonant low-pass, swelling in over `attack` and
   * held to the end. A big horn takes a moment to come up to pitch, by `sag` of it.
   */
  private blast(at: number, length: number, notes: readonly number[], type: OscillatorType, bright: number, level: number,
    attack: number, out: AudioNode, sag = 0) {
    const ctx = this.context;
    const tone = ctx.createBiquadFilter();
    tone.type = "lowpass";
    tone.frequency.value = bright;
    tone.Q.value = 1.4;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(level, at + attack);
    gain.gain.setValueAtTime(level, at + length - 0.1);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    tone.connect(gain).connect(out);
    notes.forEach((hz, i) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(hz * (1 - sag), at);
      osc.frequency.exponentialRampToValueAtTime(hz, at + attack + 0.1);
      const share = ctx.createGain();
      share.gain.value = 1 / notes.length;
      osc.connect(share).connect(tone);
      this.shots.add(osc);
      osc.onended = () => {
        this.shots.delete(osc);
        osc.disconnect();
        share.disconnect();
        if (i === 0) { tone.disconnect(); gain.disconnect(); }
      };
      osc.start(at);
      osc.stop(at + length);
    });
  }

  /**
   * "Hey!" from a rowing crew, two of them at once: a breathy h, then a shouted voice whose formants glide from
   * "eh" to "ee", the pitch jumping up and falling away.
   */
  private shout(now: number, strength: number, out: AudioNode) {
    const ctx = this.context;
    for (const [delay, pitch, loud] of [[0, 196, 1], [0.07, 247, 0.8]]) {
      const at = now + delay;
      const level = strength * loud;
      // The h: breath through an open mouth.
      const breath = this.noiseSource();
      const mouth = ctx.createBiquadFilter();
      mouth.type = "bandpass";
      mouth.frequency.value = 1800;
      mouth.Q.value = 0.6;
      breath.connect(mouth);
      this.envelope(breath, mouth, at, 0.09, 0.02, 0.09 * level, 0, out);
      // The vowel.
      const voice = ctx.createOscillator();
      voice.type = "sawtooth";
      const start = at + 0.05;
      voice.frequency.setValueAtTime(pitch * 0.9, start);
      voice.frequency.linearRampToValueAtTime(pitch * 1.12, start + 0.08);
      voice.frequency.exponentialRampToValueAtTime(pitch * 0.82, start + 0.4);
      const sum = ctx.createGain();
      sum.gain.setValueAtTime(0, start);
      sum.gain.linearRampToValueAtTime(level, start + 0.04);
      sum.gain.setValueAtTime(level, start + 0.26);
      sum.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);
      sum.connect(out);
      const parts: AudioNode[] = [sum];
      for (const [from, to, q, share] of [[660, 420, 6, 1], [1750, 2250, 9, 0.6], [2600, 2950, 12, 0.35]]) {
        const formant = ctx.createBiquadFilter();
        formant.type = "bandpass";
        formant.Q.value = q;
        formant.frequency.setValueAtTime(from, start + 0.07);
        formant.frequency.linearRampToValueAtTime(to, start + 0.34);
        const gain = ctx.createGain();
        gain.gain.value = share;
        voice.connect(formant).connect(gain).connect(sum);
        parts.push(formant, gain);
      }
      this.shots.add(voice);
      voice.onended = () => {
        this.shots.delete(voice);
        voice.disconnect();
        for (const part of parts) part.disconnect();
      };
      voice.start(start);
      voice.stop(start + 0.43);
    }
  }

  private gull(now: number, { strength, bird = 0, pan, tick }: Cue) {
    const ctx = this.context, side = this.bus(pan, 1.9);
    const call = calls[(bird + Math.floor(tick / 61)) % calls.length];
    const rate = .82 + .035 * bird;
    this.caller = { bird, side, until: now + call[1] / rate };
    if (this.foley.play("gulls", call, now, rate, .565 * strength, side)) return;
    // Procedural fallback while the reel loads or if decoding failed.
    const thin = ctx.createBiquadFilter();
    thin.type = "bandpass";
    thin.frequency.value = 1750;
    thin.Q.value = 1.1;
    thin.connect(side);
    const cries = 2 + bird % 3;
    let at = now;
    for (let i = 0; i < cries; i++) {
      const osc = ctx.createOscillator();
      osc.type = "triangle";
      const low = 1240 * rate, high = 2130 * rate;
      osc.frequency.setValueAtTime(low, at);
      osc.frequency.linearRampToValueAtTime(high, at + 0.07);
      osc.frequency.exponentialRampToValueAtTime(low * 1.06, at + 0.27);
      // Later cries fade, as a call does.
      this.envelope(osc, osc, at, 0.29, 0.035, 0.11 * strength * (1 - i * 0.14), 0, thin);
      if (i === cries - 1) osc.addEventListener("ended", () => thin.disconnect());
      at += .34 / rate;
    }
  }

  private envelope(source: AudioScheduledSourceNode, tail: AudioNode, now: number,
    duration: number, attack: number, level: number, hold = 0, out: AudioNode = this.master) {
    const gain = this.context.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(level, now + attack);
    if (hold) gain.gain.setValueAtTime(level, now + hold);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    tail.connect(gain).connect(out);
    this.shots.add(source);
    source.onended = () => {
      this.shots.delete(source);
      source.disconnect();
      if (tail !== source) tail.disconnect();
      gain.disconnect();
    };
    if (source instanceof AudioBufferSourceNode) source.start(now, Math.random() * this.noise.duration);
    else source.start(now);
    source.stop(now + duration);
  }
}
