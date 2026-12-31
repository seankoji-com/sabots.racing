import type { Crossing } from "./crossings";

// Upright elevations on the chart. The deck sits at y=0 and the water at y=8.
// Cache the paths because the local sailing chart repaints on every frame.
const paths = new Map<string, Path2D>();
const outline = "#06243b", stone = "#ffdb96", steel = "#a4d8e5";

export function bridgeIcon(ctx: CanvasRenderingContext2D, bridge: Crossing, x: number, y: number, width: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(width / 64, width / 64);
  ctx.lineJoin = ctx.lineCap = "round";
  function draw(d: string, colour: string, weight: number, fill?: string) {
    let path = paths.get(d);
    if (!path) paths.set(d, path = new Path2D(d));
    ctx.strokeStyle = outline;
    ctx.lineWidth = weight + 3;
    ctx.stroke(path);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill(path);
    }
    ctx.lineWidth = weight;
    ctx.strokeStyle = colour;
    ctx.stroke(path);
  }

  const deck = "M-30 0H30";
  switch (bridge.form) {
    case "steel":
      // Sydney's two arch chords, suspended road and sandstone pylons.
      draw("M-16 0V-8 M-8 0V-14 M0 0V-16 M8 0V-14 M16 0V-8", steel, 1.5);
      draw("M-23 3Q0-47 23 3Q0-33-23 3Z", steel, 2, "#35617a");
      draw(deck, stone, 3);
      draw("M-29 7L-28-10H-23L-22 7Z M22 7L23-10H28L29 7Z", "#fff0c7", 1.5, stone);
      break;
    case "stay":
      // Anzac Bridge, with stays fanning out from twin towers.
      draw("M-30 0L-13-22L0 0L13-22L30 0 M-22 0L-13-18L-6 0 M6 0L13-18L22 0", steel, 1.5);
      draw("M-13 7V-24 M13 7V-24", "#fff0c7", 3);
      draw(deck, stone, 3);
      break;
    case "arch":
      draw("M-24-7V3 M-16-7V-2 M16-7V-2 M24-7V3", steel, 2);
      draw("M-27 7Q0-16 27 7 M-30-8H30", "#ffe5b7", 3);
      break;
    case "through":
    case "rail":
      draw("M-21 7V0 M21 7V0", stone, 4);
      draw("M-29 0L-22-11H22L29 0 M-22-11L-11 0L0-11L11 0L22-11", steel, 2.5);
      draw(deck, bridge.form === "rail" ? "#ed9878" : stone, 3);
      break;
    case "bascule":
      draw("M-22 7V0 M-8 7V0 M10 7V0 M22 7V0", steel, 3);
      draw("M-30 0H-8L3-15 M10 0H30", stone, 4);
      break;
    case "swing":
      draw("M-21 7V0 M0 7V0 M21 7V0", steel, 4);
      draw("M-5 0V-10H5V0Z", stone, 2, "#fff0c7");
      draw("M-8-10L0-16L8-10Z", "#f59768", 2, "#f59768");
      draw(deck, stone, 3);
      break;
    case "viaduct":
      draw("M-23 7V-3 M-8 7V-3 M8 7V-3 M23 7V-3", steel, 4);
      draw("M-30-4H30", stone, 4);
  }
  ctx.restore();
}
