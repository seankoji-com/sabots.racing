import { markPoint } from "../sim/boat";
import { bearingText, clamp, distance, radians, type Point } from "../sim/math";
import { swing } from "../sim/mooring";
import type { RaceState } from "../sim/race";
import type { HarbourChart } from "./chart";
import { CLUBS, HOME, type Club } from "./clubs";
import { bridgeIcon } from "./bridge-icon";
import { CROSSINGS, HARBOUR, LIGHTS } from "./crossings";

export const places: readonly [string, number, number][] = [
  ["Lane Cove", -300, 113], ["Cockatoo Island", 173, -943], ["Goat Island", 2596, -1720],
  ["Harbour Bridge", 3753, -1676], ["Opera House", 4265, -2212], ["Fort Denison", 5169, -2011],
  ["Bradleys Head", 7133, -1823], ["Shark Island", 8054, -2399], ["Watsons Bay", 10038, -708],
  ["Sydney Heads", 11170, 1010], ["Middle Head", 8808, 937], ["Manly", 10515, 4037],
  ["Middle Harbour", 7470, 3340], ["The Spit", 7095, 3860], ["North Harbour", 9670, 2750],
  ["Rose Bay", 8480, -3520], ["Double Bay", 6760, -3470], ["Circular Quay", 3835, -2548],
  ["Darling Harbour", 2780, -3240], ["Parramatta River", -3600, -615], ["Gladesville", -1969, -524],
  ["Homebush Bay", -8450, 570], ["Parramatta", -14080, 2370], ["Iron Cove", -1212, -3072],
  ["Taronga", 6493, -992], ["Mosman Bay", 5610, -204], ["Balls Head", 2050, -976],
  ["Balmoral", 8210, 2610], ["Sailors Bay", 5350, 3770], ["Bantry Bay", 5570, 7010],
  ["Blackwattle Bay", 1720, -3960], ["Ryde", -6954, 1538], ["Meadowbank", -7481, 1709],
  ["Roseville", 3122, 7094], ["Woodford Bay", -870, 758], ["Hunters Hill", -2298, 830],
  ["Birchgrove", 1426, -1781], ["Kirribilli", 4700, -1340], ["Neutral Bay", 4480, -585],
  ["Clontarf", 7460, 3060], ["Vaucluse Bay", 9460, -1620], ["Chowder Bay", 7315, -925],
  ["Burns Bay", -1731, 1541], ["Woolwich", -598, -585], ["Lane Cove River", -2400, 3480],
  ["Five Dock Bay", -2505, -1637], ["Abbotsford", -3637, -840], ["Canada Bay", -3880, -2540],
  ["Garden Island Naval Base", 5464, -2748], ["Farm Cove", 4520, -2620], ["Rushcutters Bay", 5790, -3500],
  ["Silverwater", -10965, 1458], ["Darling Point", 5790, -2788], ["Point Piper", 6940, -2845],
];

export function locality(at: Point) {
  const club = CLUBS.find(({ start }) => distance(start.x, start.z, at) < 330);
  if (club) return club.name;
  let best = 2050, result = "Sydney Harbour";
  for (const [name, x, z] of places) {
    const d = distance(x, z, at);
    if (d < best) { best = d; result = name; }
  }
  return result;
}

export const sailed = (metres: number) => metres < 185.2 ? Math.floor(metres) + " m" : (metres / 1852).toFixed(2) + " nm";

function trace(lines: number[][], close: boolean) {
  const path = new Path2D();
  for (const line of lines) {
    path.moveTo(line[0], -line[1]);
    for (let i = 2; i < line.length; i += 2) path.lineTo(line[i], -line[i + 1]);
    if (close) path.closePath();
  }
  return path;
}

