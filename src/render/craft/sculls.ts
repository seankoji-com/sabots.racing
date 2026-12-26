// The rowing quads: two carbon shells and the eight rowers in them. Everything is instanced, so both crews together are a
// few draws. Each rower follows the oars: up the slide with straight arms to the catch, legs, back and arms to the finish.
import {
  CapsuleGeometry, Color, CylinderGeometry, DoubleSide, Frustum, Group, InstancedMesh, Matrix4, MeshStandardMaterial, Object3D, Quaternion,
  Sphere, SphereGeometry, Vector3, type BufferGeometry, type Camera, type Scene,
} from "three";
import { ROWING_LANES, rowingPose } from "../../sim/rowers";
import { toWorld, yawFor } from "../frame";
import { Bucket } from "../sabot/hull";
import { dimSkyLight } from "../sabot/skylight";
import { mould, pipe, type Point, sheet } from "./kit";
import { CREW, LOCK, seatAt, SPOON, strokeAt } from "./stroke";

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
  const outline: [number, number][] = [[0.03, 0.155], [0.12, 0.155], [0.24, 0.13], [0.38, 0.165], [0.47, 0.175], [.518, .138], [.54, .095], [.55, .053]];
  const jersey = (u: number, v: number): Point => {
    const s = v * (outline.length - 1), k = Math.min(outline.length - 2, Math.floor(s)), f = s - k;
    const y = outline[k][0] + (outline[k + 1][0] - outline[k][0]) * f;
    const r = outline[k][1] + (outline[k + 1][1] - outline[k][1]) * f;
    const a = u * Math.PI * 2;
    return [r * Math.cos(a) * (1 + .12 * Math.min(1, y * 2)), y, .68 * r * Math.sin(a)];
  };
  sheet(b, 0xffffff, 16, 14, jersey);
  for (const side of [0, .5]) {
    for (const [left, right, ink] of [[-.042, .015, 0x162334], [.015, .032, 0xeee8da]]) {
      sheet(b, ink, 3, 12, (u, v) => {
        const [x, y, z] = jersey(side + left + (right - left) * u + .038 * (1 - v), .04 + .66 * v);
        return [x * 1.025, y, z * 1.025];
      });
    }
  }
  b.add(new CylinderGeometry(.078, .088, .022, 14).scale(1, 1, .82).translate(0, .554, 0), 0x172637);
  return b.build();
}

