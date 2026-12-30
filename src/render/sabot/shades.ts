// A one-piece visor for the player's helm and crew. The dimensions below are in
// millimetres in the upright bind pose of public/sailor.glb.
import {
  BufferGeometry, CatmullRomCurve3, CubeTexture, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, Matrix4, Mesh,
  MeshStandardMaterial, Path, Shape, SphereGeometry, TubeGeometry, Vector2, Vector3, type SkinnedMesh,
} from "three";
import { skyLight } from "../environment/sky";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const GLASS = 0, BLUE = 1, RUBBER = 2, EDGE = 3;
const COLS = 96, ROWS = 12;
const wrap = (u: number, v: number) => u * (1.068 + .031 * v);
const curve = (u: number, v: number) => {
  // The bridge rises over the nose. The outside corners sweep up into the
  // hinges. The lower edge sits closer to the cheek than the brow does.
  const a = Math.abs(u);
  const nose = 27 * Math.exp(-Math.pow(a / .166, 2.6));
  const corner = 32 * Math.max(0, a - .8) + 82 * Math.max(0, a - .91);
  const angle = wrap(u, v);
  const bottom = 1279 + nose + corner;
  const y = bottom + (1326 - 11.7 * a * a - bottom) * v;
  const bow = (y - 1306) * (.033 - .0028 * (y - 1306));
  return new Vector3(80 * Math.sin(angle), y, 83.7 + 85 * Math.cos(angle) + bow);
};

function shield() {
  const xyz: number[] = [], normals: number[] = [], uv: number[] = [], index: number[] = [];
  for (let j = 0; j <= ROWS; j++) for (let i = 0; i <= COLS; i++) {
    const u = 2 * i / COLS - 1, v = j / ROWS;
    const point = curve(u, v);
    xyz.push(...point.toArray());
    // Use the tangent of the uncropped shield. Averaging the triangles
    // near the nose cutout puts a scallop in the reflected horizon.
    const phi = wrap(u, v), slope = .033 - .0056 * (point.y - 1306);
    normals.push(...new Vector3(85 / 80 * Math.sin(phi), -slope * Math.cos(phi), Math.cos(phi)).normalize().toArray());
    uv.push(u, v);
    const a = i + j * (COLS + 1), b = a + COLS + 1;
    if (i < COLS && j < ROWS) index.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const lens = new BufferGeometry();
  lens.setAttribute("position", new Float32BufferAttribute(xyz, 3));
  lens.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  lens.setIndex(index);
  lens.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  return lens;
}

// At a glancing angle the cut edge catches the light below the mirror.
function lensEdge() {
  const xyz: number[] = [], uv: number[] = [], index: number[] = [];
  for (let i = -ROWS; i <= COLS + ROWS; i++) {
    const u = Math.max(-1, Math.min(1, i * 2 / COLS - 1));
    const v = Math.max(0, -i, i - COLS) / ROWS;
    const p = curve(u, v), a = wrap(u, v);
    xyz.push(p.x, p.y, p.z, p.x - 1.6 * Math.sin(a), p.y, p.z - 1.6 * Math.cos(a));
    uv.push(u, 0, u, 1);
    const k = (i + ROWS) * 2;
    if (k) index.push(k - 2, k - 1, k, k, k - 1, k + 1);
  }
  const rim = new BufferGeometry();
  rim.setAttribute("position", new Float32BufferAttribute(xyz, 3));
  rim.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  rim.setIndex(index);
  rim.computeVertexNormals();
  return rim;
}

// The fork clips round the side of the lens. A second, tapered opening
// passes straight through the moulding behind it, just ahead of the ear.
function temple(side: number) {
  const outline = (points: number[][]) => points.map(([z, h]) => new Vector2(-z, h));
  const wing = new Shape(outline([
    [124,20.5], [113,20.7], [74,18.1], [62,17.1], [60,16.2], [60,12.4],
    [66,11.5], [104,4.2], [121,3.6], [126,4.6], [126,7.1], [116,7.4], [116,16.2], [124,16.4],
  ]));
  wing.holes.push(new Path(outline([[95,15.9], [98,9.8], [75,13], [74,15.1]])));
  const arm = new ExtrudeGeometry(wing, { depth: 2.7, bevelSize: .55, bevelThickness: .55, bevelSegments: 2 });
  // Sweep out from the lens at z=122 to clear the temples and tuck
  // under the peak. Keep the winding the same on both sides.
  arm.applyMatrix4(new Matrix4().set(
    side * .218, 0, 1, side * (69.7 + .218 * 122) - 1.35,
    .05, 1, 0, 1302.3,
    -1, 0, 0, 0,
    0, 0, 0, 1,
  ));
  arm.setIndex(Array.from({ length: arm.attributes.position.count }, (_, i) => i));
  return arm;
}

// The lip clips into the blue trim. The back is relieved at the centre
// so the two softer ends of the saddle rest on the sides of the nose.
function nosePad() {
  const steps = 48, ring = 16;
  const xyz: number[] = [], uv: number[] = [], index: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const u = i * 2 / steps - 1, t = u * u;
    // Taper the oval section to a rounded tip. Leave a small face there
    // so the last ring of triangles keeps its normals.
    const bevel = Math.max(0, (Math.abs(u) - .7) / .3);
    const round = Math.sqrt(1 - .999 * bevel * bevel);
    const front = 168 - 12 * t * t;
    const back = 151 - 21 * t + 16.4 * t * t;
    for (let j = 0; j < ring; j++) {
      const a = Math.PI * 2 * j / ring, reach = .5 - .5 * Math.cos(a) * round;
      const span = 9.8 + 2.6 * reach, dip = 9 + 8.25 * reach;
      const slope = 2 * u * dip / span;
      const edge = Math.sin(a) * round * (1.85 + .25 * t) / Math.hypot(1, slope);
      xyz.push(u * span + slope * edge, 1304 - dip * t + edge, front + (back - front) * reach);
      uv.push(i / steps, j / ring);
      if (i === steps) continue;
      const p = i * ring + j, q = i * ring + (j + 1) % ring;
      index.push(p, p + ring, q, q, p + ring, q + ring);
    }
  }
  for (let j = 1, end = steps * ring; j < ring - 1; j++) {
    index.push(0, j, j + 1, end, end + j + 1, end + j);
  }
  const rubber = new BufferGeometry();
  rubber.setAttribute("position", new Float32BufferAttribute(xyz, 3));
  rubber.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  rubber.setIndex(index);
  rubber.computeVertexNormals();
  return rubber;
}

