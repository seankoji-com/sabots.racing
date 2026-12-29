import { Color, Group, InstancedMesh, Matrix4, Mesh, Sphere, Vector3 } from "three";
import { HARBOUR } from "../../harbour/crossings";
import { radians, type Point } from "../../sim/math";
import { sceneryMaterial } from "../environment/build";
import { INK, RED, RIVET, WHITE, site } from "./site";

const tau = Math.PI * 2;

// The wheel rotates about its axle. All the suspended cabins share one
// geometry and translate around the rim without rotating with the spokes.
export function bigWheel() {
  const group = new Group();
  group.name = "Luna Park";
  group.position.set(3741, 25, 1265);
  group.rotation.y = radians(-55);
  const support = site(0, 0, 0), rim = site(0, 0, 0), cabin = site(0, 0, 0);
  const point = (i: number, z: number, r: number) =>
    rim.at(Math.sin(tau * i / 24) * r, r * Math.cos(tau * i / 24), z);
  for (const side of [-2, 2]) {
    for (let i = 0; i < 24; i++) {
      rim.bar(point(i, side, 19), point(i + 1, side, 19), .37, WHITE);
      rim.bar(point(i, side, 17.4), point(i + 1, side, 17.4), .21, RED);
      rim.bar(rim.at(0, 0, side), point(i, side, 19), .15, 0xf6d495);
      rim.bar(point(i, side, 17.4), point(i + 1, side, 19), .15, WHITE);
      if (side > 0) rim.bar(point(i, -2, 19), point(i, 2, 19), .17, RIVET);
    }
    for (const x of [-11, 11]) support.bar(support.at(x, -24, side * 2), support.at(0, 0, side), 1, WHITE);
  }
  support.box(0, -21, 0, 33, 7, 15, RED, WHITE);
  for (let i = -5; i <= 5; i++) {
    support.box(2.8 * i, -20.09, -7.54, 2.21, 3.61, .25, INK);
    support.box(2.8 * i, -18.11, -8, 2.8, .38, 1.98, i % 2 ? WHITE : RED);
  }
  cabin.b.tint = 1;
  cabin.box(0, -1.88, 0, 2.28, 1.13, 3.4, WHITE);
  cabin.box(0, -.25, 0, 2.35, .38, 3.5, WHITE);
  cabin.b.tint = 0;
  cabin.box(0, -.91, 0, 2.12, 1.1, 3.16, 0x294254);
  const material = sceneryMaterial({ doubleSided: true });
  const wheel = new Mesh(rim.b.build(), material);
  const cars = new InstancedMesh(cabin.b.build(), sceneryMaterial({ tinted: true }), 24);
  cars.boundingSphere = new Sphere(new Vector3(), 23);
  const paint = new Color(), matrix = new Matrix4();
  for (let i = 0; i < 24; i++) cars.setColorAt(i, paint.setHex([RED, 0x139b94, 0xfdba36][i % 3]));
  group.add(new Mesh(support.b.build(), material), wheel, cars);
  let last = -1;
  function update(at: Point, time: number) {
    group.visible = (at.x - 3741) ** 2 + (at.z + 1265) ** 2 < 3180 ** 2;
    if (!group.visible || last === time) return;
    last = time;
    const turn = time * tau / 98;
    wheel.rotation.z = -turn;
    for (let i = 0; i < 24; i++) {
      const a = i * tau / 24 + turn;
      cars.setMatrixAt(i, matrix.makeTranslation(19 * Math.sin(a), 19 * Math.cos(a), 0));
    }
    cars.instanceMatrix.needsUpdate = true;
  }
  return { group, update };
}

// Paired rows of saloon windows and yellow vestibules on the western
// tracks. A car pitches down only after reaching a sloping approach.
export function northShoreLine() {
  const { b, at, box } = site(0, 0, 0);
  box(0, 2.39, 0, 3.05, 4.38, 19.5, 0xc2c7c5, RIVET);
  box(0, 2.37, 0, 2.88, 3.79, 20.19, INK);
  for (const side of [-1, 1]) {
    box(0, 2.58, side * 9.84, 2.98, 3.91, .28, 0xf2a32b);
    box(0, 3.1, side * 10.11, 2.74, 1.68, .12, INK);
    const x = side * 1.56;
    for (const z of [-7.7, 7.7]) box(x, 2.3, z, .11, 3.95, 2.18, 0xf6b42d);
    for (let i = -3; i <= 3; i++) for (const h of [1.34, 3.4]) {
      const z = i * 1.83;
      b.quad(at(x, h - .58, z - .83), at(x, h + .58, z - .83),
        at(x, h + .58, z + .83), at(x, h - .58, z + .83), INK);
    }
  }
  const train = new InstancedMesh(b.build(), sceneryMaterial({ doubleSided: true }), 8);
  train.name = "North Shore train";
  train.userData.noReflect = true;
  train.position.set(HARBOUR.x, 57, -HARBOUR.z);
  train.rotation.y = -radians(HARBOUR.heading);
  train.boundingSphere = new Sphere(new Vector3(), 110);
  const matrix = new Matrix4();
  function update(at: Point, time: number) {
    const cycle = time + 61, sign = Math.floor(cycle / 129) % 2 === 0 ? 1 : -1;
    const u = (cycle % 129 - 53) * 16.4 * sign;
    train.visible = Math.abs(u) < 869 && (at.x - HARBOUR.x) ** 2 + (at.z - HARBOUR.z) ** 2 < 2270 ** 2;
    if (!train.visible) return;
    train.boundingSphere!.center.set(-9, 0, -u);
    let count = 0;
    for (let i = 0; i < 8; i++) {
      const along = u + (i - 3.5) * 20.4;
      if (Math.abs(along) >= 781) continue;
      const ramp = Math.max(0, Math.abs(along) - 574);
      matrix.makeRotationX(ramp ? -Math.sign(along) * Math.atan(4.7 / 36) : 0);
      matrix.setPosition(-8.95 - sign * 2.06, -ramp * 4.7 / 36 - Math.max(0, ramp - 164) * .18, -along);
      train.setMatrixAt(count++, matrix);
    }
    train.count = count;
    train.instanceMatrix.needsUpdate = true;
  }
  return { train, update };
}
