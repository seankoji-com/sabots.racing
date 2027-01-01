import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Points, ShaderMaterial, Vector3, type Scene } from "three";
import type { Boat } from "../sim/boat";
import { radians, unit } from "../sim/math";
import { passBeam, type Pass } from "../sim/wash";
import { breadth, OFFSET } from "./craft/pontoons";
import { SPRAY_RENDER_ORDER, windToward, type Quality } from "./frame";
import { seeded } from "./sabot/dims";
import type { WaterFrame, WaterView } from "./water";
import { bowWave } from "./water/hull-wave";
import type { Slap } from "./water/slap";

interface Droplet {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  age: number;
  size: number;
  /** How readily the wind takes it: 1 mist, less for solid water. */
  light: number;
  /** How much of what is behind it a veil of fine spray hides, for one: a drop hides it all. */
  veil?: number;
}

export function createSpray(
  scene: Scene, quality: Quality, heightAt: WaterView["heightAt"], getPixelRatio?: () => number, daylight?: Vector3,
) {
  const capacity = quality === "high" ? 900 : 240;
  const position = new BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(DynamicDrawUsage);
  const particle = new BufferAttribute(new Float32Array(capacity * 2), 2).setUsage(DynamicDrawUsage);
  const flight = new BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(DynamicDrawUsage);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", position);
  geometry.setAttribute("particle", particle);
  geometry.setAttribute("flight", flight);
  geometry.setDrawRange(0, 0);
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { viewportHeight: { value: 1 }, daylight: { value: new Vector3(1, 1, 1) } },
    vertexShader: /* glsl */ `
      attribute vec2 particle;
      attribute vec3 flight;
      uniform float viewportHeight;
      varying float vOpacity;
      // The way a drop crosses the screen, and how many times longer than wide it is drawn: the eye sees a streak.
      varying vec3 vStreak;
      void main() {
        vec4 eye = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * eye;
        float size = particle.x * projectionMatrix[1][1] * viewportHeight / max(0.2, -eye.z);
        vec2 across = (modelViewMatrix * vec4(flight, 0.0)).xy;
        float pace = length(across);
        // A veil of mist is as wide as it is long.
        float stretch = particle.x > 0.2 ? 1.0 : 1.0 + min(5.0, pace * 0.024 / max(particle.x, 0.004));
        vStreak = vec3(pace > 0.001 ? across / pace : vec2(1.0, 0.0), stretch);
        gl_PointSize = clamp(size * stretch, 1.0, 72.0);
        // A drop by the lens is out of focus, and only a pale ball in front of the picture.
        vOpacity = particle.y * min(1.0, size) / sqrt(stretch) * smoothstep(0.7, 2.6, -eye.z);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 daylight;
      varying float vOpacity;
      varying vec3 vStreak;
      void main() {
        vec2 at = gl_PointCoord * 2.0 - 1.0;
        at.y = -at.y;
        at = vec2(dot(at, vStreak.xy), dot(at, vec2(-vStreak.y, vStreak.x)) * vStreak.z);
        float radius = length(at);
        if (radius > 1.0) discard;
        float core = 1.0 - smoothstep(0.0, 0.65, radius);
        float alpha = (1.0 - smoothstep(0.10, 1.0, radius)) * vOpacity;
        vec3 mist = mix(vec3(0.72, 0.84, 0.88), vec3(1.35, 1.32, 1.25), core * core) * daylight;
        gl_FragColor = vec4(mist, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  if (daylight) material.uniforms.daylight.value.copy(daylight);
  const mesh = new Points(geometry, material);
  mesh.name = "spray";
  mesh.userData.noReflect = true;
  mesh.frustumCulled = false;
  mesh.renderOrder = SPRAY_RENDER_ORDER;
  scene.add(mesh);
  const droplets: Droplet[] = [];
  const emitters = new WeakMap<Boat, { carry: number; recovering: boolean; time: number }>();
  const wind = new Vector3();
  let previousPlayer: Boat | undefined;
  let surfaceTime = 0;

  // A crown of spray, with mist above and broken foam spreading out below.
  // Draw it from its age so jumping in a replay lands on the same drops.
  const random = seeded(127);
  const crown = Array.from({ length: quality === "high" ? 380 : 110 }, (_, i) => {
    const angle = random() * 2 * Math.PI;
    const mist = i % 4 === 1, foam = i % 4 === 2;
    const speed = .64 + 3.3 * random();
    return {
      x: Math.cos(angle), z: Math.sin(angle), speed,
      radius: .12 + .66 * random(), delay: .105 * random(),
      up: (2.9 + 3.6 * random() + .88 * Math.sin(angle * 7)) * (mist ? .79 : 1),
      size: mist ? .3 + .38 * random() : foam ? .16 + .31 * random() : .032 + .114 * random(),
      opacity: mist ? .36 : foam ? .62 : .98, foam, mist,
    };
  });

  function emit(boat: Boat, count: number, splash: boolean, time: number) {
    if (count === 0) return;
    const heading = radians(boat.heading);
    const forwardX = Math.sin(heading);
    const forwardZ = -Math.cos(heading);
    // Off the bow wave where it breaks clear of the topsides, just aft of the pram bow.
    const reach = splash ? 0.08 : 0.78;
    const x = boat.x + forwardX * reach;
    const z = -boat.z + forwardZ * reach;
    // Drops leave the crest of the bow wave, not the water it has risen from.
    const height = heightAt(x, -z, time) + (splash ? 0 : bowWave(boat.speed, boat.heel));
    const lowSide = Math.sign(boat.heel) || 1;
    for (let i = 0; i < count && droplets.length < capacity; i++) {
      const side = splash || Math.random() < 0.63 ? lowSide : -lowSide;
      const across = side * (0.28 + Math.random() * (splash ? 1.35 : 0.75));
      const fore = splash ? Math.random() * 1.9 - 0.95 : boat.speed * (0.20 + Math.random() * 0.27);
      const launch = splash ? 1.9 : 0.65 + boat.speed * 0.36;
      const sourceOffset = side * (splash ? 0.035 + Math.random() * 0.38 : 0.42 + Math.random() * 0.12);
      droplets.push({
        x: x - forwardZ * sourceOffset,
        y: height + 0.035 + Math.random() * 0.045,
        z: z + forwardX * sourceOffset,
        vx: forwardX * fore - forwardZ * across,
        vy: launch * (0.48 + Math.random() * 0.80),
        vz: forwardZ * fore + forwardX * across,
        age: 0,
        life: 0.24 + Math.random() * (splash ? 0.56 : 0.44),
        size: (splash ? 0.012 : 0.005) + Math.random() ** 3 * (splash ? 0.022 : 0.012),
        light: 1,
      });
    }
  }

  /** A wave bursting on a hull: up the side in a fan, most of it falling back beside her. */
  function burst(slap: Slap, time: number) {
    const count = Math.round((quality === "high" ? 46 : 18) * slap.strength);
    const height = heightAt(slap.x, slap.z, time);
    const { out } = slap;
    // Water squeezed between hulls jets up over the rail before it fans out.
    const lift = slap.impact ? 2.35 + 1.25 * slap.strength : 1.15 + 1.7 * slap.strength;
    for (let i = 0; i < count && droplets.length < capacity; i++) {
      // Along the hull's side, both ways from where it struck.
      const along = (Math.random() - 0.5) * 2;
      const away = (0.15 + Math.random() * 0.75) * (slap.impact ? 0.35 : 1);
      droplets.push({
        x: slap.x + out.x * 0.05 - out.z * along * 0.22,
        y: height + 0.02 + Math.random() * 0.05,
        z: -(slap.z + out.z * 0.05 + out.x * along * 0.22),
        vx: out.x * away - out.z * along * 0.55,
        vy: lift * (0.4 + Math.random() * 0.8),
        vz: -(out.z * away + out.x * along * 0.55),
        age: 0,
        life: 0.35 + Math.random() * 0.45,
        size: (slap.impact ? 0.018 : 0.006) + Math.random() ** 4 * 0.02,
        light: 0.3,
      });
    }
  }

  let motorCarry = 0;
  /** White water off a powerboat: sheets thrown out from either side of her bow, and the boil behind her propellers. */
  function plough(pass: Pass, dt: number, time: number) {
    const f = unit(pass.heading), length = 2 * pass.stern, beam = passBeam(pass);
    const twin = pass.kind === "RiverCat";
    motorCarry += dt * (quality === "high" ? 760 : 160) * Math.min(1, pass.speed / 8);
    // The sailors' own spray always has room.
    const room = Math.floor(capacity * 0.6) - droplets.length;
    const count = Math.min(Math.floor(motorCarry), Math.max(0, room));
    motorCarry %= 1;
    for (let i = 0; i < count; i++) {
      const astern = Math.random() < 0.35;
      const side = Math.random() < 0.5 ? -1 : 1;
      const back = astern ? 1 + Math.random() * 1.6 / length : 0.06 + (twin ? 0.29 : 0.42) * Math.random() ** 2;
      const along = pass.stern - length * back;
      // The ferry throws a thin fan off each fine bow and leaves two
      // propeller boils. Keep the tunnel between the hulls clear.
      const out = twin
        ? side * (OFFSET + (astern ? 0.72 * (Math.random() - 0.5) : breadth(back) + 0.12 * Math.random()))
        : astern ? (Math.random() - 0.5) * 1.6 * beam : side * beam * (0.55 + 0.5 * Math.random());
      // Starboard of a heading (x, z) is (z, −x) with z north.
      const x = pass.x + f.x * along + f.z * out, z = pass.z + f.z * along - f.x * out;
      const forward = pass.speed * (astern ? 0.1 : 0.45 + 0.2 * Math.random());
      const away = astern ? out * 0.5 : side * (1.1 + 1.5 * Math.random());
      droplets.push({
        x, y: heightAt(x, z, time) + 0.05, z: -z,
        vx: f.x * forward + f.z * away, vy: (astern ? 1.7 : twin ? 2.3 : 3.3) * (0.25 + 0.75 * Math.random()), vz: -(f.z * forward - f.x * away),
        age: 0, life: 0.35 + 0.45 * Math.random(), light: 0.35,
        // Mostly sheets too fine to pick the drops out of, with drops flung clear of them.
        ...(!astern && Math.random() < 0.28
          ? { size: 0.065 + 0.07 * Math.random(), veil: 0.16 }
          : { size: 0.017 + 0.044 * Math.random() ** 2 }),
      });
    }
  }

  return {
    update(frame: WaterFrame): void {
      const { boats, dt, time } = frame;
      surfaceTime = time;
      if (previousPlayer !== boats[0]) {
        previousPlayer = boats[0];
        droplets.length = 0;
      }
      windToward(frame.wind.from, wind).multiplyScalar(frame.wind.speed * 0.5144);
      // Light drops quickly approach a fraction of the downwind air velocity.
      const drag = 1 - Math.exp(-3.7 * dt);
      for (let i = droplets.length - 1; i >= 0; i--) {
        const drop = droplets[i];
        drop.age += dt;
        if (drop.age >= drop.life) {
          droplets[i] = droplets[droplets.length - 1];
          droplets.pop();
          continue;
        }
        drop.vx += (wind.x * 0.48 - drop.vx) * drag * drop.light;
        drop.vz += (wind.z * 0.48 - drop.vz) * drag * drop.light;
        drop.x += drop.vx * dt;
        drop.z += drop.vz * dt;
        drop.y += (drop.vy - 3.3 * dt) * dt;
        drop.vy -= 6.6 * dt;
      }

      for (const boat of boats) {
        let emitter = emitters.get(boat);
        if (!emitter) {
          emitter = { carry: 0, recovering: false, time: boat.time };
          emitters.set(boat, emitter);
        }
        const recovering = boat.recover > 0;
        if (recovering && !emitter.recovering) emit(boat, quality === "high" ? 42 : 22, true, time);
        if (!recovering && boat.time > emitter.time && !boat.finished) {
          const speed = Math.max(0, Math.min(1, (boat.speed - 1) / 1.6));
          const heel = Math.min(1, Math.abs(boat.heel) / 47);
          emitter.carry += dt * (quality === "high" ? 59 : 31) * speed ** 1.65 * (0.68 + 0.75 * heel + Math.min(1, Math.abs(boat.trimPitch ?? 0) / 8));
          const count = Math.floor(emitter.carry);
          emitter.carry -= count;
          emit(boat, count, false, time);
        }
        emitter.time = boat.time;
        emitter.recovering = recovering;
      }

      for (const slap of frame.slaps ?? []) burst(slap, time);
      // A few bright drops from each catch, a higher fan at a fish's splash.
      for (const hit of frame.impacts ?? []) {
        if (hit.spray <= 0 || dt <= 0) continue;
        const count = Math.floor(hit.spray * dt * (quality === "high" ? 1 : .53) + Math.random());
        if (!count) continue;
        const height = heightAt(hit.x, hit.z, time);
        const fan = Math.min(1, hit.spray / 215);
        for (let i = 0; i < count && droplets.length < capacity; i++) {
          const angle = Math.random() * 2 * Math.PI, speed = .37 + Math.random() * .64;
          const x = Math.cos(angle), z = Math.sin(angle);
          droplets.push({
            x: hit.x + x * .05, y: height + .018, z: -hit.z + z * .05,
            vx: x * speed, vz: z * speed, vy: .39 + Math.random() * (.57 + hit.spray * .008),
            life: .29 + .25 * Math.random(), age: 0, size: (.007 + .012 * Math.random()) * (1 + .78 * fan), light: .24,
          });
        }
      }
      if (frame.pass && dt > 0) plough(frame.pass, dt, time);

      const pixelRatio = getPixelRatio ? getPixelRatio() : Math.min(window.devicePixelRatio, quality === "high" ? 1.5 : 1);
      material.uniforms.viewportHeight.value = 0.5 * window.innerHeight * pixelRatio;
      for (const [i, drop] of droplets.entries()) {
        position.setXYZ(i, drop.x, drop.y, drop.z);
        particle.setXY(i, drop.size, 0.86 * (drop.veil ?? 1) * (1 - (drop.age / drop.life) ** 1.6));
        flight.setXYZ(i, drop.vx, drop.vy, drop.vz);
      }
      geometry.setDrawRange(0, droplets.length);
      position.needsUpdate = particle.needsUpdate = flight.needsUpdate = true;
    },
    // The boats place these after update, in the space left in the same draw.
    splash(x: number, z: number, since: number, force: number, push?: { x: number; z: number }) {
      if (since < 0 || since >= 1.65) return;
      const water = heightAt(x, z, surfaceTime);
      const scale = Math.sqrt(force);
      let n = geometry.drawRange.count;
      for (let i = 0; i < crown.length * force && n < capacity; i++) {
        const d = crown[i], t = since - d.delay;
        if (t < 0) continue;
        const up = d.up * scale;
        const life = d.foam ? 1.52 * scale : 2 * up / 9.8;
        if (t >= life) continue;
        const reach = d.radius * force + d.speed * scale * t / (1 + (d.foam ? 1.36 : .62) * t);
        const carry = 2.45 * t / (1 + .8 * t);
        const drift = d.mist ? t * t * .28 : 0;
        const y = d.foam ? .035 : .06 + (up - 4.9 * t) * t;
        position.setXYZ(n, x + d.x * reach + (push?.x ?? 0) * carry + wind.x * drift, water + y,
          -z + d.z * reach - (push?.z ?? 0) * carry + wind.z * drift);
        particle.setXY(n, d.size * scale * (d.mist ? 1 + t : 1), d.opacity * (1 - (t / life) ** 2));
        flight.setXYZ(n, d.speed * d.x * scale, d.foam ? 0 : up - 9.8 * t, d.speed * d.z * scale);
        n++;
      }
      geometry.setDrawRange(0, n);
    },
    dispose(): void {
      scene.remove(mesh);
      geometry.dispose();
      material.dispose();
    },
  };
}
