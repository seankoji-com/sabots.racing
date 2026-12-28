// Asset pipeline only. The Unity player draws its own meshes, materials and water.
import {
  BufferAttribute, Color, InstancedMesh, Matrix3, Matrix4, Mesh, Object3D, Scene, SkinnedMesh, Texture, Vector3,
  type MeshStandardMaterial,
} from "three";
import { createBoatModel, fleetLivery } from "../../src/render/boat";
import { createEnvironment } from "../../src/render/environment";
import { lightingFor } from "../../src/render/environment/sun";
import { FLEET, TOM_TOM } from "../../src/sim/fleet";
import { RIVER_COURSE } from "../../src/sim/boat";
import { buildHull, STERN_SHEET } from "../../src/render/sabot/hull";
import { createRace } from "../../src/sim/race";
import { kitTexture, loadSailorAsset } from "../../src/render/sabot/sailor-asset";
import { sailorModel } from "../../src/render/sabot/sailor";
import { hullLiveryTexture, kitFor } from "../../src/render/sabot/livery";
import { sailTexture } from "../../src/render/sabot/textures";
import { shadeHex } from "../../src/render/sabot/colour";
import { startBuoy, turningMark, START_FLAG, FINISH_FLAG } from "../../src/render/marks";
import { speedboat } from "../../src/render/craft/speedboat";
import { cruiser } from "../../src/render/craft/cruiser";
import { riverCat } from "../../src/render/craft/rivercat";
import { createSculls } from "../../src/render/craft/sculls";
import { createFish } from "../../src/render/fish";
import { ClubRib } from "../../src/render/club-rib";
import { createChallengeProps } from "../../src/render/challenge-props";
import type { Target } from "../../src/challenges/course";
import { createRippleTexture } from "../../src/render/water/detail";
import { createFoamTexture } from "../../src/render/water/foam";

declare function writeRegatta(data: string): Promise<void>;

type Part = {
  name: string; kind: string; paint: number; offset: number; vertices: number; indices: number;
  instances: number; gloss: number;
};
type Paint = { offset: number; length: number; name: string; width?: number; height?: number };
type Livery = { name: string; hull: number; sail: number; ink: number; colour: string; cockpit: string; helm: number; crew: number };
const meshes: Part[] = [], maps: Paint[] = [], fleet: Livery[] = [];
const images = new Map<Texture, number>();
let size = 0;

async function append(bytes: Uint8Array) {
  size += bytes.length;
  for (let start = 0; start < bytes.length; start += 384 * 1024) {
    const end = Math.min(bytes.length, start + 384 * 1024);
    let binary = "";
    for (let i = start; i < end; i += 16384) {
      binary += String.fromCharCode(...bytes.subarray(i, Math.min(end, i + 16384)));
    }
    await writeRegatta(btoa(binary));
  }
}

async function paint(map: Texture | null, name: string, limit = 2048): Promise<number> {
  if (!map) return -1;
  if (images.has(map)) return images.get(map)!;
  const image = map.image as HTMLImageElement | HTMLCanvasElement;
  if (!image?.width || !image.height) throw Error("Unpainted " + name);
  const scale = Math.min(1, limit / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  // Power-of-two atlases keep every mip level in block-compressed GPU storage.
  if (/^(house-walls|riverside-scrub|trees-atlas)/.test(name)) {
    canvas.width = 2 ** Math.round(Math.log2(canvas.width));
    canvas.height = 2 ** Math.round(Math.log2(canvas.height));
  }
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  if (!map.flipY) { ctx.translate(0, canvas.height); ctx.scale(1, -1); }
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob>((ok, fail) => canvas.toBlob(b => b ? ok(b) : fail(Error(name))));
  const id = maps.length;
  maps.push({ name, offset: size, length: blob.size });
  images.set(map, id);
  await append(new Uint8Array(await blob.arrayBuffer()));
  return id;
}

// Preserve signed slopes, foam and noise as raw channels. Canvas alpha premultiplication
// or a colour texture compressor would destroy the smallest waves.
async function field(source: ReturnType<typeof createFoamTexture>, name: string) {
  const { width, height, data } = source.image;
  if (!data) throw Error("Empty wave field " + name);
  const channels = data.length / (width * height);
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    for (let c = 0; c < 4; c++) rgba[i * 4 + c] = c < channels ? data[i*channels + c] : 255;
  }
  const id = maps.length;
  maps.push({ name, offset: size, width, height, length: rgba.byteLength });
  await append(rgba);
  source.dispose();
  return id;
}

