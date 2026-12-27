// 512 × 256 blocks of 64 m. No navigable shore is cut by a block or map edge.
export const extent = { west: -18432, east: 14336, south: -6144, north: 10240 };
export const zoom = 12;
export const source = new URL("./port-jackson.json.gz", import.meta.url);
