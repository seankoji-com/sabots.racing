// Sky, light, the Lane Cove River scenery and the course marks.
// The far bank used to be a photo wrapped on a cylinder; it is now modelled in 3D from open
// map and elevation data (see ./environment and docs/CREDITS-environment.md).
import {
  ACESFilmicToneMapping, Color, CubeCamera, DirectionalLight, FogExp2, Group, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshBasicMaterial,
  UnsignedByteType, Vector3, HemisphereLight, PMREMGenerator, Scene, SRGBColorSpace, WebGLCubeRenderTarget, WebGLRenderer,
} from "three";
import { Sky } from "three/examples/jsm/objects/Sky.js";
import { coursePoint, markPoint, RACE_MARKS, RIVER_COURSE, startLine } from "../sim/boat";
import { MeshBuilder, sceneryLight } from "./environment/build";
import { createEnvironment, type Environment } from "./environment";
import { riverSky, type SkyLight } from "./environment/sky";
import { advanceLight, lightingFor, type Lighting, type TimeOfDay } from "./environment/sun";
import { toWorld, type Quality } from "./frame";
import { FINISH_FLAG, startBuoy, turningMark } from "./marks";
import { useHaze } from "./haze";
import { lightFor } from "./picture";

export interface World {
  scene: Scene;
  sun: DirectionalLight;
  /** Sun position and colours for the chosen time of day. */
  lighting: Lighting;
  /** The river banks, trees, houses, club and moorings; loads shortly after start-up. */
  environment: Environment;
  setHarbour(active: boolean): void;
  setDaylight(seconds: number, still: boolean): void;
  /** Keeps the sun's shadow camera centred on the player. */
  follow(x: number, z: number, time: number): void;
  /**
   * The shadows are drawn every few frames. Call `keepShadow` after a frame that drew them, and `carryShadow` before
   * one that does not: the shadow goes along with the player's boat, rather than wait on the water and catch up.
   */
  keepShadow(): void;
  carryShadow(): void;
  markBobs: { mesh: Group; phase: number }[];
}

export function configureRenderer(renderer: WebGLRenderer, quality: Quality, pixelRatio?: number) {
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.55;
  renderer.shadowMap.enabled = quality === "high";
  renderer.setPixelRatio(pixelRatio ?? Math.min(window.devicePixelRatio, quality === "high" ? 1.5 : 1));
}

