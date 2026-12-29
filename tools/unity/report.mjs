#!/usr/bin/env node
// Generate a self-contained comparison from the verified raw trial summaries.
// Fail on mismatched inputs or exploratory data instead of filling gaps.
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { median } from "./metrics.mjs";
import { compare } from "./compare.mjs";
import { captures, scenarios, schedule } from "./suite.mjs";

const read = path => readFileSync(path,"utf8");
const load = path => JSON.parse(read(path));
const uri = (file,type) => "data:"+type+";base64,"+readFileSync(file).toString("base64");
const html = value=>String(value).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const fmt = (value,places=1) => {
  assert.ok(Number.isFinite(value),"Non-finite report value");
  return (Math.abs(value)<.5*10**-places ? 0 : value).toFixed(places).replace(/^-/,"−");
};
const delta = (n,d=1) => (n>=.5*10**-d ? "+" : "")+fmt(n,d);
const pct = (a,b) => 100*(b-a)/a;
const change = n => delta(n,n && Math.abs(n)<.05 ? 3 : 1)+"%";
const seconds = n => fmt(n/1000,2)+" s";
const mb = bytes => fmt(bytes/1e6,2)+" MB";
const course = id => id==="sprint" ? "Sprint" : "Full river";
const boats = id => id==="sprint" ? 4 : 21;
const size = str => str.replace("x"," × ");
const caseName = row => course(row.course)+" "+row.size.split("x")[1]+"p";
const time = date => new Date(date).toLocaleString("en-AU",{timeZone:"Australia/Sydney",
  day:"numeric",month:"long",year:"numeric",hour:"numeric",minute:"2-digit",timeZoneName:"short"});
const verdicts = {faster:"Unity faster",slower:"Unity slower",ceiling:"At ceiling",inconclusive:"Unclear"};
const order = row => (row.size==="1280x720"?0:2)+(row.course==="sprint"?0:1);
const group = (report,phase)=>report.comparisons.filter(r=>r.phase===phase).sort((a,b)=>order(a)-order(b));

function table(headers,rows,caption) {
  const tr = cols => "<tr>"+cols.map((s,i)=>i ? "<td>"+html(s)+"</td>" : '<th scope="row">'+html(s)+"</th>").join("")+"</tr>";
  return `<div class="scroll" tabindex="0" role="region" aria-label="${html(caption)}">
    <table><caption>${html(caption)}</caption><thead><tr>${headers.map(h=>'<th scope="col">'+html(h)+'</th>').join("")}</tr></thead>
    <tbody>${rows.map(tr).join("")}</tbody></table></div>`;
}

export function bars(rows,tune=false) {
  const limit = Math.max(60,Math.ceil(Math.max(...rows.flatMap(r=>[r.baseline.fps,r.candidate.fps]))/10)*10);
  const labels = tune ? ["Full reflections","Balanced"] : ["Three.js","Unity Web"];
  function bar(value,i) {
    return `<div class="track r${i}"><div class="fill" style="width:${fmt(value/limit*100,3)}%"></div>
      <span class="sr">${labels[i]} </span><b>${fmt(value)}</b></div>`;
  }
  return `<div class="chart">
    <div class="legend"><span>${labels[0]}</span><span>${labels[1]}</span><span>Median FPS</span></div>
    ${rows.map(r=>`<div class="race">
      <div class="which"><b>${course(r.course)}</b><small>${boats(r.course)} boats, ${r.size.split("x")[1]}p</small></div>
      <div class="plot">${bar(r.baseline.fps,0)}${bar(r.candidate.fps,1)}</div>
      <div class="verdict"><b>${change(r.pairedPct)}</b><small>${tune ?
        ({faster:"Balanced faster",slower:"Balanced slower",ceiling:"At ceiling",inconclusive:"Unclear"})[r.verdict] : verdicts[r.verdict]}</small></div>
    </div>`).join("")}
    <p class="note">Both bars start at zero and use the same ${limit} FPS scale. Percentages use the paired changes.</p>
  </div>`;
}

export function headline(rows) {
  assert.equal(rows.length,4,"Need all four races");
  for (const r of rows) assert.ok(Object.hasOwn(verdicts,r.verdict),"Unexpected timing verdict");
  const count = v => rows.filter(r=>r.verdict===v).length;
  const clauses = [];
  if (count("faster")) clauses.push("Unity was faster in "+count("faster")+" of the four fixed-size tests");
  if (count("slower")) clauses.push("Three.js was faster in "+count("slower")+" of the four fixed-size tests");
  if (count("ceiling")) clauses.push(count("ceiling")===1 ? "Both reached the 60 FPS ceiling in one test" :
    "Both reached the 60 FPS ceiling in "+count("ceiling")+" tests");
  if (count("inconclusive")) clauses.push(count("inconclusive")===1 ? "One result was inconclusive" :
    count("inconclusive")+" results were inconclusive");
  return clauses.join(". ")+".";
}

