// Works out src/harbour/clubs.json from the harbour chart: how far each clubhouse's rigging deck reaches, where a boat
// is put afloat off its ramp, and which water round its race course is clear of the shore and the wharves. Run it after
// moving a club in src/harbour/clubs.ts or rebuilding the chart:
//
//   node tools/environment/clubs.mjs
//
// tests/clubs.test.ts works it all out again and fails if the file is out of date.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { runnerImport } from "vite";

const file = path => fileURLToPath(new URL("../../" + path, import.meta.url));
const output = file("src/harbour/clubs.json");
// The clubs read this file themselves, so there has to be one.
if (!existsSync(output)) writeFileSync(output, "{}\n");
const load = async path => (await runnerImport(file(path), { logLevel: "error" })).module;
const { readChart } = await load("src/harbour/chart.ts");
const { surveyClubs } = await load("src/harbour/survey.ts");
const { buffer } = new Uint8Array(readFileSync(file("public/environment/port-jackson.bin")));
writeFileSync(output, JSON.stringify(surveyClubs(readChart(buffer)), null, 1) + "\n");
