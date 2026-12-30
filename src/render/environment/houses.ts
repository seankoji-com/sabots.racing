// Houses on the slopes: one instanced box per building for the walls and one hipped roof, sized
// from the baked footprints. Windows are drawn in the wall shader on a storey grid, so two draw
// calls cover every building however many there are.
import {
  BoxGeometry, Color, Group, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial, Quaternion, Vector3,
  SRGBColorSpace, type Texture,
} from "three";
import { clubGround } from "../../harbour/clubs";
import type { Quality } from "../frame";
import { MeshBuilder, sceneryMaterial, sceneryShader, tintPatch } from "./build";
import { hash, type EnvironmentData } from "./data";
import type { Lighting } from "./sun";

/** Wall colours by style: cream render, red brick, white, sandstone, grey, pale weatherboard. */
const WALLS = [0xe2d6b6, 0xa2604a, 0xe9e5db, 0xc8b08a, 0xa5a39b, 0xdadfd7];
/** Roof colours by style: terracotta tile, dark tile, slate, flat membrane, pale metal. */
const ROOFS = [0xb0603c, 0x80503e, 0x62676a, 0xb4b2a9, 0xa4abad];
const FLAT = 3;
const METAL = 4;

/** Unit hipped roof: base ±0.5 in x and z, ridge along x at height 1. */
export function hipRoof(soffit = true) {
  const builder = new MeshBuilder();
  const inset = 0.27;
  const corner = (x: number, z: number) => new Vector3(x * 0.5, 0, z * 0.5);
  const ridgeA = new Vector3(-(0.5 - inset), 1, 0);
  const ridgeB = new Vector3(0.5 - inset, 1, 0);
  const white = 0xffffff;
  builder.tint = 1;
  builder.quad(corner(-1, 1), corner(1, 1), ridgeB, ridgeA, white, new Vector3(0, 1, 1));
  builder.quad(corner(1, -1), corner(-1, -1), ridgeA, ridgeB, white, new Vector3(0, 1, -1));
  builder.tri(corner(1, 1), corner(1, -1), ridgeB, white, new Vector3(1, 1, 0));
  builder.tri(corner(-1, -1), corner(-1, 1), ridgeA, white, new Vector3(-1, 1, 0));
  if (soffit) builder.quad(corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1), 0x9a958c, new Vector3(0, -1, 0));
  return builder.build();
}

