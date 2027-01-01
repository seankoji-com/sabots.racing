// Free sail is lazy-loaded. A failed chart never creates a half-navigable
// outing. The existing club scenery can finish loading independently.
//
// Everything here is placed in harbour metres. Free sail is sailed in them too. A race off a club other than Lane Cove
// is sailed in metres from that club's own start, so there the whole harbour is moved to meet it (`place`).
import { Box3, Frustum, Group, InstancedMesh, Matrix4, Mesh, Sphere, Vector3, type Camera, type MeshLambertMaterial, type Object3D } from "three";
import { Berths } from "../../harbour/berths";
import type { HarbourChart } from "../../harbour/chart";
import { HOME, onCourse, onHarbour, type Club, type ClubId } from "../../harbour/clubs";
import { loadChart } from "../../harbour/load";
import { launchVoyage, type Voyage } from "../../harbour/voyage";
import { lapCourse, atClub, lineCentre, markPoint, RIVER_COURSE, SPRINT, steadyWind } from "../../sim/boat";
import { clamp, type Point } from "../../sim/math";
import type { RaceState } from "../../sim/race";
import type { Quality } from "../frame";
import { skyLight } from "../environment/sky";
import { buildHouses } from "../environment/houses";
import { groundOrigin } from "../environment/surface";
import { GroundShadows } from "./ground-shade";
import { mooredFleet, type Yachts } from "../environment/yachts";
import type { ShoreMask, WaterView } from "../water";
import type { World } from "../world";
import { clubhouses } from "./clubhouses";
import { cullDistrict } from "./batch";
import { city, districts } from "./scenery";
import { landmarks } from "./structures";
import { buildMask, buildTerrain, distantWater, Ground, type HarbourTerrain, headlands, riverBank, terrainMaterial } from "./terrain";
import { harbourTraffic } from "./traffic";
import { builtSite, campground } from "./precincts";
import { waterfront } from "./waterfront";
import { flight } from "./flight";
import { clubSailing } from "./sailing";

export async function prepareHarbour(world: World, water: WaterView, quality: Quality) {
  return new HarbourView(await loadChart(), world, water, quality);
}

/** The most room kept between the boats moored off a club and anywhere its races go, metres. */
const RACE_ROOM = 34;

/** The boats moored near a club's course, measured from its start, with every leg of every course left clear. */
export function mooredOff(club: Club, berths: Berths) {
  const legs: [Point, Point][] = [];
  for (const course of [lapCourse(1), SPRINT, RIVER_COURSE]) {
    const marks = atClub(course, club).marks.map(markPoint), line = lineCentre();
    [line, ...marks, marks[0]].forEach((to, i, all) => { if (i) legs.push([all[i - 1], to]); });
    legs.push([marks[0], line], [marks[marks.length - 1], line]);
  }
  return berths.boats.map(boat => ({ ...boat, ...onCourse(club, boat) })).filter(({ x, z }) =>
    Math.hypot(x, z) < 1100 && legs.every(([a, b]) => {
      const dx = b.x - a.x, dz = b.z - a.z;
      const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz), 0, 1);
      return Math.hypot(x - a.x - t * dx, z - a.z - t * dz) > RACE_ROOM;
    }));
}

/** The river's outer trees are also visible when you sail beyond Greenwich.
 * Follow the blended bank there, then restore the original river on returning
 * to a Lane Cove race. Keep the same root depth below each surface. */
export function* treeFootings(trees: Group, ground: Ground, houses?: Object3D) {
  const river = ground.river!;
  type Root = { index: number; original: number; adjusted: number };
  const changed: { matrix: InstancedMesh["instanceMatrix"]; heights: Root[] }[] = [];
  for (const part of [...trees.children, ...houses?.children ?? []]) {
    if (!(part instanceof InstancedMesh)) continue;
    const matrix = part.instanceMatrix;
    const heights = [];
    for (let i = 0; i < part.count; i++) {
      if (i % 384 === 0) yield;
      const k = 16 * i, x = matrix.array[k + 12], z = -matrix.array[k + 14];
      if (x * x + z * z < 880 ** 2) continue;
      const original = matrix.array[k + 13];
      // The river atlas has generic roofs on Cockatoo and trees growing
      // through the tents. Stow them only while their replacements show.
      const house = part.parent === houses;
      if (house ? builtSite(x, z) : campground(x, z)) {
        heights.push({ index: k + 13, original, adjusted: -100 });
        continue;
      }
      if (house) continue;
      const delta = ground.height(x, z) - river.ground(x, z);
      if (Math.abs(delta) > .08) heights.push({ index: k + 13, original, adjusted: original + delta - .25 });
    }
    if (heights.length) changed.push({ matrix, heights });
  }
  return (active: boolean) => {
    for (const { matrix, heights } of changed) {
      for (const { index, original, adjusted } of heights) matrix.array[index] = active ? adjusted : original;
      matrix.needsUpdate = true;
    }
  };
}

