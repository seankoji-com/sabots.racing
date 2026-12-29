import { CatmullRomCurve3, Mesh, Vector3 } from "three";
import { clamp, type Point } from "../../sim/math";
import { sceneryMaterial } from "../environment/build";
import { INK, RED, RIVET, STEEL, WHITE, site } from "./site";
import { sign } from "./wharves";

// The same high-wing floatplane is tied up at Rose Bay and flies the
// circuit. The origin is between its two floats, with the propeller north.
export function floatplane(frame: ReturnType<typeof site>, paint = RED) {
  const { at, b, box, bar } = frame;
  const glass = 0x193644;
  // Longitudinal stations, waterline to centre, half beam and half height.
  const stations = [[-5.55, 2.84, .08, .17], [-3.95, 2.62, .34, .39], [-1.77, 2.42, .73, .8],
    [.85, 2.42, .85, .98], [1.87, 2.38, .77, .89], [2.65, 2.28, .64, .72], [3.6, 2.29, .62, .68]];
  const body = (i: number, j: number) => {
    const [z, h, r, rise] = stations[i], a = Math.PI * j / 6;
    return at(Math.sin(a) * r, h + rise * Math.cos(a), z);
  };
  for (let i = 0; i < stations.length - 1; i++) for (let j = 0; j < 12; j++) {
    const stripe = j === 3 || j === 8;
    b.quad(body(i, j), body(i, j + 1), body(i + 1, j + 1), body(i + 1, j),
      i === 5 ? paint : i === 4 && (j < 2 || j > 9) ? glass : stripe ? paint : WHITE);
  }
  for (let j = 0; j < 12; j++) b.tri(at(0, 2.29, 3.62), body(6, j), body(6, j + 1), INK);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const z = i * .78 - 1.18, w = s * (i === 0 ? .8 : .874);
      b.quad(at(w, 2.53, z), at(w, 2.53, z + .66), at(w * .88, 3.08, z + .63), at(w * .85, 3.08, z), glass);
    }
    // High wing, a tapered red tip and diagonal lift struts.
    box(s * 3.34, 3.47, .51, 6.74, .22, 2.05, WHITE);
    box(s * 7.05, 3.46, .59, .75, .23, 1.8, paint);
    box(s * 1.29, 2.98, -4.37, 2.6, .13, 1.46, WHITE);
    box(s * 2.56, 3, -4.37, .27, .14, 1.16, paint);
    bar(at(s * .62, 1.97, 1.13), at(s * 4.17, 3.41, .97), .089, RIVET);
    bar(at(s * .58, 1.88, 1.08), at(s * 4.1, 3.41, -.23), .066, WHITE);
    // Kicked-up bow and stepped heel on each pontoon.
    const shoe = (z: number, y: number, x: number) => at(s * 1.24 + x, y, z);
    for (const side of [-1, 1]) {
      const x = side * .41;
      b.quad(shoe(-3.6, .47, x * .64), shoe(2.49, .55, x), shoe(2.49, -.17, x), shoe(-3.6, .05, x * .64), WHITE);
      b.quad(shoe(2.49, .55, x), shoe(3.73, .78, .05 * side), shoe(3.73, .63, .05 * side), shoe(2.49, -.17, x), WHITE);
      bar(shoe(-3.6, .37, x * .65), shoe(2.49, .37, x), .08, paint);
    }
    b.quad(shoe(-3.6, .47, -.27), shoe(2.49, .55, -.41), shoe(2.49, .55, .41), shoe(-3.6, .47, .27), RIVET);
    b.quad(shoe(-3.6, .05, -.27), shoe(2.49, -.17, -.41), shoe(2.49, -.17, .41), shoe(-3.6, .05, .27), STEEL);
    for (const z of [-1.02, 1.58]) {
      bar(at(s * .54, 1.88, z), shoe(z, .38, 0), .12, WHITE);
      bar(at(-s * .42, 1.82, z), shoe(z, .38, 0), .063, STEEL);
      box(0, .5, z, 2.43, .13, .14, RIVET);
    }
  }
  b.quad(at(0, 2.74, -5.55), at(0, 2.83, -3.08), at(0, 4.85, -4.6), at(0, 4.88, -5.37), paint);
  box(0, 4.69, -4.97, .086, .24, .83, WHITE);
  bar(at(0, 2.29, 3.62), at(0, 2.29, 4), .24, WHITE);
  for (let i = 0; i < 3; i++) {
    const a = i * 2 * Math.PI / 3;
    bar(at(0, 2.29, 3.86), at(Math.sin(a) * 1.2, 2.29 + Math.cos(a) * 1.2, 3.87), .104, INK);
  }
  return b;
}

