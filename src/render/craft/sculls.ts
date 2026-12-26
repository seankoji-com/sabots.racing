// The rowing quads: two carbon shells and the eight rowers in them. Everything is instanced, so both crews together are a
// few draws. Each rower follows the oars: up the slide with straight arms to the catch, legs, back and arms to the finish.
import {
  Color, CylinderGeometry, DoubleSide, EqualStencilFunc, Frustum, GreaterDepth, Group, InstancedMesh, LatheGeometry,
  Matrix4, MeshStandardMaterial, Object3D, Quaternion,
  Sphere, SphereGeometry, Vector2, Vector3, type BufferGeometry, type Camera, type Scene,
} from "three";
import { ROWING_LANES, rowingPose } from "../../sim/rowers";
import { toWorld, WATER_STENCIL, yawFor } from "../frame";
import { Bucket } from "../sabot/hull";
import { dimSkyLight } from "../sabot/skylight";
import type { SurfaceImpact } from "../water";
import { mould, pipe, type Point, sheet } from "./kit";
import { bladeReach, CREW, LOCK, seatAt, SPOON, strokeAt } from "./stroke";

const CREWS = ROWING_LANES.length;
const HANDLE = -0.9;
const THIGH = .47, SHIN = .46, UPPER = .326, FORE = .322, TRUNK = .5;

/** Half the shell's width and its depth, from one end (0) to the other (1). */
const girth = (t: number) => 0.31 * Math.sin(Math.PI * t) ** 0.72;

function shell() {
  const gloss = new Bucket(), matt = new Bucket(), metal = new Bucket();
  const skin = (t: number, a: number): Point => [girth(t) * Math.sin(a), 0.2 - (0.12 + 0.24 * girth(t) / 0.31) * Math.cos(a) ** 1.4, 12 * t - 6];
  for (const side of [-1, 1]) {
    // The instance colour paints the shell; a white band runs along under the gunwale.
    for (const [colour, from, to] of [[0xffffff, 0, 1.12], [0xf6f3ea, 1.12, 1.3], [0xffffff, 1.3, Math.PI / 2]] as const) {
      sheet(gloss, colour, 36, colour === 0xffffff ? 3 : 1, (u, v) => {
        const [x, y, z] = skin(u, from + (to - from) * v);
        return [side * x, y, z];
      });
    }
  }
  // Canvas decks fore and aft, crowned, and the open well between.
  const open = 2.75;
  for (const [from, to] of [[0, 0.5 - open / 12], [0.5 + open / 12, 1]]) {
    sheet(gloss, 0xf6f3ea, 14, 6, (u, v) => {
      const t = from + (to - from) * u, across = 2 * v - 1;
      return [girth(t) * across, 0.2 + 0.09 * (1 - across * across) * girth(t) / 0.31, 12 * t - 6];
    });
  }
  sheet(matt, 0x20262a, 14, 4, (u, v) => {
    const t = 0.5 + (2 * u - 1) * open / 12, across = 2 * v - 1;
    return [girth(t) * across * 0.96, 0.2 - 0.17 * Math.sqrt(Math.max(0, 1 - across ** 4)), 12 * t - 6];
  });
  for (const side of [-1, 1]) {
    pipe(matt, 0xd9d2bd, 0.016, ...Array.from({ length: 9 }, (_, i): Point => {
      const t = 0.5 + (i / 4 - 1) * open / 12;
      return [side * girth(t), 0.215, 12 * t - 6];
    }));
  }
  for (let k = 0; k < CREW; k++) {
    const z = seatAt(k);
    for (const side of [-1, 1]) {
      // Slide rails, foot stretchers, shoes, and the riggers out to the gates.
      pipe(metal, 0xbfc9ce, 0.011, [side * 0.12, 0.23, z - 0.34], [side * 0.12, 0.23, z + 0.36]);
      mould(matt, 0x1a1e22, [side * .09, .19, z + .78], [0.085, 0.24, 0.07], 0.03, 0.72);
      pipe(metal, 0x2a3035, 0.014, [side * 0.27, 0.22, z + 0.12], [side * 0.55, 0.29, z + 0.27], [side * LOCK.x, LOCK.y - 0.05, z + LOCK.z]);
      pipe(metal, 0x2a3035, 0.014, [side * 0.27, 0.22, z + 0.68], [side * 0.55, 0.29, z + 0.53], [side * LOCK.x, LOCK.y - 0.05, z + LOCK.z]);
      metal.add(new CylinderGeometry(0.018, 0.018, 0.14, 10).translate(side * LOCK.x, LOCK.y, z + LOCK.z), 0xd8b24a);
    }
  }
  // Bow ball.
  gloss.add(new SphereGeometry(0.035, 12, 8).translate(0, 0.2, -6.0), 0xf6f3ea);
  return { gloss: gloss.build(), matt: matt.build(), metal: metal.build() };
}

