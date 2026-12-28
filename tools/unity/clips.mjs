#!/usr/bin/env node
// Encode the actual game captures, with a fixed number of simulation steps
// between frames. The PNGs, never these lossy files, are used for measurement.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { schedule } from "./suite.mjs";

const label = process.argv[2];
const root = resolve(process.env.RESULTS_DIR || ".artifacts/unity-port/results");
const jobs = schedule(label,"motion");
const inputs = jobs.map(({engine,result,shots})=>{
  const dir = resolve(root,result);
  const {meta,frames} = JSON.parse(readFileSync(resolve(dir,"run.json")));
  assert.equal(meta.engine,engine);
  assert.deepEqual(frames.map(f=>f.tick),shots);
  assert.deepEqual(readdirSync(dir).filter(n=>/^\d+\.png$/.test(n)).sort(),shots.map(t=>t+".png"));
  return ["-framerate","30","-pattern_type","glob","-i",resolve(dir,"[0-9][0-9][0-9][0-9].png")];
});
const files = {};
for (const which of ["three","unity","both"]) {
  const paired = which==="both";
  const name = label+"-"+which+".mp4";
  const path = resolve(root,name);
  const sources = paired ? inputs.flat() : inputs[which==="unity" ? 1 : 0];
  const stitch = paired ? "[0:v][1:v]hstack=inputs=2," : "[0:v]";
  execFileSync("ffmpeg",["-nostdin","-v","error","-y",...sources,
    "-filter_complex",stitch+"scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p[out]",
    "-map","[out]","-an","-c:v","libx264","-threads","4","-preset","fast","-crf","15",
    "-colorspace","bt709","-color_primaries","bt709","-color_trc","bt709","-movflags","+faststart",path],
    {timeout:180000});
  const {streams} = JSON.parse(execFileSync("ffprobe",["-v","error","-count_frames","-show_entries",
    "stream=codec_type,codec_name,width,height,nb_read_frames,duration,avg_frame_rate","-of","json",path]));
  assert.equal(streams.length,1,"Expected a silent video");
  const s = streams[0];
  assert.deepEqual([s.codec_type,s.codec_name,s.width,s.height,+s.nb_read_frames,+s.duration,s.avg_frame_rate],
    ["video","h264",paired ? 2560 : 1280,720,120,4,"30/1"]);
  files[name] = s;
  console.log(name,"verified",s.width,s.height,s.nb_read_frames,"frames");
}
writeFileSync(resolve(root,label+"-clips.json"),JSON.stringify({
  sources:jobs.map(job=>job.result), pairOrder:["three","unity"], files,
  encoder:execFileSync("ffmpeg",["-version"],{encoding:"utf8"}).split("\n")[0],
},null,2)+"\n");
