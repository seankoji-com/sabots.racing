// Riverside fittings in local metres. +Z faces the water. The sailing
// club bakes these into its deck, other bays share the instanced models.
import { person } from "./people";
import { Matrix4, Vector3 } from "three";
import { MeshBuilder } from "./build";

const p = (x: number, y: number, z: number) => new Vector3(x, y, z);
const chalk = 0xf5f1dc, wood = 0x745039, white = 0xffffff, navy = 0x233743;

/** Three upturned racing shells on trestles, with sculls against the end.
 * A curved keel and a different sheer on each distinguish the long bows. */
export function shellRack(fine: boolean, painted = false) {
  const b = new MeshBuilder();
  for (const x of [-1.51, 1.51]) {
    b.bar(p(x, -.6, -.39), p(x, 2.18, -.39), .13, wood);
    b.box(p(x, .07, 0), p(.19, .14, 1.42), 0, wood);
  }
  for (let tier = 0; tier < 3; tier++) {
    const h = .42 + tier * .69, length = 2.73 + tier * .42;
    const colour = tier === 0 ? 0xffb81e : tier === 1 ? chalk : painted ? 0xde3939 : white;
    for (const x of [-1.51, 1.51]) b.bar(p(x, h - .07, -.48), p(x, h - .07, .56), .11, wood);
    const hull = (u: number, s: number) => {
      const beam = 1 - u * u;
      return p(u * length, h + .12 * u * u + (s ? .01 : .36 * beam), .08 + s * (.02 + .32 * beam));
    };
    for (let j = -3; j < 3; j++) for (const side of [-1, 1]) {
      const a = j / 3, d = (j + 1) / 3;
      b.tint = tier === 2 && !painted ? 1 : 0;
      b.quad(hull(a, side), hull(d, side), hull(d, 0), hull(a, 0), colour, p(0, 1, side));
      b.tint = 0;
      if (fine && side === 1) {
        const l = hull(a, 1), r = hull(d, 1);
        b.quad(l, r, r.clone().setY(r.y - .054), l.clone().setY(l.y - .054), navy, p(0, 0, 1));
      }
    }
  }
  if (fine) for (const x of [1.18, 1.37, 1.56]) {
    b.bar(p(x, .03, .62), p(x + .37, 2.71, .48), .052, navy);
    b.box(p(x + .39, 2.87, .48), p(.145, .53, .055), -.19, 0xf04d32, chalk);
    b.box(p(x + .39, 2.98, .48), p(.151, .096, .06), -.19, chalk);
  }
  return b.build();
}

/** Ring buoy with four reflective bands, white post and hanging line. */
export function lifebuoy() {
  const b = new MeshBuilder();
  b.bar(p(0, -.48, -.18), p(0, 1.52, -.18), .119, chalk);
  const rim = (i: number, r: number, z: number) => p(Math.sin(i * Math.PI / 8) * r, 1.05 + Math.cos(i * Math.PI / 8) * r, z);
  for (let i = 0; i < 16; i++) {
    const tone = i % 4 === 0 ? chalk : 0xff4b19;
    b.quad(rim(i, .42, 0), rim(i + 1, .42, 0), rim(i + 1, .254, 0), rim(i, .254, 0), tone, p(0, 0, 1));
    b.quad(rim(i, .42, -.13), rim(i + 1, .42, -.13), rim(i + 1, .42, 0), rim(i, .42, 0), tone);
  }
  for (const s of [-1, 1]) b.bar(p(.29 * s, .82, -.01), p(.04 * s, .28, -.01), .028, 0xebba6a);
  return b.build();
}

/** An adult on the rail or the wharf. Bent arms, caps and a raised
 * hand read from the course even when the spectator is 20 pixels tall. */
export function onlooker(variant: number, jersey: number) {
  const b = new MeshBuilder();
  const legs = [.14, .17, .1][variant % 3], skin = [0xa56842, 0xe1ac7f, 0x955f43, 0xd39368][variant % 4];
  for (const s of [-1, 1]) {
    b.bar(p(s * legs, .07, s * .07), p(s * .1, .91, 0), .126, variant % 2 ? 0xa6a292 : navy);
    b.box(p(s * legs, .046, s * .07 + .034), p(.137, .092, .23), 0, chalk);
    const up = (variant === 1 || variant === 3) && s === 1;
    const elbow = up ? p(.42, 1.61, .08) : p(.3 * s, 1.04, .04);
    b.bar(p(s * .182, 1.34, 0), elbow, .116, skin);
    b.bar(elbow, up ? p(.33, 1.93, .15) : p(.17 * s, variant === 2 ? 1.32 : .95, .3), .092, skin);
  }
  b.cylinder(p(0, .8, 0), .165, .62, jersey, 6, .229);
  b.cylinder(p(0, 1.4, 0), .128, .28, skin, 7, .15);
  b.cylinder(p(0, 1.62, 0), .17, .135, variant === 2 ? wood : chalk, 7, .115);
  if (variant !== 2) b.box(p(0, 1.64, .15), p(.19, .042, .23), 0, chalk);
  return b.build();
}