const chartPaths = new WeakMap<HarbourChart, { water: Path2D; ocean: Path2D }>();
function paths(chart: HarbourChart) {
  let cached = chartPaths.get(chart);
  if (!cached) {
    // The Heads are a sailing limit, not a sandbar. Trace the physical
    // coastline for the shallows, carrying its seaward edge off the chart.
    const { rings: [outer, ...islands], heads: [sx, sz, nx, nz], extent } = chart.data;
    const ocean = chart.data.ocean.slice();
    const edge = ocean.findIndex((n, i) => !(i % 2) && n > extent.east && ocean[i + 2] === n);
    if (edge !== -1) ocean[edge] = ocean[edge + 2] = 100000;
    const south = outer.findIndex((n, i) => !(i % 2) && n === sx && outer[i + 1] === sz);
    const north = outer.findIndex((n, i) => !(i % 2) && n === nx && outer[i + 1] === nz);
    const coast = [...outer.slice(0, south), ...ocean, ...outer.slice(north + 2)];
    cached = {
      water: trace([coast, ...islands], true), ocean: trace([ocean], true),
    };
    chartPaths.set(chart, cached);
  }
  return cached;
}

interface Frame extends Point { span: number }
const mainHarbour: Frame = { x: 5375, z: -180, span: 15900 };
/** The main harbour with a club and the Heads in it, whatever the shape of the canvas. There is room for the club's name above it and the map credit below. */
export function harbourFrom(club: Club, chart: HarbourChart, w: number, h: number): Frame {
  if (club === HOME) return { ...mainHarbour };
  const { x, z } = club.launch, [, sz, , nz] = chart.data.heads;
  const east = mainHarbour.x + mainHarbour.span / 2, west = Math.min(mainHarbour.x - mainHarbour.span / 2, x - 1300);
  const north = Math.max(z, nz), south = Math.min(z, sz), above = 32, below = 26;
  const metres = Math.max((east - west) / w, (north - south) / Math.max(1, h - above - below));
  return { x: (east + west) / 2, z: clamp(mainHarbour.z, north + (above - h / 2) * metres, south + (h / 2 - below) * metres), span: metres * w };
}
const allWater: Frame = { x: -1820, z: 2310, span: 32200 };
const sea = "#0c4262", land = "#63977e", ink = "#062640", mint = "#81ffd0", gold = "#ffcf56";
type Size = "local" | "preview" | "chart";

/** The map owns only a view centre and scale. It never writes to the boat. */
function write(ctx: CanvasRenderingContext2D, title: string, left: number, base: number, px: number, fill = "#fff") {
  ctx.font = '900 ' + px + 'px "Nunito", sans-serif';
  ctx.textAlign = "center"; ctx.lineWidth = 3; ctx.strokeStyle = "#07324fe6";
  ctx.strokeText(title, left, base); ctx.fillStyle = fill; ctx.fillText(title, left, base);
}