/** A head on its neck, facing +Z, in a peaked cap. */
function head() {
  const b = new Bucket(), skin = 0xffffff;
  b.add(new CylinderGeometry(0.047, 0.053, 0.128, 12).translate(0, 0.018, 0), skin);
  b.add(new SphereGeometry(0.1, 14, 10).scale(0.84, 1.12, 0.96).translate(0, 0.15, 0.012), skin);
  b.add(new SphereGeometry(1, 12, 7).scale(.068, .068, .078).translate(0, .104, .027), skin);
  b.add(new SphereGeometry(0.02, 8, 6).scale(0.8, 1, 1.3).translate(0, 0.142, 0.108), skin);
  b.add(new SphereGeometry(0.103, 12, 5, 0, Math.PI * 2, Math.PI * 0.42, Math.PI * 0.26).rotateX(-.62).scale(.91, 1.06, 1.035).translate(0, .169, -.006), 0x4a3020);
  b.add(new SphereGeometry(1, 12, 7).scale(.088, .072, .085).translate(0, .163, -.022), 0x492c1b);
  b.add(new SphereGeometry(0.108, 14, 5, 0, Math.PI * 2, 0, Math.PI * 0.46).scale(0.88, 1.06, 1).translate(0, 0.168, 0.005), 0xf7f7f3);
  b.add(new SphereGeometry(0.085, 10, 3, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(0.85, 0.16, 1).translate(0, 0.185, 0.085), 0xf7f7f3);
  // The temples pass over the ears. The lower lip is just a short shaded edge.
  for (const side of [-1, 1]) {
    b.add(new SphereGeometry(.02, 7, 5).scale(.55, 1.16, .82).translate(side * .082, .137, .008), skin);
    b.add(new SphereGeometry(.043, 9, 5).scale(.98, .54, .29).rotateY(side * .47)
      .translate(side * .039, .158, .103), 0x182634);
    pipe(b, 0x273746, .006, [0, .164, .114], [side * .055, .164, .099],
      [side * .085, .163, .059], [side * .086, .15, -.022]);
  }
  pipe(b, 0x673c32, .003, [-.019, .1, .104], [0, .098, .106], [.019, .1, .104]);
  return b.build();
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
  // Thighs, shins, upper arms and forearms, a pair of each: one unit-long limb, stretched to fit.
  const limb = new Bucket();
  limb.add(new CapsuleGeometry(.5, 3.6, 3, 9).scale(1, .263, 1).translate(0, 0.5, 0), 0xffffff);
  const limbs = instanced(limb.build(), CREWS * CREW * 8, 0.75);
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
  return (time: number, visible: boolean, camera?: Camera, wave?: (x: number, z: number, time: number) => number, sceneTime = time) => {
    group.visible = visible;
    if (!visible) return;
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
      const close = !camera || reach.center.distanceToSquared(camera.position) < 60 ** 2;
      const heave = close && wave ? .32 * wave(pose.x, pose.z, sceneTime) : 0;
      toWorld(pose.x, pose.z, heave + .014 * Math.sin(phase), boat.position);
      boat.rotation.y = yawFor(pose.heading);
      boat.updateMatrix();
      for (const mesh of hulls) mesh.setMatrixAt(crew, boat.matrix);
      for (let k = 0; k < CREW; k++) {
        const rower = crew * CREW + k, z = seatAt(k), slot = rower * 8;
        const { slide, lean, sweep, height, square } = strokeAt(time, lane, k);
        hip.set(0, .31, z - .142 + .414 * slide);
        turn.setFromAxisAngle(X, lean);
        trunks.setMatrixAt(rower, matrix.multiplyMatrices(boat.matrix, part.compose(hip, turn, size.set(1, 1, 1))));
        from.set(0, 0.57, 0).applyQuaternion(turn).add(hip);
        // Eyes on the horizon astern, whatever the back is doing.
        turn.setFromAxisAngle(X, lean * 0.25);
        heads.setMatrixAt(rower, matrix.multiplyMatrices(boat.matrix, part.compose(from, turn, size.set(1, 1, 1))));
        for (const side of [-1, 1]) {
          const i = side > 0 ? 1 : 0;
          pivot.position.set(side * LOCK.x, LOCK.y, z + LOCK.z);
          const yaw = (side < 0 ? Math.PI : 0) + side * sweep;
          // Roll the spoon about the shaft, then pitch it about its gate.
          // Each oar enters the passing wave, not a level plane under the shell.
          way.set(SPOON * Math.cos(yaw), 0, -SPOON * Math.sin(yaw)).add(pivot.position).applyMatrix4(boat.matrix);
          const level = close && wave ? wave(way.x, -way.z, sceneTime) : 0;
          const dip = (level + height - boat.position.y - LOCK.y) / SPOON;
          const cross = .029 * Math.exp(-9 * sweep * sweep) * side;
          pivot.rotation.set(side * square * Math.PI / 2, yaw, Math.asin(dip) + cross);
          pivot.updateMatrix();
          oars.setMatrixAt((rower * 2) + i, matrix.multiplyMatrices(boat.matrix, pivot.matrix));
          // One hand over the other where the handles cross.
          hand.set(HANDLE, 0, 0).applyMatrix4(pivot.matrix);
          part.copy(pivot.matrix).setPosition(hand);
          hands.setMatrixAt(rower * 2 + i, matrix.multiplyMatrices(boat.matrix, part));
          shoulder.set(side * 0.18, TRUNK * 0.96, 0).applyAxisAngle(X, lean).add(hip);
          joint(shoulder, hand, UPPER, FORE, pole.set(side * 1.25, -.66, -.95), elbow);
          segment(slot + 4 + i, shoulder, elbow, 0.096);
          segment(slot + 6 + i, elbow, hand, 0.078);
          from.copy(hip).setX(side * 0.09).setY(0.34);
          foot.set(side * .09, .185, z + .762);
          joint(from, foot, THIGH, SHIN, pole.set(side * .056, 1, 0), knee);
          segment(slot + i, from, knee, 0.135);
          segment(slot + 2 + i, knee, foot, 0.095);
        }
      }
    });
    if (hidden === CREWS) group.visible = false;
    else for (const mesh of [...hulls, oars, trunks, heads, hands, limbs]) mesh.instanceMatrix.needsUpdate = true;
  };
}
