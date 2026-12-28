// Installed only in the separate GPU experiments. Wrap a full game callback,
// including the reflection and post processes. Don't time the sampling callback.
// Read a query several frames later, after the browser has submitted the work.
export function installTimer({first, last}) {
  const raf = window.requestAnimationFrame.bind(window);
  const pending = [], results = [];
  let gl, timer, complete = false, invalid = 0;
  function collect() {
    if (!timer || !pending.length) return;
    if (gl.getParameter(timer.GPU_DISJOINT_EXT)) {
      invalid += pending.length;
      for (const q of pending.splice(0)) gl.deleteQuery(q.id);
      return;
    }
    while (pending.length && gl.getQueryParameter(pending[0].id, gl.QUERY_RESULT_AVAILABLE)) {
      const { id, frame, tick } = pending.shift();
      const ms = gl.getQueryParameter(id, gl.QUERY_RESULT) / 1e6;
      gl.deleteQuery(id);
      if (ms > 0 && Number.isFinite(ms)) results.push({ frame, tick, ms });
      else invalid++;
    }
  }
  window.__readTimer = () => {
    complete = true;
    collect();
    return { pending:pending.length, results, invalid, supported:!!timer };
  };
  window.requestAnimationFrame = fn => raf(time => {
    const game = window.__tomtom;
    if (!window.__measureGpu || !game || complete) return fn(time);
    const tick = game.state().tick;
    if (tick < first-15 || tick > last) return fn(time);
    if (!gl) {
      gl = document.querySelector("#scene").getContext("webgl2");
      timer = gl?.getExtension("EXT_disjoint_timer_query_webgl2");
      if (timer) gl.getParameter(timer.GPU_DISJOINT_EXT);
    }
    if (!timer) return fn(time);
    if (pending.length >= 8) collect();
    const id = gl.createQuery(), before = game.frames();
    gl.beginQuery(timer.TIME_ELAPSED_EXT, id);
    try { fn(time); }
    finally {
      gl.endQuery(timer.TIME_ELAPSED_EXT);
      const frame = game.frames(), tick = game.state().tick;
      if (frame > before && tick >= first && tick <= last) pending.push({id, frame, tick});
      else gl.deleteQuery(id);
    }
  });
}