/** `nameOffset` is how far below its place the club's name is written, pixels. Left out: above, or below where that has no room. */
function paint(canvas: HTMLCanvasElement, chart: HarbourChart, frame: Frame, size: Size, race?: RaceState,
  club = race?.voyage?.club ?? HOME, nameOffset?: number) {
  const mini = size === "local", preview = size === "preview";
  const w = mini ? 200 : Math.max(1, canvas.clientWidth), h = mini ? 160 : Math.max(1, canvas.clientHeight);
  const pixel = mini ? 2 : Math.min(2, window.devicePixelRatio);
  if (canvas.width !== Math.round(w * pixel)) canvas.width = Math.round(w * pixel);
  if (canvas.height !== Math.round(h * pixel)) canvas.height = Math.round(h * pixel);
  const ctx = canvas.getContext("2d")!;
  const scale = w / frame.span;
  const x = (e: number) => w * .5 + (e - frame.x) * scale, y = (n: number) => h * .5 - (n - frame.z) * scale;
  const { water, ocean } = paths(chart);
  ctx.setTransform(pixel, 0, 0, pixel, 0, 0);
  ctx.fillStyle = land;
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.translate(x(0), y(0));
  ctx.scale(scale, scale);
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.fillStyle = sea; ctx.fill(water, "evenodd");
  ctx.fillStyle = "#173e5a"; ctx.fill(ocean);
  ctx.save();
  ctx.clip(water, "evenodd");
  ctx.strokeStyle = "#126788"; ctx.lineWidth = 14 / scale; ctx.stroke(water);
  ctx.strokeStyle = "#258e9e"; ctx.lineWidth = 6 / scale; ctx.stroke(water);
  ctx.strokeStyle = "#b3deba"; ctx.lineWidth = 2 / scale; ctx.stroke(water);
  ctx.restore();
  if (!preview && scale > .2) {
    ctx.fillStyle = "#d2b590";
    for (const [e, n, l, d, a] of race?.voyage?.berths.piers ?? chart.data.piers) {
      if (Math.abs(e - frame.x) > frame.span || Math.abs(n - frame.z) > frame.span) continue;
      ctx.save();
      ctx.translate(e, -n); ctx.rotate(-a / 1000);
      const width = Math.max(3, d / 10);
      ctx.fillRect(-l / 20, -width / 2, l / 10, width);
      ctx.restore();
    }
    const berths = race?.voyage?.berths;
    if (berths) {
      ctx.fillStyle = "#d7e5e6";
      for (const b of berths.boats) {
        if (Math.abs(b.x - frame.x) > frame.span || Math.abs(b.z - frame.z) > frame.span) continue;
        const p = swing(b, berths.time, berths.from);
        ctx.beginPath(); ctx.ellipse(p.x, -p.z, Math.max(b.length * .15, 1.4 / scale), b.length * .5, p.heading, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  if (!mini) {
    // Blank margins beyond the survey. The edges of the download are
    // neither beaches nor sea walls, even on a very tall screen.
    const { north, south } = chart.data.extent;
    const fade = ctx.createLinearGradient(0, y(north), 0, y(south));
    fade.addColorStop(.018, ink); fade.addColorStop(.077, "#06264000");
    fade.addColorStop(.932, "#06264000"); fade.addColorStop(.99, ink);
    ctx.fillStyle = fade; ctx.fillRect(0, 0, w, h);
    // Chart graticule with a useful metre interval at each zoom level.
    const step = 10 ** Math.floor(Math.log10(120 / scale));
    const spacing = step * scale < 36 ? step * 5 : step * scale < 60 ? step * 2 : step;
    ctx.lineWidth = 1; ctx.strokeStyle = "#cee9f421";
    ctx.beginPath();
    for (let i = x(0) % (spacing * scale); i < w; i += spacing * scale) { ctx.moveTo(i, 0); ctx.lineTo(i, h); }
    for (let j = y(0) % (spacing * scale); j < h; j += spacing * scale) { ctx.moveTo(0, j); ctx.lineTo(w, j); }
    ctx.stroke();
  }
  function line(ax: number, az: number, bx: number, bz: number, colour: string, width: number) {
    ctx.beginPath(); ctx.moveTo(x(ax), y(az)); ctx.lineTo(x(bx), y(bz));
    ctx.lineWidth = width; ctx.strokeStyle = colour; ctx.stroke();
  }
  const [sx, sz, nx, nz] = chart.data.heads;
  line(sx, sz, nx, nz, ink, 4);
  ctx.setLineDash([6, 4]);
  line(sx, sz, nx, nz, "#ff9271", 2.7);
  ctx.setLineDash([]);
  const bridges = [];
  for (const span of CROSSINGS) {
    const { x: e, z: n, s, c, length, piers } = span;
    const pixels = length * scale;
    if (pixels < 9) continue;
    const width = mini ? 24 : span === HARBOUR ? clamp(pixels, 38, 64) : clamp(pixels, 24, 44);
    const left = x(e), top = y(n);
    const radius = Math.max(width, pixels / 2);
    if (left < -radius || left > w + radius || top < -radius || top > h + radius) continue;
    bridges.push({ span, x: left, y: top, width });
    if (!preview && pixels > width * 1.6) {
      // At close range show the deck in plan, with the actual supports below.
      // Keep the elevation at its natural proportions alongside the deck.
      ctx.save();
      ctx.translate(left, top);
      ctx.rotate(Math.atan2(-c, s));
      const breadth = clamp(span.width * scale, 5, 18);
      ctx.fillStyle = "#ffdb9655";
      ctx.fillRect(-pixels / 2, -breadth / 2, pixels, breadth);
      ctx.strokeStyle = "#ffdb96aa";
      ctx.lineWidth = 1;
      ctx.strokeRect(-pixels / 2, -breadth / 2, pixels, breadth);
      ctx.restore();
      bridgeIcon(ctx, span, left + c * (width / 2 + breadth / 2), top + s * (width / 2 + breadth / 2), width);
    } else if (!preview) bridgeIcon(ctx, span, left, top, width);
    // Keep the real footing positions on close charts, even if the centre
    // of the bridge has scrolled off the edge.
    if (!preview && scale > .16) for (const t of piers) {
      ctx.beginPath(); ctx.arc(x(e + s * t), y(n + c * t), 2.6, 0, Math.PI * 2);
      ctx.fillStyle = ink; ctx.fill();
    }
  }
  if (scale > .045) for (const light of LIGHTS) {
    ctx.beginPath(); ctx.arc(x(light.x), y(light.z), 3.2, 0, 2 * Math.PI);
    ctx.fillStyle = "#" + light.colour.toString(16); ctx.fill();
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.2; ctx.stroke();
  }
  if (preview && nameOffset === undefined) return bridges;
  const voyage = race?.voyage;
  if (voyage) {
    ctx.beginPath();
    for (const p of [...voyage.track, race.boat]) ctx.lineTo(x(p.x), y(p.z));
    ctx.lineWidth = 2.5; ctx.strokeStyle = gold; ctx.stroke();
    for (const v of voyage.vessels) {
      const dx = x(v.x), dy = y(v.z);
      if (dx < -20 || dy < -20 || dx > w + 20 || dy > h + 20) continue;
      ctx.save();
      ctx.translate(dx, dy); ctx.rotate(radians(v.heading));
      const length = Math.max(mini ? 5.5 : 5, v.stern * scale), beam = Math.max(2.6, v.beam * scale);
      ctx.beginPath();
      ctx.moveTo(-beam, length); ctx.lineTo(-beam, -.65 * length); ctx.lineTo(0, -length);
      ctx.lineTo(beam, -.65 * length); ctx.lineTo(beam, length); ctx.closePath();
      ctx.fillStyle = "#ff9e4f"; ctx.strokeStyle = ink; ctx.lineWidth = 1.6; ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    if (frame.span < 850) {
      race.boat.course.marks.forEach((m, i) => {
        const p = markPoint(m);
        ctx.beginPath(); ctx.arc(x(p.x), y(p.z), mini ? 4 : 5, 0, Math.PI * 2);
        ctx.fillStyle = race.outing?.visited.includes(i) ? gold : "#e66427"; ctx.fill();
        ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1.2; ctx.stroke();
      });
      const target = race.outing?.course.targets[race.outing.index];
      if (target) {
        ctx.strokeStyle = gold; ctx.lineWidth = 2;
        ctx.strokeRect(x(target.x) - 4, y(target.z) - 4, 8, 8);
      }
    }
  }

  const label = (title: string, left: number, base: number, px: number, fill?: string) => write(ctx, title, left, base, px, fill);
  if (!mini) {
    const occupied: [number, number, number][] = [[17, 19, 12]];
    if (!preview) occupied.push([60, h - 16, 54]);
    if (race) occupied.push([x(race.boat.x), y(race.boat.z) + 3, 17]);
    const fontSize = preview ? 12 : 13;
    ctx.font = '900 ' + fontSize + 'px "Nunito", sans-serif';
    /** False where there is no room to write it. */
    const pointName = (name: string, e: number, n: number, offset: number, colour?: string) => {
      const width = ctx.measureText(name).width * .5 + 5;
      const left = clamp(x(e), width, w - width), top = y(n) + offset;
      if (Math.abs(x(e) - left) > 16 || top < 14 || top > h - 5) return false;
      if (occupied.some(([p, q, a]) => Math.abs(p - left) < width + a && Math.abs(q - top) < 16)) return false;
      occupied.push([left, top, width]);
      label(name, left, top, fontSize, colour);
      return true;
    };
    const compact = preview && w < 290;
    (nameOffset === undefined ? [-17, 24] : [nameOffset]).some(offset => pointName(club.name, club.launch.x, club.launch.z, offset, mint));
    pointName(compact ? "Heads" : "Sydney Heads", (nx + sx) / 2, (nz + sz) / 2, compact ? -10 : -19, "#ffdfb0");
    if (!compact) pointName("Harbour Bridge", 3753, -1676, -30);
    pointName("Opera House", 4185, -2212, 17);
    pointName("Manly", 10539, 4069, -6);
    if (!compact && club.name !== "Watsons Bay") pointName("Watsons Bay", 9784, -862, 16);
    if (!preview) {
      for (const span of CROSSINGS) {
        if (span.length * scale > 40 && span.name !== "Harbour Bridge") pointName(span.name, span.x, span.z, -12);
      }
      if (scale > .12) for (const light of LIGHTS) pointName(light.name + " light", light.x, light.z, -8);
      for (const [name, e, n] of places.slice(1)) {
        if (["Manly", "Harbour Bridge", "Opera House", "Watsons Bay", "Sydney Heads"].includes(name)) continue;
        pointName(name, e, n, -7);
      }
      pointName("North Head", nx, nz, -7);
      pointName("South Head", sx, sz, 19);
    }
  }
  const cx = x(club.launch.x), cy = y(club.launch.z);
  ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2);
  ctx.fillStyle = mint; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 2; ctx.stroke();
  if (race) {
    ctx.save();
    ctx.translate(x(race.boat.x), y(race.boat.z)); ctx.rotate(radians(race.boat.heading));
    ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(7.3, 8); ctx.lineTo(0, 4.3); ctx.lineTo(-7.3, 8); ctx.closePath();
    ctx.lineWidth = 4; ctx.strokeStyle = ink; ctx.stroke();
    ctx.fillStyle = "white"; ctx.fill(); ctx.restore();
  }
  ctx.fillStyle = "#ff9271";
  ctx.beginPath(); ctx.moveTo(17, 6); ctx.lineTo(21.5, 16); ctx.lineTo(17, 14); ctx.lineTo(12.5, 16); ctx.fill();
  label("N", 17, 29, 13);
  if (mini && race && !document.body.classList.contains("feel")) label(bearingText(race.boat.heading), w - 30, 23, 17);
  if (!preview) {
    const metres = [10, 25, 50, 100, 200, 500, 1000, 2000, 5000].filter(m => m * scale <= (mini ? 64 : 112)).at(-1) ?? 10;
    const length = metres * scale;
    ctx.lineWidth = 2; ctx.strokeStyle = "#ffffff";
    ctx.beginPath(); ctx.moveTo(12, h - 12); ctx.lineTo(12, h - 8);
    ctx.lineTo(12 + length, h - 8); ctx.lineTo(12 + length, h - 12); ctx.stroke();
    label(metres >= 1000 ? metres / 1000 + " km" : metres + " m", Math.max(37, 12 + length / 2), h - 15, mini ? 14 : 12);
  }
}

export function harbourInset(canvas: HTMLCanvasElement, state: RaceState) {
  const { boat, voyage } = state;
  const range = distance(boat.x, boat.z, voyage!.club.start);
  const span = 430 + clamp((range - 160) / 625, 0, 1) * 526;
  paint(canvas, voyage!.chart, { x: boat.x, z: boat.z, span }, "local", state);
  canvas.setAttribute("aria-label", locality(boat) + ". North up. Heading " + Math.round(boat.heading) + "°.");
}

export type Launch = Point & { name: string; club?: Club };
const chartSites: Launch[] = [
  ...CLUBS.map(club => ({ club, name: club.name, ...club.launch })),
  ...places.slice(1).map(([name, x, z]) => ({ name, x, z })),
];

export const launches = chartSites.filter(site => site.name !== HARBOUR.name);

const featured = [HARBOUR.name, "Circular Quay", "Opera House", "Garden Island Naval Base", "Cockatoo Island", "Darling Harbour"];

export function chartPreview(canvas: HTMLCanvasElement, chart: HarbourChart, frame: Frame, selected: Launch) {
  const bridges = paint(canvas, chart, frame, "preview")!;
  const ctx = canvas.getContext("2d")!;
  const w = canvas.clientWidth, h = canvas.clientHeight, scale = w / frame.span;
  const dots = chartSites.map(site => ({ site, x: w / 2 + (site.x - frame.x) * scale, y: h / 2 - (site.z - frame.z) * scale }))
    .filter(p => p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= h);
  // At overview scale the artwork replaces the dot for the adjacent launch.
  // Zooming in separates them again so the precise start remains visible.
  const bridgeStarts = bridges.map(b => ({
    ...b, dot: dots.find(d => !d.site.club && distance(b.span.x, b.span.z, d.site) < 85 &&
      Math.abs(d.x - b.x) < b.width / 2 + 4 && Math.abs(d.y - b.y) < b.width / 4 + 4),
  }));
  type Pixel = { x: number; y: number };
  type Label = Pixel & { site: Launch; name: string; half: number; from: Pixel; to: Pixel };
  const labels: Label[] = [];
  const priority = (site: Launch) => {
    const index = featured.indexOf(site.name);
    return index >= 0 ? index : site === selected ? 6 : site.club ? 7 : 8;
  };
  dots.sort((a, b) => priority(a.site) - priority(b.site));
  ctx.font = '900 ' + (w >= 700 ? 14 : 12) + 'px "Nunito Variable", sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  // Clip the leader to each label's padded box. Test both directions so a
  // later label can't cover a line that was already placed.
  function touches(a: Pixel, b: Pixel, box: Pixel, half: number, height: number) {
    let lo = 0, hi = 1;
    for (const axis of ["x", "y"] as const) {
      const radius = axis === "x" ? half : height;
      const delta = b[axis] - a[axis], centre = box[axis] - a[axis];
      if (!delta) {
        if (Math.abs(centre) > radius) return false;
      } else {
        lo = Math.max(lo, centre / delta - radius / Math.abs(delta));
        hi = Math.min(hi, centre / delta + radius / Math.abs(delta));
      }
    }
    return lo <= hi;
  }
  const side = (a: Pixel, b: Pixel, p: Pixel) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  for (const dot of dots) {
    const { site } = dot;
    if (site !== selected && !site.club && launches.some(other => other.club && other.name === site.name)) continue;
    const name = site.name === "Garden Island Naval Base" ? "Naval Base" : site.name;
    const half = ctx.measureText(name).width / 2 + 4;
    const major = priority(site) <= 6;
    let best: Label | undefined, score = Infinity;
    // Search outwards, preferring names directly beside their marker.
    const reach = major ? 108 : 18;
    const shifts = major ? Array.from({ length: 37 }, (_, i) => (i - 18) * 7) : [0, -half - 10, half + 10];
    for (let dy = -reach; dy <= reach; dy += 6) {
      for (const dx of shifts) {
        const x = clamp(dot.x + dx, half + 3, w - half - 3), y = dot.y + dy;
        if (y < 12 || y > h - 12 || (y > h - 28 && x + half > w - 112)) continue;
        const to = { x: clamp(dot.x, x - half, x + half), y: clamp(dot.y, y - 9, y + 9) };
        const length = Math.hypot(to.x - dot.x, to.y - dot.y);
        let cost = length + Math.abs(x - dot.x) * .12;
        // Fan the crowded city wharves out towards their own side of the harbour.
        if (site.name === "Harbour Bridge" && dy > 0 || site.name === "Circular Quay" && dy < 0) cost += 90;
        if (cost >= score || length < 7 || (!major && length > 14)) continue;
        const box = { x, y };
        if (dots.some(d => Math.abs(d.x - x) < half + 5 && Math.abs(d.y - y) < 14)) continue;
        if (bridges.some(b => Math.abs(b.x - x) < half + b.width / 2 &&
            y > b.y - b.width * .4 - 10 && y < b.y + b.width * .15 + 10)) continue;
        if (labels.some(l => Math.abs(l.x - x) < half + l.half && Math.abs(l.y - y) < 20 ||
            touches(l.from, l.to, box, half, 10) || touches(dot, to, l, l.half, 10))) continue;
        if (labels.some(l => side(dot, to, l.from) * side(dot, to, l.to) < 0 &&
            side(l.from, l.to, dot) * side(l.from, l.to, to) < 0)) cost += 300;
        if (dots.some(d => d !== dot && touches(dot, to, d, 5, 5))) cost += 35;
        if (cost < score && (major || cost < 30)) {
          best = { site, name, half, x, y, from: dot, to };
          score = cost;
        }
      }
    }
    if (best) labels.push(best);
  }
  for (const { site, name, x, y, from, to } of labels) {
    if (Math.hypot(from.x - to.x, from.y - to.y) > 12) {
      ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(to.x, to.y);
      ctx.strokeStyle = ink; ctx.lineWidth = 3; ctx.stroke();
      ctx.strokeStyle = "#fff"; ctx.lineWidth = 1; ctx.stroke();
    }
    ctx.strokeStyle = ink; ctx.lineWidth = 3; ctx.strokeText(name, x, y);
    ctx.fillStyle = site === selected ? mint : "#fff"; ctx.fillText(name, x, y);
  }
  for (const b of bridges) bridgeIcon(ctx, b.span, b.x, b.y, b.width);
  for (const { site, x, y } of dots.reverse()) {
    if (bridgeStarts.some(b => b.dot?.site === site)) continue;
    ctx.beginPath(); ctx.arc(x, y, site === selected ? 6 : 4, 0, 2 * Math.PI);
    ctx.fillStyle = site === selected ? mint : site.club ? gold : "#fff";
    ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 1.5; ctx.stroke();
  }
  return (x: number, y: number) => {
    const label = labels.find(l => Math.abs(x - l.x) <= l.half && Math.abs(y - l.y) <= 8);
    if (label) return label.site.name === HARBOUR.name ? undefined : label.site;
    let best = 14, hit: Launch | undefined;
    for (const dot of dots) {
      if (dot.site.name === HARBOUR.name) continue;
      const d = Math.hypot(x - dot.x, y - dot.y);
      if (d < best) { best = d; hit = dot.site; }
    }
    if (bridges.some(b => b.span === HARBOUR && Math.abs(x - b.x) <= b.width * .52 && y >= b.y - b.width * .4 && y <= b.y + b.width * .16)) return undefined;
    if (best <= 6) return hit;
    const bridge = bridgeStarts.find(b => b.dot && Math.abs(x - b.x) <= b.width / 2 && y > b.y - b.width * .4 && y < b.y + 6);
    return bridge?.dot?.site ?? hit;
  };
}


/** Every club on one chart, with `picked` named. Returns the club whose dot is under a place on the canvas. */
export function clubChart(canvas: HTMLCanvasElement, chart: HarbourChart, picked: Club) {
  const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight);
  const frame: Frame = { x: 1800, z: 0, span: Math.max(20200, 9600 * w / h) };
  const dots = CLUBS.map(club => ({
    club, x: w / 2 + (club.launch.x - frame.x) * w / frame.span, y: h / 2 - (club.launch.z - frame.z) * w / frame.span,
  }));
  // The name goes above its dot, or below where that covers fewer of the others.
  const at = dots.find(dot => dot.club === picked)!;
  const north = { x: 17, y: 19 };
  const covered = (offset: number) => at.y + offset < 14 || at.y + offset > h - 5 ? Infinity : [...dots, north].filter(dot => dot !== at &&
    Math.abs(dot.x - at.x) < picked.name.length * 3.6 + 8 && Math.abs(dot.y - (at.y + offset - 4)) < 11).length;
  const offset = covered(24) < covered(-17) ? 24 : -17;
  paint(canvas, chart, frame, "preview", undefined, picked, offset);
  const ctx = canvas.getContext("2d")!;
  for (const dot of [...dots].sort((a, b) => Number(a.club === picked) - Number(b.club === picked))) {
    const chosen = dot.club === picked;
    ctx.beginPath(); ctx.arc(dot.x, dot.y, chosen ? 7 : 4.5, 0, Math.PI * 2);
    ctx.fillStyle = dot.club.colour; ctx.fill();
    ctx.strokeStyle = chosen ? "#fff" : ink; ctx.lineWidth = chosen ? 2.5 : 1.5; ctx.stroke();
  }
  // Again, over any dots that are in its way.
  ctx.font = '900 12px "Nunito", sans-serif';
  const half = ctx.measureText(picked.name).width / 2 + 5;
  write(ctx, picked.name, clamp(at.x, half, w - half), at.y + offset, 12, mint);
  return (left: number, top: number): Club | undefined => {
    const [closest] = dots.map(({ club, x, y }) => ({ club, away: Math.hypot(x - left, y - top) })).sort((a, b) => a.away - b.away);
    return closest.away < 24 ? closest.club : undefined;
  };
}

export function openChart(race: RaceState) {
  const voyage = race.voyage;
  if (!voyage) return;
  const dialog = document.querySelector<HTMLDialogElement>("#harbour-map")!;
  const canvas = dialog.querySelector("canvas")!;
  const fromBoat = () => ({ x: race.boat.x, z: race.boat.z, span: 3950 });
  let view = { ...mainHarbour };
  const draw = () => paint(canvas, voyage.chart, view, "chart", race);
  const overview = () => {
    view = { ...allWater, span: Math.max(allWater.span, 14800 * canvas.clientWidth / canvas.clientHeight) };
    draw();
  };
  const zoom = (step: number) => {
    view.span = clamp(view.span * step, 310, Math.max(41100, 14800 * canvas.clientWidth / canvas.clientHeight));
    draw();
  };
  const bind = (name: string, fn: () => void) => { dialog.querySelector<HTMLButtonElement>("[data-map=" + name + "]")!.onclick = fn; };
  bind("overview", overview);
  bind("boat", () => { view = fromBoat(); draw(); });
  bind("in", () => zoom(.5)); bind("out", () => zoom(2));
  bind("close", () => dialog.close());
  dialog.querySelector("output")!.textContent = locality(race.boat) + " · " + sailed(voyage.metres) + " sailed";
  canvas.onpointerdown = e => {
    canvas.setPointerCapture(e.pointerId);
    const start = view, factor = view.span / canvas.clientWidth;
    canvas.onpointermove = move => {
      if (!canvas.hasPointerCapture(move.pointerId)) return;
      view = { span: start.span, x: clamp(start.x + (e.clientX - move.clientX) * factor, -16500, 12700),
        z: clamp(start.z + (move.clientY - e.clientY) * factor, -4500, 9500) };
      draw();
    };
  };
  canvas.onwheel = e => { e.preventDefault(); zoom(e.deltaY > 0 ? 1.2 : .82); };
  dialog.onkeydown = e => {
    if (e.key === "+") zoom(.5);
    if (e.key === "-") zoom(2);
  };
  dialog.showModal();
  view = harbourFrom(voyage.club, voyage.chart, canvas.clientWidth, canvas.clientHeight);
  if (Math.abs(race.boat.x - view.x) > .45 * view.span ||
      Math.abs(race.boat.z - view.z) > .45 * view.span * canvas.clientHeight / canvas.clientWidth) overview();
  else draw();
  const resize = new ResizeObserver(draw);
  resize.observe(canvas);
  dialog.onclose = () => resize.disconnect();
}
