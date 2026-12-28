// A physical passage through the same chart and fixed-step helm as the game.
// There is no list of waypoints in the game. This skipper steers with the
// arrow keys, tacking when the next stretch lies too close to the wind.
import { expect, test } from "vitest";
import { CLUB } from "../src/harbour/chart";
import { bearingTo, clamp, difference, distance, unit, wrap } from "../src/sim/math";
import { applyEvent, stepRace, TICK_RATE, type Key } from "../src/sim/race";
import { chart, outing } from "./fixtures/harbour";

const outbound = [
  [-76,112], [25,51], [211,138], [477,313], [666,435], [788,493], [948,388],
  [1086,300], [1107,161], [985,-13], [819,-170], [760,-350], [882,-537], [1100,-725],
  [1430,-859], [1788,-1120], [2250,-1310], [2670,-1418], [3000,-1640], [3730,-1656],
  [4300,-1820], [5010,-1819], [5610,-1660], [6320,-1970], [7050,-2100], [7500,-2110],
  [7850,-1779], [8260,-1320], [8660,-508], [9420,650], [10025,865], [10990,898],
].map(([x, z]) => ({ x, z }));
const course = outbound.concat(outbound.slice(0, -1).reverse());

const presets = process.env.HARBOUR_ALL_WINDS
  ? [175, 30, 275].flatMap(from => [5, 9, 14].map(knots => ({ from, knots })))
  : [{ from: 175, knots: 14 }];

for (const { from, knots } of presets) {
  test(`sail from the club to the Heads and back in ${knots} kn from ${from}°`, { timeout: 150_000 }, () => {
    const { state, voyage, boat } = outing(from, knots);
    const room = (x: number, z: number) =>
      Math.min(chart.distance(x, z) - 2.6, chart.entrance(x, z) - 2, voyage.berths.clearance(x, z) - 1.35);

    let next = 1, tack = 0, lastTack = 0;
    let held: Key | undefined;
    function steer() {
      if (boat.wreck) { held = undefined; return; }
      const target = course[next], bearing = bearingTo(boat.x, boat.z, target);
      const angle = difference(bearing, boat.from), range = distance(boat.x, boat.z, target);
      const courseToSteer = wrap(bearing - Math.atan2(boat.leeway, Math.max(.5, boat.speed)) * 180 / Math.PI);
      let desired = courseToSteer;
      if (Math.abs(angle) < 58 || Math.abs(difference(desired, boat.from)) < 49) {
        tack ||= Math.sign(angle) || 1;
        const head = unit(boat.from + tack * 54);
        const close = [6, 10, 16, 22].some(r => room(boat.x + head.x * r, boat.z + head.z * r) < 6);
        const allowance = clamp(range * .28, 6, 78);
        if ((angle * tack < -Math.min(38, Math.atan2(allowance, range) * 180 / Math.PI) || close)
            && state.tick > lastTack + 230) {
          tack = -tack;
          lastTack = state.tick;
        }
        desired = wrap(boat.from + tack * 54);
      } else tack = 0;
      const error = difference(desired, boat.heading) - boat.steer * 4;
      const command = error > .8 ? "ArrowRight" : error < -.8 ? "ArrowLeft" : undefined;
      if (command === held) return;
      if (held) applyEvent(state, { type: "up", tick: state.tick, key: held });
      if (command) applyEvent(state, { type: "down", tick: state.tick, key: command });
      held = command;
    }

    expect(boat).toMatchObject(CLUB);
    let greatestStep = 0, leastRoom = Infinity;
    for (let i = 0; i < TICK_RATE * 3600 * 8; i++) {
      const heads = next === outbound.length - 1, home = next === course.length - 1;
      const { x, z } = boat;
      if (distance(x, z, course[next]) < (heads ? 10 : home ? 13 : 31)) {
        if (heads) {
          expect(chart.entrance(x, z)).toBeLessThan(33);
          expect(voyage.metres).toBeGreaterThan(13_000);
        }
        if (++next === course.length) break;
        continue;
      }
      if (i % 6 === 0) steer();
      stepRace(state);
      greatestStep = Math.max(greatestStep, distance(x, z, boat));
      leastRoom = Math.min(leastRoom, room(boat.x, boat.z));
    }
    expect(next, "First missed waypoint").toBe(course.length);
    expect(leastRoom).toBeGreaterThanOrEqual(0);
    expect(greatestStep).toBeLessThan(.13);
    expect(voyage.metres).toBeGreaterThan(26_000);
    expect(state.tick).toBeGreaterThan(2 * 3600 * TICK_RATE);
    expect(state.mode).toBe("sailing");
    expect(voyage.track.length).toBeLessThanOrEqual(4096);
    expect(state.log.length).toBeLessThanOrEqual(64);
    expect(state.series).toBeNull();
    expect(boat.finishTime).toBeNull();
    expect(boat.wreck).toBeUndefined();
  });
}