function sportsFrame() {
  const parts: BufferGeometry[] = [];
  function add(part: BufferGeometry, id: number) {
    const count = part.attributes.position.count;
    part.setAttribute("surface", new Float32BufferAttribute(new Float32Array(count).fill(id), 1));
    parts.push(part);
  }
  function rail(points: Vector3[], segments: number, radius: number, material = BLUE) {
    const line = new CatmullRomCurve3(points);
    add(new TubeGeometry(line, segments, radius, 10), material);
  }
  add(shield(), GLASS);
  add(lensEdge(), EDGE);
  const edge = (span: number, v: number, offset: number) => Array.from({ length: 33 }, (_, i) => {
    const p = curve(span * (i / 16 - 1), v);
    p.y += offset;
    return p;
  });
  rail(edge(1, 1, .35), 52, 1.24);
  const bridge = edge(.17, 0, -.65);
  rail(bridge, 32, 2.05);
  for (const tip of [bridge[0], bridge[bridge.length - 1]]) {
    add(new SphereGeometry(2.05, 12, 8).translate(tip.x, tip.y, tip.z), BLUE);
  }
  add(nosePad(), RUBBER);
  for (const side of [-1, 1]) {
    const p = (x: number, y: number, z: number) => new Vector3(x * side, y, z);
    add(temple(side), BLUE);
    rail([curve(side * .61, 1), curve(side * .785, 1), curve(side * .94, 1), p(70.9, 1314.2, 121)], 18, 2.6);
    rail([p(82.7, 1314, 64), p(87.4, 1314, 54), p(89.5, 1313, 43), p(84, 1308, 32),
      p(78, 1299, 23)], 16, 2.6);
    rail([p(81.2, 1313, 71), p(86.5, 1311.2, 55), p(88, 1310.6, 44),
      p(84, 1306, 33), p(77, 1297, 22), p(73, 1293, 18)], 18, 2.35, RUBBER);
  }
  const geometry = mergeGeometries(parts)!;
  for (const part of parts) part.dispose();
  return geometry.scale(.001, .001, .001);
}