const vector = new Vector3(), normal = new Vector3(), colour = new Color();
const rgb = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);
const frac = (n: number) => n - Math.floor(n);

// Write the vertices once in Unity's handedness, with the normal, UV and colour in one stream.
// Tree and house instances are batched offline. The larger yacht meshes keep an instance list.
async function geometry(mesh: Mesh, name: string, kind: string, origin: Object3D | null,
    override?: number, placement?: InstancedMesh) {
  const g = mesh.geometry, a = g.attributes, m = mesh.material as MeshStandardMaterial;
  if (!a.position?.count) return;
  const instanced = mesh instanceof InstancedMesh && kind !== "yacht" ? mesh : null;
  const copies = placement ? 1 : instanced?.count ?? 1;
  if (!copies) return;
  const verts = a.position.count, count = g.index?.count ?? verts;
  const vertexCount = verts * copies, indexCount = count * copies;
  const data = new ArrayBuffer(36 * vertexCount + indexCount * 4 + (placement?.count ?? 0) * 48);
  const f = new Float32Array(data), indices = new Uint32Array(data, 36 * vertexCount, indexCount);
  const b = new Uint8Array(data);
  const local = origin ? origin.matrixWorld.clone().invert().multiply(mesh.matrixWorld) : mesh.matrixWorld;
  const transform = new Matrix4(), norm = new Matrix3(), instance = new Matrix4(), base = new Color();
  if (mesh instanceof SkinnedMesh) mesh.skeleton.update();
  for (let n = 0; n < copies; n++) {
    if (instanced && !placement) {
      instanced.getMatrixAt(n, instance);
      transform.multiplyMatrices(local, instance);
    } else transform.copy(local);
    norm.getNormalMatrix(transform);
    base.setRGB(1, 1, 1);
    if (instanced?.instanceColor && !placement) instanced.getColorAt(n, base);
    if (m.color) base.multiply(m.color);
    const e = transform.elements;
    const span = Math.hypot(e[0],e[1],e[2]);
    const turns = !!a.bush && Math.hypot(e[8],e[9],e[10]) > 1.5;
    const across = transform.determinant() < 0 ? -span : span;
    const style = Math.floor(4 * frac(transform.elements[12] * .137 + transform.elements[14] * .291));
    for (let i = 0; i < verts; i++) {
      const at = (n * verts + i) * 9;
      mesh.getVertexPosition(i, vector);
      let u = a.uv?.getX(i) ?? 0, v = a.uv?.getY(i) ?? 0;
      // Leaves use the normal slot for the distance from their pivot and
      // their cutout coordinates. The tree follows the camera in Unity.
      if (a.corner) {
        normal.set(a.corner.getX(i)*span,a.mask.getX(i),a.mask.getY(i));
        vector.y += a.corner.getY(i);
        u = a.tile.getX(i) + u * a.tile.getZ(i);
        v = a.tile.getY(i) + v * a.tile.getW(i);
      } else if (turns) {
        normal.set(vector.x*across,0,0);
        vector.set(0,vector.y,0);
      } else if (kind === "canopy") normal.set(0,0,0);
      else if (a.normal) normal.fromBufferAttribute(a.normal, i).applyNormalMatrix(norm);
      else normal.set(0, 1, 0);
      if (mesh.name === "house-walls") {
        u = ((style % 2) + .012 + u * .976) * .5;
        v = (Math.floor(style / 2) + .012 + v * .976) * .5;
      }
      vector.applyMatrix4(transform);
      f[at] = vector.x; f[at + 1] = vector.y; f[at + 2] = -vector.z;
      f[at + 3] = normal.x; f[at + 4] = normal.y; f[at + 5] = -normal.z;
      f[at + 6] = u; f[at + 7] = v;
      colour.copy(base);
      if (a.color && m.vertexColors) {
        colour.r *= a.color.getX(i); colour.g *= a.color.getY(i); colour.b *= a.color.getZ(i);
      }
      colour.convertLinearToSRGB();
      const c = at * 4 + 32;
      b[c] = rgb(colour.r); b[c + 1] = rgb(colour.g); b[c + 2] = rgb(colour.b);
      b[c + 3] = kind === "canopy" ? a.corner ? 0 : turns ? 128 : 255 :
        a.region ? a.region.getX(i) : a.tint ? rgb(a.tint.getX(i)) : 255;
    }
    for (let k = 0; k < count; k++) indices[n * count + k] = n * verts + (g.index ? g.index.getX(k) : k);
  }
  if (placement) {
    for (let i = 0; i < placement.count; i++) {
      placement.getMatrixAt(i, instance);
      const e = instance.elements;
      let k = 9 * vertexCount + indexCount + 12 * i;
      for (let row = 0; row < 3; row++) for (let col = 0; col < 4; col++)
        f[k++] = e[col * 4 + row] * ((row === 2) !== (col === 2) ? -1 : 1);
    }
  }
  const texture = override ?? await paint(m.map, name);
  meshes.push({ name, kind, paint: texture, offset: size, vertices: vertexCount, indices: indexCount,
    instances: placement?.count ?? 0, gloss: 1 - (m.roughness ?? .85) });
  await append(b);
}

