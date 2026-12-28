import { readFileSync } from "node:fs";
import { readChart } from "../../src/harbour/chart";
import { launchVoyage } from "../../src/harbour/voyage";
import { createRace, LIVE_PHYSICS } from "../../src/sim/race";

export const chartBytes = new Uint8Array(readFileSync(new URL("../../public/environment/port-jackson.bin", import.meta.url)));
export const chart = readChart(chartBytes.buffer);

export function outing(from = 175, knots = 14) {
  const state = createRace({ assistance: "fun", freeWind: knots, physics: LIVE_PHYSICS, wrecks: true });
  const voyage = launchVoyage(state, chart, from);
  return { state, voyage, boat: state.boat };
}