// The race course always sees its own banks, so several fine meshes there
// normally bypass culling. Keep their silhouettes but retire the fittings
// once even the closest part of a patch is below a pixel at sailing height.
function riverDetail(group: Group) {
  const bank = riverBank(group);
  const limits = new Map([
    ["ground-cover", 740], ["house-trim", 1040], ["waterfront", 1750],
    ["shore-boulders", 1580], ["shore", 1990], ["waterfront-club", 1600],
    ["leaf-clumps-broad", 720], ["leaf-clumps-oak", 720],
  ]);
  const parts: { part: Object3D; range: number }[] = [];
  for (const [name, limit] of limits) {
    const part = group.getObjectByName(name);
    if (part?.visible) parts.push({ part, range: limit * limit });
  }
  return (distance2: number, frustum?: Frustum) => {
    bank?.(frustum);
    for (const { part, range } of parts) part.visible = distance2 < range;
  };
}

export class HarbourView {
  readonly group = new Group();
  readonly ground: Ground;
  private readonly sea;
  private readonly traffic;
  private readonly sites;
  private readonly places;
  private readonly seaplane = flight();
  private readonly sailing = clubSailing();
  private readonly reduced = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  /** The boats moored all over the harbour, for Free sail, and those off the club being raced at. */
  private fleet?: Yachts;
  private off?: { club: ClubId; yachts: Yachts };
  get parties() { return (this.away === HOME ? this.fleet : this.off?.yachts)?.parties; }
  get sailingParties() { return this.sailing.boats.visible ? this.sailing.parties : undefined; }
  get moored() { return (this.away === HOME ? this.fleet : this.off?.yachts)?.near ?? []; }
  private readonly frustum = new Frustum();
  private readonly projection = new Matrix4();
  // The outermost Lane Cove trunks are 2,100 m from the origin. Leave
  // room for their crowns even when only the edge of the bank is in view.
  private readonly river = new Sphere(new Vector3(), 2140);
  private readonly clubs;
  private centre?: Point;
  /** The harbour is what is being drawn, and what the water has been told about. */
  active = false;
  /** The club whose start is in the middle of the scene: Lane Cove's for Free sail, wherever it began. */
  private away = HOME;
  private land?: Mesh<HarbourTerrain, MeshLambertMaterial[]>;
  private readonly heads;
  private readonly headBounds = new Box3();
  private readonly localBounds = new Box3();
  private buildings?: Group;
  private build;
  private pending?: { target: Point; steps: Generator<void> };
  private wind = 0;
  private mask?: ShoreMask;
  private readonly maskSun = new Vector3();
  private readonly footprints: GroundShadows;
  private relight?: Generator<void>;
  // Record which assets were actually installed. A partial rebuild can
  // be abandoned if the sailor leaves while the club scenery is loading.
  private installed?: World["environment"]["assets"];
  private alignTrees?: (active: boolean) => void;
  private riverDetail?: ReturnType<typeof riverDetail>;

  constructor(readonly chart: HarbourChart, private world: World, private water: WaterView, private quality: Quality) {
    this.ground = new Ground(chart);
    this.footprints = new GroundShadows(quality);
    this.ground.river = world.environment.assets?.data;
    this.sea = distantWater(world.lighting);
    this.traffic = harbourTraffic(quality);
    this.sites = landmarks(chart, world.lighting);
    this.places = waterfront(quality);
    this.group.add(this.places.group, this.seaplane.plane, this.sailing.boats);
    this.build = districts(this.ground, world.lighting, quality, world.environment.assets);
    this.clubs = clubhouses();
    this.heads = headlands(this.ground, quality);
    this.headBounds.setFromObject(this.heads);
    this.headBounds.min.y = -this.headBounds.max.y;
    this.group.add(this.clubs, this.sea, this.traffic.group, this.sites.group, city(this.ground, world.lighting, skyLight(world.scene)), this.heads);
    this.group.name = "port-jackson";
    this.group.visible = false;
    world.scene.add(this.group);
    water.invalidateReflectCache();
  }

  launch(state: RaceState, from: number, club = HOME, landmark?: Point) {
    this.pending = this.relight = undefined;
    const voyage = launchVoyage(state, this.chart, from, club, landmark);
    this.seaplane.launch(state.boat);
    this.sailing.reset();
    if (!this.fleet) {
      this.fleet = mooredFleet(voyage.berths.boats, this.quality, true, this.quality === "high" ? 1070 : 810);
      this.group.add(this.fleet.group);
      this.water.invalidateReflectCache();
    }
  }

