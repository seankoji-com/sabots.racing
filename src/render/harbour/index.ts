// Free sail is lazy-loaded. A failed chart never creates a half-navigable
// outing. The existing club scenery can finish loading independently.
//
// Everything here is placed in harbour metres. Free sail is sailed in them too. A race off a club other than Lane Cove
// is sailed in metres from that club's own start, so there the whole harbour is moved to meet it (`place`).
import { Group, InstancedMesh, Mesh, Vector3, type BufferGeometry, type Camera, type MeshLambertMaterial } from "three";
import { Berths } from "../../harbour/berths";
import type { HarbourChart } from "../../harbour/chart";
import { HOME, onCourse, onHarbour, type Club, type ClubId } from "../../harbour/clubs";
import { loadChart } from "../../harbour/load";
import { launchVoyage, type Voyage } from "../../harbour/voyage";
import { lapCourse, atClub, lineCentre, markPoint, RIVER_COURSE, SPRINT, steadyWind } from "../../sim/boat";
import { clamp, type Point } from "../../sim/math";
import type { RaceState } from "../../sim/race";
import type { Quality } from "../frame";
import { groundOrigin } from "../environment/surface";
import { mooredFleet, type Yachts } from "../environment/yachts";
import type { ShoreMask, WaterView } from "../water";
import type { World } from "../world";
import { clubhouses } from "./clubhouses";
import { city, districts } from "./scenery";
import { landmarks } from "./structures";
import { buildMask, buildTerrain, distantWater, Ground, headlands, terrainMaterial } from "./terrain";
import { harbourTraffic } from "./traffic";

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

export class HarbourView {
  readonly group = new Group();
  readonly ground: Ground;
  private readonly sea;
  private readonly traffic;
  private readonly sites;
  /** The boats moored all over the harbour, for Free sail, and those off the club being raced at. */
  private fleet?: Yachts;
  private off?: { club: ClubId; yachts: Yachts };
  get moored() { return (this.away === HOME ? this.fleet : this.off?.yachts)?.near ?? []; }
  private readonly direction = new Vector3();
  private centre?: Point;
  /** The harbour is what is being drawn, and what the water has been told about. */
  active = false;
  /** The club whose start is in the middle of the scene: Lane Cove's for Free sail, wherever it began. */
  private away = HOME;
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
    this.group.add(this.sea, this.traffic.group, this.sites.group, city(this.ground, world.lighting), headlands(this.ground, quality), clubhouses());
    this.group.name = "port-jackson";
    this.group.visible = false;
    world.scene.add(this.group);
    water.invalidateReflectCache();
  }

  launch(state: RaceState, from: number, club = HOME) {
    this.pending = undefined;
    const voyage = launchVoyage(state, this.chart, from, club);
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
    this.shore();
    this.water.invalidateReflectCache();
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
      this.group.visible = active;
      if (!active) {
        this.pending = undefined;
        const data = this.world.environment.assets?.data;
        this.water.setShore(data && { ...data.manifest.sections.shoreMask, data: data.shoreMask });
        this.world.environment.group.visible = true;
      } else this.shore();
    } else if (moved) this.shore();
    if (moved) this.water.invalidateReflectCache();
    if (!active) return;
    const at = onHarbour(club, boat), wind = voyage?.sea.prevailing ?? steadyWind.from;
    // The club scenery has individual pieces with frustum culling turned
    // off. Cull the whole patch once its far bank is behind the camera.
    const look = camera.getWorldDirection(this.direction);
    const along = -(camera.position.x + club.start.x) * look.x - (camera.position.z - club.start.z) * look.z;
    this.world.environment.group.visible = along > -1950 && at.x * at.x + at.z * at.z < 3700 ** 2;
    const urgent = !this.centre || this.wind !== wind ||
      Math.hypot(this.centre.x - at.x, this.centre.z - at.z) > 420;
    if (!this.pending && (urgent || this.installed !== this.world.environment.assets ||
        Math.max(Math.abs(this.centre!.x - at.x), Math.abs(this.centre!.z - at.z)) > 99)) {
      this.pending = this.rebuild({ x: Math.round(at.x / 128) * 128, z: Math.round(at.z / 128) * 128 }, wind);
    }
    if (this.pending) {
      const stop = performance.now() + 1.65;
      do {
        if (this.pending.next().done) { this.pending = undefined; break; }
      } while (urgent || performance.now() < stop);
    }
    this.sea.position.set(at.x, -.22, -at.z);
    this.sites.update(at);
    if (voyage) this.fleet?.update(voyage.berths.time, voyage.berths.from, camera, this.water.heightAt);
    else this.off?.yachts.update(time, wind, camera, this.water.heightAt);
    this.traffic.group.visible = !!voyage;
    if (voyage) this.traffic.update(voyage.vessels, at, time, this.water.heightAt);
  }
}
