import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { Matrix4, Vector3, Scene } from "three";
import { bakedParties, partyBerth, partyPass } from "../src/sim/party";
import { deckParty } from "../src/render/environment/party";
import { person } from "../src/render/environment/people";
import { nearestParty } from "../src/audio/party";
import { mooredFleet } from "../src/render/environment/yachts";
import { clubSailing, reaches } from "../src/render/harbour/sailing";
import { createTraffic } from "../src/render/traffic";
import type { Pass } from "../src/sim/wash";
import type { Mooring } from "../src/sim/mooring";

const boats:Mooring[] = JSON.parse(readFileSync("public/environment/lane-cove.json","utf8")).yachts;
const eye = new Vector3(0,2,0), right = new Vector3(1,0,0);
const pass:Pass = {kind:"Speedboat",heading:0,speed:8,leg:2,age:0,x:10,z:0,stern:3.5,clean:false,seen:false};

it("keeps the Blender poses on deck with finite normals and bounded geometry",()=>{
  for(const pose of ["wave","cheer","angler"] as const){
    const model=person(pose,0);
    model.computeBoundingBox();
    expect(model.boundingBox!.min.y).toBe(0);
    expect(model.boundingBox!.max.y).toBeGreaterThan(1.5);
    expect(model.attributes.normal.array.every(Number.isFinite)).toBe(true);
    expect(model.index!.count/3).toBeLessThan(2500);
    expect(Math.max(...model.index!.array)).toBeLessThan(model.attributes.position.count);
  }
  for(const compact of [true,false]){
    const mesh=deckParty(compact).geometry;
    expect(mesh.index!.count/3).toBeLessThan(compact ? 5500 : 8000);
    expect(mesh.attributes.uv.count).toBe(mesh.attributes.position.count);
    expect(mesh.attributes.uv.array.some(v=>v>2)).toBe(true);
  }
});

it("places one party per ten moored yachts and cruisers and keeps the sound on the same boats",()=>{
  const expected = bakedParties(boats);
  expect(expected).toHaveLength(36);
  for (const motor of [false,true]) {
    const group = boats.filter(b=>b.motor===motor);
    expect(group.filter((_,i)=>partyBerth(i,group.length))).toHaveLength(Math.round(group.length/10));
  }
  const yachts=mooredFleet(boats,"high",true);
  yachts.update(0,30);
  expect(yachts.parties).toEqual(expect.arrayContaining(expected));
  expect(yachts.parties.length).toBe(expected.length);
  const mesh = yachts.group.getObjectByName("Deck parties");
  expect(mesh).toMatchObject({count:36,visible:true});
});

it("keeps moving crews with their boat and off passenger services",()=>{
  for (const kind of ["Speedboat","Cruiser"] as const) {
    let count=0;
    for(let i=0;i<5000;i++) if(partyPass({...pass,kind,heading:i*.071})) count++;
    expect(count).toBeGreaterThan(420);
    expect(count).toBeLessThan(580);
  }
  const party = {...pass};
  while(!partyPass(party) && party.heading<360) party.heading++;
  expect(partyPass({...party,x:78,z:39,age:7})).toBe(true);
  expect(partyPass({...party,kind:"RiverCat"})).toBe(false);
  expect(partyPass({...party,service:"ferry"})).toBe(false);
  const scene = new Scene(), traffic = createTraffic(scene);
  traffic.update(party,1,()=>0,true,eye);
  const guests=scene.getObjectByName("Speedboat")!.children.at(-1)!;
  expect(guests.visible).toBe(true);
  traffic.update({...party,service:"ferry"},2,()=>0,true,eye);
  expect(guests.visible).toBe(false);
  expect(nearestParty({},party,eye,right)!.pan).toBeGreaterThan(0);
});

it("keeps party yachts on the same sailing routes as other yachts come into view",()=>{
  const fleet = clubSailing();
  // Visit each hull, since many routes extend beyond the audible radius.
  const hulls = new Map<string,Vector3>();
  for (const [x,z] of reaches) {
    fleet.update({x,z},0,30,8,()=>0);
    for (let i=0; i<fleet.boats.count; i++) {
      const m=new Matrix4();
      fleet.boats.getMatrixAt(i,m);
      const p = new Vector3().setFromMatrixPosition(m);
      hulls.set(p.x+","+p.z,p);
    }
  }
  const seen = new Set<string>();
  for (const p of hulls.values()) {
    fleet.update({x:p.x+25,z:-p.z},0,30,8,()=>0);
    for (const source of fleet.parties) seen.add(source.x+","+source.z);
  }
  expect(seen.size).toBe(Math.round(reaches.reduce((total,r)=>total+r[3],0)/10));
});

it("pans to the closest party, rolling off treble and volume with distance",()=>{
  const left = nearestParty({moored:[{x:-8,z:0}],sailing:[{x:40,z:0}]},null,eye,right)!;
  const far = nearestParty({sailing:[{x:65,z:0}]},null,eye,right)!;
  expect(left.pan).toBeLessThan(0);
  expect(far.pan).toBeGreaterThan(0);
  expect(left.level).toBeGreaterThan(far.level*7);
  expect(left.cutoff).toBeGreaterThan(far.cutoff);
  expect(nearestParty({moored:[{x:0,z:91}]},null,eye,right)).toBeUndefined();
});