/** A jetty angler in deck shoes, facing +Z. Build the fishing line all
 * the way down to the float rather than leaving it hanging in the air. */
export function angler(variant: number, deck: number) {
  const b = new MeshBuilder();
  const high = variant%2 === 0;
  b.graft(person("angler",variant%3),new Matrix4());
  b.cylinder(p(-.39,.013,-.17),.139,.303,high ? white : 0x278ecc,9,.172);
  b.cylinder(p(-.39,.312,-.17),.156,.009,0x243d46,9);
  const rod = (u:number) => p(.12*u,1.05+(high ? 2.37 : 1.4)*u-.52*u*u,.266+2.61*u);
  b.bar(rod(-.115),rod(.117),.055,wood);
  b.bar(rod(.06),p(.09,1.007,.408),.068,navy);
  b.cylinder(p(.09,.955,.408),.073,.103,0xbabec1,7);
  for (let j=1;j<=10;j++) b.bar(rod(j/10),rod((j+1)/10),.04-j*.0024,j%4 ? navy : 0xff6531);
  const float = p(.4,.035-deck,4.13);
  b.bar(rod(1.1),float,.006,0xa7bdc2);
  b.cylinder(float,.049,.116,0xff4a12,6,.028);
  return b.build();
}

/** A saddle of stretched canvas with a picnic table in its shade. */
export function picnic(fine: boolean) {
  const b = new MeshBuilder();
  const corners = [p(-2.3, 3.94, -1.78), p(2.3, 2.81, -1.78), p(2.3, 4.15, 1.78), p(-2.3, 2.66, 1.78)];
  const centre = p(0, 3.04, 0);
  for (let i = 0; i < 4; i++) {
    const a = corners[i], d = corners[(i + 1) % 4];
    b.bar(a.clone().setY(-1.1), a, .113, 0x8c9390);
    const mid = a.clone().lerp(d, .5).lerp(centre, .22);
    b.tint = 1;
    b.tri(a, mid, centre, white);
    b.tri(mid, d, centre, 0xeee8df);
    b.tint = 0;
    if (fine) {
      b.bar(a, mid, .04, chalk);
      b.bar(mid, d, .04, chalk);
    }
  }
  for (const s of [-1, 1]) {
    b.box(p(0, .47, .73 * s), p(2.58, .126, .36), 0, wood, 0xb2885f);
    for (const x of [-.81, .81]) b.bar(p(x, -.45, s * 1.04), p(x, .81, s * .22), .153, wood);
  }
  b.box(p(0, .81, 0), p(2.65, .15, .85), 0, wood, 0xcb986b);
  return b.build();
}

/** A pair of red-and-yellow patrol flags marks the swimming beach.
 * A long rescue board stands on its tail against one post. */
export function patrol() {
  const b = new MeshBuilder();
  for (const x of [-2.96, 2.96]) {
    b.bar(p(x, -.78, 0), p(x, 3.57, 0), .064, chalk);
    const flag = (u: number, v: number) => p(x + u * .81, 3.54 - v - u * .17, u * .2 + .121 * Math.sin(7 * u + x));
    for (let i = 0; i < 3; i++) for (const j of [0, .51]) {
      const a = i / 3, d = (i + 1) / 3;
      b.quad(flag(a, j), flag(d, j), flag(d, j + .51), flag(a, j + .51), j ? 0xffce0d : 0xff2615);
    }
  }
  const board = (t: number, s: number) =>
    p(2.25 + .308 * t + .292 * s * Math.sqrt(1 - t * t), 1.24 + 1.65 * t, .45 - t * .25);
  for (let i = -4; i < 4; i++) {
    const a = i / 4, d = (i + 1) / 4;
    b.quad(board(a, -1), board(d, -1), board(d, 1), board(a, 1), i === 1 || i === 2 ? 0xef3020 : 0xffce10);
  }
  return b.build();
}

/** Banksia scrub, rushes and seed spikes in the seams between ledges. */
export function rushes() {
  const b = new MeshBuilder();
  const leaf = (x: number, z: number, i: number) => {
    const a = i * 2.4, dx = Math.sin(a), dz = Math.cos(a);
    const h = .78 + .83 * (.5 + .5 * Math.cos(a * 13));
    const w = .33 + .82 * Math.abs(Math.sin(a * 7));
    b.tint = 1;
    b.tri(p(x - dz * .13, -.4, z + dx * .13), p(x + dz * .13, -.4, z - dx * .13),
      p(x + dx * w, h, z + dz * w), [0xa5b46a, 0xd4b96b, 0x858849, 0xe7d98a][i % 4]);
    b.tint = 0;
    if (!(i % 7)) b.tri(p(x, .36, z), p(x + .099, .39, z), p(x + dx * w * .3, h + .42, z + dz * w * .3), 0xaf8656);
  };
  for (let i = 0; i < 42; i++) leaf(((i % 3) - 1) * 1.3, Math.sin(i) * .32, i);
  return b.build();
}