  /** Moves the harbour so that `club`'s start is in the middle of the scene. */
  private place(club: Club) {
    this.away = club;
    const { x, z } = club.start;
    this.group.position.set(-x, 0, z);
    this.world.environment.group.position.set(-x, 0, z);
    groundOrigin.value.set(x, 0, -z);
    if (club !== HOME && this.off?.club !== club.id) {
      if (this.off) {
        this.world.scene.remove(this.off.yachts.group);
        for (const mesh of this.off.yachts.group.children) if (mesh instanceof InstancedMesh) {
          mesh.geometry.dispose();
          mesh.material.dispose();
          mesh.dispose();
        }
      }
      const yachts = mooredFleet(mooredOff(club, new Berths(this.chart, steadyWind.from)), this.quality, true, this.quality === "high" ? 1070 : 810);
      this.off = { club: club.id, yachts };
      this.world.scene.add(yachts.group);
    }
    if (this.fleet) this.fleet.group.visible = club === HOME;
  }

  /** Tells the water where the banks are, measured as the boats are. */
  private shore() {
    if (!this.mask) return;
    const { x, z } = this.away.start;
    this.water.setShore({ ...this.mask, west: this.mask.west - x, south: this.mask.south - z });
  }

  private *rebuild(at: Point, from: number): Generator<void> {
    const { environment, lighting } = this.world;
    const assets = environment.assets;
    if (this.ground.river !== assets?.data) {
      this.ground.river = assets?.data;
      this.build = districts(this.ground, lighting, this.quality, assets);
    }
    const geometry = yield* buildTerrain(this.ground, at, this.quality);
    // Adjacent tiles must agree exactly, even if several frames of
    // sunlight elapse before we finish building the new district.
    const previous = this.wind === from ? this.mask : undefined;
    const direction = (previous ? this.maskSun : lighting.direction).clone();
    const mask = yield* buildMask(this.chart, at, from, direction, previous);
    const buildings = yield* this.build(at);
    yield* this.footprints.prepare(at, direction, buildings);
    const places = yield* this.places.prepare(at);
    // A late river survey can arrive during a sail. Prepare its additions
    // off scene so returning to a race can still cancel the whole job.
    let river;
    if (assets && !this.installed) {
      const align = yield* treeFootings(assets.trees, this.ground, environment.group.getObjectByName("houses"));
      const houses = yield* buildHouses(assets.data, this.quality, lighting, !!assets.facades, assets.facades,
        (x, z) => this.ground.height(x, z), { reserved: builtSite });
      yield;
      river = { align, houses, detail: riverDetail(environment.group) };
      yield;
    }
    // Swap the complete neighbourhood at once. Only instance buffers
    // belong to a neighbourhood. The models and atlases are shared.
    if (this.land) {
      this.land.geometry.dispose();
      this.land.geometry = geometry;
      if (!this.installed?.shade && assets?.shade) {
        this.land.material[0].dispose();
        this.land.material[0] = this.footprints.apply(terrainMaterial(this.quality, assets.shade));
      }
    } else {
      const material = this.footprints.apply(terrainMaterial(this.quality, assets?.shade));
      this.land = new Mesh(geometry, [material]);
      this.land.name = "harbour-terrain";
      this.land.frustumCulled = false; // Centred on the sailor.
      this.land.renderOrder = .5;
      this.group.add(this.land);
    }
    if (river) {
      this.alignTrees = river.align;
      this.alignTrees(true);
      this.riverDetail = river.detail;
      this.group.add(river.houses);
    }
    this.installed = assets;
    if (this.buildings) {
      this.group.remove(this.buildings);
      for (const mesh of this.buildings.children) if (mesh instanceof InstancedMesh) mesh.dispose();
    }
    this.places.group.clear();
    for (const place of places) this.places.group.add(place);
    this.group.add(buildings);
    this.buildings = buildings;
    this.centre = at;
    this.wind = from;
    this.mask = mask;
    this.footprints.install(at);
    this.maskSun.copy(direction);
    this.shore();
    this.water.invalidateReflectCache();
  }

  private *castShadows() {
    const sun = this.world.lighting.direction.clone();
    const at = this.centre!;
    const mask = yield* buildMask(this.chart, at, this.wind, sun, this.mask, true);
    yield* this.footprints.prepare(at, sun, this.buildings!);
    this.footprints.install(at);
    this.mask = mask;
    this.maskSun.copy(sun);
    this.shore();
  }

