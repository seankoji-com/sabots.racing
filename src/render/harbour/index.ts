// Free sail is lazy-loaded. A failed chart never creates a half-navigable
// outing. The existing club scenery can finish loading independently.
import { Group, InstancedMesh, Mesh, Vector3, type BufferGeometry, type Camera, type MeshLambertMaterial } from "three";
import { readChart, type HarbourChart } from "../../harbour/chart";
import { launchVoyage, type Voyage } from "../../harbour/voyage";
import type { Point } from "../../sim/math";
import type { RaceState } from "../../sim/race";
import type { Quality } from "../frame";
import { mooredFleet, type Yachts } from "../environment/yachts";
import { fetchBinaryAsset } from "../gzip";
import type { ShoreMask, WaterView } from "../water";
import type { World } from "../world";
import { city, districts } from "./scenery";
import { landmarks } from "./structures";
import { buildMask, buildTerrain, distantWater, Ground, headlands, terrainMaterial } from "./terrain";
import { harbourTraffic } from "./traffic";

declare const __HARBOUR_ASSET_HASH__: string | undefined;

export async function prepareHarbour(world: World, water: WaterView, quality: Quality) {
  let chart: HarbourChart | undefined;
  const version = typeof __HARBOUR_ASSET_HASH__ === "string" ? "?v=" + __HARBOUR_ASSET_HASH__ : "";
  const data = await fetchBinaryAsset("environment/port-jackson.bin" + version, "Sydney Harbour", buffer => {
    chart = readChart(buffer);
    return true;
  });
  return new HarbourView(chart ?? readChart(data), world, water, quality);
}

export class HarbourView {
  readonly group = new Group();
  readonly ground: Ground;
  private readonly sea;
  private readonly traffic;
  private readonly sites;
  private fleet?: Yachts;
  get moored() { return this.fleet?.near ?? []; }
  private readonly direction = new Vector3();
  private centre?: Point;
  private active = false;
  private land?: Mesh<BufferGeometry, MeshLambertMaterial>;
  private buildings?: Group;
  private build;
  private pending?: Generator<void>;
  private wind = 0;
  private mask?: ShoreMask;
  // Record which assets were actually installed. A partial rebuild can
  // be abandoned if the sailor leaves while the club scenery is loading.
  private installed?: World["environment"]["assets"];

  constructor(readonly chart: HarbourChart, private world: World, private water: WaterView, private quality: Quality) {
    this.ground = new Ground(chart);
    this.ground.river = world.environment.assets?.data;
    this.sea = distantWater(world.lighting);
    this.traffic = harbourTraffic(quality);
    this.sites = landmarks(chart);
    this.build = districts(this.ground, world.lighting, quality, world.environment.assets);
    this.group.add(this.sea, this.traffic.group, this.sites.group, city(this.ground, world.lighting), headlands(this.ground, quality));
    this.group.name = "port-jackson";
    this.group.visible = false;
    world.scene.add(this.group);
    water.invalidateReflectCache();
  }

  launch(state: RaceState, from: number) {
    this.pending = undefined;
    const voyage = launchVoyage(state, this.chart, from);
    if (!this.fleet) {
      this.fleet = mooredFleet(voyage.berths.boats, this.quality, true, this.quality === "high" ? 1070 : 810);
      this.group.add(this.fleet.group);
      this.water.invalidateReflectCache();
    }
  }

  private *rebuild(at: Point, voyage: Voyage): Generator<void> {
    const { environment, lighting } = this.world;
    const assets = environment.assets;
    if (this.ground.river !== assets?.data) {
      this.ground.river = assets?.data;
      this.build = districts(this.ground, lighting, this.quality, assets);
    }
    const from = voyage.sea.prevailing;
    const geometry: BufferGeometry = yield* buildTerrain(this.ground, at, this.quality);
    const mask = yield* buildMask(this.chart, at, from, lighting.direction);
    const buildings = yield* this.build(at);
    // Swap the complete neighbourhood at once. Only instance buffers
    // belong to a neighbourhood. The models and atlases are shared.
    if (this.land) {
      this.land.geometry.dispose();
      this.land.geometry = geometry;
      if (!this.installed?.shade && assets?.shade) {
        this.land.material.dispose();
        this.land.material = terrainMaterial(this.quality, assets.shade);
      }
    } else {
      const material = terrainMaterial(this.quality, assets?.shade);
      this.land = new Mesh(geometry, material);
      this.land.name = "harbour-terrain";
      this.land.renderOrder = .5;
      this.group.add(this.land);
    }
    this.installed = assets;
    if (this.buildings) {
      this.group.remove(this.buildings);
      for (const mesh of this.buildings.children) if (mesh instanceof InstancedMesh) mesh.dispose();
    }
    this.group.add(buildings);
    this.buildings = buildings;
    this.centre = at;
    this.wind = from;
    this.mask = mask;
    this.water.setShore(mask);
    this.water.invalidateReflectCache();
  }

  update(voyage: Voyage | undefined, at: Point, time: number, camera: Camera) {
    if (!!voyage !== this.active) {
      this.active = !!voyage;
      this.world.setHarbour(this.active);
      this.group.visible = this.active;
      if (!voyage) {
        this.pending = undefined;
        const data = this.world.environment.assets?.data;
        this.water.setShore(data && { ...data.manifest.sections.shoreMask, data: data.shoreMask });
        this.world.environment.group.visible = true;
      } else if (this.mask) this.water.setShore(this.mask);
    }
    if (!voyage) return;
    // The club scenery has individual pieces with frustum culling turned
    // off. Cull the whole patch once its far bank is behind the camera.
    const look = camera.getWorldDirection(this.direction);
    const along = -camera.position.x * look.x - camera.position.z * look.z;
    this.world.environment.group.visible = along > -1950 && at.x * at.x + at.z * at.z < 3700 ** 2;
    const urgent = !this.centre || this.wind !== voyage.sea.prevailing ||
      Math.hypot(this.centre.x - at.x, this.centre.z - at.z) > 420;
    if (!this.pending && (urgent || this.installed !== this.world.environment.assets ||
        Math.max(Math.abs(this.centre!.x - at.x), Math.abs(this.centre!.z - at.z)) > 99)) {
      this.pending = this.rebuild({ x: Math.round(at.x / 128) * 128, z: Math.round(at.z / 128) * 128 }, voyage);
    }
    if (this.pending) {
      const stop = performance.now() + 1.65;
      do {
        if (this.pending.next().done) { this.pending = undefined; break; }
      } while (urgent || performance.now() < stop);
    }
    this.sea.position.set(at.x, -.22, -at.z);
    this.sites.update(at);
    this.fleet?.update(voyage.berths.time, voyage.berths.from, camera, this.water.heightAt);
    this.traffic.update(voyage.vessels, at, time, this.water.heightAt);
  }
}
