// A one-minute load average can lag a burst of compilation. Record both the
// scheduler queue and the fraction of CPU time that was idle in each window.
import { cpus, loadavg } from "node:os";
import { execFileSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

export function sample() {
  const cores = cpus();
  let idle = 0, total = 0;
  for (const {times} of cores) {
    idle += times.idle;
    for (const t of Object.values(times)) total += t;
  }
  return {time:Date.now(),idle,total,cores:cores.length,load:loadavg()[0]};
}

export function utilisation(start,end) {
  const idle = (end.idle-start.idle)/(end.total-start.total);
  if (start.cores !== end.cores || !(end.time > start.time && idle >= 0 && idle <= 1))
    throw Error("Invalid host activity sample");
  return {time:end.time, duration:end.time-start.time, cores:end.cores, idle, load:end.load};
}

export function quiet(samples) {
  return samples.length >= 2 && samples.slice(-2).every(s=>s.duration>=2500 && s.idle >= .70 && s.load <= s.cores &&
    (s.gpuPct == null || (s.gpuPct >= 0 && s.gpuPct <= 20)));
}

// A sleeping CPU does not guarantee a free GPU. Sample before Chrome opens,
// never launch another process while measuring a frame. Only keep the percentage.
export function gpuUsage() {
  if (process.platform !== "darwin") return null;
  let stats;
  try {
    stats=execFileSync("/usr/sbin/ioreg",["-r","-c","AGXAccelerator","-l"],
      {encoding:"utf8",timeout:4000,stdio:["ignore","pipe","pipe"]});
  } catch (err) {
    // The process error may include a complete device report. Keep only the status.
    const code=err.code ?? "failed";
    throw Object.assign(new Error("Apple GPU reading "+code),{code});
  }
  const match = stats.match(/"Device Utilization %"=(\d+)/);
  if (!match && process.arch === "arm64") throw Error("No Apple GPU utilisation reading");
  return match ? Number(match[1]) : null;
}

export async function interval(ms=3000) {
  const start = sample();
  await delay(ms);
  return {...utilisation(start,sample()),gpuPct:gpuUsage()};
}

export async function settle(measure=interval) {
  const windows = [];
  let consecutiveTimeouts=0;
  for (let i=0;i<400;i++) {
    try {
      windows.push(await measure());
      consecutiveTimeouts=0;
    } catch (error) {
      if (error.code !== "ETIMEDOUT" || ++consecutiveTimeouts >= 3) throw error;
      // An invalid window breaks the consecutive pair. A later pair must
      // satisfy every original threshold without relying on the missing read.
      windows.push({time:Date.now(),duration:0,failed:"GPU timeout"});
      console.log("GPU check timed out. Waiting for two fresh quiet windows.");
      continue;
    }
    if (quiet(windows)) return windows;
    if (i%20 === 1) console.log("Waiting for a quiet host",windows.at(-1));
  }
  throw Error("The machine stayed busy for 20 minutes. Finish this phase when the machine is idle.");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(await interval());
