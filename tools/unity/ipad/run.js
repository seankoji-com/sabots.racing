// A single fresh, non-persistent WebKit view runs exactly one stage.
// Report the full frame array only once, after the timing window closes.
(() => {
  "use strict";
  const params=new URLSearchParams(location.search);
  const race=window.riverRace;
  const stage=race.steps[Number(params.get("stage"))-1];
  const bridge=window.webkit?.messageHandlers?.riverCheck;
  const frames=[],notes=[];
  let done=false, previous=-1;
  function finish(payload) {
    if(done)return;
    done=true;
    if(bridge) bridge.postMessage(JSON.stringify(payload));
    else window.riverResult=payload; // Local Mac browser verification.
  }
  function fail(reason) {
    finish({error:String(reason).slice(0,350)});
  }
  const note=text=>{ if(notes.length<20) notes.push(String(text).slice(0,200)); };
  // Browsers report this one as an error when layout settles a frame late. It is harmless.
  window.addEventListener("error",e=>/^ResizeObserver loop/.test(e.message)?note(e.message):fail(e.message||"Player error"));
  // For example, a page may not start sound without a touch. If the game has
  // really stopped, the clock check below ends the trial.
  window.addEventListener("unhandledrejection",e=>note(e.reason));
  // Outside the timed window. A failure here costs a note and nothing else.
  async function rulesCost() {
    try {
      const render=(0,eval)(await (await fetch("/helm.js")).text()), aspect=innerWidth/innerHeight;
      render(0,aspect,0,1,0,0);
      for(let i=0;i<300;i++) render(1/60,aspect,0,0,0,0);
      const begun=performance.now();
      for(let i=0;i<300;i++) render(1/60,aspect,0,0,0,0);
      return (performance.now()-begun)/300;
    } catch(e) { note(e.message); return null; }
  }
  if (!stage || stage.engine!=="three" || params.get("quality")!==stage.quality ||
      params.has("riverFixed")===stage.adaptive) return fail("Wrong Three.js test settings");
  const start=performance.now();
  function ready(){
    if (done)return;
    try {
      const g=window.__tomtom;
      if (performance.now()-start>45000) return fail("Three.js did not reach the dock");
      if (!g?.environment().ready || !g.frames() || document.getElementById("dock")?.inert)
        return requestAnimationFrame(ready);
      if(g.quality!==stage.quality) return fail("Unexpected Web quality");
      const canvas=document.getElementById("scene"), gl=canvas.getContext("webgl2");
      if(!gl || gl.isContextLost()) return fail("WebGL 2 unavailable");
      canvas.addEventListener("webglcontextlost",()=>fail("WebGL context lost"));
      const debug=gl.getExtension("WEBGL_debug_renderer_info");
      const gpu=debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER);
      const width=innerWidth,height=innerHeight;
      const system={width,height,dpr:devicePixelRatio,gpu,quality:g.quality,digest:race.digest,
        engine:stage.engine,stage:stage.number,clock:"requestAnimationFrame",frames};
      g.replay(race.events,race.options);
      function sample(now){
        if (done)return;
        const s=g.state(), number=g.frames();
        if(innerHeight!==height || innerWidth!==width) return fail("Web view resized");
        if(performance.now()-start>stage.end*1000/60+70000) return fail("Web clock stalled");
        if(s.tick>=stage.first && number!==previous){
          if(previous===-1 && !g.liveries().rivals.every(boat=>boat.ready))
            return fail("Missing rival textures");
          if(previous!==-1 && number!==previous+1) return fail("Skipped game callback");
          previous=number;
          const [w,h,msaa]=window.__riverSize();
          if(!stage.adaptive && (w!==width || h!==height))return fail("Web buffer "+w+" × "+h+
            " expected "+width+" × "+height);
          if(!stage.adaptive && msaa!==(stage.quality==="high"?4:0))
            return fail("Wrong Web sample count "+msaa);
          if(s.rivals.length!==3) return fail("Missing competitor");
          const row=[now,s.tick,number,w,h,msaa,s.boat.x,s.boat.z,s.boat.heading];
          for (const b of s.rivals)row.push(b.x,b.z,b.heading);
          frames.push(row);
          if(s.tick>=stage.end) {
            system.canvas=[canvas.width,canvas.height];
            system.lastTick=s.tick;
            system.shore=g.environment().ready;
            system.secure=window.isSecureContext;
            system.notes=notes;
            rulesCost().then(stepMs=>{ system.rules={stepMs}; finish(system); });
            return;
          }
        }
        requestAnimationFrame(sample);
      }
      requestAnimationFrame(sample);
    } catch(e){fail(e.message)}
  }
  requestAnimationFrame(ready);
})();