function components(group: Object3D) {
  const list: Mesh[] = [];
  group.traverseVisible(child => { if (child instanceof Mesh) list.push(child); });
  return list;
}

async function river() {
  const scene = new Scene();
  const world = createEnvironment(scene, "high", lightingFor("afternoon"), true);
  await world.ready;
  world.update(0, 30);
  scene.updateMatrixWorld(true);
  console.log("Lane Cove", JSON.stringify(world.stats));
  for (const mesh of components(scene)) {
    const name = mesh.name;
    if (name === "piling-rings" || name === "jetty-shade" || name === "far-water") continue;
    if (name.startsWith("yachts-")) {
      if (name.endsWith("-far")) continue;
      const far = scene.getObjectByName(name + "-far") as Mesh;
      await geometry(mesh, name, "yacht", null, undefined, mesh as InstancedMesh);
      await geometry(far, name + "-far", "yacht", null);
      continue;
    }
    const kind = /^(trees|riverside|leaf|ground-tufts)/.test(name) ? "canopy"
      : name.startsWith("terrain") ? "ground" : "bank";
    await geometry(mesh, name, kind, null);
  }
}

// Ask the hull builder to identify the outside and the cockpit with two marker
// colours. Height alone is ambiguous because the cockpit floor is below the waterline.
function labelHull(mesh: Mesh) {
  const probe = buildHull(new Color(0xff00ff),32,STERN_SHEET,
    { cloth:"woven", cockpit:"#00ff00", ink:"#000000", battens:"#ffffff" },true,true,true);
  const p = mesh.geometry.attributes.position, other = probe.painted.attributes.position;
  const chart = probe.painted.attributes.color, region = new Uint8Array(p.count);
  if (p.count !== other.count) throw Error("Different hull sizes");
  for (let i=0;i<p.count;i++) {
    if (p.getX(i)!==other.getX(i) || p.getY(i)!==other.getY(i) || p.getZ(i)!==other.getZ(i))
      throw Error("Different hull shapes");
    const r = chart.getX(i), g = chart.getY(i), b = chart.getZ(i);
    region[i] = r===1 && g===0 && b===1 ? 0 : r===0 && g===1 && b===0 ? 128 : 255;
  }
  if (!region.includes(0) || !region.includes(128)) throw Error("No hull or cockpit");
  mesh.geometry.setAttribute("region", new BufferAttribute(region,1));
  probe.painted.dispose(); probe.soft.dispose(); probe.metal.dispose();
}

