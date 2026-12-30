// Coordinates are in chart metres. The long wharves are islands of *land*
// in the coastline data, including the roofs in the elevation raster. Keep
// the decks level and leave these footprints clear of suburban infill.
export const cockatoo = (x: number, z: number) => x > -98 && x < 498 && z < -927 && z > -1372;
export const campground = (x: number, z: number) =>
  x > 110 && x < 305 && z < -965 && z > -1055 + (x - 213) * .123;
export const walsh = (x: number, z: number) => x > 3060 && x < 3478 && z < -1820 && z > -2175 && z > .46 * (x - 3210) - 2160;
export const woolloomooloo = (x: number, z: number) =>
  z < -3132 && z > -3510 && Math.abs(x - 4823 - .484 * (z + 3189)) < 47;
const midwayEdge = (x: number, z: number) =>
  Math.max(3654 - x, x - 3795, -1328 - z, z + 1080, x - 3760 + .32 * (z + 1190));
export const shipyardRemains = (x: number, z: number) => x > -8278 && x < -8249 && z > 68 && z < 134;
export const cabarita = (x: number, z: number) => x > -4844 && x < -4696 && z > -602 && z < -530;
export const charlesStreet = (x: number, z: number) => x > -14815 && x < -14724 && z > 2542 && z < 2630;
export const terminal = (x: number, z: number) =>
  z > -2474 && z < -2188 && x > 3673 + .158 * (z + 2338) && x < 3766;
// The colonnade bends from the ferry wharves to the Opera House steps.
export const eastQuay = (x: number, z: number) =>
  z > -2658 && z < -2275 && x > 3940 && x < 4010 + Math.max(0, (z + 2490) * .63);
export const museum = (x: number, z: number) =>
  x > 2592 && x < 2730 && z < -3464 && z > -3608;
export const bushPoint = (x: number, z: number) =>
  (x > 6970 && x < 7180 && z < -1540 && z > -1900) || (x > 8030 && x < 8210 && z < -2240 && z > -2510) ||
  (x > -1600 && x < -1480 && z > -2980 && z < -2880);

export const specialPier = (x: number, z: number) =>
  x === 5491 && z === -2862 || x === 7691 && z === -268 || x === 8614 && z === -3641 ||
  x === 2763 && z === -3539 || x === 2738 && z === -3489;

// The elevation tiles include the roofs and the canopy. Cut terraces
// into the land only, with sloping sides to meet the original hillside.
export function terraces(x: number, z: number, height: number) {
  if (x < -4600 && x > -4900 && z > -650 && z < -480) {
    const edge = Math.max(0, Math.abs(x + 4816) - 21, Math.abs(z + 555) - 12);
    return Math.min(height, 16.15 + edge * .25);
  }
  if (x > 2260 && x < 2500 && z < -1650 && z > -1855) {
    const west = Math.max(0, Math.abs(x - 2350) - 25, Math.abs(z + 1749) - 41);
    const east = Math.max(0, Math.abs(x - 2419) - 26, Math.abs(z + 1790) - 27);
    return Math.min(height, 2.8 + west * .4, 9.7 + east * .37);
  }
  if (x > 3590 && x < 3900 && z > -1410 && z < -1000) {
    // The ground rises faster than the cutting behind the railway.
    // Blend the last 28 m back into the hill before leaving the site.
    const edge = Math.max(0, midwayEdge(x, z));
    const weight = Math.min(1, Math.max(0, (64 - edge) / 28));
    return height - weight * weight * (3 - 2 * weight) * Math.max(0, height - 3 - edge * .51);
  }
  if (x > 7430 && x < 7710 && z > 1400 && z < 1630) {
    const lawn = Math.max(0, Math.abs(x - 7521) - 16, Math.abs(z - 1504) - 17);
    const path = Math.max(0, Math.abs(x - 7585) - 46, Math.abs(z - 1540 - (x - 7585) * .213) - 11);
    return Math.min(height, 4.62 + lawn * .31, 2.55 + path * .27);
  }
  return height;
}

export function builtSite(x: number, z: number) {
  if (x < -4000) return shipyardRemains(x, z) || cabarita(x, z) || charlesStreet(x, z);
  if (x < 0) return (x > -321 && x < -230 && z < -1620 && z > -1720) ||
    (x > -574 && x < -440 && z < -1243 && z > -1355) ||
    (x > -1585 && x < -1509 && z > -2965 && z < -2893);
  if (x < 3000) return cockatoo(x, z) || museum(x, z) ||
    (x > 535 && x < 805 && z < -3173 && z > -3405) ||
    (x > 1090 && x < 1530 && z < -2950 && z > -3370) ||
    (x > 2166 && x < 2260 && z > -838 && z < -666) ||
    (x > 2300 && x < 2460 && z < -1650 && z > -1846);
  if (x < 6000) return terminal(x, z) || eastQuay(x, z) || walsh(x, z) || midwayEdge(x, z) < 0 || woolloomooloo(x, z) ||
    (x > 5260 && x < 5480 && z < -2470 && z > -2920);
  return (x > 7000 && x < 7120 && z < -1760 && z > -1850) ||
    (x > 7506 && x < 7642 && z > 1481 && z < 1569) ||
    (x > 7661 && x < 7701 && z > 1065 && z < 1110) ||
    (x > 8060 && x < 8110 && z > -2335 && z < -2280) ||
    (x > 8518 && x < 8547 && z > -3777 && z < -3740) ||
    (x > 10314 && x < 10395 && z > -739 && z < -590);
}