/** A sculling oar lying along +X from the gate: handle inboard, spoon blade outboard. */
function oar() {
  const b = new Bucket();
  b.add(new CylinderGeometry(0.02, 0.024, 2.5, 10).rotateZ(Math.PI / 2).translate(0.42, 0, 0), 0x1c2126);
  b.add(new CylinderGeometry(.017, .018, .16, 10).rotateZ(Math.PI / 2).translate(HANDLE, 0, 0), 0x2b705b);
  b.add(new CylinderGeometry(0.034, 0.034, 0.12, 12).rotateZ(Math.PI / 2).translate(0, 0, 0), 0xe9ebea);
  // Partial club colours on a hatchet blade, with a rib where the shaft disappears into it.
  const spoon = (u: number, v: number): Point => {
    const wide = .118 * Math.min(1, u * 3.9) ** .6 * (1 - .16 * u), across = 2 * v - 1;
    return [1.62 + .46 * u - .023 * across * across * u, .037 * across * across - .03 * u * u, wide * across + .023 * u];
  };
  for (const [a, end, colour] of [[0, .58, 0xffcf39], [.58, .71, 0x1e344e], [.71, 1, 0xffce32]]) {
    sheet(b, colour, 4, 5, (u, v) => spoon(a + (end - a) * u, v));
  }
  pipe(b, 0xd99a18, .009, [1.62, .005, 0], [1.72, .004, .005], [1.79, -.006, .008]);
  return b.build();
}

/** Hips to shoulders, standing on the origin and facing +Z. */
function trunk() {
  const b = new Bucket();
  // Rowing shorts, rounded under, then the singlet.
  b.add(new SphereGeometry(1, 12, 6).scale(0.165, 0.11, 0.135).translate(0, 0.03, 0.01), 0x1a2128);
  const outline: [number, number][] = [[.035, .149], [.12, .146], [.24, .129], [.356, .161], [.439, .163], [.494, .135], [.526, .091], [.531, .052]];
  const jersey = (u: number, v: number): Point => {
    const s = v * (outline.length - 1), k = Math.min(outline.length - 2, Math.floor(s)), f = s - k;
    const y = outline[k][0] + (outline[k + 1][0] - outline[k][0]) * f;
    const r = outline[k][1] + (outline[k + 1][1] - outline[k][1]) * f;
    const a = u * Math.PI * 2;
    const crease = (1 - Math.min(1, Math.abs(y - .185) / .105)) * .003 * Math.sin(126 * y + 3 * Math.cos(a));
    return [(r + crease) * Math.cos(a) * (1 + .12 * Math.min(1, y * 2)), y, (.71 * r + crease) * Math.sin(a)];
  };
  sheet(b, 0xffffff, 20, 21, jersey);
  for (const side of [0, .5]) {
    for (const [left, right, ink] of [[-.042, .015, 0x162334], [.015, .032, 0xeee8da]]) {
      sheet(b, ink, 3, 12, (u, v) => {
        const [x, y, z] = jersey(side + left + (right - left) * u + .038 * (1 - v), .04 + .66 * v);
        return [x * 1.025, y, z * 1.025];
      });
    }
  }
  // Piping sewn round each armhole follows the shoulder down to the ribs.
  for (const side of [1, -1]) {
    const half = side === 1 ? 0 : .5;
    const trim = (u: number, v: number): Point => {
      const t = u * 2 * Math.PI;
      const [x, y, z] = jersey(half + .118 * Math.cos(t) + (v - .5) * .023 * Math.cos(t), .634 + (.15 + .024 * v) * Math.sin(t));
      return [x * 1.018, y, z * 1.018];
    };
    sheet(b, 0x162433, 24, 1, trim);
  }
  b.add(new CylinderGeometry(.07, .084, .016, 16).scale(1, 1, .82).translate(0, .531, 0), 0x172637);
  return b.build();
}