// Only two of a house's walls ever face the eye. Turn each of the two
// positive faces through 180° when looking from the other side. This keeps
// the actual corners, joinery and shading, including in the mirror. The
// roof closes the top and the base is buried in the hillside. On a solid
// block (a jetty, parapet or cap), use one more face for its top OR bottom.
export function streetFronts(material: MeshLambertMaterial, solid = false) {
  const walls = new BoxGeometry();
  const n = walls.attributes.normal;
  walls.setIndex(Array.from(walls.index!.array).filter(i => n.getX(i) > 0 || n.getZ(i) > 0 || (solid && n.getY(i) > 0)));
  const base = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + (solid ? "-block" : "-street");
  material.onBeforeCompile = (shader, renderer) => {
    base.call(material, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace("#include <beginnormal_vertex>", `#include <beginnormal_vertex>
        vec3 towardEye = cameraPosition - modelMatrix[3].xyz - instanceMatrix[3].xyz;
        float sideOfHouse = dot(mat3(instanceMatrix) * normal, towardEye) < 0.0 ? -1.0 : 1.0;
        objectNormal *= sideOfHouse;`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        ${solid ? "if (normal.y > .5) transformed.yz *= sideOfHouse; else" : ""}
        transformed.xz *= sideOfHouse;`);
  };
  return walls;
}

export function wallMaterial(lighting: Lighting, study: boolean) {
  return sceneryShader(new MeshLambertMaterial(), study ? "river-walls" : "house-walls", (shader) => {
    if (study) shader.defines = { ...shader.defines, RIVER_WALLS: 1 };
    shader.uniforms.windowGlow = { get value() { return lighting.windowGlow; } };
    shader.vertexShader = "varying vec3 vWall;\nvarying float vHouse;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
       // Wall coordinates in metres: along the wall and up it. Roof-facing faces are flagged in z.
       vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
       float along = abs(normal.x) > 0.5 ? position.z * size.z : position.x * size.x;
       vWall = vec3(along, (position.y + 0.5) * size.y, abs(normal.y));
       vHouse = fract(instanceMatrix[3].x * 0.137 + instanceMatrix[3].z * 0.291);`,
    );
    shader.fragmentShader = "uniform float windowGlow;\nvarying vec3 vWall;\nvarying float vHouse;\n" + shader.fragmentShader.replace(
      "#include <color_fragment>",
      `#include <color_fragment>
       // Windows on a 3.1 m bay and 3 m storey grid, fading out where a bay is under two pixels.
       vec2 bay = vec2(vWall.x / 3.1 + 0.5, vWall.y / 3.0);
       vec2 inBay = fract(bay);
       vec2 edge = fwidth(bay) * 1.5;
       float pane = smoothstep(0.24 - edge.x, 0.24 + edge.x, inBay.x) * smoothstep(0.76 + edge.x, 0.76 - edge.x, inBay.x)
         * smoothstep(0.3 - edge.y, 0.3 + edge.y, inBay.y) * smoothstep(0.8 + edge.y, 0.8 - edge.y, inBay.y);
       pane *= (1.0 - vWall.z) * (1.0 - smoothstep(0.25, 0.5, max(edge.x, edge.y)));
       float lit = step(0.62, fract(sin(dot(floor(bay) + vHouse * 31.0, vec2(12.9898, 78.233))) * 43758.5453));
       #ifdef RIVER_WALLS
         // Recessed glazing, white joinery and alternating strips of weatherboard.
         bay.x *= .76 + .47 * vHouse;
         inBay = fract(bay);
         vec2 border = abs(inBay - vec2(.5, .52));
         vec2 aa = max(fwidth(bay) * .52, vec2(.001));
         vec2 size = vec2(.28 + .11 * vHouse, .31);
         vec2 outer = 1.0 - smoothstep(size - aa, size + aa, border);
         vec2 inner = 1.0 - smoothstep(size - .038 - aa, size - .038 + aa, border);
         float detail = (1.0 - vWall.z) * (1.0 - smoothstep(.2, .5, max(aa.x, aa.y)));
         float mullion = smoothstep(.012 - aa.x, .012 + aa.x, border.x);
         float boards = .87 + .13 * sin(vWall.y * 30.0) * (1.0 - smoothstep(.025, .10, aa.y));
         diffuseColor.rgb *= mix(1.0, boards * (.72 + .28 * smoothstep(.0,.2,1.0-inBay.y)), detail);
         diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.83,.8,.72), outer.x * outer.y * detail);
         pane = inner.x * inner.y * detail * mullion;
         vec3 glass = mix(vec3(.017,.028,.035), vec3(.14,.21,.27), inBay.y * (.36 + lit * .64));
         diffuseColor.rgb = mix(diffuseColor.rgb, glass, pane);
       #else
         diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.07, 0.10, 0.13), pane * 0.86);
       #endif
       float glow = pane * lit * windowGlow;`,
    ).replace(
      "#include <emissivemap_fragment>",
      `#include <emissivemap_fragment>
       totalEmissiveRadiance += glow * vec3(1.0, 0.66, 0.3) * 1.6;`,
    );
  });
}

/** Sixteen elevations per district in an 8×8 atlas, counted from the
 * upper left. The Unity bake uses the same addresses as the river shader.
 * Neighbours vary, but the front, back and ends of a house agree. */
export function riverFrontage(x: number, south: number) {
  const key = Math.floor(x * 2) * 17519 + Math.floor(south * 2) * 28927;
  const address = (key ^ (key >> 7)) & 255;
  const family = address < 128 ? 0 : address < 192 ? 16 : 32;
  return family + (address & 15);
}

