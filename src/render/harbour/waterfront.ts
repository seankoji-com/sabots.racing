import { DoubleSide, Group, Mesh, MeshLambertMaterial } from "three";
import type { Point } from "../../sim/math";
import type { Quality } from "../frame";
import { MeshBuilder, sceneryMaterial } from "../environment/build";
import { surfaceMaterial } from "../environment/surface";
import { coalLoader, cockatooIsland, fingerWharf, gardenIsland, goatIsland, silos, spectacleIsland, walshBay, whiteBay } from "./dockyards";
import { balmoral, bradleysHead, cabaritaPark, cliftonBaths, lunaPark, roddIsland, sharkIsland, snapperIsland, watsonsBay } from "./promenades";
import { roseBay } from "./flight";
import { parramatta, rhodes, shipwrecks } from "./river";
import { maritimeMuseum } from "./museum";
import { passengerTerminal } from "./wharves";

interface Place {
  name: string;
  x: number;
  z: number;
  reach: number;
  make: (fine: boolean) => MeshBuilder | Generator<void, MeshBuilder>;
}

const places: Place[] = [
  { name: "Parramatta Quay", x: -14810, z: 2600, reach: 3650, make: parramatta },
  { name: "Karangi and Heroic", x: -8262, z: 100, reach: 1430, make: shipwrecks },
  { name: "Rhodes", x: -7710, z: 1050, reach: 3580, make: rhodes },
  { name: "Cabarita Park", x: -4756, z: -572, reach: 1880, make: cabaritaPark },
  { name: "Rodd Island", x: -1545, z: -2929, reach: 1480, make: roddIsland },
  { name: "Spectacle Island", x: -525, z: -1300, reach: 1520, make: spectacleIsland },
  { name: "Snapper Island", x: -280, z: -1673, reach: 1520, make: snapperIsland },
  { name: "Cockatoo Island", x: 200, z: -1140, reach: 2830, make: cockatooIsland },
  { name: "White Bay Power Station", x: 656, z: -3279, reach: 3400, make: whiteBay },
  { name: "Glebe Island silos", x: 1317, z: -3220, reach: 2970, make: silos },
  { name: "Coal Loader", x: 2212, z: -755, reach: 1550, make: coalLoader },
  { name: "Goat Island", x: 2380, z: -1770, reach: 1750, make: goatIsland },
  { name: "Maritime Museum", x: 2726, z: -3510, reach: 1820, make: maritimeMuseum },
  { name: "Walsh Bay", x: 3265, z: -2020, reach: 2320, make: walshBay },
  { name: "Overseas Passenger Terminal", x: 3710, z: -2338, reach: 1830, make: passengerTerminal },
  { name: "Luna Park midway", x: 3730, z: -1219, reach: 2340, make: lunaPark },
  { name: "Woolloomooloo", x: 4750, z: -3340, reach: 2110, make: fingerWharf },
  { name: "Garden Island", x: 5440, z: -2780, reach: 2910, make: gardenIsland },
  { name: "Bradleys Head mast", x: 7043, z: -1796, reach: 2380, make: bradleysHead },
  { name: "Balmoral", x: 7580, z: 1410, reach: 1650, make: balmoral },
  { name: "Clifton Gardens baths", x: 7691, z: -268, reach: 1700, make: cliftonBaths },
  { name: "Shark Island", x: 8090, z: -2317, reach: 1550, make: sharkIsland },
  { name: "Rose Bay flying boats", x: 8614, z: -3641, reach: 1710, make: roseBay },
  { name: "Watsons Bay", x: 10354, z: -640, reach: 1710, make: watsonsBay },
];

// One immutable mesh per place, constructed on first approach. A cancelled
// rebuild cannot change what is on screen. Show the next set only at swap.
export function waterfront(quality: Quality) {
  const group = new Group();
  group.name = "harbour-waterfront";
  const material = quality === "high"
    ? surfaceMaterial(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }), "timber")
    : sceneryMaterial({ doubleSided: true });
  const cache = new Map<Place, Mesh>();
  function* prepare(at: Point) {
    const visible: Mesh[] = [];
    for (const place of places) {
      const reach = place.reach * (quality === "high" ? 1 : .8);
      if ((at.x - place.x) ** 2 + (at.z - place.z) ** 2 > reach * reach) continue;
      let mesh = cache.get(place);
      if (!mesh) {
        // Let the district scheduler stop between long piers or buildings,
        // and before computing normals and bounds for the completed model.
        const model = place.make(quality === "high");
        const builder = model instanceof MeshBuilder ? model : yield* model;
        yield;
        const geometry = builder.build();
        yield;
        mesh = new Mesh(geometry, material);
        mesh.name = place.name;
        mesh.matrixAutoUpdate = false;
        mesh.geometry.computeBoundingSphere();
        cache.set(place, mesh);
        yield;
      }
      visible.push(mesh);
    }
    return visible;
  }
  return { group, prepare };
}
