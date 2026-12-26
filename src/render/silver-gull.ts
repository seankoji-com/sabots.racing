// One adult silver gull in its resting pose. The flock shares its colours, sections and surface normals.
import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from "three";

/** Half the wingspan in metres. A silver gull spans about 0.95 m; drawn half as big again, it reads from a dinghy. */
export const WING = 0.74;
/** The body in side view, in mm, from the tip of the bill to the tail.
 * Each cross-section gives forward, height, half-width and half-depth. */
const PROFILE = [
  [343, 13, .6, .6], [338, 18, 4, 5], [321, 21, 6, 8], [278, 27, 10, 10], [269, 28, 13, 12],
  [262, 29, 25, 26], [249, 33, 36, 40], [224, 36, 43, 46], [202, 36, 44, 45], [179, 28, 40, 41],
  [159, 15, 40, 44], [127, 2, 49, 55], [80, -9, 62, 68], [18, -16, 73, 74],
  [-55, -17, 70, 67], [-114, -11, 58, 53], [-169, -5, 48, 38], [-218, 0, 45, 23],
  [-257, 0, 55, 10], [-298, -2, 78, 6], [-329, -6, 96, 3], [-347, -8, 92, 1],
] as const;
const ROUND = 16;
// Distance out from the shoulder and the leading and trailing edges. The wrist leads the elbow.
// Shorter primaries end in a succession of steps inside the long, black-tipped flight feathers.
const RIBS = [
  [0, 108, -133], [.065, 104, -145], [.15, 85, -153], [.23, 81, -158], [.29, 89, -154], [.37, 114, -140],
  [.45, 138, -135], [.5, 148, -131], [.55, 153, -124], [.595, 152, -132], [.627, 148, -121],
  [.655, 144, -132], [.673, 140, -123], [.7, 134, -135], [.717, 128, -122],
  [.75, 114, -139], [.771, 104, -127], [.8, 89, -142], [.81, 82, -130], [.84, 65, -145],
  [.85, 56, -133], [.879, 38, -152], [.884, 33, -139],
  [.901, 18, -155], [.91, 9, -142], [.927, -8, -154], [.962, -50, -159], [.984, -88, -159], [1, -143, -153],
] as const;
// Fraction of the chord from the leading edge, then height as a fraction of chord, over and back underneath.
const SECTION = [
  [0, 0], [.047, .047], [.25, .087], [.6, .068], [.87, .021], [1, -.012],
  [.87, .002], [.6, .015], [.25, -.006], [.047, -.032],
] as const;
export const SHOULDER = .029;

export function silverGull() {
  const points: Vector3[] = [], colours: number[] = [], index: number[] = [];
  const white = new Color(0xe7e5dc), silver = new Color(0xa6b1bd), black = new Color(0x232938);
  const bill = new Color(0xd63d18), pupil = new Color(0x100f11);
  // Join successive closed rings, winding the left and right wings opposite ways.
  function loft(rows: number, width: number, side = 1) {
    const start = points.length;
    for (let ring = 0; ring + 1 < rows; ring++) for (let k = 0; k < width; k++) {
      const a = start + ring * width + k, b = a + (k + 1 === width ? 1 - width : 1);
      if (side > 0) index.push(a, b, a + width, b, b + width, a + width);
      else index.push(a, a + width, b, b, a + width, b + width);
    }
  }

  function point(x: number, y: number, forward: number, colour: Color, shade = 1) {
    points.push(new Vector3(x, y, -forward).multiplyScalar(.001));
    colours.push(colour.r * shade, colour.g * shade, colour.b * shade, 1);
  }

  loft(PROFILE.length, ROUND);
  for (const [along, ride, width, depth] of PROFILE) for (let k = 0; k < ROUND; k++) {
    const a = k * 2 * Math.PI / ROUND, x = Math.cos(a), y = Math.sin(a);
    const fan = along === -347 ? 16 * x * x + (k % 2) * 3 : 0;
    const mantle = along < 117 && along > -226 && y > .18;
    const shade = Math.abs(along) < 146 && Math.abs(x) > .89 && y < .45 ? .74 : 1;
    point(x * width, ride + y * depth, along + fan, along >= 269 ? bill : mantle ? silver : white, shade);
  }
  for (const side of [1, -1]) {
    loft(3, 8, -side);
    for (const r of [.01, 6, 9]) for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4, back = r * Math.sin(a);
      point(side * (43 + .29 * (back - r)), 43 + r * Math.cos(a), 237 - back, r > 6 ? bill : pupil);
    }
    // In flight the red feet trail close together, just below the tail.
    loft(4, 6);
    for (const [aft, drop, width, depth] of [[126, 47, 5, 7], [162, 46, 4, 6], [192, 36, 7, 4], [226, 29, 13, 1]]) {
      for (let k = 0; k < 6; k++) {
        const a = k * Math.PI / 3;
        point(side * 17 + width * Math.cos(a), depth * Math.sin(a) - drop, -aft, bill, .64);
      }
    }
  }
  const body = points.length;
  const wings = [1, -1].map(side => {
    loft(RIBS.length, SECTION.length, side);
    const ribs = RIBS.map(([out, lead, trail]) => {
      const start = points.length, chord = lead - trail;
      const reach = side * (SHOULDER + out * (WING - SHOULDER));
      for (const [back, rise] of SECTION) {
        const tips = out > .89 || out > .8 && back > .23 || out > .74 && back > .58 && back < 1;
        const mirror = out > .92 && out < .98 && back > .24 && back < .66;
        const edge = out > .52 && back < .06 || back > .87;
        const tint = mirror ? white : tips ? black : edge ? white : silver;
        const shade = .93 + .07 * Math.cos(back * 7) - .25 * Math.max(0, 1 - out * 6);
        point(reach * 1000, rise * chord, lead - back * chord, tint, shade);
      }
      return { out, start, end: points.length, pivot: new Vector3(reach, 0, (.23 * chord - lead) / 1000) };
    });
    return { side, ribs };
  });

  const shape = new BufferGeometry();
  shape.setAttribute("position", new Float32BufferAttribute(points.flatMap(p => p.toArray()), 3));
  shape.setIndex(index);
  shape.computeVertexNormals();
  const normals = points.map((_, i) => new Vector3().fromBufferAttribute(shape.attributes.normal, i));
  return { points, normals, colours, index, body, wings };
}