function pairTable(rows) {
  return table(["Race","Pair 1","Pair 2","Pair 3","Pair 4","Median","Wins"],
    rows.map(r=>[caseName(r),...r.changes.map(change),change(r.pairedPct),r.wins+" / 4"]),
    "FPS change within each pair. A positive value favours the second player in the chart.");
}

export function activityCheck(trials,rows) {
  return rows.map(r=>{
    const pairs=r.changes.map((value,i)=>{
      const runs=trials.filter(t=>t.phase===r.phase && t.course===r.course && t.size===r.size && t.pair===i+1);
      assert.equal(runs.length,2,"Missing host record");
      assert.ok(runs.every(t=>Number.isSafeInteger(t.saturated)),"Missing activity count");
      return {value,affected:runs.some(t=>t.saturated>0)};
    });
    const subset=pairs.filter(p=>!p.affected).map(p=>p.value);
    return [caseName(r),change(r.pairedPct),subset.length+" / "+pairs.length,
      subset.length ? change(median(subset)) : "No pairs"];
  });
}

function impact(trials,rows) {
  return table(["Race","All pairs","Pairs retained","Subset change"],activityCheck(trials,rows),
    "The subset keeps both players only when neither trial recorded less than 10% idle CPU. No new pass or fail rule is applied.");
}

function pacing(rows) {
  return table(["Race","Player","FPS","p50 ms","p95 ms","p99 ms","Over 20 ms","Missed at 60 Hz"],
    rows.flatMap(r=>[r.baseline,r.candidate].map((d,i)=>[
      caseName(r),r.phase==="tune" ? i ? "Balanced" : "Full" : i ? "Unity" : "Three.js",fmt(d.fps,2),
      fmt(d.p50),fmt(d.p95),fmt(d.p99),fmt(d.over20)+"%",fmt(d.missedPct)+"%"])),
    "Medians of the four trial summaries. Missed intervals are estimates from frame gaps.");
}

function trialTable(timing) {
  const label = {time:"Fixed",auto:"Default",tune:"Preset",gpu:"GPU",stress:"4K"};
  const clock = new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Sydney",hourCycle:"h23",
    day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",second:"2-digit",timeZoneName:"short"});
  return table(["Trial","Race","Pair","Player","FPS","p95 ms","Idle CPU","Busy samples","Duration","Launch check","Within pair"],
    timing.trials.map((r,i)=>{
      const current=Date.parse(r.gateEndedAt);
      const gap=i%2===0 ? "First" : Math.round((current-Date.parse(timing.trials[i-1].gateEndedAt))/1000)+" s later";
      return [(i+1)+". "+label[r.phase],caseName(r),r.pair,
        r.engine==="three"?"Three.js":r.preset==="reference"?"Unity full":"Unity",fmt(r.fps,2),
        fmt(r.p95),fmt(r.sessionIdle*100,0)+"%",r.saturated,fmt(r.seconds,2)+" s",clock.format(current),gap];
    }),
    "The launch check records when the Mac passed the final idle check. Idle CPU is the median of samples during that trial.");
}

function imageTable(v,m) {
  const row = (label,k,d,region="full",source=v,unit="")=>{
    const a=source.three[region][k], b=source.unity[region][k];
    const comparison=k==="ssim" || k==="contrastRatio" ? delta(b-a,d) : change(pct(a,b));
    return [label,fmt(a,d)+unit,fmt(b,d)+unit,comparison];
  };
  return table(["Measure","Three.js","Unity Web","Change"],[
    row("Whole frame error","rmse",2),row("Strong edge error","edgeRmse",2),
    row("Structural similarity","ssim",4),row("Edge contrast ratio","contrastRatio",3),
    row("Centre error","rmse",2,"centre"),row("Centre edge error","edgeRmse",2,"centre"),
    row("Centre similarity","ssim",4,"centre"),row("Centre contrast ratio","contrastRatio",3,"centre"),
    row("Motion error, raw","changeError",2,"full",m),row("Picture change per frame","referenceChange",2,"full",m),
    row("Motion error for each unit of change","relativeError",3,"full",m),
    row("Centre motion error, raw","changeError",2,"centre",m),
    row("Centre motion error for each unit of change","relativeError",3,"centre",m),
  ],"Median image scores. Changes in similarity and contrast ratio are absolute differences.");
}