async function sabot() {
  if (!sailorModel.url) throw Error("Sailor source missing");
  const asset = await loadSailorAsset(sailorModel.url);
  const view = createBoatModel(fleetLivery(TOM_TOM), "high", { player: true, riverStudy: true, twoUp: true });
  await Promise.resolve();
  const rig = view.rig;
  const boom = view.sail.mesh.parent!;
  const rudder = rig.children.find(child => Math.abs(child.position.z - 1.25) < .001)!;
  if (!rudder || !boom) throw Error("Missing Sabot controls");
  view.group.updateMatrixWorld(true);
  const shell = components(rig).filter(part => part.parent === rig);
  labelHull(shell[0]);
  for (const [i, mesh] of shell.entries()) {
    const m = mesh.material as MeshStandardMaterial;
    if (!m.colorWrite) await geometry(mesh, "cockpit", "mask", rig, -1);
    else if (i < 3) await geometry(mesh, "hull", i === 0 ? "paint" : "solid", rig, -1);
    else if (m.map === view.hullMap) await geometry(mesh, "board", "paint", rig, -1);
  }
  for (const part of components(rudder)) {
    const m = part.material as MeshStandardMaterial;
    if (m.transparent) continue;
    await geometry(part, "rudder", m.map ? "paint" : "solid", rudder, -1);
  }
  for (const part of components(boom)) {
    if (part === view.sail.mesh || part === view.sail.telltaleMesh) continue;
    await geometry(part, "boom", "solid", boom, -1);
  }
  const solo = createBoatModel(fleetLivery(TOM_TOM), "high", { player: true, riverStudy: true });
  await Promise.resolve();
  const { boat } = createRace({ assistance: "fun" });
  // The poses have exactly the same topology. In Unity the sailor can shift weight
  // continuously under load, while the hands and feet keep their places in the hull.
  for (const [suffix, weight] of [["", -.42], ["-hike", -1], ["-duck", -.04]] as const) {
    // At the start the helm is mid-tack. For the reference poses put the
    // wind to port, with the sheet and the boom both settled to starboard.
    boat.heading = boat.from+65;
    boat.weight = weight; boat.tack = "port"; boat.boom = .62;
    boat.sheet = (boat.boom*180/Math.PI-9)/74;
    for (const model of [view,solo]) {
      model.restart();
      for (let tick = 0; tick < 100; tick++) model.step(boat, tick);
      model.update(boat, { time: 1, tick: 100, dt: 1 / 60, jump: true });
      model.group.updateMatrixWorld(true);
    }
    for (const [name, sailor] of [["helm", view.sailor], ["crew", view.crew!], ["solo", solo.sailor]] as const) {
      const body = components(sailor.group).find(child => child instanceof SkinnedMesh);
      if (!body) throw Error("Missing " + name + " skin");
      const pose = sailor.state;
      if (!pose || (suffix === "-duck" ? pose.headTop.y > .78 : pose.headTop.y < .88))
        throw Error("Unexpected " + name + " pose " + suffix + " at " + pose?.headTop.y);
      await geometry(body, name + suffix, "sailor", name === "solo" ? solo.rig : rig,
        name === "solo" || suffix ? -1 : undefined);
    }
  }
  // The simplifier retains the original vertex IDs, so the low-detail index list
  // can drive all three sailor poses without a second set of weights.
  const indices = asset.far.index;
  if (!indices) throw Error("Missing distant sailor mesh");
  const far = Uint32Array.from(indices.array);
  const farOffset = size;
  await append(new Uint8Array(far.buffer));
  for (const entry of FLEET) {
    const own = entry === TOM_TOM;
    const shell = own ? view.hullMap : hullLiveryTexture(entry);
    const cloth = own ? view.sailMap : sailTexture({ number: entry.sail, full: false, study: true,
      rig: entry.livery.rig, cloth: shadeHex(entry.livery.sail, .8) });
    const max = own ? 2048 : 512;
    const kit = async (seat: number) => {
      if (own) return meshes.find(m => m.name === (seat ? "crew" : "helm"))!.paint;
      const texture = kitTexture(asset, kitFor(entry, seat), true);
      if (!texture) throw Error("Missing crew kit for " + entry.name);
      const id = await paint(texture, entry.name + " sailor " + seat, 256);
      texture.dispose();
      return id;
    };
    fleet.push({ name: entry.name, colour: own ? "#ffffff" : entry.livery.hull,
      cockpit:entry.livery.rig?.cockpit ?? "#d6d5cf", helm: await kit(0), crew: await kit(1),
      hull: await paint(shell, entry.name + " hull", max), sail: await paint(cloth, entry.name + " sail", max),
      ink: await paint(cloth.userData.ink, entry.name + " ink", 1024) });
    if (!own) { cloth.dispose(); shell.dispose(); }
  }
  view.dispose();
  solo.dispose();
  return { farOffset, farCount: far.length };
}

