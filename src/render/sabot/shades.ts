// A one-piece visor for the player's helm and crew. The dimensions below are in
// millimetres in the upright bind pose of public/sailor.glb.
import {
  BufferGeometry, CatmullRomCurve3, CubeTexture, DoubleSide, Float32BufferAttribute, Mesh, MeshStandardMaterial,
  TubeGeometry, Vector3, type SkinnedMesh,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const GLASS = 0, BLUE = 1, RUBBER = 2;
const curve = (u: number, v: number) => {
  // The bridge rises over the nose. The outside corners sweep up into the
  // hinges. The lower edge sits closer to the cheek than the brow does.
  const a = Math.abs(u);
  const nose = 27 * Math.exp(-Math.pow(a / .166, 2.6));
  const end = Math.max(0, (a - .77) / .23);
  const corner = 15 * (1 - Math.sqrt(1 - .988 * end * end));
  const angle = u * (1.035 + .064 * v);
  const bottom = 1279 + nose + corner;
  const y = bottom + (1326 - 8 * a * a - bottom) * v;
  const bow = (y - 1306) * (.033 - .0028 * (y - 1306));
  return new Vector3(85 * Math.sin(angle), y, 83.7 + 85 * Math.cos(angle) + bow);
};

function shield() {
  const cols = 96, rows = 12;
  const xyz: number[] = [], normals: number[] = [], uv: number[] = [], index: number[] = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    const u = 2 * i / cols - 1, v = j / rows;
    const point = curve(u, v);
    xyz.push(...point.toArray());
    // Use the tangent of the uncropped shield. Averaging the triangles
    // near the nose cutout puts a scallop in the reflected horizon.
    const phi = u * (1.035 + .064 * v), slope = .033 - .0056 * (point.y - 1306);
    normals.push(...new Vector3(Math.sin(phi), -slope * Math.cos(phi), Math.cos(phi)).normalize().toArray());
    uv.push(u, v);
    const a = i + j * (cols + 1), b = a + cols + 1;
    if (i < cols && j < rows) index.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const lens = new BufferGeometry();
  lens.setAttribute("position", new Float32BufferAttribute(xyz, 3));
  lens.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  lens.setIndex(index);
  lens.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  return lens;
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
    add(new TubeGeometry(line, segments, radius, 7), material);
  }
  add(shield(), GLASS);
  const edge = (span: number, v: number, offset: number) => Array.from({ length: 33 }, (_, i) => {
    const p = curve(span * (i / 16 - 1), v);
    p.y += offset;
    return p;
  });
  rail(edge(1, 1, .5), 40, 2.15);
  rail(edge(.178, 0, -.9), 20, 2.05);
  // The nosepiece is one continuous pad behind the painted bridge.
  rail(edge(.111, 0, -2.45).map(p => p.setZ(p.z - 4)), 16, 2.45, RUBBER);
  for (const side of [-1, 1]) {
    const p = (x: number, y: number, z: number) => new Vector3(x * side, y, z);
    // Tapering split temples with a slot at the hinge and a soft ear grip.
    const hinge = curve(side, 1);
    rail([curve(side * .7, 1), hinge, p(80, 1318, 104), p(83, 1316, 77),
      p(88, 1314, 54), p(89.5, 1313, 43), p(84, 1308, 32), p(78, 1299, 23)], 28, 2.55);
    rail([curve(side * .994, .55), p(79, 1306, 112), p(82, 1308, 94),
      p(83, 1313.5, 79), p(85, 1313, 64)], 14, 2.42);
    rail([p(77, 1307, 119), p(79, 1312, 115), p(80, 1317, 106)], 6, 2.8);
    rail([p(84, 1313, 72), p(87, 1311.2, 55), p(88, 1310.6, 44),
      p(84, 1306, 33), p(77, 1297, 22), p(73, 1293, 18)], 18, 2.35, RUBBER);
    rail([p(8, 1300, 164), p(10, 1297, 163), p(13, 1289, 158)], 8, 2.48, RUBBER);
  }
  const geometry = mergeGeometries(parts)!;
  for (const part of parts) part.dispose();
  return geometry.scale(.001, .001, .001);
}

// The interference coating changes colour with the angle of incidence.
// Reflected sky stays level through a turn. Specks stay put on the frame.
function coating() {
  const material = new MeshStandardMaterial({ roughness: .26, metalness: .24, side: DoubleSide });
  const sky = { value: null as CubeTexture | null };
  material.onBeforeRender = (_renderer, scene) => {
    sky.value = scene.background instanceof CubeTexture ? scene.background : null;
  };
  material.onBeforeCompile = shader => {
    shader.uniforms.visorSky = sky;
    const fields = "varying float vSurface; varying vec3 vVisor;\n";
    shader.vertexShader = fields + "attribute float surface;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\nvSurface = surface; vVisor = position * 1000.;"
    );
    shader.fragmentShader = fields + `
      uniform samplerCube visorSky;
      // Periodic along the horizon, including a turn through due north.
      float crown(float u, float count) {
        vec2 cells = mod(floor(u * count) + vec2(0., 1.), count);
        vec2 ends = fract((cells * .1031 + .172) * (cells * .137 + 5.71) * 41.34);
        return mix(ends.x, ends.y, smoothstep(0., 1., fract(u * count)));
      }
    ` + shader.fragmentShader.replace("#include <color_fragment>", `
      #include <color_fragment>
      if (vSurface < .5) diffuseColor.rgb = vec3(.014, .022, .031);
      else if (vSurface > 1.5) diffuseColor.rgb = vec3(.01, .012, .016);
      else {
        vec2 at = vec2(vVisor.x - 1.16 * sign(vVisor.x) * vVisor.z, vVisor.y + .5 * vVisor.z) / 4.5;
        vec2 cell = floor(at);
        vec2 seed = fract(vec2(.1031, .11369) * vec2(dot(cell, vec2(11.1, 7.7)), dot(cell, vec2(6.2, 19.3))));
        float d = length(fract(at) - (.24 + .52 * seed));
        float aa = max(.05, length(fwidth(at)) * .36);
        float fleck = (1. - smoothstep(.1 - aa, .11 + .09 * seed.y + aa, d)) * (1. - smoothstep(.21, .69, aa));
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
        vec3 sky = textureLod(visorSky, ray, 2.).rgb;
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
