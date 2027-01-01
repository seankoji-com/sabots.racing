import { readFileSync } from "node:fs";
import { it, expect, vi } from "vitest";
import { Vector3 } from "three";
import { MeshBuilder } from "../src/render/environment/build";
import { parseEnvironment } from "../src/render/environment/data";
import { addJetties } from "../src/render/environment/jetties";

it("bakes eight anglers into fixed decks with floats over open water",()=>{
  const bytes=readFileSync("public/environment/lane-cove.bin");
  const river=parseEnvironment(JSON.parse(readFileSync("public/environment/lane-cove.json","utf8")),
    bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer);
  const deck=new MeshBuilder();
  const graft=vi.spyOn(deck,"graft");
  addJetties(deck,river,"high",true);
  expect(graft).toHaveBeenCalledTimes(8);
  for (const [geometry,transform] of graft.mock.calls) {
    geometry.computeBoundingBox();
    expect(geometry.boundingBox!.min.y).toBeCloseTo(.049,2);
    const float=new Vector3(.4,-1.315,4.13).applyMatrix4(transform);
    expect(river.ground(float.x,-float.z)).toBeLessThan(-.3);
  }
});
