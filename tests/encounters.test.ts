import { describe, expect, it } from "vitest";
import { Encounters } from "../unity/Web/encounters";
import type { SurfaceImpact } from "../src/render/water";
import { mammal } from "../tools/unity/mammals";

function trial(species = .1) {
  const draws = [0, .8, species];
  const visitors = new Encounters(() => draws.shift() ?? .5);
  const out = new Float32Array(7);
  const boat = {x:0,z:0,heading:0,speed:2};
  const boats = [boat];
  const step = (time:number, enabled=true, reset=false, water=true) => {
    const hits:SurfaceImpact[] = [];
    visitors.write(out,0,time,enabled,reset,boats,()=>water,()=>.2,hits);
    return {pose:Array.from(out), hit:hits[0] && {...hits[0]}};
  };
  step(0);
  return {boat,boats,step};
}

describe("Unity harbour visitors",()=>{
  it("breaches above the sampled wave, turns nose down and leaves a fixed ring",()=>{
    const {boat,step} = trial();
    expect(step(17).pose[0]).toBe(0);
    step(18);
    expect(step(18.42).pose[5]).toBeLessThan(0);
    boat.heading = 180;
    const high = step(18.83).pose;
    expect(high[0]).toBe(1);
    expect(high[2]).toBeCloseTo(1.11);
    expect(high[3]).toBeCloseTo(7.8);
    const entry = step(19.28);
    expect(entry.pose[5]).toBeGreaterThan(0);
    expect(entry.hit.spray).toBeGreaterThan(0);
    const after = step(19.9);
    expect(after.pose[0]).toBe(0);
    expect(after.hit.x).toBe(entry.hit.x);
    expect(after.hit.radius).toBeGreaterThan(entry.hit.radius);
    expect(step(21).hit).toBeUndefined();
  });

  it("a long-nosed fur seal swims without spray and cancels near a hull",()=>{
    const {boat,step} = trial(.9);
    step(18);
    const {pose,hit} = step(20);
    expect(pose[0]).toBe(2);
    expect(hit.spray).toBe(0);
    boat.x=pose[1]; boat.z=pose[3];
    expect(step(20.1).pose[0]).toBe(0);
    expect(step(20.2).hit).toBeUndefined();
  });

  it("rejects land, resets on jumps and respects reduced motion",()=>{
    const {step} = trial();
    expect(step(18,true,false,false).pose[0]).toBe(0);
    expect(step(19).pose[0]).toBe(0);
    step(23);
    expect(step(23.1).pose[0]).toBe(1);
    expect(step(23.4,true,true).pose[0]).toBe(0);
    expect(step(24).hit).toBeUndefined();
    expect(step(41,false).pose[0]).toBe(0);
    expect(step(42).pose[0]).toBe(0);
  });

  it("tries the other side when a rival blocks the view",()=>{
    const {boats,step} = trial();
    boats.push({x:2,z:1,speed:2,heading:0});
    step(18);
    expect(step(18.83).pose[1]).toBeCloseTo(-3);
  });

  it("reserves the last three percent for a distant humpback in open water",()=>{
    const {step} = trial(.97);
    step(18);
    const surface = step(20).pose;
    expect(surface[0]).toBe(3);
    expect(surface[3]).toBeGreaterThan(100);
    expect(surface[5]).toBe(0);
    expect(step(25).pose[5]).toBeGreaterThan(45);
    expect(step(28).pose[0]).toBe(0);
    expect(trial(.999).step(18,true,false,false).pose[0]).toBe(0);
    expect(trial(.969).step(18).pose[0]).toBe(2);
  });

  it.each(["dolphin","humpback"] as const)("keeps the broad flukes behind the %s",species=>{
    const p=mammal(species).geometry.attributes.position;
    const whale=species==="humpback";
    let tips=0;
    for(let j=0;j<p.count;j++){
      if(Math.abs(p.getX(j))<(whale ? 2 : .35) || Math.abs(p.getZ(j))<(whale ? 5 : 1)) continue;
      expect(p.getZ(j)).toBeGreaterThan(0);
      tips++;
    }
    expect(tips).toBeGreaterThan(10);
  });

  it.each(["dolphin","fur-seal","humpback"] as const)("bakes one bounded indexed mesh per visitor (%s)",species=>{
    const g = mammal(species).geometry;
    expect(g.index!.count/3).toBeLessThan(3000);
    expect(g.attributes.color.count).toBe(g.attributes.position.count);
    expect(g.attributes.normal.array.every(Number.isFinite)).toBe(true);
    g.computeBoundingBox();
    expect(g.boundingBox!.max.y).toBeGreaterThan(.25);
  });
});