function presetChange(rows) {
  const values=["1280x720","2560x1440"].map(res=>{
    const cases=rows.filter(r=>r.size===res);
    assert.deepEqual(cases.map(r=>r.tick),captures);
    const m=k=>median(cases.map(r=>r[k]));
    return [size(res),fmt(m("meanAbsolute"),2),fmt(m("rmse"),2),fmt(m("ssim"),4),fmt(m("over10Pct"))+"%"];
  });
  return table(["Scene size","Mean absolute gap","RMSE","Similarity","Over 10 levels"],values,
    "Balanced compared directly with Full reflections. Medians from five matched views per size.");
}

function presetDetail(rows) {
  const stats = (player,key)=>median(rows.filter(r=>r.course==="fleet"&&r.engine===player).map(r=>r.full[key]));
  return table(["21-boat scenes","Full reflections","Balanced","Change"],[
    ["Whole frame error","rmse"],["Strong edge error","edgeRmse"],["Structural similarity","ssim"],
    ["Edge contrast ratio","contrastRatio"],
  ].map(([label,key])=>{
    const a=stats("full",key), b=stats("unity",key);
    return [label,fmt(a,4),fmt(b,4),key==="ssim"||key==="contrastRatio" ? delta(b-a,4) : change(pct(a,b))];
  }),"Only the five Full river views contribute to this comparison.");
}

function scoreNumbers(numbers) {
  const rows=[];
  for (const s of ["1280x720","2560x1440"]) {
    for(const p of ["three","unity"]) {
      const r=numbers.totals[p+"-"+s];
      assert.equal(r.frames,10);
      rows.push([size(s),p==="three"?"Three.js":"Unity Web",r.matched,r.any+" / 10",r.own+" / 10"]);
    }
  }
  return table(["Image size","Player","Exact matches","Any number","Tom Tom 7000"],rows,
    "A roster number counts once per image. The same sail can count in more than one image.");
}

function nativeTable(native) {
  if (!native.length) return "<p>There are no frame timings for the Mac app. The test Mac’s screen was locked when they were due, and the app stopped before its first frame. It had passed a separate gameplay check earlier with the screen unlocked.</p>";
  return table(["Native Mac","Size","Frames/s","p95 ms","p99 ms","Missed at 60 Hz","Trials"],
    native.flatMap(n=>n.summary.map(r=>[course(r.id),n.results[0].width+" × "+n.results[0].height,
      fmt(r.fps,2),fmt(r.p95),fmt(r.p99),fmt(r.missedPct)+"%",n.results.filter(t=>t.id===r.id).length])),
    "Windowed Metal player with VSync. Medians of the camera callback measurements.");
}

function direction(a,b,noun) {
  if (Math.abs(pct(a,b))<.05) return noun+" differed by less than 0.05%";
  return `${noun} was ${fmt(Math.abs(pct(a,b)))}% ${b<a?"lower":"higher"} in Unity`;
}

function visuals(v,m,n) {
  const a=v.three.full,b=v.unity.full, t=m.three.full,u=m.unity.full;
  const [three,unity,wideThree,wideUnity] = ["three-1280x720","unity-1280x720","three-2560x1440","unity-2560x1440"].map(k=>n.totals[k]);
  const better=[b.edgeRmse<a.edgeRmse,b.ssim>a.ssim,u.relativeError<t.relativeError,unity.matched>three.matched,wideUnity.matched>wideThree.matched].filter(Boolean).length;
  const overall=better===5 ? "Unity scored better on all five of these checks" : better===0 ? "Unity scored better on none of these five checks" :
    `These checks do not show an overall improvement in picture quality. Unity scored better on ${["none","one","two","three","four"][better]} of the five`;
  return `${overall}. ${direction(a.edgeRmse,b.edgeRmse,"Strong edge error")}. Whole-frame structural similarity was ${fmt(b.ssim,4)} in Unity and ${fmt(a.ssim,4)} in Three.js. ${direction(t.relativeError,u.relativeError,"Motion error for each unit of picture change")}. ${direction(t.changeError,u.changeError,"The raw motion error")}, but its picture also changes ${u.referenceChange<t.referenceChange ? "less" : "more"} between frames. The text reader found ${unity.matched} exact sail numbers in Unity and ${three.matched} in Three.js at 720p, and ${wideUnity.matched} and ${wideThree.matched} at 1440p.`;
}

