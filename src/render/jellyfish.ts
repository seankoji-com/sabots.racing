// Moon jellies just under the surface. All the parts share one draw,
// including the four pale horseshoes visible through the bell.
import {
  BufferGeometry, Color, DoubleSide, EqualStencilFunc, Float32BufferAttribute, GreaterDepth, InstancedMesh,
  MeshBasicMaterial, Object3D, type Scene,
} from "three";
import { toWorld, WATER_STENCIL } from "./frame";

const TAU = Math.PI * 2;
const COUNT = 96;

function moonJelly() {
  const position: number[] = [], color: number[] = [], index: number[] = [];
  const pearl = new Color(0xbbdace), rose = new Color(0xe1babe), sea = new Color(0x71aaa3);
  function point(x: number, y: number, z: number, tint: Color, opacity: number) {
    position.push(x, y, z);
    color.push(tint.r, tint.g, tint.b, opacity);
  }
  function strip(n: number, m: number, place: (u: number, v: number) => void) {
    const first = position.length / 3;
    for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) {
      place(i / n, j / m);
      if (i && j) {
        const k = first + j * (n + 1) + i;
        index.push(k - n - 2, k - 1, k, k, k - n - 1, k - n - 2);
      }
    }
  }

  for (let i = 0; i < 4; i++) {
    const angle = i * TAU / 4, c = Math.cos(angle), s = Math.sin(angle);
    // Trailing folds, then the curved markings with tapered open ends.
    strip(13, 3, (u, v) => {
      const d = .054 + .28 * u + .033 * Math.sin(9 * u + 1.8 * i);
      const f = (v - .5) * (.22 - .11 * u) + .061 * Math.sin(11 * u + i);
      point(c * d - s * f, -.17 - .73 * u, s * d + c * f, pearl, .082 * Math.sin(Math.PI * v) * Math.sin(Math.PI * u));
    });
    strip(18, 4, (u, v) => {
      const a = (u - .5) * TAU * .82;
      const w = Math.sin(u * Math.PI);
      const r = .152 + (v - .5) * (.055 + .075 * w) + .008 * Math.sin(3 * a + i);
      const d = .32 + r * (Math.cos(a) + .12 * Math.sin(a)), f = r * Math.sin(a) * (1.09 + .08 * c);
      point(c * d - s * f, -.14 - .16 * d * d, s * d + c * f, v === .5 ? pearl : rose,
        (.1 + .22 * w) * Math.sin(v * Math.PI));
    });
  }

  // Fine canals radiate from the centre, fading into the skirt.
  for (let i = 0; i < 16; i++) strip(7, 1, (u, v) => {
    const r = .08 + .91 * u;
    const a = i * TAU / 16 + .032 * Math.sin(u * 6 + i) + .023 * v;
    point(r * Math.cos(a), .35 * (Math.sqrt(1 - r * r) - 1), r * Math.sin(a), pearl, .052 * Math.sin(Math.PI * u));
  });

  // A domed cap with translucent sides and a narrow scalloped rim.
  strip(64, 9, (u, v) => {
    const a = TAU * u, edge = v ** 5, scallop = Math.cos(8 * a);
    const r = Math.sin(1.7 * v) * (1 + .016 * edge * scallop + .026 * Math.sin(3 * a - .8));
    const y = .35 * (Math.cos(1.7 * v) - 1) + .04 * edge * scallop;
    point(r * Math.cos(a), y, r * Math.sin(a), v > .83 ? pearl : sea,
      .072 + .04 * v + .10 * edge + .018 * Math.cos(a * 16) * (1 - edge));
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(color, 4));
  geometry.setIndex(index);
  return geometry;
}

export function jellyfish(scene: Scene) {
  const material = new MeshBasicMaterial({
    vertexColors: true, transparent: true, side: DoubleSide, forceSinglePass: true,
    depthFunc: GreaterDepth, depthWrite: false, stencilWrite: true, stencilFunc: EqualStencilFunc,
    stencilRef: WATER_STENCIL, stencilFuncMask: WATER_STENCIL, stencilWriteMask: 0,
  });
  // Viewed across the river the water reflects the sky and hides the bells.
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace("#include <project_vertex>", `
      #include <project_vertex>
      float range = max(length(mvPosition.xyz), .01);
      vColor.a *= smoothstep(.09, .52, cameraPosition.y / range) * (1. - smoothstep(7., 16., range));`);
  };
  const bells = new InstancedMesh(moonJelly(), material, COUNT);
  bells.name = "moon-jellies";
  bells.renderOrder = 2;
  bells.frustumCulled = false;
  bells.userData.noReflect = true;
  scene.add(bells);
  const pose = new Object3D();
  return (time: number, height: (x: number, z: number, t: number) => number, visible: boolean, boat: { x: number; z: number }) => {
    bells.visible = visible;
    if (!visible) return;
    let count = 0;
    for (let i = 0; i < COUNT; i++) {
      const x = (i * 47 % 138) - 35 + 1.3 * Math.sin(time * .16 + i);
      const z = (i * 71 % 103) - 74 + Math.cos(time * .19 + i);
      if ((x - boat.x) ** 2 + (z - boat.z) ** 2 > 32 ** 2) continue;
      // The rim draws in as the bell deepens. A short push and a longer glide.
      const phase = time * (2.75 + .35 * Math.cos(i)) + i;
      const pulse = (.5 + .5 * Math.sin(phase)) ** 2;
      const size = .17 + .036 * Math.sin(i * 13), r = size * (1 - .14 * pulse);
      toWorld(x, z, height(x, z, time) - .13 + .018 * Math.sin(phase - .74), pose.position);
      pose.rotation.set(.14 * Math.cos(phase * .4), i * 2.4 + .12 * Math.sin(phase * .18), .18 * Math.sin(phase * .28));
      pose.scale.set(r, size * (.84 + .41 * pulse), r);
      pose.updateMatrix();
      bells.setMatrixAt(count++, pose.matrix);
    }
    bells.count = count;
    bells.instanceMatrix.needsUpdate = true;
  };
}