/** A head on its neck, facing +Z, in a peaked cap. */
function head() {
  const b = new Bucket(), skin = 0xffffff;
  b.add(new CylinderGeometry(.045, .052, .119, 12).translate(0, .01, 0), skin);
  const skull = new SphereGeometry(1, 18, 14);
  const p = skull.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), jaw = Math.max(0, -y);
    p.setXYZ(i, .083 * p.getX(i) * (1 - .15 * jaw), .153 + .117 * y,
      .012 + .095 * p.getZ(i) + .038 * jaw ** 2);
  }
  skull.computeVertexNormals();
  b.add(skull, skin);
  b.add(new SphereGeometry(.019, 9, 7).scale(.74, 1.12, .97).translate(0, .133, .104), skin);
  b.add(new SphereGeometry(.105, 16, 8, 0, Math.PI * 2, Math.PI * .41, Math.PI * .28)
    .rotateX(-.69).scale(.91, 1.04, 1.045).translate(0, .161, -.006), 0x46332d);
  b.add(new SphereGeometry(1, 12, 7).scale(.082, .076, .084).translate(0, .15, -.019), 0x492c1b);
  // Cap with a curved peak, contrast underside and a pair of panel seams.
  b.add(new SphereGeometry(.109, 20, 10, 0, Math.PI * 2, 0, Math.PI * .46)
    .scale(.88, .9, 1).translate(0, .188, .002), 0xf7f7f3);
  for (const side of [-1, 1]) {
    pipe(b, 0xdddcd3, .0014, [side * .059, .202, .088], [side * .049, .245, .07],
      [side * .035, .273, .037], [0, .285, .002]);
    b.add(new SphereGeometry(.019, 9, 6).scale(.52, 1.18, .79).translate(side * .081, .139, .006), skin);
    b.add(new SphereGeometry(.01, 7, 5).scale(.32, 1.2, .84).translate(side * .09, .14, .006), 0x915e46);
  }
  for (const [ink, y] of [[0xf8f8f4, .207], [0x253c54, .202]]) {
    sheet(b, ink, 16, 4, (u, v) => {
      const t = 2 * u - 1;
      return [.084 * t, y - .017 * t * t - .007 * v, .05 + .142 * v * (1 - .45 * t ** 4)];
    });
  }
  // A continuous wraparound lens with a nose notch and a blue vented frame.
  const shield = (u: number, v: number): Point => {
    const t = 2 * u - 1, edge = 1.24 * t;
    const notch = .02 * Math.exp(-49 * t * t) + .01 * t ** 8;
    return [.094 * Math.sin(edge), .137 + .048 * v + (1 - v) * notch - .004 * t * t, .029 + .094 * Math.cos(edge)];
  };
  const start = b.vertices;
  sheet(b, 0x376387, 20, 4, shield);
  const end = b.vertices;
  pipe(b, 0x1268a3, .0038, ...Array.from({ length: 9 }, (_, i) => shield(i / 8, 1)));
  for (const side of [-1, 1]) {
    pipe(b, 0x155d97, .005, [side * .089, .175, .059], [side * .092, .168, .02], [side * .088, .155, -.028]);
    pipe(b, 0x174e7b, .003, [side * .089, .154, .061], [side * .092, .168, .02]);
  }
  pipe(b, 0x704436, .0027, [-.018, .098, .098], [0, .096, .103], [.018, .098, .098]);
  const geo = b.build(), positions = geo.getAttribute("position"), colours = geo.getAttribute("color");
  const blue = new Color(0x3456ab), green = new Color(0x149491), ink = new Color();
  for (let i = start; i < end; i++) {
    const band = positions.getY(i) > .169 ? 1.36 : .54;
    ink.copy(blue).lerp(green, Math.exp(-430 * (positions.getX(i) + .023) ** 2)).multiplyScalar(band);
    colours.setXYZ(i, ink.r, ink.g, ink.b);
  }
  return geo;
}

