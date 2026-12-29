import test from "node:test";
import assert from "node:assert/strict";
import { schedule, helm, program, identifier } from "./plan.mjs";
import { score, validate } from "./analyse.mjs";
import { readFileSync } from "node:fs";

test("17 automatic stages alternate browsers and cameras, and reverse the pair order",()=>{
  assert.notEqual(identifier,"com.seankoji.tomtom");
  assert.ok(readFileSync("unity/Assets/RiverCheck.cs","utf8").includes(identifier));
  assert.ok(readFileSync("unity/Assets/Editor/RiverBuild.cs","utf8").includes(identifier));
  const stages=schedule();
  assert.equal(stages.length,17);
  assert.equal(stages.reduce((n,s)=>n+s.end/60,0),815);
  for(const [i,s] of stages.entries()) {
    assert.equal(s.number,i+1);
    assert.equal(s.first,300);
    assert.equal(s.engine,i%2?"unity":"three");
    assert.equal(s.adaptive,i===8);
    assert.equal(s.end,i===8?5700:2700);
  }
  for(const quality of ["low","high"]) {
    const rows=stages.filter(s=>s.quality===quality&&!s.adaptive);
    assert.deepEqual(rows.map(s=>s.engine),["three","unity","three","unity","unity","three","unity","three"]);
    assert.deepEqual(rows.map(s=>s.pair),[1,1,2,2,3,3,4,4]);
  }
  assert.equal(stages[8].quality,"high");
  assert.ok(schedule(true).every(s=>s.end===480));
});

test("interleaved key transitions are encoded for every simulation tick",()=>{
  const events=[
    {type:"down",key:"ArrowLeft",tick:1},{type:"up",key:"ArrowLeft",tick:3},
    {type:"down",key:"ArrowRight",tick:3},{type:"up",key:"ArrowRight",tick:5},
  ];
  assert.deepEqual(helm(events,7),[0,1,1,2,2,0,0]);
  assert.throws(()=>helm([{key:"unsupported",type:"down",tick:1}],2));
  assert.throws(()=>program({id:"sprint",expected:4,track:[],events}));
});

test("matching intervals, battery and all four competitor poses are required",()=>{
  const info={width:1180,height:820,platform:"iPadOS"};
  const stage=schedule()[0];
  const ref=[1,2,3,0,0,4, 1,4,5, 2,4,8, 3,4,2];
  const race={digest:"test",track:Array(stage.end).fill(ref)};
  const system=[0,45].map(t=>({time:t,uptime:t,thermal:"fair",batteryState:"charging",batteryLevel:.93,lowPower:false}));
  const row=i=>[i*1000/60,stage.first+i,i,1180,820,0,1,2,3,1,4,5,2,4,8,3,4,2];
  const player={...info,frames:Array.from({length:stage.end-stage.first+1},(_,i)=>row(i)),stage:1,engine:"three",
    quality:"low",digest:"test",shore:true,clock:"requestAnimationFrame"};
  const data={stage,system,player};
  assert.equal(validate(data,stage,info,race).fps,60);
  for(const [column,bad] of [[0,0],[1,400],[2,8],[3,1179],[4,819],[5,4],[17,4]]){
    player.frames[2][column]=bad;
    assert.throws(()=>validate(data,stage,info,race));
    player.frames[2]=row(2);
  }
  for(const bad of [{thermal:"none"},{batteryLevel:-1},{lowPower:undefined},{lowPower:true}]) {
    assert.throws(()=>validate({...data,system:[{...system[0],...bad},system[1]]},stage,info,race));
  }
  assert.throws(()=>validate({...data,stage:{...stage,adaptive:true}},stage,info,race));
  assert.throws(()=>validate({...data,player:{...player,digest:"other"}},stage,info,race));
  assert.throws(()=>validate({...data,player:{...player,rules:{stepMs:-1}}},stage,info,race));
  assert.equal(validate({...data,player:{...player,rules:{stepMs:.6}}},stage,info,race).stepMs,.6);
});

test("a lost trial costs its pair and the winner, never the other pairs",()=>{
  const run=(pair,fps,hot=false)=>({pair,fps,hot,p50:16,p95:17,p99:18,missedPct:0});
  const three=[1,2,3,4].map(p=>run(p,40)), unity=[1,2,3,4].map(p=>run(p,50));
  const full=score(three,unity);
  assert.deepEqual([full.pairs,full.verdict,full.pairedPct],[4,"faster",25]);
  const some=score(three.filter(t=>t.pair!==2),unity);
  assert.deepEqual([some.pairs,some.verdict,some.pairedPct],[3,"partial",25]);
  assert.deepEqual([score([],unity).pairs,score([],unity).pairedPct],[0,null]);
  assert.equal(score(three,[run(1,50,true),...unity.slice(1)]).hot,1);
});
