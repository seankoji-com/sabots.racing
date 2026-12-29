// The harbour's chart file, wherever it is wanted: to sail on (../render/harbour) or only to look at before setting off.
import { fetchBinaryAsset } from "../render/gzip";
import { readChart, type HarbourChart } from "./chart";

declare const __HARBOUR_ASSET_HASH__: string | undefined;

export async function loadChart(): Promise<HarbourChart> {
  let chart: HarbourChart | undefined;
  const version = typeof __HARBOUR_ASSET_HASH__ === "string" ? "?v=" + __HARBOUR_ASSET_HASH__ : "";
  const data = await fetchBinaryAsset("environment/port-jackson.bin" + version, "Sydney Harbour", buffer => {
    chart = readChart(buffer);
    return true;
  });
  return chart ?? readChart(data);
}