/** Radius along the limb in units of the joint spacing. The shoulder
 * and calf have most of their volume nearer the body. */
function limb() {
  const outline = [[-.146, .001], [-.119, .34], [-.066, .51], [.018, .569], [.126, .554],
    [.254, .486], [.39, .467], [.55, .48], [.74, .396], [.91, .331], [1, .32], [1.066, .21], [1.1, .001]];
  const b = new Bucket();
  b.add(new LatheGeometry(outline.map(([y, r]) => new Vector2(r, y)), 12), 0xffffff);
  const geo = b.build(), p = geo.getAttribute("position"), colours = geo.getAttribute("color");
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const contact = 1 - .19 * Math.exp(-34 * y ** 2) - .13 * Math.exp(-30 * (y - 1) ** 2);
    colours.setXYZ(i, contact, contact, contact);
  }
  return geo;
}

/** Bends a limb of two lengths from `a` toward `b`, its joint pushed toward `pole`. Leaves the joint in `out`. */
function joint(a: Vector3, b: Vector3, first: number, second: number, pole: Vector3, out: Vector3) {
  const reach = Math.min(a.distanceTo(b), (first + second) * 0.999);
  const along = (reach * reach + first * first - second * second) / (2 * reach);
  const off = Math.sqrt(Math.max(0, first * first - along * along));
  const line = jointLine.subVectors(b, a).normalize();
  const side = pole.addScaledVector(line, -pole.dot(line)).normalize();
  return out.copy(a).addScaledVector(line, along).addScaledVector(side, off);
}

const jointLine = new Vector3();
const STRIPS = [0x0f6ea8, 0xc43a22];
const UP = new Vector3(0, 1, 0), X = new Vector3(1, 0, 0);