  /** `boat` is where the sailor is, in harbour metres on a voyage and otherwise measured from the club's start. */
  update(voyage: Voyage | undefined, boat: Point, time: number, camera: Camera, club = HOME) {
    if (voyage) club = HOME;
    const active = !!voyage || club !== HOME;
    const moved = club !== this.away;
    if (moved) this.place(club);
    if (this.off) this.off.yachts.group.visible = club !== HOME;
    if (active !== this.active) {
      this.active = active;
      this.world.setHarbour(active);
      this.alignTrees?.(active);
      this.group.visible = active;
      if (!active) {
        this.pending = this.relight = undefined;
        this.riverDetail?.(0);
        const data = this.world.environment.assets?.data;
        this.water.setShore(data && { ...data.manifest.sections.shoreMask, data: data.shoreMask });
        this.world.environment.group.visible = true;
      } else this.shore();
    } else if (moved) this.shore();
    if (moved) this.water.invalidateReflectCache();
    if (!active) return;
    const at = onHarbour(club, boat), wind = voyage?.sea.prevailing ?? steadyWind.from;
    // The original river scene draws some parts unconditionally. Reject
    // the whole bank when even its far edge falls outside the view.
    const distance2 = at.x * at.x + at.z * at.z;
    this.river.center.set(-club.start.x, 0, club.start.z);
    camera.updateWorldMatrix(true, false);
    this.frustum.setFromProjectionMatrix(this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    this.world.environment.group.visible = distance2 < 3700 ** 2 && this.frustum.intersectsSphere(this.river);
    // The reflection camera's oblique projection can admit cliffs well
    // beyond the sailing camera's far plane, even up the Lane Cove River.
    this.heads.visible = this.frustum.intersectsBox(this.localBounds.copy(this.headBounds).translate(this.group.position));
    for (const house of this.clubs.children) {
      const p = house.position;
      house.visible = (p.x - at.x) ** 2 + (p.z + at.z) ** 2 < 2300 ** 2;
    }
    // Returning to a previously rendered venue can cancel a background rebuild.
    // Replace the fallback shore immediately if the river textures are ready.
    const urgent = !this.centre || this.wind !== wind ||
      (moved && this.installed !== this.world.environment.assets) ||
      Math.hypot(this.centre.x - at.x, this.centre.z - at.z) > 420;
    // A rescue can jump to another bay while the old district is still
    // being prepared. Never drain that obsolete job over the new chart.
    if (this.pending && (urgent || Math.max(Math.abs(this.pending.target.x - at.x),
      Math.abs(this.pending.target.z - at.z)) > 140)) this.pending = undefined;
    if (!this.pending && (urgent || this.installed !== this.world.environment.assets ||
        Math.max(Math.abs(this.centre!.x - at.x), Math.abs(this.centre!.z - at.z)) > 99)) {
      const target = { x: Math.round(at.x / 128) * 128, z: Math.round(at.z / 128) * 128 };
      this.pending = { target, steps: this.rebuild(target, wind) };
    }
    if (this.pending) {
      this.relight = undefined;
      const stop = performance.now() + 1.65;
      do {
        if (this.pending.steps.next().done) { this.pending = undefined; break; }
      } while (urgent || performance.now() < stop);
    } else if (this.relight || this.maskSun.distanceToSquared(this.world.lighting.direction) > .003) {
      // A three-degree change moves the average shadow by one texel.
      // Only work in spare frames. A new district always takes priority.
      this.relight ??= this.castShadows();
      const stop = performance.now() + .45;
      do {
        if (this.relight.next().done) { this.relight = undefined; break; }
      } while (performance.now() < stop);
    }
    this.sea.material.color.setHex(this.world.lighting.waterHorizon);
    this.land?.geometry.select(this.frustum, this.group.position);
    if (this.buildings) cullDistrict(this.buildings, this.frustum, this.group.position);
    this.riverDetail?.(distance2, this.frustum);
    this.sea.position.set(at.x, -.22, -at.z);
    const animate = voyage && !this.reduced?.matches;
    this.sites.update(at, animate ? time : undefined);
    if (animate) {
      this.seaplane.update(at, time);
      this.sailing.update(at, time, voyage.sea.prevailing, voyage.sea.knots, this.water.heightAt, this.traffic.sailWash);
    } else {
      this.seaplane.plane.visible = this.sailing.boats.visible = false;
    }
    if (voyage) this.fleet?.update(voyage.berths.time, voyage.berths.from, camera, this.water.heightAt);
    else this.off?.yachts.update(time, wind, camera, this.water.heightAt);
    this.traffic.group.visible = !!voyage;
    if (voyage) this.traffic.update(voyage.vessels, at, time, this.water.heightAt);
  }
}
