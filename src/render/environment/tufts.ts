// What breaks up the ground close to the water, on high quality: clumps of long grass on the slopes, and the shade the
// jetties throw on the river. One draw call each.
import {
  BufferGeometry, CanvasTexture, Color, DoubleSide, Float32BufferAttribute, Group, InstancedMesh, LinearMipmapLinearFilter, Matrix4, Mesh,
  MeshBasicMaterial, MeshLambertMaterial, Quaternion, SRGBColorSpace, Vector3,
} from "three";
import { sceneryShader } from "./build";
import { hash, type EnvironmentData } from "./data";
import { jettyAccess } from "./jetties";
import type { Lighting } from "./sun";

/** Metres between the places a clump might stand, and how far from the middle of the course any do. */
const SPACING = 1.7, REACH = 210;
/** Height of a jetty's deck, as ./jetties.ts builds it, and of the shade above the still river. */
const DECK = 1.35, SHADE_HEIGHT = 0.07;

/** A clump of blades, some green and some gone to straw, drawn once for all of them. */
function blades() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  ctx.lineCap = "round";
  // Outer blades bend down, with a few tall flowering stems in the middle.
  // Taper the tips and keep a margin of air on either side of the card.
  for (let i = 0; i < 108; i++) {
    const side = 2 * hash(i, 1) - 1, foot = 64 + 36 * side;
    const lean = 20 * side + (hash(i, 2) - .5) * 17;
    const head = i % 11 === 0;
    const tall = (head ? 58 : 23 + 31 * hash(i, 3)) * (1 - .55 * side ** 2);
    const tip = Math.max(2, Math.min(126, foot + lean)), y = 63 - tall;
    const straw = hash(i, 4) < .23 || head, light = 27 + 25 * hash(i, 5);
    ctx.fillStyle = straw ? `hsl(${41 + 8 * hash(i, 6)} 27% ${light + 7}%)` : `hsl(${70 + 25 * hash(i, 6)} 31% ${light - 6}%)`;
    const wide = head ? .8 : 1 + 1.8 * hash(i, 7);
    ctx.beginPath();
    ctx.moveTo(foot - wide, 64);
    ctx.quadraticCurveTo(foot + .32 * lean - .7 * wide, y - 4, tip, y);
    ctx.quadraticCurveTo(foot + .34 * lean + .7 * wide, y, foot + wide, 64);
    ctx.fill();
    if (head) {
      ctx.beginPath();
      ctx.ellipse(tip, y, 1.06, 3.7, lean * .04, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  return texture;
}

/** Two cards crossed, a metre high and two wide, lit as the ground they stand on. */
function clump() {
  const position: number[] = [], uv: number[] = [], normal: number[] = [];
  for (const [x, z] of [[1, 0], [0.2, 1]]) {
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
      position.push((u * 2 - 1) * x, v, (u * 2 - 1) * z);
      uv.push(u, v);
      normal.push(0, 1, 0);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geometry.setAttribute("normal", new Float32BufferAttribute(normal, 3));
  return geometry;
}

/** Where clumps stand: on dry ground within reach of the river, gathered in drifts, and clear of the houses. */
export function tuftPlaces(data: EnvironmentData, nearWater: (x: number, z: number) => boolean, ground: (x: number, z: number) => number = data.ground) {
  const { count, stride } = data.manifest.sections.buildings;
  const houses: [x: number, z: number, clear: number][] = [];
  for (let k = 0; k < count; k++) {
    const o = k * stride, x = data.buildings.getInt16(o, true) * 0.1, z = data.buildings.getInt16(o + 2, true) * 0.1;
    if (Math.hypot(x, z) < REACH + 20) houses.push([x, z, Math.hypot(data.buildings.getUint8(o + 6), data.buildings.getUint8(o + 7)) * 0.125 + 1]);
  }
  const { club } = data.manifest;
  houses.push([club.x, club.z, Math.hypot(club.w, club.d) / 2 + 2]);
  const places: { x: number; z: number; y: number; seed: number }[] = [];
  const path = jettyAccess(data);
  const place = (x: number, z: number, seed: number) => {
    if (Math.hypot(x, z) > REACH || !nearWater(x, z)) return;
    const y = ground(x, z);
    if (y < 1.1 || path(x, z, .3) || houses.some(([hx, hz, clear]) => Math.hypot(x - hx, z - hz) < clear)) return;
    places.push({ x, z, y, seed });
  };
  const steps = Math.ceil(REACH / SPACING);
  for (let i = -steps; i <= steps; i++) for (let j = -steps; j <= steps; j++) {
    const seed = (i + 500) * 1009 + j + 500;
    const x = (i + hash(seed, 2) - 0.5) * SPACING, z = (j + hash(seed, 3) - 0.5) * SPACING;
    // Drifts a dozen metres across that run together, with mown ground between them.
    const drift = Math.sin(x * 0.21 + 1.7 * Math.sin(z * 0.13)) + Math.sin(z * 0.24 + 1.4 * Math.sin(x * 0.11));
    if (hash(seed, 1) > Math.max(0.05, (drift - 0.1) * 0.8)) continue;
    place(x, z, seed);
    // Shorter clumps run out from the centre, leaving irregular openings.
    const angle = hash(seed, 24) * Math.PI * 2;
    const spread = .52 + .47 * hash(seed, 25);
    if (drift > .5) place(x + spread * Math.cos(angle), z + spread * Math.sin(angle), seed + 9127);
  }
  // A few pockets of unmown grass among the roots of the taller trees.
  const trees = data.manifest.sections.trees;
  for (let k = 0; k < trees.count; k++) {
    const o = k * trees.stride;
    const x = data.trees.getInt16(o, true) * .1, z = data.trees.getInt16(o + 2, true) * .1;
    if (Math.hypot(x, z) > REACH || data.trees.getUint8(o + 4) < 45) continue;
    for (let j = 0; j < 11; j++) {
      const seed = k * 11 + j, a = seed * 2.4, r = 1.2 + 1.35 * hash(seed, 14);
      place(x + r * Math.cos(a), z + r * Math.sin(a), seed);
    }
  }
  return places;
}

/** Dark water under and down sun of each fixed jetty. */
function jettyShade(data: EnvironmentData, lighting: Lighting) {
  const sun = lighting.direction, position: number[] = [];
  const throwX = -sun.x / sun.y * DECK, throwZ = -sun.z / sun.y * DECK;
  for (const pier of data.manifest.piers) {
    if (pier.floating || pier.area || Math.hypot(pier.points[0], pier.points[1]) > 400) continue;
    for (let k = 2; k < pier.points.length; k += 2) {
      const [ax, an, bx, bn] = pier.points.slice(k - 2, k + 2), length = Math.hypot(bx - ax, bn - an);
      if (length < 0.5 || data.ground((ax + bx) / 2, (an + bn) / 2) > 0.4) continue;
      const wx = -(bn - an) / length * 0.75, wn = (bx - ax) / length * 0.75;
      const corner = (x: number, n: number) => [x + throwX, SHADE_HEIGHT, -n + throwZ];
      const [a, b, c, d] = [corner(ax + wx, an + wn), corner(bx + wx, bn + wn), corner(bx - wx, bn - wn), corner(ax - wx, an - wn)];
      position.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
  const mesh = new Mesh(geometry, new MeshBasicMaterial({ color: 0x04100f, transparent: true, opacity: 0.45, depthWrite: false, side: DoubleSide }));
  mesh.name = "jetty-shade";
  return mesh;
}

export function createTufts(data: EnvironmentData, lighting: Lighting, nearWater: (x: number, z: number) => boolean, ground: (x: number, z: number) => number = data.ground) {
  const group = new Group();
  group.name = "ground-cover";
  const places = tuftPlaces(data, nearWater, ground);
  const material = sceneryShader(new MeshLambertMaterial({ map: blades(), side: DoubleSide, alphaTest: 0.4, alphaToCoverage: true }), "tufts", (shader) => {
    // The normals stand up as on the hillside. A blade seen from
    // behind still gets the same sky light as its neighbour.
    shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_begin>", `
      #include <normal_fragment_begin>
      normal *= faceDirection;
    `).replace("#include <map_fragment>", `
      #include <map_fragment>
      // Smaller mips average blades with air: keep far clumps as full as near ones.
      vec2 texels = fwidth(vMapUv * vec2(128.0, 64.0));
      diffuseColor.a *= 1.0 + .16 * clamp(log2(max(texels.x, texels.y)), 0.0, 3.0);
      // Dark at the roots, where the light does not reach.
      diffuseColor.rgb *= mix(.62, 1.0, smoothstep(0.0, .7, vMapUv.y));`);
  });
  const mesh = new InstancedMesh(clump(), material, places.length);
  mesh.name = "ground-tufts";
  const matrix = new Matrix4(), at = new Vector3(), size = new Vector3(), turn = new Quaternion(), up = new Vector3(0, 1, 0), colour = new Color();
  places.forEach(({ x, y, z, seed }, i) => {
    const tall = .21 + .55 * hash(seed, 4) ** 2, wide = tall * (.91 + .86 * hash(seed, 5));
    matrix.compose(at.set(x, y - Math.min(.105, .19 * tall), -z), turn.setFromAxisAngle(up, hash(seed, 6) * Math.PI * 2), size.set(wide, tall, wide));
    // Follow the slope, keeping both crossed sprays rooted on the downhill side.
    for (const axis of [0, 8]) {
      const a = matrix.elements[axis], b = -matrix.elements[axis + 2];
      const rise = (ground(x + a, z + b) - ground(x - a, z - b)) * .5;
      matrix.elements[axis + 1] = Math.max(-wide, Math.min(wide, rise));
    }
    mesh.setMatrixAt(i, matrix);
    const light = 0.71 + 0.34 * hash(seed, 7), dry = hash(seed, 8);
    mesh.setColorAt(i, colour.setRGB(light * (0.9 + 0.3 * dry), light, light * (0.9 - 0.25 * dry)));
  });
  mesh.frustumCulled = false;
  group.add(mesh, jettyShade(data, lighting));
  for (const part of group.children) {
    part.matrixAutoUpdate = false;
    part.userData.noReflect = true;
  }
  return group;
}