export function createWorld(renderer: WebGLRenderer, quality: Quality, time: TimeOfDay = "afternoon", riverStudy = false, developed = false): World {
  const lighting = lightingFor(time);
  advanceLight(lighting, 0, riverStudy);
  renderer.toneMappingExposure = lighting.exposure;
  const scene = new Scene();
  scene.background = new Color(lighting.haze);
  // Aerial perspective: the far bank stays crisp, the hills behind it step back into haze.
  scene.fog = new FogExp2(lighting.haze, lighting.hazeDensity);
  // The haze is chosen as it looks on the screen. Drawn in open-ended light, it has to be as bright as looks that way.
  if (developed) lightFor(scene.fog.color, lighting.exposure, scene.fog.color);

  const sky = new Sky();
  sky.scale.setScalar(4000);
  const sunDirection = lighting.direction;
  const uniforms = sky.material.uniforms;
  uniforms.turbidity.value = lighting.turbidity;
  uniforms.rayleigh.value = lighting.rayleigh;
  uniforms.mieCoefficient.value = lighting.mie;
  uniforms.mieDirectionalG.value = 0.82;
  uniforms.sunPosition.value.copy(sunDirection);
  uniforms.cloudCoverage.value = time === "afternoon" ? 0.58 : 0.54;
  uniforms.cloudScale.value = .00055;
  uniforms.cloudDensity.value = 0.91;
  uniforms.cloudSpeed.value = 0.000001;
  const fillClouds = riverStudy ? riverSky(sky, time) : null;
  if (!riverStudy && time === "afternoon") {
    // Deep blue overhead with a softer band of marine haze above the far bank.
    sky.material.fragmentShader = sky.material.fragmentShader.replace("#include <colorspace_fragment>", `
      #include <colorspace_fragment>
      float blue = smoothstep(0.0, 0.40, direction.y);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.31, 0.51, 0.78),
        blue * (1.0 - 0.84 * smoothstep(0.78, 0.98, gl_FragColor.r)));
    `);
  }

  // Environment lighting from the sky so water and sail pick up real reflections.
  const envScene = new Scene();
  envScene.add(sky.clone());
  function lightScene() {
    const pmrem = new PMREMGenerator(renderer);
    if (riverStudy) uniforms.indirect.value = true;
    scene.environment = pmrem.fromScene(envScene, 0).texture;
    if (riverStudy) uniforms.indirect.value = false;
    pmrem.dispose();
  }
  lightScene();
  let reflected: SkyLight | undefined;
  if (riverStudy) {
    // Keep the cloud projection, not a photograph of a fixed sun. The
    // river needs only the blurred levels. The visible sky samples the
    // original high-resolution cloud atlas after the solids hide it.
    const size = quality === "high" ? 256 : 128;
    const skyTarget = new WebGLCubeRenderTarget(size, {
      type: UnsignedByteType, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter,
      generateMipmaps: true, depthBuffer: false, stencilBuffer: false,
    });
    const cubeCam = new CubeCamera(1, 10000, skyTarget);
    const paintClouds = () => {
      if (renderer.getContext().isContextLost()) return;
      uniforms.cloudMask.value = true;
      try { cubeCam.update(renderer, envScene); }
      finally { uniforms.cloudMask.value = false; }
    };
    paintClouds();
    fillClouds?.(paintClouds);
    renderer.domElement.addEventListener("webglcontextrestored", () => { lightScene(); paintClouds(); });
    scene.background = null;
    sky.userData.noReflect = true;
    sky.renderOrder = 100;
    reflected = { map: skyTarget.texture, size, channels: uniforms.channels.value, sun: sunDirection, still: false };
    scene.userData.skyLight = reflected;
    if (developed) useHaze();
  } else renderer.domElement.addEventListener("webglcontextrestored", lightScene);
  scene.add(sky);
  const backdrop = northSydney();
  const fog = scene.fog as FogExp2;
  let harbour = false;
  scene.add(backdrop);

  const fill = new HemisphereLight(lighting.skyColour, lighting.groundColour, lighting.hemisphere);
  scene.add(fill);
  const sun = new DirectionalLight(lighting.sunColour, lighting.sunIntensity);
  sun.position.copy(sunDirection).multiplyScalar(80);
  sun.castShadow = quality === "high";
  // The 20 m square around the player covers the nearest rivals too.
  const shadowSize = quality === "high" ? 1536 : 1024;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  if (riverStudy && renderer.shadowMap.enabled) {
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
  }
  const range = 10;
  Object.assign(sun.shadow.camera, { left: -range, right: range, top: range, bottom: -range, near: 1, far: 200 });
  // Small, with the offset taken along the surface instead, so shade starts where a boot or a hip touches.
  sun.shadow.bias = -0.000085;
  sun.shadow.normalBias = 0.016;
  sun.shadow.radius = 1.45;
  scene.add(sun, sun.target);

  const ground = new Color(), sunset = new Color(0x886e64);
  const applyHaze = () => { fog.density = lighting.hazeDensity * (riverStudy && developed ? .82 : 1) * (harbour ? .79 : 1); };
  let previous = -1;
  function setDaylight(seconds: number, still: boolean) {
    if (reflected) {
      reflected.still = still;
      uniforms.sunburst.value = !still && !developed;
    }
    if (seconds === previous) return;
    previous = seconds;
    const blend = advanceLight(lighting, seconds, riverStudy), west = Math.max(0, blend);
    uniforms.sunPosition.value.copy(sunDirection);
    sun.color.setHex(lighting.sunColour);
    sun.intensity = lighting.sunIntensity;
    fill.color.setHex(lighting.skyColour);
    fill.intensity = lighting.hemisphere * (riverStudy ? 1.87 - .52 * west : 1);
    if (reflected) {
      reflected.channels.set(Math.max(0, -blend), 1 - Math.abs(blend), west);
      fill.groundColor.copy(ground.setHex(0x79969d).lerp(sunset, west));
      scene.environmentIntensity = 2.4 - .75 * west;
    } else fill.groundColor.setHex(lighting.groundColour);
    renderer.toneMappingExposure = lighting.exposure;
    if (riverStudy && developed) {
      // Linear radiance a few degrees above the horizon (sky.ts).
      fog.color.setRGB(.63 + .03 * west, .86 - .43 * west, 1.2 - .79 * west);
    } else {
      fog.color.setHex(lighting.haze);
      if (developed) lightFor(fog.color, lighting.exposure, fog.color);
    }
    applyHaze();
    sceneryLight.fill.value.setHex(lighting.skyColour).multiplyScalar(lighting.sceneryFill);
    sceneryLight.gain.value = lighting.sceneryGain;
  }
  setDaylight(0, false);
  const environment = createEnvironment(scene, renderer, quality, lighting, riverStudy);
  const markBobs = addMarks(scene, quality, riverStudy);
  const shadowAt = new Vector3(), shadowKept = new Matrix4(), carried = new Matrix4();
  let shadowDrawn = false;
  // The kept shadow went with the GPU's memory. The sky repaints itself above.
  renderer.domElement.addEventListener("webglcontextrestored", () => {
    shadowDrawn = false;
    renderer.shadowMap.needsUpdate = true;
  });

  return {
    scene,
    sun,
    lighting,
    environment,
    setDaylight,
    setHarbour(active) {
      backdrop.visible = !active;
      harbour = active;
      applyHaze();
      environment.setHarbour(active);
    },
    markBobs,
    follow(x, z, time) {
      uniforms.time.value = time;
      const centre = toWorld(x, z);
      if (sky.parent === scene) sky.position.copy(centre);
      sun.target.position.copy(centre);
      sun.position.copy(sunDirection).multiplyScalar(80).add(centre);
    },
    keepShadow() {
      shadowKept.copy(sun.shadow.matrix);
      shadowAt.copy(sun.target.position);
      shadowDrawn = true;
    },
    carryShadow() {
      if (!shadowDrawn) return;
      const { x, z } = sun.target.position;
      sun.shadow.matrix.multiplyMatrices(shadowKept, carried.makeTranslation(shadowAt.x - x, 0, shadowAt.z - z));
    },
  };
}