// Say which player the interference hit. A median cannot show that.
export function interference(trials,rows,at="2560x1440",name="1440p") {
  const wide=rows.filter(r=>r.size===at), {phase}=rows[0];
  const count=engine=>trials.filter(t=>t.phase===phase && t.size===at && t.engine===engine);
  const hit=engine=>count(engine).filter(t=>t.saturated>0).length;
  const [three,unity]=[hit("three"),hit("unity")];
  const quiet=activityCheck(trials,wide);
  const lean=three>unity ? "so the full figures may flatter Unity" : three<unity ? "so the full figures may flatter Three.js" :
    "so neither player was clearly favoured";
  return `At ${name}, other work left under 10% idle CPU at some point in ${three} of the ${count("three").length} Three.js runs and ${unity} of the ${count("unity").length} Unity runs${name==="1440p" ? ", "+lean : ""}. `+
    quiet.map(([race,,kept,subset])=>`Without the affected pairs, ${race} changes by ${subset} (${kept} pairs).`).join(" ");
}

export function pixelTrade(auto) {
  const wide=auto.filter(r=>r.size==="2560x1440");
  return "At 1440p, each game reaches that rate by drawing fewer pixels than the window has. "+wide.map(r=>{
    const a=r.baseline.meanPixelShare,b=r.candidate.meanPixelShare;
    const [more,times]=b>a ? ["Unity",b/a] : ["Three.js",a/b];
    return `In ${course(r.course)}, Three.js draws ${fmt(100*a,0)}% of them and Unity ${fmt(100*b,0)}%, so ${more} draws ${fmt(times)} times as many.`;
  }).join(" ");
}

const scope="This compares this Unity version of the game with this Three.js game. It is not a general verdict on the two engines. "+
  "The two draw the scene differently. On its High setting, Three.js adds wide-range light, glow round bright glints, film grading and sharpening. "+
  "Unity Balanced draws in ordinary 8-bit colour with reflections at 42% of the scene’s width and height.";

