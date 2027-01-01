import { swing, type Mooring } from "./mooring";
import type { Pass } from "./wash";
import type { Point } from "./math";

// One berth in every ten in each class. Use the original berth index,
// never the order after visibility culling. Also used by Unity's Cove.
export const partyBerth = (index: number, count: number) => index % 10 === 1 && index + 3 < count;

// A crossing's heading and speed are fixed at launch, including replays.
// Use their fractional parts without consuming the race's traffic draws.
export function partyPass(pass: Pass) {
  if (pass.kind === "RiverCat" || pass.service) return false;
  const seed = Math.sin(pass.heading * 12.9898 + pass.speed * 78.233 + pass.leg * 13.7) * 43758.5453;
  return seed - Math.floor(seed) < .1;
}

// The Unity baker places the moorings at time zero in a 30 degree breeze.
export function bakedParties(boats: readonly Mooring[]): Point[] {
  const sources: Point[] = [];
  const nearby = boats.filter(b => Math.hypot(b.x,b.z) <= 1500);
  const motors = nearby.filter(b => b.motor).length;
  let motor = 0, sail = 0;
  for (const b of nearby) {
    if (!partyBerth(b.motor ? motor++ : sail++, b.motor ? motors : nearby.length-motors)) continue;
    const {x,z} = swing(b, 0, 30);
    sources.push({x,z});
  }
  return sources;
}
