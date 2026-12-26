// What breaks up the ground close to the water, on high quality: clumps of long grass on the slopes, and the shade the
// jetties throw on the river. One draw call each.
import {
  BufferGeometry, CanvasTexture, Color, DoubleSide, Float32BufferAttribute, Group, InstancedMesh, LinearMipmapLinearFilter, Matrix4, Mesh,
  MeshBasicMaterial, MeshLambertMaterial, Quaternion, SRGBColorSpace, Vector3,
} from "three";
import { sceneryShader } from "./build";
import { clubLayout } from "./club-layout";
import { hash, type EnvironmentData } from "./data";
import { jettyAccess } from "./jetties";
import type { Lighting } from "./sun";
import type { GroundShade } from "./surface";

/** Metres between the places a clump might stand, and how far from the middle of the course any do. */
const SPACING = 1.7, REACH = 210;
/** Height of a jetty's deck, as ./jetties.ts builds it, and of the shade above the still river. */
const DECK = 1.35, SHADE_HEIGHT = 0.07;

/** A mat rush seen side-on. New spears stand upright, old leaves spill back over
 * the sides. Taper and light each blade from the shaded heart to its sunlit bend. */
function blades() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  // The two crossed faces carry different sprays.
  spray(ctx, 0);
  ctx.translate(256, 0);
  spray(ctx, 283);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  return texture;
}

function spray(ctx: CanvasRenderingContext2D, seed: number) {
  for (let i = seed; i < seed + 230; i++) {
    const side = 2 * hash(i, 1) - 1, spread = Math.abs(side);
    const root = 128 + 26 * side + 24 * (hash(i, 2) - .5);
    const lean = 78 * side + 22 * (hash(i, 3) - .5);
    const head = i % 41 === 0 && spread < .63;
    const high = (head ? 116 : 64 + 57 * hash(i, 4)) * (1 - .34 * spread ** 2);
    const sag = head ? .08 : .07 + (.54 + .42 * hash(i, 5)) * spread;
    const tip = Math.max(3, Math.min(253, root + lean)), y = 128 - high * (1 - sag);
    const elbow = root + .64 * lean, bend = 128 - high * 1.21;
    const straw = hash(i, 6) < .105 || head;
    const hue = straw ? 43 + 9 * hash(i, 7) : 70 + 46 * hash(i, 7);
    const light = (straw ? 36 : 22) + 21 * hash(i, 8) - 6 * spread;
    const gradient = ctx.createLinearGradient(0, 128, 0, 128 - high * .76);
    gradient.addColorStop(0, "rgb(38,43,18)");
    gradient.addColorStop(.58, `hsl(${hue} 31% ${light}%)`);
    gradient.addColorStop(1, `hsl(${hue - 6} 26% ${light + 8}%)`);
    ctx.fillStyle = gradient;
    const w = head ? .85 : .93 + 1.7 * hash(i, 9);
    ctx.beginPath();
    ctx.moveTo(root - w, 128);
    ctx.bezierCurveTo(root - w + .15 * lean, 128 - high * .6, elbow - .6 * w, bend - w, tip, y);
    ctx.bezierCurveTo(elbow + .6 * w, bend + w, root + w + .16 * lean, 128 - high * .6, root + w, 128);
    ctx.fill();
    if (head) {
      // Carry the stem all the way up into the seeds, even in the smaller mips.
      ctx.strokeStyle = gradient;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(root, 128);
      ctx.quadraticCurveTo(root + .18 * lean, 128 - high * .69, tip, y);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(tip, y, 1.68, 5, .014 * lean, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** Two cards crossed, a metre high and two wide, lit as the ground they stand on. */
function clump() {
  const position: number[] = [], uv: number[] = [], normal: number[] = [];
  for (const [x, z] of [[1, 0], [0.2, 1]]) {
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
      position.push((u * 2 - 1) * x, v, (u * 2 - 1) * z);
      uv.push((u + z) / 2, v);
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
  const { onSlip, along, front, deckSide, stairF } = clubLayout(data);
  const place = (x: number, z: number, seed: number) => {
    if (Math.hypot(x, z) > REACH || !nearWater(x, z)) return;
    const y = ground(x, z);
    if (y < 1.1 || path(x, z, .3) || onSlip(x, z, .66) || houses.some(([hx, hz, clear]) => Math.hypot(x - hx, z - hz) < clear)) return;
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
    if (drift > .5) {
      place(x + spread * Math.cos(angle), z + spread * Math.sin(angle), seed + 9127);
      if (drift > .85) place(x + .61 * Math.cos(angle + 2.1), z + .61 * Math.sin(angle + 2.1), seed + 313);
    }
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
  // Narrow runs of grass follow the break of slope on either side of the path.
  for (const side of [-1, 1]) for (let i = 0; i < 34; i++) {
    const seed = 5827 + side * (i + 1);
    const d = 5.6 + 5.3 * hash(seed, 11);
    const f = stairF + side * (1.46 + 1.64 * hash(seed, 12) ** 2 + .41 * Math.sin(2.5 * d));
    place(club.x + f * front.x - deckSide * d * along.x, club.z + f * front.y - deckSide * d * along.y, seed);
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

export function createTufts(
  data: EnvironmentData, lighting: Lighting, nearWater: (x: number, z: number) => boolean,
  ground: (x: number, z: number) => number, shade: GroundShade,
) {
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
      vec2 texels = fwidth(vMapUv * vec2(512.0, 128.0));
      diffuseColor.a *= 1.0 + .115 * clamp(log2(max(texels.x, texels.y)), 0.0, 3.0);
      // Dark at the roots, where the light does not reach.
      diffuseColor.rgb *= mix(.67, 1.0, smoothstep(.14, .65, vMapUv.y));`);
  });
  const mesh = new InstancedMesh(clump(), material, places.length);
  mesh.name = "ground-tufts";
  const matrix = new Matrix4(), at = new Vector3(), size = new Vector3(), turn = new Quaternion(), up = new Vector3(0, 1, 0), colour = new Color();
  places.forEach(({ x, y, z, seed }, i) => {
    const tall = .19 + .68 * hash(seed, 4) ** 2, wide = tall * (.9 + .66 * hash(seed, 5));
    shade.press(x, z, .37 + .85 * wide);
    matrix.compose(at.set(x, y - Math.min(.105, .19 * tall), -z), turn.setFromAxisAngle(up, hash(seed, 6) * Math.PI * 2), size.set(wide, tall, wide));
    // Follow the slope, keeping both crossed sprays rooted on the downhill side.
    for (const axis of [0, 8]) {
      const a = matrix.elements[axis], b = -matrix.elements[axis + 2];
      const rise = (ground(x + a, z + b) - ground(x - a, z - b)) * .5;
      matrix.elements[axis + 1] = Math.max(-wide, Math.min(wide, rise));
    }
    mesh.setMatrixAt(i, matrix);
    const light = 0.71 + 0.34 * hash(seed, 7), dry = hash(seed, 8);
    mesh.setColorAt(i, colour.setRGB(light * (.78 + .42 * dry), light, light * (1.02 - .36 * dry)));
  });
  mesh.frustumCulled = false;
  group.add(mesh, jettyShade(data, lighting));
  for (const part of group.children) {
    part.matrixAutoUpdate = false;
    part.userData.noReflect = true;
  }
  return group;
}
