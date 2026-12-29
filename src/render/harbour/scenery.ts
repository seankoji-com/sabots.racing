import {
  BoxGeometry, Color, CylinderGeometry, Float32BufferAttribute, Group, MeshLambertMaterial,
  Mesh, PlaneGeometry, ShapeUtils, Vector2, Vector3,
} from "three";
import { pierWidth, QUAY } from "../../harbour/berths";
import type { Point } from "../../sim/math";
import type { Environment } from "../environment";
import { lump, MeshBuilder, sceneryMaterial, sceneryShader } from "../environment/build";
import { hash } from "../environment/data";
import { clubGround } from "../../harbour/clubs";
import { facadeMaterial, hipRoof, houseBase, streetFronts, tiledRoof, wallMaterial } from "../environment/houses";
import type { Lighting } from "../environment/sun";
import { surfaceMaterial } from "../environment/surface";
import { groveMaterial, treeCard } from "../environment/trees";
import type { Quality } from "../frame";
import { nearClub, onHeads, type Ground } from "./terrain";
import { Batch } from "./batch";
import { CANVAS, foreshore } from "./foreshore";
import { boatshed, parasol, passengers, tender } from "./shore-models";
import { builtSite, specialPier } from "./precincts";

const ROOFS = [0x865348, 0x744736, 0x544c49, 0x5c6260, 0xb1694c, 0xb7b4a5, 0x73767a, 0xa36b50];
const FACADES = [0xe6d6bb, 0xd5b186, 0xf0e9db, 0xfffffb, 0xd2b7a9, 0xc2b9ac, 0xcebeaa];
const GLASS = [0x28546d, 0x69889b, 0x244355, 0x5795a0, 0x3b566a];
const OFFICES = [0xa29183, 0x858f99, 0x7c7065, 0xb7bbbc, 0xd2bfa6, 0x627785];
const UP = new Vector3(0, 1, 0);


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
  // Let terrain and solid buildings mask the glass behind them before
  // doing any per-window work.
  const faces = new Batch(new PlaneGeometry(), towerGlass(lighting), "towers", true, .6);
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
  // The skyline is installed once, at chart load.
  for (const _ of faces.finish(group)) { /* Install the fixed skyline in full. */ }
  const roof = new Mesh(caps.build(), sceneryMaterial());
  roof.renderOrder = .6;
  roof.name = "foreshore-roofs-and-crowns";
  group.add(roof);
  return group;
}

