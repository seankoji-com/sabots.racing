import { Vector2 } from "three";
import type { EnvironmentData } from "./data";

/** Common layout for the clubhouse and the part of the bank kept clear for launching. */
export function clubLayout(data: EnvironmentData) {
  const { club } = data.manifest;
  // Local frame: u runs along the long side of the footprint (north/inland is +u, river is -u),
  // f runs perpendicular toward the shoreline cove (+f is left/west when looking inland from the river).
  const along = new Vector2(Math.cos(club.angle), Math.sin(club.angle));
  let front = new Vector2(-along.y, along.x);
  const reach = club.d / 2 + 7;
  if (data.ground(club.x + front.x * reach, club.z + front.y * reach) > data.ground(club.x - front.x * reach, club.z - front.y * reach)) {
    front = front.negate();
  }
  // The rigging deck goes at whichever end of the building is over the water (-u in Lane Cove).
  const end = club.w / 2 + 6;
  const deckSide = data.ground(club.x + along.x * end, club.z + along.y * end) < data.ground(club.x - along.x * end, club.z - along.y * end) ? 1 : -1;

  const deckFront = club.d / 2 + .9 - .08;
  const joinF1 = deckFront + 3.2;
  const p2F0 = joinF1 - .2;
  const p2F1 = p2F0 + 7.8;
  const slipF0 = p2F1 + 1.2;
  const slipF1 = slipF0 + 6.4;
  const stairF = (slipF0 + slipF1) / 2;
  const onSlip = (x: number, z: number, margin: number) => {
    const dx = x - club.x, dz = z - club.z;
    const inland = -deckSide * (dx * along.x + dz * along.y);
    const offset = Math.abs(dx * front.x + dz * front.y - stairF);
    // The full concrete slip, then the narrower path up the bank.
    return inland >= -12.6 - margin && inland <= 10.3 + margin &&
      offset <= (inland < -2.2 + margin ? (slipF1 - slipF0) / 2 : .72) + margin;
  };
  return { along, front, deckSide, deckFront, joinF1, p2F0, p2F1, slipF0, slipF1, stairF, onSlip };
}