// The interference coating changes colour with the angle of incidence.
// Reflected sky stays level through a turn. Specks stay put on the frame.
function coating() {
  const material = new MeshStandardMaterial({ roughness: .26, metalness: .24, side: DoubleSide });
  const sky = { value: null as CubeTexture | null }, hour = { value: new Vector3() };
  material.onBeforeRender = (_renderer, scene) => {
    const light = skyLight(scene);
    sky.value = light?.map ?? null;
    if (light) hour.value.copy(light.channels);
    else hour.value.set(0, 0, 0);
  };
  material.onBeforeCompile = shader => {
    shader.uniforms.visorSky = sky;
    shader.uniforms.visorHour = hour;
    const fields = "varying float vSurface; varying vec3 vVisor;\n";
    shader.vertexShader = fields + "attribute float surface;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\nvSurface = surface; vVisor = position * 1000.;"
    );
    shader.fragmentShader = fields + `
      uniform samplerCube visorSky;
      uniform vec3 visorHour;
      // Periodic along the horizon, including a turn through due north.
      float crown(float u, float count) {
        vec2 cells = mod(floor(u * count) + vec2(0., 1.), count);
        vec2 ends = fract((cells * .1031 + .172) * (cells * .137 + 5.71) * 41.34);
        return mix(ends.x, ends.y, smoothstep(0., 1., fract(u * count)));
      }
    ` + shader.fragmentShader.replace("#include <color_fragment>", `
      #include <color_fragment>
      if (vSurface < .5) diffuseColor.rgb = vec3(.014, .022, .031);
      else if (vSurface > 2.5) diffuseColor.rgb = vec3(.036, .128, .153);
      else if (vSurface > 1.5) {
        diffuseColor.rgb = vec3(.014, .025, .036);
        // The nose grip has moulded ribs. Fade them out before they can
        // alias at normal race distance. The ear grips stay smooth.
        if (vVisor.z > 135.) {
          float tread = vVisor.y + .24 * vVisor.z;
          float cut = smoothstep(0., .63, cos(tread * 2.09));
          cut *= (1. - smoothstep(.38, 1.58, fwidth(tread))) * smoothstep(3., 10., abs(vVisor.x));
          diffuseColor.rgb = mix(vec3(.023, .052, .079), vec3(.007, .015, .022), cut);
        }
      }
      else {
        vec2 at = vec2(vVisor.x + sign(vVisor.x) * (168.7 - vVisor.z), vVisor.y + .43 * vVisor.z) / 4.8;
        vec2 cell = floor(at);
        vec3 seed = fract(cell.xyx * vec3(.1031, .1087, .11369));
        seed += dot(seed, seed.yzx + 33.33);
        seed = fract((seed.xxy + seed.yzz) * seed.zyx);
        vec2 d = fract(at) - (.27 + .46 * seed.xy);
        float aa = max(.035, length(fwidth(at)) * .35);
        float size = .054 + .166 * seed.z * seed.z;
        float dot1 = 1. - smoothstep(size - aa, size + aa, length(d));
        float dot2 = 1. - smoothstep(.058 - aa, .061 + aa, length(d + .46 * (seed.xy - .5)));
        float fleck = max(dot1, dot2 * step(.63, seed.z)) * (1. - smoothstep(.19, .56, aa));
        diffuseColor.rgb = mix(vec3(.009, .185, .45), vec3(.88, .92, .03), fleck);
      }
    `).replace("#include <lights_fragment_end>", `
      #include <lights_fragment_end>
      if (vSurface < .5) {
        vec3 ray = inverseTransformDirection(reflect(-geometryViewDir, normal), viewMatrix);
        float angle = 1. - saturate(dot(geometryViewDir, normal));
        float band = angle * .74 + .29 * pow(abs(vVisor.x) / 76., 2.) + .02;
        vec3 tint = mix(vec3(.022, .56, .32), vec3(.056, .39, .72), smoothstep(.043, .19, band));
        tint = mix(tint, vec3(.235, .15, .64), smoothstep(.155, .31, band));
        tint = mix(tint, vec3(.415, .14, .205), smoothstep(.34, .62, band));
        float u = .5 + atan(ray.x, ray.z) * .15915494;
        float bank = .012 + .052 * crown(u, 13.) + .027 * crown(u, 46.) + .014 * crown(u, 181.);
        float blur = max(.008, .6 * fwidth(ray.y));
        float above = smoothstep(bank - blur, bank + blur, ray.y);
        vec4 cloud = dot(visorHour, vec3(1.)) > 0. ? textureLod(visorSky, ray, 1.) : vec4(0.);
        vec3 sky = mix(vec3(.1,.36,.72), vec3(.28,.35,.52) + dot(cloud.rgb, visorHour), cloud.a);
        sky /= .68 + max(sky.r, max(sky.g, sky.b));
        float light = .44 + .13 * above - .14 * smoothstep(.19, .51, ray.y);
        float visorShade = 1. - .29 * smoothstep(1313., 1327., vVisor.y);
        vec3 daylight = vec3(1.);
        #if NUM_DIR_LIGHTS > 0
          float elevation = inverseTransformDirection(directionalLights[0].direction, viewMatrix).y;
          daylight = mix(vec3(.26, .16, .20), vec3(1.), smoothstep(.12, .54, elevation));
        #endif
        reflectedLight.indirectSpecular += daylight * visorShade *
          (light * tint + (.09 + .30 * tint) * sky * above
            + vec3(.082, .102, .124) * exp(-10. * abs(ray.y - .103)));
      }
    `);
  };
  material.customProgramCacheKey = () => "sailing-shield";
  return material;
}

export function fitShades(mesh: SkinnedMesh) {
  const { bones, boneInverses } = mesh.skeleton;
  const head = bones.findIndex(b => b.name === "head");
  if (head < 0) return null;
  const shades = new Mesh(sportsFrame(), coating());
  shades.applyMatrix4(mesh.bindMatrix);
  shades.applyMatrix4(boneInverses[head]);
  shades.name = "Sunglasses";
  bones[head].add(shades);
  return shades;
}