export function createSculls(scene: Scene) {
  const group = new Group();
  group.name = "rowing-quads";
  const instanced = (geometry: BufferGeometry, count: number, roughness: number, metalness = 0, mirrored = false) => {
    const mesh = new InstancedMesh(geometry, new MeshStandardMaterial({ vertexColors: true, roughness, metalness, side: DoubleSide }), count);
    mesh.frustumCulled = false;
    mesh.userData.noReflect = !mirrored;
    dimSkyLight(mesh);
    group.add(mesh);
    return mesh;
  };
  const parts = shell();
  const hulls = [instanced(parts.gloss, CREWS, 0.24, 0, true), instanced(parts.matt, CREWS, 0.75), instanced(parts.metal, CREWS, 0.3, 0.7)];
  const oars = instanced(oar(), CREWS * CREW * 2, 0.4);
  oars.name = "sculling-oars";
  // Share the live gate transforms. Only draw the submerged part where
  // the depth and stencil buffers agree the eye looks through water.
  const wet = new InstancedMesh(oars.geometry, new MeshStandardMaterial({
    vertexColors: true, color: 0x6c9d8f, roughness: .86, transparent: true, opacity: .20, side: DoubleSide,
    depthWrite: false, depthFunc: GreaterDepth, stencilWrite: true, stencilFunc: EqualStencilFunc,
    stencilRef: WATER_STENCIL, stencilFuncMask: WATER_STENCIL, stencilWriteMask: 0,
  }), oars.count);
  wet.material.forceSinglePass = true;
  wet.material.onBeforeCompile = shader => {
    shader.vertexShader = "varying float depth;\n" + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      depth = -(instanceMatrix * vec4(position, 1.)).y;`);
    shader.fragmentShader = "varying float depth;\n" + shader.fragmentShader.replace("#include <opaque_fragment>", `
      diffuseColor.a *= (1. - smoothstep(.0, .23, depth)) * (1. - smoothstep(10., 29., vViewPosition.z));
      #include <opaque_fragment>`);
  };
  wet.userData.noReflect = true;
  wet.frustumCulled = false;
  wet.instanceMatrix = oars.instanceMatrix;
  group.add(wet);
  const trunks = instanced(trunk(), CREWS * CREW, 0.8, 0, true), heads = instanced(head(), CREWS * CREW, 0.7);
  // Only white vertices carry the rower's skin or club colour. Preserve the
  // dark shorts and sunglasses and the whites of the caps and edging.
  for (const part of [heads, trunks, hulls[0]]) part.material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace("#include <color_vertex>", `#include <color_vertex>
      if (color.g < .999) vColor.rgb = color.rgb;`);
  };
  const grip = new Bucket();
  grip.add(new SphereGeometry(1, 10, 6).scale(.049, .037, .034), 0xffffff);
  grip.add(new SphereGeometry(1, 7, 5).scale(.033, .022, .028).translate(-.029, .003, .021), 0xffffff);
  const hands = instanced(grip.build(), CREWS * CREW * 2, .77);
  hands.name = "sculling-hands";
  const limbs = instanced(limb(), CREWS * CREW * 8, 0.75);
  const tones = [0xd9a684, 0xb87d58, 0xe2b594, 0x8a5a3c];
  const paint = new Color();
  for (let crew = 0; crew < CREWS; crew++) {
    hulls[0].setColorAt(crew, paint.set(STRIPS[crew]));
    for (let k = 0; k < CREW; k++) {
      const rower = crew * CREW + k;
      trunks.setColorAt(rower, paint.set(STRIPS[crew]));
      const skin = new Color(tones[(k + 2 * crew) % tones.length]);
      heads.setColorAt(rower, skin);
      hands.setColorAt(rower * 2, skin);
      hands.setColorAt(rower * 2 + 1, skin);
      // Rowing shorts to the knee; bare arms and shins.
      for (let l = 0; l < 8; l++) limbs.setColorAt(rower * 8 + l, l < 2 ? paint.set(0x1a2128) : skin);
    }
  }
  scene.add(group);

  const boat = new Object3D(), pivot = new Object3D(), matrix = new Matrix4(), part = new Matrix4(), turn = new Quaternion();
  const hip = new Vector3(), shoulder = new Vector3(), foot = new Vector3(), hand = new Vector3(), knee = new Vector3(), elbow = new Vector3();
  const from = new Vector3(), way = new Vector3(), size = new Vector3(), pole = new Vector3();
  // A crew not drawn is shrunk to nothing.
  const away = new Matrix4().makeScale(0, 0, 0);
  boat.rotation.order = "YXZ";
  pivot.rotation.order = "YZX";

  function segment(slot: number, a: Vector3, b: Vector3, thick: number) {
    way.copy(b).sub(a);
    const length = way.length();
    turn.setFromUnitVectors(UP, way.divideScalar(length || 1));
    limbs.setMatrixAt(slot, matrix.multiplyMatrices(boat.matrix, part.compose(a, turn, size.set(thick, length, thick))));
  }

  const view = new Frustum(), projection = new Matrix4(), reach = new Sphere(new Vector3(), 9);
  /**
   * Rows both crews to where they are at `time` seconds of the race. With a camera, a crew behind it or too far off to
   * make out is left undrawn. The spheres are wide enough for a boat's reflection to stay in the picture with her.
   */
  return (time: number, visible: boolean, camera?: Camera, wave?: (x: number, z: number, time: number) => number,
    sceneTime = time, impacts?: SurfaceImpact[]) => {
    group.visible = visible;
    if (!visible) return;
    wet.visible = false;
    if (camera) view.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    let hidden = 0;
    ROWING_LANES.forEach((lane, crew) => {
      const phase = time * 2.9 + lane, pose = rowingPose(time, lane);
      toWorld(pose.x, pose.z, 0, reach.center);
      const drawn = !camera || (reach.center.distanceTo(camera.position) < 260 && view.intersectsSphere(reach));
      if (!drawn) {
        away.setPosition(0, -500, 0);
        for (const mesh of hulls) mesh.setMatrixAt(crew, away);
        for (const [mesh, each] of [[oars, CREW * 2], [hands, CREW * 2], [trunks, CREW], [heads, CREW], [limbs, CREW * 8]] as const)
          for (let i = 0; i < each; i++) mesh.setMatrixAt(crew * each + i, away);
        hidden++;
        return;
      }
      const range = camera ? reach.center.distanceTo(camera.position) : 0;
      const close = range < 60;
      if (range < 33) wet.visible = true;
      const heave = close && wave ? .32 * wave(pose.x, pose.z, sceneTime) : 0;
      toWorld(pose.x, pose.z, heave + .014 * Math.sin(phase), boat.position);
      boat.rotation.y = yawFor(pose.heading);
      boat.updateMatrix();
      for (const mesh of hulls) mesh.setMatrixAt(crew, boat.matrix);
      for (let k = 0; k < CREW; k++) {
        const rower = crew * CREW + k, z = seatAt(k), slot = rower * 8;
        const { slide, lean, sweep, height, square, pressure } = strokeAt(time, lane, k);
        hip.set(0, .31, z - .142 + .414 * slide);
        turn.setFromAxisAngle(X, lean);
        trunks.setMatrixAt(rower, matrix.multiplyMatrices(boat.matrix, part.compose(hip, turn, size.set(1, 1, 1))));
        from.set(0, .553, 0).applyQuaternion(turn).add(hip);
        // Eyes on the horizon astern, whatever the back is doing.
        turn.setFromAxisAngle(X, lean * 0.25);
        heads.setMatrixAt(rower, matrix.multiplyMatrices(boat.matrix, part.compose(from, turn, size.set(1, 1, 1))));
        for (const side of [-1, 1]) {
          const i = side > 0 ? 1 : 0;
          pivot.position.set(side * LOCK.x, LOCK.y, z + LOCK.z);
          const yaw = (side < 0 ? Math.PI : 0) + side * sweep;
          // Roll the spoon about the shaft, then pitch it about its gate.
          // Measure the passing wave under the spoon. The horizontal reach
          // shortens as the blade drops below its gate.
          const horizontal = bladeReach(height);
          way.set(horizontal * Math.cos(yaw), 0, -horizontal * Math.sin(yaw)).add(pivot.position).applyMatrix4(boat.matrix);
          const level = close && wave ? wave(way.x, -way.z, sceneTime) : 0;
          const dip = (level + height - boat.position.y - LOCK.y) / SPOON;
          const cross = (.029 - .021 * pressure) * Math.exp(-9 * sweep * sweep) * side;
          pivot.rotation.set(side * square * Math.PI / 2, yaw, Math.asin(dip) + cross);
          pivot.updateMatrix();
          oars.setMatrixAt((rower * 2) + i, matrix.multiplyMatrices(boat.matrix, pivot.matrix));
          if (impacts && pressure > .12 && range < 33) {
            way.set(SPOON, 0, 0).applyMatrix4(matrix);
            const engaged = Math.min(1, (33 - range) / 9) * (pressure - .12) / .88;
            impacts.push({ x: way.x, z: -way.z, radius: .13, strength: .98 * engaged,
              spray: engaged * (6 + 92 * (1 - pressure)) });
          }
          // One hand over the other where the handles cross.
          hand.set(HANDLE, 0, 0).applyMatrix4(pivot.matrix);
          part.copy(pivot.matrix).setPosition(hand);
          hands.setMatrixAt(rower * 2 + i, matrix.multiplyMatrices(boat.matrix, part));
          shoulder.set(side * .171, TRUNK * .933, .007).applyAxisAngle(X, lean).add(hip);
          joint(shoulder, hand, UPPER, FORE, pole.set(side * 1.25, -.66, -.95), elbow);
          segment(slot + 4 + i, shoulder, elbow, .108);
          segment(slot + 6 + i, elbow, hand, .088);
          from.copy(hip).setX(side * 0.09).setY(0.34);
          foot.set(side * .09, .185, z + .762);
          joint(from, foot, THIGH, SHIN, pole.set(side * .056, 1, 0), knee);
          segment(slot + i, from, knee, .15);
          segment(slot + 2 + i, knee, foot, .114);
        }
      }
    });
    if (hidden === CREWS) group.visible = false;
    else for (const mesh of [...hulls, oars, trunks, heads, hands, limbs]) mesh.instanceMatrix.needsUpdate = true;
  };
}
