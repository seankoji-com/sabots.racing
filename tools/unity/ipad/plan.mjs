// One offline app. The middle adaptive run reverses the order of all
// subsequent pairs without ever running the same renderer back to back.
import assert from "node:assert/strict";
export const identifier="com.seankoji.rivercheck.b26122801";
export const displayName="River Check";
export const version=1;

export function schedule(quick=false) {
  const steps=[];
  function append(engine,quality,pair) {
    const adaptive=pair===0;
    const warm=quick?2:5;
    const seconds=quick?6:adaptive?90:40;
    steps.push({number:steps.length+1,engine,quality,adaptive,pair,first:warm*60,end:(warm+seconds)*60});
  }
  for(const pair of [1,2,3,4]) {
    if(pair===3)append("three","high",0);
    const order=pair===1||pair===4?["low","high"]:["high","low"];
    for(const quality of order) {
      for(const player of pair<3 ? ["three","unity"] : ["unity","three"])append(player,quality,pair);
    }
  }
  return steps;
}

export function helm(events,count) {
  const controls=[];
  let keys=0, i=0;
  for(let tick=0;tick<count;tick++){
    while(events[i]?.tick===tick){
      const e=events[i++], bit={ArrowLeft:1,ArrowRight:2}[e.key];
      assert.ok(bit && ["up","down"].includes(e.type),"unsupported helm input");
      keys=e.type==="down"?keys|bit:keys&~bit;
    }
    controls.push(keys);
  }
  return controls;
}

export function program(race,quick=false){
  assert.equal(race.id,"sprint");
  assert.equal(race.expected,4);
  const steps=schedule(quick);
  const until=Math.max(...steps.map(step=>step.end))+16;
  assert.ok(until<race.track.length,"Insufficient reference track");
  return {
    version,identifier,displayName,quick,digest:race.digest,boats:race.expected,steps,
    controls:helm(race.events,until),
  };
}
