// The Lane Cove River around the course, in 3D: both banks and their hills, the waterline,
// trees, houses, jetties, the club and wharf, and the moored yachts. Built once from the baked
// assets in public/environment/ (see tools/environment/ and docs/CREDITS-environment.md).
//
// The sun's moving shadow map only spans the boats. The banks have one of their own.
import { DoubleSide, Group, Mesh, MeshLambertMaterial, TextureLoader, type Camera, type Vector3, type Scene, type Texture, type WebGLRenderer } from "three";
import { shadeBanks } from "./bank-shadow";
import { windToward, type Quality } from "../frame";
import { MeshBuilder, sceneryLight, sceneryMaterial } from "./build";
import { addClub } from "./club";
import { loadEnvironment, type EnvironmentData } from "./data";
import { createHouses } from "./houses";
import { addJetties, addMirroredJetties } from "./jetties";
import { createShore } from "./shore";
import { harbourSkyline } from "./skyline";
import type { Lighting } from "./sun";
import { surfaceMaterial, type GroundShade } from "./surface";
import { createTerrain } from "./terrain";
import { createTrees, waterside } from "./trees";
import { createFoamTexture } from "../water/foam";
import { drawnGround } from "./drawn-ground";
import { createPilingRings } from "./piling-rings";
import { createTufts } from "./tufts";
import { createYachts, type MooredHull, type Yachts } from "./yachts";

export interface Environment {
  /** Holds every piece of scenery; empty until the data has loaded. */
  group: Group;
  /** Resolves with the baked data once the scenery is in the scene. */
  ready: Promise<EnvironmentData>;
  /** Share the decoded atlases, river-bank shadows and the breeze in the leaves with the wider harbour. */
  assets?: { data: EnvironmentData; trees: Group; canopy?: Texture; spires?: Texture; facades?: Texture; shade?: GroundShade; treeWind: Vector3 };
  setHarbour(active: boolean): void;
  /** Sway in the tree crowns and yachts swinging on their moorings. */
  update(time: number, windFrom: number, camera?: Camera): void;
  /** The moored boats near the camera, as last updated. */
  moored(): readonly MooredHull[];
  parties(): Yachts['parties'] | undefined;
  /** Counts for the performance report; empty until loaded. */
  stats: Record<string, number>;
}

export function buildEnvironment(data: EnvironmentData, quality: Quality, lighting: Lighting) {
  const group = new Group();
  sceneryLight.fill.value.set(lighting.skyColour).multiplyScalar(lighting.sceneryFill);
  sceneryLight.gain.value = lighting.sceneryGain;
  const trees = createTrees(data, quality);
  const houses = createHouses(data, quality, lighting);
  const yachts = createYachts(data, quality);
  // Jetties, the clubhouse and the wharf share one mesh: small parts, one draw call.
  const builder = new MeshBuilder();
  addJetties(builder, data, quality);
  addClub(builder, data, quality === "high");
  const waterfront = new Mesh(builder.build(), sceneryMaterial({ doubleSided: true }));
  waterfront.name = "waterfront";
  waterfront.frustumCulled = false;
  waterfront.matrixAutoUpdate = false;
  group.add(createTerrain(data, quality, lighting), createShore(data, quality), trees, houses, waterfront, yachts.group);
  const stats = { trees: trees.userData.trees as number, houses: houses.userData.houses as number, yachts: data.manifest.yachts.length };
  return { group, yachts, stats };
}

const yieldMain = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

// These textures are optional. A stalled request must not hold up the race.
function studyTexture(name: string) {
  return new Promise<Texture | undefined>(resolve => {
    let expired = false;
    const timer = setTimeout(() => { expired = true; resolve(undefined); }, 8000);
    new TextureLoader().load(`environment/river-${name}.webp`, texture => {
      clearTimeout(timer);
      if (expired) texture.dispose();
      else resolve(texture);
    }, undefined, () => { clearTimeout(timer); resolve(undefined); });
  });
}

/** Metres either way from the middle of the course within which plants are stood on the drawn ground. */
const PLANTED = 420;

/**
 * Builds scenery in time-sliced chunks across macrotasks so constructing 16k instanced trees,
 * 2.7k houses and terrain never freezes the start screen with one 160 ms long task.
 */
