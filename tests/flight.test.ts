import { expect, it } from "vitest";
import { Flight, flockFade, flyOut } from "../unity/Web/flight";
import { gullPose } from "../src/render/gulls";
import { silverGull } from "../src/render/silver-gull";
import { flyer } from "../tools/unity/flight";
import type { SurfaceImpact } from "../src/render/water";

function pass(wet=true) {
  const flight = new Flight();
  const boat = {x:0,z:0,heading:0,speed:2};
  const boats = [boat];
  function step(t:number,light=0) {
    const p = gullPose(5,t,boat);
    const hits:SurfaceImpact[] = [];
    flight.place(p,5,t,light,boats,()=>wet,()=>.25,hits);
    return {p, hit:hits[0] && {...hits[0]}, pitch:flight.pitch, opacity:flight.opacity};
  }
  step(0);
  return {boat,boats,step,flight};
}

it("a tern pitches into a wave, climbs out and leaves a widening stationary ring",()=>{
  const {boat,step}=pass();
  expect(step(3.7).pitch).toBeLessThan(0);
  boat.heading=130;
  const strike=step(4);
  expect(strike.p.y).toBeCloseTo(.25);
  expect(strike.pitch).toBeLessThan(-1.2);
  expect(strike.hit).toMatchObject({x:4,z:17,spray:186});
  boat.x=4;
  boat.z=17;
  const submerged=step(4.2);
  expect(submerged.p.y).toBeLessThan(-.35);
  expect(submerged.opacity).toBe(0);
  const after=step(4.57);
  expect(after.p.y).toBeGreaterThan(.25);
  expect(after.opacity).toBe(1);
  expect(after.hit).toMatchObject({x:4,z:17,spray:0});
  expect(after.hit.radius).toBeGreaterThan(strike.hit.radius);
  expect(after.pitch).toBeGreaterThan(0);
  expect(step(5.3).hit).toBeUndefined();
});

it("skims at speed with talons at wave height and only sometimes leaves with a fish",()=>{
  const {step,flight}=pass();
  step(19);
  const approach=step(22.9);
  expect(flight.fishing).toBe("osprey");
  const strike=step(23);
  expect(strike.hit.spray).toBe(48);
  expect(strike.p.y).toBeCloseTo(.46);
  expect(flight.fishing).toBe("catch");
  expect(step(23.1).p.x-approach.p.x).toBeCloseTo(-1.8);
  for(let i=0;i<45;i++) {
    const {pitch,p}=step(23+i/10);
    expect(Math.abs(pitch)).toBeLessThan(.24);
    expect(p.y).toBeGreaterThan(.25);
    expect(flight.fishing).toBe("catch");
  }
  step(57);
  expect(step(61).hit.spray).toBe(48);
  expect(flight.fishing).toBe("osprey");
  step(61.2,1);
  expect(flight.fishing).not.toBe("catch");
});

it("suppresses strikes on shore, across a rival, after seeking and at dusk",()=>{
  expect(pass(false).step(4).opacity).toBe(0);
  const {boats,step,flight}=pass();
  boats.push({x:4,z:17,heading:0,speed:1});
  expect(step(4).hit).toBeUndefined();
  flight.reset();
  boats.pop();
  expect(step(4.1).hit).toBeUndefined();
  expect(pass().step(4,1).hit).toBeUndefined();
});

it("changes silhouettes under a fade and keeps bats on course through a tack",()=>{
  expect(flyOut(.75)).toBe(false);
  expect(flockFade(.84)).toBe(0);
  expect(flyOut(1)).toBe(true);
  const {boat,step}=pass();
  const a=step(4,1);
  boat.heading=180;
  const b=step(4.1,1);
  expect(b.p.x-a.p.x).toBeCloseTo(.68);
  expect(b.p.heading).toBe(a.p.heading);
  expect(b.opacity).toBe(1);
});

it.each(["pelican","tern","osprey","catch","flying-fox"] as const)("%s fits the existing shader rib table",species=>{
  const g=flyer(species,silverGull().wings[0].ribs).geometry;
  const {uv,position}=g.attributes;
  const joints=new Set<number>();
  for(let i=0;i<uv.count;i++) joints.add(uv.getX(i));
  expect(joints.size).toBe(59);
  expect(Math.max(...joints)).toBe(29);
  expect(Math.min(...joints)).toBe(-29);
  expect(position.array.every(Number.isFinite)).toBe(true);
});