export function roseBay() {
  const dock = site(8614, -3641, -25.62);
  const { at, b, box } = dock;
  box(-6.97, .61, 0, 3.63, .68, 52.99, 0x765743, 0xb1a894);
  for (const end of [-1, 1]) box(0, .56, end * 24.92, 17.69, .63, 3.14, 0x786551, 0xad9a82);
  for (const side of [-1, 1]) for (const pos of [-24, 0, 24]) {
    b.cylinder(at(side * 8.41, -1, pos), .24, 3.75, RIVET);
    b.cylinder(at(side * 8.41, 2.72, pos), .26, .44, WHITE);
  }
  // A weatherboard shelter at the head of the pontoon. The life
  // rings and steps face the open water between the two floatplanes.
  for (const j of [-1, 1]) {
    for (const k of [-1, 1]) box(-7 + j * 1.31, 2.56, 23.97 + k * 1.97, .14, 3.32, .14, WHITE);
    const centre = 23.97 + j * 1.97;
    const ring = (i: number) => at(-5.5, 2.6 + .48 * Math.cos(i * Math.PI / 6), centre + .48 * Math.sin(i * Math.PI / 6));
    for (let i = 0; i < 12; i++) dock.bar(ring(i), ring(i + 1), .15, i % 3 ? RED : WHITE);
    box(-6.28, 1.25, j * 1.23, 2, .16, .21, WHITE);
  }
  box(-7.05, 4.2, 23.97, 3.44, .21, 4.9, RIVET, WHITE);
  box(-8.26, 2.41, 23.97, .14, 3.15, 3.94, 0x356075);
  for (let i = 0; i < 3; i++) box(-5.12 + .44 * i, .88 - .23 * i, 0, .48, .18, 2.41, 0xb4936d);
  for (const offset of [-10, 10]) {
    const p = at(.02, .12, offset);
    floatplane(site(p.x, -p.z, -25.62, b), offset > 0 ? RED : 0x1c7191);
    dock.bar(at(-5.4, .97, offset + 3.7), at(-1.4, .51, offset + 2.4), .061, INK);
    dock.bar(at(-5.4, .97, offset - 4.5), at(-1.3, .49, offset - 2.4), .061, INK);
  }
  const lounge = site(8532, -3759, 10, b);
  lounge.box(0, 4.05, 0, 10, 4.88, 23.5, 0x36535b);
  lounge.box(0, 6.55, 0, 10.73, .69, 23.84, WHITE);
  lounge.box(0, 6.99, 0, 9.83, .34, 23.8, STEEL);
  lounge.box(0, 5.61, 11.84, 9.97, 1.54, .28, 0x17415b);
  sign(lounge, "ROSE BAY", 5.11, 12.08, 1.01, WHITE);
  for (const side of [-1, 1]) for (let i = -4; i <= 4; i++)
    lounge.box(side * 5.05, 4.21, i * 2.85, .21, 4.57, .24, 0xc4a684);
  return b;
}

// The route is a visual circuit in chart metres. Cover the low reaches
// above open water and climb past the skyline well above the bridge flags.
const route = [
  [8470, -3130, 45], [8020, -2670, 73], [7330, -2330, 101], [6300, -1940, 146], [5090, -1680, 182],
  [3970, -1630, 209], [2930, -1410, 202], [2070, -978, 161], [1260, -735, 131], [464, -552, 114],
  [-440, -785, 120], [-1230, -858, 129], [-2090, -731, 134], [-3300, -224, 121], [-4350, 30, 112],
  [-5540, 375, 125], [-6620, 1040, 147], [-7410, 1950, 158], [-7230, 2800, 169], [-6200, 2940, 185],
  [-4130, 1860, 177], [-2180, 735, 151], [-1060, 200, 123], [410, 191, 140], [1790, 550, 185],
  [3430, 886, 236], [4650, 737, 231], [5740, 1490, 206], [6850, 2180, 161], [8000, 1720, 128],
  [9240, 1320, 130], [10480, 1460, 161], [10920, 650, 152], [10110, -595, 132], [9280, -1450, 117],
  [9140, -2470, 84], [8910, -3180, 57], [8700, -3320, 49],
];

export function flight() {
  const path = new CatmullRomCurve3(route.map(([x, z, h]) => new Vector3(x, h, -z)), true);
  path.arcLengthDivisions = 640;
  const speed = 45, period = path.getLength() / speed;
  const plane = new Mesh(floatplane(site(0, 0, 0)).build(), sceneryMaterial({ doubleSided: true }));
  plane.name = "Rose Bay seaplane";
  plane.userData.noReflect = true;
  const last = new Vector3(), next = new Vector3();
  let phase = 0;
  // Start on the section ahead of this club. Thereafter the plane follows
  // one continuous route independent of where the player looks or sails.
  function launch(start: Point & { heading: number }) {
    const a = start.heading * Math.PI / 180;
    const x = start.x + Math.sin(a) * 722, z = start.z + Math.cos(a) * 722;
    let min = Infinity;
    for (let j = 0; j < 160; j++) {
      const p = path.getPointAt(j / 160, next), gap = (p.x - x) ** 2 + (p.z + z) ** 2;
      if (gap < min) { phase = j / 160; min = gap; }
    }
  }
  function update(at: Point, time: number) {
    const t = (time / period + phase) % 1, dt = .84 / period;
    const p = path.getPointAt(t, plane.position);
    plane.visible = (p.x - at.x) ** 2 + (p.z + at.z) ** 2 < 2480 ** 2;
    if (!plane.visible) return;
    path.getPointAt((t + 1 - dt) % 1, last).sub(p).negate();
    path.getPointAt((t + dt) % 1, next).sub(p);
    // Use the change in horizontal heading for a coordinated bank.
    const turn = Math.atan2(last.z * next.x - last.x * next.z, last.x * next.x + last.z * next.z);
    const bank = clamp(Math.atan2(speed * turn, 9.81 * .84), -.51, .51);
    const forward = last.add(next);
    plane.rotation.set(Math.atan2(forward.y, Math.hypot(forward.x, forward.z)),
      Math.atan2(-forward.x, -forward.z), bank, "YXZ");
  }
  return { plane, period, launch, update };
}
