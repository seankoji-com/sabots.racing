// Waterfront elevations in local metres, looking inland. +Z is out towards the water.
// Lane Cove's own, more detailed, is ../environment/club.ts. Each has the size, shape and colours of the boatshed that
// stands there. The board on it gives the place, never a club's name. See docs/clubs.md.
import { Group, Matrix4, Mesh, Vector3 } from "three";
import { CLUBS, HOME, type Club, type ClubId } from "../../harbour/clubs";
import { radians } from "../../sim/math";
import { dinghy } from "../craft/club-fleet";
import { MeshBuilder, sceneryMaterial } from "../environment/build";
import { boards, concrete, glazing, Paint, sign, tone, weatherboards, type Face, type Floor } from "../environment/club-fittings";
import { hash } from "../environment/data";

const WHITE = 0xf4f0e4, INK = 0x213d51, WOOD = 0x936747, DECK = 0xbe9873;
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
interface Elevation {
  wall: number;
  roof: number;
  shape: "gable" | "hip" | "curves" | "flat" | "pitched";
  upper: boolean;
  lawn?: boolean;
  piles?: boolean;
}

const buildings: Record<Exclude<ClubId, "lane-cove">, Elevation> = {
  greenwich: { wall: 0xc3d0c8, roof: 0x87949b, shape: "gable", upper: false, piles: true },
  drummoyne: { wall: 0xe6d7bd, roof: 0xd2d4d0, shape: "curves", upper: true },
  abbotsford: { wall: 0xc2cbcb, roof: 0x647583, shape: "pitched", upper: true, piles: true },
  "watsons-bay": { wall: 0x2d3234, roof: 0xb8442d, shape: "hip", upper: true, piles: true },
  "rose-bay": { wall: 0xe5e3d9, roof: 0x8f9ca4, shape: "flat", upper: true },
  northbridge: { wall: 0x477869, roof: 0x637578, shape: "pitched", upper: false, piles: true },
  putney: { wall: 0xd2d3c7, roof: 0x688595, shape: "gable", upper: true, piles: true },
  "hunters-hill": { wall: 0xb7c2c7, roof: 0x7e8b94, shape: "pitched", upper: true, lawn: true },
  "manns-point": { wall: 0xe4dec6, roof: 0x535e64, shape: "pitched", upper: true },
  "rodd-point": { wall: 0x658675, roof: 0x416d61, shape: "pitched", upper: true, lawn: true },
  "snails-bay": { wall: 0x9a7b5a, roof: 0x767b7b, shape: "gable", upper: false, piles: true },
};