function summaryMarkdown(info) {
  const {fixed,auto,tune,hardware,startup,visual,motion,numbers,native,stamp,version}=info;
  const a=startup.three,b=startup.unity;
  const rows = (data)=>data.map(r=>
    `| ${caseName(r)} | ${fmt(r.baseline.fps,2)} | ${fmt(r.candidate.fps,2)} | ${change(r.pairedPct)} | ${r.wins} / 4 | ${verdicts[r.verdict]} |`).join("\n");
  const contents=[
    "# Unity and Three.js on Lane Cove","",headline(fixed),"",
    "With normal settings both games run near 60 FPS. "+pixelTrade(auto),"",
    interference(info.timing.trials,fixed),"",scope,"",
    `The first timing trial began on ${stamp}. The test used an ${hardware.cpu} with ${hardware.memory/2**30} GiB, headless Chrome ${hardware.browser} and hardware WebGL 2 through Metal. The Web edition ran Unity ${version}. The Three.js baseline used ${load("package.json").dependencies.three}.`,"",
  ];
  for(const [heading,data] of [["Fixed drawing size",fixed],["Player defaults",auto]]) {
    contents.push("## "+heading,"","| Race | Three.js FPS | Unity FPS | Paired change | Unity wins | Result |",
      "| --- | ---: | ---: | ---: | ---: | --- |",rows(data),"");
    if (data===auto) contents.push("The default tests allow the internal resolution to change. Median mean pixel shares follow in Three.js and Unity order.","",
      ...data.map(r=>`* ${caseName(r)} drew ${fmt(r.baseline.meanPixelShare*100)}% and ${fmt(r.candidate.meanPixelShare*100)}% of the window pixels.`),"");
  }
  contents.push(interference(info.timing.trials,auto),"");
  contents.push("### Change within each pair","","| Test | Pair 1 | Pair 2 | Pair 3 | Pair 4 |","| --- | ---: | ---: | ---: | ---: |",
    ...[["fixed",fixed],["defaults",auto],["4K",info.stress ? group(info.stress,"stress") : []]].flatMap(([label,data])=>
      data.map(r=>`| ${caseName(r)}, ${label} | ${r.changes.map(change).join(" | ")} |`)),"");
  if (info.stress) {
    contents.push("## Additional 4K rendering test","",
      "This separate workload forces both games to draw 3840 × 2160 pixels in headless Chrome. The four primary comparisons above keep their original decision rule and results.","",
      interference(info.stress.trials,group(info.stress,"stress"),"3840x2160","4K"),"",
      "| Race | Three.js FPS | Unity FPS | Paired change | Unity wins | Result |",
      "| --- | ---: | ---: | ---: | ---: | --- |",rows(group(info.stress,"stress")),"");
  }
  contents.push("## Other work on the Mac","",
    evidence(info.timing)+(info.stress ? " The 4K runs are counted separately, above." : ""),"",
    "Dropping every pair where either run had such a sample leaves these fixed-size results.","",
    ...activityCheck(info.timing.trials,fixed).map(([race,all,kept,subset])=>
      `* ${race} changed by ${all} over all pairs. ${kept} pairs remained, with a change of ${subset}.`),"");
  contents.push("## GPU time","",
    "These separate 720p runs read the browser’s GPU timer. They are noisy on this hardware and do not enter the comparison.","",
    ...info.gpu.map(r=>`* ${caseName(r)} took a mean of ${fmt(r.baseline.gpuMean,2)} ms in Three.js and ${fmt(r.candidate.gpuMean,2)} ms in Unity.`),"");
  contents.push("## Cost and tuning","",
    `Over 16 fixed-size starts each, the median time to an interactive dock was ${seconds(a.readyMs.median)} for Three.js and ${seconds(b.readyMs.median)} for Unity. Median encoded response bodies totalled ${mb(a.bytes.median)} and ${mb(b.bytes.median)} respectively over localhost.`,"",
    `In Full river at 1440p, the Unity full-reflection preset delivered ${fmt(tune.baseline.fps,2)} FPS and Balanced delivered ${fmt(tune.candidate.fps,2)} FPS. The paired change was ${change(tune.pairedPct)}. Balanced won ${tune.wins} of four pairs.`,"",
    "## Image checks","",visuals(visual.summary,motion.summary,numbers),"",
    "| Median | Three.js | Unity Web |","| --- | ---: | ---: |",
    ...[["Luma RMSE","rmse"],["Strong edge RMSE","edgeRmse"],["Block SSIM","ssim"],["Contrast ratio","contrastRatio"]].map(([label,k])=>
      `| ${label} | ${fmt(visual.summary.three.full[k],4)} | ${fmt(visual.summary.unity.full[k],4)} |`),
    ...[["Motion RMSE, raw","changeError"],["Picture change per frame","referenceChange"],["Motion RMSE for each unit of change","relativeError"]].map(([label,k])=>
      `| ${label} | ${fmt(motion.summary.three.full[k],4)} | ${fmt(motion.summary.unity.full[k],4)} |`),"",
    "These scores compare each renderer with its own 2× linear-resolution reference. They describe sampling consistency. No human preference score was collected.","");
  if (native.length) contents.push("## Native Mac","",
    ...native.flatMap(n=>n.summary.map(r=>`* ${course(r.id)} at ${n.results[0].height}p delivered ${fmt(r.fps,2)} camera callbacks per second and a p95 interval of ${fmt(r.p95)} ms.`)),"",
    "The windowed Mac build uses Metal, VSync, a separate HUD and JavaScriptCore. Its camera timings are diagnostic and do not enter the Web speed comparison.","");
  if (!native.length) contents.push("## Native Mac","",
    "There are no frame timings for the Mac app. The test Mac was locked when they were due, and the app stopped before its first frame.","");
  contents.push("## iPad","","There is no iPad result yet. [River Check](RiverCheck/README.md) is the separate app for that test.","");
  contents.push("See [the build and measurement guide](README.md) for the workload, decision rule, limits and reproduction steps.","");
  return contents.join("\n");
}


