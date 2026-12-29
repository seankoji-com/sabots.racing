#!/usr/bin/env node
// Check the actual offline file, including mobile controls and embedded video.
import { strict as assert } from "node:assert";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

const label = process.argv[2];
assert.match(label || "",/^[a-zA-Z0-9_]+$/);
const dir = resolve(".artifacts/unity-port");
const root = resolve(process.env.RESULTS_DIR || resolve(dir,"results"));
const target = pathToFileURL(resolve(root,label+"-comparison.html")).href;
const output = resolve(dir,"report-test");
mkdirSync(output,{recursive:true});
const browser=await chromium.launch({channel:"chrome",headless:true,
  args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
const errors=[],external=[],tested=[];
try {
  for(const width of [1440,1024,768,390,320]) {
    const height=width>=768?1000:844;
    const phone=width<768;
    const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,hasTouch:phone,isMobile:phone});
    page.setDefaultTimeout(14000);
    page.on("pageerror",err=>errors.push(err.message.slice(0,200)));
    page.on("console",msg=>{if(msg.type()==="error")errors.push(msg.text().slice(0,200))});
    await page.route(/^https?:\/\//,route=>{external.push(route.request().url().slice(0,100));return route.abort()});
    await page.context().setOffline(true);
    await page.goto(target,{waitUntil:"domcontentloaded",timeout:60000});
    await page.evaluate(async()=>{
      await document.fonts.ready;
      await Promise.all(Array.from(document.images,img=>img.decode()));
    });
    const at=selector=>page.locator(selector);
    const click=selector=>phone ? at(selector).tap() : at(selector).click();
    const read=selector=>at(selector).textContent();
    const screen=async name=>page.screenshot({path:resolve(output,width+"-"+name+".png")});
    const fit=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true,"Overflow at "+width);
    await fit();
    assert.equal(await page.evaluate(()=>document.fonts.check("20px Lilita")&&document.fonts.check("16px Nunito")),true);
    assert.equal(await at("#scene option").count(),10);
    assert.equal(await at("#leftLabel").innerText(),"A");
    assert.equal(await at("#rightLabel").innerText(),"B");
    assert.equal(await at("#presetChoice").isVisible(),false);
    assert.equal(await at(".race").count(),existsSync(resolve(root,label+"-stress.json")) ? 11 : 9);
    assert.equal(await at("#method details").first().locator("tbody tr").count(),88);
    assert.doesNotMatch(await read("main"),/\b(?:undefined|NaN|Infinity|null)\b|\{\{[a-zA-Z]+\}\}/);
    if ([1440,390,320].includes(width)) await screen("viewer");
    await click("#onlyA");
    assert.equal(await at("#split").inputValue(),"100");
    assert.equal(await at("#rightLabel").isVisible(),false);
    await click("#onlyB");
    assert.equal(await at("#split").inputValue(),"0");
    assert.equal(await at("#leftLabel").isVisible(),false);
    await click("#both");
    assert.equal(await at("#split").inputValue(),"50");
    await click("#toggle");
    for (const id of ["#leftLabel","#rightLabel"]) assert.match(await read(id),/Three\.js|Unity Balanced/);
    assert.match(await read("#identity"),/Three\.js/);
    assert.match(await read("#identity"),/Unity Balanced/);
    assert.equal(await at("#viewScores span").count(),2);
    assert.match(await read("#viewScores"),/Edge error \d/);
    const plate=await at("#plate").boundingBox();
    const x=plate.x+plate.width*.65,y=plate.y+plate.height*.5;
    if(phone) await page.touchscreen.tap(x,y);
    else {
      await page.mouse.move(plate.x+plate.width*.5,y);
      await page.mouse.down();
      await page.mouse.move(x,y,{steps:5});
      await page.mouse.up();
    }
    const p=Number(await at("#split").inputValue());
    assert.ok(p>60 && p<70,"Slider at "+p);
    await at("#split").press("ArrowLeft");
    assert.ok(Number(await at("#split").inputValue())<p);
    const before=await read("#sceneName");
    await click("#next");
    assert.notEqual(before,await read("#sceneName"));
    assert.equal(await read("#leftLabel"),"A");
    assert.equal(await at("#viewScores").isVisible(),false);
    await click("#prev");
    assert.equal(before,await read("#sceneName"));
    await click("#jumpFleet");
    assert.ok(await at("#presetChoice").isVisible());
    await click("#preset");
    await click("#toggle");
    assert.match(await read("#identity"),/Full reflections/);
    assert.match(await read("#identity"),/Balanced/);
    await fit();
    await at("#scene").selectOption("0");
    assert.equal(await at("#preset").isChecked(),false);
    await click("#prev");
    assert.equal(await at("#scene").inputValue(),"9");
    if(width===1440) {
      // A failed decode should fail this task even when the first scene loaded.
      const count=await page.evaluate(async()=>{
        const shots=JSON.parse(document.querySelector("#captures").textContent);
        let count=0;
        for (const f of shots) {
          for(const id of ["three","unity","full"]) if(f[id]) {
            const photo=new Image();
            photo.src=f[id]; await photo.decode();
            if (photo.naturalWidth!==1280 || photo.naturalHeight!==720) throw Error("Invalid scene size");
            count++;
          }
        }
        return count;
      });
      assert.equal(count,25);
    }
    await click('nav a[href="#speed"]');
    await page.waitForFunction(()=>Math.abs(document.querySelector("#speed").getBoundingClientRect().top-18)<5);
    if(width===1440 || width===390) await screen("timings");
    await page.evaluate(()=>document.querySelectorAll("details").forEach(item=>item.open=true));
    await fit();
    await click('nav a[href="#motion"]');
    await page.waitForFunction(()=>document.querySelector("#film").readyState>=1);
    const specs=await at("#film").evaluate(v=>[v.duration,v.videoWidth,v.videoHeight,v.muted]);
    assert.deepEqual(specs,[4,2560,720,true]);
    await click("#forward");
    await page.waitForFunction(()=>document.querySelector("#film").readyState>=2 && !document.querySelector("#film").seeking);
    assert.equal(await read("#tick"),"Frame 2 of 120");
    await click("#rewind");
    await page.waitForFunction(()=>!document.querySelector("#film").seeking);
    assert.equal(await read("#tick"),"Frame 1 of 120");
    await at("#steps").press("End");
    await page.waitForFunction(()=>!document.querySelector("#film").seeking);
    assert.equal(await read("#tick"),"Frame 120 of 120");
    await at("#steps").press("Home");
    await at("#film").evaluate(async v=>{await v.play()});
    await page.waitForFunction(()=>document.querySelector("#film").currentTime>.3);
    await at("#film").evaluate(v=>v.pause());
    if (width===1440 || width===390) await screen("motion");
    await page.close();
    assert.deepEqual(errors,[]);
    assert.deepEqual(external,[]);
    tested.push({width,height,phone});
    console.log("Verified",width,height,"offline, image controls, chart, tables and 120-frame replay");
  }
  writeFileSync(resolve(output,"passed.json"),JSON.stringify({tested,browser:browser.version(),external,errors},null,2)+"\n");
} finally { await browser.close(); }
