import {
  BoxGeometry, Color, CylinderGeometry, Float32BufferAttribute, Group, InstancedMesh, Matrix4, MeshLambertMaterial,
  Mesh, PlaneGeometry, Quaternion, ShapeUtils, Vector2, Vector3, type BufferGeometry, type Material,
} from "three";
import { pierWidth } from "../../harbour/berths";
import { clubGround } from "../../harbour/clubs";
import type { Point } from "../../sim/math";
import type { Environment } from "../environment";
import { lump, MeshBuilder, sceneryMaterial, sceneryShader } from "../environment/build";
import { hash } from "../environment/data";
import { facadeMaterial, hipRoof, tiledRoof, wallMaterial } from "../environment/houses";
import type { Lighting } from "../environment/sun";
import { surfaceMaterial } from "../environment/surface";
import { leafMaterial, treeCard } from "../environment/trees";
import type { Quality } from "../frame";
import { onHeads, type Ground } from "./terrain";

const ROOFS = [0x865348, 0x744736, 0x544c49, 0x5c6260, 0xb1694c, 0xb7b4a5, 0x73767a, 0xa36b50];
const FACADES = [0xe6d6bb, 0xd5b186, 0xf0e9db, 0xfffffb, 0xd2b7a9, 0xc2b9ac, 0xcebeaa];
const GLASS = [0x28546d, 0x69889b, 0x244355, 0x5795a0, 0x3b566a];
const OFFICES = [0xa29183, 0x858f99, 0x7c7065, 0xb7bbbc, 0xd2bfa6, 0x627785];
const UP = new Vector3(0, 1, 0);

class Batch {
  private readonly matrices: number[] = [];
  private readonly colours: number[] = [];
  private readonly matrix = new Matrix4();
  private readonly turn = new Quaternion();
  private readonly size = new Vector3();
  private readonly position = new Vector3();
  private readonly colour = new Color();

  constructor(private geometry: BufferGeometry, private material: Material, private name: string, private reflect = true) {}

  put(x: number, y: number, z: number, w: number, h: number, d: number, angle: number, tone: number, gain = 1) {
    this.turn.setFromAxisAngle(UP, angle);
    this.matrix.compose(this.position.set(x, y, -z), this.turn, this.size.set(w, h, d));
    this.matrix.toArray(this.matrices, this.matrices.length);
    this.colour.setHex(tone).multiplyScalar(gain).toArray(this.colours, this.colours.length);
  }

  reset() {
    this.matrices.length = this.colours.length = 0;
  }