function inspectVisuals({visual,motion,numbers,clips,timing},root,prefix) {
  for (const [key,rows] of [[visual,25],[motion,238]]) {
    assert.deepEqual(key.hashes,timing.builds,"Different images and timing builds");
    assert.equal(key.rows.length,rows);
    assert.deepEqual(key.regions,{full:[0,0,1280,720],centre:[448,112,896,608]});
  }
  assert.deepEqual(clips.pairOrder,["three","unity"]);
  assert.deepEqual(clips.sources,schedule(prefix,"motion").map(task=>task.result));
  const clip=clips.files[prefix+"-both.mp4"];
  assert.deepEqual([clip.width,clip.height,+clip.nb_read_frames,+clip.duration],[2560,720,120,4]);
  const images = [];
  for(const mode of ["stills","motion","motion2x"]) {
    for(const task of schedule(prefix,mode)) {
      const path=resolve(root,task.result);
      const {meta,frames}=load(resolve(path,"run.json"));
      assert.equal(meta.buildHash,timing.builds[task.engine]);
      assert.equal(meta.replayHash,timing.tracks[task.id]);
      assert.equal(meta.browser,timing.hardware.browser);
      assert.equal(meta.gpu,timing.hardware.gpu);
      assert.deepEqual(frames.map(frame=>frame.tick),task.shots);
      const player=task.preset==="reference"?"full":task.engine;
      if(mode==="stills") {
        const readings=numbers.rows.filter(r=>r.course===task.id && r.size===task.size && r.player===player);
        assert.deepEqual(readings.map(r=>r.tick),captures);
        if(task.size==="1280x720") {
          const scores=visual.rows.filter(r=>r.engine===player && r.course===task.id);
          assert.deepEqual(scores.map(r=>r.tick),captures);
          for(const tick of captures) {
            let entry=images.find(i=>i.tick===tick && i.id===task.id);
            if(!entry) {
              entry={id:task.id,course:course(task.id),boats:boats(task.id),tick,stats:{}};
              images.push(entry);
            }
            const current=scores.find(r=>r.tick===tick);
            entry.stats[player]={edge:fmt(current.full.edgeRmse,2),centre:fmt(current.centre.edgeRmse,2),
              similarity:fmt(current.full.ssim,4),hits:readings.find(r=>r.tick===tick).hits.length};
            entry[player]=uri(resolve(path,tick+".png"),"image/png");
          }
        }
      }
    }
  }
  assert.equal(images.length,10);
  for(const i of images) assert.ok(i.three && i.unity && (i.id==="sprint" || i.full));
  return images;
}

function pairedImages(visual) {
  const views=visual.rows.filter(r=>r.engine==="unity").map(u=>{
    const t=visual.rows.find(r=>r.engine==="three"&&r.course===u.course&&r.tick===u.tick);
    assert.ok(t,"Missing matched Three.js frame");
    return {u,t};
  });
  const count=(region,k)=>views.filter(({u,t})=>u[region][k]<t[region][k]).length;
  return `Across the ten views, Unity had lower whole-frame edge error in ${count("full","edgeRmse")} and lower centre edge error in ${count("centre","edgeRmse")}. Three.js had higher whole-frame structural similarity in ${count("full","ssim")}.`;
}

export function dataTables({fixed,auto,tune,gpu,timing,visual,motion,numbers,native}) {
  const {startup}=timing;
  const launch=table(["Web player","Dock time","Min–max","Encoded","Decoded","Starts"],
    ["three","unity"].map(key=>{
      const {readyMs:r,bytes:b,decodedBytes,runs}=startup[key];
      return [key==="three"?"Three.js":"Unity",seconds(r.median),seconds(r.min)+" – "+seconds(r.max),mb(b.median),mb(decodedBytes.median),runs];
    }),"Median start time and total encoded response bodies in the fixed-size trials.");
  const pixels=table(["Race","Three.js","Unity Web","FPS change","Unity wins"],auto.map(r=>[
    caseName(r),fmt(100*r.baseline.meanPixelShare)+"%",fmt(100*r.candidate.meanPixelShare)+"%",
    change(r.pairedPct),r.wins+" / 4",
  ]),"Median of each trial’s average share of the window pixels used for the scene.");
  const queries=table(["Race","Player","Mean ms","p50 ms","p95 ms"],gpu.flatMap(r=>
    [r.baseline,r.candidate].map((d,i)=>[caseName(r),i?"Unity":"Three.js",fmt(d.gpuMean,2),fmt(d.gpu50,2),fmt(d.gpu95,2)])),
    "GPU timer queries in dedicated 15-second 720p runs. Medians of four trials per player.");
  return {
    fixedBars:bars(fixed),autoBars:bars(auto),tuneBars:bars([tune],true),launch,pixels,queries,
    fixedActivity:impact(timing.trials,fixed),autoActivity:impact(timing.trials,auto),
    tuneActivity:impact(timing.trials,[tune]),
    fixedPairs:pairTable(fixed),autoPairs:pairTable(auto),tunePairs:pairTable([tune]),
    fixedPace:pacing(fixed),autoPace:pacing(auto),tunePace:pacing([tune]),
    scores:imageTable(visual.summary,motion.summary),presetScores:presetDetail(visual.rows),
    sameSize:presetChange(visual.presets),
    sailNumbers:scoreNumbers(numbers),mac:nativeTable(native),allTrials:trialTable(timing),
  };
}

