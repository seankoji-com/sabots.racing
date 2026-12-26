import { smoothstep } from "../sabot/dims";

// RiverCat sections, in metres. The hull, spray and white water follow the
// same fine entry from the bow (t = 0) to the parallel sides (t = ENTRY).
export const OFFSET = 2.2, HALF = 0.64, ENTRY = 0.34;
export const breadth = (t: number) => HALF * Math.sin((Math.PI / 2) * Math.min(1, t / ENTRY)) ** 0.8
  * (1 - 0.1 * smoothstep(0.75, 1, t));