  finish(group: Group, at?: Point) {
    const count = this.matrices.length / 16;
    if (!count) return;
    // Give the frustum useful bounds. A single sphere around the harbour
    // would submit every house behind the camera to both render passes.
    const vertices = this.geometry.index?.count ?? this.geometry.attributes.position.count;
    const split = at && count * vertices > 60000;
    const parts = Array.from({ length: split ? 9 : 1 }, (): number[] => []);
    for (let i = 0; i < count; i++) {
      let part = 0;
      if (split) {
        const x = this.matrices[i * 16 + 12] - at.x, z = -this.matrices[i * 16 + 14] - at.z;
        if (x * x + z * z > 170 ** 2) part = 1 + (Math.floor(Math.atan2(x, z) * (4 / Math.PI)) & 7);
      }
      parts[part].push(i);
    }
    for (const indices of parts) {
      if (!indices.length) continue;
      const mesh = new InstancedMesh(this.geometry, this.material, indices.length);
      mesh.setColorAt(0, this.colour);
      const m = mesh.instanceMatrix.array, c = mesh.instanceColor!.array;
      for (let j = 0; j < indices.length; j++) {
        const i = indices[j];
        for (let k = 0; k < 16; k++) m[j * 16 + k] = this.matrices[i * 16 + k];
        for (let k = 0; k < 3; k++) c[j * 3 + k] = this.colours[i * 3 + k];
      }
      mesh.name = "foreshore-" + this.name;
      mesh.userData.noReflect = !this.reflect;
      mesh.matrixAutoUpdate = false;
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
    this.reset();
  }
}

// One plane per mapped edge. Filter the horizontal and vertical framing
// separately so a grazing angle can still show the bands between floors.
function towerGlass(lighting: Lighting) {
  return sceneryShader(new MeshLambertMaterial(), "harbour-glass", shader => {
    shader.uniforms.glow = { value: lighting.windowGlow };
    shader.uniforms.sunward = { value: lighting.direction };
    shader.uniforms.solarTint = { value: new Color(lighting.sunColour) };
    const varyings = "varying vec3 panel; varying vec3 reflected; varying float style;\n";
    shader.vertexShader = varyings + shader.vertexShader.replace(
      "#include <begin_vertex>", `#include <begin_vertex>
      vec3 face = (instanceMatrix * vec4(position, 1.)).xyz;
      vec2 metres = vec2(length(instanceMatrix[0].xyz), instanceMatrix[1].y);
      style = fract(metres.y * .0431 + instanceMatrix[3].y * .061);
      reflected = reflect(face - cameraPosition, normalize(instanceMatrix[2].xyz));
      panel = vec3((position.xy + .5) * max(vec2(1.), floor(metres / vec2(1.85 + 1.6 * style, 3.55))), face.y);`)
      // The upper floors sit above the strongest layer of marine haze.
      .replace("#include <fog_vertex>", `#include <fog_vertex>
      #ifdef USE_FOG
        vFogDepth *= mix(.92, .67, smoothstep(24., 180., face.y));
      #endif`);
    shader.fragmentShader = varyings + "uniform float glow; uniform vec3 sunward, solarTint;\n" + shader.fragmentShader.replace(
      "#include <color_fragment>", `#include <color_fragment>
      vec2 band = abs(fract(panel.xy) - .5);
      vec2 edge = max(vec2(.001), .54 * fwidth(panel.xy));
      vec2 sill = vec2(.37 + style * .095, .34 + .08 * style);
      vec2 mask = smoothstep(sill - edge, sill + edge, band);
      vec2 fade = smoothstep(vec2(.21), vec2(.52), edge);
      mask = mix(mask, 1. - 2. * sill, fade);
      float frame = max(mask.x, mask.y);
      float suite = fract(sin(dot(floor(panel.xy), vec2(12.89, 63.15))) * 3857.);
      float sunblind = mix(suite, .5, max(fade.x, fade.y));
      float storey = abs(fract(panel.y / (6. + floor(style * 5.))) - .5);
      float belt = smoothstep(.38, .49, storey) * (1. - smoothstep(.3, .98, edge.y));
      float glass = 1. - frame;
      vec3 ray = normalize(reflected);
      float sky = smoothstep(-.12, .27, ray.y + .034 * sin(ray.x * 27.));
      float gleam = pow(max(0., dot(ray, sunward)), 43.);
      vec3 tint = diffuseColor.rgb;
      vec3 windows = tint * (.41 + .53 * sunblind) + vec3(.007, .019, .035);
      vec3 trim = mix(tint * 1.2, vec3(.72,.71,.64), .19 + style * .54);
      diffuseColor.rgb = mix(windows, trim, frame) * (1. - .34 * belt);
      totalEmissiveRadiance += glass * (sky * vec3(.048,.102,.165) + solarTint * gleam * .62);
      totalEmissiveRadiance += glow * glass * smoothstep(.62, .76, sunblind) * vec3(.71,.43,.16);`);
  });
}

export function city(ground: Ground, lighting: Lighting) {
  const group = new Group();
  const faces = new Batch(new PlaneGeometry(), towerGlass(lighting), "towers");
  const caps = new MeshBuilder();
  for (const { x, z, outline, height, glass } of ground.chart.data.towers) {
    if (reserved(x, z)) continue;
    const y = Math.max(1, ground.height(x, z) - 6), s = hash(x, z);
    const palette = glass || s < .35 ? GLASS : OFFICES;
    const tone = palette[Math.floor(hash(z, x) * palette.length)];
    const ring: Vector2[] = [];
    for (let i = 0; i < outline.length; i += 2) ring.push(new Vector2(outline[i], outline[i + 1]));
    const roof = ShapeUtils.triangulateShape(ring, []);
    function level(inset: number, base: number, top: number) {
      const corners = ring.map(p => new Vector3(x + (p.x - x) * inset, top, -z - (p.y - z) * inset));
      for (let j = 0; j < ring.length; j++) {
        const a = corners[j], b = corners[(j + 1) % ring.length];
        const w = a.distanceTo(b);
        if (w < .01) continue;
        faces.put((a.x + b.x) / 2, (top + base) / 2, -(a.z + b.z) / 2,
          w, top - base, 1, Math.atan2(a.z - b.z, b.x - a.x), tone);
        if (height > 90 && w > 6) caps.bar(a, b, 1.15, 0xc0bfb8);
      }
      for (const [a, b, c] of roof) caps.tri(corners[a], corners[b], corners[c], 0x898c8b, UP);
    }
    const crown = s < .4 && height > 80 ? height * .09 : 0;
    level(1, y - 16, y + height - crown);
    if (crown) level(.81, y + height - crown, y + height);
    if (height > 85) {
      caps.box(new Vector3(x, y + height + 2, -z), new Vector3(8, 4, 7), s, 0x969997);
      if (s > .72) caps.bar(new Vector3(x, y + height, -z), new Vector3(x, y + height + 21, -z), 1, 0x535b65);
    }
  }
  faces.finish(group);
  const roof = new Mesh(caps.build(), sceneryMaterial());
  roof.name = "foreshore-roofs-and-crowns";
  group.add(roof);
  return group;
}

function reserved(x: number, z: number) {
  return (Math.abs(x - 4185) < 87 && Math.abs(z + 2212) < 110) ||
    (Math.abs(x - 3794) < 154 && Math.abs(z + 2625) < 88) ||
    (Math.abs(x - 10582) < 85 && Math.abs(z - 4102) < 77) ||
    (Math.abs(x - 5150) < 62 && Math.abs(z + 1965) < 52) ||
    (Math.abs(x - 3741) < 35 && Math.abs(z + 1265) < 44) ||
    (Math.abs(x - 10276) < 30 && Math.abs(z - 412) < 32) ||
    (Math.abs(x - 3753 - .466 * (z + 1676)) < 36 && Math.abs(z + 1676) < 519);
}

/** Reuse the river's materials and atlases. Each rebuild makes only new
 * instance buffers. Seed everything by map position, never by frame. */
export function districts(ground: Ground, lighting: Lighting, quality: Quality, assets?: Environment["assets"]) {
  const high = quality === "high", { chart } = ground;
  const landings = new Set<(typeof chart.data.piers)[number]>();
  for (const { stops } of chart.data.routes) {
    for (let j = 0; j < stops.length; j += 2) {
      let gap = 32;
      let chosen;
      for (const pier of chart.data.piers) {
        const [x, z, w, depth] = pier;
        if (w < 120 || depth < 35 || reserved(x, z)) continue;
        const d = Math.hypot(stops[j] - x, stops[j + 1] - z);
        if (d < gap) { gap = d; chosen = pier; }
      }
      if (chosen) landings.add(chosen);
    }
  }
  const solid = sceneryShader(new MeshLambertMaterial(), "harbour-stone");
  const woods = assets?.canopy ? leafMaterial(assets.canopy, high, assets.treeWind) : solid;
  const box = new BoxGeometry();
  const stone = lump(0, 946, .41);
  // Keep instance colour through the sandstone shader's tint patch.
  const vertices = stone.attributes.position.count;
  stone.setAttribute("color", new Float32BufferAttribute(new Float32Array(vertices * 3).fill(1), 3));
  stone.setAttribute("tint", new Float32BufferAttribute(new Float32Array(vertices).fill(1), 1));
  const rock = new Batch(stone, high ? surfaceMaterial(new MeshLambertMaterial({ vertexColors: true }), "rock") : solid, "reef", false);
  const trees = Array.from({ length: 4 }, (_, i) => new Batch(assets?.canopy ? treeCard(i, false, !high) : lump(0, i), woods, "trees"));
  const pines = new Batch(stone, solid, "pines");
  const deck = new Batch(box, solid, "wharves");
  const pile = new Batch(new CylinderGeometry(.5, .52, 1, 5, 1, true), solid, "piles", false);
  const houses = new Batch(box, assets?.facades ? facadeMaterial(assets.facades, lighting) : wallMaterial(lighting, true), "houses");
  const roofs = new Batch(hipRoof(), tiledRoof(), "roofs");
  const batches = [deck, pile, houses, roofs, rock, pines, ...trees];

  function tree(x: number, z: number, y: number, height: number, seed: number) {
    const k = Math.floor(seed * trees.length);
    const h = height * (.77 + hash(x + 31, z) * .45);
    const w = h * (.7 + .55 * hash(z, x));
    const a = hash(x, z) * Math.PI;
    if (assets?.canopy) {
      const tone = seed > .48 ? 0xe0eee7 : 0xf9f1dd;
      const gain = .68 + .43 * hash(x + 5, z);
      trees[k].put(x, y - h * .14, z, w, h, high ? w : 1, a, tone, gain);
      if (!high) trees[k].put(x, y - h * .14, z, w, h, 1, a + Math.PI / 2, tone, gain);
    } else trees[k].put(x, y + .37 * h, z, w * .44, h * .56, w * .41, a, 0x455b39, .75 + seed * .66);
  }

  return function* build(at: Point) {
    for (const batch of batches) batch.reset();
    const group = new Group(), reach = high ? 2160 : 1530;
    const distance2 = (x: number, z: number) => (x - at.x) ** 2 + (z - at.z) ** 2;
    const grid = high ? 18 : 23;
    for (let ix = Math.floor((at.x - reach) / grid); ix * grid < at.x + reach; ix++) {
      for (let iz = Math.floor((at.z - reach) / grid); iz * grid < at.z + reach; iz++) {
        const random = hash(ix, iz), seed = hash(iz, ix + 3);
        const x = (ix + random * .72) * grid, z = (iz + seed * .72) * grid;
        const d2 = distance2(x, z), home = assets ? x * x + z * z : Infinity;
        if (d2 > reach * reach || home < 1340 ** 2 || (d2 > 1450 ** 2 && random < .56) || reserved(x, z)) continue;
        const inland = -chart.distance(x, z);
        if (inland < 3 || inland < 145 && clubGround(x, z, 13)) continue;
        const kind = chart.landUse(x, z), y = ground.height(x, z, inland, kind);
        const cliff = onHeads(x, z);
        const brush = kind === 2 || kind === 7 || cliff;
        const yard = kind === 9 || kind === 6;
        if (kind === 4 || kind === 5) continue;
        // Masonry podiums and verandahs around the Quay and the Corso.
        // Leave the gardens on the east side of Bennelong Point wooded.
        const centre = x > 2950 && x < 4090 && z < -2240 && z > -4570;
        const corso = Math.abs(x - 10593) < 385 && z > 4120 && z < 4620;
        if ((centre || corso) && !brush && (kind === 1 || yard) && inland > (centre ? 14 : 26) && random > (centre ? .28 : .55)) {
          const h = (centre ? 11 : 7) + 3 * Math.floor(seed * (centre ? 6 : 4));
          const w = grid * (.8 + seed * .5), d = w * .73, a = centre ? 1.47 : .36;
          const tone = FACADES[Math.floor(seed * FACADES.length)];
          houses.put(x, y + h / 2 - 3, z, w, h + 6, d, a, tone, .88 + random * .24);
          deck.put(x, y + h + .32, z, w + .62, .64, d + .6, a, 0xbfb9af);
          if (random > .62) {
            for (let i = 3.3; i < h - 1; i += 3.6)
              deck.put(x, y + i, z, w + .76, .38, d + 1.26, a, tone);
          } else {
            deck.put(x, y + h + 1.44, z, w * .48, 1.7, d * .61, a, 0x999589);
          }
          continue;
        }
        if (x > 4130 && x < 5030 && z > -3200 && z < -2050 && inland > 8) {
          if (random > .38) tree(x, z, y - 1, 10 + 8 * seed, seed);
          continue;
        }
        const housing = kind === 1 && !cliff && inland > (corso ? 28 : 13) && random > .47;
        if (home > 1640 ** 2 && (housing || yard && inland > 18 && random > .69)) {
          const angle = .22 * Math.sin(x / 186) + .23 * Math.sin(z / 175) + (seed > .66 ? 1.57 : 0);
          const w = (yard ? 27 : 12) + 6 * seed, d = w * (.52 + .23 * hash(ix + 7, iz));
          const h = (yard ? 8 : 3.3) + Math.floor(hash(iz, ix) * (yard ? 4 : 2.7)) * 3.1;
          const base = Math.min(5, 1.5 + Math.abs(ground.height(x + 5, z) - ground.height(x - 5, z)) * .45);
          const tone = assets?.facades ? 0xf4eee2 : FACADES[Math.floor(seed * FACADES.length)];
          houses.put(x, y + (h - base) * .5, z, w, h + base, d, angle, tone, .77 + random * .22);
          roofs.put(x, y + h, z, w + .83, yard ? .71 : 1.65 + seed * 1.3, d + .93,
            angle, ROOFS[Math.floor(hash(ix, iz + 11) * ROOFS.length)]);
          continue;
        }
        if (yard || (!brush && kind !== 1 && seed < .72) || home < 1770 ** 2) continue;
        const height = cliff ? 5.6 : brush ? 17.6 : 13.4;
        tree(x, z, y - .65, height, seed);
        if (d2 < 840 ** 2 && (brush || random > .47)) {
          for (let i = 1; i <= (brush && high ? 3 : 1); i++) {
            const x2 = x + 15 * hash(ix + i, iz) - 6, z2 = z + 17 * hash(iz + i, ix) - 8;
            if (chart.distance(x2, z2) < -2 && !clubGround(x2, z2, 13)) tree(x2, z2, ground.height(x2, z2), height * (.4 + .42 * random), hash(ix - i * 3, iz));
          }
        }
      }
      if (!(ix % 5)) yield;
    }
    // Norfolk Island pines standing above the beach along Manly Cove.
    for (const [x, z] of [[10310, 4296], [10347, 4296], [10382, 4291], [10422, 4279], [10435, 4275],
      [10469, 4263], [10504, 4247], [10530, 4236], [10683, 4127], [10710, 4100], [10735, 4079]]) {
      if (distance2(x, z) > reach * reach) continue;
      const h = 21 + hash(x, z) * 12, y = ground.height(x, z) - 2;
      pile.put(x, y + h * .49, z, .62, h, .62, 0, 0x5c5241);
      for (let j = 0; j < 13; j++) {
        const w = (5.1 - .34 * j) * (.82 + .34 * hash(x, j));
        const k = y + h * (.28 + .059 * j), tone = j % 2 ? 0x254033 : 0x384c35;
        for (let i = 0; i < 3; i++) {
          pines.put(x, k + i * .38, z, w, 1.13, w * .55, i * 2.1 + j * 1.2, tone, .78 + hash(j + i, z) * .34);
        }
      }
    }
    for (const pier of chart.data.piers) {
      const [x, z, long, , mrad] = pier;
      if (distance2(x, z) > 1360 ** 2 || assets && x * x + z * z < 1300 ** 2) continue;
      const w = long / 10, d = pierWidth(pier), a = mrad / 1000;
      const deckY = d > 6 ? 1.85 : 1.18;
      const c = Math.cos(a), s = Math.sin(a);
      deck.put(x, deckY, z, w, .52, d, a, 0x766555);
      deck.put(x, deckY + .29, z, w + .14, .09, d + .1, a, 0xbcb1a0);
      if (landings.has(pier)) {
        const l = Math.min(31, w * .76), span = Math.min(7.8, d * .88);
        deck.put(x, deckY + 4.26, z, l, .44, span, a, 0x526669);
        deck.put(x, deckY + 4.56, z, l, .27, span * .73, a, 0xd8dfd8);
        deck.put(x, deckY + 2, z, l * .48, 3.32, .25, a, 0x40555b);
        for (const side of [-1, 1]) for (let i = -2; i <= 2; i++) {
          const along = l * .21 * i, across = span * side * .39;
          deck.put(x + along * c - across * s, deckY + 2.14, z + along * s + across * c, .22, 3.95, .22, a, 0xece6d9);
        }
      }
      if (distance2(x, z) > (high ? 840 : 580) ** 2) continue;
      const count = Math.max(1, Math.floor(w / 6));
      for (let i = 0; i <= count; i++) for (const side of [-1, 1]) {
        const along = w * .48 * (i * 2 / count - 1), across = side * d * .45;
        const px = x + along * c - across * s, pz = z + along * s + across * c;
        pile.put(px, .2, pz, .42, 3.8, .42, a, 0x483d31);
        if (d > 4) pile.put(px, 2.25, pz, .47, .46, .47, a, 0xdcd6bc);
      }
    }
    yield;
    // Break the clean grid edge with sandstone shelves and talus. The
    // edge of the chart at sea has water on both sides and grows no rock.
    for (const ring of chart.data.rings) {
      for (let i = 2; i < ring.length; i += 2) {
        const x0 = ring[i - 2], z0 = ring[i - 1], dx = ring[i] - x0, dz = ring[i + 1] - z0;
        if (distance2(x0, z0) > (high ? 845 : 605) ** 2 || assets && x0 * x0 + z0 * z0 < 914 ** 2) continue;
        const length = Math.hypot(dx, dz);
        const count = Math.ceil(length / (high ? 4 : 7));
        for (let j = 0; j < count; j++) {
          const x = x0 + dx * j / count, z = z0 + dz * j / count;
          if (Math.abs(chart.distance(x, z)) > 3 || reserved(x, z) || clubGround(x, z, 2)) continue;
          const kind = chart.landUse(x, z);
          if ([4, 6, 9].includes(kind)) continue;
          const a = Math.atan2(dz, dx);
          const side = chart.distance(x - Math.sin(a) * 5, z + Math.cos(a) * 5) < 0 ? 1 : -1;
          const inlandX = -Math.sin(a) * side, inlandZ = Math.cos(a) * side;
          const v = hash(x, z), w = hash(z, x);
          rock.put(x + inlandX * 1.55, v * .83, z + inlandZ * 1.55, 2.1 + 3.6 * w, .52 + v, 1.74 + v,
            a + (v - .5) * .62, 0x82725d, .84 + w * .3);
          const cliff = onHeads(x, z);
          if (!cliff && v < .72 && distance2(x, z) < 630 ** 2) {
            const bx = x + inlandX * (7 + 5 * w), bz = z + inlandZ * (7 + 5 * w);
            if (chart.distance(bx, bz) < -4 && chart.landUse(bx, bz) !== 4 && !clubGround(bx, bz, 6)) tree(bx, bz, ground.height(bx, bz), 2.2 + 4 * w, v);
          }
        }
      }
      yield;
    }
    for (const batch of batches) { batch.finish(group, at); yield; }
    return group;
  };
}