export function facadeMaterial(atlas: Texture, lighting: Lighting) {
  atlas.colorSpace = SRGBColorSpace;
  // The side walls are seen at a slant: without this their windows smear into stripes.
  atlas.anisotropy = 4;
  const material = sceneryShader(new MeshLambertMaterial({ map: atlas }), "river-elevations", shader => {
    shader.uniforms.windowGlow = { get value() { return lighting.windowGlow; } };
    shader.uniforms.sunward = { value: lighting.direction };
    shader.vertexShader = "uniform vec3 sunward; varying vec2 facadeTile; varying vec2 bays; varying float rise, house, gleam;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", `#include <begin_vertex>
      vec3 origin = instanceMatrix[3].xyz;
      house = fract(dot(origin.xz, vec2(.729, .303))) * 19.42;
      int key = int(floor(origin.x * 2.)) * 17519 + int(floor(origin.z * 2.)) * 28927;
      int address = (key ^ (key >> 7)) & 255;
      float variant = float(address & 15);
      float style = (address < 128 ? 0. : address < 192 ? 16. : 32.) + variant;
      float width = length(instanceMatrix[0].xyz);
      float span = abs(normal.x) > .5 ? length(instanceMatrix[2].xyz) : width;
      float tall = length(instanceMatrix[1].xyz);
      // Working wharves west of the city, wool stores around the Quay,
      // beach flats at Manly and glass villas on the eastern waterfront.
      if (dot(origin.xz, origin.xz) >= 1640.*1640.) {
        if (width > 24.) style = 48. + mod(variant, 12.);
        else if (tall > 19.) style = address < 92 ? 32. + mod(variant, 8.) : 60. + mod(variant, 4.);
        else if (origin.x > 9700. && origin.z < -3000.) style = 32. + variant;
        else if (origin.x > 5600. && origin.z > 1300. && address < 176) style = 16. + variant;
        else if (origin.x > 350. && origin.x < 3250. && origin.z > 1050.)
          style = address < 200 ? variant : 48. + mod(variant, 8.);
      }
      facadeTile = vec2(mod(style, 8.), 7. - floor(style / 8.));
      vec3 view = normalize(origin + modelMatrix[3].xyz - cameraPosition);
      float alignment = max(0., dot(reflect(view, normalize(mat3(instanceMatrix) * normal)), sunward));
      gleam = pow(alignment, 110.);
      bays = uv * vec2(span < 7.5 ? .333 : max(1.0, floor(span / 10.0 + .5)), tall < 4.3 ? .5 : max(1.0, floor(tall / 7.0 + .5)));
      rise = (position.y + .5) * length(instanceMatrix[1].xyz);
    `);
    shader.fragmentShader = "uniform float windowGlow; varying vec2 facadeTile; varying vec2 bays; varying float rise, house, gleam;\n" + shader.fragmentShader.replace(
      "#include <map_fragment>", `
      vec2 cell = fract(bays);
      vec2 sampleUv = (facadeTile + .016 + cell * .968) * .125;
      vec3 wall = textureGrad(map, sampleUv, .121 * dFdx(bays), .121 * dFdy(bays)).rgb;
      // Dull the lower boards, where the walls meet the garden and the
      // verandah cuts off the sky. Keep the eaves in shade even on sunny walls.
      float shade = 1.0 - .56 * smoothstep(.86, 1.0, cell.y);
      diffuseColor.rgb *= wall * shade * mix(.38, 1.0, smoothstep(.3, 2.35, rise));
      // Dark glass takes some of the sky, more toward the top of each pane.
      float glass = 1.0 - smoothstep(.02, .09, max(wall.r, max(wall.g, wall.b)));
      diffuseColor.rgb += glass * vec3(.035, .075, .13) * (.35 + cell.y);
      // Light individual rooms at dusk. Dark eaves and the joints in the
      // weatherboards should never all light up along with the windows.
      vec2 room = floor(bays * vec2(3., 2.));
      float occupied = fract(sin(house + dot(room, vec2(1.27, 7.89))) * 324.7);
      float paneHeight = fract(bays.y * 2.);
      float inside = smoothstep(.09,.19,paneHeight) * (1. - smoothstep(.70,.79,paneHeight));
      float bulb = smoothstep(.54, .96, occupied) * inside * (1. - smoothstep(.035, .115, wall.b));
      totalEmissiveRadiance += vec3(.65, .342, .134) * windowGlow * bulb;
      totalEmissiveRadiance += vec3(1.1,.74,.39) * gleam * glass;
    `);
  });
  material.addEventListener("dispose", () => atlas.dispose());
  return material;
}

