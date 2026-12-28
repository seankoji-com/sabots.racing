// Timing is the gap between browser animation frames that actually drew a new game frame.
// One 50 ms gap matters more than three instantaneous FPS estimates for its neighbours.
export function frameStats(intervals) {
  if (!intervals.length || intervals.some(ms => !Number.isFinite(ms) || ms <= 0))
    throw new Error("Expected positive, finite frame times");
  const ordered = [...intervals].sort((a, b) => a - b);
  const total = ordered.reduce((sum, x) => sum + x, 0);
  const round = n => +n.toFixed(3);
  const percentile = q => round(ordered[Math.ceil(q * ordered.length) - 1]);
  const slow = limit => round(100 * ordered.filter(x => x > limit).length / ordered.length);
  const missed = ordered.reduce((sum, ms) => sum + Math.max(0, Math.round(ms * .06) - 1), 0);
  return {
    frames: ordered.length, seconds: round(total / 1000), fps: round(1000 * ordered.length / total),
    meanMs: round(total / ordered.length), p50: percentile(.50), p95: percentile(.95), p99: percentile(.99),
    over20: slow(20), over33: slow(1000 / 30 + .1), longest: round(ordered.at(-1)),
    missed60Hz: missed, missedPct: round(100*missed/(ordered.length+missed)),
  };
}

export function checkRun(meta, frames) {
  if (!meta.gpu || /swiftshader|llvmpipe|software|unknown/i.test(meta.gpu)) throw new Error("Hardware WebGL required: " + meta.gpu);
  if (meta.action === "auto") {
    if (meta.dpr !== 1 || frames.some(f => !(f.scale > 0 && f.scale <= 1)))
      throw new Error("Invalid adaptive render scale");
  } else if (meta.width !== meta.requested[0] || meta.height !== meta.requested[1] || meta.ratio !== 1 ||
             frames.some(f => f.scale !== undefined && f.scale !== 1))
    throw new Error("Drawing resolution changed during fixed-size trial");
  if (!frames.length || frames.some(f => !Number.isSafeInteger(f.tick) || !Number.isSafeInteger(f.frame)) ||
      frames.at(-1).tick < meta.endTick || frames[0].tick < meta.startTick ||
      frames[0].tick > meta.startTick+15 || frames.at(-1).tick > meta.endTick+15)
    throw new Error("Incomplete race window");
  if (frames.some((f, i) => f.boats !== meta.expected || !Number.isFinite(f.x + f.z + f.heading) ||
      (i && (f.tick < frames[i - 1].tick || f.frame !== frames[i - 1].frame + 1))))
    throw new Error("Incomplete fleet, invalid pose or missed game frames");
  if (frames.length < 2 || frames.at(-1).tick <= frames[0].tick) throw new Error("Race did not advance");
  if (meta.engine === "unity" && frames.some(f => f.renderTick !== f.tick || f.renderCount !== meta.expected))
    throw new Error("The Unity camera rendered stale or missing boats");
  const stats = frameStats(frames.slice(1).map((f, i) => f.time - frames[i].time));
  if (meta.action === "auto") {
    const scales = frames.map(f => f.scale);
    stats.minScale = Math.min(...scales);
    stats.medianScale = median(scales);
    stats.maxScale = Math.max(...scales);
    stats.meanPixelShare = scales.reduce((s, x) => s+x*x,0)/scales.length;
  }
  if (Math.abs(stats.seconds - (frames.at(-1).tick - frames[0].tick) / 60) > .25)
    throw new Error("Simulation time differs from the browser clock");
  return stats;
}

export function median(values) {
  if (!values.length || !values.every(Number.isFinite)) throw new Error("Empty or non-numeric series");
  const a = [...values].sort((x, y) => x - y);
  return (a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)]) / 2;
}
