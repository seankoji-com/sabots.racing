import { difference, unit, wrap } from "../sim/math";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { passBeam, type Pass } from "../sim/wash";
import { OFFSET } from "./craft/pontoons";
import {
  ClampToEdgeWrapping, Color, DataTexture, DirectionalLight, KeepStencilOp, LinearFilter, RGBAFormat,
  LinearMipmapLinearFilter, Mesh, MirroredRepeatWrapping, NotEqualStencilFunc, ReplaceStencilOp, RGFormat, ShaderMaterial, UniformsLib, UniformsUtils, Vector3, Vector4, Vector2, Group, type Camera,
  type ColorRepresentation, type Object3D, type PerspectiveCamera, type Scene, type WebGLRenderer,
} from "three";
import type { Boat } from "../sim/boat";
import { GUST_RANGE, patchState, type GustField, type PatchState } from "../sim/gusts";
import { COCKPIT_STENCIL, WATER_STENCIL, type Quality } from "./frame";
import { createRippleTexture, RIPPLE_SPAN } from "./water/detail";
import { createFoamTexture } from "./water/foam";
import { FLOATS, IMPACTS, waterFragment } from "./water/fragment";
import { createBowCurls } from "./water/bow-curl";
import { createGustMap } from "./water/gust-map";
import { createLeeMap } from "./water/lee-map";
import { createHullWater } from "./water/hull-wave";
import { featherShoreMask, OPEN_WATER, type ShoreMask } from "./water/shore";
import { createChop, createWaterGrid, FOLD_GAIN, gridStep, RIVER_HORIZON, waveVertex } from "./water/surface";
import { createSlaps, type Slap } from "./water/slap";
import { createWakeMask } from "./water/wake";
import { ridgeScale, washLift } from "./water/wash";
import { createFerryWash } from "./water/ferry-wake";
import type { Voyage } from "../harbour/voyage";
import { skyLight } from "./environment/sky";
import type { Lighting } from "./environment/sun";

/** An oar or a fish breaking the surface, in sim metres. Spray is drops per second. */
export interface SurfaceImpact {
  x: number;
  z: number;
  radius: number;
  strength: number;
  spray: number;
}

export interface WaterFrame {
  voyage?: Voyage;
  waveScale?: number;
  /** Seconds since page load; continuous, not reset by restarts. */
  time: number;
  /** Seconds since the previous rendered frame. */
  dt: number;
  wind: { speed: number; from: number };
  /** Player first, then rivals. Read-only. */
  boats: readonly Boat[];
  camera: Camera;
  /** The race's gust and lull patches and the race time (tick × TICK) they are drawn at; null for a steady breeze. */
  gusts?: GustField | null;
  raceSeconds?: number;
  /** The rowing crews can be absent on the start screen and in lessons. */
  rowingTime?: number | null;
  impacts?: readonly SurfaceImpact[];
  /** Whether the sails take the breeze from the water behind them (sim castsShadows). */
  lees?: boolean;
  pass?: Pass | null;
  /** Buoys and moored boats, in sim metres and compass degrees: half their length and half their beam at the waterline. */
  floats?: readonly { x: number; z: number; heading: number; length: number; beam: number }[];
  /** Waves and impacts that threw water this frame, filled in by WaterView.update for the spray. */
  slaps?: readonly Slap[];
}

export type { ShoreMask } from "./water/shore";

export interface WaterLook {
  light?: Lighting;
  reflections?: boolean;
  /** Colour the water fades to in the distance. */
  horizon?: ColorRepresentation;
  /** Colour under the surface. */
  body?: ColorRepresentation;
}