export function tiledRoof() {
  return sceneryShader(new MeshLambertMaterial({ vertexColors: true }), "river-tiles", shader => {
    tintPatch(shader);
    shader.vertexShader = "varying vec2 tileGrid;\n" + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      vec2 scale = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[2].xyz));
      tileGrid = (abs(normal.z) > .5 ? position.xz * scale : position.zx * scale.yx) / vec2(.26,.34);
    `);
    shader.fragmentShader = "varying vec2 tileGrid;\n" + shader.fragmentShader.replace("#include <color_fragment>", `
      #include <color_fragment>
      vec2 aa = 1.0 - smoothstep(vec2(.22), vec2(.65), fwidth(tileGrid));
      float overlap = smoothstep(.58,1.0,fract(tileGrid.y));
      // A run of old tiles, some replaced. Ease the variation away before
      // an individual tile becomes smaller than a pixel.
      float tile = fract(sin(dot(floor(tileGrid), vec2(17.19, 49.51))) * 812.7);
      float weather = sin(tileGrid.x * .48 + sin(tileGrid.y * .59)) * cos(tileGrid.y * .32);
      diffuseColor.rgb *= .84 + .13 * weather * (1.0 - smoothstep(1., 3., fwidth(tileGrid.x)))
        + aa.x * (.16 * cos(6.283 * tileGrid.x) + .32 * (tile - .5)) - .28 * aa.y * overlap;
    `);
  });
}

// A footprint has one surveyed elevation. The downhill corners of the building
// (and particularly its side wing) can be several metres above the ground.
function foundation(trim: MeshBuilder, centre: Vector3, w: number, d: number, angle: number, ground: EnvironmentData["ground"]) {
  const cos = Math.cos(angle), sin = Math.sin(angle);
  let sill = centre.y;
  for (const u of [-w / 2, 0, w / 2]) for (const v of [-d / 2, 0, d / 2]) {
    sill = Math.min(sill, ground(centre.x + u * cos + v * sin, -centre.z + u * sin - v * cos));
  }
  const bottom = sill - .55, top = centre.y + .12;
  trim.tint = 1;
  trim.box(centre.clone().setY((top + bottom) / 2), new Vector3(w + .2, top - bottom, d + .2), angle, 0x786951);
  trim.tint = 0;
}

function stoneAndTrim() {
  return sceneryShader(new MeshLambertMaterial({ vertexColors: true }), "house-stone", shader => {
    shader.vertexShader = "attribute float tint; varying vec3 masonry;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", `#include <begin_vertex>
      vec2 axis = abs(normal.x) > abs(normal.z) ? vec2(0.,1.) : vec2(1.,0.);
      masonry = vec3(dot(position.xz,axis) / .86, position.y / .32, tint);`);
    shader.fragmentShader = "varying vec3 masonry;\n" + shader.fragmentShader.replace(
      "#include <color_fragment>", `#include <color_fragment>
      if (masonry.z > .5) {
        vec2 p = masonry.xy;
        p.x += .5 * floor(p.y);
        vec2 e = abs(fract(p) - .5);
        vec2 aa = min(vec2(.49), fwidth(masonry.xy) * .65 + .001);
        vec2 joint = smoothstep(vec2(.48,.45) - aa, vec2(.48,.45) + aa, e);
        float block = fract(sin(dot(floor(p), vec2(7.71, 3.39))) * 357.2);
        float detail = 1. - smoothstep(.15, .48, max(aa.x, aa.y));
        diffuseColor.rgb *= .94 + detail * (.32 * (block - .5) - .41 * max(joint.x, joint.y));
      }`);
  });
}

type Part = (u: number, y: number, v: number, a: number, b: number, c: number, colour: number) => void;

function frontage(x: number, z: number, angle: number, w: number, d: number) {
  const across = -x * Math.cos(angle) - z * Math.sin(angle);
  const along = z * Math.cos(angle) - x * Math.sin(angle);
  const end = Math.abs(across) > Math.abs(along);
  return { end, side: Math.sign(end ? across : along), width: end ? d : w, depth: (end ? w : d) / 2 };
}

/** The small buildings on the sand are timber sheds. A single floor up on
 * posts, shutters under the eaves and a covered walk along the river side. */
function boatshed(part: Part, w: number, d: number, face: ReturnType<typeof frontage>, base: number, high: boolean) {
  const { end, side, width, depth } = face;
  const front: Part = (u, y, v, a, b, c, colour) => end
    ? part(side * (depth + v), y, u, c, b, a, colour)
    : part(u, y, side * (depth + v), a, b, c, colour);
  const frame = 0xe0dbbd, paint = 0x536660;
  part(0, 1.53, 0, w + .06, 3.06, d + .06, 0x9daca2);
  part(0, -.16, 0, w + .18, .32, d + .18, 0x5e5443);
  front(0, -.1, .77, width + .1, .2, 1.52, 0x81715b);
  front(0, 2.74, .73, width + .21, .13, 1.82, paint);
  const bays = Math.max(2, Math.round(width / 2.3));
  for (let i = 0; i <= bays; i++) {
    const u = width * (i / bays - .5);
    front(u, 1.33, 1.4, .1, 2.7, .1, frame);
    front(u, -.5 * base - .37, 1.4, .22, base + .5, .22, 0x514134);
    for (const v of [-.14, .15 - 2 * depth]) front(u * .95, -.5 * base - .42, v, .24, base + .5, .24, 0x574630);
    if (i === bays) continue;
    const mid = u + .5 * width / bays, door = i === 0;
    const y = door ? 1.08 : 1.61, h = door ? 2.16 : .91, a = door ? 1.22 : width / bays - .48;
    front(mid, y, .06, a, h, .1, frame);
    front(mid, y, .116, a - .18, h - .18, .058, door ? paint : 0x18282b);
    if (high && !door) for (let j = -2; j < 3; j++) front(mid, y + .14 * j, .18, a - .17, .048, .1, 0x6c7b71);
    if (!door) for (const rail of [.51, .94]) front(mid, rail, 1.4, width / bays, .062, .07, frame);
  }
  const entry = width * (.5 / bays - .5);
  for (let i = 1; i <= Math.ceil((base - .17) / .16); i++) {
    const v = 1.39 + .3 * i, y = -.16 * i;
    front(entry, y, v, 1.47, .115, .32, i % 2 ? 0x917f62 : 0xa09073);
    for (const side of [-1, 1]) {
      const u = entry + side * .704;
      front(u, y - .14, v, .079, .24, .32, 0x524637);
      front(u, y + .92, v, .061, .072, .35, frame);
      if (i % 3 === 1) front(u, y + .41, v, .072, 1.06, .072, frame);
    }
  }
}

/** Steps down from the verandah. On a steep site a straight run can
 * never catch up with the falling lawn. Turn across it at a landing. */
function gardenSteps(trim: MeshBuilder, part: Part, at: (u: number, h: number, v: number) => Vector3,
  ground: EnvironmentData["ground"], frame: number) {
  const turf = (u: number, v: number) => {
    const p = at(u, 0, v);
    return ground(p.x, -p.z) - p.y;
  };
  const run = .32, rise = .173, half = .86;
  if (turf(0, 1.97) >= .075) return;
  const rail = (x: number, y: number, z: number, dx: number, dy: number, dz: number) => {
    const a = at(x, y + .94, z), b = at(x + dx, y + dy + .94, z + dz);
    const side = new Vector3(a.z - b.z, 0, b.x - a.x).setLength(.046);
    const p = (v: Vector3, s: number, h: number) => v.clone().addScaledVector(side, s).setY(v.y + h);
    trim.quad(p(a, 1, 0), p(b, 1, 0), p(b, -1, 0), p(a, -1, 0), frame, new Vector3(0, 1, 0));
    for (const s of [-1, 1]) trim.quad(p(a, s, 0), p(a, s, -.076), p(b, s, -.076), p(b, s, 0), frame, side.clone().multiplyScalar(s));
  };
  const flight = (x: number, y: number, z: number, dx: number, dz: number, limit: number) => {
    let i = 0;
    for (; i < limit; i++) {
      const u = x + (i + .5) * run * dx, v = z + (i + .5) * run * dz, top = y - (i + 1) * rise;
      if (turf(u, v) >= top) break;
      const bottom = Math.min(turf(u, v), turf(u + dz * half, v + dx * half), turf(u - dz * half, v - dx * half)) - .24;
      trim.tint = 1;
      part(u, (top + bottom) / 2, v, dx ? run : 1.72, top - bottom, dx ? 1.72 : run, 0x897761);
      trim.tint = 0;
      part(u, top, v, dx ? .35 : 1.81, .065, dx ? 1.81 : .35, 0xc5b498);
    }
    // The uphill corner of a tread can disappear into the lawn before
    // its downhill corner. Finish each handrail on its last exposed step.
    for (const s of [-.82, .82]) {
      let j = 0;
      for (; j < i; j++) {
        const u = x + s * dz + (j + .5) * run * dx, v = z + s * dx + (j + .5) * run * dz;
        const top = y - (j + 1) * rise;
        if (turf(u, v) > top + .015) break;
        part(u, top + .45, v, .065, .95, .065, frame);
      }
      if (j) rail(x + s * dz, y - rise / 2, z + s * dx, j * run * dx, -j * rise, j * run * dz);
    }
    return i;
  };
  const n = flight(0, .248, 1.81, 0, 1, 5);
  if (n < 5) return;
  const y = .248 - (n + 1) * rise, z = 1.81 + n * run + half;
  if (turf(0, z - half) > y) return;
  const side = turf(3, z) > turf(-3, z) ? 1 : -1;
  const low = Math.min(turf(-half, z + half), turf(half, z + half), turf(0, z)) - .33;
  trim.tint = 1;
  part(0, (low + y) / 2, z, 1.72, y - low, 1.72, 0x897761);
  trim.tint = 0;
  part(0, y, z, 1.81, .065, 1.81, 0xc5b498);
  for (let i = -3; i <= 3; i++) {
    part(i * .273, y + .47, z + .82, .062, .94, .062, frame);
    if (i < 3) part(-side * .82, y + .47, z + i * .273, .062, .94, .062, frame);
  }
  rail(-.86, y, z + .82, 1.72, 0, 0);
  rail(-side * .82, y, z - .82, 0, 0, 1.64);
  flight(side * half, y, z, side, 0, 18);
}

/** A house can face diagonally down a bank. Put a footing under the lowest
 * corner, including the overhang between the vertices of the terrain grid. */
export function houseBase(ground: (x: number, z: number) => number, x: number, z: number,
  w: number, d: number, angle: number, y: number) {
  const c = Math.cos(angle), s = Math.sin(angle);
  let floor = y - 1;
  for (const u of [-w / 2, w / 2]) for (const v of [-d / 2, d / 2]) {
    floor = Math.min(floor, ground(x + u * c - v * s, z + u * s + v * c));
  }
  return floor - .8;
}

export function createHouses(data: EnvironmentData, quality: Quality, lighting: Lighting, study = false,
  facades?: Texture, ground = data.ground) {
  const houses = buildHouses(data, quality, lighting, study, facades, ground);
  let step = houses.next();
  while (!step.done) step = houses.next();
  return step.value;
}

/** In the harbour, fill the gap between the river and the procedural streets
 * with the rest of the surveyed houses, except at modelled waterfronts.
 * The river survey can finish loading after the sailor has already left. */
export function* buildHouses(data: EnvironmentData, quality: Quality, lighting: Lighting, study = false,
  facades?: Texture, ground = data.ground, outer?: { reserved(x: number, z: number): boolean }) {
  const group = new Group();
  group.name = outer ? "outer-houses" : "houses";
  const { count, stride } = data.manifest.sections.buildings;
  const view = data.buildings;
  // Sorted nearest first; low quality drops the far ones, which are a few pixels each.
  const limit = quality === "high" ? (study ? 1050 : 1700) : 950;
  const chosen: number[] = [];
  for (let k = 0; k < count; k++) {
    if (outer && k % 512 === 0) yield;
    const x = view.getInt16(k * stride, true) * 0.1;
    const z = view.getInt16(k * stride + 2, true) * 0.1;
    const range = Math.hypot(x, z);
    if (outer ? range <= limit || range > 1640 || outer.reserved(x, z) : range > limit) continue;
    if (!clubGround(x, z, 20)) chosen.push(k);
  }

  const trimContainer = new Group();
  trimContainer.name = "house-trim";
  const trimMat = study && quality === "high" ? stoneAndTrim() : sceneryMaterial();
  const wallMat = facades ? facadeMaterial(facades, lighting) : wallMaterial(lighting, study);
  const wallGeom = outer ? streetFronts(wallMat) : new BoxGeometry();
  const roofGeom = hipRoof();
  const roofMat = study ? tiledRoof() : sceneryMaterial({ tinted: true });
  const sectors = [chosen];
  const shed = (k: number) => study && view.getInt16(k * stride + 4, true) < 8
    && Math.hypot(view.getInt16(k * stride, true), view.getInt16(k * stride + 2, true)) < 3100;
  // A lower wing off one end of about half the near houses, so the roofline is not one box after another.
  const winged = (k: number) => study && !shed(k) && hash(k, 11) < 0.55
    && Math.hypot(view.getInt16(k * stride, true) * 0.1, view.getInt16(k * stride + 2, true) * 0.1) < 520;

  const matrix = new Matrix4();
  const position = new Vector3();
  const scale = new Vector3();
  const turn = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const colour = new Color();
  for (const [sIdx, sector] of sectors.entries()) {
    const trim = new MeshBuilder();
    const count = sector.length + sector.filter(winged).length;
    const walls = new InstancedMesh(wallGeom, wallMat, count);
    const roofs = new InstancedMesh(roofGeom, roofMat, count);
    let wing = sector.length;
    walls.name = sIdx === 0 ? "house-walls" : `house-walls-${sIdx}`;
    roofs.name = sIdx === 0 ? "house-roofs" : `house-roofs-${sIdx}`;
    const place = (k: number, index: number) => {
      const o = k * stride;
      const x = view.getInt16(o, true) * 0.1;
      const z = view.getInt16(o + 2, true) * 0.1;
      const onPiles = shed(k);
      const level = outer ? ground(x, z) : view.getInt16(o + 4, true) * .05;
      const w = Math.max(3, view.getUint8(o + 6) * 0.25);
      const d = Math.max(3, view.getUint8(o + 7) * 0.25);
      const angle = (view.getUint8(o + 8) / 256) * Math.PI;
      const face = frontage(x, z, angle, w, d);
      let base = outer ? houseBase(ground, x, z, w, d, angle, level) : level - .4;
      if (onPiles) {
        const { end, side, width, depth } = face;
        base = 1.18;
        for (const u of [-.5, -.25, 0, .25, .5]) {
          const a = end ? side * depth : width * u, b = end ? width * u : side * depth;
          const level = ground(x + a * Math.cos(angle) + b * Math.sin(angle), z + a * Math.sin(angle) - b * Math.cos(angle));
          base = Math.max(base, level + .18);
        }
      }
      const height = onPiles ? 3.06 : view.getUint8(o + 9) * 0.1 + (outer ? level - base : .4);
      const wall = view.getUint8(o + 10);
      const roof = view.getUint8(o + 11);
      const tone = view.getUint8(o + 12) / 255;
      // The footprint's long side lies along `angle`, measured from east toward north; Three's
      // rotation.y of the same value points local +X that way.
      turn.setFromAxisAngle(up, angle);
      matrix.compose(position.set(x, base + height / 2, -z), turn, scale.set(w, height, d));
      walls.setMatrixAt(index, matrix);
      colour.setHex(WALLS[wall] ?? WALLS[0]);
      if (facades) colour.lerp(new Color(0xffffff), .54 + .29 * hash(k, 74));
      walls.setColorAt(index, colour.multiplyScalar(0.86 + 0.24 * tone));

      const flat = roof === FLAT;
      const pitch = flat ? 0.3 : Math.min(w, d) * (roof === METAL ? 0.16 : 0.27);
      const eaves = flat ? 0.15 : 0.5;
      const close = study && Math.hypot(x, z) < 420;
      if (close && !onPiles) foundation(trim, new Vector3(x, base, -z), w, d, angle, ground);
      matrix.compose(position.set(x, base + height, -z), turn, scale.set(w + 2 * eaves, pitch, d + 2 * eaves));
      roofs.setMatrixAt(index, matrix);
      roofs.setColorAt(index, colour.setHex(ROOFS[roof] ?? ROOFS[0]).multiplyScalar(.66 + .45 * hash(k, 3)));
      if (winged(k)) {
        const end = hash(k, 12) < 0.5 ? -1 : 1;
        const wide = Math.max(3.4, w * (0.42 + 0.22 * hash(k, 13))), tall = Math.min(height * (0.36 + 0.2 * hash(k, 14)), 4.2), deep = d * (0.7 + 0.3 * hash(k, 15));
        const centre = new Vector3(end * (w + wide) / 2, 0, d * 0.14 * (hash(k, 16) - 0.5)).applyQuaternion(turn).add(new Vector3(x, base, -z));
        if (close) foundation(trim, centre, wide, deep, angle, ground);
        walls.setMatrixAt(wing, matrix.compose(position.copy(centre).setY(base + tall / 2), turn, scale.set(wide, tall, deep)));
        walls.setColorAt(wing, colour.setHex(WALLS[(wall + (hash(k, 17) < 0.35 ? 2 : 0)) % WALLS.length]).lerp(new Color(0xffffff), facades ? 0.6 : 0).multiplyScalar(0.84 + 0.2 * tone));
        roofs.setMatrixAt(wing, matrix.compose(position.copy(centre).setY(base + tall), turn, scale.set(wide + 0.5, flat ? 0.3 : Math.min(wide, deep) * 0.25, deep + 0.7)));
        roofs.setColorAt(wing, colour.setHex(ROOFS[roof] ?? ROOFS[0]).multiplyScalar(0.74 + 0.3 * hash(k, 18)));
        wing++;
      }
      if (close) {
        const part = (u: number, y: number, v: number, a: number, b: number, c: number, tint: number) =>
          trim.box(new Vector3(u, y, v).applyQuaternion(turn).add(new Vector3(x, base, -z)),
            new Vector3(a, b, c), angle, tint);
        part(0, height - .095, 0, w + eaves * 2, .19, d + eaves * 2, 0x49443c);
        if (onPiles) {
          boatshed(part, w, d, face, base, quality === "high");
          return;
        }
        if (quality === "high" && !flat && Math.hypot(x, z) < 300) {
          // Ridge capping, gutter on each long eave and a thin return at the corner.
          const metal = tone > .5 ? 0x666b6e : 0x918f89;
          part(0, height + pitch - .023, 0, (w + 2 * eaves) * .47, .15, .22, metal);
          for (const side of [-1, 1]) {
            part(0, height - .06, side * (d / 2 + eaves), w + 2 * eaves, .14, .14, metal);
            part(w / 2 - .17, height * .49, side * (d / 2 + .07), .115, height * .98, .115, metal);
          }
        }
        // Sandstone footings, which take up the slope the house stands on.
        if (quality !== "high" || Math.hypot(x, z) > 260) part(0, .3, 0, w + .3, 1.3, d + .3, tone < .5 ? 0x6b5f4a : 0x5e594e);
        else for (let j = 0; j < 5; j++) {
          // Courses of cut stone, each a shade of its own and a little proud of the one above, in the shadow of the house.
          const stone = new Color(tone < .5 ? 0x96825f : 0x877d6b).multiplyScalar((.72 + .34 * hash(k * 7 + j, 71)) * (j === 4 ? .5 : 1));
          part(0, -.22 + j * .26, 0, w + .42 - j * .03, .235, d + .42 - j * .03, stone.getHex());
          part(0, -.09 + j * .26, 0, w + .3, .03, d + .3, 0x3b352b);
        }
        // A paling fence down one side of the block, stepping with the ground and running toward the water.
        if (quality === "high" && tone < .6) {
          const range = Math.hypot(x, z) || 1, rx = -x / range, rz = -z / range;
          const edge = (hash(k, 80) < .5 ? -1 : 1) * (Math.max(w, d) / 2 + 3.4);
          const run = Math.atan2(rz, rx);
          for (let i = 0; i < 4; i++) {
            const along = i * 2.4 - 1;
            const px = x + rx * along - rz * edge, pn = z + rz * along + rx * edge;
            const foot = ground(px, pn);
            if (foot > .9) trim.box(new Vector3(px, foot + .42, -pn), new Vector3(2.45, 1.1, .08), run, i % 2 ? 0x7d6d58 : 0x746552);
          }
        }
        if (!flat && tone > .52) part(-w * .21, height + pitch * .55, d * .16, .82, pitch + .82, .65, 0x955944);
        if (height < 5.7 || w < 6) return;
        // Select the facade whose outward normal points most directly at the course.
        const { end, side, depth, width } = face;
        const span = Math.min(width * (.62 + tone * .34), 16);
        const veranda = (u: number, y: number, v: number, a: number, b: number, c: number, tint: number) => {
          if (end) part(side * (depth + v), y, u, c, b, a, tint);
          else part(u, y, side * (depth + v), a, b, c, tint);
        };
        const floor = facades ? height / (2 * Math.max(1, Math.round(height / 7))) : height > 8.7 && tone < .48 ? 6 : 3;
        const frame = tone < .5 ? 0xdfdbcb : 0x6d716f;
        const overhead = facades ? floor * 2 - .16 : floor + 2.58;
        if (quality === "high" && Math.hypot(x, z) < 260) {
          // The lower porch carries the verandah posts all the way to rock.
          const at = (u: number, y: number, v: number) => new Vector3(end ? side * (depth + v) : u, y, end ? u : side * (depth + v))
            .applyQuaternion(turn).add(new Vector3(x, base, -z));
          const landing = at(0, 0, .86);
          foundation(trim, landing, end ? 1.65 : span + .2, end ? span + .2 : 1.65, angle, ground);
          veranda(0, .18, .86, span + .28, .14, 1.9, 0xb5a488);
          gardenSteps(trim, veranda, at, ground, frame);
        }
        veranda(0, floor, .74, span, .19, 1.54, 0xbeb7a7);
        veranda(0, overhead, .74, span + .24, .13, 1.76, frame);
        if (!facades) veranda(0, floor + 1.35, .04, span - .25, 2.36, .1, 0x243038);
        for (const y of [.2, 1.04]) veranda(0, floor + y, 1.46, span, .055, .065, frame);
        const bays = Math.max(2, Math.round(span / 3.4));
        for (let i = 0; i <= bays; i++) {
          const u = span * (i / bays - .5);
          const h = i === 0 || i === bays ? overhead : overhead - floor;
          veranda(u, overhead - h / 2, 1.46, .105, h, .105, frame);
          if (i === bays) break;
          for (let j = 1; j < 6; j++) {
            veranda(u + span * j / (6 * bays), floor + .62, 1.46, .038, .84, .038, frame);
          }
        }
      }
    };
    for (let i = 0; i < sector.length; i++) {
      if (outer && i % 64 === 0) yield;
      place(sector[i], i);
    }
    for (const mesh of [walls, roofs]) {
      if (outer) yield;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.matrixAutoUpdate = false;
      if (outer || sectors.length > 1) {
        mesh.computeBoundingSphere();
        mesh.frustumCulled = true;
      } else {
        mesh.frustumCulled = false;
      }
      group.add(mesh);
    }
    if (trim.triangles) {
      const geom = trim.build();
      geom.computeBoundingSphere();
      const trimMesh = new Mesh(geom, trimMat);
      trimMesh.name = `house-trim-${sIdx}`;
      trimMesh.frustumCulled = sectors.length > 1;
      trimMesh.matrixAutoUpdate = false;
      trimContainer.add(trimMesh);
    }
  }
  if (trimContainer.children.length) group.add(trimContainer);
  group.userData = { houses: chosen.length };
  return group;
}