export function spacing(trials) {
  assert.ok(trials.length>0 && trials.length%2===0,"Incomplete pair");
  const gaps=[];
  for (let i=0;i<trials.length;i+=2) {
    const a=trials[i], b=trials[i+1];
    for (const k of ["phase","pair","course","size"]) assert.equal(a[k],b[k],"Mismatched pair");
    assert.notEqual(a.slot,b.slot,"Duplicate comparison player");
    const d=(Date.parse(b.gateEndedAt)-Date.parse(a.gateEndedAt))/1000;
    assert.ok(Number.isFinite(d) && d>0,"Invalid launch times");
    gaps.push(d);
  }
  return {median:median(gaps),max:Math.max(...gaps)};
}

function evidence(timing) {
  const idle=timing.trials.map(r=>r.sessionIdle*100);
  const warm=timing.trials.map(r=>r.preflightIdle*100);
  const gpu=timing.trials.map(r=>r.preflightGpuPct);
  const crowded=timing.trials.filter(r=>r.saturated>0);
  const gap=spacing(timing.trials);
  const delay=`The two launch checks in a pair were ${fmt(gap.median,0)} seconds apart at the median and ${fmt(gap.max,0)} seconds apart at most.`;
  const busy=`${crowded.length} of the ${idle.length} trials had at least one CPU sample under 10% idle.`;
  const appleGpu=gpu.every(Number.isFinite)?` The highest preflight GPU reading was ${fmt(Math.max(...gpu),0)}%.`:"";
  return `The lowest preflight idle share was ${fmt(Math.min(...warm))}%.${appleGpu} During the runs, the median idle share per trial ranged from ${fmt(Math.min(...idle))}% to ${fmt(Math.max(...idle))}%. ${busy} ${delay}`;
}

function stressReport(stress) {
  if (!stress) return "";
  const rows=group(stress,"stress");
  assert.equal(rows.length,2);
  return `<h3>A separate 4K rendering test</h3>
    <p>A 60 Hz ceiling can conceal differences in throughput. Here both players draw a full 3840 × 2160 buffer in headless Chrome, with the same helms and timing rules. This is an additional high-load test. It has no effect on the four primary results or the default settings.</p>
    ${bars(rows)}
    <details><summary>4K pacing and paired changes</summary>${pacing(rows)}${pairTable(rows)}
      <p>${html(evidence(stress))}</p>${impact(stress.trials,rows)}${trialTable(stress)}</details>`;
}

function playerVersion(prefix,root) {
  const task=schedule(prefix,"time").find(t=>t.engine==="unity");
  const version=load(resolve(root,task.result,"run.json")).meta.config.version;
  assert.match(version,/^\d+\.\d+\.\d+[a-z]\d+$/);
  return version;
}