// The original sculling animation solves every arm and leg for the oar handles.
// Bake its four stroke quarters in shell space, leaving Unity to interpolate them.
async function rowers() {
  const scene = new Scene(), pose = createSculls(scene);
  const group = scene.getObjectByName("rowing-quads")!;
  const batches = components(group) as InstancedMesh[];
  if (batches.length !== 7) throw Error("Unexpected rowing quad");
  const base = new Object3D(), matrix = new Matrix4(), colour = new Color();
  for (let lane = 0; lane < 2; lane++) {
    for (let q = 0; q < 4; q++) {
      pose((q * Math.PI / 2 - (lane ? -1 : 1)) / 2.9, true);
      batches[0].getMatrixAt(lane, base.matrixWorld);
      for (const [i, source] of batches.entries()) {
        if (i < 3 && q > 0) continue;
        const count = source.count / 2;
        const sample = new InstancedMesh(source.geometry, source.material, count);
        for (let j = 0; j < count; j++) {
          source.getMatrixAt(lane * count + j, matrix);
          sample.setMatrixAt(j, matrix);
          if (source.instanceColor) {
            source.getColorAt(lane * count + j, colour);
            sample.setColorAt(j, colour);
          }
        }
        const name = "quad" + lane + "_" + i + (q ? "-" + q : "");
        await geometry(sample, name, i < 3 ? "shell" : "stroke", base, -1);
        sample.dispose();
      }
    }
  }
}

// Capture the same coloured marks used by the ladder, one reusable prefab per style.
async function targets() {
  const scene = new Scene(), show = createChallengeProps(scene, () => 0);
  const at = { x: 0, z: 0 };
  const target = (kind: Target["kind"]): Target => ({ ...at, kind, heading: 0, name: kind, halfWidth: 0 });
  const store = async (name: string) => {
    for (const mesh of components(scene) as InstancedMesh[]) {
      if (!mesh.count) continue;
      // When both ends of a zero-width gate coincide, keep just one of them.
      mesh.count = 1;
      await geometry(mesh, name, "prop", null);
    }
  };
  for (const kind of ["gate","ball","cap"] as const) {
    show({index:0, course:{targets:[target(kind)]}}, 0);
    await store(kind);
    show({index:0, course:{targets:[target("ball"),target(kind)]}}, 0);
    // Skip the first target in the ball batch.
    const balls = components(scene)[0] as InstancedMesh;
    if (kind !== "ball") balls.count = 0;
    else {
      const m = new Matrix4(), c = new Color();
      balls.getMatrixAt(1,m); balls.setMatrixAt(0,m);
      balls.getColorAt(1,c); balls.setColorAt(0,c);
    }
    await store(kind + "-later");
  }
  show({index:0, course:{targets:[],buoy:at}}, 0);
  await store("orange");
  show({index:0, course:{targets:[],buoys:[at]}}, 0);
  await store("yellow");
  show({index:1, course:{targets:[target("ball")]}}, 0);
  await store("star");
}

export async function author() {
  await river();
  const crew = await sabot();
  await rowers();
  await targets();
  const pond = new Scene();
  createFish(pond);
  const fish = pond.getObjectByName("fish")!;
  fish.visible = true;
  fish.updateMatrixWorld(true);
  for (const part of components(fish)) await geometry(part,"mullet","prop",null);
  const ring = pond.children.find(child => child !== fish) as Mesh;
  await geometry(ring,"splash","prop",null);
  const props: [string, Object3D][] = [
    ["start", startBuoy(24, START_FLAG, true)], ["finish", startBuoy(24, FINISH_FLAG, true)],
    ["speedboat", speedboat()], ["cruiser", cruiser()], ["rivercat", riverCat()],
    ["rescue", new ClubRib()],
  ];
  await Promise.resolve();
  for (let i = 1; i <= RIVER_COURSE.marks.length; i++) props.push(["mark" + i, turningMark(32, i, true)]);
  for (const [name, group] of props) {
    group.updateMatrixWorld(true);
    for (const part of components(group)) await geometry(part, name, "prop", group);
  }
  const ripples = await field(createRippleTexture(4), "Wave slopes");
  const foam = await field(createFoamTexture(), "Foam");
  return { version: 6, ...crew, ripples, foam, meshes, maps, fleet, size };
}