async function buildEnvironmentSliced(data: EnvironmentData, quality: Quality, lighting: Lighting, riverStudy: boolean, renderer: WebGLRenderer) {
  const group = new Group();
  sceneryLight.fill.value.set(lighting.skyColour).multiplyScalar(lighting.sceneryFill);
  sceneryLight.gain.value = lighting.sceneryGain;
  // Start decoding while the terrain is built. Keep modelled trees on a failed download.
  const textures = riverStudy ? Promise.all(["canopy", "spires", "frontages"].map(studyTexture)) : [];
  const terrain = createTerrain(data, quality, lighting, riverStudy);
  await yieldMain();
  const shore = createShore(data, quality, riverStudy, terrain.userData.shade);
  await yieldMain();
  const [canopy, spires, facades] = await textures;
  // On high quality what grows near the river stands on the ground as drawn; further off the difference is not seen.
  const seen = riverStudy && quality === "high" ? drawnGround([terrain, shore], PLANTED) : null;
  const ground = seen ? (x: number, z: number) => seen(x, z) ?? data.ground(x, z) : data.ground;
  await yieldMain();
  const trees = createTrees(data, quality, riverStudy, canopy, spires, ground);
  await yieldMain();
  const houses = createHouses(data, quality, lighting, riverStudy, facades, ground);
  await yieldMain();
  const yachts = createYachts(data, quality, riverStudy);
  const waterfrontMat = riverStudy && quality === "high"
    ? surfaceMaterial(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }), "timber")
    : sceneryMaterial({ doubleSided: true });
  const clubBuilder = new MeshBuilder();
  addClub(clubBuilder, data, quality === "high");
  const clubGeom = clubBuilder.build();
  clubGeom.computeBoundingSphere();
  const clubMesh = new Mesh(clubGeom, waterfrontMat);
  clubMesh.name = "waterfront-club";
  clubMesh.matrixAutoUpdate = false;
  const waterfront = new Group();
  waterfront.name = "waterfront";
  const jettyBuilder = new MeshBuilder();
  addJetties(jettyBuilder, data, quality, riverStudy, ground);
  if (jettyBuilder.triangles) {
    const geom = jettyBuilder.build();
    geom.computeBoundingSphere();
    const mesh = new Mesh(geom, waterfrontMat);
    mesh.name = "waterfront-jetties";
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    waterfront.add(mesh);
    if (riverStudy && quality === "high") {
      const plain = new MeshBuilder();
      addMirroredJetties(plain, data);
      const mirrored = new Mesh(plain.build(), sceneryMaterial({ doubleSided: true }));
      mirrored.name = "jetties-mirrored";
      mirrored.userData.onlyReflect = true;
      mirrored.visible = false;
      mirrored.matrixAutoUpdate = false;
      waterfront.add(mirrored);
    }
  }
  const tufts = riverStudy && quality === "high" ? createTufts(data, lighting, waterside(data), ground, terrain.userData.shade) : null;
  const shadows = tufts && shadeBanks(renderer, lighting.direction, [trees, houses, clubMesh, waterfront, tufts], [terrain, shore]);
  group.add(terrain, shore, trees, houses, clubMesh, waterfront, yachts.group);
  if (riverStudy) group.add(harbourSkyline(lighting));
  if (tufts) group.add(tufts);
  const rings = riverStudy && quality === "high"
    ? createPilingRings([...clubBuilder.piles, ...jettyBuilder.piles], createFoamTexture(), lighting) : null;
  if (rings) group.add(rings.mesh);
  const stats = { trees: trees.userData.trees as number, houses: houses.userData.houses as number, yachts: data.manifest.yachts.length };
  return { group, yachts, shadows, rings, treeWind: trees.wind, stats,
    assets: { data, trees, canopy, spires, facades, shade: terrain.userData.shade, treeWind: trees.wind } };
}

export function createEnvironment(scene: Scene, renderer: WebGLRenderer, quality: Quality, lighting: Lighting, riverStudy = false): Environment {
  const group = new Group();
  group.name = "environment";
  scene.add(group);
  let yachts: Yachts | null = null;
  let treeWind: Vector3 | undefined;
  let rings: ReturnType<typeof createPilingRings> | null = null;
  let harbour = false;
  let shadows: (() => void) | null = null;
  const environment: Environment = {
    group,
    stats: {},
    setHarbour(active) {
      harbour = active;
      for (const name of ["terrain", "harbour-skyline", "yachts"]) {
        const old = group.getObjectByName(name);
        if (old) old.visible = !active;
      }
    },
    ready: loadEnvironment().then(async (data) => {
      const built = await buildEnvironmentSliced(data, quality, lighting, riverStudy, renderer);
      group.add(built.group);
      environment.assets = built.assets;
      environment.setHarbour(harbour);
      yachts = built.yachts;
      shadows = built.shadows;
      rings = built.rings;
      treeWind = built.treeWind;
      Object.assign(environment.stats, built.stats);
      return data;
    }),
    update(time, windFrom, camera) {
      if (treeWind) {
        windToward(windFrom, treeWind);
        treeWind.y = time;
      }
      if (shadows && group.visible && !group.position.lengthSq() &&
          (!harbour || (camera && camera.position.lengthSq() < 680 ** 2))) shadows();
      if (!harbour) yachts?.update(time, windFrom, camera);
      rings?.update(time);
    },
    moored: () => yachts?.near ?? [],
    parties: () => yachts?.parties,
  };
  return environment;
}