export async function generate(root,prefix) {
  assert.match(prefix || "",/^[a-z0-9_]+$/i);
  const path=name=>resolve(root,prefix+"-"+name);
  const json=name=>load(path(name+".json"));
  const timing=json("timing");
  assert.equal(timing.prefix,prefix);
  assert.equal(timing.exploratory,false);
  assert.equal(timing.trials.length,88);
  // Recompute every Web summary, including the preset and GPU test series.
  const checked=await compare(prefix,["time","auto","tune","gpu"],root);
  assert.deepEqual(JSON.parse(JSON.stringify(checked)),timing,"Timing summary differs from the original runs");
  const fixed=group(timing,"time"), auto=group(timing,"auto"), [tune]=group(timing,"tune"), gpu=group(timing,"gpu");
  assert.deepEqual([fixed.length,auto.length,gpu.length],[4,4,2]);
  const {hardware,startup}=timing;
  let stress;
  if (existsSync(path("stress.json"))) {
    stress=json("stress");
    assert.equal(stress.trials.length,16);
    const checked=await compare(prefix,["stress"],root);
    assert.deepEqual(stress,JSON.parse(JSON.stringify(checked)),"4K data do not match raw trials");
    for (const field of ["builds","hardware","tracks"])
      assert.deepEqual(stress[field],timing[field],"4K conditions differ in "+field);
  }
  const native=[];
  for (const res of [...new Set(scenarios.map(([,s])=>s))]) {
    const name="mac-"+res;
    if(!existsSync(path(name+".json"))) continue;
    const suite=json(name);
    assert.equal(suite.results.length,8);
    assert.equal(suite.summary.length,2);
    for(const r of suite.results) {
      assert.equal(r.width+"x"+r.height,res);
      assert.equal(r.digest,timing.tracks[r.id]);
      assert.equal(r.profile,true);
      assert.equal(r.build,suite.results[0].build);
      if(native.length) assert.equal(r.build,native[0].results[0].build);
      const {name:trial,...measured}=r;
      assert.ok(scheduleName(prefix,trial,res),"Unexpected Mac trial");
      assert.deepEqual(measured,load(resolve(root,trial,"run.json")));
    }
    for (const id of ["sprint","fleet"]) {
      const rows=suite.results.filter(r=>r.id===id);
      assert.equal(rows.length,4);
      const row=suite.summary.find(r=>r.id===id);
      for(const key of ["fps","p50","p95","p99","missedPct"])
        assert.equal(row[key],median(rows.map(r=>r.stats[key])));
    }
    native.push(suite);
  }
  const stamp=time(timing.trials[0].date);
  const visual=json("visual"), motion=json("motion"), numbers=json("numbers"), clips=json("clips");
  const data={hardware,startup,timing,visual,motion,numbers,clips,fixed,auto,tune,gpu,native,stamp,stress};
  const images=inspectVisuals(data,root,prefix);
  const version=playerVersion(prefix,root);
  const fonts=(pkg,file)=>uri(resolve("node_modules",pkg,"files",file+".woff2"),"font/woff2");
  const template=read(fileURLToPath(new URL("./report.html",import.meta.url)));
  const settings={
    ...dataTables(data),
    stressTest:stressReport(stress),
    titleFont:fonts("@fontsource/lilita-one","lilita-one-latin-400-normal"),
    copyFont:fonts("@fontsource-variable/nunito","nunito-latin-wght-normal"),
    copyright:html(read("public/lilita-one-license.txt")+"\n\n"+read("public/nunito-license.txt")),
    frames:JSON.stringify(images).replaceAll("<","\\u003c"),
    film:uri(path("both.mp4"),"video/mp4"),
    verdict:html(headline(fixed)),
    defaults:html(headline(auto).replaceAll("fixed-size","default-settings")),
    trade:html(pixelTrade(auto)),scope:html(scope),
    disturbed:html(interference(timing.trials,fixed)),disturbedDefaults:html(interference(timing.trials,auto)),
    visualSummary:html(visuals(visual.summary,motion.summary,numbers)),
    scenes:html(pairedImages(visual)),
    system:html(`${hardware.cpu}, ${hardware.memory/2**30} GiB, Chrome ${hardware.browser}. GPU reported as ${hardware.gpu}.`),
    dates:html(stamp),version:html(version),ocrVersion:html(numbers.version),
    cost:html(`Unity transferred ${fmt(startup.unity.bytes.median/startup.three.bytes.median)} times as many encoded bytes. Its median dock time was ${seconds(startup.unity.readyMs.median)}, compared with ${seconds(startup.three.readyMs.median)} in Three.js.`),
    breakdown:html(`The compressed Unity data file accounted for ${mb(startup.unity.sceneBytes.median)} of the transfer. The WebAssembly code added ${mb(startup.unity.wasmBytes.median)}. The totals use decimal megabytes and exclude HTTP headers.`),
    load:html(evidence(timing)),
    digests:html(JSON.stringify({web:timing.builds,tracks:timing.tracks,mac:native[0]?.results[0].build},null,2)),
  };
  const unused=new Set(Object.keys(settings));
  const report=template.replace(/\{\{([a-zA-Z]+)\}\}/g,(_,key)=>{
    assert.ok(typeof settings[key]==="string","Unknown template key "+key);
    unused.delete(key);
    return settings[key];
  });
  assert.equal(unused.size,0,"Unused sections "+[...unused].join(", "));
  writeFileSync(path("comparison.html"),report);
  writeFileSync(path("results.md"),summaryMarkdown({...data,version}));
  console.log(path("comparison.html"),images.length,"matched scenes,",timing.trials.length,"Web timings and",
    native.length*8,"native trials.");
}

function scheduleName(prefix,name,size) {
  const [,run,drawn]=/^(.+)_mac[1-4]-(?:sprint|fleet)-(\d+x\d+)$/.exec(name) ?? [];
  return run===prefix && drawn===String(size);
}

if(process.argv[1]===fileURLToPath(import.meta.url)) {
  await generate(resolve(process.env.RESULTS_DIR || ".artifacts/unity-port/results"),process.argv[2]);
}
