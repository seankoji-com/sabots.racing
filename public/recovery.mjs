// Only the storage formats read by the last release on the original site.
const object = v => v !== null && typeof v === "object" && !Array.isArray(v);
const count = n => Number.isSafeInteger(n) && n >= 0;
const positive = n => Number.isFinite(n) && n > 0;
const boat = id => typeof id === "string" && /^\d{4}:[A-Za-z ]{1,40}$/.test(id);
const assistance = value => ["club", "fun", "expert"].includes(value);

function series(v) {
  return object(v) && (v.seed === undefined || count(v.seed)) &&
    Array.isArray(v.results) && v.results.length <= 3 &&
    v.results.every(r => Array.isArray(r) && r.length === 6 && r.every(t => t === null || positive(t)));
}

function valid(key, raw) {
  if (typeof raw !== "string" || !raw.length || raw.length > 4_000_000) return false;
  const json = () => JSON.parse(raw, (name, value) => {
    if (["__proto__", "constructor", "prototype"].includes(name) ||
        (typeof value === "string" && /[<>]/.test(value))) throw Error("Invalid field");
    return value;
  });
  switch (key) {
    case "tom-tom-active-sailor": return /^[1-4]$/.test(raw);
    case "tom-tom-audio-volume": return /^(0(\.\d+)?|1)$/.test(raw);
    case "tom-tom-audio-muted":
    case "tom-tom-spoken-coach":
    case "tom-tom-feel-mode": return ["true", "false"].includes(raw);
    case "tom-tom-keys-known":
    case "tom-tom-motion-blur":
    case "tom-tom-sharp": return /^[01]$/.test(raw);
    case "tom-tom-quality": return ["low", "high"].includes(raw);
    case "tom-tom-engine": return ["unity", "three"].includes(raw);
    case "tom-tom-unity-graphics": return ["balanced", "reference", "fast"].includes(raw);
    case "tom-tom-gamepad": return object(json()?.bindings);
    case "tomtom.couch.setup": {
      const v = json();
      return Array.isArray(v?.players) && v.players.length === 2 && v.players.every(p => boat(p?.fleet));
    }
  }
  const couch = /^tomtom\.couch\.best\.(sprint\.v2|lap|laps2)$/.exec(key);
  if (couch) {
    const v = json();
    return v?.courseId === couch[1].split(".")[0] && positive(v.time) &&
      Array.isArray(v.frames) && v.frames.length <= 400000 && v.frames.length % 5 === 0 && v.frames.every(Number.isFinite);
  }

  const name = key.replace(/^tom-tom-sailor-[234]:/, "");
  if (!name.startsWith("tom-tom-")) return false;
  const field = name.slice(8);
  if (field === "boat") return boat(raw);
  if (field === "help") return assistance(raw);
  if (field === "sprint-laps") return /^[123]$/.test(raw);
  if (/^skill-stars-(club|river|river-long-2|sprint(-[123])?)$/.test(field)) return /^[0-3]$/.test(raw);
  if (/^(best-(sprint-31|river-30|river-long-2|sprint-[123])|speed-\d+(\.\d+)?)$/.test(field))
    return positive(Number(raw));
  if (field === "river-stars-v1") {
    const v = json();
    return object(v) && Object.entries(v).every(([id, n]) =>
      /^(points|brakes|irons|tacks|hiking|rules)$/.test(id) && [1, 2, 3].includes(n));
  }
  if (/^club-series-river(:\d{4}:[A-Za-z ]{1,40})?$/.test(field)) return series(json());
  if (field === "clubhouse-v1") {
    const v = json();
    return object(v?.history) && count(v.flag) && Array.isArray(v.badges) && v.badges.every(b => typeof b === "string") &&
      Object.entries(v.history).every(([id, list]) => boat(id) && Array.isArray(list) && list.every(series));
  }
  if (field === "season-pointscore") {
    const v = json();
    return count(v?.races) && object(v.boats) && Object.values(v.boats).every(b =>
      typeof b?.sail === "string" && typeof b.boat === "string" && typeof b.mine === "boolean" &&
      count(b.races) && count(b.points) && count(b.wins));
  }
  if (/^ghost-(v9|sprint-15-v10|v1-(river-long-2|sprint-[123]))$/.test(field)) {
    const v = json();
    return raw.length <= 384 * 1024 && positive(v?.finishTime) && Array.isArray(v.events) &&
      v.events.every(e => count(e?.tick) && (e.type === "board" || (e.type === "assist" && assistance(e.assistance)) ||
        (["down", "up"].includes(e.type) && /^(Arrow(Left|Right|Up|Down)|[wasdcqezx])$/.test(e.key))));
  }
  return false;
}

export function receive(message) {
  const items = message?.entries;
  if (message?.type !== "saves-v1" || !Array.isArray(items) || items.length > 1024) throw Error("Invalid save list");
  const records = new Map();
  let size = 0;
  for (const pair of items) {
    if (!Array.isArray(pair) || pair.length !== 2 || pair.some(v => typeof v !== "string"))
      throw Error("Invalid record");
    const [key, raw] = pair;
    size += key.length + raw.length;
    if (size > 5_242_880 || records.has(key)) throw Error("Invalid save size or duplicate");
    // Skip obsolete or damaged records without losing the rest of the sailor's progress.
    try { if (valid(key, raw)) records.set(key, raw); } catch { /* Malformed JSON. */ }
  }
  return [...records];
}

export function copy(store, records, replace) {
  let copied = 0;
  for (const [key, value] of records) {
    if (!replace && store.getItem(key) !== null) continue;
    store.setItem(key, value);
    copied++;
  }
  return copied;
}