export interface WaterView {
  update(frame: WaterFrame): void;
  /** Motion blur: half the metres the boat travels, and which way, while the shutter is open. */
  expose(travel: number, heading: number): void;
  /** Draws what the river mirrors, when it is due. Call it before each render of the scene, with the same camera. */
  reflect(renderer: WebGLRenderer, camera: PerspectiveCamera): void;
  /** Tells the water where the banks are. Without it the whole river is treated as open water. */
  setShore(mask?: ShoreMask): void;
  /** Marks the cached reflection skip-list stale after scene-graph changes (environment load or fleet rebuild). */
  invalidateReflectCache(): void;
  /** Water surface height in metres at a sim-space position and render time. */
  heightAt(x: number, z: number, time: number): number;
  /** Slope of the water a hull sits on at a sim-space position and heading: rise per metre toward the bow and starboard. */
  slopeAt(x: number, z: number, heading: number, time: number): { fore: number; side: number };
  dispose(): void;
}

function shoreTexture(data: Uint8Array, width: number, height: number) {
  const texture = new DataTexture(data, width, height, data.length === width * height * 4 ? RGBAFormat : RGFormat);
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** Degrees the breeze may shift before the waves turn with it: more than it does in a race. */
const WAVE_HOLD = 8;

export function createWater(scene: Scene, quality: Quality, look: WaterLook = {}): WaterView {
  const geometry = createWaterGrid(quality);
  let waveScale = 1;
  const chop = createChop(quality);
  // How many times its width the sampler follows a pixel along the water.
  // Even on the tablet, keep some detail across the short axis of a grazing pixel.
  const rippleReach = quality === "high" ? 4 : 2;
  const ripple = createRippleTexture(rippleReach);
  const foam = createFoamTexture();
  const wake = createWakeMask(quality);
  const ferryWash = createFerryWash(quality);
  const gusts = createGustMap();
  const lees = createLeeMap();
  const sky = skyLight(scene);
  let skyClock = look.light?.clock;
  const sun = scene.children.find((object) => object instanceof DirectionalLight);
  const sunDirection = new Vector3(-0.68, 0.62, -0.39).normalize();
  const defines: Record<string, number | string> = {
    WAVE_COUNT: chop.vectors.length,
    RIPPLE_SPAN: RIPPLE_SPAN.toFixed(3),
    RIPPLE_REACH: rippleReach.toFixed(1),
    GRID_STEP: gridStep(quality).toFixed(6),
  };
  if (sky) defines.HAS_SKY = 1;
  if (quality === "high") defines.HIGH_QUALITY = 1;
  defines.FOLD_GAIN = FOLD_GAIN[quality].toFixed(3);
  // Open water until setShore is called: far from any bank, no shelter.
  let shore = shoreTexture(new Uint8Array(OPEN_WATER), 1, 1);
  let pass: Pass | null = null;
  const uniforms = {
    ferryRect: { value: ferryWash.rect },
    ferryWashMap: { value: ferryWash.texture },
    trains: { value: chop.trains },
    exposure: { value: 0 },
    motor: { value: new Vector4(0, 0, 0, 0) },
    ...UniformsUtils.clone(UniformsLib.lights),
    ...UniformsUtils.clone(UniformsLib.fog),
    time: { value: 0 },
    gridTurn: { value: 1 },
    drift: { value: 0 },
    sunDirection: { value: sunDirection },
    waves: { value: chop.vectors },
    phases: { value: chop.phases },
    downwind: { value: chop.wind },
    windStrength: { value: 1 },
    sunLight: { value: new Color(0xfff0dc).multiplyScalar(3) },
    skyMap: { value: sky?.map ?? null },
    skySize: { value: sky?.size ?? 256 },
    dayChannels: { value: sky?.channels ?? new Vector3(0, 1, 0) },
    sparkle: { value: 1 },
    horizon: { value: new Color(look.horizon ?? RIVER_HORIZON) },
    subsurface: { value: new Color(look.body ?? 0x2f4a48) },
    shoreMap: { value: shore },
    shoreRect: { value: new Vector4(0, 0, 1, 1) },
    shoreRange: { value: 48 },
    bankReflection: { value: new Color(0x2c3b27) },
    rippleMap: { value: ripple },
    shutterOffset: { value: new Vector2() },
    foamMap: { value: foam },
    wakeMap: { value: wake.texture },
    wakeOrigin: { value: wake.origin },
    gustMap: { value: gusts.texture },
    gustRange: { value: 0 },
    leeMap: { value: lees.texture },
    leeOrigin: { value: lees.origin },
    leeing: { value: false },
    hulls: { value: [] as Vector4[] },
    hullSpan: { value: new Vector2() },
    hullRun: { value: [] as number[] },
    hullStates: { value: [] as Vector4[] },
    hullPort: { value: [] as Vector4[] },
    hullStarboard: { value: [] as Vector4[] },
    slaps: { value: [] as Vector4[] },
    slapped: { value: false },
    impacts: { value: Array.from({ length: IMPACTS }, () => new Vector4()) },
    impactCount: { value: 0 },
    floats: { value: Array.from({ length: FLOATS }, () => new Vector4()) },
    floatSizes: { value: Array.from({ length: FLOATS }, () => new Vector2()) },
    floatSpan: { value: new Vector2() },
    motorHull: { value: new Vector3(1, 1, 0) },
    motorWay: { value: 1 },
  };
  const patches: PatchState[] = [];
  let lastTime = 0;
  let waveFrom = NaN;
  const surface = (motor: boolean) => new ShaderMaterial({
    uniforms,
    defines: motor ? { ...defines, MOTOR: 1 } : defines,
    lights: quality === "high",
    // Haze follows the scene's fog, so the water recedes with the hills behind it.
    fog: scene.fog !== null,
    vertexShader: waveVertex,
    fragmentShader: waterFragment,
    // Skip pixels marked by a boat's cockpit lid so the sea never shows inside a hull.
    stencilWrite: true,
    // Test the cockpit bit, write only the river bit. The submerged
    // blade must not show through its own wooden stock or the transom.
    stencilRef: COCKPIT_STENCIL | WATER_STENCIL,
    stencilFuncMask: COCKPIT_STENCIL,
    stencilWriteMask: WATER_STENCIL,
    stencilFunc: NotEqualStencilFunc,
    stencilFail: KeepStencilOp,
    stencilZFail: KeepStencilOp,
    stencilZPass: ReplaceStencilOp,
  });
  // One shader for the quiet river and another for the few seconds a powerboat's wash is on it, which costs a good deal
  // more to work out. Both are in the scene from the start, so both are compiled before the race.
  const quiet = new Mesh(geometry, surface(false)), washed = new Mesh(geometry, surface(true));
  const sheets = [quiet, washed];
  const show = (shown: boolean) => {
    quiet.visible = shown && !pass;
    washed.visible = shown && !!pass;
  };
  // Only borrow the mirror's clipped camera pass. The displaced grid draws the result.
  // Draw the banks each frame. Holding the previous view for one frame
  // gave the reflections a two-beat shimmer as the camera rose and fell.
  const mirror = look.reflections ? new Reflector(geometry, {
    textureWidth: quality === "high" ? 768 : 320, textureHeight: quality === "high" ? 432 : 180, multisample: 0,
  }) : null;
  // By the start of their names, as the scenery is split into sections: detail too fine for this picture to hold.
  const REFLECT_SKIP = ["shore-boulders", "house-trim", "far-water", "riverside-scrub", "leaf-clumps", "waterfront-jetties"];
  let reflectDirty = true;
  const cachedSkip: Object3D[] = [];
  /** Plain stand-ins that only the mirror draws. */
  const cachedOnly: Object3D[] = [];
  const cachedRivals: { obj: Object3D; maxDistSq: number }[] = [];
  const hiddenScratch: Object3D[] = [];
  const noGroup = new Group();
  const clearColour = new Color();
  const refreshReflectCache = (renderScene: Scene) => {
    cachedSkip.length = 0;
    cachedOnly.length = 0;
    cachedRivals.length = 0;
    renderScene.traverse((obj) => {
      if (obj === quiet || obj === washed) return;
      if (obj.userData.onlyReflect) cachedOnly.push(obj);
      else if (obj.userData.noReflect || REFLECT_SKIP.some((name) => obj.name.startsWith(name))) {
        cachedSkip.push(obj);
      } else if (typeof obj.userData.rivalReflectDist === "number") {
        const d = obj.userData.rivalReflectDist as number;
        cachedRivals.push({ obj, maxDistSq: d * d });
      }
    });
    reflectDirty = false;
  };
  if (mirror) {
    mirror.rotation.x = -Math.PI / 2;
    mirror.updateMatrixWorld();
    // Smaller copies of the picture, for the blur a breeze puts on it.
    const picture = mirror.getRenderTarget().texture;
    picture.generateMipmaps = true;
    picture.minFilter = LinearMipmapLinearFilter;
    // A ripple at the edge of the screen can reflect what is just past it: near enough the same as what is just inside.
    picture.wrapS = picture.wrapT = MirroredRepeatWrapping;
    for (const { material } of sheets) material.defines.RIVER_MIRROR = 1;
    Object.assign(uniforms, { riverMap: { value: picture }, riverMatrix: (mirror.material as ShaderMaterial).uniforms.textureMatrix });
  }
  // It is drawn ahead of the picture, not from the water's onBeforeRender: a render inside a render has lights of its
  // own in three, so every lit material would look its program up again twice a frame, and the picture's own pass
  // would be broken in two.
  const reflect = (renderer: WebGLRenderer, camera: PerspectiveCamera) => {
    if (mirror) {
      if (reflectDirty) refreshReflectCache(scene);
      camera.updateMatrixWorld();
      hiddenScratch.length = 0;
      for (const obj of cachedOnly) obj.visible = true;
      for (let i = 0; i < cachedSkip.length; i++) {
        const obj = cachedSkip[i];
        if (obj.visible) {
          hiddenScratch.push(obj);
          obj.visible = false;
        }
      }
      const cx = camera.position.x, cz = camera.position.z;
      for (let i = 0; i < cachedRivals.length; i++) {
        const entry = cachedRivals[i];
        const obj = entry.obj;
        if (!obj.visible) continue;
        const dx = obj.position.x - cx, dz = obj.position.z - cz;
        if (dx * dx + dz * dz > entry.maxDistSq) {
          hiddenScratch.push(obj);
          obj.visible = false;
        }
      }
      show(false);
      (mirror as unknown as { getReflectionCamera(camera: Camera): Camera }).getReflectionCamera(camera).layers.mask = camera.layers.mask;
      // The shadows are the picture's to draw, with everything hidden from the mirror casting one.
      const shadowsDue = renderer.shadowMap.needsUpdate;
      renderer.shadowMap.needsUpdate = false;
      // The water looks the sky up for itself, sharper than this picture is. The picture is see-through there.
      const { background } = scene;
      const clearAlpha = renderer.getClearAlpha();
      if (sky) {
        scene.background = null;
        renderer.getClearColor(clearColour);
        renderer.setClearColor(0x000000, 0);
      }
      try {
        mirror.onBeforeRender(renderer, scene, camera, mirror.geometry, mirror.material as ShaderMaterial, noGroup);
      } finally {
        renderer.shadowMap.needsUpdate = shadowsDue;
        scene.background = background;
        if (sky) renderer.setClearColor(clearColour, clearAlpha);
        show(true);
        for (const obj of cachedOnly) obj.visible = false;
        for (let i = 0; i < hiddenScratch.length; i++) hiddenScratch[i].visible = true;
        hiddenScratch.length = 0;
      }
    }
  };
  // Keep the hull and its slope on the same ridges as the displaced mesh.
  // The grid uses scene z, which points south.
  const washHeight = (x: number, z: number) => {
    if (!pass) return 0;
    const radius = Math.max(Math.abs(x - chop.centre.x), Math.abs(z + chop.centre.z));
    if (ferryWash.rect.z) return ridgeScale(radius) * ferryWash.sample(x, z);
    return washLift(uniforms.motor.value, x, -z, radius);
  };
  const heightAt = (x: number, z: number, time: number) => chop.heightAt(x, z, time) + washHeight(x, z);
  const slaps = createSlaps(heightAt);
  uniforms.slaps.value = slaps.patches;
  const hulls = createHullWater(heightAt, quality === "high");
  uniforms.hulls.value = hulls.places;
  uniforms.hullSpan.value = hulls.span;
  uniforms.hullRun.value = hulls.runs;
  uniforms.hullStates.value = hulls.states;
  uniforms.hullPort.value = hulls.port;
  uniforms.hullStarboard.value = hulls.starboard;
  const curls = quality === "high"
    ? createBowCurls(scene, hulls, heightAt, { foam, sunDirection, sunLight: uniforms.sunLight.value, body: uniforms.subsurface.value }) : null;
  for (const mesh of sheets) {
    // Draw after opaque scenery, sculls and crews. A water stencil written
    // before a foreground arm would show a submerged blade through it.
    mesh.renderOrder = 1;
    mesh.receiveShadow = quality === "high";
    mesh.frustumCulled = false; // The vertex shader positions the grid around the camera.
    mesh.onBeforeRender = (_renderer, _scene, camera) => {
      uniforms.gridTurn.value = geometry.select(camera, waveScale);
    };
    scene.add(mesh);
  }
  show(true);
  return {
    expose(travel, heading) {
      const way = unit(heading);
      uniforms.shutterOffset.value.set(travel * way.x, -travel * way.z);
    },
    update(frame) {
      const { time, camera, wind } = frame;
      uniforms.time.value = time;
      pass = frame.pass ?? null;
      ferryWash.update(pass ? frame.voyage?.vessels : undefined, frame.boats[0], time);
      if (pass) {
        const f = unit(pass.heading);
        uniforms.motor.value.set(pass.x - f.x * pass.stern, -pass.z + f.z * pass.stern, f.x, -f.z);
        uniforms.motorHull.value.set(2 * pass.stern, passBeam(pass), pass.kind === "RiverCat" && pass.service !== "F1" ? OFFSET : 0);
        uniforms.motorWay.value = pass.service ? Math.min(1, pass.speed / 5) : 1;
      } else uniforms.motor.value.set(0, 0, 0, 0);
      show(true);
      uniforms.windStrength.value = Math.min(1.15, Math.max(0, wind.speed / 9));
      const passed = time - lastTime;
      if (passed > 0 && passed < 1) uniforms.drift.value += passed * uniforms.windStrength.value;
      lastTime = time;
      uniforms.sparkle.value = sky?.still ? .28 : 1;
      if (look.light && skyClock !== look.light.clock) {
        skyClock = look.light.clock;
        uniforms.subsurface.value.setHex(look.light.waterBody);
        uniforms.horizon.value.setHex(look.light.waterHorizon);
      }
      if (sun) {
        sunDirection.copy(sun.position).sub(sun.target.position).normalize();
        uniforms.sunLight.value.copy(sun.color).multiplyScalar(sun.intensity);
      }
      // The waves keep their heading while the breeze shifts a few degrees about it. Turned with every shift, all the
      // water would swing round the middle of the river, faster than a boat sails out at the far marks.
      const sea = frame.voyage?.sea;
      const shift = difference(wind.from, waveFrom);
      if (sea) waveFrom = sea.prevailing;
      else if (!(Math.abs(shift) <= WAVE_HOLD)) waveFrom = Number.isNaN(shift) ? wind.from : wrap(wind.from - Math.sign(shift) * WAVE_HOLD);
      waveScale = (frame.waveScale ?? 1) * (sea?.chop ?? 1);
      chop.setWind(waveFrom, wind.speed, waveScale);
      chop.setSea(sea, time);
      uniforms.exposure.value = sea ? Math.min(1, sea.swell + .48 * sea.fetch / 2400) : 0;
      chop.centre.copy(camera.position);
      wake.update(frame.boats, camera.position.x, camera.position.z, time, frame.rowingTime);
      // The water shows the breeze the boats feel: the patches come from the sim's own numbers.
      uniforms.gustRange.value = frame.gusts ? GUST_RANGE : 0;
      if (frame.gusts) gusts.update(patchState(frame.gusts, frame.raceSeconds ?? 0, patches));
      frame.slaps = slaps.update(frame.boats, camera.position.x, camera.position.z, time, frame.dt, frame.raceSeconds);
      uniforms.slapped.value = slaps.patches.some(patch => patch.z > 0);
      uniforms.impactCount.value = Math.min(IMPACTS, frame.impacts?.length ?? 0);
      for (let i = 0; i < uniforms.impactCount.value; i++) {
        const { x, z, radius, strength } = frame.impacts![i];
        uniforms.impacts.value[i].set(x, -z, radius, strength);
      }
      hulls.update(frame.boats, camera, time);
      curls?.update(time, pass, camera.position);
      uniforms.leeing.value = !!frame.lees && lees.update(frame.boats, wind.from, camera.position.x, camera.position.z);
      // The nearest few, which are all that are close enough to see where they meet the water.
      const away = (float: { x: number; z: number }) => Math.hypot(float.x - camera.position.x, -float.z - camera.position.z);
      const near = (frame.floats ?? []).filter(float => away(float) < 100).sort((a, b) => away(a) - away(b));
      const span = uniforms.floatSpan.value.set(Infinity, 0);
      for (let i = 0; i < FLOATS; i++) {
        const float = near[i];
        uniforms.floatSizes.value[i].set(float?.length ?? 0, float?.beam ?? 0);
        if (!float) continue;
        const reach = float.length + 1.6, off = Math.hypot(away(float), camera.position.y);
        span.set(Math.min(span.x, off - reach), Math.max(span.y, off + reach));
        const ahead = unit(float.heading);
        uniforms.floats.value[i].set(float.x, -float.z, ahead.x, -ahead.z);
      }
      if (!near.length) span.set(0, 0);
    },
    reflect,
    heightAt,
    slopeAt(x, z, heading, time) {
      const slope = chop.slopeAt(x, z, heading, time);
      if (pass) {
        const { x: fx, z: fz } = unit(heading);
        const wash = (fore: number, side: number) =>
          washHeight(x + fx * fore + fz * side, z + fz * fore - fx * side);
        slope.fore += (wash(0.9, 0) - wash(-0.9, 0)) / 1.8;
        slope.side += wash(0, 0.5) - wash(0, -0.5);
      }
      return slope;
    },
    setShore(mask = { data: new Uint8Array(OPEN_WATER), width: 1, height: 1,
      west: 0, south: 0, cell: 1, distanceRange: 48 }) {
      // Reuse the GPU storage and upload buffer when just the sunlight
      // or the neighbourhood changes. Blend the rim to open water.
      const image = shore.image;
      if (image.width === mask.width && image.height === mask.height && image.data?.length === mask.data.length) {
        featherShoreMask(mask, undefined, image.data as Uint8Array<ArrayBuffer>);
        shore.needsUpdate = true;
      } else {
        shore.dispose();
        shore = shoreTexture(featherShoreMask(mask), mask.width, mask.height);
        uniforms.shoreMap.value = shore;
      }
      uniforms.shoreRect.value.set(mask.west, mask.south, 1 / (mask.width * mask.cell), 1 / (mask.height * mask.cell));
      uniforms.shoreRange.value = mask.distanceRange;
    },
    invalidateReflectCache() {
      reflectDirty = true;
    },
    dispose() {
      scene.remove(...sheets);
      mirror?.dispose();
      geometry.dispose();
      for (const { material } of sheets) material.dispose();
      ripple.dispose();
      foam.dispose();
      gusts.texture.dispose();
      lees.texture.dispose();
      curls?.dispose();
      shore.dispose();
      wake.texture.dispose();
      ferryWash.texture.dispose();
    },
  };
}
