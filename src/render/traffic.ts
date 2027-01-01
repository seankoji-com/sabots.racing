import type { Camera, Group, Scene } from "three";
import { ROWING_LANES, rowingPose } from "../sim/rowers";
import { type Pass } from "../sim/wash";
import { partyPass } from "../sim/party";
import { deckParty } from "./environment/party";
import { cruiser } from "./craft/cruiser";
import { riverCat } from "./craft/rivercat";
import { createSculls } from "./craft/sculls";
import type { SurfaceImpact } from "./water";
import { speedboat } from "./craft/speedboat";
import { jellyfish } from "./jellyfish";
import { toWorld, yawFor } from "./frame";

export { ROWING_LANES, rowingPose };

const YARD = { Speedboat: speedboat, Cruiser: cruiser, RiverCat: riverCat };
const KINDS = Object.keys(YARD) as Pass["kind"][];

/** @param added told of each powerboat as it joins the scene */
export function createTraffic(scene: Scene, added: (boat: Group) => void = () => {}) {
  const boats: Partial<Record<Pass["kind"], Group>> = {};
  const guests: Partial<Record<Pass["kind"], ReturnType<typeof deckParty>>> = {};
  const launch = (kind: Pass["kind"]) => {
    const boat = YARD[kind]();
    if (kind !== "RiverCat") {
      const crew = guests[kind] = deckParty(kind === "Speedboat");
      crew.position.set(0, kind === "Cruiser" ? .62 : .24, kind === "Cruiser" ? 2.93 : 1.53);
      crew.visible = false;
      boat.add(crew);
    }
    boat.name = kind;
    boat.visible = false;
    scene.add(boat);
    added(boat);
    return boats[kind] = boat;
  };
  const row = createSculls(scene), drift = jellyfish(scene);
  return {
    /** Builds the powerboats one at a time, letting frames be drawn between them. One that is needed sooner is built then. */
    async prepare() {
      for (const kind of KINDS) {
        await new Promise((resolve) => setTimeout(resolve, 60));
        if (!boats[kind]) launch(kind);
      }
    },
    update(pass: Pass | null, time: number, height: (x:number,z:number,t:number)=>number, visible: boolean, boat: { x: number; z: number }, rowerTime: number | null = time, camera?: Camera, impacts?: SurfaceImpact[]) {
      row(rowerTime ?? 0, visible && rowerTime !== null, camera, height, time, impacts);
      drift(time,height,visible,boat);
      const hull = pass && (boats[pass.kind] ?? launch(pass.kind));
      for (const kind of KINDS) {
        const mesh = boats[kind];
        if (mesh) mesh.visible = mesh === hull;
      }
      if (!pass || !hull) return;
      const crew = guests[pass.kind];
      if (crew) {
        crew.visible = partyPass(pass);
        if (crew.visible) {
          const beat = Math.sin(4*Math.PI*time);
          crew.scale.y = 1+.029*beat;
          crew.rotation.z = .052*beat;
        }
      }
      const pitch = pass.kind === "RiverCat" ? .004 : .035;
      toWorld(pass.x, pass.z, 0.05 * Math.sin(pass.age * 4), hull.position);
      hull.rotation.set(pitch * (1 + .34 * Math.sin(pass.age * 3.5)), yawFor(pass.heading), 0, "YXZ");
    },
  };
}
