// The rowing quads: two carbon shells and the eight rowers in them. Everything is instanced, so both crews together are a
// few draws. Each rower follows the oars: up the slide with straight arms to the catch, legs, back and arms to the finish.
import {
  BufferAttribute, Color, CylinderGeometry, DoubleSide, EqualStencilFunc, Frustum, GreaterDepth, Group, InstancedMesh, LatheGeometry,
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
  b.add(new SphereGeometry(1, 20, 10).scale(.163, .105, .124).translate(0, .023, .004), 0x1a2128);
  // A deep waistband covers the join, even at the top of the slide.
  sheet(b, 0x1b232e, 24, 6, (u, v) => {
    const a = u * 2 * Math.PI, r = .164 + .003 * Math.sin(v * Math.PI) - .002 * v;
    return [r * Math.cos(a), .03 + .078 * v, (.13 - .019 * v) * Math.sin(a) + .004 * (1 - v)];
  });
  const outline: [number, number][] = [[.09, .149], [.12, .146], [.24, .129], [.356, .161], [.439, .163], [.494, .135], [.526, .091], [.531, .052]];
  const jersey = (u: number, v: number): Point => {
    const s = v * (outline.length - 1), k = Math.min(outline.length - 2, Math.floor(s)), f = s - k;
    const y = outline[k][0] + (outline[k + 1][0] - outline[k][0]) * f;
    const r = outline[k][1] + (outline[k + 1][1] - outline[k][1]) * f;
    const a = u * Math.PI * 2;
    const crease = (1 - Math.min(1, Math.abs(y - .185) / .105)) * .003 * Math.sin(126 * y + 3 * Math.cos(a));
    const neck = Math.max(0, (v - .72) / .28);
    const front = Math.max(0, Math.sin(a));
    const rise = y + .007 * neck - .024 * neck * front ** 2;
    return [(r + crease) * Math.cos(a) * (1 + .12 * Math.min(1, y * 2)), rise, (.71 * r + crease) * Math.sin(a)];
  };
  const torsoStart = b.vertices;
  sheet(b, 0xffffff, 32, 31, (u, v) => jersey(u, v * .88));
  const torsoEnd = b.vertices;
  for (const side of [0, .5]) {
    for (const [left, right, ink] of [[-.042, .015, 0x162334], [.015, .032, 0xeee8da]]) {
      sheet(b, ink, 3, 12, (u, v) => {
        const [x, y, z] = jersey(side + left + (right - left) * u + .038 * (1 - v), .076 + .624 * v);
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
  // The neckline shares its hem with the jersey, even over the dip at the throat.
  sheet(b, 0x132335, 32, 5, (u, v) => jersey(u, .88 + .12 * v));
  // Crossed oars on the chest, repeated on the cap.
  for (const side of [-1, 1]) {
    sheet(b, 0xf2efde, 1, 8, (u, v) => {
      const t = .175 + side * (.048 * (v - .5) + (u - .5) * (v > .68 ? .017 : .005));
      const [x, y, z] = jersey(t, .509 + .082 * v);
      return [x * 1.03, y, z * 1.03];
    });
  }
  const geometry = b.build(), { position, color } = geometry.attributes;
  // The arms and ribs shade the folds in the singlet. Keep the trim out of the team tint.
  const cloth = new Uint8Array(position.count).fill(1, torsoStart, torsoEnd);
  geometry.setAttribute("jersey", new BufferAttribute(cloth, 1));
  for (let i = torsoStart; i < torsoEnd; i++) {
    const x = Math.abs(position.getX(i)), y = position.getY(i), z = position.getZ(i);
    const fold = Math.exp(-(((y - .185) / .08) ** 2));
    const collar = Math.exp(-(((y - .52) / .08) ** 2));
    const shade = .98 - .35 * collar - .18 * x / .18 + fold * (.1 * Math.sin(123 * y + 17 * z) - .11);
    color.setXYZ(i, shade, shade, shade);
  }
  return geometry;
}

/** A head on its neck, facing +Z, in a peaked cap. */
function head() {
  const b = new Bucket(), skin = 0xffffff;
  // The neck flares under the ear and into the trapezius. A little hollow either side
  // of the throat keeps the turn of the head visible even with the collar in shadow.
  sheet(b, skin, 24, 12, (u, v) => {
    const a = u * 2 * Math.PI, y = -.063 + .186 * v, front = Math.sin(a);
    const base = Math.exp(-(((y + .052) / .037) ** 2));
    const muscle = Math.exp(-(((front - .68 + 4 * y) / .22) ** 2));
    const throat = Math.exp(-(((y - .008) / .015) ** 2)) * Math.max(0, front) ** 8;
    const w = .046 + .033 * base + .008 * v * v + .004 * muscle;
    return [Math.cos(a) * w, y, -.013 + .014 * v + front * (.049 + .012 * base + .008 * v * v) + .004 * throat];
  });
  const faceStart = b.vertices;
  // Concentrate the rings at the mouth and nose. The cheeks, lips
  // and bridge are continuous with the jaw even in profile.
  const soft = (x: number, y: number) => Math.exp(-x * x - y * y);
  const face = (u: number, v: number): Point => {
    const a = (2 * u - 1) * Math.PI, phi = a - .52 * Math.sin(a);
    const lat = Math.PI * (v - .5) * .99;
    const r = Math.cos(lat), h = Math.sin(lat), jaw = Math.max(0, -h);
    const x = .083 * Math.sin(phi) * r * (1 - .14 * jaw);
    const y = .151 + .112 * h, ax = Math.abs(x);
    const chin = .008 * soft(ax / .032, (y - .064) / .017);
    const mouth = .007 * soft(ax / .027, (y - .096) / .013);
    const nose = .022 * soft(x / .013, (y - .129) / .015) + .012 * soft(x / .012, (y - .149) / .032);
    const cheek = .01 * soft((ax - .041) / .023, (y - .125) / .021);
    const z = .01 + .094 * Math.cos(phi) * r + .044 * jaw * jaw;
    return [x, y, z + (chin + mouth + nose + cheek) * Math.max(0, Math.cos(phi))];
  };
  sheet(b, skin, 34, 29, face);
  const earStart = b.vertices;
  for (const side of [-1, 1]) {
    b.add(new SphereGeometry(.019, 14, 9).scale(.54, 1.21, .83).translate(side * .081, .138, .002), skin);
    sheet(b, skin, 14, 5, (u, v) => {
      const a = 5.23 * u - .94, c = .0027 * Math.cos(2 * Math.PI * v);
      return [side * (.087 + .0031 * Math.sin(2 * Math.PI * v)), .141 + (.016 + c) * Math.sin(a),
        .001 + (.011 + c) * Math.cos(a) - .003 * Math.sin(a)];
    });
  }
  const hairStart = b.vertices;
  // The hairline runs behind the ear, then down to the nape.
  sheet(b, 0x382725, 42, 10, (u, v) => {
    const angle = (2 * u - 1) * Math.PI, front = Math.cos(angle);
    const edge = .132 + .056 * front + .035 * soft((front + .08) / .29, 0) + .016 * soft((front - .62) / .22, 0);
    const lock = .004 * Math.sin(11 * angle + .9) + .003 * Math.cos(17 * angle);
    const y = (edge + lock) * (1 - v) + .224 * v;
    const edgeTuck = .10 + .28 * Math.max(0, -front) ** 4;
    const r = Math.sqrt(1 - ((y - .152) / .122) ** 2) + lock * 2.3 - edgeTuck * Math.exp(-v * 20);
    return [.087 * Math.sin(angle) * r, y, .006 + .105 * front * r];
  });
  const capStart = b.vertices;
  // Cap with a curved peak, contrast underside and a pair of panel seams.
  b.add(new SphereGeometry(.109, 24, 11, 0, Math.PI * 2, 0, Math.PI * .515)
    .scale(.88, .89, 1).translate(0, .191, .002), 0xe9eae4);
  for (const side of [-1, 1]) {
    pipe(b, 0xc9c9bb, .0014, [side * .062, .192, .085], [side * .052, .242, .072],
      [side * .034, .276, .039], [0, .288, .002]);
  }
  // Bound edge around the back, a tab over the nape and the small button on top.
  sheet(b, 0xd2d7d1, 28, 3, (u, v) => {
    const angle = u * Math.PI * 2;
    return [.0967 * Math.sin(angle), .187 + .011 * v, .002 + .11 * Math.cos(angle)];
  });
  sheet(b, 0x254467, 10, 2, (u, v) => {
    const angle = .79 * (u - .5);
    return [.098 * Math.sin(angle), .185 + .012 * v, .002 - .111 * Math.cos(angle)];
  });
  b.add(new SphereGeometry(.009, 10, 6).scale(1, .6, 1).translate(0, .288, .002), 0xd0d3cd);
  // A pair of crossed blades on the front panel.
  for (const side of [-1, 1]) {
    sheet(b, side === 1 ? 0x142a47 : 0x145597, 1, 9, (u, v) => {
      const x = side * (.029 * v - .014 + (u - .5) * (v > .72 ? .009 : .003));
      const y = .215 + .031 * v;
      const z = .002 + .111 * Math.sqrt(1 - (x / .096) ** 2 - ((y - .191) / .097) ** 2);
      return [x, y, z + .0004 * side];
    });
  }
  for (const [ink, y] of [[0xf3f3eb, .199], [0x253c54, .194]]) {
    sheet(b, ink, 16, 4, (u, v) => {
      const t = 2 * u - 1;
      return [.086 * t, y - .013 * t * t - .007 * v, .041 + .152 * v * (1 - .43 * t ** 4)];
    });
  }
  sheet(b, 0xc7d1d3, 22, 1, (u, v) => {
    const t = 2 * u - 1;
    return [.086 * t, .187 + .005 * v - .013 * t * t, .041 + .152 * (1 - .43 * t ** 4)];
  });
  // A continuous wraparound lens with a nose notch and a blue vented frame.
  const shield = (u: number, v: number): Point => {
    const t = 2 * u - 1, edge = 1.24 * t;
    const notch = .018 * Math.exp(-49 * t * t) + .013 * t ** 8;
    return [.095 * Math.sin(edge), .133 + .047 * v + (1 - v) * notch - .004 * t * t, .038 + .099 * Math.cos(edge)];
  };
  const start = b.vertices;
  sheet(b, 0x376387, 22, 7, shield);
  const end = b.vertices;
  pipe(b, 0x1268a3, .0036, ...Array.from({ length: 13 }, (_, i) => shield(i / 12, 1)));
  for (const side of [-1, 1]) {
    pipe(b, 0x155d97, .005, [side * .089, .174, .072], [side * .094, .167, .02], [side * .086, .146, -.031]);
    pipe(b, 0x174e7b, .0032, [side * .089, .152, .071], [side * .094, .167, .026]);
  }
  // The smile follows the curved face and tucks in at either end.
  sheet(b, 0x69372b, 14, 3, (u, v) => {
    const [x, y, z] = face(.5 + (u - .5) * .175, .343 + .007 * (2 * u - 1) ** 2 + .011 * (v - .5) * Math.sin(u * Math.PI));
    return [x, y, z + .0012];
  });
  const geo = b.build(), p = geo.getAttribute("position"), colours = geo.getAttribute("color");
  const tint = new Uint8Array(p.count);
  tint.fill(1, 0, hairStart);
  tint.fill(2, hairStart, capStart);
  geo.setAttribute("region", new BufferAttribute(tint, 1));
  for (let i = 0; i < hairStart; i++) {
    const x = Math.abs(p.getX(i)), y = p.getY(i), z = p.getZ(i);
    if (i < faceStart) {
      const shade = .81 - .44 * soft((y - .064) / .04, (z - .025) / .053) - .31 * soft((y + .028) / .019, 0)
        - .15 * soft((x - .034 - y * .18) / .008, (y - .025) / .067);
      colours.setXYZ(i, shade, .91 * shade, .87 * shade);
    } else if (i >= earStart) {
      const hollow = soft((y - .141) / .014, (z - .003) / .009);
      colours.setXYZ(i, .98 - .48 * hollow, .7 - .45 * hollow, .62 - .41 * hollow);
    } else {
      const front = Math.max(0, Math.min(1, z / .07));
      const flush = soft((x - .042) / .025, (y - .119) / .023) * front;
      const lip = soft(x / .023, (y - .098) / .009) * front;
      const nostril = soft((x - .009) / .0068, (y - .12) / .006) * front;
      const shade = 1 - .42 * soft((y - .155) / .032, 0) - .32 * soft((y - .049) / .018, 0)
        - .32 * nostril - .19 * soft((x - .026) / .009, (y - .095) / .007);
      colours.setXYZ(i, shade, shade * (.93 - .16 * flush - .36 * lip), shade * (.89 - .21 * flush - .26 * lip));
    }
  }
  for (let i = hairStart; i < capStart; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const glint = .88 + .28 * Math.sin(15 * Math.atan2(x, z) + 26 * y) + .16 * Math.cos(83 * y);
    colours.setXYZ(i, .046 * glint, .026 * glint, .019 * glint);
  }
  const blue = new Color(0x604b9b), green = new Color(0x1baf98), ink = new Color();
  for (let i = start; i < end; i++) {
    const horizon = p.getY(i) + .003 * Math.cos(53 * p.getX(i));
    const band = .52 + 1.02 * Math.min(1, Math.max(0, (horizon - .153) * 62));
    ink.copy(blue).lerp(green, Math.exp(-530 * (p.getX(i) + .012) ** 2)).multiplyScalar(band);
    colours.setXYZ(i, ink.r, ink.g, ink.b);
  }
  return geo;
}

/** Radius along the limb in units of the joint spacing. The shoulder
 * and calf have most of their volume nearer the body. */
function limb() {
  const outline = [[-.133, .001], [-.11, .27], [-.066, .428], [.018, .505], [.126, .536],
    [.254, .49], [.39, .466], [.54, .475], [.74, .41], [.91, .356], [1, .35], [1.058, .264], [1.093, .112], [1.099, .001]];
  const b = new Bucket();
  b.add(new LatheGeometry(outline.map(([y, r]) => new Vector2(r, y)), 16), 0xffffff);
  const geo = b.build(), p = geo.getAttribute("position"), colours = geo.getAttribute("color");
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const crease = Math.exp(-36 * y ** 2) + .85 * Math.exp(-34 * (y - 1) ** 2);
    const light = .92 - .16 * crease;
    colours.setXYZ(i, light, light * (.94 - .095 * crease), light * (.91 - .13 * crease));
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
  // The face has baked shadows and colour. Keep that modulation as
  // each rower's complexion changes, leaving caps and lenses alone.
  heads.material.onBeforeCompile = shader => {
    shader.vertexShader = "attribute float region;\n" + shader.vertexShader.replace("#include <color_vertex>", `#include <color_vertex>
      if (region < .5) vColor.rgb = color.rgb;
      if (region > 1.5) vColor.rgb = color.rgb * (.7 + 2. * instanceColor.r);`);
  };
  trunks.material.onBeforeCompile = shader => {
    shader.vertexShader = "attribute float jersey;\n" + shader.vertexShader.replace("#include <color_vertex>", `#include <color_vertex>
      if (jersey < .5) vColor.rgb = color.rgb;`);
  };
  // Only the white parts of the hull carry the club colour.
  hulls[0].material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace("#include <color_vertex>", `#include <color_vertex>
      if (color.g < .999) vColor.rgb = color.rgb;`);
  };
  const grip = new Bucket();
  grip.add(new SphereGeometry(1, 12, 8).scale(.048, .019, .031).translate(0, .016, 0), 0xecd8cb);
  // Knuckles over the sleeve, finger pads curling underneath, thumb on the inboard end.
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * .022, r = i === 3 ? .0094 : .0107;
    sheet(grip, 0xf0dacf, 7, 11, (u, v) => {
      const a = u * 2 * Math.PI, curve = (v - .5) * (4.2 - i * .12);
      const radius = .025 + r * Math.sin(a);
      return [x + r * Math.cos(a), radius * Math.cos(curve), radius * Math.sin(curve)];
    });
  }
  grip.add(new SphereGeometry(1, 10, 6).scale(.037, .014, .015).rotateZ(.45).translate(-.053, -.006, 0), 0xe8c9b8);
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
  const look = new Quaternion(), hip = new Vector3(), shoulder = new Vector3(), foot = new Vector3(), hand = new Vector3(), knee = new Vector3(), elbow = new Vector3();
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
        from.set(0, .536, .009).applyQuaternion(turn).add(hip);
        // Eyes on the horizon astern, whatever the back is doing.
        turn.setFromAxisAngle(X, lean * .24 + .04 * Math.sin(phase + k * 1.7));
        // The bow seat checks the course. Others look over the rower ahead.
        const glance = k === 0 ? .6 * Math.max(0, Math.cos(.93 * time + lane)) ** 8 : 0;
        turn.multiply(look.setFromAxisAngle(UP, glance + .064 * Math.sin(1.27 * time + rower * 3.4)));
        heads.setMatrixAt(rower, matrix.multiplyMatrices(boat.matrix, part.compose(from, turn, size.set(k % 2 ? .99 : 1.044, 1 + .047 * Math.sin(rower * 4), 1))));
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
          // The sleeve rolls in the fingers. The palm stays above the handle as the spoon feathers.
          pivot.rotation.x = side * .21 * (1 - square);
          pivot.updateMatrix();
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