// A compressed, hazy silhouette beyond the eastern ridge. One draw for the whole cluster.
export function northSydney() {
  const blocks = new MeshBuilder();
  const heights = [72, 91, 83, 122, 104, 151, 146, 99, 85, 134, 118, 78, 69, 94];
  heights.forEach((height, i) => {
    const bearing = (68 + i * 1.04) * Math.PI / 180;
    const distance = 1710 + (i * 71) % 170;
    const x = Math.sin(bearing) * distance, z = -Math.cos(bearing) * distance;
    const width = 24 + i * 11 % 16;
    const box = (y: number, w: number, h: number, colour: number) =>
      blocks.box(new Vector3(x, y, z), new Vector3(w, h, w * .78), .33, colour);
    box(height / 2, width, height, [0x526073, 0x727b88, 0x415369][i % 3]);
    // The ridge hides the lower floors. Keep a band on shorter towers too.
    const firstBand = Math.min(54, height * .8);
    for (let y = firstBand; y < height; y += 8) box(y, width + .6, 1.6, 0xa2aab1);
    box(height + 3, width * .56, 6, 0x677480);
    if (i === 5 || i === 9) box(height + 10, 1.3, 18, 0x627183);
  });
  return new Mesh(blocks.build(), new MeshBasicMaterial({ vertexColors: true }));
}

function addMarks(scene: Scene, quality: Quality, study: boolean) {
  const bobs: { mesh: Group; phase: number }[] = [];
  const place = (mesh: Group, x: number, z: number, phase: number) => {
    toWorld(x, z, 0, mesh.position);
    scene.add(mesh);
    bobs.push({ mesh, phase });
  };
  const pin = coursePoint(startLine.along, -startLine.halfWidth);
  const boat = coursePoint(startLine.along, startLine.halfWidth);
  const segments = quality === "high" ? 32 : 16;
  place(startBuoy(segments, undefined, study), pin.x, pin.z, 0);
  place(startBuoy(segments, undefined, study), boat.x, boat.z, 1.7);
  // Orange turning marks: enough buoys for the largest course (Full river's 6 marks); main.ts hides unused ones.
  const markCount = Math.max(RACE_MARKS.length, RIVER_COURSE.marks.length);
  for (let i = 0; i < markCount; i++) {
    const mark = markPoint(RACE_MARKS[i] ?? RIVER_COURSE.marks[i]);
    place(turningMark(segments, i + 1, study), mark.x, mark.z, 3.1 + 2.3 * i);
  }
  // The far end of a course's own finish line (finishPin), last: main.ts places and shows it for the course.
  place(startBuoy(segments, FINISH_FLAG, study), boat.x, boat.z, 5.3);
  return bobs;
}