function model(club: Club, id: keyof typeof buildings) {
  const style = buildings[id], length = club.apron, board = club.name.toUpperCase();
  const b = new MeshBuilder(), paint = new Paint();
  const w = club.shed.width / 2, d = club.shed.depth / 2;
  const floor = 1.42, level = floor + 3.6, eave = level + (style.upper ? 3.6 : .45);
  const front: Face = (x, y, out) => v(x, y, d + out);
  const box = (x: number, y: number, z: number, width: number, height: number, depth: number, colour: number) =>
    b.box(v(x, y, z), v(width, height, depth), 0, colour);
  const block = (low: number, top: number, colour: number) =>
    box(0, (low + top) / 2, 0, w * 2, top - low, d * 2, colour);
  const deck = style.lawn ? 0x7da254 : style.piles ? DECK : 0xaaa69d;
  const floating = id === "northbridge";
  const training = id === "greenwich";
  const roseBay = id === "rose-bay";
  const rail = id === "putney" ? WOOD : WHITE;

  if (style.piles) {
    for (let x = -w; x <= w + .1; x += w / 2) {
      for (let z = length - .25; z > -d; z -= 4.2)
        b.cylinder(v(x, -2, z), .19, floor + 2, id === "watsons-bay" ? WHITE : 0x625448, 6);
    }
    boards(paint, (u, t) => v((2*u - 1) * (w + .35), floor + .05, d + (length - d) * t), 36, 47);
  } else block(-1, floor, 0x998773);
  box(0, floor - .24, (length - d) / 2, w * 2 + .7, .47, length + d, deck);
  if (!style.piles) {
    // A worn lane down to the slip and shade under the overhang. Bake the variation
    // into the yard so that even the long rigging aprons need no extra materials.
    const across = Math.ceil(w), down = Math.ceil((length - d) / 2);
    const corner = (i: number, j: number) => {
      const x = (i * 2 / across - 1) * (w + .35), z = j * (length - d) / down;
      const shadow = Math.min(1, .47 + z * .135);
      const path = Math.max(0, 1 - Math.abs(x) / 4);
      const c = tone(deck, (.86 + .24 * hash(i, j)) * shadow);
      return { point: v(x, floor + .018, d + z), c: c.lerp(tone(0xbdac88, shadow), path * (style.lawn ? .42 : .11)) };
    };
    for (let i = 0; i < across; i++) for (let j = 0; j < down; j++) {
      const corners = [corner(i, j), corner(i, j+1), corner(i+1, j+1), corner(i+1, j)];
      paint.quad(corners.map(k => k.point), corners.map(k => k.c));
    }
    // Solid sandstone edge under the rigging lawn or paved yard.
    const blocks = Math.ceil(w);
    for (let k = 0; k < blocks; k++) {
      const shade = [0x9d815b, 0xb3976c, 0xb79e82, 0x967c60][k % 4];
      box(-w + (2*k + 1) * w / blocks, .25, length - .58, 2*w / blocks - .018, 2, 1.22, shade);
    }
  }
  if (floating) {
    // Timber fingers lead down to two white floating pontoons at Northbridge.
    for (const side of [-1, 1]) {
      const x = side * w * .62;
      boards(paint, (u,t) => v(x + 1.45 * (u - .5), floor + .08 - t * 1.04, length + t * 5), 24, 14);
      box(x, .18, length + 6.4, 3.1, .56, 3.15, WHITE);
      box(x, .45, length + 6.4, 3.1, .09, 3.15, 0x8f978b);
      b.cylinder(v(x + side * 1.38, -2, length + 7.8), .1, 3.2, INK, 7);
    }
  } else {
    const rampWidth = Math.min(9, w * (training ? .68 : 1.1));
    // Where the ramp lies past the end of the yard, a landing beside the water reaches out to it.
    const slip = club.side ?? 0, hand = Math.sign(slip), yard = w + .35;
    const wide = Math.abs(slip) + rampWidth / 2 + .8 - yard, deep = Math.min(length - d, 12);
    if (hand && wide > 0) {
      const middle = hand * (yard + wide / 2);
      box(middle, floor - .24, length - deep / 2, wide, .47, deep, deck);
      if (style.piles) {
        for (let z = length - .25; z > length - deep; z -= 4.2) b.cylinder(v(hand * (yard + wide - .4), -2, z), .19, floor + 2, 0x625448, 6);
        boards(paint, (u, t) => v(middle + (u - .5) * wide, floor + .05, length - deep * (1 - t)), 14, 16);
      } else box(middle, .25, length - .58, wide, 2, 1.22, 0xb3976c);
    }
    const ramp: Floor = (u, t) =>
      v(slip + (u - .5) * rampWidth, floor + .09 - t * (floor + .74), length - .2 + t * 11);
    if (style.piles) boards(paint, ramp, 56, 36);
    else concrete(paint, ramp, 28, 13, false);
    if (training) {
      for (const side of [-1, 1]) {
        for (let n = 0; n <= 3; n++) {
          box(side * (rampWidth/2 + (w - rampWidth/2)*n/3), floor + .55, length, .07, 1.1, .07, WHITE);
        }
        for (const y of [.55, 1.06])
          box(side * (w + rampWidth/2)/2, floor + y, length, w - rampWidth/2, .08, .08, WHITE);
      }
    }
  }

  block(floor, level, id === "manns-point" ? 0x925941 : style.wall);
  if (style.upper) block(level, eave, style.wall);
  if (style.piles || id === "rodd-point") weatherboards(paint, front, -w, w, floor, eave, style.wall);
  if (id === "drummoyne") glazing(paint, front, -w + .5, w - .5, floor + .38, level - .32, 22, { frame: INK });
  else {
    const bays = Math.max(2, Math.round(w / 2.3));
    const bay = (2 * w - 1) / bays;
    for (let k = 0; k < bays; k++) {
      const x = -w + .5 + (k + .5) * bay;
      box(x, floor + 1.44, d + .09, bay - .45, 2.88, .08, 0x263336);
      if (id === "snails-bay") {
        for (let j = 0; j < 12; j++) box(x + (j - 5.5) * (bay - .5) / 12, floor + 1.45, d + .16,
          (bay - .5) / 12 - .018, 2.86, .12, j % 2 ? WOOD : 0x825d43);
        for (const y of [.4, 2.5]) box(x, floor + y, d + .25, bay - .46, .13, .1, 0x66442b);
      } else if (k === 0 || id === "watsons-bay") {
        const colour = id === "watsons-bay" ? WHITE : 0x849397;
        for (let n = 0; n < 15; n++) box(x, floor + .1 + n * .19, d + .14, bay - .51, .17, .05, colour);
      } else {
        for (let n = 0; n < 3; n++) {
          box(x, floor + .32 + n * .86, d + .22, bay - .6, .12, .62, WOOD);
          b.cylinder(front(x, floor + .4 + n * .86, .24), .46, .3, n === 1 ? 0x609aba : WHITE, 8, .55);
        }
      }
    }
  }
  if (style.upper) {
    const va = id === "watsons-bay";
    const lights = Math.round(w * (va ? .7 : 1.24));
    glazing(paint, front, -w + .58, w - .58, level + .55, eave - .62, lights, { frame: roseBay ? INK : rail });
    for (const side of [-1, 1]) {
      const wall: Face = (z, y, out) => v((w + out) * side, y, z);
      glazing(paint, wall, -d + 1, d - 1, level + .85, eave - .8, Math.ceil(d), { frame: WHITE, fine: false });
    }
    // Veranda, projecting slab, balusters, two rails and the columns under the canopy.
    box(0, level - .1, d + .84, w * 2 + .45, .3, 2.2, WHITE);
    for (let k = 0; k <= 2 * lights; k++) {
      const x = (k / lights - 1) * w;
      box(x, level + .53, d + 1.86, .06, 1.06, .06, rail);
      if (!(k % 4)) box(x, (eave + floor) / 2, d + 1.6, .14, eave - floor, .14, WHITE);
    }
    for (const y of [.5, 1.06]) box(0, level + y, d + 1.86, 2 * w + .2, .08, .1, rail);
    if (va) {
      for (let k = 0; k < 21; k++) {
        const x = 5.5 - k * .31, y = floor + (k + 1) * (level - floor) / 21;
        box(x, y, d + 2.68, .35, .13, 1.28, WOOD);
        box(x, y + .5, d + 3.28, .055, 1, .055, WHITE);
      }
      paint.line(WHITE, .06, [front(5.5, floor + 1.17, 3.28), front(-.7, level + 1, 3.28)]);
    }
  }

  const x = w + .65, z = d + (style.upper ? 2 : .7), roof = style.roof;
  switch (style.shape) {
    case "curves": {
      box(0, eave, 0, w * 2, .38, 2 * d, roof);
      box(-2, eave + 1.9, -3, w * 1.25, 3.8, d, style.wall);
      box(-2, eave + 3.95, -3, w * 1.28, .42, d + .8, roof);
      glazing(paint, (x, y, o) => v(x, y, -3 + d/2 + o), -w * .7, w * .48, eave + .6, eave + 3.55, 13);
      for (let k = 0; k < 6; k++) box(-x + k * .4*x, level + 1.9, z, .16, 4, .16, WHITE);
      // The open shade frame on the apron beside the doors.
      for (let n = 0; n <= 8; n++) {
        const u = -w + 2 * n;
        box(u, level - .8, z + 4, .12, .14, 8, WHITE);
        if (n % 4 === 0) box(u, floor + 1.4, z + 8, .13, 2.8, .13, WHITE);
      }
      box(8 - w, level - .8, z + 8, 16.1, .18, .14, WHITE);
      for (let k = 0; k < 5; k++) {
        const arc = (i: number, depth: number, drop = 0) =>
          v(-x + 2 * x * (k + i / 12) / 5, eave + .85 * Math.sin(i * Math.PI / 12) - drop, depth);
        for (let i = 0; i < 12; i++) {
          b.quad(arc(i, z), arc(i + 1, z), arc(i + 1, d - 6), arc(i, d - 6), roof);
          b.quad(arc(i, z), arc(i + 1, z), arc(i + 1, z, .26), arc(i, z, .26), WHITE);
        }
      }
      break;
    }
    case "flat":
      box(0, eave, .65, 2 * x, .55, 2 * z, WHITE);
      box(0, eave + .36, 0, 2 * w, .25, 2 * d, roof);
      // Rose Bay's taller glazed wing and lower white awning.
      box(.42*w, eave + 1.92, 0, 1.15*w, 3.4, 2*d, style.wall);
      glazing(paint, (x,y,o) => v(x, y, d + o), -.14*w, .98*w, eave + .55, eave + 3.47, 13, { frame: INK });
      box(.42*w, eave + 3.7, .35, 1.2*w, .34, 2*d + 1.4, WHITE);
      for (let i = 0; i < 6; i++) {
        box(.02*w + i * 1.3, eave + 4.16, -2, .91, .7, .72, WHITE);
        box(.02*w + i * 1.3, eave + 4.17, -1.63, .62, .51, .04, 0x687686);
      }
      for (let i = 0; i < 16; i++) box(-.73*w, eave + .22 - (i/16)**2 * .7, d + i*.195, .58*w, .14, .24, WHITE);
      break;
    case "gable":
      for (const side of [-1, 1]) {
        b.quad(v(side * x, eave, z), v(side * x, eave, -z), v(0, eave + 2.5, -z), v(0, eave + 2.5, z), roof);
        b.tri(v(-x, eave, side * z), v(x, eave, side * z), v(0, eave + 2.5, side * z), style.wall);
        paint.line(WHITE, .095, [v(side * x, eave, z), v(0, eave + 2.5, z)]);
      }
      if (training) for (let i = -8; i <= 8; i++) {
        const h = 2 * (1 - Math.abs(i) / 9);
        box(i * .54, eave + h / 2, z + .04, .36, h, .07, 0x44564d);
      }
      break;
    default: {
      const ridge = style.shape === "hip" ? x * .44 : x;
      for (const side of [-1, 1]) {
        b.quad(v(-x, eave, side * z), v(x, eave, side * z), v(ridge, eave + 2.6, 0), v(-ridge, eave + 2.6, 0), roof);
        b.tri(v(side * x, eave, z), v(side * x, eave, -z), v(side * ridge, eave + 2.6, 0), style.shape === "hip" ? roof : style.wall);
        if (style.shape === "hip") {
          box(side * 3, eave + 1, z * .58, 2.15, 1.7, 1.8, WHITE);
          box(side * 3, eave + 1.27, z * .58 + .92, 1.62, .87, .1, INK);
          box(side * 3, eave + 1.89, z * .58, 2.45, .2, 2, roof);
        }
      }
    }
  }
  // As big as the wall has room for, along the eave.
  const nameHeight = Math.min(1.25, (2 * w - 1.4) * 10.7 / (13.3 + 6.8 * board.length));
  sign(paint, (u, y, out) => v(u, y, z + out), board, 0, eave - nameHeight * .7, nameHeight, roseBay ? .75 : .07);
  const cloth = Number.parseInt(club.colour.slice(1), 16);
  b.cylinder(v(-w, floor, length - .4), .069, 9, WHITE, 6, .04);
  b.tri(v(-w, floor + 9, length), v(-w, floor + 8.1, length), v(2.35 - w, floor + 8.46, length + .32), cloth);
  const rows = style.piles ? 1 : Math.max(1, Math.floor((length - d) / 12));
  for (let r = 0; r < rows; r++) {
    for (const side of [-1, 1]) {
      const sails = training ? [0xffda40, 0x1765b7, 0xffda40, 0x135bc2] : [cloth, WHITE, WHITE];
      const rig = dinghy(r % 3 ? [] : sails, false, false);
      const place = new Matrix4().makeRotationY(.5 * side + .06 * r);
      place.setPosition(side * (w - 1.75), floor + .07, length - 2 - r * 7.3);
      b.graft(rig, place);
      if (training) b.graft(dinghy(sails, false, false),
        new Matrix4().makeRotationY(side * .67).setPosition(side * 2.7, floor + .07, length - 2.8));
    }
  }
  if (roseBay || id === "drummoyne") {
    // Pairs of covered dinghies on their trolleys, with a clear lane to the ramp.
    for (let i = 0; i < (roseBay ? 24 : 6); i++) for (const side of [-1, 1]) {
      const x = side * (8 + i%2 * 5.8), z = length - 5 - Math.floor(i/2) * (roseBay ? 7 : 9);
      if (z < d + 3) break;
      const cover = [0xdce5ea, 0x3773ae, 0x9eaab2, 0x75a4be, 0xede7d9][i%5];
      box(x + .15, floor + .038, z, 3.4, .018, 1.44, 0x6a6661);
      box(x, floor + .3, z, 3.45, .38, 1.36, WHITE);
      for (const hand of [-1, 1]) {
        const lip = z + hand * .74, y = floor + .49;
        b.quad(v(x-1.9, y, lip), v(x+1.9, y, lip), v(x+1.7, y+.54, z), v(x-1.6, y+.62, z), cover);
        box(x, floor + .17, z + .61*hand, .3, .31, .13, INK);
      }
      b.cylinder(v(x - .91, floor + .4, z), .04, 6 + i%3, 0xc5ccd0, 5);
    }
  }
  paint.graftInto(b);
  return b.build();
}

export function clubhouses() {
  const group = new Group();
  group.name = "harbour-clubs";
  const material = sceneryMaterial({ doubleSided: true });
  for (const club of CLUBS) {
    if (club.id === HOME.id) continue;
    const mesh = new Mesh(model(club, club.id as keyof typeof buildings), material);
    mesh.name = "club-" + club.id;
    mesh.position.set(club.shed.x, 0, -club.shed.z);
    mesh.rotation.y = Math.PI - radians(club.shed.bearing);
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
  return group;
}