function reserved(x: number, z: number) {
  return builtSite(x, z) || (Math.abs(x - 4185) < 87 && Math.abs(z + 2212) < 110) ||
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
  const elevation = (x: number, z: number) => ground.height(x, z);
  const high = quality === "high", { chart } = ground;
  const piers = chart.data.piers;
  const landings = new Set<(typeof chart.data.piers)[number]>();
  // The chart's scheduled runs end at Rydalmere. Keep a shelter on the
  // upper river terminal as well, where the player can still sail.
  for (const pier of piers) if (pier[0] === -14736 && pier[1] === 2601) landings.add(pier);
  for (const { stops } of chart.data.routes) {
    for (let j = 0; j < stops.length; j += 2) {
      let gap = 32;
      let chosen;
      for (const pier of piers) {
        const [x, z, w, depth] = pier;
        if (w < 120 || depth < 35 || reserved(x, z) || clubGround(x, z, 12)) continue;
        const d = Math.hypot(stops[j] - x, stops[j + 1] - z);
        if (d < gap) { gap = d; chosen = pier; }
      }
      if (chosen) landings.add(chosen);
    }
  }
  const solid = sceneryShader(new MeshLambertMaterial(), "harbour-stone");
  const woods = assets?.canopy ? groveMaterial(assets.canopy, high, false, assets.treeWind) : solid;
  const box = new BoxGeometry();
  const stone = lump(0, 946, .41);
  // Keep instance colour through the sandstone shader's tint patch.
  const vertices = stone.attributes.position.count;
  stone.setAttribute("color", new Float32BufferAttribute(new Float32Array(vertices * 3).fill(1), 3));
  stone.setAttribute("tint", new Float32BufferAttribute(new Float32Array(vertices).fill(1), 1));
  const rock = new Batch(stone, high ? surfaceMaterial(new MeshLambertMaterial({ vertexColors: true }), "rock") : solid, "reef", false);
  const trees = [new Batch(assets?.canopy ? treeCard(0, false, true) : lump(0, 1), woods, "trees", true, .7)];
  if (assets?.canopy && assets.spires)
    trees.push(new Batch(treeCard(4, false, true), groveMaterial(assets.spires, high, true, assets.treeWind), "trees", true, .7));
  const painted = sceneryMaterial({ tinted: true, doubleSided: true });
  const sheds = new Batch(boatshed(high), painted, "boat-sheds");
  const umbrellas = new Batch(parasol(high), painted, "beach-chairs", false);
  const tenders = new Batch(tender(), painted, "dinghies", false);
  const people = new Batch(passengers(), painted, "passengers", false);
  const wall = new Batch(box, high ? surfaceMaterial(new MeshLambertMaterial(), "masonry") : solid, "sea-walls", false);
  const trim = new Batch(box, solid, "balconies", false);
  const deck = new Batch(box, solid, "wharves");
  const pile = new Batch(new CylinderGeometry(.5, .52, 1, 5, 1, true), solid, "piles", false);
  const facades = assets?.facades ? facadeMaterial(assets.facades, lighting) : wallMaterial(lighting, true);
  const houses = new Batch(streetFronts(facades), facades, "houses", true, .55);
  const roofs = new Batch(hipRoof(), tiledRoof(), "roofs");
  const batches = [deck, pile, houses, roofs, trim, wall, rock, sheds, umbrellas, tenders, people, ...trees];
  const shore = foreshore(ground, high, reserved, { deck, pile, rock, wall, sheds, umbrellas, tenders, tree });
  const aspect = [1, 1, 1, 1, .55, .44, .69, .32];

  function tree(x: number, z: number, y: number, height: number, seed: number, tile = Math.floor(seed * 3)) {
    if (nearClub(x, z) && clubGround(x, z, height * .65)) return;
    const k = tile < 4 || trees.length > 1 ? tile : 1;
    const batch = trees[k >> 2];
    const h = height * (.78 + hash(x + 31, z) * .43);
    const w = h * aspect[k] * (.81 + .39 * hash(z, x));
    if (assets?.canopy) {
      const tone = seed > .48 ? 0xe0eee7 : 0xf9f1dd;
      const gain = .72 + .43 * hash(x + 5, z);
      // The shader turns one card to the camera. Z scale selects the species.
      batch.put(x, y - h * .085, z, w, h, 2 + (k & 3), 0, tone, gain);
    } else batch.put(x, y + .37 * h, z, w * .44, h * .56, w * .41, seed * 3, 0x455b39, .75 + seed * .66);
  }

  return function* build(at: Point) {
    for (const batch of batches) batch.reset();
    const group = new Group(), reach = high ? 2160 : 1530;
    group.name = "harbour-district";
    const distance2 = (x: number, z: number) => (x - at.x) ** 2 + (z - at.z) ** 2;
    const grid = high ? 18 : 23;
    for (let ix = Math.floor((at.x - reach) / grid); ix * grid < at.x + reach; ix++) {
      for (let iz = Math.floor((at.z - reach) / grid); iz * grid < at.z + reach; iz++) {
        const random = hash(ix, iz), seed = hash(iz, ix + 3);
        const x = (ix + random * .72) * grid, z = (iz + seed * .72) * grid;
        const d2 = distance2(x, z), home = assets ? x * x + z * z : Infinity;
        if (d2 > reach * reach || home < 805 ** 2 || (d2 > 1450 ** 2 && random < .56) || reserved(x, z)) continue;
        const inland = -chart.distance(x, z);
        if (inland < 3 || (inland < 145 && nearClub(x, z) && clubGround(x, z, 13))) continue;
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
          if (d2 > 530 ** 2) continue;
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
        const housing = kind === 1 && !cliff && inland > (corso ? 28 : 13) && random > .43;
        if (home > 1640 ** 2 && (housing || yard && inland > 22 && random > .69)) {
          const seed2 = hash(ix + 7, iz);
          const balmain = x > 380 && x < 2840 && z < -1000 && z > -3060;
          const east = x > 5850 && z < -1500;
          const apartments = !yard && (corso || x > 3410 && x < 5620 && z > -1590 && z < 170
            || x > 5970 && x < 7630 && z < -2960) && seed2 > (corso ? .69 : .865);
          const villa = !yard && !apartments && !balmain && inland < 61 && seed2 < (east ? .48 : .24);
          // Turn harbour-facing verandahs with the contour. The streets
          // further up the hill follow a looser, stepped rectangular grid.
          const angle = inland < 57 && !yard ? Math.atan2(
            chart.distance(x + 4, z) - chart.distance(x - 4, z),
            chart.distance(x, z - 4) - chart.distance(x, z + 4))
            : .22 * Math.sin(x / 186) + .23 * Math.sin(z / 175) + (seed > .66 ? 1.57 : 0);
          const w = (yard ? 25 : apartments ? 16 : balmain ? 10 : 12) + 5 * seed;
          const d = w * (.57 + .2 * seed2), floors = apartments ? 4 + Math.floor(seed * 6) : 1 + Math.floor(hash(iz, ix) * 2.65);
          const h = yard ? 8 + seed2 * 8 : villa ? 6.6 + 3 * Math.floor(seed * 2) : floors * 3.12;
          const base = d2 < 500 ** 2 ? y - houseBase(elevation, x, z, w, d, angle, y)
            : Math.min(8, 2.3 + Math.abs(chart.elevation(x + 7, z) - chart.elevation(x - 7, z)) * .65);
          const pale = apartments || villa;
          const tone = pale ? 0xfffff9 : balmain && seed < .48 ? 0xdba994 :
            assets?.facades ? 0xf4eee2 : FACADES[Math.floor(seed * FACADES.length)];
          houses.put(x, y + (h - base) * .5, z, w, h + base, d, angle, tone, .78 + random * .22);
          if (pale) {
            deck.put(x, y + h + .25, z, w + .99, .51, d + 1.3, angle, 0xeae4da);
            if (d2 < 860 ** 2) {
              if (villa) {
                deck.put(x, y + h + 1.61, z, w * .62, 2.32, d * .64, angle, 0x486577);
                trim.put(x, y + h + 2.87, z, w * .72, .29, d * .81, angle, 0xf6f3ea);
              }
              for (let k = 3.12; k < h - .55; k += 3.12) {
                trim.put(x, y + k, z, w + .64, .39, d + 2.91, angle, 0xf0e8db);
              }
            }
          } else {
            roofs.put(x, y + h, z, w + .83, yard ? 1.1 : 1.65 + seed * 1.3, d + .93, angle,
              yard ? 0x9a9e99 : balmain ? ROOFS[Math.floor(seed * 4)] : ROOFS[Math.floor(hash(ix, iz + 11) * ROOFS.length)]);
            if (!yard && d2 < 485 ** 2 && (balmain || seed < .32))
              trim.put(x + .3 * w * Math.cos(angle), y + h + 1.55, z + .3 * w * Math.sin(angle), 1.22, 3.37, .91, angle, 0x9e6043);
          }
          continue;
        }
        if (yard || (!brush && kind !== 1 && seed < .57) || (home < 1640 ** 2 && !brush && random < .47)) continue;
        const height = cliff ? 5.6 : brush ? 18.6 : 14.4;
        const tile = brush ? (seed < .17 ? 5 : seed < .57 ? 0 : 1) :
          seed < .055 ? 3 : seed < .105 ? 6 : seed > .976 ? 7 : Math.floor(seed * 3);
        tree(x, z, y - .65, height, seed, tile);
        if (d2 < 840 ** 2 && (brush || random > .47)) {
          for (let i = 1; i <= (brush && high ? 3 : 1); i++) {
            const x2 = x + 15 * hash(ix + i, iz) - 6, z2 = z + 17 * hash(iz + i, ix) - 8;
            if (chart.distance(x2, z2) < -2) tree(x2, z2, ground.height(x2, z2), height * (.4 + .42 * random), hash(ix - i * 3, iz));
          }
        }
      }
      if (!(ix % 5)) yield;
    }
    // The narrow wooded strip below Bay Street runs behind the squadron
    // between the houses and the public landing. Keep the slipway clear.
    if (distance2(1150, 367) < 880 ** 2 && assets?.canopy) {
      for (const [x, z, size] of [[1134, 397, 13], [1139, 389, 9], [1148, 383, 12], [1155, 390, 16],
        [1141, 403, 16], [1151, 412, 17], [1164, 382, 14], [1166, 373, 12], [1171, 372, 10],
        [1170, 360, 14], [1163, 359, 12], [1171, 354, 11], [1182, 350, 18], [1190, 353, 9],
        [1183, 394, 13], [1180, 405, 16], [1191, 397, 17], [1167, 407, 14]]) {
        tree(x, z, ground.height(x, z) - .8, size, hash(x, z));
      }
    }
    if (distance2(-8262, 100) < 1430 ** 2) {
      for (let i = 0; i < 22; i++) {
        const x = (i % 2 ? -8257 : -8267) + 3.2 * (hash(i, 42) - .5);
        tree(x, 86 + 1.46 * i, .85, 4.9 + 3.95 * hash(i, 7), hash(i, 3), i % 3 ? 5 : 1);
      }
    }
    // Keep the tent platforms and guy lines clear. The trees on the
    // lower lawn sit behind the tents, between the canvas and the cut.
    if (distance2(213, -1009) < reach * reach) {
      for (const [x, z, h, tile] of [[113, -1003, 15, 0], [151, -1032, 21, 0], [154, -1037, 13, 1],
        [205, -1026, 13, 1], [248, -1017, 14, 3], [270, -1022, 21, 0], [297, -987, 14, 0]])
        tree(x, z, ground.height(x, z) - .38, h, hash(x, z), tile);
    }
    // Figs on Goat Island, the quarry lip and the railway cutting
    // behind the rides. Leave breaks for the roofs and winding gear.
    for (const [cx, cz, dx, dz, n] of [[2329, -1690, 11, -2, 7], [2375, -1749, 3, -8, 6],
      [101, -1088, 14, 1.8, 17], [3786, -1110, -3, -10, 9], [3787, -1221, -2, -9, 7]]) {
      if (distance2(cx, cz) > reach * reach) continue;
      for (let i = 0; i < n; i++) {
        const seed = hash(cx, i), x = cx + i * dx + 3 * seed, z = cz + i * dz + 2 * hash(cz, i);
        if (seed < .22 || chart.distance(x, z) > -5) continue;
        tree(x, z, ground.height(x, z) - .41, 8 + seed * 6, seed, i % 2);
      }
    }
    // Lines of pines on the island and above the park's picnic lawn.
    for (const [x, z, dx, dz, n] of [[-306, -1681, 9, 9, 6], [-4840, -556, 14, -5, 5], [-4727, -564, 7, 1, 6]]) {
      if (distance2(x, z) > reach * reach) continue;
      for (let i = 0; i < n; i++) {
        const u = x + dx * i, v = z + dz * i;
        if (chart.distance(u, v) < -4) tree(u, v, ground.height(u, v), 17 + hash(u, v) * 5, hash(v, u), 4);
      }
    }
    // Norfolk Island pines standing above the beach along Manly Cove.
    for (const [x, z] of [[10310, 4296], [10347, 4296], [10382, 4291], [10422, 4279], [10435, 4275],
      [10469, 4263], [10504, 4247], [10530, 4236], [10683, 4127], [10710, 4100], [10735, 4079]]) {
      if (distance2(x, z) > reach * reach) continue;
      tree(x, z, ground.height(x, z), 22 + hash(x, z) * 8, hash(z, x), 4);
    }
    // Small groups on the concourse, at the ferry gates and on the
    // foreshore. They all draw in the same batch as the landing queues.
    function visitors(x: number, z: number, y: number, a: number) {
      if (distance2(x, z) > (high ? 355 : 255) ** 2) return;
      const v = hash(x, z), h = .86 + hash(z, x) * .22;
      people.put(x, y, z, .9 + .25 * v, h, 1, a + v - .5, CANVAS[Math.floor(v * CANVAS.length)]);
    }
    if (distance2(3804, -2580) < 516 ** 2) {
      for (const [n, x, z, heading] of QUAY) {
        const a = heading * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
        for (let i = 0; i < (high ? 6 : 3); i++) {
          const u = (i % 2 ? -4.1 : 4.1) + hash(i, n) - .5, along = 2.7 + i * 4.1 + 3.4 * hash(n, i);
          visitors(x + u * c - along * s, z - u * s - along * c, 2.07, Math.PI - a);
        }
      }
    }
    for (const [x, z, y, heading, width, count] of [
      [3731.8, -2341.45, 2.62, 9, 169, 9], [3740, -1293, 3.19, 141, 27, 5],
      [3758.4, -1307.35, 3.18, 141, 10, 4],
      [4196.9, -2136.94, 4, 99, 71, 9], [8611.6, -3652.1, .95, -25.62, 6, 2],
      [207, -991, 2.32, 81, 143, 6], [7591, 1541, 3.73, 78, 55, 3],
      [10336.22, -633.86, 2.72, 19, 33, 4], [10335.5, -712.45, 1.46, -3, 16, 3],
      [-4816, -551, 16.16, 106, 17, 3], [2328, -1748, 2.81, -6, 15, 2],
    ]) {
      const a = heading * Math.PI / 180;
      if (distance2(x, z) > 480 ** 2) continue;
      for (let i = 0; i < count; i++) {
        const d = width * ((i + .75 * hash(i, x)) / count - .5);
        visitors(x + d * Math.sin(a), z + d * Math.cos(a), y, 1.57 - a);
      }
    }
    yield;
    for (let j = 0; j < piers.length; j++) {
      if (j && !(j % 512)) yield;
      const pier = piers[j];
      const [x, z, long, , mrad] = pier;
      const riverPiers = high ? 900 : 800; // Reach of addJetties in the detailed club scene.
      if (distance2(x, z) > 1360 ** 2 || specialPier(x, z) || (assets && x * x + z * z < riverPiers ** 2)) continue;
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
        if (distance2(x, z) < 420 ** 2) {
          for (const side of [-1, 1]) {
            const offset = side * span * .23;
            visitors(x - s * offset, z + c * offset, deckY + .34, a + side * 1.5);
          }
          deck.put(x + c * l * .33, deckY + 3.48, z + s * l * .33, l * .12, .84, .2, a, 0x25814b);
        }
        for (const side of [-1, 1]) for (let i = -2; i <= 2; i++) {
          const along = l * .21 * i, across = span * side * .39;
          deck.put(x + along * c - across * s, deckY + 2.14, z + along * s + across * c, .22, 3.95, .22, a, 0xece6d9);
        }
      } else if (d > 2.55 && w > 14 && hash(x, z) > .88 && !reserved(x, z)) {
        visitors(x, z, deckY + .34, a);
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
    yield* shore(at);
    for (const batch of batches) yield* batch.finish(group, at);
    return group;
  };
}
